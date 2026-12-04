import { NextResponse } from 'next/server';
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
