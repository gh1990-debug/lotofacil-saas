import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { generateTicketsEngine } from '@/lib/engine/solver';
import { CustomLabOptions, GenerationMode } from '@/lib/engine/types';
import { getPlanById, TICKET_SIZE_METRICS } from '@/lib/config/plans';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const userId: string | null = body.userId || null;
    const mode: GenerationMode = body.mode || 'v4_1_elastic_full';
    const customOptions: CustomLabOptions | undefined = body.customOptions;
    const saveToLedger: boolean = Boolean(body.saveToLedger);
    const cycleTargetContests: number = Math.max(1, Number(body.cycleTargetContests) || 24);
    const ticketSize: number = Math.min(Math.max(15, Number(body.ticketSize ?? 15)), 20);

    if (!userId) {
      throw new Error('Sessão expirada. Faça login novamente.');
    }

    const supabase = createAdminClient();

    const { data: profile } = await supabase
      .from('profiles')
      .select('id, is_admin, plan_tier, subscription_status')
      .eq('id', userId)
      .maybeSingle();

    const { data: settings } = await supabase
      .from('system_settings')
      .select('paywall_enabled, ticket_cost')
      .eq('id', 1)
      .maybeSingle();

    const isAdmin = Boolean(profile?.is_admin);
    const paywallOn = Boolean(settings?.paywall_enabled);

    if (!isAdmin && paywallOn && profile?.subscription_status !== 'active') {
      throw new Error('Sua assinatura está inativa. Ative um plano para continuar.');
    }

    const plan = getPlanById(profile?.plan_tier || 'weekly');

    // Trava 1: Motor V4.1 Elástico exclusivo a partir do Plano Mensal
    if (!isAdmin && mode === 'v4_1_elastic_full' && !plan.allowElasticEngine) {
      throw new Error(
        'O Motor V4.1 Elástico é exclusivo a partir do Plano Mensal. Faça upgrade no botão do seu plano no topo!'
      );
    }

    // Trava 2: Quantidade de dezenas por cartão (15, 17 ou 20 conforme plano)
    const maxSizeAllowed = isAdmin ? 20 : plan.maxTicketSize;
    if (ticketSize > maxSizeAllowed) {
      throw new Error(
        `Volantes com ${ticketSize} dezenas são exclusivos dos planos ${
          ticketSize <= 17 ? 'Semestral e Anual' : 'Anual'
        }.`
      );
    }

    // Trava 3: Cartões simultâneos por clique
    const maxAllowed = isAdmin ? 100 : plan.maxTicketsPerClick;
    const requestedTickets = Math.max(1, Number(body.ticketCount ?? customOptions?.ticketCount ?? 5));

    if (requestedTickets > maxAllowed) {
      throw new Error(
        `Seu ${plan.name} permite até ${maxAllowed} cartões por clique (com gerações ilimitadas!).`
      );
    }

    const effectiveOptions: CustomLabOptions = {
      matrixSize: customOptions?.matrixSize ?? 19,
      customMatrix: customOptions?.customMatrix,
      fixedCount: customOptions?.fixedCount ?? 5,
      customFixed: customOptions?.customFixed,
      ticketCount: requestedTickets,
      ticketSize,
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

    if (drawsError) throw new Error(`Erro ao ler concursos: ${drawsError.message}`);
    if (!draws || draws.length === 0) {
      throw new Error('Aguardando cadastro dos sorteios oficiais pelo administrador.');
    }

    const result = generateTicketsEngine(draws, mode, effectiveOptions);
    let savedCycleId: string | null = null;

    if (saveToLedger && result.tickets.length > 0) {
      const baseTicketCost = Number(settings?.ticket_cost ?? 3.5);
      const comboMultiplier = TICKET_SIZE_METRICS[ticketSize]?.combos ?? 1;
      const singleTicketCost = baseTicketCost * comboMultiplier;
      const batchCost = singleTicketCost * result.tickets.length;

      let { data: activeCycle } = await supabase
        .from('user_cycles')
        .select('id, contests_played, total_invested, target_contests')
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
          ticket_size: ticketSize,
          numbers: nums,
          fixed_numbers: result.analysis.fixedNumbers,
          cost: singleTicketCost,
          is_checked: false,
        }));

        const { error: insertErr } = await supabase.from('generated_tickets').insert(ticketRows);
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
      savedCycleId,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro interno ao gerar bilhetes.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
