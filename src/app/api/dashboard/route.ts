import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, TICKET_SIZE_METRICS } from '@/lib/config/plans';
import { buildHistoricalAuditReports } from '@/lib/engine/audit-report';
import { buildLotomaniaAuditReports } from '@/lib/lotomania-engine/audit-report-lm';

import {
  adjustCycleBankroll,
  getRolloverOpeningBankroll,
  resequenceModalityCycles,
} from '@/lib/bankroll/cycle-bankroll';

async function recalculateCycleFromTickets(
  supabase: ReturnType<typeof createAdminClient>,
  cycleId: string
) {
  const { data: cycleTickets } = await supabase
    .from('generated_tickets')
    .select('target_contest, numbers, cost, bet_cost, prize_won')
    .eq('cycle_id', cycleId);

  const list = cycleTickets || [];
  let totalInvested = 0;
  let totalWon = 0;
  const distinctContests = new Set<number>();

  for (const t of list) {
    const isLm = Array.isArray(t.numbers) && t.numbers.length === 50;
    const unitCost = isLm ? 3.0 : Number(t.cost ?? t.bet_cost ?? 3.5);
    totalInvested += unitCost;
    totalWon += Number(t.prize_won ?? 0);
    if (t.target_contest) {
      distinctContests.add(Number(t.target_contest));
    }
  }


  const cleanInvested = Number(totalInvested.toFixed(2));
  const cleanWon = Number(totalWon.toFixed(2));
  const contestsPlayed = distinctContests.size;

  await supabase
    .from('user_cycles')
    .update({
      total_invested: cleanInvested,
      total_won: cleanWon,
      contests_played: contestsPlayed,
    })
    .eq('id', cycleId);

  return {
    total_invested: cleanInvested,
    total_won: cleanWon,
    contests_played: contestsPlayed,
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const supabase = createAdminClient();

    let profile = null;
    if (userId) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();
      profile = prof;
    }

    const { data: settings } = await supabase
      .from('system_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    const { data: draws, error: drawsError } = await supabase
      .from('draws')
      .select(
        'contest_number, draw_date, numbers, even_count, odd_count, frame_count, sum_total, repeated_from_prev'
      )
      .order('contest_number', { ascending: false })
      .limit(25);

    if (drawsError) throw new Error(drawsError.message);

    let activeCycle = null;
    let activeCycleLf = null;
    let activeCycleLm = null;
    let closedCycles: unknown[] = [];
    let recentTickets: unknown[] = [];

    if (userId) {
      const { data: activeList } = await supabase
        .from('user_cycles')
        .select('*')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: false });

      const rawLfCycle =
        (activeList || []).find((c) => Number(c.start_contest ?? 0) !== -2) || null;
      const rawLmCycle =
        (activeList || []).find((c) => Number(c.start_contest) === -2) || null;

      const activeIds: string[] = [];

      if (rawLfCycle) {
        const syncedLf = await recalculateCycleFromTickets(supabase, rawLfCycle.id);
        activeCycleLf = {
          ...rawLfCycle,
          total_invested: syncedLf.total_invested,
          total_won: syncedLf.total_won,
          contests_played: syncedLf.contests_played,
        };
        activeIds.push(rawLfCycle.id);
      }

      if (rawLmCycle) {
        const syncedLm = await recalculateCycleFromTickets(supabase, rawLmCycle.id);
        activeCycleLm = {
          ...rawLmCycle,
          total_invested: syncedLm.total_invested,
          total_won: syncedLm.total_won,
          contests_played: syncedLm.contests_played,
        };
        activeIds.push(rawLmCycle.id);
      }

      activeCycle = activeCycleLf || activeCycleLm || null;

      if (activeIds.length > 0) {
        const { data: tickets } = await supabase
          .from('generated_tickets')
          .select('*')
          .eq('user_id', userId)
          .in('cycle_id', activeIds)
          .order('created_at', { ascending: false })
          .limit(300);
        recentTickets = tickets || [];
      } else {
        const { data: tickets } = await supabase
          .from('generated_tickets')
          .select('*')
          .eq('user_id', userId)
          .is('cycle_id', null)
          .order('created_at', { ascending: false })
          .limit(60);
        recentTickets = tickets || [];
      }

      const { data: pastCycles } = await supabase
        .from('user_cycles')
        .select('*')
        .eq('user_id', userId)
        .neq('status', 'active')
        .order('cycle_number', { ascending: false })
        .limit(60);
      closedCycles = pastCycles || [];
    }

    const drawnNumbersMap: Record<number, number[]> = {};
    for (const d of draws || []) {
      drawnNumbersMap[d.contest_number] = d.numbers;
    }

    const { data: lmDraws } = await supabase
      .from('draws_lotomania')
      .select('contest_number, numbers')
      .order('contest_number', { ascending: false })
      .limit(40);

    const lotomaniaDrawnMap: Record<number, number[]> = {};
    for (const ld of lmDraws || []) {
      lotomaniaDrawnMap[ld.contest_number] = ld.numbers;
    }

    if (Array.isArray(recentTickets) && recentTickets.length > 0) {
      for (const item of recentTickets as Array<{
        id: string;
        target_contest: number;
        numbers: number[];
        is_checked: boolean;
        hits: number | null;
      }>) {
        if (
          !item.is_checked &&
          Array.isArray(item.numbers) &&
          item.numbers.length === 50 &&
          Array.isArray(lotomaniaDrawnMap[item.target_contest])
        ) {
          const drawnSet = new Set(lotomaniaDrawnMap[item.target_contest].map(Number));
          const hits = item.numbers.filter((n) => drawnSet.has(Number(n))).length;
          item.is_checked = true;
          item.hits = hits;
          await supabase
            .from('generated_tickets')
            .update({ is_checked: true, hits })
            .eq('id', item.id);
        }
      }
    }

    const {
      reports: auditReports,
      matrixByContest,
      summary: auditSummary,
    } = buildHistoricalAuditReports(draws || [], 20);

    const {
      reports: lmAuditReports,
      summary: lmAuditSummary,
    } = buildLotomaniaAuditReports(lmDraws || [], 15);

    return NextResponse.json({
      success: true,
      profile,
      settings: settings || { paywall_enabled: false },
      draws: draws || [],
      activeCycle: activeCycle || null,
      activeCycleLf: activeCycleLf || null,
      activeCycleLm: activeCycleLm || null,
      closedCycles,
      recentTickets,
      drawnNumbersMap,
      lotomaniaDrawnMap,
      matrixByContest,
      auditReports,
      auditSummary,
      lmAuditReports,
      lmAuditSummary,
    });

  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao carregar painel.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const userId: string | null = body.userId || null;
    const supabase = createAdminClient();

    if (body.action === 'toggle_paywall' && userId) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', userId)
        .maybeSingle();
      if (!prof?.is_admin) throw new Error('Apenas o ADM pode alterar o paywall.');

      const { error } = await supabase
        .from('system_settings')
        .update({ paywall_enabled: Boolean(body.paywallEnabled) })
        .eq('id', 1);
      if (error) throw new Error(error.message);
    }

    if (
      userId &&
      [
        'close_cycle',
        'delete_closed_cycle',
        'reopen_closed_cycle',
        'update_target',
        'update_goal',
        'adjust_bankroll',
        'delete_ticket',
        'delete_contest_tickets',
        'add_external_ticket',
      ].includes(body.action)
    ) {
      const { data: profCheck } = await supabase
        .from('profiles')
        .select('is_admin, plan_tier')
        .eq('id', userId)
        .maybeSingle();
      const planCheck = getPlanById(profCheck?.plan_tier || 'free');
      if (!profCheck?.is_admin && !planCheck.allowLedgerAndCycle) {
        throw new Error('O Livro-Caixa e Planejamento de Ciclo são liberados a partir do Plano Mensal.');
      }
    }

    if (body.action === 'close_cycle' && body.cycleId) {
      await recalculateCycleFromTickets(supabase, body.cycleId);
      const { error } = await supabase
        .from('user_cycles')
        .update({ status: 'completed' })
        .eq('id', body.cycleId);
      if (error) throw new Error(error.message);
    }

    if (body.action === 'adjust_bankroll' && userId) {
      await adjustCycleBankroll(supabase, {
        userId,
        modality: body.modality === 'lotomania' ? 'lotomania' : 'lotofacil',
        cycleId: body.cycleId || null,
        operation: body.operation === 'withdraw' ? 'withdraw' : 'deposit',
        amount: Number(body.amount || 0),
        defaultGoal: Number(body.targetContests || 24),
      });
    }

    if (body.action === 'delete_closed_cycle' && userId && body.cycleId) {
      const { data: targetToDelete } = await supabase
        .from('user_cycles')
        .select('id, start_contest')
        .eq('user_id', userId)
        .eq('id', body.cycleId)
        .maybeSingle();

      const isLmDel = Number(targetToDelete?.start_contest) === -2;

      await supabase
        .from('generated_tickets')
        .delete()
        .eq('user_id', userId)
        .eq('cycle_id', body.cycleId);

      const { error } = await supabase
        .from('user_cycles')
        .delete()
        .eq('user_id', userId)
        .eq('id', body.cycleId)
        .neq('status', 'active');
      if (error) throw new Error(error.message);

      if (targetToDelete) {
        await resequenceModalityCycles(supabase, userId, isLmDel);
      }
    }

    if (body.action === 'reopen_closed_cycle' && userId && body.cycleId) {
      const { data: targetCycle } = await supabase
        .from('user_cycles')
        .select('id, start_contest')
        .eq('user_id', userId)
        .eq('id', body.cycleId)
        .maybeSingle();

      if (!targetCycle) throw new Error('Ciclo salvo não encontrado.');

      const isLmTarget = Number(targetCycle.start_contest) === -2;

      const { data: currentActives } = await supabase
        .from('user_cycles')
        .select('id, start_contest, total_invested, contests_played')
        .eq('user_id', userId)
        .eq('status', 'active');

      for (const act of currentActives || []) {
        const sameModality = isLmTarget
          ? Number(act.start_contest) === -2
          : Number(act.start_contest ?? 0) !== -2;

        if (sameModality && act.id !== targetCycle.id) {
          if (Number(act.total_invested || 0) === 0 && Number(act.contests_played || 0) === 0) {
            await supabase.from('user_cycles').delete().eq('id', act.id);
          } else {
            await supabase
              .from('user_cycles')
              .update({ status: 'completed' })
              .eq('id', act.id);
          }
        }
      }

      const { error: reopenErr } = await supabase
        .from('user_cycles')
        .update({ status: 'active' })
        .eq('id', targetCycle.id)
        .eq('user_id', userId);
      if (reopenErr) throw new Error(reopenErr.message);

      await recalculateCycleFromTickets(supabase, targetCycle.id);
      await resequenceModalityCycles(supabase, userId, isLmTarget);
    }

    if ((body.action === 'update_target' || body.action === 'update_goal') && body.targetContests) {
      const nextTarget = Math.min(200, Math.max(1, Number(body.targetContests)));
      const isLmModality = body.modality === 'lotomania';

      if (body.cycleId) {
        const { error } = await supabase
          .from('user_cycles')
          .update({ target_contests: nextTarget })
          .eq('id', body.cycleId);
        if (error) throw new Error(error.message);
      } else if (userId) {
        const openingBankroll = await getRolloverOpeningBankroll(
          supabase,
          userId,
          isLmModality
        );

        const { data: allModCycles } = await supabase
          .from('user_cycles')
          .select('cycle_number, start_contest')
          .eq('user_id', userId)
          .order('cycle_number', { ascending: false });

        const sameModCycles = (allModCycles || []).filter((c) =>
          isLmModality ? Number(c.start_contest) === -2 : Number(c.start_contest ?? 0) !== -2
        );
        const nextCycleNum = (sameModCycles.at(0)?.cycle_number || 0) + 1;

        const { error } = await supabase.from('user_cycles').insert({
          user_id: userId,
          cycle_number: nextCycleNum,
          start_contest: isLmModality ? -2 : 0,
          target_contests: nextTarget,
          contests_played: 0,
          total_invested: 0,
          total_won: 0,
          opening_bankroll: openingBankroll,
          bankroll_adjustments: 0,
          status: 'active',
        });
        if (error) throw new Error(error.message);
      }
    }


    if (body.action === 'delete_ticket' && body.ticketId) {
      const { data: ticket } = await supabase
        .from('generated_tickets')
        .select('id, cycle_id')
        .eq('id', body.ticketId)
        .maybeSingle();

      if (ticket) {
        await supabase.from('generated_tickets').delete().eq('id', ticket.id);
        if (ticket.cycle_id) {
          await recalculateCycleFromTickets(supabase, ticket.cycle_id);
        }
      }
    }

    if (body.action === 'delete_contest_tickets' && userId && body.targetContest) {
      const contestNum = Number(body.targetContest);
      let query = supabase
        .from('generated_tickets')
        .select('id, cycle_id')
        .eq('user_id', userId)
        .eq('target_contest', contestNum);

      if (body.cycleId) {
        query = query.eq('cycle_id', body.cycleId);
      }

      const { data: ticketsToDel } = await query;

      if (ticketsToDel && ticketsToDel.length > 0) {
        const idsToDel = ticketsToDel.map((t) => t.id);
        await supabase
          .from('generated_tickets')
          .delete()
          .in('id', idsToDel);

        const affectedCycleIds = new Set<string>();
        for (const t of ticketsToDel) {
          if (t.cycle_id) affectedCycleIds.add(t.cycle_id);
        }

        for (const cId of affectedCycleIds) {
          await recalculateCycleFromTickets(supabase, cId);
        }
      }
    }

    if (body.action === 'add_external_ticket') {
      if (!userId) throw new Error('Usuário não identificado.');
      const targetContest = Number(body.targetContest);
      const rawTicketsList: number[][] = Array.isArray(body.ticketsList)
        ? body.ticketsList
        : Array.isArray(body.numbers)
        ? [body.numbers]
        : [];

      if (!targetContest || rawTicketsList.length === 0 || rawTicketsList.length > 10) {
        throw new Error('Informe o concurso e entre 1 e 10 bilhetes válidos.');
      }

      const { data: prof } = await supabase
        .from('profiles')
        .select('is_admin, plan_tier')
        .eq('id', userId)
        .maybeSingle();

      const isAdmin = Boolean(prof?.is_admin);
      const plan = getPlanById(prof?.plan_tier || 'free');
      const maxAllowedSize = isAdmin ? 20 : plan.maxTicketSize;

      const cleanedTickets = rawTicketsList.map((rawNums, idx) => {
        const sorted = Array.from(new Set((rawNums || []).map(Number)))
          .filter((n) => n >= 1 && n <= 25)
          .sort((a, b) => a - b);

        if (sorted.length < 15 || sorted.length > 20) {
          throw new Error(`Bilhete #${idx + 1}: precisa ter entre 15 e 20 dezenas válidas.`);
        }
        if (sorted.length > maxAllowedSize) {
          throw new Error(
            `Bilhete #${idx + 1} (${sorted.length} dez.): seu ${plan.name} permite até ${maxAllowedSize} dezenas por cartão.`
          );
        }
        return sorted;
      });

      const { data: settings } = await supabase
        .from('system_settings')
        .select('ticket_cost, prize_11, prize_12, prize_13')
        .eq('id', 1)
        .maybeSingle();

      const baseTicketCost = Number(settings?.ticket_cost ?? 3.5);
      const cycleGoal = Math.max(1, Number(body.cycleTargetContests) || 24);

      let { data: activeCycle } = await supabase
        .from('user_cycles')
        .select('id')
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
        const { data: newCycle, error: cErr } = await supabase
          .from('user_cycles')
          .insert({
            user_id: userId,
            cycle_number: nextCycleNum,
            start_contest: targetContest,
            target_contests: cycleGoal,
            contests_played: 1,
            total_invested: 0,
            total_won: 0,
            status: 'active',
          })
          .select('id')
          .single();
        if (cErr) throw new Error(cErr.message);
        activeCycle = newCycle;
      }

      const { data: existingDraw } = await supabase
        .from('draws')
        .select('numbers, prize_14_value, prize_15_value')
        .eq('contest_number', targetContest)
        .maybeSingle();

      const rowsToInsert = cleanedTickets.map((sorted) => {
        let isChecked = false;
        let hits: number | null = null;
        let prizeWon = 0;

        if (existingDraw && Array.isArray(existingDraw.numbers)) {
          isChecked = true;
          const drawnSet = new Set(existingDraw.numbers);
          hits = sorted.filter((n) => drawnSet.has(n)).length;
          if (hits === 11) prizeWon = Number(settings?.prize_11 ?? 7);
          else if (hits === 12) prizeWon = Number(settings?.prize_12 ?? 14);
          else if (hits === 13) prizeWon = Number(settings?.prize_13 ?? 35);
          else if (hits === 14) prizeWon = Number(existingDraw.prize_14_value ?? 0);
          else if (hits === 15) prizeWon = Number(existingDraw.prize_15_value ?? 0);
        }

        const multiplier = TICKET_SIZE_METRICS[sorted.length]?.combos ?? 1;
        const singleCost = baseTicketCost * multiplier;

        return {
          user_id: userId,
          cycle_id: activeCycle!.id,
          target_contest: targetContest,
          mode: `${body.mode || 'custom_lab'}_externo`,
          engine_state: 'EXTERNO',
          ticket_size: sorted.length,
          numbers: sorted,
          fixed_numbers: [],
          cost: singleCost,
          is_checked: isChecked,
          hits,
          prize_won: prizeWon,
        };
      });

      const { error: insErr } = await supabase.from('generated_tickets').insert(rowsToInsert);
      if (insErr) throw new Error(insErr.message);

      await recalculateCycleFromTickets(supabase, activeCycle.id);
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao atualizar dados.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
