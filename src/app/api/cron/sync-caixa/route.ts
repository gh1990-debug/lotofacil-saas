import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

const FRAME_NUMBERS = new Set<number>([
  1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25,
]);

export interface DrawPayload {
  contest_number: number;
  draw_date: string;
  numbers: number[];
  prize_14_value: number;
  prize_15_value: number;
}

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

function validateDrawPayload(raw: DrawPayload): DrawPayload {
  const contestNum = Number(raw.contest_number);
  if (!Number.isInteger(contestNum) || contestNum <= 0) {
    throw new Error(`Número de concurso inválido: ${raw.contest_number}`);
  }

  if (!Array.isArray(raw.numbers)) {
    throw new Error(`Concurso #${contestNum}: lista de dezenas ausente.`);
  }

  const uniqueSorted = Array.from(
    new Set(
      raw.numbers
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 25)
    )
  ).sort((a, b) => a - b);

  if (uniqueSorted.length !== 15) {
    throw new Error(
      `Concurso #${contestNum}: requer exatamente 15 dezenas únicas entre 01 e 25 (recebido: ${uniqueSorted.length}).`
    );
  }

  const cleanDate =
    typeof raw.draw_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(raw.draw_date.slice(0, 10))
      ? raw.draw_date.slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  return {
    contest_number: contestNum,
    draw_date: cleanDate,
    numbers: uniqueSorted,
    prize_14_value: Number(raw.prize_14_value) || 0,
    prize_15_value: Number(raw.prize_15_value) || 0,
  };
}

async function processAndSaveDraws(drawsToSync: DrawPayload[]) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    throw new Error(
      'Chaves do Supabase ausentes na Vercel. Verifique NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.'
    );
  }

  const supabase = createAdminClient();
  const validated = drawsToSync
    .map(validateDrawPayload)
    .sort((a, b) => a.contest_number - b.contest_number);

  const importedContests: number[] = [];
  let prevNumbersInMemory: number[] | undefined = undefined;
  let lastContestNumber = 0;

  for (const drawData of validated) {
    let prevNumbers =
      lastContestNumber === drawData.contest_number - 1
        ? prevNumbersInMemory
        : undefined;

    if (!prevNumbers) {
      const { data: prevDraw } = await supabase
        .from('draws')
        .select('numbers')
        .eq('contest_number', drawData.contest_number - 1)
        .maybeSingle();
      prevNumbers = prevDraw?.numbers;
    }

    const metrics = calculateDrawMetrics(drawData.numbers, prevNumbers);
    prevNumbersInMemory = metrics.numbers;
    lastContestNumber = drawData.contest_number;

    const { error: upsertError } = await supabase.from('draws').upsert(
      {
        contest_number: drawData.contest_number,
        draw_date: drawData.draw_date,
        ...metrics,
        prize_14_value: drawData.prize_14_value,
        prize_15_value: drawData.prize_15_value,
      },
      { onConflict: 'contest_number' }
    );

    if (upsertError) {
      throw new Error(
        `Falha ao gravar concurso #${drawData.contest_number}: ${upsertError.message}`
      );
    }

    const { data: nextDraw } = await supabase
      .from('draws')
      .select('contest_number, numbers')
      .eq('contest_number', drawData.contest_number + 1)
      .maybeSingle();

    if (
      nextDraw &&
      Array.isArray(nextDraw.numbers) &&
      nextDraw.numbers.length === 15
    ) {
      const currentSet = new Set(metrics.numbers);
      const nextRepeated = nextDraw.numbers.filter((n: number) =>
        currentSet.has(n)
      ).length;
      await supabase
        .from('draws')
        .update({ repeated_from_prev: nextRepeated })
        .eq('contest_number', nextDraw.contest_number);
    }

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
        .maybeSingle();

      const drawnSet = new Set(metrics.numbers);
      const cyclePrizeDeltas = new Map<string, number>();

      for (const ticket of uncheckedTickets) {
        const hits = ticket.numbers.filter((n: number) =>
          drawnSet.has(n)
        ).length;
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
          .eq('id', ticket.id)
          .eq('is_checked', false);

        if (prizeWon > 0 && ticket.cycle_id) {
          const currentDelta = cyclePrizeDeltas.get(ticket.cycle_id) ?? 0;
          cyclePrizeDeltas.set(ticket.cycle_id, currentDelta + prizeWon);
        }
      }

      for (const [cycleId, totalAdded] of cyclePrizeDeltas.entries()) {
        const { data: cycle } = await supabase
          .from('user_cycles')
          .select('total_won')
          .eq('id', cycleId)
          .maybeSingle();

        if (cycle) {
          await supabase
            .from('user_cycles')
            .update({ total_won: Number(cycle.total_won) + totalAdded })
            .eq('id', cycleId);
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

    if (draws.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Nenhum sorteio enviado no corpo da requisição.' },
        { status: 400 }
      );
    }

    const synced = await processAndSaveDraws(draws);

    return NextResponse.json({
      success: true,
      synced_contests: synced,
      latest_contest: synced.at(-1),
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : 'Erro interno ao processar sorteios.';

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

  return NextResponse.json({
    success: true,
    status: 'operational',
    env_configured: {
      supabase_url: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
      service_role_key: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    },
  });
}
