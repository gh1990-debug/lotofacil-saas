import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

async function settleLotomaniaTicketsForContest(
  supabase: ReturnType<typeof createAdminClient>,
  contestNumber: number,
  drawnNumbers: number[]
): Promise<number> {
  const { data: pendingTickets } = await supabase
    .from('generated_tickets')
    .select('id, cycle_id, numbers')
    .eq('target_contest', contestNumber);

  const lmTickets = (pendingTickets || []).filter(
    (t) => Array.isArray(t.numbers) && t.numbers.length === 50
  );

  if (lmTickets.length === 0) return 0;

  const drawnSet = new Set(drawnNumbers);
  const affectedCycles = new Set<string>();

  for (const t of lmTickets) {
    const hits = (t.numbers as number[]).filter((n) => drawnSet.has(Number(n))).length;
    await supabase
      .from('generated_tickets')
      .update({
        is_checked: true,
        hits,
        prize_won: 0,
      })
      .eq('id', t.id);

    if (t.cycle_id) affectedCycles.add(String(t.cycle_id));
  }

  for (const cycleId of affectedCycles) {
    const { data: cycleTickets } = await supabase
      .from('generated_tickets')
      .select('target_contest, cost, bet_cost, prize_won')
      .eq('cycle_id', cycleId);

    let syncedInvested = 0;
    let syncedWon = 0;
    const distinctContests = new Set<number>();
    for (const ct of cycleTickets || []) {
      syncedInvested += Number(ct.cost ?? ct.bet_cost ?? 0);
      syncedWon += Number(ct.prize_won ?? 0);
      if (ct.target_contest) distinctContests.add(Number(ct.target_contest));
    }

    await supabase
      .from('user_cycles')
      .update({
        contests_played: distinctContests.size,
        total_invested: Number(syncedInvested.toFixed(2)),
        total_won: Number(syncedWon.toFixed(2)),
      })
      .eq('id', cycleId);
  }

  return lmTickets.length;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const pageSize = 10;
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const supabase = createAdminClient();
    const { data, count, error } = await supabase
      .from('draws_lotomania')
      .select('contest_number, draw_date, numbers', { count: 'exact' })
      .order('contest_number', { ascending: false })
      .range(from, to);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    const totalItems = count || 0;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

    return NextResponse.json({
      success: true,
      draws: data || [],
      page,
      totalItems,
      totalPages,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao buscar sorteios Lotomania.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const supabase = createAdminClient();
    const incoming = Array.isArray(body.draws) ? body.draws : [];

    const records = incoming
      .map((d: { contest_number?: number; draw_date?: string; numbers?: number[] }) => ({
        contest_number: Number(d.contest_number),
        draw_date: d.draw_date || new Date().toISOString().slice(0, 10),
        numbers: [...new Set((d.numbers || []).map(Number).filter((n) => n >= 0 && n <= 99))].sort(
          (a, b) => a - b
        ),
      }))
      .filter((r: { contest_number: number; numbers: number[] }) => r.contest_number > 0 && r.numbers.length === 20);

    if (records.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Nenhum concurso válido com 20 dezenas (00..99).' },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from('draws_lotomania')
      .upsert(records, { onConflict: 'contest_number' });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    let totalSettledTickets = 0;
    for (const r of records) {
      totalSettledTickets += await settleLotomaniaTicketsForContest(
        supabase,
        r.contest_number,
        r.numbers
      );
    }

    return NextResponse.json({
      success: true,
      syncedContests: records.map((r: { contest_number: number }) => r.contest_number),
      totalSettledTickets,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao gravar Lotomania.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const contestNumber = Number(searchParams.get('contest') || 0);
    if (!contestNumber) {
      return NextResponse.json({ success: false, error: 'Concurso inválido.' }, { status: 400 });
    }
    const supabase = createAdminClient();
    const { error } = await supabase
      .from('draws_lotomania')
      .delete()
      .eq('contest_number', contestNumber);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao excluir concurso Lotomania.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
