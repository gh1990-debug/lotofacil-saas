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

async function fetchLatestLotofacil(contestNumber?: number) {
  // Tentativa 1: API Guidi (Aceita IPs do Brasil - São Paulo gru1)
  try {
    const guidiSuffix = contestNumber ? `/${contestNumber}` : '/ultimo';
    const resGuidi = await fetch(
      `https://guidi.dev.br{guidiSuffix}`,
      { cache: 'no-store' }
    );

    if (resGuidi.ok) {
      const data = await resGuidi.json();
      const numbers = (data.listaDezenas as string[]).map((n) => parseInt(n, 10));
      const rateio15 = data.listaRateioPremio?.find((r: { faixa: number }) => r.faixa === 1);
      const rateio14 = data.listaRateioPremio?.find((r: { faixa: number }) => r.faixa === 2);
      const [day, month, year] = (data.dataApuracao as string).split('/');

      return {
        contest_number: Number(data.numero),
        draw_date: `${year}-${month}-${day}`,
        numbers,
        prize_15_value: rateio15 ? Number(rateio15.valorPremio) : 0,
        prize_14_value: rateio14 ? Number(rateio14.valorPremio) : 0,
      };
    }
  } catch {
    // Segue para tentativa 2
  }

  // Tentativa 2: API Direta da Caixa (Com cabeçalhos de navegador)
  const caixaUrl = contestNumber
    ? `https://caixa.gov.br{contestNumber}`
    : `https://caixa.gov.br`;

  const resCaixa = await fetch(caixaUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json, text/plain, */*',
      Origin: 'https://caixa.gov.br',
      Referer: 'https://caixa.gov.br/',
    },
    cache: 'no-store',
  });

  if (!resCaixa.ok) {
    throw new Error(`Caixa bloqueou acesso (Status: ${resCaixa.status})`);
  }

  const data = await resCaixa.json();
  const numbers = (data.listaDezenas as string[]).map((n) => parseInt(n, 10));
  const rateio15 = data.listaRateioPremio?.find((r: { faixa: number }) => r.faixa === 1);
  const rateio14 = data.listaRateioPremio?.find((r: { faixa: number }) => r.faixa === 2);
  const [day, month, year] = (data.dataApuracao as string).split('/');

  return {
    contest_number: Number(data.numero),
    draw_date: `${year}-${month}-${day}`,
    numbers,
    prize_15_value: rateio15 ? Number(rateio15.valorPremio) : 0,
    prize_14_value: rateio14 ? Number(rateio14.valorPremio) : 0,
  };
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

    const latestDraw = await fetchLatestLotofacil();

    const startContest =
      backfillCount > 0
        ? Math.max(1, latestDraw.contest_number - backfillCount)
        : latestDraw.contest_number;

    const importedContests: number[] = [];

    for (let c = startContest; c <= latestDraw.contest_number; c++) {
      const drawData = c === latestDraw.contest_number ? latestDraw : await fetchLatestLotofacil(c);

      const { data: prevDraw } = await supabase
        .from('draws')
        .select('numbers')
        .eq('contest_number', c - 1)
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
      importedContests.push(c);

      const { data: uncheckedTickets } = await supabase
        .from('generated_tickets')
        .select('id, numbers, cycle_id')
        .eq('target_contest', c)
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
      latest_contest: latestDraw.contest_number,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro desconhecido';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
