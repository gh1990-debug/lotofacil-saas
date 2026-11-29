import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  CustomLabOptions,
  runCustomLabEngine,
  runV41Engine,
} from '@/lib/engine/v4-1-engine';
import { getPlanById, TICKET_SIZE_METRICS } from '@/lib/config/plans';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const userId: string = body.userId;
    const mode: 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab' | 'sniper_15' =
      body.mode || 'v4_1_pure';
    const requestedCount = Math.max(1, Math.min(100, Number(body.ticketCount || 10)));
    const requestedSize = Math.max(15, Math.min(20, Number(body.ticketSize || 15)));
    const diversifyBolao = Boolean(body.diversifyBolao);
    const useMirrorShield = Boolean(body.useMirrorShield);
    const batchNumber = Math.max(1, Number(body.batchNumber || 1));
    const saveToLedger = Boolean(body.saveToLedger);
    const estimatedPrize = Number(body.estimatedPrize || 0);
    const jackpotTier = body.jackpotTier as 'REGULAR' | 'ACCUMULATED' | 'SPECIAL' | undefined;
    const cycleTargetContests = Math.max(
      1,
      Math.min(200, Number(body.cycleTargetContests || 24))
    );

    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Usuário não identificado.' },
        { status: 401 }
      );
    }

    const supabase = createAdminClient();

    const [{ data: profile }, { data: settings }] = await Promise.all([
      supabase
        .from('profiles')
        .select('is_admin, plan_tier, subscription_status, subscription_expires_at')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('system_settings')
        .select('paywall_enabled, base_bet_cost')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const isAdmin = Boolean(profile?.is_admin);
    const paywallEnabled = Boolean(settings?.paywall_enabled);
    const baseBetCost = Number(settings?.base_bet_cost ?? 3.5);
    const currentPlan = getPlanById(profile?.plan_tier || 'free');
    if (!isAdmin && currentPlan.id === 'free') {
      return NextResponse.json(
        {
          success: false,
          error:
            'A Conta Gratuita permite apenas conferir jogos e acompanhar resultados. Assine um plano para gerar bilhetes.',
        },
        { status: 403 }
      );
    }

    if (mode === 'sniper_15' && !isAdmin) {
      return NextResponse.json(
        {
          success: false,
          error: 'Modo Sniper15 em testes exclusivos para administração.',
        },
        { status: 403 }
      );
    }

    if (!isAdmin && paywallEnabled) {
      const isExpired =
        profile?.subscription_expires_at &&
        new Date(profile.subscription_expires_at).getTime() < Date.now();
      if (profile?.subscription_status !== 'active' || isExpired) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Sua assinatura está pendente ou vencida. Renove seu plano para gerar jogos.',
          },
          { status: 403 }
        );
      }
    }

    if (!isAdmin && mode === 'v4_1_elastic_full' && !currentPlan.allowElasticEngine) {
      return NextResponse.json(
        {
          success: false,
          error:
            'O Motor V4.1 Elástico está disponível a partir do Plano Semestral. Faça upgrade para liberar.',
        },
        { status: 403 }
      );
    }

    if (!isAdmin && diversifyBolao && !currentPlan.allowBolaoDiversify) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Diversificar Lotes Múltiplos (Bolão) está disponível a partir do Plano Semestral.',
        },
        { status: 403 }
      );
    }
    const maxAllowedTickets = isAdmin ? 100 : currentPlan.maxTicketsPerClick;
    if (requestedCount > maxAllowedTickets) {
      return NextResponse.json(
        {
          success: false,
          error: `Seu ${currentPlan.name} permite até ${maxAllowedTickets} cartões por clique.`,
        },
        { status: 403 }
      );
    }

    const maxAllowedSize = isAdmin ? 20 : currentPlan.maxTicketSize;
    if (requestedSize > maxAllowedSize) {
      return NextResponse.json(
        {
          success: false,
          error: `Volantes de ${requestedSize} dezenas exigem upgrade de plano (seu plano atual permite até ${maxAllowedSize} dezenas).`,
        },
        { status: 403 }
      );
    }

    const { data: draws, error: drawsError } = await supabase
      .from('draws')
      .select('contest_number, numbers')
      .order('contest_number', { ascending: true });

    if (drawsError || !draws || draws.length < 2) {
      return NextResponse.json(
        {
          success: false,
          error: 'Cadastre pelo menos 2 sorteios oficiais antes de gerar.',
        },
        { status: 400 }
      );
    }

    const allowManualMirror = isAdmin || currentPlan.allowElasticEngine;
    const effectiveMirror = allowManualMirror && useMirrorShield;

    let output;
    if (mode === 'custom_lab') {
      const customOpts: CustomLabOptions = {
        matrixSize: Number(body.customOptions?.matrixSize || 19),
        fixedCount: Number(body.customOptions?.fixedCount || 5),
        ticketCount: requestedCount,
        ticketSize: requestedSize,
        diversifyBolao,
        batchNumber,
        useMirrorShield: effectiveMirror,
      };
      output = runCustomLabEngine(draws, customOpts);
    } else {
      output = runV41Engine(
        draws,
        mode,
        requestedCount,
        requestedSize,
        diversifyBolao,
        batchNumber,
        {
          useMirrorShield: effectiveMirror,
          estimatedPrize,
          jackpotTier,
        }
      );
    }

    if (mode === 'sniper_15' && output.tickets.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            output.entryAdvisory?.actionMessage ||
            'Sniper15 bloqueado: aguarde a ativação do MODO CAÇA (compressão) para disparar.',
          entryAdvisory: output.entryAdvisory,
        },
        { status: 400 }
      );
    }
    if (saveToLedger && output.tickets.length > 0) {
      const combosCount = TICKET_SIZE_METRICS[requestedSize]?.combos ?? 1;
      const singleTicketCost = Number((combosCount * baseBetCost).toFixed(2));
      const totalCost = Number((output.tickets.length * singleTicketCost).toFixed(2));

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
            start_contest: output.analysis.targetContestNumber,
            target_contests: cycleTargetContests,
            contests_played: 0,
            total_invested: 0,
            total_won: 0,
            status: 'active',
          })
          .select('id, contests_played, total_invested')
          .single();

        if (cycleErr) {
          throw new Error(`Erro ao abrir ciclo no Livro-Caixa: ${cycleErr.message}`);
        }
        activeCycle = createdCycle;
      }

      if (activeCycle) {
        const { count: existingInContest } = await supabase
          .from('generated_tickets')
          .select('id', { count: 'exact', head: true })
          .eq('cycle_id', activeCycle.id)
          .eq('target_contest', output.analysis.targetContestNumber);

        const rowsToInsert = output.tickets.map((nums) => ({
          user_id: userId,
          cycle_id: activeCycle!.id,
          target_contest: output.analysis.targetContestNumber,
          mode,
          numbers: nums,
          bet_cost: singleTicketCost,
          is_checked: false,
        }));

        const { error: ticketsErr } = await supabase
          .from('generated_tickets')
          .insert(rowsToInsert);

        if (ticketsErr) {
          throw new Error(`Erro ao salvar cartões no Livro-Caixa: ${ticketsErr.message}`);
        }

        const { error: updateCycleErr } = await supabase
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

        if (updateCycleErr) {
          throw new Error(`Erro ao atualizar saldo do ciclo: ${updateCycleErr.message}`);
        }
      }
    }

    return NextResponse.json({
      success: true,
      ...output,
    });
  } catch (error: unknown) {
    const rawMsg =
      error instanceof Error ? error.message : 'Erro interno no motor.';
    return NextResponse.json({ success: false, error: rawMsg }, { status: 500 });
  }
}
