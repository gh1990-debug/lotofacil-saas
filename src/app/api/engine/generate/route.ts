import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById } from '@/lib/config/plans';
import { runLotoEngineV5 } from '@/lib/lotofacil-engine';
import { hashSeed } from '@/lib/lotofacil-engine/core';
import {
  allocateEqualitarianTicketsV67,
  buildMasterPoolV67,
  EngineV67Type,
} from '@/lib/lotofacil-engine/pool-v67';
import { routeLotomaniaGeneration } from '@/lib/lotomania-engine/engine-router';
import { EngineMode, HistoricalDraw } from '@/lib/lotofacil-engine/types';
import { DrawLM } from '@/lib/lotomania-engine/core-lm';

export async function GET() {
  try {
    const supabase = createAdminClient();
    const { data: lmRows } = await supabase
      .from('draws_lotomania')
      .select('contest_number, draw_date, numbers')
      .order('contest_number', { ascending: false })
      .limit(10);

    if (!lmRows || lmRows.length < 3) {
      return NextResponse.json({
        success: true,
        regime: 'TRANSIÇÃO-TÉRMICA',
        stars: 3,
        recommendedEngine: 'DYNAMIC_124',
        recommendedTickets: 6,
        targetContestNumber: 1,
      });
    }

    const drawsDesc: DrawLM[] = lmRows.map((r) => ({
      concurso: Number(r.contest_number),
      data: String(r.draw_date || ''),
      dezenas: Array.isArray(r.numbers) ? r.numbers.map(Number) : [],
    }));

    const routed = routeLotomaniaGeneration({
      drawsDesc,
      targetConcurso: drawsDesc[0].concurso + 1,
      userId: 'preview',
      plan: 'PRO_MULTI',
      allowSupernova: true,
      customTicketCount: 1,
    });

    return NextResponse.json({
      success: true,
      regime: routed.regime,
      stars: routed.stars,
      recommendedEngine: routed.recommendedEngine,
      recommendedTickets: routed.recommendedTickets,
      targetContestNumber: drawsDesc[0].concurso + 1,
    });
  } catch {
    return NextResponse.json({
      success: true,
      regime: 'TRANSIÇÃO-TÉRMICA',
      stars: 3,
      recommendedEngine: 'DYNAMIC_124',
      recommendedTickets: 6,
      targetContestNumber: 1,
    });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const userId = String(body.userId || '').trim();
    const modality = body.modality === 'lotomania' ? 'lotomania' : 'lotofacil';

    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Usuário não autenticado.' },
        { status: 401 }
      );
    }

    const supabase = createAdminClient();
    const { data: profile } = await supabase
      .from('profiles')
      .select('plan_tier, is_admin, subscription_status')
      .eq('id', userId)
      .maybeSingle();

    const isAdmin = Boolean(profile?.is_admin);
    const plan = getPlanById(profile?.plan_tier || 'free');

    if (modality === 'lotomania') {
      if (!isAdmin && !plan.allowLotomaniaEngine) {
        return NextResponse.json(
          {
            success: false,
            error: 'Lotomania Engine v1.8 disponível a partir do Plano Mensal.',
          },
          { status: 403 }
        );
      }

      const allowSupernova = Boolean(isAdmin || plan.allowSniperEngine);
      if (body.bankrollMode === 'CONSERVATIVE_5STAR' && !allowSupernova) {
        return NextResponse.json(
          {
            success: false,
            error: '🔥 Motor Supernova exclusivo para assinantes do Trimestral Pro.',
          },
          { status: 403 }
        );
      }

      const { data: lmRows, error: lmErr } = await supabase
        .from('draws_lotomania')
        .select('contest_number, draw_date, numbers')
        .order('contest_number', { ascending: false })
        .limit(40);

      if (lmErr || !lmRows || lmRows.length < 3) {
        return NextResponse.json(
          {
            success: false,
            error: 'Base de concursos da Lotomania insuficiente (mínimo 3 concursos).',
          },
          { status: 400 }
        );
      }

      const drawsDesc: DrawLM[] = lmRows.map((r) => ({
        concurso: Number(r.contest_number),
        data: String(r.draw_date || ''),
        dezenas: Array.isArray(r.numbers) ? r.numbers.map(Number) : [],
      }));

      const targetConcurso = drawsDesc[0].concurso + 1;
      const planTier =
        isAdmin || plan.allowLotomaniaEngine ? 'PRO_MULTI' : 'ESSENCIAL';

      const maxLmAllowed = isAdmin ? 50 : Math.max(1, plan.maxTicketsPerClick || 15);
      const requestedLmCount = Math.min(
        maxLmAllowed,
        Math.max(1, Number(body.ticketCount ?? body.quantity ?? 6))
      );

      const allowManualEi = isAdmin || Boolean(plan.allowManualMirrorEi);
      const useMirrorShieldEi =
        requestedLmCount >= 15 ||
        (requestedLmCount >= 6 &&
          requestedLmCount < 15 &&
          allowManualEi &&
          Boolean(body.useMirrorShieldEi));

      const diversifyBolaoLm = Boolean(
        (isAdmin || plan.allowBolaoDiversify) && body.diversifyBolao
      );
      const { data: savedLmRows } = await supabase
        .from('generated_tickets')
        .select('numbers')
        .eq('user_id', userId)
        .eq('target_contest', targetConcurso);

      const globalBlockedKeys = new Set<string>();
      for (const row of savedLmRows || []) {
        if (Array.isArray(row.numbers) && row.numbers.length === 50) {
          const sig = [...row.numbers]
            .map(Number)
            .sort((a, b) => a - b)
            .join('-');
          globalBlockedKeys.add(sig);
        }
      }

      const modeSalt =
        body.bankrollMode === 'CONSERVATIVE_5STAR'
          ? 7919
          : body.bankrollMode === 'FIXED_10'
          ? 4217
          : 1009;
      const dynamicEpoch =
        ((Date.now() % 100000000) +
          Math.floor(Math.random() * 999999) +
          Number(body.variationSeed || body.clickEpoch || 1) * 131 +
          modeSalt) >>>
        0;

      const routed = routeLotomaniaGeneration({
        drawsDesc,
        targetConcurso,
        userId,
        plan: planTier,
        allowSupernova,
        clickEpoch: dynamicEpoch,
        bankrollMode: body.bankrollMode || 'DYNAMIC_124',
        customTicketCount: requestedLmCount,
        includeMirrorBet: Boolean(body.includeMirrorBet),
        useMirrorShieldEi,
        diversifyBolao: diversifyBolaoLm,
        globalBlockedKeys,
      });

      if (!routed.allowed) {
        return NextResponse.json(
          { success: false, error: routed.reason || 'Acesso bloqueado ao motor.' },
          { status: 403 }
        );
      }

      const tickets = routed.output?.tickets || [];
      const tags = routed.output?.tags || [];
      const mirrorSet = new Set(routed.output?.mirrorIndices || []);
      const eiSet = new Set(routed.eiCardIndices || []);

      return NextResponse.json({
        success: true,
        modality: 'lotomania',
        targetContestNumber: targetConcurso,
        recommendation: routed.recommendation,
        recommendedEngine: routed.recommendedEngine,
        recommendedTickets: routed.recommendedTickets,
        stars: routed.stars,
        regime: routed.regime,
        allocatedTicketsK: routed.allocatedTicketsK,
        estimatedCostBRL: routed.estimatedCostBRL,
        eiNumbers: routed.eiNumbers || [],
        tickets,
        detailedTickets: tickets.map((nums, idx) => ({
          index: idx + 1,
          numbers: nums,
          tag: eiSet.has(idx) ? 'ESCUDO-ESPELHO (ei)' : tags[idx] || 'MULTI-HIPOTESE',
          isMirror: mirrorSet.has(idx),
          isEiShield: eiSet.has(idx),
          sum: nums.reduce((a, b) => a + b, 0),
          evens: nums.filter((n) => n % 2 === 0).length,
        })),
      });
    }

    if (!isAdmin && plan.id === 'free') {
      return NextResponse.json(
        { success: false, error: 'Assine um plano para gerar bilhetes.' },
        { status: 403 }
      );
    }

    const rawTicketSize = Number(
      body.ticketSize ?? body.dezenas ?? body.size ?? body.ticket_size ?? 15
    );
    const ticketSize = Math.min(20, Math.max(15, Number.isNaN(rawTicketSize) ? 15 : rawTicketSize));

    const rawQuantity = Number(
      body.ticketCount ??
        body.quantity ??
        body.qtdJogos ??
        body.numTickets ??
        body.count ??
        body.gamesCount ??
        10
    );
    const maxAllowed = isAdmin ? 50 : Math.max(1, plan.maxTicketsPerClick);
    const quantity = Math.min(maxAllowed, Math.max(1, Number.isNaN(rawQuantity) ? 10 : rawQuantity));

    const rawMode = String(body.mode || body.engineMode || body.strategy || 'v4_1_elastic_full');
    const validModes: EngineMode[] = ['v4_1_elastic_full', 'v4_1_pure', 'custom_lab', 'sniper_15'];
    const mode: EngineMode = validModes.includes(rawMode as EngineMode)
      ? (rawMode as EngineMode)
      : 'v4_1_elastic_full';

    const { data: lfRows, error: lfErr } = await supabase
      .from('draws')
      .select('contest_number, draw_date, numbers')
      .order('contest_number', { ascending: false })
      .limit(45);

    if (lfErr || !lfRows || lfRows.length < 3) {
      return NextResponse.json(
        { success: false, error: 'Histórico insuficiente da Lotofácil.' },
        { status: 400 }
      );
    }

    const drawsDesc: HistoricalDraw[] = lfRows.map((r) => ({
      contest_number: Number(r.contest_number),
      draw_date: String(r.draw_date || ''),
      numbers: Array.isArray(r.numbers) ? r.numbers.map(Number) : [],
    }));

    const targetLfContest = drawsDesc[0].contest_number + 1;
    const { data: savedLfRows } = await supabase
      .from('generated_tickets')
      .select('numbers')
      .eq('user_id', userId)
      .eq('target_contest', targetLfContest);

    const lfBlockedKeys: string[] = [];
    for (const row of savedLfRows || []) {
      if (Array.isArray(row.numbers) && row.numbers.length >= 15 && row.numbers.length <= 20) {
        const sig = [...row.numbers]
          .map(Number)
          .sort((a, b) => a - b)
          .join('-');
        lfBlockedKeys.push(sig);
      }
    }

    const batchNum = Number(body.batchNumber || 1);

    if (ticketSize === 15 && mode !== 'custom_lab') {
      const overrideEngine: EngineV67Type =
        mode === 'sniper_15'
          ? 'SNIPER15'
          : mode === 'v4_1_pure'
          ? 'PURO'
          : 'ELASTICO';

      const masterRes = buildMasterPoolV67(
        targetLfContest,
        drawsDesc,
        overrideEngine,
        600
      );

      const userOffset =
        hashSeed([userId, targetLfContest, overrideEngine, batchNum]) %
        Math.max(1, masterRes.poolSize);

      const useChaosOverlap =
        overrideEngine === 'PURO' &&
        (masterRes.meta.signal === 'LARANJA' || masterRes.meta.signal === 'VERMELHO');

      const allocatedTickets = allocateEqualitarianTicketsV67(
        masterRes.pool,
        userOffset,
        quantity,
        new Set(lfBlockedKeys),
        useChaosOverlap
      );

      const legacyState: 'CACA' | 'CRUZEIRO' =
        masterRes.meta.regime === 'CAÇA' ||
        masterRes.meta.regime === 'REBOTE-DE-FUNDO' ||
        masterRes.meta.regime === 'CAÇA-RESSACA'
          ? 'CACA'
          : 'CRUZEIRO';

      return NextResponse.json({
        success: true,
        modality: 'lotofacil',
        engineVersion: 'v6.7-SaaS',
        tickets: allocatedTickets,
        v67Signal: masterRes.meta,
        analysis: {
          state: legacyState,
          stateReason: masterRes.meta.uxAlert.headline,
          targetContestNumber: targetLfContest,
          eiNumbers: masterRes.excludedNumbers.slice(0, 2),
          excluded6: masterRes.excludedNumbers,
          matrix19: masterRes.matrixActive,
          fixedNumbers: masterRes.fixedNumbers,
          leaders: masterRes.matrixActive.slice(0, 10),
          satellites: masterRes.matrixActive.slice(10),
          batchNumber: batchNum,
          diversifyBolao: Boolean((isAdmin || plan.allowBolaoDiversify) && body.diversifyBolao),
          mirrorShieldActive: false,
          mirrorCardIndices: [],
          exhaustedBlocked: [],
          lotQuality: {
            score: 10.0,
            warnings: [],
          },
        },
      });
    }

    const result = runLotoEngineV5({
      draws: drawsDesc,
      mode,
      ticketCount: quantity,
      ticketSize,
      userId,
      variationSeed: Number(body.variationSeed || body.seed || Date.now()),
      useEi: body.useEi !== undefined ? Boolean(body.useEi) : true,
      diversifyBolao: Boolean((isAdmin || plan.allowBolaoDiversify) && body.diversifyBolao),
      batchNumber: batchNum,
      isProPlan: Boolean(isAdmin || plan.id !== 'free'),
      blockedKeys: lfBlockedKeys,
      customOptions: body.customOptions,
      enableAdaptiveLayer: true,
    });

    return NextResponse.json({
      success: true,
      modality: 'lotofacil',
      tickets: result.tickets,
      analysis: {
        state: result.regimeInfo?.legacyState || 'CACA',
        stateReason: result.regimeInfo?.stateReason || '',
        targetContestNumber: result.targetContestNumber || targetLfContest,
        eiNumbers: result.eiNumbers || [],
        excluded6: result.excluded6 || [],
        matrix19: result.matrix19 || [],
        fixedNumbers: result.fixedNumbers || [],
        leaders: result.leaders || [],
        satellites: result.satellites || [],
        batchNumber: batchNum,
        diversifyBolao: Boolean((isAdmin || plan.allowBolaoDiversify) && body.diversifyBolao),
        mirrorShieldActive: (result.mirrorCardIndices?.length || 0) > 0,
        mirrorCardIndices: result.mirrorCardIndices || [],
        exhaustedBlocked: result.exhaustedBlocked || [],
        lotQuality: {
          score: result.audit?.score ?? 10.0,
          warnings: result.audit?.warnings ?? [],
        },
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro interno ao gerar bilhetes.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
