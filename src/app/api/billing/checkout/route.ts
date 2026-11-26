import { NextResponse } from 'next/server';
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

    // 1. Tenta Assinatura Recorrente se o cliente escolheu Cartão Recorrente
    if (paymentMethod === 'card_recurring') {
      const frequency =
        plan.id === 'weekly'
          ? 7
          : plan.id === 'monthly'
          ? 1
          : plan.id === 'quarterly'
          ? 3
          : plan.id === 'semiannual'
          ? 6
          : 12;
      const frequencyType = plan.id === 'weekly' ? 'days' : 'months';

      const mpRes = await fetch('https://mercadopago.com', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          reason: `LOTO ENGINE - ${plan.name}`,
          external_reference: externalRef,
          payer_email: userEmail,
          auto_recurring: {
            frequency,
            frequency_type: frequencyType,
            transaction_amount: Number(plan.price.toFixed(2)),
            currency_id: 'BRL',
          },
          back_url: `${originUrl}/`,
          status: 'pending',
        }),
      });

      const mpText = await mpRes.text();
      if (mpRes.ok) {
        try {
          const mpData = JSON.parse(mpText);
          if (mpData.init_point) {
            return NextResponse.json({ success: true, checkoutUrl: mpData.init_point });
          }
        } catch {
          // Segue para Checkout Pro
        }
      }
    }

    // 2. Checkout Pro Oficial (Cartão de Crédito + Pix)
    const prefRes = await fetch('https://mercadopago.com', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mpToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        items: [
          {
            title: `LOTO ENGINE - ${plan.name} (${plan.periodLabel})`,
            quantity: 1,
            currency_id: 'BRL',
            unit_price: Number(plan.price.toFixed(2)),
          },
        ],
        payer: { email: userEmail },
        external_reference: externalRef,
        notification_url: `${originUrl}/api/billing/webhook`,
        back_urls: {
          success: `${originUrl}/`,
          failure: `${originUrl}/`,
          pending: `${originUrl}/`,
        },
        auto_return: 'approved',
      }),
    });

    const prefText = await prefRes.text();
    let prefData: { init_point?: string; message?: string; error?: string };
    try {
      prefData = JSON.parse(prefText);
    } catch {
      throw new Error(
        `Mercado Pago bloqueou a requisição (HTTP ${prefRes.status}). Confira se o MERCADOPAGO_ACCESS_TOKEN na Vercel é a Credencial de Produção (APP_USR-...) e se você fez Redeploy.`
      );
    }

    if (!prefRes.ok || !prefData.init_point) {
      throw new Error(prefData.message || prefData.error || `Erro Mercado Pago (HTTP ${prefRes.status}).`);
    }

    return NextResponse.json({
      success: true,
      checkoutUrl: prefData.init_point,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro ao processar pagamento.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
