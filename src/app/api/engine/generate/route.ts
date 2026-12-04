import { NextResponse } from 'next/server';
import { import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById } from '@/lib/config/plans';
import { routeLotofacilGeneration } from '@/lib/lotofacil-engine/engine-router';
import { routeLotomaniaGeneration } from '@/lib/lotomania-engine/engine-router';
import { HistoricalDraw } from '@/lib/lotofacil-engine/types';
import { DrawLM } from '@/lib/lotomania-engine/core-lm';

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
      .select('plan_id, is_admin, plan_expires_at')
      .eq('id', userId)
      .maybeSingle();

    const isAdmin = Boolean(profile?.is_admin);
    const plan = getPlanById(profile?.plan_id);

    // =========================================================================
    // ROTA 1: LOTOMANIA ENGINE v1.8 JACKPOT SUITE
    // =========================================================================
    if (modality === 'lotomania') {
      if (!isAdmin && !plan.allowLotomaniaEngine) {
        return NextResponse.json(
          {
            success: false,
            error: 'Lotomania Engine v1.8 disponível nos planos Pro e VIP.',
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
        isAdmin || plan.id === 'anual' || plan.id === 'trimestral'
          ? 'PRO_MULTI'
          : plan.id === 'semestral' || plan.id === 'mensal'
          ? 'PRO_MULTI'
          : 'ESSENCIAL';

      const routed = routeLotomaniaGeneration({
        drawsDesc,
        targetConcurso,
        userId,
        plan: planTier,
        clickEpoch: Number(body.variationSeed || body.clickEpoch || 0),
        bankrollMode: body.bankrollMode || 'DYNAMIC_124',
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

      return NextResponse.json({
        success: true,
        modality: 'lotomania',
        targetContestNumber: targetConcurso,
        recommendation: routed.recommendation,
        stars: routed.stars,
        regime: routed.regime,
        allocatedTicketsK: routed.allocatedTicketsK,
        estimatedCostBRL: routed.estimatedCostBRL,
        tickets,
        detailedTickets: tickets.map((nums, idx) => ({
          index: idx + 1,
          numbers: nums,
          tag: tags[idx] || 'MULTI-HIPOTESE',
          isMirror: mirrorSet.has(idx),
          sum: nums.reduce((a, b) => a + b, 0),
          evens: nums.filter((n) => n % 2 === 0).length,
        })),
      });
    }

    // =========================================================================
    // ROTA 2: LOTOFÁCIL ENGINE v5.9-APEX SELF-HEALING (CAPTURA UNIVERSAL DE PARÂMETROS)
    // =========================================================================
    if (!isAdmin && plan.id === 'free') {
      return NextResponse.json(
        { success: false, error: 'Assine um plano para gerar bilhetes.' },
        { status: 403 }
      );
    }

    // Lê qualquer nome de parâmetro que o frontend possa enviar
    const rawTicketSize = Number(
      body.ticketSize ?? body.dezenas ?? body.size ?? body.ticket_size ?? 15
    );
    const ticketSize = Math.min(20, Math.max(15, Number.isNaN(rawTicketSize) ? 15 : rawTicketSize));

    const rawQuantity = Number(
      body.quantity ??
        body.ticketCount ??
        body.qtdJogos ??
        body.numTickets ??
        body.count ??
        body.gamesCount ??
        10
    );
    const maxAllowed = isAdmin ? 50 : plan.maxTicketsPerBatch || 20;
    const quantity = Math.min(maxAllowed, Math.max(1, Number.isNaN(rawQuantity) ? 10 : rawQuantity));

    const requestedMode =
      body.mode || body.engineMode || body.strategy || 'auto';

    const fixedNumbers: number[] = Array.isArray(body.fixedNumbers)
      ? body.fixedNumbers.map(Number)
      : Array.isArray(body.fixed)
      ? body.fixed.map(Number)
      : [];

    const excludedNumbers: number[] = Array.isArray(body.excludedNumbers)
      ? body.excludedNumbers.map(Number)
      : Array.isArray(body.excluded)
      ? body.excluded.map(Number)
      : [];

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
      contestNumber: Number(r.contest_number),
      drawDate: String(r.draw_date || ''),
      numbers: Array.isArray(r.numbers) ? r.numbers.map(Number) : [],
    }));

    const targetContestNumber = drawsDesc[0].contestNumber + 1;

    const result = routeLotofacilGeneration({
      drawsDesc,
      requestedMode,
      ticketSize,
      ticketCount: quantity,
      fixedNumbers,
      excludedNumbers,
      userSeed: Number(body.variationSeed || body.seed || Date.now()),
      diversifyBolao: Boolean(body.diversifyBolao),
    });

    return NextResponse.json({
      success: true,
      modality: 'lotofacil',
      tickets: result.tickets,
      analysis: {
        ...result.analysis,
        targetContestNumber,
      },
      entryAdvisory: result.analysis?.entryAdvisory,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro interno ao gerar bilhetes.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
 } from '@/lib/supabase/admin';
import { getPlanById } from '@/lib/config/plans';
import { EngineMode, runLotoEngineV5 } from '@/lib/lotofacil-engine';
import { DrawLM, routeLotomaniaGeneration } from '@/lib/lotomania-engine';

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

    const [{ data: profile }, { data: settings }] = await Promise.all([
      supabase
        .from('profiles')
        .select('is_admin, plan_tier, subscription_status')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('app_settings')
        .select('paywall_enabled')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const isAdmin = Boolean(profile?.is_admin);
    const plan = getPlanById(profile?.plan_tier || 'free');
    const paywallEnabled = Boolean(settings?.paywall_enabled);

    if (!isAdmin && plan.id === 'free') {
      return NextResponse.json(
        { success: false, error: 'Assine um plano para liberar a geração de bilhetes.' },
        { status: 403 }
      );
    }

    if (!isAdmin && paywallEnabled && profile?.subscription_status !== 'active') {
      return NextResponse.json(
        { success: false, error: 'Sua assinatura não está ativa. Renove seu plano para continuar.' },
        { status: 403 }
      );
    }

    // --- FLUXO 1: LOTOMANIA JACKPOT v1.8 ---
    if (modality === 'lotomania') {
      if (!isAdmin && !plan.allowLotomaniaEngine) {
        return NextResponse.json(
          { success: false, error: 'A Lotomania Jackpot v1.8 está disponível nos Planos Semestral e Anual.' },
          { status: 403 }
        );
      }

      const { data: drawsLm, error: lmErr } = await supabase
        .from('draws_lotomania')
        .select('contest_number, draw_date, numbers')
        .order('contest_number', { ascending: false })
        .limit(40);

      if (lmErr || !drawsLm || drawsLm.length < 30) {
        return NextResponse.json(
          { success: false, error: 'Base histórica da Lotomania insuficiente (mínimo 30 concursos).' },
          { status: 400 }
        );
      }

      const formattedDraws: DrawLM[] = drawsLm.map((d) => ({
        concurso: Number(d.contest_number),
        data: String(d.draw_date || ''),
        dezenas: (d.numbers as number[]).map(Number),
      }));

      const targetContest = formattedDraws[0].concurso + 1;

      // Pool anti-colisão global do concurso
      const { data: globalLedger } = await supabase
        .from('tickets_ledger')
        .select('numbers')
        .eq('modality', 'lotomania')
        .eq('contest_number', targetContest);

      const globalBlockedKeys = new Set<string>();
      for (const row of globalLedger || []) {
        if (Array.isArray(row.numbers)) {
          globalBlockedKeys.add([...row.numbers].map(Number).sort((a, b) => a - b).join('-'));
        }
      }

      const lmResponse = routeLotomaniaGeneration({
        drawsDesc: formattedDraws,
        targetConcurso: targetContest,
        userId,
        plan: isAdmin || plan.allowBolaoDiversify ? 'BOLAO_PRO' : 'PRO_MULTI',
        clickEpoch: body.variationSeed !== undefined ? Number(body.variationSeed) : Date.now(),
        bankrollMode: body.bankrollMode || 'DYNAMIC_124',
        globalBlockedKeys,
      });

      const mirrorSet = new Set(lmResponse.output?.mirrorIndices || []);
      const tickets = lmResponse.output?.tickets || [];

      return NextResponse.json({
        success: true,
        modality: 'lotomania',
        engineVersion: 'v1.8-JACKPOT-SUITE',
        recommendation: lmResponse.recommendation,
        stars: lmResponse.stars,
        regime: lmResponse.regime,
        allocatedTicketsK: lmResponse.allocatedTicketsK,
        estimatedCostBRL: lmResponse.estimatedCostBRL,
        tickets,
        detailedTickets: tickets.map((numbers, idx) => ({
          index: idx + 1,
          numbers,
          tag: lmResponse.output?.tags[idx] || 'CAIXA',
          isMirror: mirrorSet.has(idx),
          sum: numbers.reduce((acc, n) => acc + n, 0),
          evens: numbers.filter((n) => n % 2 === 0).length,
        })),
      });
    }

    // --- FLUXO 2: LOTOFÁCIL v5.9-APEX SELF-HEALING ---
    const mode: EngineMode =
      body.mode === 'sniper_15'
        ? 'sniper_15'
        : body.mode === 'v4_1_elastic_full'
        ? 'v4_1_elastic_full'
        : body.mode === 'custom_lab'
        ? 'custom_lab'
        : 'v4_1_pure';

    if (mode === 'sniper_15' && !isAdmin && plan.id !== 'annual') {
      return NextResponse.json(
        { success: false, error: 'O modo Sniper15 é exclusivo para assinantes do Plano Anual.' },
        { status: 403 }
      );
    }

    if (mode === 'v4_1_elastic_full' && !isAdmin && !plan.allowElasticEngine) {
      return NextResponse.json(
        { success: false, error: 'O modo Elástico Full está disponível a partir do Plano Semestral.' },
        { status: 403 }
      );
    }

    const requestedCount = Math.max(1, Number(body.ticketCount || 10));
    const requestedSize = Math.max(15, Math.min(20, Number(body.ticketSize || 15)));
    const maxAllowedCount = isAdmin ? 100 : Math.max(1, plan.maxTicketsPerClick);
    const maxAllowedSize = isAdmin ? 20 : plan.maxTicketSize;

    if (!isAdmin && requestedCount > maxAllowedCount) {
      return NextResponse.json(
        { success: false, error: `Seu plano permite até ${maxAllowedCount} cartões por clique.` },
        { status: 403 }
      );
    }

    if (!isAdmin && requestedSize > maxAllowedSize) {
      return NextResponse.json(
        { success: false, error: `Seu plano permite cartões de até ${maxAllowedSize} dezenas.` },
        { status: 403 }
      );
    }

    const diversifyBolao = Boolean(body.diversifyBolao) && (isAdmin || plan.allowBolaoDiversify);
    const useMirrorShield = Boolean(body.useMirrorShield) && (isAdmin || plan.allowElasticEngine);
    const isProPlan = isAdmin || plan.id === 'semiannual' || plan.id === 'annual';

    const { data: draws, error: drawsError } = await supabase
      .from('draws')
      .select('contest_number, draw_date, numbers')
      .order('contest_number', { ascending: false })
      .limit(60);

    if (drawsError || !draws || draws.length < 3) {
      return NextResponse.json(
        { success: false, error: 'Base de sorteios insuficiente para gerar bilhetes.' },
        { status: 400 }
      );
    }

    const targetContest = Number(draws.at(0)!.contest_number) + 1;
    const { data: existingLedger } = await supabase
      .from('tickets_ledger')
      .select('numbers')
      .eq('user_id', userId)
      .eq('contest_number', targetContest);

    const blockedKeys: string[] = [];
    for (const row of existingLedger || []) {
      if (Array.isArray(row.numbers)) {
        blockedKeys.push([...row.numbers].map(Number).sort((a, b) => a - b).join('-'));
      }
    }

    const v5Result = runLotoEngineV5({
      draws,
      mode,
      userId,
      ticketCount: requestedCount,
      ticketSize: requestedSize,
      diversifyBolao,
      batchNumber: Math.max(1, Number(body.batchNumber || 1)),
      useEi: useMirrorShield,
      isProPlan,
      enableAdaptiveLayer: true,
      variationSeed: body.variationSeed !== undefined ? Number(body.variationSeed) : Date.now(),
      blockedKeys,
      customOptions: body.customOptions,
    });

    const mirrorSet = new Set(v5Result.mirrorCardIndices || []);
    const detailedTickets = v5Result.tickets.map((numbers, idx) => ({
      index: idx + 1,
      numbers,
      isMirror: mirrorSet.has(idx),
      isApex: idx >= v5Result.tickets.length - 3 && !mirrorSet.has(idx),
      sum: numbers.reduce((acc, n) => acc + n, 0),
      evens: numbers.filter((n) => n % 2 === 0).length,
      odds: numbers.filter((n) => n % 2 !== 0).length,
    }));

    return NextResponse.json({
      success: true,
      modality: 'lotofacil',
      engineVersion: 'v5.9-APEX-SELF-HEALING',
      analysis: {
        regimeInfo: v5Result.regimeInfo,
        matrix19: v5Result.matrix19,
        excluded6: v5Result.excluded6,
        eiNumbers: v5Result.eiNumbers,
        fixedNumbers: v5Result.fixedNumbers,
        leaders: v5Result.leaders,
        satellites: v5Result.satellites,
        grid4x4: v5Result.grid4x4,
        grid2x10: v5Result.grid2x10,
        sniperTrident18: v5Result.sniperTrident18,
        targetContestNumber: v5Result.targetContestNumber,
      },
      tickets: v5Result.tickets,
      detailedTickets,
      entryAdvisory: v5Result.advice,
      anomalySummary: {
        appliedBlocks: v5Result.appliedBlocks,
        exhaustedBlocked: v5Result.exhaustedBlocked,
        mirrorCardIndices: v5Result.mirrorCardIndices,
      },
      lotQuality: v5Result.audit,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro interno ao gerar bilhetes.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
