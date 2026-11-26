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

    // Enquanto o paywall estiver desligado para testes, aplica a regra diretamente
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

    // 1. Assinatura Recorrente no Cartão de Crédito (Mercado Pago Preapproval)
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
        },
        body: JSON.stringify({
          reason: `LOTO ENGINE - ${plan.name}`,
          external_reference: externalRef,
          payer_email: userEmail,
          auto_recurring: {
            frequency,
            frequency_type: frequencyType,
            transaction_amount: plan.price,
            currency_id: 'BRL',
          },
          back_url: `${originUrl}/?payment=success`,
          status: 'pending',
        }),
      });

      const mpData = await mpRes.json();
      if (!mpRes.ok || !mpData.init_point) {
        throw new Error(mpData.message || 'Erro ao iniciar assinatura recorrente no Mercado Pago.');
      }

      return NextResponse.json({
        success: true,
        checkoutUrl: mpData.init_point,
      });
    }

    // 2. Pagamento Avulso via Pix / Checkout (Soma dias ao saldo)
    const prefRes = await fetch('https://mercadopago.com', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mpToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        items: [
          {
            title: `LOTO ENGINE - ${plan.name} (${plan.periodLabel})`,
            quantity: 1,
            currency_id: 'BRL',
            unit_price: plan.price,
          },
        ],
        payer: { email: userEmail },
        external_reference: externalRef,
        notification_url: `${originUrl}/api/billing/webhook`,
        back_urls: {
          success: `${originUrl}/?payment=success`,
          failure: `${originUrl}/?payment=failure`,
          pending: `${originUrl}/?payment=pending`,
        },
        auto_return: 'approved',
      }),
    });

    const prefData = await prefRes.json();
    if (!prefRes.ok || !prefData.init_point) {
      throw new Error(prefData.message || 'Erro ao gerar checkout Pix no Mercado Pago.');
    }

    return NextResponse.json({
      success: true,
      checkoutUrl: prefData.init_point,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao processar pagamento.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
