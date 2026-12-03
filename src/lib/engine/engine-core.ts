export type RegimeState = 'CACA' | 'CRUZEIRO';

export interface HistoricalDraw {
  contest_number: number;
  numbers: number[];
  draw_date?: string;
}

export interface CustomLabOptions {
  matrixSize?: number;
  fixedCount?: number;
  ticketCount?: number;
  ticketSize?: number;
  diversifyBolao?: boolean;
  useMirrorShield?: boolean;
  batchNumber?: number;
}

export interface EngineParams {
  mode?: 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab' | 'sniper_15';
  ticketCount?: number;
  ticketSize?: number;
  diversifyBolao?: boolean;
  batchNumber?: number;
  useMirrorShield?: boolean;
  disableAnomalies?: boolean;
  variationSeed?: number;
  blockedKeys?: string[];
  userId?: string;
  jackpotTier?: 'REGULAR' | 'ACCUMULATED' | 'SPECIAL';
  estimatedPrize?: number;
  consecutiveMatrixMisses?: number;
  customOptions?: CustomLabOptions;
}

export interface EntryAdvisory {
  statusLevel: 'MAX_ATTACK' | 'GO' | 'STRONG' | 'MODERATE' | 'SHIELD' | 'STOP';
  headline: string;
  actionMessage: string;
  opportunityIndex: number;
  totalEvPercent: number;
  riskTag: string;
  recommendedBudgetFactor: number;
}

export interface NumberMetrics {
  num: number;
  freq4: number;
  freq8: number;
  freq15: number;
  freq30: number;
  jejum: number;
  streak: number;
  wasPresent: boolean;
  neighborsCount: number;
  row: number;
  col: number;
  isFrame: boolean;
  isPrime: boolean;
  score: number;
  exhaustedBlocked: boolean;
  leaderImmune: boolean;
}

export interface MatrixResult {
  matrix19: number[];
  excluded6: number[];
  mirrorNumbers: number[];
  leaders: number[];
  satellites: number[];
  presentCount: number;
  absentCount: number;
  thirdsSplit: [number, number, number];
}

export const FRAME_SET = new Set(
  Array.of(1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25)
);

export const PRIMES_SET = new Set(Array.of(2, 3, 5, 7, 11, 13, 17, 19, 23));

export function getRow(n: number): number {
  return Math.floor((n - 1) / 5);
}

export function getCol(n: number): number {
  return (n - 1) % 5;
}

export function hashSeed(parts: Array<number | string>): number {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    const str = String(p);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h >>> 0;
}

export function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getHammingDistance(a: number[], b: number[]): number {
  const setB = new Set(b);
  let diff = 0;
  for (const n of a) {
    if (!setB.has(n)) diff++;
  }
  return diff;
}

export function normalizeDrawsDesc(draws: HistoricalDraw[]): HistoricalDraw[] {
  const byContest = new Map<number, HistoricalDraw>();
  for (const d of draws) {
    if (Array.isArray(d.numbers) && d.numbers.length === 15) {
      byContest.set(Number(d.contest_number), {
        ...d,
        contest_number: Number(d.contest_number),
        numbers: [...d.numbers].map(Number).sort((a, b) => a - b),
      });
    }
  }
  return Array.from(byContest.values()).sort(
    (a, b) => b.contest_number - a.contest_number
  );
}
export function detectState(drawsDesc: HistoricalDraw[]): {
  state: RegimeState;
  lastRep: number;
  stateReason: string;
} {
  const ordered = normalizeDrawsDesc(drawsDesc);
  const d0 = ordered.at(0);
  const d1 = ordered.at(1);
  if (!d0 || !d1) {
    return {
      state: 'CRUZEIRO',
      lastRep: 9,
      stateReason: 'Base inicial em equilíbrio estatístico (9P / 6A).',
    };
  }
  const set1 = new Set(d1.numbers);
  const lastRep = d0.numbers.filter((n) => set1.has(n)).length;

  if (lastRep >= 10) {
    return {
      state: 'CACA',
      lastRep,
      stateReason: `Modo CAÇA ativado (${lastRep} repetições no #${d0.contest_number} -> foco em 13P + 6A na Matriz 19).`,
    };
  }
  if (lastRep <= 7) {
    return {
      state: 'CACA',
      lastRep,
      stateReason: `Rebote de CAÇA ativado (${lastRep} repetições no #${d0.contest_number} -> ${15 - lastRep} ausentes entraram; matriz 13P + 6A).`,
    };
  }
  return {
    state: 'CRUZEIRO',
    lastRep,
    stateReason: `Modo CRUZEIRO ativo (${lastRep} repetições no #${d0.contest_number} -> distribuição equilibrada 12P + 7A).`,
  };
}

export function buildNumberMetrics(
  drawsDesc: HistoricalDraw[],
  regime: RegimeState,
  lastRep: number
): NumberMetrics[] {
  const ordered = normalizeDrawsDesc(drawsDesc);
  const lastDrawNums = ordered.at(0)?.numbers || [];
  const lastDrawSet = new Set(lastDrawNums);

  const rowHitsLast = Array.of(0, 0, 0, 0, 0);
  const colHitsLast = Array.of(0, 0, 0, 0, 0);
  for (const n of lastDrawNums) {
    rowHitsLast[getRow(n)]++;
    colHitsLast[getCol(n)]++;
  }

  const isExtremeHangover = lastRep >= 11;
  const w4 = isExtremeHangover ? 0.35 : regime === 'CACA' ? 0.3 : 0.25;
  const w8 = isExtremeHangover ? 0.35 : regime === 'CACA' ? 0.3 : 0.25;
  const w15 = isExtremeHangover ? 0.2 : 0.25;
  const w30 = isExtremeHangover ? 0.1 : 0.25;

  const metrics: NumberMetrics[] = [];

  for (let num = 1; num <= 25; num++) {
    let freq4 = 0;
    let freq8 = 0;
    let freq15 = 0;
    let freq30 = 0;
    let jejum = 0;
    let streak = 0;
    let foundFirst = false;

    const limit = Math.min(30, ordered.length);
    for (let i = 0; i < limit; i++) {
      const has = ordered.at(i)!.numbers.includes(num);
      if (has) {
        if (i < 4) freq4++;
        if (i < 8) freq8++;
        if (i < 15) freq15++;
        freq30++;
      }
      if (!foundFirst) {
        if (has) {
          streak++;
        } else if (streak > 0) {
          foundFirst = true;
        } else {
          jejum++;
        }
      } else if (streak === 0 && has) {
        foundFirst = true;
      }
    }

    const wasPresent = lastDrawSet.has(num);
    const leaderImmune = wasPresent && freq15 >= 11;
    let neighborsCount = 0;
    if (num > 1 && lastDrawSet.has(num - 1)) neighborsCount++;
    if (num < 25 && lastDrawSet.has(num + 1)) neighborsCount++;

    const r = getRow(num);
    const c = getCol(num);
    const spatialLc = rowHitsLast[r] + colHitsLast[c];

    const r4 = freq4 / Math.max(1, Math.min(4, ordered.length));
    const r8 = freq8 / Math.max(1, Math.min(8, ordered.length));
    const r15 = freq15 / Math.max(1, Math.min(15, ordered.length));
    const r30 = freq30 / Math.max(1, Math.min(30, ordered.length));

    let score = r4 * w4 + r8 * w8 + r15 * w15 + r30 * w30;

    if (isExtremeHangover) {
      if (streak >= 4 && !leaderImmune) score *= 0.48;
      else if (streak === 3 && !leaderImmune) score *= 0.72;
      if (!wasPresent && (jejum === 2 || jejum === 3)) score += 0.14;
      if (wasPresent && (streak === 1 || streak === 2)) score += 0.08;
    } else if (regime === 'CACA') {
      if (streak === 1 || streak === 2) score += 0.07;
      if (streak >= 4 && !leaderImmune) score *= 0.62;
    } else {
      if (!wasPresent && (jejum === 1 || jejum === 2)) score += 0.07;
      if (streak === 2) score += 0.06;
    }

    if (leaderImmune) score += 0.06;
    score += neighborsCount * 0.015 + spatialLc * 0.004;

    metrics.push({
      num,
      freq4,
      freq8,
      freq15,
      freq30,
      jejum,
      streak,
      wasPresent,
      neighborsCount,
      row: r,
      col: c,
      isFrame: FRAME_SET.has(num),
      isPrime: PRIMES_SET.has(num),
      score: Number(score.toFixed(5)),
      exhaustedBlocked: streak >= 4 && !leaderImmune,
      leaderImmune,
    });
  }

  return metrics.sort((a, b) => b.score - a.score || a.num - b.num);
}
export function buildStratifiedMatrix(
  metricsDesc: NumberMetrics[],
  regime: RegimeState,
  lastRep: number,
  targetSize = 19
): MatrixResult {
  const top9 = new Set(metricsDesc.slice(0, 9).map((m) => m.num));
  const mid8 = new Set(metricsDesc.slice(9, 17).map((m) => m.num));
  const bot8 = new Set(metricsDesc.slice(17, 25).map((m) => m.num));

  const presentPool = metricsDesc.filter((m) => m.wasPresent);
  const absentPool = metricsDesc.filter((m) => !m.wasPresent);

  const isExtremeHangover = lastRep >= 11;
  const targetPresent =
    targetSize === 20
      ? regime === 'CACA' && !isExtremeHangover
        ? 14
        : 13
      : regime === 'CACA' && !isExtremeHangover
      ? 13
      : 12;
  const targetAbsent = targetSize - targetPresent;

  const sortedPresent = [...presentPool].sort((a, b) => {
    if (a.leaderImmune !== b.leaderImmune) return Number(b.leaderImmune) - Number(a.leaderImmune);
    const aCut = isExtremeHangover && a.streak >= 3 ? 2 : a.streak >= 4 ? 1 : 0;
    const bCut = isExtremeHangover && b.streak >= 3 ? 2 : b.streak >= 4 ? 1 : 0;
    if (aCut !== bCut) return aCut - bCut;
    return b.score - a.score || a.num - b.num;
  });

  const sortedAbsent = [...absentPool].sort((a, b) => {
    const aRet = a.jejum === 1 ? 2 : a.jejum === 2 ? 1 : 0;
    const bRet = b.jejum === 1 ? 2 : b.jejum === 2 ? 1 : 0;
    if (aRet !== bRet) return bRet - aRet;
    return b.score - a.score || a.num - b.num;
  });

  const selected = new Set<number>();

  for (const item of sortedPresent.slice(0, targetPresent)) {
    selected.add(item.num);
  }
  for (const item of sortedAbsent.slice(0, targetAbsent)) {
    if (selected.size >= targetSize) break;
    selected.add(item.num);
  }

  for (const item of metricsDesc) {
    if (selected.size >= targetSize) break;
    selected.add(item.num);
  }

  const countMid = () => Array.from(selected).filter((n) => mid8.has(n)).length;
  if (countMid() < 4) {
    for (const item of metricsDesc.filter((m) => mid8.has(m.num) && !selected.has(m.num))) {
      if (countMid() >= 4) break;
      const dropCand = Array.from(selected)
        .filter((n) => {
          const m = metricsDesc.find((x) => x.num === n);
          return (
            !m?.leaderImmune &&
            !top9.has(n) &&
            !mid8.has(n) &&
            item.wasPresent === presentPool.some((p) => p.num === n)
          );
        })
        .reverse()
        .at(0);
      if (dropCand !== undefined) {
        selected.delete(dropCand);
        selected.add(item.num);
      }
    }
  }

  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));
  const matrix19 = Array.from(selected).sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );
  const excluded6 = metricsDesc
    .filter((m) => !selected.has(m.num))
    .map((m) => m.num);

  const mirrorNumbers = [...excluded6]
    .sort((a, b) => {
      const ma = metricsDesc.find((m) => m.num === a);
      const mb = metricsDesc.find((m) => m.num === b);
      return (
        Number(mb?.wasPresent || false) - Number(ma?.wasPresent || false) ||
        (mb?.score || 0) - (ma?.score || 0)
      );
    })
    .slice(0, 2);

  return {
    matrix19,
    excluded6,
    mirrorNumbers,
    leaders: matrix19.slice(0, 9),
    satellites: matrix19.slice(9),
    presentCount: matrix19.filter((n) => presentPool.some((p) => p.num === n)).length,
    absentCount: matrix19.filter((n) => absentPool.some((p) => p.num === n)).length,
    thirdsSplit: [
      matrix19.filter((n) => top9.has(n)).length,
      matrix19.filter((n) => mid8.has(n)).length,
      matrix19.filter((n) => bot8.has(n)).length,
    ],
  };
}

export function buildPureMatrix20(
  metricsDesc: NumberMetrics[],
  regime: RegimeState,
  lastRep: number
): MatrixResult {
  const top9 = new Set(metricsDesc.slice(0, 9).map((m) => m.num));
  const mid8 = new Set(metricsDesc.slice(9, 17).map((m) => m.num));
  const bot8 = new Set(metricsDesc.slice(17, 25).map((m) => m.num));

  const killCandidates = [...metricsDesc]
    .filter((m) => !m.leaderImmune)
    .sort((a, b) => {
      const aDead =
        (a.wasPresent && a.streak >= 4 ? 3 : 0) +
        (!a.wasPresent && a.jejum >= 4 && a.neighborsCount === 0 ? 3 : 0) +
        (lastRep >= 11 && a.wasPresent && a.streak >= 3 ? 2 : 0) -
        (!a.wasPresent && a.jejum === 1 ? 2 : 0);
      const bDead =
        (b.wasPresent && b.streak >= 4 ? 3 : 0) +
        (!b.wasPresent && b.jejum >= 4 && b.neighborsCount === 0 ? 3 : 0) +
        (lastRep >= 11 && b.wasPresent && b.streak >= 3 ? 2 : 0) -
        (!b.wasPresent && b.jejum === 1 ? 2 : 0);
      if (aDead !== bDead) return bDead - aDead;
      return a.score - b.score || b.num - a.num;
    });

  const dead5 = killCandidates.slice(0, 5).map((m) => m.num);
  const deadSet = new Set(dead5);

  const liveMid = metricsDesc.filter((m) => mid8.has(m.num) && !deadSet.has(m.num));
  if (liveMid.length < 6) {
    const reviveMid = metricsDesc.find((m) => mid8.has(m.num) && deadSet.has(m.num));
    const dropTop = metricsDesc
      .filter((m) => !m.leaderImmune && !mid8.has(m.num) && !deadSet.has(m.num))
      .reverse()
      .at(0);
    if (reviveMid && dropTop) {
      deadSet.delete(reviveMid.num);
      deadSet.add(dropTop.num);
    }
  }

  const matrix20 = metricsDesc.filter((m) => !deadSet.has(m.num)).map((m) => m.num);
  const excluded5 = metricsDesc.filter((m) => deadSet.has(m.num)).map((m) => m.num);
  const mirrorNumbers = matrix20.slice(-2);

  return {
    matrix19: matrix20,
    excluded6: excluded5,
    mirrorNumbers,
    leaders: matrix20.slice(0, 10),
    satellites: matrix20.slice(10),
    presentCount: matrix20.filter((n) => metricsDesc.find((m) => m.num === n)?.wasPresent).length,
    absentCount: matrix20.filter((n) => !metricsDesc.find((m) => m.num === n)?.wasPresent).length,
    thirdsSplit: [
      matrix20.filter((n) => top9.has(n)).length,
      matrix20.filter((n) => mid8.has(n)).length,
      matrix20.filter((n) => bot8.has(n)).length,
    ],
  };
}

export function buildEntryAdvisory(params: {
  regime: RegimeState;
  lastRep: number;
  ticketCount: number;
  ticketSize: number;
  convergenceIndex: number;
  jackpotTier?: 'REGULAR' | 'ACCUMULATED' | 'SPECIAL';
  estimatedPrize?: number;
  consecutiveMatrixMisses?: number;
}): EntryAdvisory {
  const {
    regime,
    lastRep,
    ticketCount,
    ticketSize,
    convergenceIndex,
    jackpotTier = 'REGULAR',
    consecutiveMatrixMisses = 0,
  } = params;

  const isAccumulated = jackpotTier === 'ACCUMULATED' || jackpotTier === 'SPECIAL';
  const baseIndex = Math.min(
    99,
    Math.max(40, Math.round(convergenceIndex * 0.85 + (regime === 'CACA' ? 12 : 4)))
  );

  if (consecutiveMatrixMisses >= 3 && !isAccumulated) {
    return {
      statusLevel: 'SHIELD',
      headline: '🛡️ Modo Escudo Ativo — Preservação de Banca',
      actionMessage:
        'A matriz oscilou fora da zona térmica nas últimas rodadas. Opere com volume reduzido ou aguarde estabilização.',
      opportunityIndex: baseIndex,
      totalEvPercent: 78,
      riskTag: 'CAUTELA',
      recommendedBudgetFactor: 0.5,
    };
  }

  if (regime === 'CACA' && (isAccumulated || baseIndex >= 82)) {
    return {
      statusLevel: 'MAX_ATTACK',
      headline: '🔥 Janela de Ataque Máximo — Alta Convergência Térmica',
      actionMessage: `Cenário ${regime} (${lastRep} rep.) favorável para operar ${ticketCount} cartão(ões) de ${ticketSize} dezenas com foco em piso e teto.`,
      opportunityIndex: baseIndex,
      totalEvPercent: isAccumulated ? 142 : 112,
      riskTag: 'ATAQUE',
      recommendedBudgetFactor: 1.0,
    };
  }

  if (regime === 'CACA') {
    return {
      statusLevel: 'GO',
      headline: '✅ Sinal Verde — Compressão Térmica Favorável',
      actionMessage: `Cenário ${regime} ativo. Boa aderência estrutural para entradas regulares com controle de ciclo.`,
      opportunityIndex: baseIndex,
      totalEvPercent: 98,
      riskTag: 'NORMAL',
      recommendedBudgetFactor: 0.85,
    };
  }

  return {
    statusLevel: 'MODERATE',
    headline: '⚖️ Cenário Cruzeiro — Operação Equilibrada',
    actionMessage: `Distribuição neutra (${lastRep} rep.). Priorize o Modo Puro (Matriz 20) ou entradas fracionadas para manter regularidade.`,
    opportunityIndex: baseIndex,
    totalEvPercent: 86,
    riskTag: 'EQUILÍBRIO',
    recommendedBudgetFactor: 0.7,
  };
}
export function expandTicketSize(
  ticket15: number[],
  candidatePool: number[],
  targetSize: number,
  seed = 1
): number[] {
  const base = Array.from(new Set(ticket15)).sort((a, b) => a - b);
  if (targetSize <= 15 || base.length >= targetSize) {
    return base.slice(0, Math.max(15, targetSize));
  }
  const rng = createMulberry32(seed);
  const extras = candidatePool
    .filter((n) => !base.includes(n))
    .sort(() => rng() - 0.5);

  const expanded = [...base];
  for (const n of extras) {
    if (expanded.length >= targetSize) break;
    expanded.push(n);
  }
  if (expanded.length < targetSize) {
    for (let n = 1; n <= 25; n++) {
      if (expanded.length >= targetSize) break;
      if (!expanded.includes(n)) expanded.push(n);
    }
  }
  return expanded.sort((a, b) => a - b);
}

export function analyzeRegime(drawsDesc: HistoricalDraw[]) {
  const det = detectState(drawsDesc);
  const metrics = buildNumberMetrics(drawsDesc, det.state, det.lastRep);
  return {
    regime: det.state,
    state: det.state,
    lastRep: det.lastRep,
    stateReason: det.stateReason,
    metrics,
  };
}

export function applyMirrorShield(
  tickets: number[][],
  mirrorNumbers: number[],
  fixedNumbers: number[] = []
): { tickets: number[][]; mirrorCardIndices: number[] } {
  if (tickets.length < 6 || mirrorNumbers.length < 2) {
    return { tickets, mirrorCardIndices: [] };
  }
  const fixedSet = new Set(fixedNumbers);
  const [m1, m2] = mirrorNumbers;
  const tailIndices = [tickets.length - 2, tickets.length - 1];
  const updated = tickets.map((t) => [...t]);
  const applied: number[] = [];

  for (const idx of tailIndices) {
    const card = [...updated[idx]];
    const needed = [m1, m2].filter((n) => !card.includes(n));
    if (needed.length === 0) {
      applied.push(idx);
      continue;
    }
    const removable = card.filter((n) => !fixedSet.has(n) && n !== m1 && n !== m2);
    if (removable.length >= needed.length) {
      const toDrop = new Set(removable.slice(-needed.length));
      updated[idx] = card
        .filter((n) => !toDrop.has(n))
        .concat(needed)
        .sort((a, b) => a - b);
      applied.push(idx);
    }
  }
  return { tickets: updated, mirrorCardIndices: applied };
}
export function calculateEntrySelectivity(params: {
  regime?: RegimeState;
  state?: RegimeState;
  lastRep: number;
  ticketCount?: number;
  ticketSize?: number;
  convergenceIndex?: number;
  jackpotTier?: 'REGULAR' | 'ACCUMULATED' | 'SPECIAL';
  estimatedPrize?: number;
  consecutiveMatrixMisses?: number;
}): EntryAdvisory {
  return buildEntryAdvisory({
    regime: params.regime || params.state || 'CRUZEIRO',
    lastRep: params.lastRep,
    ticketCount: params.ticketCount || 10,
    ticketSize: params.ticketSize || 15,
    convergenceIndex: params.convergenceIndex ?? 85,
    jackpotTier: params.jackpotTier,
    estimatedPrize: params.estimatedPrize,
    consecutiveMatrixMisses: params.consecutiveMatrixMisses,
  });
}

export const computeNumberMetrics = buildNumberMetrics;
