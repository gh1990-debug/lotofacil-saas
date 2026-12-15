import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, PlanTier } from '@/lib/config/plans';

async function verifyAdmin(supabase: ReturnType<typeof createAdminClient>, adminId: string) {
  if (!adminId) return false;
  const { data } = await supabase
    .from('profiles')
    .select('is_admin')
    .eq('id', adminId)
    .maybeSingle();
  return Boolean(data?.is_admin);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const adminId = searchParams.get('adminId') || '';
    const supabase = createAdminClient();

    if (!(await verifyAdmin(supabase, adminId))) {
      return NextResponse.json({ success: false, error: 'Acesso negado.' }, { status: 403 });
    }

    const [
      { data: profiles },
      { data: authData },
      { data: ticketRows },
      { data: latestLf },
      { data: latestLm },
      { data: settings },
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, is_admin, plan_tier, scheduled_plan_tier, subscription_status, subscription_expires_at, created_at')
        .order('created_at', { ascending: false }),
      supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      supabase.from('generated_tickets').select('user_id, target_contest, numbers, prize_won, is_checked'),

      supabase
        .from('draws')
        .select('contest_number, draw_date')
        .order('contest_number', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('draws_lotomania')
        .select('contest_number, draw_date')
        .order('contest_number', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from('system_settings').select('paywall_enabled').eq('id', 1).maybeSingle(),
    ]);

    const authMap = new Map<
      string,
      { email: string; lastSignIn: string | null; emailConfirmed: boolean }
    >();
    for (const u of authData?.users || []) {
      if (u.id) {
        authMap.set(u.id, {
          email: u.email || 'Sem e-mail',
          lastSignIn: u.last_sign_in_at || null,
          emailConfirmed: Boolean(u.email_confirmed_at),
        });
      }
    }

        const ticketStatsMap = new Map<
      string,
      { total: number; lf: number; lm: number; winningCount: number; prizeTotal: number }
    >();
    let totalTicketsSystem = 0;
    let totalLfTickets = 0;
    let totalLmTickets = 0;
    let totalWinningTicketsSystem = 0;
    let totalPrizeWonSystem = 0;

    for (const row of ticketRows || []) {
      totalTicketsSystem++;
      const isLm = Array.isArray(row.numbers) && row.numbers.length === 50;
      if (isLm) totalLmTickets++;
      else totalLfTickets++;

      const prize = Number(row.prize_won || 0);
      const isWinner = Boolean(row.is_checked) && prize > 0;
      if (isWinner) {
        totalWinningTicketsSystem++;
        totalPrizeWonSystem += prize;
      }

      const uid = String(row.user_id || '');
      if (uid) {
        const cur = ticketStatsMap.get(uid) || {
          total: 0,
          lf: 0,
          lm: 0,
          winningCount: 0,
          prizeTotal: 0,
        };
        cur.total++;
        if (isLm) cur.lm++;
        else cur.lf++;
        if (isWinner) {
          cur.winningCount++;
          cur.prizeTotal += prize;
        }
        ticketStatsMap.set(uid, cur);
      }
    }

    const users = (profiles || []).map((p) => {
      const authInfo = authMap.get(p.id);
      const tStats = ticketStatsMap.get(p.id) || {
        total: 0,
        lf: 0,
        lm: 0,
        winningCount: 0,
        prizeTotal: 0,
      };
      return {
        id: p.id,
        email: authInfo?.email || 'Sem e-mail',
        email_confirmed: authInfo?.emailConfirmed ?? true,
        last_sign_in_at: authInfo?.lastSignIn || null,
        is_admin: Boolean(p.is_admin),
        plan_tier: p.plan_tier || 'free',
        scheduled_plan_tier: p.scheduled_plan_tier || null,
        subscription_status: p.subscription_status || 'inactive',
        subscription_expires_at: p.subscription_expires_at || null,
        created_at: p.created_at,
        tickets_total: tStats.total,
        tickets_lf: tStats.lf,
        tickets_lm: tStats.lm,
        winning_tickets: tStats.winningCount,
        total_prize_won: Number(tStats.prizeTotal.toFixed(2)),
      };
    });

    return NextResponse.json({
      success: true,
      users,
      systemStats: {
        totalTicketsSystem,
        totalLfTickets,
        totalLmTickets,
        totalWinningTicketsSystem,
        totalPrizeWonSystem: Number(totalPrizeWonSystem.toFixed(2)),
        latestLfContest: latestLf?.contest_number || null,
        latestLfDate: latestLf?.draw_date || null,
        latestLmContest: latestLm?.contest_number || null,
        latestLmDate: latestLm?.draw_date || null,
        paywallEnabled: Boolean(settings?.paywall_enabled),
        telegramConfigured: Boolean(
          process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_ADMIN_CHAT_ID
        ),
        mpConfigured: Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN),
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao listar usuários.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const adminId: string = body.adminId;
    const action: string = body.action || 'update_user';

    const supabase = createAdminClient();
    if (!(await verifyAdmin(supabase, adminId))) {
      return NextResponse.json({ success: false, error: 'Acesso negado.' }, { status: 403 });
    }

    if (action === 'test_telegram') {
      const tgToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
      const tgChatId = (process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();
      if (!tgToken || !tgChatId) {
        return NextResponse.json(
          {
            success: false,
            error: 'Configure TELEGRAM_BOT_TOKEN e TELEGRAM_ADMIN_CHAT_ID na Vercel primeiro.',
          },
          { status: 400 }
        );
      }

      const tgBase = ['https://api.', 'telegram.org', `/bot${tgToken}/sendMessage`].join('');
      const tgRes = await fetch(tgBase, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: tgChatId,
          text: '🔔 *TESTE PAINEL ADM PRO — LOTO ENGINE*\n✅ Conexão com Telegram ativa! Você receberá aqui todas as notificações automáticas de vendas Pix e Cartão.',
          parse_mode: 'Markdown',
        }),
      });
      const tgJson = await tgRes.json();
      if (!tgJson.ok) {
        return NextResponse.json(
          { success: false, error: `Telegram: ${tgJson.description || 'Falha ao enviar.'}` },
          { status: 400 }
        );
      }
      return NextResponse.json({ success: true, message: '✅ Aviso enviado para o seu Telegram!' });
    }

    if (action === 'toggle_paywall') {
      const nextPaywall = Boolean(body.paywallEnabled);
      const { error } = await supabase
        .from('system_settings')
        .upsert({ id: 1, paywall_enabled: nextPaywall });
      if (error) throw new Error(error.message);
      return NextResponse.json({
        success: true,
        message: nextPaywall ? '🔒 Paywall ATIVADO (Modo Pago).' : '🔓 Paywall DESATIVADO (Modo Aberto).',
      });
    }

    const targetUserId: string = body.targetUserId;
    if (!targetUserId) {
      return NextResponse.json({ success: false, error: 'Usuário alvo ausente.' }, { status: 400 });
    }

    if (body.revoke || action === 'revoke') {
      const { error } = await supabase
        .from('profiles')
        .update({
          plan_tier: 'free',
          scheduled_plan_tier: null,
          subscription_status: 'inactive',
          subscription_expires_at: null,
        })
        .eq('id', targetUserId);

      if (error) throw new Error(error.message);
      return NextResponse.json({ success: true, message: '🔒 Acesso suspenso e movido para Gratuito.' });
    }

    if (action === 'set_tier_only') {
      const plan = getPlanById(body.planTier || 'monthly');
      const { error } = await supabase
        .from('profiles')
        .update({
          plan_tier: plan.id,
          subscription_status: plan.id === 'free' ? 'inactive' : 'active',
        })
        .eq('id', targetUserId);

      if (error) throw new Error(error.message);
      return NextResponse.json({ success: true, message: `✅ Nível alterado para ${plan.name}!` });
    }

    const planTier: PlanTier = body.planTier || 'monthly';
    const deltaDays = Number(body.deltaDays ?? body.addDays ?? 0);
    const plan = getPlanById(planTier);

    const { data: currentProfile } = await supabase
      .from('profiles')
      .select('subscription_expires_at, subscription_status, plan_tier')
      .eq('id', targetUserId)
      .maybeSingle();

    const now = Date.now();
    const currentExp =
      currentProfile?.subscription_status === 'active' && currentProfile?.subscription_expires_at
        ? new Date(currentProfile.subscription_expires_at).getTime()
        : now;
    const baseTime = Math.max(now, currentExp);
    const daysToApply = deltaDays !== 0 ? deltaDays : plan.durationDays;
    const targetExpMs = baseTime + daysToApply * 24 * 60 * 60 * 1000;

    if (targetExpMs <= now) {
      const { error } = await supabase
        .from('profiles')
        .update({
          plan_tier: 'free',
          scheduled_plan_tier: null,
          subscription_status: 'inactive',
          subscription_expires_at: null,
        })
        .eq('id', targetUserId);
      if (error) throw new Error(error.message);
      return NextResponse.json({
        success: true,
        message: '⚠️ Dias zerados — conta movida automaticamente para Gratuito.',
      });
    }

    const effectiveTier =
      plan.id === 'free'
        ? currentProfile?.plan_tier && currentProfile.plan_tier !== 'free'
          ? currentProfile.plan_tier
          : 'monthly'
        : plan.id;

    const { error } = await supabase
      .from('profiles')
      .update({
        plan_tier: effectiveTier,
        subscription_status: 'active',
        subscription_expires_at: new Date(targetExpMs).toISOString(),
      })
      .eq('id', targetUserId);

    if (error) throw new Error(error.message);
    return NextResponse.json({
      success: true,
      message:
        daysToApply > 0
          ? `✅ +${daysToApply} dia(s) aplicados com sucesso!`
          : `✅ ${daysToApply} dia(s) removidos com sucesso!`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao atualizar assinatura.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
