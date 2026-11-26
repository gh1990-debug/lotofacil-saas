import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

const FRAME_NUMBERS = new Set<number>([
  1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25,
]);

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

function normalizeDateBR(rawDate?: string): string {
  if (!rawDate) return new Date().toISOString().slice(0, 10);
  if (rawDate.includes('/')) {
    const parts = rawDate.split('/');
    if (parts.length === 3) {
      return `${parts.at(2)}-${parts.at(1)}-${parts.at(0)}`;
    }
  }
  return rawDate.slice(0, 10);
}

async function fetchFromGitHubCdn(backfillCount: number): Promise<DrawPayload[]> {
  const candidateUrls = [
    'https://githubusercontent.com',
    'https://githubusercontent.com',
  ];

  let rawJson: unknown = null;
  let lastStatus = 0;

  for (const url of candidateUrls) {
    const res = await fetch(url, { cache: 'no-store' });
    lastStatus = res.status;
    if (res.ok) {
      rawJson = await res.json();
      break;
    }
  }

  if (!rawJson) {
    throw new Error(`CDN GitHub indisponível (Status: ${lastStatus})`);
  }

  const parsedList: DrawPayload[] = [];

  if (Array.isArray(rawJson)) {
    for (const item of rawJson) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const num = Number(obj.concurso ?? obj.numero ?? 0);
      const rawDezenas = (obj.dezenas ?? obj.listaDezenas) as Array<string | number> | undefined;
      if (num > 0 && Array.isArray(rawDezenas) && rawDezenas.length === 15) {
        parsedList.push({
          contest_number: num,
          draw_date: normalizeDateBR(String(obj.data ?? obj.dataApuracao ?? '')),
          numbers: rawDezenas.map((n) => Number(n)),
          prize_14_value: 0,
          prize_15_value: 0,
        });
      }
    }
  } else if (rawJson && typeof rawJson === 'object') {
    const dict = rawJson as Record<string, unknown>;
    for (const key of Object.keys(dict)) {
      const contestNum = parseInt(key, 10);
      const val = dict[key];
      if (contestNum > 0 && Array.isArray(val) && val.length === 15) {
        parsedList.push({
          contest_number: contestNum,
          draw_date: new Date().toISOString().slice(0, 10),
          numbers: val.map((n) => Number(n)),
          prize_14_value: 0,
          prize_15_value: 0,
        });
      }
    }
  }

  if (parsedList.length === 0) {
    throw new Error('Nenhum concurso válido encontrado no JSON.');
  }

  parsedList.sort((a, b) => a.contest_number - b.contest_number);
  const sliceCount = Math.max(1, backfillCount + 1);
  return parsedList.slice(-sliceCount);
}

async function processAndSaveDraws(drawsToSync: DrawPayload[]) {
  const supabase = createAdminClient();
  const importedContests: number[] = [];

  const ordered = [...drawsToSync].sort(
    (a, b) => a.contest_number - b.contest_number
  );

  let prevNumbersInMemory: number[] | undefined = undefined;

  for (const drawData of ordered) {
    let prevNumbers = prevNumbersInMemory;

    if (!prevNumbers) {
      const { data: prevDraw } = await supabase
        .from('draws')
        .select('numbers')
        .eq('contest_number', drawData.contest_number - 1)
        .single();
      prevNumbers = prevDraw?.numbers;
    }

    const metrics = calculateDrawMetrics(drawData.numbers, prevNumbers);
    prevNumbersInMemory = metrics.numbers;

    const { error: upsertError } = await supabase.from('draws').upsert({
      contest_number: drawData.contest_number,
      draw_date: drawData.draw_date,
      ...metrics,
      prize_14_value: drawData.prize_14_value,
      prize_15_value: drawData.prize_15_value,
    });

    if (upsertError) throw upsertError;
    importedContests.push(drawData.contest_number);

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

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const draws: DrawPayload[] = Array.isArray(body.draws) ? body.draws : [body];
    const firstDraw = draws.at(0);

    if (!firstDraw || !Array.isArray(firstDraw.numbers) || firstDraw.numbers.length !== 15) {
      return NextResponse.json(
        { success: false, error: 'Dados de sorteio inválidos.' },
        { status: 400 }
      );
    }

    const synced = await processAndSaveDraws(draws);
    return NextResponse.json({
      success: true,
      synced_contests: synced,
      latest_contest: synced.at(-1),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro desconhecido';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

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
      latest_contest: synced.at(-1),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro desconhecido';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
