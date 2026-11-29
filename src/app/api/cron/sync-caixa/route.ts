import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

const FRAME_SET = new Set(Array.of(1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25));

interface IncomingDraw {
  contest_number: number;
  draw_date: string;
  numbers: number[];
  prize_14_value: number;
  prize_15_value: number;
}

function calcCombinations(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = (res * (n - i + 1)) / i;
  }
  return Math.round(res);
}

function calculateMultipleTicketPrize(
  ticketNumbers: number[],
  drawnSet: Set<number>,
  prizes: { p11: number; p12: number; p13: number; p14: number; p15: number }
): { mainHits: number; totalPrize: number } {
  const totalMarked = ticketNumbers.length;
  const k = ticketNumbers.filter((n) => drawnSet.has(n)).length;
  const m = totalMarked - k;

  if (totalMarked === 15) {
    let totalPrize = 0;
    if (k === 11) totalPrize = prizes.p11;
    else if (k === 12) totalPrize = prizes.p12;
    else if (k === 13) totalPrize = prizes.p13;
    else if (k === 14) totalPrize = prizes.p14;
    else if (k === 15) totalPrize = prizes.p15;
    return { mainHits: k, totalPrize };
  }

  let totalPrize = 0;
  for (let h = 11; h <= 15; h++) {
    if (k >= h && m >= 15 - h) {
      const combosWithH = calcCombinations(k, h) * calcCombinations(m, 15 - h);
      if (h === 11) totalPrize += combosWithH * prizes.p11;
      else if (h === 12) totalPrize += combosWithH * prizes.p12;
      else if (h === 13) totalPrize += combosWithH * prizes.p13;
      else if (h === 14) totalPrize += combosWithH * prizes.p14;
      else if (h === 15) totalPrize += combosWithH * prizes.p15;
    }
  }

  return { mainHits: k, totalPrize };
}

function parseBrDate(raw: string): string {
  const parts = String(raw || '').split('/');
  if (parts.length === 3) return `${parts.at(2)}-${parts.at(1)}-${parts.at(0)}`;
  return new Date().toISOString().slice(0, 10);
}
async function fetchLatestFromCaixa(): Promise<IncomingDraw> {
  // Fonte 1: API Guidi Loterias
  try {
    const res1 = await fetch('https://guidi.dev.br', {
      cache: 'no-store',
    });
    if (res1.ok) {
      const d = await res1.json();
      const nums = (d.listaDezenas || []).map((n: string) => parseInt(n, 10)).sort((a: number, b: number) => a - b);
      if (d.numero && nums.length === 15) {
        const p15 = d.listaRateioPremio?.find((p: { faixa: number; valorPremio: number }) => p.faixa === 1)?.valorPremio || 0;
        const p14 = d.listaRateioPremio?.find((p: { faixa: number; valorPremio: number }) => p.faixa === 2)?.valorPremio || 0;
        return {
          contest_number: Number(d.numero),
          draw_date: parseBrDate(d.dataApuracao),
          numbers: nums,
          prize_14_value: Number(p14),
          prize_15_value: Number(p15),
        };
      }
    }
  } catch {
    // Segue para Fonte 2
  }

  // Fonte 2: Loterias Caixa API (Vercel Mirror)
  try {
    const res2 = await fetch('https://herokuapp.com', {
      cache: 'no-store',
    });
    if (res2.ok) {
      const d = await res2.json();
      const nums = (d.dezenas || []).map((n: string) => parseInt(n, 10)).sort((a: number, b: number) => a - b);
      if (d.concurso && nums.length === 15) {
        const p15 = d.premiacoes?.find((p: { faixa: number; valorPremio: number }) => p.faixa === 1)?.valorPremio || 0;
        const p14 = d.premiacoes?.find((p: { faixa: number; valorPremio: number }) => p.faixa === 2)?.valorPremio || 0;
        return {
          contest_number: Number(d.concurso),
          draw_date: parseBrDate(d.data),
          numbers: nums,
          prize_14_value: Number(p14),
          prize_15_value: Number(p15),
        };
      }
    }
  } catch {
    // Segue para Fonte 3
  }

  // Fonte 3: Servicebus Oficial Caixa
  const res3 = await fetch('https://caixa.gov.br', {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
    cache: 'no-store',
  });
  if (!res3.ok) {
    throw new Error('As 3 fontes da Caixa estão temporariamente indisponíveis. Use o cadastro manual abaixo se precisar.');
  }
  const d3 = await res3.json();
  const nums3 = (d3.listaDezenas || []).map((n: string) => parseInt(n, 10)).sort((a: number, b: number) => a - b);
  const p15_3 = d3.listaRateioPremio?.find((p: { faixa: number; valorPremio: number }) => p.faixa === 1)?.valorPremio || 0;
  const p14_3 = d3.listaRateioPremio?.find((p: { faixa: number; valorPremio: number }) => p.faixa === 2)?.valorPremio || 0;

  return {
    contest_number: Number(d3.numero),
    draw_date: parseBrDate(d3.dataApuracao),
    numbers: nums3,
    prize_14_value: Number(p14_3),
    prize_15_value: Number(p15_3),
  };
}
async function processDrawsAndSettleTickets(incomingList: IncomingDraw[]) {
  const supabase = createAdminClient();

  const { data: settings } = await supabase
    .from('system_settings')
    .select('prize_11, prize_12, prize_13')
    .eq('id', 1)
    .maybeSingle();

  const p11 = Number(settings?.prize_11 ?? 7);
  const p12 = Number(settings?.prize_12 ?? 14);
  const p13 = Number(settings?.prize_13 ?? 35);

  const syncedContests: number[] = [];
  let totalSettledTickets = 0;

  const sortedIncoming = [...incomingList].sort((a, b) => a.contest_number - b.contest_number);

  for (const item of sortedIncoming) {
    const nums = Array.from(new Set(item.numbers.map(Number)))
      .filter((n) => n >= 1 && n <= 25)
      .sort((a, b) => a - b);

    if (nums.length !== 15) continue;

    const evenCount = nums.filter((n) => n % 2 === 0).length;
    const oddCount = 15 - evenCount;
    const frameCount = nums.filter((n) => FRAME_SET.has(n)).length;
    const sumTotal = nums.reduce((acc, n) => acc + n, 0);

    const { data: prevDraw } = await supabase
      .from('draws')
      .select('numbers')
      .eq('contest_number', item.contest_number - 1)
      .maybeSingle();

    let repeatedFromPrev: number | null = null;
    if (prevDraw && Array.isArray(prevDraw.numbers)) {
      const prevSet = new Set(prevDraw.numbers);
      repeatedFromPrev = nums.filter((n) => prevSet.has(n)).length;
    }

    const { error: upsertErr } = await supabase.from('draws').upsert(
      {
        contest_number: item.contest_number,
        draw_date: item.draw_date || new Date().toISOString().slice(0, 10),
        numbers: nums,
        even_count: evenCount,
        odd_count: oddCount,
        frame_count: frameCount,
        sum_total: sumTotal,
        repeated_from_prev: repeatedFromPrev,
        prize_14_value: Number(item.prize_14_value || 0),
        prize_15_value: Number(item.prize_15_value || 0),
      },
      { onConflict: 'contest_number' }
    );

    if (upsertErr) throw new Error(upsertErr.message);
    syncedContests.push(item.contest_number);
    const { data: pendingTickets } = await supabase
      .from('generated_tickets')
      .select('id, cycle_id, numbers')
      .eq('target_contest', item.contest_number)
      .eq('is_checked', false);

    if (pendingTickets && pendingTickets.length > 0) {
      const drawnSet = new Set(nums);
      const cyclePrizeAddMap = new Map<string, number>();

      for (const ticket of pendingTickets) {
        const { mainHits, totalPrize } = calculateMultipleTicketPrize(ticket.numbers, drawnSet, {
          p11,
          p12,
          p13,
          p14: Number(item.prize_14_value || 0),
          p15: Number(item.prize_15_value || 0),
        });

        await supabase
          .from('generated_tickets')
          .update({
            is_checked: true,
            hits: mainHits,
            prize_won: totalPrize,
          })
          .eq('id', ticket.id);

        totalSettledTickets++;

        if (ticket.cycle_id && totalPrize > 0) {
          cyclePrizeAddMap.set(
            ticket.cycle_id,
            (cyclePrizeAddMap.get(ticket.cycle_id) || 0) + totalPrize
          );
        }
      }

      for (const [cycleId, prizeToAdd] of cyclePrizeAddMap.entries()) {
        const { data: cycleRow } = await supabase
          .from('user_cycles')
          .select('total_won')
          .eq('id', cycleId)
          .maybeSingle();

        if (cycleRow) {
          await supabase
            .from('user_cycles')
            .update({ total_won: Number(cycleRow.total_won || 0) + prizeToAdd })
            .eq('id', cycleId);
        }
      }
    }
  }

  return { syncedContests, totalSettledTickets };
}

export async function GET() {
  try {
    const latestDraw = await fetchLatestFromCaixa();
    const result = await processDrawsAndSettleTickets([latestDraw]);
    return NextResponse.json({
      success: true,
      latest_contest: latestDraw.contest_number,
      ...result,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro na sincronização automática.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const drawsList: IncomingDraw[] = Array.isArray(body.draws) ? body.draws : [];
    if (drawsList.length === 0) {
      throw new Error('Nenhum sorteio informado.');
    }
    const result = await processDrawsAndSettleTickets(drawsList);
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro ao processar sorteios.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
