import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, TICKET_SIZE_METRICS } from '@/lib/config/plans';
import { getRolloverOpeningBankroll } from '@/lib/bankroll/cycle-bankroll';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const userId: string = body.userId;
    const targetContest = Number(body.targetContest || 0);
    const strategyMode: string = body.strategyMode || 'custom_lab';
    const ticketsText: string = body.ticketsText || '';
    const isLotomania = strategyMode.toLowerCase().includes('lotomania');

    const cleanBaseMode = String(strategyMode.split('#')[0] || 'custom_lab');
    const safeEnumMode = ['v4_1_elastic_full', 'v4_1_pure', 'custom_lab', 'sniper_15'].includes(
      cleanBaseMode
    )
      ? cleanBaseMode
      : 'custom_lab';

    const matrixNumbers: number[] = Array.isArray(body.matrixNumbers)
      ? Array.from(
          new Set<number>(
            (body.matrixNumbers as unknown[])
              .map(Number)
              .filter((n) =>
                Number.isFinite(n) && (isLotomania ? n >= 0 && n <= 99 : n >= 1 && n <= 25)
              )
          )
        ).sort((a, b) => a - b)
      : [];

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
            .filter((n) => (isLotomania ? n >= 0 && n <= 99 : n >= 1 && n <= 25))
        )
      ).sort((a, b) => a - b);

      if (isLotomania) {
        if (nums.length === 50) {
          parsedTickets.push(nums);
        }
      } else if (nums.length >= 15 && nums.length <= 20) {
        parsedTickets.push(nums);
      }
    }

    if (parsedTickets.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: isLotomania
            ? 'Nenhum bilhete válido da Lotomania (50 dezenas) encontrado.'
            : 'Nenhum bilhete válido (15 a 20 dezenas) encontrado.',
        },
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
        .select('base_bet_cost, ticket_cost, prize_11, prize_12, prize_13')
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

    if (isLotomania && !isAdmin && !currentPlan.allowLotomaniaEngine) {
      return NextResponse.json(
        {
          success: false,
          error: 'Salvar bilhetes da Lotomania é exclusivo a partir do Plano Mensal.',
        },
        { status: 403 }
      );
    }

    if (!isLotomania) {
      const maxTicketSize = isAdmin ? 20 : currentPlan.maxTicketSize;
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
    }

    const baseBetCost = Number(settings?.base_bet_cost ?? settings?.ticket_cost ?? 3.5);
    const lotomaniaBetCost = 3.0;

    // Trava Anti-Duplicidade: verifica todos os jogos já salvos neste concurso
    const { data: existingTickets } = await supabase
      .from('generated_tickets')
      .select('numbers')
      .eq('user_id', userId)
      .eq('target_contest', targetContest);

    const seenSignatures = new Set<string>();
    for (const ex of existingTickets || []) {
      if (Array.isArray(ex.numbers)) {
        const sig = [...ex.numbers]
          .map(Number)
          .sort((a, b) => a - b)
          .join('-');
        seenSignatures.add(sig);
      }
    }

    const uniqueTicketsToSave: number[][] = [];
    let duplicatesSkipped = 0;

    for (const card of parsedTickets) {
      const sig = card.join('-');
      if (seenSignatures.has(sig)) {
        duplicatesSkipped++;
      } else {
        seenSignatures.add(sig);
        uniqueTicketsToSave.push(card);
      }
    }

    if (uniqueTicketsToSave.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Todos os ${duplicatesSkipped} bilhete(s) já estão salvos no Concurso #${targetContest} (duplicatas bloqueadas).`,
        },
        { status: 400 }
      );
    }

        const { data: activeCyclesList } = await supabase
      .from('user_cycles')
      .select('id, target_contests, start_contest, cycle_number')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('created_at', { ascending: false });

    let activeCycle =
      (activeCyclesList || []).find((c) =>
        isLotomania ? Number(c.start_contest) === -2 : Number(c.start_contest ?? 0) !== -2
      ) || null;

    let inheritedGoal = cycleTargetContests;

    if (activeCycle) {
      const { data: curCycleTickets } = await supabase
        .from('generated_tickets')
        .select('target_contest, numbers, cost, bet_cost, prize_won')
        .eq('cycle_id', activeCycle.id);

      const curContests = new Set<number>();
      let curInv = 0;
      let curWon = 0;
      for (const ct of curCycleTickets || []) {
        const isLmRow = Array.isArray(ct.numbers) && ct.numbers.length === 50;
        const unit = isLmRow
          ? 3.0
          : (TICKET_SIZE_METRICS[Array.isArray(ct.numbers) ? ct.numbers.length : 15]?.combos ?? 1) * 3.5;
        curInv += unit;
        curWon += Number(ct.prize_won ?? 0);
        if (ct.target_contest) curContests.add(Number(ct.target_contest));
      }

      const goalLimit = Number(activeCycle.target_contests || cycleTargetContests);
      if (curContests.size >= goalLimit && !curContests.has(targetContest)) {
        await supabase
          .from('user_cycles')
          .update({
            contests_played: curContests.size,
            total_invested: Number(curInv.toFixed(2)),
            total_won: Number(curWon.toFixed(2)),
            status: 'completed',
          })
          .eq('id', activeCycle.id);

        inheritedGoal = goalLimit;
        activeCycle = null;
      }
    }

    if (!activeCycle) {
      const openingBankroll = await getRolloverOpeningBankroll(
        supabase,
        userId,
        isLotomania
      );

      const { data: allModCycles } = await supabase
        .from('user_cycles')
        .select('cycle_number, start_contest')
        .eq('user_id', userId)
        .order('cycle_number', { ascending: false });

      const sameModCycles = (allModCycles || []).filter((c) =>
        isLotomania ? Number(c.start_contest) === -2 : Number(c.start_contest ?? 0) !== -2
      );
      const nextCycleNum = (sameModCycles.at(0)?.cycle_number || 0) + 1;

      const { data: createdCycle, error: cycleErr } = await supabase
        .from('user_cycles')
        .insert({
          user_id: userId,
          cycle_number: nextCycleNum,
          start_contest: isLotomania ? -2 : targetContest,
          target_contests: inheritedGoal,
          contests_played: 0,
          total_invested: 0,
          total_won: 0,
          opening_bankroll: openingBankroll,
          bankroll_adjustments: 0,
          status: 'active',
        })
        .select('id, target_contests, start_contest, cycle_number')
        .single();



      if (cycleErr) {
        return NextResponse.json(
          { success: false, error: `Erro ao criar ciclo: ${cycleErr.message}` },
          { status: 500 }
        );
      }
      activeCycle = createdCycle;
    }

    const existingDraw = isLotomania
      ? (
          await supabase
            .from('draws_lotomania')
            .select('numbers')
            .eq('contest_number', targetContest)
            .maybeSingle()
        ).data
      : (
          await supabase
            .from('draws')
            .select('numbers, prize_14_value, prize_15_value')
            .eq('contest_number', targetContest)
            .maybeSingle()
        ).data;

    const rowsToInsert = uniqueTicketsToSave.map((nums) => {
      const cost = isLotomania
        ? lotomaniaBetCost
        : Number(((TICKET_SIZE_METRICS[nums.length]?.combos ?? 1) * baseBetCost).toFixed(2));

      let isChecked = false;
      let hits: number | null = null;
      let prizeWon = 0;

      if (existingDraw && Array.isArray(existingDraw.numbers)) {
        isChecked = true;
        const drawnSet = new Set(existingDraw.numbers.map(Number));
        hits = nums.filter((n) => drawnSet.has(n)).length;

        if (!isLotomania) {
          const lfDraw = existingDraw as { prize_14_value?: number; prize_15_value?: number };
          if (hits === 11) prizeWon = Number(settings?.prize_11 ?? 7);
          else if (hits === 12) prizeWon = Number(settings?.prize_12 ?? 14);
          else if (hits === 13) prizeWon = Number(settings?.prize_13 ?? 35);
          else if (hits === 14) prizeWon = Number(lfDraw.prize_14_value ?? 0);
          else if (hits === 15) prizeWon = Number(lfDraw.prize_15_value ?? 0);
        }
      }

      return {
        user_id: userId,
        cycle_id: activeCycle!.id,
        target_contest: targetContest,
        mode: safeEnumMode,
        numbers: nums,
        fixed_numbers: matrixNumbers,
        bet_cost: cost,
        is_checked: isChecked,
        hits,
        prize_won: prizeWon,
      };
    });

    const { error: insertErr } = await supabase
      .from('generated_tickets')
      .insert(rowsToInsert);

    if (insertErr) {
      return NextResponse.json(
        { success: false, error: `Erro ao gravar bilhetes: ${insertErr.message}` },
        { status: 500 }
      );
    }

    const { data: cycleTickets } = await supabase
      .from('generated_tickets')
      .select('target_contest, bet_cost, prize_won')
      .eq('cycle_id', activeCycle.id);

    let syncedInvested = 0;
    let syncedWon = 0;
    const distinctContests = new Set<number>();
    for (const t of cycleTickets || []) {
      syncedInvested += Number(t.bet_cost ?? 0);
      syncedWon += Number(t.prize_won ?? 0);
      if (t.target_contest) distinctContests.add(Number(t.target_contest));
    }

    await supabase
      .from('user_cycles')
      .update({
        contests_played: distinctContests.size,
        total_invested: Number(syncedInvested.toFixed(2)),
        total_won: Number(syncedWon.toFixed(2)),
      })
      .eq('id', activeCycle.id);

    return NextResponse.json({
      success: true,
      savedCount: uniqueTicketsToSave.length,
      duplicatesSkipped,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro interno ao salvar.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
