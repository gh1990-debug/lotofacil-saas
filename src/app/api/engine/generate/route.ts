import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { generateTicketsEngine } from '@/lib/engine/solver';
import { CustomLabOptions, GenerationMode } from '@/lib/engine/types';

function getMaxTicketsByPlan(planTier: string, isAdmin: boolean): number {
  if (isAdmin) return 100;
  if (planTier === 'annual') return 30;
  if (planTier === 'monthly') return 15;
  return 6; // weekly ou teste
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const mode: GenerationMode = body.mode || 'v4_1_elastic_full';
    const customOptions: CustomLabOptions | undefined = body.customOptions;
    const saveToLedger: boolean = Boolean(body.saveToLedger);
    const cycleTargetContests: number = Math.max(
      1,
      Number(body.cycleTargetContests) || 24
    );

    const supabase = createAdminClient();

    // Verifica perfil e teto de jogos do plano
    const { data: firstProfile } = await supabase
      .from('profiles')
      .select('id, is_admin, plan_tier')
      .limit(1)
      .maybeSingle();

    const isAdmin = firstProfile ? Boolean(firstProfile.is_admin) : true;
    const planTier = firstProfile?.plan_tier || 'weekly';
    const maxAllowed = getMaxTicketsByPlan(planTier, isAdmin);

    const requestedTickets = Math.max(
      1,
      Number(body.ticketCount ?? customOptions?.ticketCount ?? 5)
    );

    if (requestedTickets > maxAllowed) {
      throw new Error(
        `Seu plano (${planTier.toUpperCase()}) permite até ${maxAllowed} jogos por geração. Faça upgrade para liberar mais cartões.`
      );
    }

    const effectiveOptions: CustomLabOptions = {
      matrixSize: customOptions?.matrixSize ?? 19,
      customMatrix: customOptions?.customMatrix,
      fixedCount: customOptions?.fixedCount ?? 5,
      customFixed: customOptions?.customFixed,
      ticketCount: requestedTickets,
      filters: customOptions?.filters ?? {
        parity: true,
        frame: true,
        sum: true,
        consecutives: true,
        repeatedFromPrev: true,
        minDistanceDelta: 3,
      },
    };

    const { data: draws, error: drawsError } = await supabase
      .from('draws')
      .select('contest_number, draw_date, numbers, repeated_from_prev')
      .order('contest_number', { ascending: false })
      .limit(20);

    if (drawsError) {
      throw new Error(`Erro ao ler concursos: ${drawsError.message}`);
    }

    if (!draws || draws.length === 0) {
      throw new Error('Cadastre os sorteios recentes primeiro.');
    }

    const result = generateTicketsEngine(draws, mode, effectiveOptions);
    let savedCycleId: string | null = null;

    if (saveToLedger && result.tickets.length > 0) {
      const { data: settings } = await supabase
        .from('system_settings')
        .select('ticket_cost')
        .eq('id', 1)
        .maybeSingle();

      const ticketCost = Number(settings?.ticket_cost ?? 3.5);
      const batchCost = ticketCost * result.tickets.length;
      const userId = firstProfile?.id ?? null;

      let { data: activeCycle } = await supabase
        .from('user_cycles')
        .select('id, contests_played, total_invested, target_contests')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!activeCycle) {
        const { data: lastCycle } = await supabase
          .from('user_cycles')
          .select('cycle_number')
          .order('cycle_number', { ascending: false })
          .limit(1)
          .maybeSingle();

        const nextCycleNum = (lastCycle?.cycle_number ?? 0) + 1;

        const { data: newCycle, error: cycleErr } = await supabase
          .from('user_cycles')
          .insert({
            user_id: userId,
            cycle_number: nextCycleNum,
            start_contest: result.analysis.targetContestNumber,
            target_contests: cycleTargetContests,
            contests_played: 0,
            total_invested: 0,
            total_won: 0,
            status: 'active',
          })
          .select('id, contests_played, total_invested, target_contests')
          .single();

        if (cycleErr) throw new Error(cycleErr.message);
        activeCycle = newCycle;
      }

      if (activeCycle) {
        savedCycleId = activeCycle.id;

        const ticketRows = result.tickets.map((nums) => ({
          user_id: userId,
          cycle_id: activeCycle!.id,
          target_contest: result.analysis.targetContestNumber,
          mode,
          engine_state: result.analysis.state,
          numbers: nums,
          fixed_numbers: result.analysis.fixedNumbers,
          cost: ticketCost,
          is_checked: false,
        }));

        const { error: insertErr } = await supabase
          .from('generated_tickets')
          .insert(ticketRows);

        if (insertErr) throw new Error(insertErr.message);

        const nextPlayed = activeCycle.contests_played + 1;
        const goal = activeCycle.target_contests || cycleTargetContests;

        await supabase
          .from('user_cycles')
          .update({
            contests_played: nextPlayed,
            total_invested: Number(activeCycle.total_invested) + batchCost,
            status: nextPlayed >= goal ? 'completed' : 'active',
          })
          .eq('id', activeCycle.id);
      }
    }

    return NextResponse.json({
      success: true,
      ...result,
      maxAllowedTickets: maxAllowed,
      savedCycleId,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro interno ao gerar bilhetes.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
