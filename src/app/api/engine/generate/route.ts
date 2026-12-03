import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById } from '@/lib/config/plans';
import { runV41Engine } from '@/lib/engine/v4-1-engine';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const userId = String(body.userId || '').trim();
    const mode =
      body.mode === 'sniper_15'
        ? 'sniper_15'
        : body.mode === 'v4_1_elastic_full'
        ? 'v4_1_elastic_full'
        : body.mode === 'custom_lab'
        ? 'custom_lab'
        : 'v4_1_pure';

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
        {
          success: false,
          error: 'Assine um plano para liberar a geração de bilhetes.',
        },
        { status: 403 }
      );
    }

    if (
      !isAdmin &&
      paywallEnabled &&
      profile?.subscription_status !== 'active'
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'Sua assinatura não está ativa. Renove seu plano para continuar.',
        },
        { status: 403 }
      );
    }

    if (mode === 'sniper_15' && !isAdmin && plan.id !== 'annual') {
      return NextResponse.json(
        {
          success: false,
          error: 'O modo Sniper15 é exclusivo para assinantes do Plano Anual.',
        },
        { status: 403 }
      );
    }

    if (mode === 'v4_1_elastic_full' && !isAdmin && !plan.allowElasticEngine) {
      return NextResponse.json(
        {
          success: false,
          error: 'O modo Elástico Full está disponível a partir do Plano Semestral.',
        },
        { status: 403 }
      );
    }

    const requestedCount = Math.max(1, Number(body.ticketCount || 10));
    const requestedSize = Math.max(15, Math.min(20, Number(body.ticketSize || 15)));
    const maxAllowedCount = isAdmin ? 100 : Math.max(1, plan.maxTicketsPerClick);
    const maxAllowedSize = isAdmin ? 20 : plan.maxTicketSize;

    if (!isAdmin && requestedCount > maxAllowedCount) {
      return NextResponse.json(
        {
          success: false,
          error: `Seu plano permite até ${maxAllowedCount} cartões por clique.`,
        },
        { status: 403 }
      );
    }

    if (!isAdmin && requestedSize > maxAllowedSize) {
      return NextResponse.json(
        {
          success: false,
          error: `Seu plano permite cartões de até ${maxAllowedSize} dezenas.`,
        },
        { status: 403 }
      );
    }

    const diversifyBolao =
      Boolean(body.diversifyBolao) && (isAdmin || plan.allowBolaoDiversify);
    const useMirrorShield =
      Boolean(body.useMirrorShield) && (isAdmin || plan.allowElasticEngine);

    const { data: draws, error: drawsError } = await supabase
      .from('draws')
      .select('contest_number, draw_date, numbers')
      .order('contest_number', { ascending: false })
      .limit(60);

    if (drawsError || !draws || draws.length < 3) {
      return NextResponse.json(
        {
          success: false,
          error: 'Base de sorteios insuficiente para gerar bilhetes.',
        },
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
        blockedKeys.push(
          [...row.numbers].map(Number).sort((a, b) => a - b).join('-')
        );
      }
    }

    const result = runV41Engine(draws, {
      mode,
      userId,
      ticketCount: requestedCount,
      ticketSize: requestedSize,
      diversifyBolao,
      batchNumber: Math.max(1, Number(body.batchNumber || 1)),
      useMirrorShield,
      variationSeed:
        body.variationSeed !== undefined ? Number(body.variationSeed) : Date.now(),
      blockedKeys,
      customOptions: body.customOptions,
    });

    return NextResponse.json({
      success: true,
      analysis: result.analysis,
      tickets: result.tickets,
      detailedTickets: result.detailedTickets,
      entryAdvisory: result.entryAdvisory,
      anomalySummary: result.anomalySummary,
      lotQuality: result.lotQuality,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Erro interno ao gerar bilhetes.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
