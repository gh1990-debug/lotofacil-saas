import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runBlindBacktest50V67 } from '@/lib/lotofacil-engine/backtest-v67';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));

    const mode: 'v4_1_elastic_full' | 'v4_1_pure' | 'sniper_15' =
      body.mode === 'sniper_15'
        ? 'sniper_15'
        : body.mode === 'v4_1_pure'
        ? 'v4_1_pure'
        : 'v4_1_elastic_full';

    const customTickets =
      typeof body.ticketsPerContest === 'number' && body.ticketsPerContest > 0
        ? Math.min(30, body.ticketsPerContest)
        : undefined;

    const supabase = createAdminClient();
    const { data: draws, error } = await supabase
      .from('draws')
      .select('contest_number, draw_date, numbers')
      .order('contest_number', { ascending: false })
      .limit(120);

    if (error) {
      return NextResponse.json(
        { success: false, error: `Erro ao consultar sorteios: ${error.message}` },
        { status: 500 }
      );
    }

    if (!draws || draws.length < 15) {
      return NextResponse.json(
        {
          success: false,
          error: 'Cadastre pelo menos 15 concursos oficiais para rodar o Backtest50.',
        },
        { status: 400 }
      );
    }

    const result = runBlindBacktest50V67(draws, mode, customTickets);

    return NextResponse.json({
      success: true,
      mode,
      ...result,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Erro interno ao executar backtest.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
