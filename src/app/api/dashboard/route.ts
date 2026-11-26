import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, TICKET_SIZE_METRICS } from '@/lib/config/plans';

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
    let recentTickets: unknown[] = [];

    if (userId) {
      const { data: cycle } = await supabase
        .from('user_cycles')
        .select('*')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      activeCycle = cycle;

      const { data: tickets } = await supabase
        .from('generated_tickets')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(40);
      recentTickets = tickets || [];
    }

    const drawnNumbersMap: Record<number, number[]> = {};
    for (const d of draws || []) {
      drawnNumbersMap[d.contest_number] = d.numbers;
    }

    return NextResponse.json({
      success: true,
      profile,
      settings: settings || { paywall_enabled: false },
      draws: draws || [],
      activeCycle: activeCycle || null,
      recentTickets,
      drawnNumbersMap,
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

    if (body.action === 'close_cycle' && body.cycleId) {
      const { error } = await supabase
        .from('user_cycles')
        .update({ status: 'completed' })
        .eq('id', body.cycleId);
      if (error) throw new Error(error.message);
    }

    if (body.action === 'update_target' && body.cycleId && body.targetContests) {
      const { error } = await supabase
        .from('user_cycles')
        .update({ target_contests: Math.max(1, Number(body.targetContests)) })
        .eq('id', body.cycleId);
      if (error) throw new Error(error.message);
    }

    if (body.action === 'delete_ticket' && body.ticketId) {
      const { data: ticket } = await supabase
        .from('generated_tickets')
        .select('id, cycle_id, cost, prize_won')
        .eq('id', body.ticketId)
        .maybeSingle();

      if (ticket) {
        await supabase.from('generated_tickets').delete().eq('id', ticket.id);

        if (ticket.cycle_id) {
          const { data: cycle } = await supabase
            .from('user_cycles')
            .select('total_invested, total_won')
            .eq('id', ticket.cycle_id)
            .maybeSingle();

          if (cycle) {
            const newInvested = Math.max(0, Number(cycle.total_invested) - Number(ticket.cost || 0));
            const newWon = Math.max(0, Number(cycle.total_won) - Number(ticket.prize_won || 0));
            await supabase
              .from('user_cycles')
              .update({ total_invested: newInvested, total_won: newWon })
              .eq('id', ticket.cycle_id);
          }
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
      const plan = getPlanById(prof?.plan_tier || 'weekly');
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
        .select('id, total_invested, total_won')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!activeCycle) {
        const { data: newCycle, error: cErr } = await supabase
          .from('user_cycles')
          .insert({
            user_id: userId,
            cycle_number: 1,
            start_contest: targetContest,
            target_contests: cycleGoal,
            contests_played: 1,
            total_invested: 0,
            total_won: 0,
            status: 'active',
          })
          .select('id, total_invested, total_won')
          .single();
        if (cErr) throw new Error(cErr.message);
        activeCycle = newCycle;
      }

      const { data: existingDraw } = await supabase
        .from('draws')
        .select('numbers, prize_14_value, prize_15_value')
        .eq('contest_number', targetContest)
        .maybeSingle();

      let batchCost = 0;
      let batchPrize = 0;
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
        batchCost += singleCost;
        batchPrize += prizeWon;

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

      await supabase
        .from('user_cycles')
        .update({
          total_invested: Number(activeCycle.total_invested) + batchCost,
          total_won: Number(activeCycle.total_won) + batchPrize,
        })
        .eq('id', activeCycle.id);
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao atualizar dados.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
