import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

const FRAME_NUMBERS = new Set();

function calculateDrawMetrics(numbers: number[], prevNumbers?: number[]) {
  const sorted = [...numbers].sort((a, b) => a - b);
  const even_count = sorted.filter((n) => n % 2 === 0).length;
  const odd_count = 15 - even_count;
  const frame_count = sorted.filter((n) => FRAME_NUMBERS.has(n)).length;
  const sum_total = sorted.reduce((acc, curr) => acc + curr, 0);

  let repeated_from_prev: number | null = null;
  if (prevNumbers && prevNumbers.length === 15) {
    const prevSet = new Set(prevNumbers);
    repeated_from_prev = sorted.filter((n) => prevSet.has(n)).length;
  }

  return {
    numbers: sorted,
    even_count,
    odd_count,
    frame_count,
    sum_total,
    repeated_from_prev,
  };
}

export interface DrawPayload {
  contest_number: number;
  draw_date: string;
  numbers: number[];
  prize_14_value: number;
  prize_15_value: number;
}

async function fetchFromGitHubCdn(backfillCount: number): Promise<DrawPayload[]> {
  // CDN Global do GitHub (guilhermeasn/loteria.json) - Nunca bloqueia IPs da Vercel
  const res = await fetch(
    'https://githubusercontent.com',
    { cache: 'no-store' }
  );

  if (!res.ok) {
    throw new Error(`CDN GitHub retornou status ${res.status}`);
  }

  const allDraws = (await res.json()) as Record<string, Array<number | string>>;
  const allContests = Object.keys(allDraws)
    .map((k) => parseInt(k, 10))
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b);

  const latest = allContests[allContests.length - 1];
  const start = Math.max(1, latest - backfillCount);
  const selected = allContests.filter((c) => c >= start);

  return selected.map((c) => ({
    contest_number: c,
    draw_date: new Date().toISOString().split('T'),
    numbers: allDraws[String(c)].map((n) => Number(n)),
    prize_14_value: 0,
    prize_15_value: 0,
  }));
}

async function processAndSaveDraws(drawsToSync: DrawPayload[]) {
  const supabase = createAdminClient();
  const importedContests: number[] = [];

  const ordered = [...drawsToSync].sort(
    (a, b) => a.contest_number - b.contest_number
  );

  for (const drawData of ordered) {
    const { data: prevDraw } = await supabase
      .from('draws')
      .select('numbers')
      .eq('contest_number', drawData.contest_number - 1)
      .single();

    const metrics = calculateDrawMetrics(drawData.numbers, prevDraw?.numbers);

    const { error: upsertError } = await supabase.from('draws').upsert({
      contest_number: drawData.contest_number,
      draw_date: drawData.draw_date,
      ...metrics,
      prize_14_value: drawData.prize_14_value,
      prize_15_value: drawData.prize_15_value,
    });

    if (upsertError) throw upsertError;
    importedContests.push(drawData.contest_number);

    // Conferência Automática de Bilhetes Pendentes
    const { data: uncheckedTickets } = await supabase
      .from('generated_tickets')
      .select('id, numbers, cycle_id')
      .eq('target_contest', drawData.contest_number)
      .eq('is_checked', false);

    if (uncheckedTickets && uncheckedTickets.length > 0) {
      const { data: settings } = await supabase
        .from('system_settings')
        .select('prize_11, prize_12, prize_13')
        .eq('id', 1)
        .single();

      const drawnSet = new Set(metrics.numbers);

      for (const ticket of uncheckedTickets) {
        const hits = ticket.numbers.filter((n: number) => drawnSet.has(n)).length;
        let prizeWon = 0;

        if (hits === 11) prizeWon = Number(settings?.prize_11 ?? 7);
        else if (hits === 12) prizeWon = Number(settings?.prize_12 ?? 14);
        else if (hits === 13) prizeWon = Number(settings?.prize_13 ?? 35);
        else if (hits === 14) prizeWon = drawData.prize_14_value;
        else if (hits === 15) prizeWon = drawData.prize_15_value;

        await supabase
          .from('generated_tickets')
          .update({
            is_checked: true,
            hits,
            prize_won: prizeWon,
          })
          .eq('id', ticket.id);

        if (prizeWon > 0 && ticket.cycle_id) {
          const { data: cycle } = await supabase
            .from('user_cycles')
            .select('total_won')
            .eq('id', ticket.cycle_id)
            .single();

          if (cycle) {
            await supabase
              .from('user_cycles')
              .update({ total_won: Number(cycle.total_won) + prizeWon })
              .eq('id', ticket.cycle_id);
          }
        }
      }
    }
  }

  return importedContests;
}

// POST: Sincronização instantânea disparada pelo navegador do celular
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const draws: DrawPayload[] = Array.isArray(body.draws) ? body.draws : [body];

    if (!draws.length || !draws.numbers || draws.numbers.length !== 15) {
      return NextResponse.json(
        { success: false, error: 'Dados de sorteio inválidos.' },
        { status: 400 }
      );
    }

    const synced = await processAndSaveDraws(draws);
    return NextResponse.json({
      success: true,
      synced_contests: synced,
      latest_contest: synced[synced.length - 1],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro desconhecido';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// GET: Sincronização 100% automática via Cron da Vercel usando GitHub CDN
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (
    process.env.CRON_SECRET &&
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const backfillCount = Number(searchParams.get('backfill') || '0');

    const drawsToSync = await fetchFromGitHubCdn(backfillCount);
    const synced = await processAndSaveDraws(drawsToSync);

    return NextResponse.json({
      success: true,
      source: 'github-cdn-automatic',
      synced_contests: synced,
      latest_contest: synced[synced.length - 1],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro desconhecido';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
