import { NextResponse } from 'next/server';
import { MercadoPagoConfig, Preference } from 'mercadopago';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, PlanTier } from '@/lib/config/plans';
import { applyPlanPurchase } from '@/lib/billing/subscription-manager';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const userId: string = body.userId;
    const userEmail: string = body.userEmail;
    const targetPlanId: PlanTier = body.targetPlanId || 'monthly';
    const paymentMethod: 'card_recurring' | 'pix' = body.paymentMethod || 'card_recurring';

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

    // Direciona o Checkout Pro exclusivamente para Pix ou Cartão conforme escolha do cliente
    const paymentMethodsConfig =
      paymentMethod === 'pix'
        ? {
            excluded_payment_types: [
              { id: 'credit_card' },
              { id: 'debit_card' },
              { id: 'ticket' },
            ],
          }
        : {
            excluded_payment_types: [
              { id: 'bank_transfer' },
              { id: 'ticket' },
            ],
          };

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
        payment_methods: paymentMethodsConfig,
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
    const message =
      error instanceof Error ? error.message : 'Erro ao iniciar pagamento no Mercado Pago.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
