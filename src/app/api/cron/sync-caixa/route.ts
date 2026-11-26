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

interface ParsedDraw {
  contest_number: number;
  draw_date: string;
  numbers: number[];
  prize_14_value: number;
  prize_15_value: number;
}

async function fetchDrawsList(backfillCount: number): Promise<ParsedDraw[]> {
  // Fonte 1: CDN Global do GitHub (guilhermeasn/loteria.json) - Sem bloqueio de IP
  try {
    const resGh = await fetch(
      'https://githubusercontent.com',
      { cache: 'no-store' }
    );

    if (resGh.ok) {
      const allData: Record<string, string[]> = await resGh.json();
      const contestNumbers = Object.keys(allData)
        .map(Number)
        .sort((a, b) => a - b);

      const latest = contestNumbers[contestNumbers.length - 1];
      const start = Math.max(1, latest - backfillCount);
      const selected = contestNumbers.filter((c) => c >= start);

      return selected.map((c) => ({
        contest_number: c,
        draw_date: new Date().toISOString().split('T')[0],
        numbers: allData[String(c)].map((n) => parseInt(n, 10)),
        prize_14_value: 0,
        prize_15_value: 0,
      }));
    }
  } catch {
    // Segue para Fonte 2
  }

  // Fonte 2: API Guidi (Servidor São Paulo gru1)
  const resGuidi = await fetch('https://guidi.dev.br', {
    cache: 'no-store',
  });

  if (!resGuidi.ok) {
    throw new Error(`Falha ao buscar resultados (Status: ${resGuidi.status})`);
  }

  const data = await resGuidi.json();
  const latestNum = Number(data.numero);
  const startNum = Math.max(1, latestNum - backfillCount);
  const results: ParsedDraw[] = [];

  for (let c = startNum; c <= latestNum; c++) {
    const r =
      c === latestNum
        ? data
        : await (
            await fetch(`https://guidi.dev.br{c}`, {
              cache: 'no-store',
            })
          ).json();

    const [day, month, year] = (r.dataApuracao as string).split('/');
    const rateio15 = r.listaRateioPremio?.find((x: { faixa: number }) => x.faixa === 1);
    const rateio14 = r.listaRateioPremio?.find((x: { faixa: number }) => x.faixa === 2);

    results.push({
      contest_number: Number(r.numero),
      draw_date: `${year}-${month}-${day}`,
      numbers: (r.listaDezenas as string[]).map((n) => parseInt(n, 10)),
      prize_15_value: rateio15 ? Number(rateio15.valorPremio) : 0,
      prize_14_value: rateio14 ? Number(rateio14.valorPremio) : 0,
    });
  }

  return results;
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
    const supabase = createAdminClient();
    const { searchParams } = new URL(request.url);
    const backfillCount = Number(searchParams.get('backfill') || '0');

    const drawsToSync = await fetchDrawsList(backfillCount);
    const importedContests: number[] = [];

    for (const drawData of drawsToSync) {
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

    return NextResponse.json({
      success: true,
      synced_contests: importedContests,
      latest_contest: importedContests[importedContests.length - 1],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro desconhecido';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
