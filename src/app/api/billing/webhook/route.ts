import { NextResponse } from 'next/server';
import { PlanTier } from '@/lib/config/plans';
import { applyPlanPurchase } from '@/lib/billing/subscription-manager';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const mpToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
    if (!mpToken) {
      return NextResponse.json({ received: true });
    }

    const topic = body.type || body.topic;
    const dataId = body.data?.id || body.id;

    if (!dataId) {
      return NextResponse.json({ received: true });
    }

    // 1. Confirmação de Pagamento Avulso (Pix / Cartão à vista)
    if (topic === 'payment') {
      const payRes = await fetch(`https://mercadopago.com{dataId}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
      });
      const payment = await payRes.json();

      if (payment.status === 'approved' && payment.external_reference) {
        const [userId, planId] = String(payment.external_reference).split('|');
        if (userId && planId) {
          await applyPlanPurchase(userId, planId as PlanTier, null);
        }
      }
    }

    // 2. Confirmação de Assinatura Recorrente (Cartão de Crédito)
    if (topic === 'subscription_preapproval') {
      const subRes = await fetch(`https://mercadopago.com{dataId}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
      });
      const sub = await subRes.json();

      if (sub.status === 'authorized' && sub.external_reference) {
        const [userId, planId] = String(sub.external_reference).split('|');
        if (userId && planId) {
          await applyPlanPurchase(userId, planId as PlanTier, String(dataId));
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ received: true }, { status: 200 });
  }
}
