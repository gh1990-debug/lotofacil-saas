import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runBlindBacktest10 } from '@/lib/engine/v4-1-engine';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const mode: 'v4_1_elastic_full' | 'v4_1_pure' =
      body.mode === 'v4_1_pure' ? 'v4_1_pure' : 'v4_1_elastic_full';
    const ticketsPerContest = Math.max(5, Math.min(20, Number(body.ticketsPerContest || 10)));

    const supabase = createAdminClient();
    const { data: draws, error } = await supabase
      .from('draws')
      .select('contest_number, numbers')
      .order('contest_number', { ascending: true });

    if (error || !draws || draws.length < 13) {
      return NextResponse.json(
        {
          success: false,
          error: 'Cadastre pelo menos 13 concursos oficiais para executar o Backtest Cego.',
        },
        { status: 400 }
      );
    }

    const result = runBlindBacktest10(draws, mode, ticketsPerContest);
    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro no backtest.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
