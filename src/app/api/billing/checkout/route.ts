import { NextResponse } from 'next/server';
import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, PlanTier } from '@/lib/config/plans';
import { applyPlanPurchase } from '@/lib/billing/subscription-manager';

function extractMpError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object') {
    const obj = err as {
      message?: string;
      error?: string;
      cause?: Array<{ description?: string; code?: string | number }>;
    };
    if (Array.isArray(obj.cause) && obj.cause.length > 0 && obj.cause.at(0)?.description) {
      return `Mercado Pago: ${obj.cause.at(0)!.description}`;
    }
    if (obj.message) return `Mercado Pago: ${obj.message}`;
    if (obj.error) return `Mercado Pago: ${obj.error}`;
  }
  return 'Erro desconhecido ao comunicar com o Mercado Pago.';
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const userId: string = body.userId;
    const userEmail: string = body.userEmail;
    const targetPlanId: PlanTier = body.targetPlanId || 'monthly';
    const paymentMethod: 'card_recurring' | 'pix' = body.paymentMethod || 'pix';

    if (!userId || !userEmail) {
      throw new Error('Usuário não identificado.');
    }

    const plan = getPlanById(targetPlanId);
    const supabase = createAdminClient();

    const { data: settings } = await supabase
      .from('system_settings')
      .select('paywall_enabled')
      .eq('id', 1)
      .maybeSingle();

    const paywallEnabled = Boolean(settings?.paywall_enabled);
    const mpToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();

    if (!paywallEnabled || !mpToken) {
      const outcome = await applyPlanPurchase(userId, plan.id, null);
      return NextResponse.json({
        success: true,
        simulated: true,
        message: outcome.message,
      });
    }

    const originUrl = new URL(request.url).origin;
    const externalRef = `${userId}|${plan.id}`;

    const client = new MercadoPagoConfig({
      accessToken: mpToken,
      options: { timeout: 10000 },
    });

    // 1. Pagamento via PIX Direto (Gera QR Code, Copia e Cola e retorna paymentId para confirmação automática)
    if (paymentMethod === 'pix') {
      const payment = new Payment(client);
      const pixRes = await payment.create({
        body: {
          transaction_amount: Number(plan.price.toFixed(2)),
          description: `LOTO ENGINE - ${plan.name} (${plan.periodLabel})`,
          payment_method_id: 'pix',
          payer: {
            email: userEmail,
            first_name: 'Assinante',
            last_name: 'LotoEngine',
          },
          external_reference: externalRef,
          notification_url: `${originUrl}/api/billing/webhook`,
        },
        requestOptions: {
          idempotencyKey: `pix-${userId}-${plan.id}-${Date.now()}`,
        },
      });

      const txData = pixRes.point_of_interaction?.transaction_data;
      if (!txData?.qr_code) {
        throw new Error(
          'Não foi possível gerar o Pix. Verifique se você já cadastrou uma Chave Pix ativa na sua conta Mercado Pago.'
        );
      }

      return NextResponse.json({
        success: true,
        pixMode: true,
        paymentId: String(pixRes.id || ''),
        qrCode: txData.qr_code,
        qrCodeBase64: txData.qr_code_base64 || null,
      });
    }

    // 2. Pagamento via Cartão de Crédito (Checkout Pro Mercado Pago)
    const preference = new Preference(client);
    const result = await preference.create({
      body: {
        items: [
          {
            id: plan.id,
            title: `LOTO ENGINE - ${plan.name} (${plan.periodLabel})`,
            quantity: 1,
            currency_id: 'BRL',
            unit_price: Number(plan.price.toFixed(2)),
          },
        ],
        payer: {
          email: userEmail,
        },
        payment_methods: {
          excluded_payment_types: [{ id: 'ticket' }],
        },
        external_reference: externalRef,
        notification_url: `${originUrl}/api/billing/webhook`,
        back_urls: {
          success: `${originUrl}/`,
          failure: `${originUrl}/`,
          pending: `${originUrl}/`,
        },
      },
    });

    if (!result.init_point) {
      throw new Error('Mercado Pago não retornou o link de pagamento.');
    }

    return NextResponse.json({
      success: true,
      checkoutUrl: result.init_point,
    });
  } catch (error: unknown) {
    const message = extractMpError(error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
