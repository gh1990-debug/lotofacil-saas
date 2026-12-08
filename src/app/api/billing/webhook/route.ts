import { NextResponse } from 'next/server';
import { PlanTier } from '@/lib/config/plans';
import { applyPlanPurchase } from '@/lib/billing/subscription-manager';
import { createAdminClient } from '@/lib/supabase/admin';

async function notifyAdminSale(details: {
  userId: string;
  planId: string;
  paymentId: string;
  amount: number;
  payerEmail?: string;
}) {
  try {
    const supabase = createAdminClient();
    await supabase.from('admin_sales_logs').insert({
      user_id: details.userId,
      plan_id: details.planId,
      payment_id: details.paymentId,
      amount: details.amount,
      payer_email: details.payerEmail || null,
    });
  } catch {
    // Tabela opcional; não interrompe a liberação
  }

  // Opcional: se configurar TELEGRAM_BOT_TOKEN e TELEGRAM_ADMIN_CHAT_ID na Vercel, recebe aviso instantâneo no celular
  const tgToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const tgChatId = (process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();
  if (tgToken && tgChatId) {
    const text = [
      `💰 *NOVA VENDA APROVADA — LOTO ENGINE!*`,
      `📦 Plano: *${details.planId.toUpperCase()}*`,
      `💵 Valor: *R$ ${details.amount.toFixed(2).replace('.', ',')}*`,
      `📧 Cliente: ${details.payerEmail || details.userId}`,
      `🧾 ID MP: \`${details.paymentId}\``,
    ].join('\n');

    const tgBase = ['https://api.', 'telegram.org', `/bot${tgToken}/sendMessage`].join('');
    await fetch(tgBase, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: tgChatId,
        text,
        parse_mode: 'Markdown',
      }),
    }).catch(() => {});
  }
}

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const body = await request.json().catch(() => ({}));

    const mpToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
    if (!mpToken) {
      return NextResponse.json({ received: true });
    }

    const topic =
      body.type ||
      body.topic ||
      url.searchParams.get('type') ||
      url.searchParams.get('topic');

    const dataId =
      body.data?.id ||
      body.id ||
      url.searchParams.get('data.id') ||
      url.searchParams.get('id');

    if (!dataId) {
      return NextResponse.json({ received: true });
    }

    const mpApiHost = ['https://api.', 'mercadopago.com'].join('');

    if (topic === 'payment') {
      const payRes = await fetch(`${mpApiHost}/v1/payments/${dataId}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
      });
      const payment = await payRes.json();

      if (payment.status === 'approved' && payment.external_reference) {
        const [userId, planId] = String(payment.external_reference).split('|');
        if (userId && planId) {
          await applyPlanPurchase(userId, planId as PlanTier, String(dataId));
          await notifyAdminSale({
            userId,
            planId,
            paymentId: String(dataId),
            amount: Number(payment.transaction_amount || 0),
            payerEmail: payment.payer?.email,
          });
        }
      }
    }

    if (topic === 'subscription_preapproval') {
      const subRes = await fetch(`${mpApiHost}/preapproval/${dataId}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
      });
      const sub = await subRes.json();

      if (sub.status === 'authorized' && sub.external_reference) {
        const [userId, planId] = String(sub.external_reference).split('|');
        if (userId && planId) {
          await applyPlanPurchase(userId, planId as PlanTier, String(dataId));
          await notifyAdminSale({
            userId,
            planId,
            paymentId: String(dataId),
            amount: Number(sub.auto_recurring?.transaction_amount || 0),
            payerEmail: sub.payer_email,
          });
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ received: true }, { status: 200 });
  }
}

export async function GET(request: Request) {
  return POST(request);
}
