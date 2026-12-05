import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

interface CaixaDrawPayload {
  numero: number;
  dataApuracao?: string;
  listaDezenas?: string[];
}

const FRAME_SET = new Set([1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25]);

function computeLotofacilStats(numbers: number[]) {
  const even_count = numbers.filter((n) => n % 2 === 0).length;
  const odd_count = numbers.length - even_count;
  const frame_count = numbers.filter((n) => FRAME_SET.has(n)).length;
  const sum_total = numbers.reduce((acc, n) => acc + n, 0);
  return { even_count, odd_count, frame_count, sum_total };
}

async function fetchCaixaLatest(modality: 'lotofacil' | 'lotomania'): Promise<CaixaDrawPayload | null> {
  const url = `https://caixa.gov.br{modality}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  return (await res.json()) as CaixaDrawPayload;
}

async function settleLotofacilContest(
  supabase: ReturnType<typeof createAdminClient>,
  contestNumber: number,
  drawnNumbers: number[],
  prize14Value: number,
  prize15Value: number
): Promise<number> {
  const { data: settings } = await supabase
    .from('system_settings')
    .select('prize_11, prize_12, prize_13')
    .eq('id', 1)
    .maybeSingle();

  const { data: pendingTickets } = await supabase
    .from('generated_tickets')
    .select('id, cycle_id, numbers')
    .eq('target_contest', contestNumber);

  const ticketsToSettle = (pendingTickets || []).filter(
    (t) => Array.isArray(t.numbers) && t.numbers.length >= 15 && t.numbers.length <= 20
  );

  if (ticketsToSettle.length === 0) return 0;

  const drawnSet = new Set(drawnNumbers);
  const affectedCycles = new Set<string>();

  for (const t of ticketsToSettle) {
    const hits = (t.numbers as number[]).filter((n) => drawnSet.has(Number(n))).length;
    let prizeWon = 0;
    if (hits === 11) prizeWon = Number(settings?.prize_11 ?? 7);
    else if (hits === 12) prizeWon = Number(settings?.prize_12 ?? 14);
    else if (hits === 13) prizeWon = Number(settings?.prize_13 ?? 35);
    else if (hits === 14) prizeWon = Number(prize14Value || 0);
    else if (hits === 15) prizeWon = Number(prize15Value || 0);

    await supabase
      .from('generated_tickets')
      .update({
        is_checked: true,
        hits,
        prize_won: prizeWon,
      })
      .eq('id', t.id);

    if (t.cycle_id) affectedCycles.add(String(t.cycle_id));
  }

  for (const cycleId of affectedCycles) {
    const { data: cycleTickets } = await supabase
      .from('generated_tickets')
      .select('target_contest, bet_cost, prize_won')
      .eq('cycle_id', cycleId);

    let syncedInvested = 0;
    let syncedWon = 0;
    const distinctContests = new Set<number>();
    for (const ct of cycleTickets || []) {
      syncedInvested += Number(ct.bet_cost ?? 0);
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

  return ticketsToSettle.length;
}

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = createAdminClient();
    const [lfData, lmData] = await Promise.all([
      fetchCaixaLatest('lotofacil').catch(() => null),
      fetchCaixaLatest('lotomania').catch(() => null),
    ]);

    const synced: Record<string, number | null> = { lotofacil: null, lotomania: null };
    let totalSettledTickets = 0;

    if (lfData?.numero && Array.isArray(lfData.listaDezenas) && lfData.listaDezenas.length === 15) {
      const contestNum = Number(lfData.numero);
      const numbers = lfData.listaDezenas.map(Number).sort((a, b) => a - b);
      const stats = computeLotofacilStats(numbers);
      const { error } = await supabase.from('draws').upsert(
        {
          contest_number: contestNum,
          draw_date: lfData.dataApuracao || null,
          numbers,
          ...stats,
        },
        { onConflict: 'contest_number' }
      );
      if (!error) {
        synced.lotofacil = contestNum;
        totalSettledTickets += await settleLotofacilContest(supabase, contestNum, numbers, 0, 0);
      }
    }

    if (lmData?.numero && Array.isArray(lmData.listaDezenas) && lmData.listaDezenas.length === 20) {
      const contestNum = Number(lmData.numero);
      const numbers = lmData.listaDezenas.map(Number).sort((a, b) => a - b);
      const { error } = await supabase.from('draws_lotomania').upsert(
        {
          contest_number: contestNum,
          draw_date: lmData.dataApuracao || null,
          numbers,
        },
        { onConflict: 'contest_number' }
      );
      if (!error) synced.lotomania = contestNum;
    }

    return NextResponse.json({
      success: true,
      synced,
      latest_contest: synced.lotofacil,
      totalSettledTickets,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao sincronizar Caixa.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const incoming = Array.isArray(body.draws) ? body.draws : [];

    if (incoming.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Nenhum concurso enviado.' },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    const syncedContests: number[] = [];
    let totalSettledTickets = 0;

    for (const item of incoming) {
      const contestNum = Number(item.contest_number);
      const numbers = Array.from(
        new Set<number>(
          (Array.isArray(item.numbers) ? item.numbers : [])
            .map(Number)
            .filter((n: number) => Number.isFinite(n) && n >= 1 && n <= 25)
        )
      ).sort((a, b) => a - b);

      if (!contestNum || numbers.length !== 15) {
        continue;
      }

      const prize14 = Number(item.prize_14_value || 0);
      const prize15 = Number(item.prize_15_value || 0);
      const stats = computeLotofacilStats(numbers);

      const { error } = await supabase.from('draws').upsert(
        {
          contest_number: contestNum,
          draw_date: item.draw_date || new Date().toISOString().slice(0, 10),
          numbers,
          ...stats,
          prize_14_value: prize14,
          prize_15_value: prize15,
        },
        { onConflict: 'contest_number' }
      );

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      syncedContests.push(contestNum);
      totalSettledTickets += await settleLotofacilContest(
        supabase,
        contestNum,
        numbers,
        prize14,
        prize15
      );
    }

    if (syncedContests.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Nenhum concurso válido com 15 dezenas (01..25).' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      syncedContests,
      totalSettledTickets,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao gravar resultado manual.';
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
      .from('draws')
      .delete()
      .eq('contest_number', contestNumber);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao excluir concurso Lotofácil.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
