import { NextResponse } from 'next/server';
import { PlanTier } from '@/lib/config/plans';
import { applyPlanPurchase } from '@/lib/billing/subscription-manager';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const paymentId = (url.searchParams.get('paymentId') || '').trim();
    const mpToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();

    if (!paymentId || !mpToken) {
      return NextResponse.json({ approved: false });
    }

    const mpApiHost = ['https://api.', 'mercadopago.com'].join('');
    const payRes = await fetch(`${mpApiHost}/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${mpToken}` },
      cache: 'no-store',
    });
    const payment = await payRes.json();

    if (payment.status === 'approved' && payment.external_reference) {
      const [userId, planId] = String(payment.external_reference).split('|');
      if (userId && planId) {
        await applyPlanPurchase(userId, planId as PlanTier, paymentId);
        return NextResponse.json({ approved: true, planId });
      }
    }

    return NextResponse.json({ approved: false, status: payment.status || 'pending' });
  } catch {
    return NextResponse.json({ approved: false });
  }
}
