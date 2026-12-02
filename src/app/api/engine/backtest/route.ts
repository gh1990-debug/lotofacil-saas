import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runBlindBacktest10 } from '@/lib/engine/v4-1-engine';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));

    const mode: 'v4_1_elastic_full' | 'v4_1_pure' | 'sniper_15' =
      body.mode === 'sniper_15'
        ? 'sniper_15'
        : body.mode === 'v4_1_pure'
        ? 'v4_1_pure'
        : 'v4_1_elastic_full';

    const ticketsPerContest =
      mode === 'sniper_15'
        ? 12
        : Math.max(1, Math.min(30, Number(body.ticketsPerContest || 10)));

    const supabase = createAdminClient();
    const { data: draws, error } = await supabase
      .from('draws')
      .select('contest_number, draw_date, numbers')
      .order('contest_number', { ascending: false })
      .limit(60);

    if (error) {
      return NextResponse.json(
        { success: false, error: `Erro ao consultar sorteios: ${error.message}` },
        { status: 500 }
      );
    }

    if (!draws || draws.length < 13) {
      return NextResponse.json(
        {
          success: false,
          error: 'Cadastre pelo menos 13 concursos oficiais para rodar o Backtest Cego.',
        },
        { status: 400 }
      );
    }

    const result = runBlindBacktest10(draws, mode, ticketsPerContest);

    return NextResponse.json({
      success: true,
      mode,
      ticketsPerContest,
      ...result,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Erro interno ao executar backtest.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
