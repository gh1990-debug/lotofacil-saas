import { hashSeed } from './core';
import {
  allocateEqualitarianTicketsV67,
  buildMasterPoolV67,
  EngineV67Type,
  SignalColorV67,
} from './pool-v67';
import { HistoricalDraw } from './types';

export interface BacktestRoundV67 {
  contestNumber: number;
  state: string;
  signal: SignalColorV67;
  matrixHits: number;
  bestTicketHits: number;
  tickets11: number;
  tickets12: number;
  tickets13: number;
  tickets14: number;
  tickets15: number;
}

export interface BacktestResultV67 {
  summary: {
    windowContests: number;
    testedContests: number;
    avgMatrixHits: number;
    totalPrizeTickets: number;
    tickets14Or15: number;
    scenarioFilterLabel: string;
  };
  rounds: BacktestRoundV67[];
}

export function runBlindBacktest50V67(
  drawsDesc: Array<{ contest_number: number; draw_date?: string; numbers: number[] }>,
  legacyMode: 'v4_1_elastic_full' | 'v4_1_pure' | 'sniper_15',
  customTicketsPerContest?: number
): BacktestResultV67 {
  const engine: EngineV67Type =
    legacyMode === 'sniper_15'
      ? 'SNIPER15'
      : legacyMode === 'v4_1_pure'
      ? 'PURO'
      : 'ELASTICO';

  const scenarioFilterLabel =
    engine === 'SNIPER15'
      ? '🟢 Sinal Verde'
      : engine === 'ELASTICO'
      ? '🟡 Sinal Amarelo'
      : '🟠🔴 Sinal Laranja & Vermelho';

  const chrono: HistoricalDraw[] = [...drawsDesc]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .map((d) => ({
      contest_number: Number(d.contest_number),
      draw_date: String(d.draw_date || ''),
      numbers: d.numbers.map(Number).sort((a, b) => a - b),
    }))
    .sort((a, b) => a.contest_number - b.contest_number);

  const warmup = Math.min(15, Math.max(3, chrono.length - 1));
  const candidateRounds = chrono.slice(warmup).slice(-50);
  const startIdx = chrono.length - candidateRounds.length;

  const rounds: BacktestRoundV67[] = [];
  let sumMatrixHits = 0;
  let totalPrizeTickets = 0;
  let tickets14Or15 = 0;

  for (let idx = startIdx; idx < chrono.length; idx++) {
    const pastSliceDesc = chrono.slice(0, idx).reverse();
    const current = chrono[idx];
    const actualSet = new Set(current.numbers);

    const qtyForRound =
      typeof customTicketsPerContest === 'number' && customTicketsPerContest > 0
        ? customTicketsPerContest
        : engine === 'SNIPER15'
        ? 12
        : engine === 'ELASTICO'
        ? 10
        : 3;

    // Pool enxuto e de alta precisão para rodar os motores v6.0 Áureos em menos de 1s na Vercel
    const simPoolSize = Math.max(20, qtyForRound * 2);

    const masterRes = buildMasterPoolV67(
      current.contest_number,
      pastSliceDesc,
      engine,
      simPoolSize
    );

    const signal = masterRes.meta.signal;

    // Filtragem estrita pelo cenário forte correspondente a cada motor
    const matchesStrongScenario =
      engine === 'SNIPER15'
        ? signal === 'VERDE'
        : engine === 'ELASTICO'
        ? signal === 'AMARELO'
        : signal === 'LARANJA' || signal === 'VERMELHO';

    if (!matchesStrongScenario) continue;

    const isChaosOverlap =
      engine === 'PURO' && (signal === 'LARANJA' || signal === 'VERMELHO');

    const userOffset =
      hashSeed(['backtest-v60-aureo', current.contest_number, engine]) %
      Math.max(1, masterRes.poolSize);

    const simulatedTickets = allocateEqualitarianTicketsV67(
      masterRes.pool,
      userOffset,
      qtyForRound,
      new Set(),
      isChaosOverlap
    );

    const matrixHits = masterRes.matrixActive.filter((n) => actualSet.has(n)).length;
    sumMatrixHits += matrixHits;

    let bestTicketHits = 0;
    let t11 = 0;
    let t12 = 0;
    let t13 = 0;
    let t14 = 0;
    let t15 = 0;

    for (const card of simulatedTickets) {
      const hits = card.filter((n) => actualSet.has(n)).length;
      if (hits > bestTicketHits) bestTicketHits = hits;
      if (hits === 11) t11++;
      else if (hits === 12) t12++;
      else if (hits === 13) t13++;
      else if (hits === 14) t14++;
      else if (hits === 15) t15++;
    }

    totalPrizeTickets += t11 + t12 + t13 + t14 + t15;
    tickets14Or15 += t14 + t15;

    const signalIcon =
      signal === 'VERDE'
        ? '🟢'
        : signal === 'AMARELO'
        ? '🟡'
        : signal === 'LARANJA'
        ? '🟠'
        : '🔴';

    rounds.push({
      contestNumber: current.contest_number,
      state: `${signalIcon} ${masterRes.meta.regime}`,
      signal,
      matrixHits,
      bestTicketHits,
      tickets11: t11,
      tickets12: t12,
      tickets13: t13,
      tickets14: t14,
      tickets15: t15,
    });
  }

  const testedCount = rounds.length;
  const avgMatrixHits =
    testedCount > 0 ? Number((sumMatrixHits / testedCount).toFixed(1)) : 0;

  return {
    summary: {
      windowContests: candidateRounds.length,
      testedContests: testedCount,
      avgMatrixHits,
      totalPrizeTickets,
      tickets14Or15,
      scenarioFilterLabel,
    },
    rounds: rounds.reverse(),
  };
}
