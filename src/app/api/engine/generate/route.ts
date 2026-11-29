import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  HistoricalDraw,
  runBlindBacktest10,
  runCustomLabEngine,
  runV41Engine,
} from '@/lib/engine/v4-1-engine';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const userId = String(body.userId || '').trim();
    const action = String(body.action || 'generate');
    const mode =
      body.mode === 'v4_1_pure'
        ? 'v4_1_pure'
        : body.mode === 'custom_lab'
        ? 'custom_lab'
        : body.mode === 'sniper_15'
        ? 'sniper_15'
        : 'v4_1_elastic_full';

    if (!userId) {
      return NextResponse.json({ error: 'Usuário não autenticado.' }, { status: 401 });
    }

    const supabase = createAdminClient();

    const { data: profile, error: profError } = await supabase
      .from('profiles')
      .select('id, plan_tier, is_admin, subscription_status')
      .eq('id', userId)
      .single();

    if (profError || !profile) {
      return NextResponse.json({ error: 'Perfil não encontrado.' }, { status: 404 });
    }

    const isAdmin = Boolean(profile.is_admin);
    const tier = isAdmin ? 'bolao_master' : profile.plan_tier || 'free';
    const isActiveSub = isAdmin || profile.subscription_status === 'active' || tier === 'free';

    if (!isActiveSub) {
      return NextResponse.json(
        { error: 'Assinatura inativa. Renove seu plano para gerar palpites.' },
        { status: 403 }
      );
    }

    const { data: drawsData, error: drawsError } = await supabase
      .from('draws')
      .select('contest_number, numbers')
      .order('contest_number', { ascending: false })
      .limit(60);

    if (drawsError || !drawsData || drawsData.length < 5) {
      return NextResponse.json(
        { error: 'Base histórica insuficiente para o motor V4.1.' },
        { status: 400 }
      );
    }

    const draws = drawsData as HistoricalDraw[];

    if (action === 'backtest') {
      const btMode = mode === 'v4_1_pure' ? 'v4_1_pure' : 'v4_1_elastic_full';
      const backtest = runBlindBacktest10(draws, btMode, 10);
      return NextResponse.json({ ok: true, backtest });
    }

    const ticketCount = Math.max(1, Math.min(100, Number(body.ticketCount || 10)));
    const ticketSize = Math.max(15, Math.min(20, Number(body.ticketSize || 15)));
    const diversifyBolao = Boolean(body.diversifyBolao);
    const batchNumber = Math.max(1, Number(body.batchNumber || 1));
    const useMirrorShield = Boolean(body.useMirrorShield);
    const variationSeed =
      body.variationSeed !== undefined && body.variationSeed !== null
        ? Number(body.variationSeed)
        : undefined;
    const maxTicketsAllowed =
      tier === 'bolao_master' ? 100 : tier === 'pro_plus' ? 20 : tier === 'pro' ? 10 : 3;
    const maxSizeAllowed =
      tier === 'bolao_master' ? 20 : tier === 'pro_plus' ? 17 : 15;

    if (ticketCount > maxTicketsAllowed) {
      return NextResponse.json(
        { error: `Seu plano atual permite até ${maxTicketsAllowed} bilhetes por lote.` },
        { status: 403 }
      );
    }

    if (ticketSize > maxSizeAllowed) {
      return NextResponse.json(
        { error: `Seu plano atual permite jogos de até ${maxSizeAllowed} dezenas.` },
        { status: 403 }
      );
    }

    if ((mode === 'custom_lab' || mode === 'sniper_15') && tier !== 'pro_plus' && tier !== 'bolao_master') {
      return NextResponse.json(
        { error: 'Este modo avançado é exclusivo para assinantes Pro Plus e Bolão Master.' },
        { status: 403 }
      );
    }

    const customObj = body.customOptions || {};
    const result =
      mode === 'custom_lab'
        ? runCustomLabEngine(draws, {
            matrixSize: Number(customObj.matrixSize ?? body.customMatrixSize ?? 19),
            fixedCount: Number(customObj.fixedCount ?? body.customFixedCount ?? 5),
            ticketCount,
            ticketSize,
            diversifyBolao,
            batchNumber,
            useMirrorShield,
            variationSeed,
          })
        : runV41Engine(
            draws,
            mode,
            ticketCount,
            ticketSize,
            diversifyBolao,
            batchNumber,
            { useMirrorShield, variationSeed }
          );

    return NextResponse.json({
      ok: true,
      analysis: result.analysis,
      tickets: result.tickets,
      entryAdvisory: result.entryAdvisory,
      anomalySummary: result.anomalySummary,
      lotQuality: result.lotQuality,
    });
  } catch (err) {
    console.error('[API/ENGINE/GENERATE] Erro:', err);
    return NextResponse.json({ error: 'Erro interno ao processar motor V4.1.' }, { status: 500 });
  }
}
