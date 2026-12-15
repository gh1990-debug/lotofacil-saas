import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, PlanTier } from '@/lib/config/plans';

async function verifyAdmin(
  supabase: ReturnType<typeof createAdminClient>,
  adminId: string | null
): Promise<boolean> {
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
    const adminId = searchParams.get('adminId');
    const supabase = createAdminClient();

    if (!(await verifyAdmin(supabase, adminId))) {
      return NextResponse.json({ success: false, error: 'Acesso negado.' }, { status: 403 });
    }

    const [
      { data: profiles, error: profErr },
      { data: authList },
      { data: ticketRows },
      { data: latestLf },
      { data: latestLm },
      { data: settings },
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select(
          'id, is_admin, plan_tier, scheduled_plan_tier, subscription_status, subscription_expires_at, created_at'
        )
        .order('created_at', { ascending: false }),
      supabase.auth.admin.listUsers({ perPage: 1000 }),
      supabase
        .from('generated_tickets')
        .select('user_id, target_contest, numbers, prize_won, is_checked'),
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

    if (profErr) throw new Error(profErr.message);

    const authMap = new Map<
      string,
      { email: string; lastSignIn: string | null; emailConfirmed: boolean }
    >();
    for (const u of authList?.users || []) {
      authMap.set(u.id, {
        email: u.email || 'Sem e-mail',
        lastSignIn: u.last_sign_in_at || null,
        emailConfirmed: Boolean(u.email_confirmed_at),
      });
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
    const adminId: string | null = body.adminId || null;
    const action: string = body.action || 'update_user';
    const supabase = createAdminClient();

    if (!(await verifyAdmin(supabase, adminId))) {
      return NextResponse.json({ success: false, error: 'Acesso negado.' }, { status: 403 });
    }

    if (action === 'toggle_paywall') {
      const { error } = await supabase
        .from('system_settings')
        .update({ paywall_enabled: Boolean(body.paywallEnabled) })
        .eq('id', 1);
      if (error) throw new Error(error.message);
      return NextResponse.json({
        success: true,
        message: body.paywallEnabled
          ? '🔒 Cobrança (Paywall) ATIVADA!'
          : '🔓 Cobrança (Paywall) DESATIVADA (Modo Aberto)!',
      });
    }

    if (action === 'test_telegram') {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
      if (!botToken || !chatId) {
        throw new Error(
          'Variáveis TELEGRAM_BOT_TOKEN ou TELEGRAM_ADMIN_CHAT_ID não configuradas na Vercel.'
        );
      }
      const text = [
        '🔔 <b>TESTE DE ALERTA — LOTO ENGINE v6.0</b>',
        '',
        '✅ Conexão com o Telegram operacional!',
        'Você receberá avisos imediatos aqui sempre que houver assinatura paga ou vencimento.',
      ].join('\n');

      const tgRes = await fetch(
        `https://telegram.org{botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
        }
      );
      if (!tgRes.ok) {
        throw new Error('Falha ao enviar mensagem para o Telegram. Verifique o Token e o Chat ID.');
      }
      return NextResponse.json({
        success: true,
        message: '✅ Mensagem de teste enviada com sucesso para o seu Telegram!',
      });
    }

    const targetUserId: string = body.targetUserId;
    if (!targetUserId) {
      return NextResponse.json({ success: false, error: 'Usuário alvo não informado.' }, { status: 400 });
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
      return NextResponse.json({ success: true, message: '🔒 Acesso revogado.' });
    }

    const { data: currentProf } = await supabase
      .from('profiles')
      .select('plan_tier, subscription_status, subscription_expires_at')
      .eq('id', targetUserId)
      .maybeSingle();

    const planTier = (body.planTier || currentProf?.plan_tier || 'monthly') as PlanTier;
    const plan = getPlanById(planTier);

    if (action === 'set_tier_only') {
      const { error } = await supabase
        .from('profiles')
        .update({ plan_tier: plan.id })
        .eq('id', targetUserId);
      if (error) throw new Error(error.message);
      return NextResponse.json({
        success: true,
        message: `✅ Nível alterado para ${plan.name}!`,
      });
    }

    const deltaDays = Number(body.deltaDays ?? body.days ?? plan.durationDays ?? 30);
    const nowMs = Date.now();
    const existingMs = currentProf?.subscription_expires_at
      ? new Date(currentProf.subscription_expires_at).getTime()
      : 0;
    const baseMs =
      currentProf?.subscription_status === 'active' && existingMs > nowMs ? existingMs : nowMs;
    const nextMs = baseMs + deltaDays * 24 * 60 * 60 * 1000;

    if (nextMs <= nowMs) {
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
        message: '⏳ Dias zerados — conta retornou ao Plano Gratuito.',
      });
    }

    const expiresAt = new Date(nextMs).toISOString();
    const { error } = await supabase
      .from('profiles')
      .update({
        plan_tier: plan.id,
        subscription_status: 'active',
        subscription_expires_at: expiresAt,
      })
      .eq('id', targetUserId);

    if (error) throw new Error(error.message);
    return NextResponse.json({
      success: true,
      message:
        deltaDays >= 0
          ? `✅ +${deltaDays} dia(s) adicionados (${plan.name})!`
          : `✅ ${deltaDays} dia(s) removidos (${plan.name})!`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro interno no painel ADM.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
