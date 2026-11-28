import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, TICKET_SIZE_METRICS } from '@/lib/config/plans';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const userId: string = body.userId;
    const targetContest = Number(body.targetContest || 0);
    const strategyMode: string = body.strategyMode || 'external';
    const ticketsText: string = body.ticketsText || '';
    const cycleTargetContests = Math.max(
      1,
      Math.min(200, Number(body.cycleTargetContests || 24))
    );

    if (!userId || !targetContest || !ticketsText.trim()) {
      return NextResponse.json(
        { success: false, error: 'Dados incompletos para salvar os bilhetes.' },
        { status: 400 }
      );
    }

    const lines = ticketsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsedTickets: number[][] = [];
    for (const line of lines) {
      const nums = Array.from(
        new Set(
          (line.match(/\d+/g) || [])
            .map(Number)
            .filter((n) => n >= 1 && n <= 25)
        )
      ).sort((a, b) => a - b);

      if (nums.length >= 15 && nums.length <= 20) {
        parsedTickets.push(nums);
      }
    }

    if (parsedTickets.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Nenhum bilhete válido (15 a 20 dezenas) encontrado.' },
        { status: 400 }
      );
    }

      const supabase = createAdminClient();

    const [{ data: profile }, { data: settings }] = await Promise.all([
      supabase
        .from('profiles')
        .select('is_admin, plan_tier')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('system_settings')
        .select('base_bet_cost')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const isAdmin = Boolean(profile?.is_admin);
    const currentPlan = getPlanById(profile?.plan_tier || 'free');

    if (!isAdmin && !currentPlan.allowLedgerAndCycle) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Salvar jogos no Livro-Caixa e Planejamento de Ciclo são recursos exclusivos a partir do Plano Mensal.',
        },
        { status: 403 }
      );
    }

    const maxTicketSize = isAdmin ? 20 : currentPlan.maxTicketSize;
    const baseBetCost = Number(settings?.base_bet_cost ?? 3.5);

    const oversized = parsedTickets.find((t) => t.length > maxTicketSize);
    if (oversized) {
      return NextResponse.json(
        {
          success: false,
          error: `Seu plano atual permite salvar bilhetes de até ${maxTicketSize} dezenas.`,
        },
        { status: 403 }
      );
    }

    let { data: activeCycle } = await supabase
      .from('user_cycles')
      .select('id, contests_played, total_invested')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!activeCycle) {
      const { data: lastCycle } = await supabase
        .from('user_cycles')
        .select('cycle_number')
        .eq('user_id', userId)
        .order('cycle_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextCycleNum = (lastCycle?.cycle_number || 0) + 1;
      const { data: createdCycle, error: cycleErr } = await supabase
        .from('user_cycles')
        .insert({
          user_id: userId,
          cycle_number: nextCycleNum,
          start_contest: targetContest,
          target_contests: cycleTargetContests,
          contests_played: 0,
          total_invested: 0,
          total_won: 0,
          status: 'active',
        })
        .select('id, contests_played, total_invested')
        .single();

      if (cycleErr) {
        return NextResponse.json(
          { success: false, error: `Erro ao criar ciclo: ${cycleErr.message}` },
          { status: 500 }
        );
      }
      activeCycle = createdCycle;
    }

      const defaultMetric = TICKET_SIZE_METRICS;
    let totalCost = 0;

    const rowsToInsert = parsedTickets.map((nums) => {
      const metric = TICKET_SIZE_METRICS[nums.length] || defaultMetric;
      const cost = Number((metric.combos * baseBetCost).toFixed(2));
      totalCost += cost;
      return {
        user_id: userId,
        cycle_id: activeCycle!.id,
        target_contest: targetContest,
        mode: strategyMode,
        numbers: nums,
        bet_cost: cost,
        is_checked: false,
      };
    });

    const { count: existingInContest } = await supabase
      .from('generated_tickets')
      .select('id', { count: 'exact', head: true })
      .eq('cycle_id', activeCycle.id)
      .eq('target_contest', targetContest);

    const { error: insertErr } = await supabase
      .from('generated_tickets')
      .insert(rowsToInsert);

    if (insertErr) {
      return NextResponse.json(
        { success: false, error: `Erro ao gravar bilhetes: ${insertErr.message}` },
        { status: 500 }
      );
    }

    await supabase
      .from('user_cycles')
      .update({
        contests_played:
          Number(activeCycle.contests_played || 0) +
          ((existingInContest || 0) === 0 ? 1 : 0),
        total_invested: Number(
          (Number(activeCycle.total_invested || 0) + totalCost).toFixed(2)
        ),
      })
      .eq('id', activeCycle.id);

    return NextResponse.json({
      success: true,
      savedCount: parsedTickets.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro interno ao salvar.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
