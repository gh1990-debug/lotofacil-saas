import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

interface CaixaDrawPayload {
  numero: number;
  dataApuracao?: string;
  listaDezenas?: string[];
  listaRateioPremio?: Array<{
    faixa?: number;
    numeroDeGanhadores?: number;
    valorPremio?: number;
  }>;
}

const FRAME_SET = new Set([1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25]);

function computeLotofacilStats(numbers: number[]) {
  const even_count = numbers.filter((n) => n % 2 === 0).length;
  const odd_count = numbers.length - even_count;
  const frame_count = numbers.filter((n) => FRAME_SET.has(n)).length;
  const sum_total = numbers.reduce((acc, n) => acc + n, 0);
  return { even_count, odd_count, frame_count, sum_total };
}

function normalizeDrawDate(raw?: string): string {
  const s = String(raw || '').trim();
  const brMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

async function fetchWithTimeout(url: string, ms = 7000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLatestDrawWithFallback(
  modality: 'lotofacil' | 'lotomania'
): Promise<CaixaDrawPayload | null> {
  const endpoints = [
    `https://caixa.gov.br{modality}`,
    `https://herokuapp.com{modality}/latest`,
    `https://guidi.dev.br{modality}/ultimo`,
  ];

  for (const url of endpoints) {
    try {
      const res = await fetchWithTimeout(url, 6500);
      if (!res.ok) continue;
      const json = (await res.json()) as Record<string, unknown>;
      const numero = Number(json.numero ?? json.concurso ?? 0);
      const rawDezenas = Array.isArray(json.listaDezenas)
        ? json.listaDezenas
        : Array.isArray(json.dezenas)
        ? json.dezenas
        : [];
      const listaDezenas = rawDezenas.map((d) => String(d));

      if (numero > 0 && listaDezenas.length >= 15) {
        return {
          numero,
          dataApuracao: String(json.dataApuracao ?? json.data ?? ''),
          listaDezenas,
          listaRateioPremio: Array.isArray(json.listaRateioPremio)
            ? (json.listaRateioPremio as CaixaDrawPayload['listaRateioPremio'])
            : undefined,
        };
      }
    } catch {
      // Tenta próximo espelho oficial
    }
  }
  return null;
}

async function syncAffectedCycles(
  supabase: ReturnType<typeof createAdminClient>,
  cycleIds: Set<string>
) {
  for (const cycleId of cycleIds) {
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

  await syncAffectedCycles(supabase, affectedCycles);
  return ticketsToSettle.length;
}

async function settleLotomaniaContest(
  supabase: ReturnType<typeof createAdminClient>,
  contestNumber: number,
  drawnNumbers: number[],
  prizesByHits: Record<number, number> = {}
): Promise<number> {
  const { data: pendingTickets } = await supabase
    .from('generated_tickets')
    .select('id, cycle_id, numbers')
    .eq('target_contest', contestNumber);

  const ticketsToSettle = (pendingTickets || []).filter(
    (t) => Array.isArray(t.numbers) && t.numbers.length === 50
  );

  if (ticketsToSettle.length === 0) return 0;

  const drawnSet = new Set(drawnNumbers);
  const affectedCycles = new Set<string>();

  for (const t of ticketsToSettle) {
    const hits = (t.numbers as number[]).filter((n) => drawnSet.has(Number(n))).length;
    const prizeWon =
      hits === 20 || hits === 19 || hits === 18 || hits === 17 || hits === 16 || hits === 15 || hits === 0
        ? Number(prizesByHits[hits] ?? 0)
        : 0;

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

  await syncAffectedCycles(supabase, affectedCycles);
  return ticketsToSettle.length;
}

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && authHeader && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = createAdminClient();
    const [lfData, lmData] = await Promise.all([
      fetchLatestDrawWithFallback('lotofacil'),
      fetchLatestDrawWithFallback('lotomania'),
    ]);

    const synced: Record<string, number | null> = { lotofacil: null, lotomania: null };
    const dbErrors: string[] = [];
    let totalSettledTickets = 0;

    if (lfData?.numero && Array.isArray(lfData.listaDezenas) && lfData.listaDezenas.length === 15) {
      const contestNum = Number(lfData.numero);
      const numbers = lfData.listaDezenas.map(Number).sort((a, b) => a - b);
      const stats = computeLotofacilStats(numbers);

      let prize14 = 0;
      let prize15 = 0;
      if (Array.isArray(lfData.listaRateioPremio)) {
        for (const r of lfData.listaRateioPremio) {
          if (Number(r.faixa) === 1) prize15 = Number(r.valorPremio || 0);
          if (Number(r.faixa) === 2) prize14 = Number(r.valorPremio || 0);
        }
      }

      const { error } = await supabase.from('draws').upsert(
        {
          contest_number: contestNum,
          draw_date: normalizeDrawDate(lfData.dataApuracao),
          numbers,
          ...stats,
          prize_14_value: prize14,
          prize_15_value: prize15,
        },
        { onConflict: 'contest_number' }
      );

      if (error) {
        dbErrors.push(`Lotofácil #${contestNum}: ${error.message}`);
      } else {
        synced.lotofacil = contestNum;
        totalSettledTickets += await settleLotofacilContest(
          supabase,
          contestNum,
          numbers,
          prize14,
          prize15
        );
      }
    }

    if (lmData?.numero && Array.isArray(lmData.listaDezenas) && lmData.listaDezenas.length === 20) {
      const contestNum = Number(lmData.numero);
      const numbers = lmData.listaDezenas.map(Number).sort((a, b) => a - b);

      const prizesByHits: Record<number, number> = {};
      if (Array.isArray(lmData.listaRateioPremio)) {
        const faixaToHits: Record<number, number> = {
          1: 20,
          2: 19,
          3: 18,
          4: 17,
          5: 16,
          6: 15,
          7: 0,
        };
        for (const r of lmData.listaRateioPremio) {
          const h = faixaToHits[Number(r.faixa)];
          if (h !== undefined) prizesByHits[h] = Number(r.valorPremio || 0);
        }
      }

      const { error } = await supabase.from('draws_lotomania').upsert(
        {
          contest_number: contestNum,
          draw_date: normalizeDrawDate(lmData.dataApuracao),
          numbers,
        },
        { onConflict: 'contest_number' }
      );

      if (error) {
        dbErrors.push(`Lotomania #${contestNum}: ${error.message}`);
      } else {
        synced.lotomania = contestNum;
        totalSettledTickets += await settleLotomaniaContest(
          supabase,
          contestNum,
          numbers,
          prizesByHits
        );
      }
    }

    if (!synced.lotofacil && !synced.lotomania) {
      return NextResponse.json(
        {
          success: false,
          error:
            dbErrors[0] ||
            'A API da Caixa está temporariamente indisponível. Use o cadastro manual abaixo ou tente novamente em alguns minutos.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      synced,
      latest_contest: synced.lotofacil,
      totalSettledTickets,
      warnings: dbErrors,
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
          draw_date: normalizeDrawDate(item.draw_date),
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
