import crypto from 'crypto';

export interface HistoricalDraw {
  contest_number: number;
  numbers: number[];
}

export interface CustomLabOptions {
  matrixSize: number;
  fixedCount: number;
  ticketCount: number;
  ticketSize?: number;
  diversifyBolao?: boolean;
  batchNumber?: number;
  filters?: {
    parity?: boolean;
    frame?: boolean;
    sum?: boolean;
    consecutives?: boolean;
    repeatedFromPrev?: boolean;
    minDistanceDelta?: number;
  };
}

export interface BankrollSensor {
  signal: 'GREEN' | 'YELLOW' | 'BLUE';
  title: string;
  recommendation: string;
}

export interface BacktestContestResult {
  contestNumber: number;
  state: 'CACA' | 'CRUZEIRO';
  matrixHits: number;
  bestTicketHits: number;
  tickets11: number;
  tickets12: number;
  tickets13: number;
  tickets14: number;
  tickets15: number;
}

export interface AuditSummary {
  regime: 'CACA' | 'CRUZEIRO' | 'CUSTOM';
  matrizAtiva: number[];
  excluidas: number[];
  fixasAplicadas: number[];
  exauridasBloqueadas: number[];
  minDeltaEncontrado: number;
}

export interface EngineOutput {
  analysis: {
    state: 'CACA' | 'CRUZEIRO' | 'CUSTOM';
    stateReason: string;
    targetContestNumber: number;
    eiNumbers: number[];
    excluded6: number[];
    matrix19: number[];
    fixedNumbers: number[];
    leaders?: number[];
    satellites?: number[];
    convergenceIndex: number;
    batchNumber: number;
    diversifyBolao: boolean;
    bankrollSensor: BankrollSensor;
    exhaustedBlocked?: number[];
    auditSummary?: AuditSummary;
    variableFrequency?: Record<string, number>;
  };
  tickets: number[][];
}
const MAX_PURE_PARTICIPATION = 0.80;

const MOLDURA = new Set(
  Array.of(1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25)
);
const PRIMOS = new Set(Array.of(2, 3, 5, 7, 11, 13, 17, 19, 23));
const FIBONACCI = new Set(Array.of(1, 2, 3, 5, 8, 13, 21));
const Q1 = Array.of(1, 2, 6, 7);
const Q2 = Array.of(4, 5, 9, 10);
const Q3 = Array.of(16, 17, 21, 22);
const Q4 = Array.of(19, 20, 24, 25);

function getRow(n: number): number {
  return Math.floor((n - 1) / 5);
}

function getCol(n: number): number {
  return (n - 1) % 5;
}

function countConsecutivesMax(sorted: number[]): number {
  let maxRun = 1;
  let currentRun = 1;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1] + 1) {
      currentRun++;
      if (currentRun > maxRun) maxRun = currentRun;
    } else {
      currentRun = 1;
    }
  }
  return maxRun;
}

function hammingDistance(a: number[], b: number[]): number {
  const setB = new Set(b);
  let diff = 0;
  for (const x of a) {
    if (!setB.has(x)) diff++;
  }
  return diff;
}

function computeMinDelta(tickets: number[][]): number {
  if (tickets.length < 2) return 15;
  let minD = 15;
  for (let i = 0; i < tickets.length; i++) {
    for (let j = i + 1; j < tickets.length; j++) {
      const d = hammingDistance(tickets[i], tickets[j]);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

function createStochasticRng(): () => number {
  const uuid = crypto.randomUUID().replace(/-/g, '');
  let seed = (parseInt(uuid.slice(0, 8), 16) ^ Date.now()) >>> 0;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const mixed = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return (mixed + Math.random()) * 0.5;
  };
}
function weightedPickFromItems<T>(
  items: T[],
  count: number,
  getWeight: (item: T) => number,
  rng: () => number
): T[] {
  const pool = [...items];
  const chosen: T[] = [];
  const limit = Math.min(count, pool.length);

  for (let k = 0; k < limit; k++) {
    const weights = pool.map((it) => Math.max(0.05, getWeight(it)));
    const total = weights.reduce((acc, w) => acc + w, 0);
    let r = rng() * total;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    chosen.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return chosen;
}

function selectFixedWithCustomLineCap(
  orderedCandidates: number[],
  maxTotal: number,
  maxPerLine: number,
  initialFixed: number[] = []
): number[] {
  const lineCounts: number[] = Array(5).fill(0);
  const chosen: number[] = [];

  for (const n of initialFixed) {
    const r = getRow(n);
    if (chosen.length < maxTotal && lineCounts[r] < maxPerLine && !chosen.includes(n)) {
      chosen.push(n);
      lineCounts[r]++;
    }
  }

  for (const n of orderedCandidates) {
    if (chosen.length >= maxTotal) break;
    if (chosen.includes(n)) continue;
    const r = getRow(n);
    if (lineCounts[r] >= maxPerLine) continue;
    chosen.push(n);
    lineCounts[r]++;
  }

  return chosen;
}

function sortChronological(rawDraws: HistoricalDraw[]): HistoricalDraw[] {
  return [...rawDraws]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .map((d) => ({
      contest_number: Number(d.contest_number),
      numbers: Array.from(new Set(d.numbers.map(Number))).sort((a, b) => a - b),
    }))
    .sort((a, b) => a.contest_number - b.contest_number);
}
function computeBaseDeterministicState(chronological: HistoricalDraw[]) {
  const lastDraw = chronological.at(-1)!;
  const prevDraw = chronological.at(-2)!;
  const lastSet = new Set(lastDraw.numbers);

  let state: 'CACA' | 'CRUZEIRO' = 'CRUZEIRO';
  let lastRepeated = 0;
  let lastAbsentReturned = 0;

  for (let i = 1; i < chronological.length; i++) {
    const prevSet = new Set(chronological[i - 1].numbers);
    const currNums = chronological[i].numbers;
    const repeated = currNums.filter((n) => prevSet.has(n)).length;
    const absentReturned = 15 - repeated;

    if (repeated >= 10 || absentReturned <= 5) {
      state = 'CACA';
    } else if (absentReturned >= 8) {
      state = 'CRUZEIRO';
    }
    if (i === chronological.length - 1) {
      lastRepeated = repeated;
      lastAbsentReturned = absentReturned;
    }
  }

  const stateReason =
    state === 'CACA'
      ? `${lastRepeated} repetidas no #${lastDraw.contest_number} vs #${prevDraw.contest_number} — janela de alta pressão ativa.`
      : `${lastAbsentReturned} ausentes retornaram no #${lastDraw.contest_number} — fluxo regular ativo.`;

  const last4 = chronological.slice(-4);
  const last8 = chronological.slice(-8);

  const freq4 = new Map<number, number>();
  const freq8 = new Map<number, number>();
  const streakAbsent = new Map<number, number>();
  const activeConsecStreak = new Map<number, number>();

  for (let n = 1; n <= 25; n++) {
    freq4.set(n, last4.filter((d) => d.numbers.includes(n)).length);
    freq8.set(n, last8.filter((d) => d.numbers.includes(n)).length);

    let jejum = 0;
    for (let i = chronological.length - 1; i >= 0; i--) {
      if (!chronological[i].numbers.includes(n)) jejum++;
      else break;
    }
    streakAbsent.set(n, jejum);

    let seqAtiva = 0;
    for (let i = chronological.length - 1; i >= 0; i--) {
      if (chronological[i].numbers.includes(n)) seqAtiva++;
      else break;
    }
    activeConsecStreak.set(n, seqAtiva);
  }

  const rowHitsLast: number[] = Array(5).fill(0);
  const colHitsLast: number[] = Array(5).fill(0);
  for (const n of lastDraw.numbers) {
    rowHitsLast[getRow(n)]++;
    colHitsLast[getCol(n)]++;
  }

  const scoreMap = new Map<number, number>();
  const vacuumBonusSet = new Set<number>();

  for (let n = 1; n <= 25; n++) {
    let score = 0;
    const isAbsent = !lastSet.has(n);
    if (isAbsent) score += 3.0;
    score += 1.5 * (4 - (freq4.get(n) || 0));

    const rHits = rowHitsLast[getRow(n)];
    const cHits = colHitsLast[getCol(n)];
    if (rHits <= 1) score += 1.5;
    if (cHits <= 1) score += 1.5;
    if (rHits >= 4) score -= 2.0;
    if (cHits >= 4) score -= 2.0;

    if (isAbsent && (rHits <= 1 || cHits <= 1)) {
      score += 1.2;
      vacuumBonusSet.add(n);
    }

    if (isAbsent) {
      const leftAbsent = n > 1 && getRow(n - 1) === getRow(n) && !lastSet.has(n - 1);
      const rightAbsent = n < 25 && getRow(n + 1) === getRow(n) && !lastSet.has(n + 1);
      if (leftAbsent || rightAbsent) score += 1.0;
    }

    scoreMap.set(n, Number(score.toFixed(2)));
  }

  return {
    state,
    stateReason,
    targetContestNumber: lastDraw.contest_number + 1,
    lastSet,
    freq4,
    freq8,
    streakAbsent,
    activeConsecStreak,
    scoreMap,
    vacuumBonusSet,
  };
}

function buildControlledPools(chronological: HistoricalDraw[], rng: () => number) {
  const base = computeBaseDeterministicState(chronological);
  const { state, stateReason, targetContestNumber, lastSet, freq4, freq8, streakAbsent, activeConsecStreak, scoreMap, vacuumBonusSet } = base;
  const all25 = Array.from({ length: 25 }, (_, i) => i + 1);

  const thermalRanked = [...all25].sort((a, b) => {
    const cleanA = (freq4.get(a) || 0) >= 3 && (activeConsecStreak.get(a) || 0) < 6 && (freq8.get(a) || 0) >= 4 ? 1 : 0;
    const cleanB = (freq4.get(b) || 0) >= 3 && (activeConsecStreak.get(b) || 0) < 6 && (freq8.get(b) || 0) >= 4 ? 1 : 0;
    if (cleanB !== cleanA) return cleanB - cleanA;

    const f4Diff = (freq4.get(b) || 0) - (freq4.get(a) || 0);
    if (f4Diff !== 0) return f4Diff;
    const inLastDiff = (lastSet.has(b) ? 1 : 0) - (lastSet.has(a) ? 1 : 0);
    if (inLastDiff !== 0) return inLastDiff;
    const f8Diff = (freq8.get(b) || 0) - (freq8.get(a) || 0);
    if (f8Diff !== 0) return f8Diff;
    return (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0);
  });

  const eiAnchors = selectFixedWithCustomLineCap(thermalRanked, 2, 2);
  let thirdPool: number[] = [];
  if (state === 'CACA') {
    thirdPool = thermalRanked.filter((n) => !eiAnchors.includes(n)).slice(0, 3);
  } else {
    const thirdThermal = thermalRanked.find((n) => !eiAnchors.includes(n));
    const activeInertias = thermalRanked.filter(
      (n) => !eiAnchors.includes(n) && n !== thirdThermal && (freq4.get(n) || 0) === 2 && lastSet.has(n)
    );
    const fallbackPool = thermalRanked.filter((n) => !eiAnchors.includes(n) && n !== thirdThermal);
    thirdPool = Array.from(
      new Set([
        ...(thirdThermal ? [thirdThermal] : []),
        ...(activeInertias.length > 0 ? activeInertias : fallbackPool).slice(0, 2),
      ])
    ).slice(0, 3);
  }

  const pickedThirdEi = weightedPickFromItems(
    thirdPool,
    1,
    (n) => Math.max(0.5, (scoreMap.get(n) || 0) + (freq8.get(n) || 0) + 2),
    rng
  );
  const eiOrderedByHeat = selectFixedWithCustomLineCap([...eiAnchors, ...pickedThirdEi, ...thermalRanked], 3, 2);
  const eiNumbers = [...eiOrderedByHeat].sort((a, b) => a - b);
  const eiSet = new Set(eiNumbers);

  const rankedDescPsi = [...all25].sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );

  const eligibleToExcludeAsc = [...rankedDescPsi]
    .filter((n) => !eiSet.has(n) && (state === 'CACA' ? lastSet.has(n) : true))
    .reverse();

  const excludedAnchors = eligibleToExcludeAsc.slice(0, 4);
  const borderPool = eligibleToExcludeAsc.slice(4, 8);
  const maxBorderScore = Math.max(...borderPool.map((n) => scoreMap.get(n) || 0), 1);

  const pickedBorderExcluded = weightedPickFromItems(
    borderPool,
    2,
    (n) => maxBorderScore - (scoreMap.get(n) || 0) + 1.5,
    rng
  );

  const excluded6 = [...excludedAnchors, ...pickedBorderExcluded].sort((a, b) => a - b);
  const excludedSet = new Set(excluded6);
  const matrix19 = all25.filter((n) => !excludedSet.has(n));

  const excluded5Sniper = eligibleToExcludeAsc.slice(0, 5).sort((a, b) => a - b);
  const excluded5Set = new Set(excluded5Sniper);
  const matrix20Sniper = all25.filter((n) => !excluded5Set.has(n));

  const matrixRankedDesc = [...matrix19].sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
  );
  const excludedRankedDesc = [...excluded6].sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
  );

  const avgPsi =
    matrix19.reduce((acc, n) => acc + Math.max(0, scoreMap.get(n) || 0), 0) /
    Math.max(1, matrix19.length);
  const convergenceIndex = Math.max(76, Math.min(97, Math.round(78 + (avgPsi / 9.5) * 18)));

  return {
    state,
    stateReason,
    targetContestNumber,
    lastSet,
    eiNumbers,
    eiOrderedByHeat,
    excluded6,
    excluded5Sniper,
    matrix19,
    matrix20Sniper,
    matrixRankedDesc,
    excludedRankedDesc,
    scoreMap,
    freq4,
    freq8,
    streakAbsent,
    activeConsecStreak,
    vacuumBonusSet,
    convergenceIndex,
  };
}
function computeBankrollSensor(
  chronological: HistoricalDraw[],
  currentState: 'CACA' | 'CRUZEIRO' | 'CUSTOM'
): BankrollSensor {
  let lowHitsStreak = 0;
  if (chronological.length >= 5) {
    for (let offset = 1; offset <= 2; offset++) {
      const slice = chronological.slice(0, chronological.length - offset);
      const actualDraw = chronological[chronological.length - offset];
      const dummyRng = () => 0.25;
      const pastPools = buildControlledPools(slice, dummyRng);
      const mSet = new Set(pastPools.matrix19);
      const hits = actualDraw.numbers.filter((n) => mSet.has(n)).length;
      if (hits < 11) lowHitsStreak++;
    }
  }

  if (lowHitsStreak >= 2) {
    return {
      signal: 'BLUE',
      title: '🛡️ Sinal Azul — Escudo Defensivo Ativo',
      recommendation:
        'Matriz abaixo de 11 pts nos últimos 2 concursos: reduza o volume pela metade no Motor 4.1 Puro até normalizar.',
    };
  }

  if (currentState === 'CACA') {
    return {
      signal: 'GREEN',
      title: '🟢 Sinal Verde — Alta Pressão (MODO CAÇA)',
      recommendation:
        'Janela de compressão favorável: recomendado concentrar volume (15 a 25 jogos) no Motor 4.1 Elástico.',
    };
  }

  return {
    signal: 'YELLOW',
    title: '🟡 Sinal Amarelo — Fluxo Regular (MODO CRUZEIRO)',
    recommendation:
      'Operação de manutenção e caixa constante: recomendado 6 a 10 jogos equilibrados.',
  };
}

function passesTopologyByStage(
  ticket: number[],
  lastSet: Set<number>,
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM',
  stage: 1 | 2 | 3
): boolean {
  if (countConsecutivesMax(ticket) > 4) return false;

  const size = ticket.length;
  const scale = size / 15;

  const rowCounts: number[] = Array(5).fill(0);
  const colCounts: number[] = Array(5).fill(0);
  const endDigitCounts: number[] = Array(10).fill(0);

  for (const n of ticket) {
    rowCounts[getRow(n)]++;
    colCounts[getCol(n)]++;
    endDigitCounts[n % 10]++;
  }

  const minRow = size === 15 ? 2 : Math.floor(2 * scale);
  const maxRow = size === 15 ? 4 : Math.ceil(4 * scale);
  if (rowCounts.some((v) => v < minRow || v > maxRow)) return false;

  const odd = ticket.filter((n) => n % 2 !== 0).length;
  if (size === 15 && (odd < 7 || odd > 9)) return false;

  // Filtro Rígido de Primos (4 a 6 em cartões de 15 dezenas)
  const primesCount = ticket.filter((n) => PRIMOS.has(n)).length;
  if (size === 15 && (primesCount < 4 || primesCount > 6)) return false;

  const sum = ticket.reduce((acc, n) => acc + n, 0);
  const minSum = Math.round(166 * scale);
  const maxSum = Math.round(228 * scale);
  if (sum < minSum || sum > maxSum) return false;

  if (stage <= 2 && size === 15) {
    const rep = ticket.filter((n) => lastSet.has(n)).length;
    if (state === 'CACA' && rep !== 7 && rep !== 8) return false;
    if (state === 'CRUZEIRO' && rep !== 8 && rep !== 9) return false;
  }

  const frame = ticket.filter((n) => MOLDURA.has(n)).length;
  const minFrame = stage <= 2 ? Math.round(9 * scale) : Math.round(8 * scale);
  const maxFrame = stage <= 2 ? Math.min(16, Math.round(11 * scale)) : Math.min(17, Math.round(12 * scale));
  if (frame < minFrame || frame > maxFrame) return false;

  const maxEndDigit = stage <= 2 ? 3 : 4;
  if (endDigitCounts.some((v) => v > maxEndDigit)) return false;

  if (stage <= 2) {
    const ticketSet = new Set(ticket);
    if (!Q1.some((q) => ticketSet.has(q))) return false;
    if (!Q2.some((q) => ticketSet.has(q))) return false;
    if (!Q3.some((q) => ticketSet.has(q))) return false;
    if (!Q4.some((q) => ticketSet.has(q))) return false;
    if (size === 15 && colCounts.some((v) => v < 2 || v > 4)) return false;
  }

  return true;
}

function hasNumericSignatureBonus(ticket: number[]): boolean {
  const primesCount = ticket.filter((n) => PRIMOS.has(n)).length;
  const fibCount = ticket.filter((n) => FIBONACCI.has(n)).length;
  return primesCount >= 4 && primesCount <= 6 && fibCount >= 3 && fibCount <= 5;
}

interface TicketSpec {
  pool: number[];
  fixed: number[];
}

interface GreedyEngineConfig {
  ticketSpecs: TicketSpec[];
  allPoolNumbers: number[];
  valveSpecs?: TicketSpec[];
  ticketSize: number;
  explicitMaxVarCap?: number;
  maxVarRatio?: number;
  lastSet: Set<number>;
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM';
  scoreMap: Map<number, number>;
  leaderSet?: Set<number>;
  targetLeadersPerTicket?: number[];
  rng: () => number;
}

function generateCandidatesForSpec(
  spec: TicketSpec,
  ticketSize: number,
  lastSet: Set<number>,
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM',
  scoreMap: Map<number, number>,
  rng: () => number,
  countTarget: number
): number[][] {
  const fixedSet = new Set(spec.fixed);
  const variables = spec.pool.filter((n) => !fixedSet.has(n));
  const needed = ticketSize - spec.fixed.length;
  if (needed < 0 || variables.length < needed) return [];

  const found: number[][] = [];
  const seen = new Set<string>();
  const stages = Array.of<1 | 2 | 3>(1, 2, 3);

  for (const stage of stages) {
    const tries = stage === 1 ? 5000 : stage === 2 ? 4000 : 3000;
    for (let t = 0; t < tries && found.length < countTarget; t++) {
      const picked = weightedPickFromItems(
        variables,
        needed,
        (n) => Math.max(0.5, (scoreMap.get(n) || 0) + 3.5),
        rng
      );
      const full = [...spec.fixed, ...picked].sort((a, b) => a - b);
      const key = full.join(',');
      if (seen.has(key)) continue;
      if (!passesTopologyByStage(full, lastSet, state, stage)) continue;

      seen.add(key);
      found.push(full);
    }
    if (found.length >= countTarget) break;
  }

  return found;
}

function executeGreedySetCover(config: GreedyEngineConfig): {
  tickets: number[][];
  variableFrequency: Record<string, number>;
} {
  const {
    ticketSpecs,
    allPoolNumbers,
    valveSpecs,
    ticketSize,
    explicitMaxVarCap,
    maxVarRatio = MAX_PURE_PARTICIPATION,
    lastSet,
    state,
    scoreMap,
    leaderSet,
    targetLeadersPerTicket,
    rng,
  } = config;

  const K = ticketSpecs.length;
  const perSpecTarget = Math.max(80, Math.ceil(700 / Math.max(1, K)));

  const specCache = new Map<string, number[][]>();
  const candidatesByIndex: number[][][] = ticketSpecs.map((spec) => {
    const cacheKey = `${spec.fixed.join(',')}|${spec.pool.join(',')}`;
    if (!specCache.has(cacheKey)) {
      specCache.set(
        cacheKey,
        generateCandidatesForSpec(
          spec,
          ticketSize,
          lastSet,
          state,
          scoreMap,
          rng,
          Math.max(300, perSpecTarget * 3)
        )
      );
    }
    return specCache.get(cacheKey)!;
  });

  const baseVarCap =
    typeof explicitMaxVarCap === 'number'
      ? explicitMaxVarCap
      : Math.max(1, Math.ceil(maxVarRatio * K));

  const usage = new Map<number, number>();
  for (const n of allPoolNumbers) usage.set(n, 0);

  const pairCoverage = new Map<string, number>();
  const subset14Coverage = new Set<string>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>();

  const enable14If15 = K >= 24 && ticketSize === 15;

  function evaluateCoverageScore(ticket: number[], fixedSet: Set<number>): number {
    const varsInTicket = ticket.filter((n) => !fixedSet.has(n));
    let pairScore = 0;
    for (let i = 0; i < varsInTicket.length; i++) {
      for (let j = i + 1; j < varsInTicket.length; j++) {
        const pairKey = `${varsInTicket[i]}-${varsInTicket[j]}`;
        pairScore += 1 / (1 + (pairCoverage.get(pairKey) || 0));
      }
    }

    let balanceBonus = 0;
    for (const v of varsInTicket) {
      balanceBonus += 1 / (1 + (usage.get(v) || 0));
    }

    let total = pairScore + balanceBonus * 1.8;

    if (enable14If15) {
      let new14Count = 0;
      for (let skip = 0; skip < ticket.length; skip++) {
        const sub14 = ticket.filter((_, idx) => idx !== skip).join(',');
        if (!subset14Coverage.has(sub14)) new14Count++;
      }
      total += new14Count * 0.45;
    }

    if (hasNumericSignatureBonus(ticket)) {
      total *= 1.15;
    }

    return total;
  }

  function registerSelectedTicket(ticket: number[], fixedList: number[]) {
    const fixedSet = new Set(fixedList);
    selectedKeys.add(ticket.join(','));
    selected.push(ticket);

    for (const n of ticket) {
      usage.set(n, (usage.get(n) || 0) + 1);
    }

    const varsInBest = ticket.filter((n) => !fixedSet.has(n));
    for (let a = 0; a < varsInBest.length; a++) {
      for (let b = a + 1; b < varsInBest.length; b++) {
        const pairKey = `${varsInBest[a]}-${varsInBest[b]}`;
        pairCoverage.set(pairKey, (pairCoverage.get(pairKey) || 0) + 1);
      }
    }

    if (enable14If15) {
      for (let skip = 0; skip < ticket.length; skip++) {
        const sub14 = ticket.filter((_, idx) => idx !== skip).join(',');
        subset14Coverage.add(sub14);
      }
    }
  }

  // Escada Anti-Colisão: Estágio 1 (Δ >= 3) -> Estágio 2 (Δ >= 2, jamais Δ < 2)
  for (let i = 0; i < K; i++) {
    const spec = ticketSpecs[i];
    const fixedSet = new Set(spec.fixed);
    const poolCandidates = candidatesByIndex[i];
    const desiredLeaders = targetLeadersPerTicket?.[i];

    let bestCandidate: number[] | null = null;
    let bestScore = -1;

    for (const minDelta of Array.of(3, 2)) {
      const cap = minDelta === 3 ? baseVarCap : Math.min(K - 1, baseVarCap + 1);

      for (const cand of poolCandidates) {
        const key = cand.join(',');
        if (selectedKeys.has(key)) continue;

        if (minDelta === 3) {
          const exceedsCap = cand.some(
            (n) => !fixedSet.has(n) && (usage.get(n) || 0) >= cap
          );
          if (exceedsCap) continue;
        }

        if (selected.some((prev) => hammingDistance(prev, cand) < minDelta)) continue;

        let leaderBonus = 0;
        if (leaderSet && typeof desiredLeaders === 'number' && ticketSize === 15) {
          const leadersCount = cand.filter((n) => leaderSet.has(n)).length;
          if (leadersCount === desiredLeaders) leaderBonus = 4.0;
        }

        const score = evaluateCoverageScore(cand, fixedSet) + leaderBonus;
        if (score > bestScore) {
          bestScore = score;
          bestCandidate = cand;
        }
      }

      if (bestCandidate) break;
    }

    if (bestCandidate) {
      registerSelectedTicket(bestCandidate, spec.fixed);
    }
  }

  // Estágio 3: Solta 1 fixa de borda mantendo Δ >= 2 e preservando 20% de Espelho Invertido quando K >= 15
  if (selected.length < K && valveSpecs && valveSpecs.length > 0) {
    for (let idx = selected.length; idx < K; idx++) {
      const vSpec = valveSpecs[idx % valveSpecs.length];
      const vCandidates = generateCandidatesForSpec(
        vSpec,
        ticketSize,
        lastSet,
        state,
        scoreMap,
        rng,
        450
      );
      for (const cand of vCandidates) {
        if (selected.length >= K) break;
        const key = cand.join(',');
        if (selectedKeys.has(key)) continue;
        if (selected.some((prev) => hammingDistance(prev, cand) < 2)) continue;
        registerSelectedTicket(cand, vSpec.fixed);
        break;
      }
    }
  }

  const variableFrequency: Record<string, number> = {};
  for (const n of allPoolNumbers) {
    const label = String(n).padStart(2, '0');
    variableFrequency[label] = usage.get(n) || 0;
  }

  return { tickets: selected, variableFrequency };
}

function runSniper15Mode(
  chronological: HistoricalDraw[],
  ticketCount: number,
  ticketSize: number,
  diversifyBolao: boolean,
  batchNumber: number,
  rng: () => number
): EngineOutput {
  const info = buildControlledPools(chronological, rng);
  const bankrollSensor = computeBankrollSensor(chronological, info.state);

  // Trava de Segurança no Motor: bloqueia se não estiver em MODO CAÇA
  if (info.state !== 'CACA') {
    throw new Error('SNIPER_REQUIRES_HUNT_MODE');
  }

  const K = Math.max(1, Math.min(20, ticketCount));
  const size = Math.max(15, Math.min(20, ticketSize));

  const exhaustedBlocked = info.matrix20Sniper.filter(
    (n) => (info.activeConsecStreak.get(n) || 0) >= 6
  );
  const cleanPool = info.matrix20Sniper.filter(
    (n) => (info.activeConsecStreak.get(n) || 0) < 6
  );

  // Núcleo Tridente (3 Fixas de Elite em 3 linhas horizontais diferentes):
  // 1) Térmica limpa 4/4 (ou 3/4) sem exaustão
  const thermal4 =
    cleanPool.find((n) => (info.freq4.get(n) || 0) === 4) ||
    cleanPool.find((n) => (info.freq4.get(n) || 0) >= 3) ||
    cleanPool.at(0)!;

  // 2) Retorno de Vácuo de linha/coluna fria (em outra linha)
  const vacuumPick =
    cleanPool.find(
      (n) => n !== thermal4 && getRow(n) !== getRow(thermal4) && info.vacuumBonusSet.has(n)
    ) ||
    cleanPool.find((n) => n !== thermal4 && getRow(n) !== getRow(thermal4))!;

  // 3) Âncora de Ritmo >= 5/8 (em uma 3ª linha diferente)
  const usedRows = new Set(Array.of(getRow(thermal4), getRow(vacuumPick)));
  const rhythm5Pick =
    cleanPool.find(
      (n) =>
        n !== thermal4 &&
        n !== vacuumPick &&
        !usedRows.has(getRow(n)) &&
        (info.freq8.get(n) || 0) >= 5
    ) ||
    cleanPool.find(
      (n) => n !== thermal4 && n !== vacuumPick && !usedRows.has(getRow(n))
    )!;

  const tridentFixed = Array.of(thermal4, vacuumPick, rhythm5Pick)
    .filter((v): v is number => typeof v === 'number')
    .sort((a, b) => a - b);

  const fixedSet = new Set(tridentFixed);
  const variables = info.matrix20Sniper.filter((n) => !fixedSet.has(n));
  const needed = size - tridentFixed.length;

  // Funil Monte Carlo de 3.500 Candidatos com filtros estritos
  const survivors: number[][] = [];
  const seenKeys = new Set<string>();

  for (let attempt = 0; attempt < 3500; attempt++) {
    const picked = weightedPickFromItems(
      variables,
      needed,
      (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 3.5),
      rng
    );
    const full = [...tridentFixed, ...picked].sort((a, b) => a - b);
    const key = full.join(',');
    if (seenKeys.has(key)) continue;

    if (countConsecutivesMax(full) > 4) continue;

    const rowCounts: number[] = Array(5).fill(0);
    for (const n of full) rowCounts[getRow(n)]++;
    if (size === 15 && rowCounts.some((v) => v < 2 || v > 4)) continue;

    const odd = full.filter((n) => n % 2 !== 0).length;
    if (size === 15 && odd !== 7 && odd !== 8) continue;

    const sum = full.reduce((acc, n) => acc + n, 0);
    if (size === 15 && (sum < 175 || sum > 215)) continue;

    const primesCount = full.filter((n) => PRIMOS.has(n)).length;
    if (size === 15 && (primesCount < 4 || primesCount > 6)) continue;

    const fibCount = full.filter((n) => FIBONACCI.has(n)).length;
    if (size === 15 && (fibCount < 3 || fibCount > 5)) continue;

    const frame = full.filter((n) => MOLDURA.has(n)).length;
    if (size === 15 && (frame < 9 || frame > 11)) continue;

    const rep = full.filter((n) => info.lastSet.has(n)).length;
    if (size === 15 && rep !== 7 && rep !== 8) continue;

    seenKeys.add(key);
    survivors.push(full);
  }

  // Fallback seguro caso o funil estrito precise complementar candidatos
  if (survivors.length < K * 3) {
    for (let attempt = 0; attempt < 2500 && survivors.length < K * 5; attempt++) {
      const picked = weightedPickFromItems(
        variables,
        needed,
        (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 3.0),
        rng
      );
      const full = [...tridentFixed, ...picked].sort((a, b) => a - b);
      const key = full.join(',');
      if (seenKeys.has(key)) continue;
      if (!passesTopologyByStage(full, info.lastSet, 'CACA', 2)) continue;
      seenKeys.add(key);
      survivors.push(full);
    }
  }

  // Seleção Cirúrgica por Score Psi + Cobertura de Ternos Inéditos
  const selected: number[][] = [];
  const tripleCoverage = new Map<string, number>();

  function scoreSniperCandidate(ticket: number[]): number {
    const vars = ticket.filter((n) => !fixedSet.has(n));
    let psiSum = 0;
    for (const v of vars) psiSum += Math.max(0, info.scoreMap.get(v) || 0);

    let tripleScore = 0;
    for (let i = 0; i < vars.length; i++) {
      for (let j = i + 1; j < vars.length; j++) {
        for (let m = j + 1; m < vars.length; m++) {
          const tKey = `${vars[i]}-${vars[j]}-${vars[m]}`;
          tripleScore += 1 / (1 + (tripleCoverage.get(tKey) || 0));
        }
      }
    }
    return psiSum * 1.4 + tripleScore;
  }

  for (let step = 0; step < K; step++) {
    let bestCand: number[] | null = null;
    let bestVal = -1;

    for (const minDelta of Array.of(3, 2)) {
      for (const cand of survivors) {
        if (selected.some((prev) => hammingDistance(prev, cand) < minDelta)) continue;
        const val = scoreSniperCandidate(cand);
        if (val > bestVal) {
          bestVal = val;
          bestCand = cand;
        }
      }
      if (bestCand) break;
    }

    if (bestCand) {
      selected.push(bestCand);
      const vars = bestCand.filter((n) => !fixedSet.has(n));
      for (let i = 0; i < vars.length; i++) {
        for (let j = i + 1; j < vars.length; j++) {
          for (let m = j + 1; m < vars.length; m++) {
            const tKey = `${vars[i]}-${vars[j]}-${vars[m]}`;
            tripleCoverage.set(tKey, (tripleCoverage.get(tKey) || 0) + 1);
          }
        }
      }
    }
  }

  const variableFrequency: Record<string, number> = {};
  for (const n of info.matrix20Sniper) {
    variableFrequency[String(n).padStart(2, '0')] = selected.filter((t) => t.includes(n)).length;
  }

  return {
    analysis: {
      state: 'CACA',
      stateReason: `Sniper15 Tridente Ativo (Matriz 20 • 3 Fixas em 3 Linhas) — ${info.stateReason}`,
      targetContestNumber: info.targetContestNumber,
      eiNumbers: info.eiNumbers,
      excluded6: info.excluded5Sniper,
      matrix19: info.matrix20Sniper,
      fixedNumbers: tridentFixed,
      convergenceIndex: Math.min(98, info.convergenceIndex + 2),
      batchNumber,
      diversifyBolao,
      bankrollSensor,
      exhaustedBlocked,
      auditSummary: {
        regime: 'CACA',
        matrizAtiva: info.matrix20Sniper,
        excluidas: info.excluded5Sniper,
        fixasAplicadas: tridentFixed,
        exauridasBloqueadas: exhaustedBlocked,
        minDeltaEncontrado: computeMinDelta(selected),
      },
      variableFrequency,
    },
    tickets: selected,
  };
}

export function runV41Engine(
  rawDraws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure' | 'sniper_15',
  ticketCount = 10,
  ticketSize = 15,
  diversifyBolao = false,
  batchNumber = 1
): EngineOutput {
  const chronological = sortChronological(rawDraws);
  if (chronological.length < 2) {
    throw new Error('São necessários pelo menos 2 concursos cadastrados para rodar o motor.');
  }

  const rng = createStochasticRng();

  if (mode === 'sniper_15') {
    return runSniper15Mode(chronological, ticketCount, ticketSize, diversifyBolao, batchNumber, rng);
  }

  const info = buildControlledPools(chronological, rng);
  const bankrollSensor = computeBankrollSensor(chronological, info.state);
  const K = Math.max(1, Math.min(100, ticketCount));
  const size = Math.max(15, Math.min(20, ticketSize));

  const mirrorCount = K >= 15 ? Math.max(1, Math.round(K * 0.2)) : 0;
  const weak2InMatrix = info.matrixRankedDesc.slice(-2);
  const best2InExcluded = info.excludedRankedDesc.slice(0, 2);
  const mirroredMatrix19 = info.matrix19
    .filter((n) => !weak2InMatrix.includes(n))
    .concat(best2InExcluded)
    .sort((a, b) => a - b);

  const expandedAllPool = Array.from(new Set([...info.matrix19, ...mirroredMatrix19]));

  if (mode === 'v4_1_pure') {
    const eiSet = new Set(info.eiNumbers);
    const nonEiRanked = [...info.matrix19]
      .filter((n) => !eiSet.has(n))
      .sort((a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b);

    const leaderAnchors = nonEiRanked.slice(0, 4);
    const leaderRotationPool = nonEiRanked.slice(4, 8);
    const pickedExtraLeaders = weightedPickFromItems(
      leaderRotationPool,
      2,
      (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 2.5),
      rng
    );

    const leaders = [...info.eiNumbers, ...leaderAnchors, ...pickedExtraLeaders].sort((a, b) => a - b);
    const leaderSet = new Set(leaders);
    const satellites = info.matrix19.filter((n) => !leaderSet.has(n)).sort((a, b) => a - b);

    const attackTarget = Math.round(K * 0.7);
    const targetLeadersPerTicket: number[] = Array.from({ length: K }, (_, idx) =>
      idx < attackTarget ? 8 : 6
    );

    const ticketSpecs: TicketSpec[] = Array.from({ length: K }, (_, idx) => {
      const useMirror = mirrorCount > 0 && idx >= K - mirrorCount;
      return {
        pool: useMirror ? mirroredMatrix19 : info.matrix19,
        fixed: [],
      };
    });

    const { tickets, variableFrequency } = executeGreedySetCover({
      ticketSpecs,
      allPoolNumbers: expandedAllPool,
      valveSpecs: ticketSpecs,
      ticketSize: size,
      maxVarRatio: MAX_PURE_PARTICIPATION,
      lastSet: info.lastSet,
      state: info.state,
      scoreMap: info.scoreMap,
      leaderSet,
      targetLeadersPerTicket,
      rng,
    });

    return {
      analysis: {
        state: info.state,
        stateReason: info.stateReason,
        targetContestNumber: info.targetContestNumber,
        eiNumbers: info.eiNumbers,
        excluded6: info.excluded6,
        matrix19: info.matrix19,
        fixedNumbers: [],
        leaders,
        satellites,
        convergenceIndex: info.convergenceIndex,
        batchNumber,
        diversifyBolao,
        bankrollSensor,
        auditSummary: {
          regime: info.state,
          matrizAtiva: info.matrix19,
          excluidas: info.excluded6,
          fixasAplicadas: [],
          exauridasBloqueadas: [],
          minDeltaEncontrado: computeMinDelta(tickets),
        },
        variableFrequency,
      },
      tickets,
    };
  }

  // CALIBRAGEM SOBERANA 2 / 4 NO MOTOR ELÁSTICO:
  const targetFixedCount = info.state === 'CACA' ? 4 : 2;
  const maxFixedPerLine = info.state === 'CACA' ? 2 : 1;

  const exhaustedBlocked = info.matrix19.filter(
    (n) => (info.activeConsecStreak.get(n) || 0) >= 6
  );

  const passesRhythm8AndExhaustion = (n: number) =>
    (info.freq8.get(n) || 0) >= 4 &&
    (info.streakAbsent.get(n) || 0) <= 2 &&
    (info.activeConsecStreak.get(n) || 0) < 6;

  const approvedRhythm8 = [...info.matrix19]
    .filter(passesRhythm8AndExhaustion)
    .sort((a, b) => {
      const streakA = info.activeConsecStreak.get(a) || 0;
      const streakB = info.activeConsecStreak.get(b) || 0;
      const youngA = streakA === 2 || streakA === 3 ? 1 : 0;
      const youngB = streakB === 2 || streakB === 3 ? 1 : 0;
      if (youngB !== youngA) return youngB - youngA;

      const eiDiff = (info.eiNumbers.includes(b) ? 1 : 0) - (info.eiNumbers.includes(a) ? 1 : 0);
      if (eiDiff !== 0) return eiDiff;
      return (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b;
    });

  const isBolaoRotation = diversifyBolao && batchNumber > 1;
  const baseAnchors = info.state === 'CACA' ? 3 : 2;
  const anchorCount = isBolaoRotation
    ? Math.max(1, baseAnchors - 1)
    : Math.min(baseAnchors, approvedRhythm8.length);
  const rawAnchorCandidates = isBolaoRotation
    ? info.eiOrderedByHeat.slice(0, anchorCount).filter(passesRhythm8AndExhaustion)
    : approvedRhythm8.slice(0, anchorCount);

  const fixedAnchors = selectFixedWithCustomLineCap(
    rawAnchorCandidates,
    anchorCount,
    maxFixedPerLine
  );

  const remainingApproved = approvedRhythm8.filter((n) => !fixedAnchors.includes(n));
  const rotationPool = isBolaoRotation
    ? remainingApproved.slice(2, 7)
    : remainingApproved.slice(0, 6);

  const neededExtraFixed = Math.max(0, targetFixedCount - fixedAnchors.length);
  const weightedExtras = weightedPickFromItems(
    rotationPool.length >= neededExtraFixed ? rotationPool : remainingApproved,
    neededExtraFixed + 3,
    (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 2.5),
    rng
  );

  const fixedOrderedByPriority = selectFixedWithCustomLineCap(
    [...weightedExtras, ...remainingApproved],
    targetFixedCount,
    maxFixedPerLine,
    fixedAnchors
  );
  const fixedNumbers = [...fixedOrderedByPriority].sort((a, b) => a - b);

  const escapeCount = K >= 8 && fixedOrderedByPriority.length >= 3 ? Math.max(1, Math.round(K * 0.2)) : 0;
  const escapeFixedNumbers = fixedOrderedByPriority
    .slice(0, fixedOrderedByPriority.length - 1)
    .sort((a, b) => a - b);

  const ticketSpecs: TicketSpec[] = Array.from({ length: K }, (_, idx) => {
    const useEscape = escapeCount > 0 && idx < escapeCount;
    const useMirror = mirrorCount > 0 && idx >= K - mirrorCount;
    const activeMatrix = useMirror ? mirroredMatrix19 : info.matrix19;
    const activeFixed = (useEscape ? escapeFixedNumbers : fixedNumbers).filter((f) =>
      activeMatrix.includes(f)
    );
    return { pool: activeMatrix, fixed: activeFixed };
  });

  const valveSpecs: TicketSpec[] = Array.from({ length: K }, (_, idx) => {
    const useMirror = mirrorCount > 0 && idx >= K - mirrorCount;
    const activeMatrix = useMirror ? mirroredMatrix19 : info.matrix19;
    return { pool: activeMatrix, fixed: escapeFixedNumbers.filter((f) => activeMatrix.includes(f)) };
  });

  const variaveisCount = info.matrix19.length - fixedNumbers.length;
  const vagasPorBilhete = size - fixedNumbers.length;
  const mediaExata = Math.ceil((K * vagasPorBilhete) / Math.max(1, variaveisCount));
  const maxAparicoesVariavel = K > 1 ? Math.min(K - 1, mediaExata + 1) : 1;

  const { tickets, variableFrequency } = executeGreedySetCover({
    ticketSpecs,
    allPoolNumbers: expandedAllPool,
    valveSpecs,
    ticketSize: size,
    explicitMaxVarCap: maxAparicoesVariavel,
    lastSet: info.lastSet,
    state: info.state,
    scoreMap: info.scoreMap,
    rng,
  });

  return {
    analysis: {
      state: info.state,
      stateReason: info.stateReason,
      targetContestNumber: info.targetContestNumber,
      eiNumbers: info.eiNumbers,
      excluded6: info.excluded6,
      matrix19: info.matrix19,
      fixedNumbers,
      convergenceIndex: info.convergenceIndex,
      batchNumber,
      diversifyBolao,
      bankrollSensor,
      exhaustedBlocked,
      auditSummary: {
        regime: info.state,
        matrizAtiva: info.matrix19,
        excluidas: info.excluded6,
        fixasAplicadas: fixedNumbers,
        exauridasBloqueadas: exhaustedBlocked,
        minDeltaEncontrado: computeMinDelta(tickets),
      },
      variableFrequency,
    },
    tickets,
  };
}

export function runCustomLabEngine(
  rawDraws: HistoricalDraw[],
  options: CustomLabOptions
): EngineOutput {
  const chronological = sortChronological(rawDraws);
  if (chronological.length < 2) {
    throw new Error('São necessários pelo menos 2 concursos cadastrados.');
  }

  const rng = createStochasticRng();
  const info = buildControlledPools(chronological, rng);
  const bankrollSensor = computeBankrollSensor(chronological, 'CUSTOM');
  const matrixSize = Math.max(17, Math.min(25, options.matrixSize || 19));
  const fixedCount = Math.max(0, Math.min(10, options.fixedCount || 0));
  const K = Math.max(1, Math.min(100, options.ticketCount || 5));
  const size = Math.max(15, Math.min(20, options.ticketSize || 15));
  const diversifyBolao = Boolean(options.diversifyBolao);
  const batchNumber = Math.max(1, Number(options.batchNumber || 1));

  const all25 = Array.from({ length: 25 }, (_, i) => i + 1);
  const eiSet = new Set(info.eiNumbers);
  const othersRanked = all25
    .filter((n) => !eiSet.has(n))
    .sort((a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b);

  const matrix = [...info.eiNumbers, ...othersRanked.slice(0, matrixSize - 3)].sort((a, b) => a - b);
  const matrixSet = new Set(matrix);
  const excluded = all25.filter((n) => !matrixSet.has(n));

  const rankedMatrix = [...matrix].sort(
    (a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b
  );
  const anchorFixed = selectFixedWithCustomLineCap(rankedMatrix, Math.min(3, fixedCount), 2);
  const rotationPool = rankedMatrix.filter((n) => !anchorFixed.includes(n)).slice(0, 6);
  const extraFixed = weightedPickFromItems(
    rotationPool,
    Math.max(0, fixedCount - anchorFixed.length) + 2,
    (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 2.5),
    rng
  );
  const fixedNumbers = selectFixedWithCustomLineCap(
    [...extraFixed, ...rankedMatrix],
    fixedCount,
    2,
    anchorFixed
  ).sort((a, b) => a - b);

  const ticketSpecs: TicketSpec[] = Array.from({ length: K }, () => ({
    pool: matrix,
    fixed: fixedNumbers,
  }));

  const variaveisCount = matrix.length - fixedNumbers.length;
  const vagasPorBilhete = size - fixedNumbers.length;
  const mediaExata = Math.ceil((K * vagasPorBilhete) / Math.max(1, variaveisCount));
  const maxAparicoesVariavel = K > 1 ? Math.min(K - 1, mediaExata + 1) : 1;

  const { tickets, variableFrequency } = executeGreedySetCover({
    ticketSpecs,
    allPoolNumbers: matrix,
    valveSpecs: ticketSpecs,
    ticketSize: size,
    explicitMaxVarCap: maxAparicoesVariavel,
    lastSet: info.lastSet,
    state: 'CUSTOM',
    scoreMap: info.scoreMap,
    rng,
  });

  return {
    analysis: {
      state: 'CUSTOM',
      stateReason: `Laboratório Autoral (${matrixSize} dezenas na matriz, ${fixedCount} fixas).`,
      targetContestNumber: info.targetContestNumber,
      eiNumbers: info.eiNumbers,
      excluded6: excluded,
      matrix19: matrix,
      fixedNumbers,
      convergenceIndex: info.convergenceIndex,
      batchNumber,
      diversifyBolao,
      bankrollSensor,
      auditSummary: {
        regime: 'CUSTOM',
        matrizAtiva: matrix,
        excluidas: excluded,
        fixasAplicadas: fixedNumbers,
        exauridasBloqueadas: [],
        minDeltaEncontrado: computeMinDelta(tickets),
      },
      variableFrequency,
    },
    tickets,
  };
}

export function runBlindBacktest10(
  rawDraws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure' = 'v4_1_elastic_full',
  ticketsPerContest = 10
): {
  summary: {
    testedContests: number;
    avgMatrixHits: number;
    totalPrizeTickets: number;
    tickets14Or15: number;
  };
  rounds: BacktestContestResult[];
} {
  const chronological = sortChronological(rawDraws);
  if (chronological.length < 13) {
    throw new Error('São necessários pelo menos 13 concursos cadastrados para rodar o Backtest Cego de 10 rodadas.');
  }

  const rounds: BacktestContestResult[] = [];
  const startIdx = chronological.length - 10;

  for (let i = startIdx; i < chronological.length; i++) {
    const pastSlice = chronological.slice(0, i);
    const actualDraw = chronological[i];
    const actualSet = new Set(actualDraw.numbers);

    const sim = runV41Engine(pastSlice, mode, ticketsPerContest, 15, false, 1);
    const matrixHits = sim.analysis.matrix19.filter((n) => actualSet.has(n)).length;

    let bestTicketHits = 0;
    let t11 = 0;
    let t12 = 0;
    let t13 = 0;
    let t14 = 0;
    let t15 = 0;

    for (const t of sim.tickets) {
      const h = t.filter((n) => actualSet.has(n)).length;
      if (h > bestTicketHits) bestTicketHits = h;
      if (h === 11) t11++;
      else if (h === 12) t12++;
      else if (h === 13) t13++;
      else if (h === 14) t14++;
      else if (h === 15) t15++;
    }

    rounds.push({
      contestNumber: actualDraw.contest_number,
      state: sim.analysis.state === 'CACA' ? 'CACA' : 'CRUZEIRO',
      matrixHits,
      bestTicketHits,
      tickets11: t11,
      tickets12: t12,
      tickets13: t13,
      tickets14: t14,
      tickets15: t15,
    });
  }

  const avgMatrixHits = Number(
    (rounds.reduce((acc, r) => acc + r.matrixHits, 0) / rounds.length).toFixed(2)
  );
  const totalPrizeTickets = rounds.reduce(
    (acc, r) => acc + r.tickets11 + r.tickets12 + r.tickets13 + r.tickets14 + r.tickets15,
    0
  );
  const tickets14Or15 = rounds.reduce((acc, r) => acc + r.tickets14 + r.tickets15, 0);

  return {
    summary: {
      testedContests: rounds.length,
      avgMatrixHits,
      totalPrizeTickets,
      tickets14Or15,
    },
    rounds: rounds.reverse(),
  };
}
function buildControlledPools(chronological: HistoricalDraw[], rng: () => number) {
  const base = computeBaseDeterministicState(chronological);
  const { state, stateReason, targetContestNumber, lastSet, freq4, freq8, streakAbsent, activeConsecStreak, scoreMap, vacuumBonusSet } = base;
  const all25 = Array.from({ length: 25 }, (_, i) => i + 1);

  const thermalRanked = [...all25].sort((a, b) => {
    const cleanA = (freq4.get(a) || 0) >= 3 && (activeConsecStreak.get(a) || 0) < 6 && (freq8.get(a) || 0) >= 4 ? 1 : 0;
    const cleanB = (freq4.get(b) || 0) >= 3 && (activeConsecStreak.get(b) || 0) < 6 && (freq8.get(b) || 0) >= 4 ? 1 : 0;
    if (cleanB !== cleanA) return cleanB - cleanA;

    const f4Diff = (freq4.get(b) || 0) - (freq4.get(a) || 0);
    if (f4Diff !== 0) return f4Diff;
    const inLastDiff = (lastSet.has(b) ? 1 : 0) - (lastSet.has(a) ? 1 : 0);
    if (inLastDiff !== 0) return inLastDiff;
    const f8Diff = (freq8.get(b) || 0) - (freq8.get(a) || 0);
    if (f8Diff !== 0) return f8Diff;
    return (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0);
  });

  const eiAnchors = selectFixedWithCustomLineCap(thermalRanked, 2, 2);
  let thirdPool: number[] = [];
  if (state === 'CACA') {
    thirdPool = thermalRanked.filter((n) => !eiAnchors.includes(n)).slice(0, 3);
  } else {
    const thirdThermal = thermalRanked.find((n) => !eiAnchors.includes(n));
    const activeInertias = thermalRanked.filter(
      (n) => !eiAnchors.includes(n) && n !== thirdThermal && (freq4.get(n) || 0) === 2 && lastSet.has(n)
    );
    const fallbackPool = thermalRanked.filter((n) => !eiAnchors.includes(n) && n !== thirdThermal);
    thirdPool = Array.from(
      new Set([
        ...(thirdThermal ? [thirdThermal] : []),
        ...(activeInertias.length > 0 ? activeInertias : fallbackPool).slice(0, 2),
      ])
    ).slice(0, 3);
  }

  const pickedThirdEi = weightedPickFromItems(
    thirdPool,
    1,
    (n) => Math.max(0.5, (scoreMap.get(n) || 0) + (freq8.get(n) || 0) + 2),
    rng
  );
  const eiOrderedByHeat = selectFixedWithCustomLineCap([...eiAnchors, ...pickedThirdEi, ...thermalRanked], 3, 2);
  const eiNumbers = [...eiOrderedByHeat].sort((a, b) => a - b);
  const eiSet = new Set(eiNumbers);
  const rankedDescPsi = [...all25].sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );

  const eligibleToExcludeAsc = [...rankedDescPsi]
    .filter((n) => !eiSet.has(n) && (state === 'CACA' ? lastSet.has(n) : true))
    .reverse();

  const excludedAnchors = eligibleToExcludeAsc.slice(0, 4);
  const borderPool = eligibleToExcludeAsc.slice(4, 8);
  const maxBorderScore = Math.max(...borderPool.map((n) => scoreMap.get(n) || 0), 1);

  const pickedBorderExcluded = weightedPickFromItems(
    borderPool,
    2,
    (n) => maxBorderScore - (scoreMap.get(n) || 0) + 1.5,
    rng
  );

  const excluded6 = [...excludedAnchors, ...pickedBorderExcluded].sort((a, b) => a - b);
  const excludedSet = new Set(excluded6);
  const matrix19 = all25.filter((n) => !excludedSet.has(n));

  const excluded5Sniper = eligibleToExcludeAsc.slice(0, 5).sort((a, b) => a - b);
  const excluded5Set = new Set(excluded5Sniper);
  const matrix20Sniper = all25.filter((n) => !excluded5Set.has(n));

  const matrixRankedDesc = [...matrix19].sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
  );
  const excludedRankedDesc = [...excluded6].sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
  );

  const avgPsi =
    matrix19.reduce((acc, n) => acc + Math.max(0, scoreMap.get(n) || 0), 0) /
    Math.max(1, matrix19.length);
  const convergenceIndex = Math.max(76, Math.min(97, Math.round(78 + (avgPsi / 9.5) * 18)));

  return {
    state,
    stateReason,
    targetContestNumber,
    lastSet,
    eiNumbers,
    eiOrderedByHeat,
    excluded6,
    excluded5Sniper,
    matrix19,
    matrix20Sniper,
    matrixRankedDesc,
    excludedRankedDesc,
    scoreMap,
    freq4,
    freq8,
    streakAbsent,
    activeConsecStreak,
    vacuumBonusSet,
    convergenceIndex,
  };
}
function computeBankrollSensor(
  chronological: HistoricalDraw[],
  currentState: 'CACA' | 'CRUZEIRO' | 'CUSTOM'
): BankrollSensor {
  let lowHitsStreak = 0;
  if (chronological.length >= 5) {
    for (let offset = 1; offset <= 2; offset++) {
      const slice = chronological.slice(0, chronological.length - offset);
      const actualDraw = chronological[chronological.length - offset];
      const dummyRng = () => 0.25;
      const pastPools = buildControlledPools(slice, dummyRng);
      const mSet = new Set(pastPools.matrix19);
      const hits = actualDraw.numbers.filter((n) => mSet.has(n)).length;
      if (hits < 11) lowHitsStreak++;
    }
  }

  if (lowHitsStreak >= 2) {
    return {
      signal: 'BLUE',
      title: '🛡️ Sinal Azul — Escudo Defensivo Ativo',
      recommendation:
        'Matriz abaixo de 11 pts nos últimos 2 concursos: reduza o volume pela metade no Motor 4.1 Puro até normalizar.',
    };
  }

  if (currentState === 'CACA') {
    return {
      signal: 'GREEN',
      title: '🟢 Sinal Verde — Alta Pressão (MODO CAÇA)',
      recommendation:
        'Janela de compressão favorável: recomendado concentrar volume (15 a 25 jogos) no Motor 4.1 Elástico.',
    };
  }

  return {
    signal: 'YELLOW',
    title: '🟡 Sinal Amarelo — Fluxo Regular (MODO CRUZEIRO)',
    recommendation:
      'Operação de manutenção e caixa constante: recomendado 6 a 10 jogos equilibrados.',
  };
}

function passesTopologyByStage(
  ticket: number[],
  lastSet: Set<number>,
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM',
  stage: 1 | 2 | 3
): boolean {
  if (countConsecutivesMax(ticket) > 4) return false;

  const size = ticket.length;
  const scale = size / 15;

  const rowCounts: number[] = Array(5).fill(0);
  const colCounts: number[] = Array(5).fill(0);
  const endDigitCounts: number[] = Array(10).fill(0);

  for (const n of ticket) {
    rowCounts[getRow(n)]++;
    colCounts[getCol(n)]++;
    endDigitCounts[n % 10]++;
  }

  const minRow = size === 15 ? 2 : Math.floor(2 * scale);
  const maxRow = size === 15 ? 4 : Math.ceil(4 * scale);
  if (rowCounts.some((v) => v < minRow || v > maxRow)) return false;

  const odd = ticket.filter((n) => n % 2 !== 0).length;
  if (size === 15 && (odd < 7 || odd > 9)) return false;

  const primesCount = ticket.filter((n) => PRIMOS.has(n)).length;
  if (size === 15 && (primesCount < 4 || primesCount > 6)) return false;

  const sum = ticket.reduce((acc, n) => acc + n, 0);
  const minSum = Math.round(166 * scale);
  const maxSum = Math.round(228 * scale);
  if (sum < minSum || sum > maxSum) return false;

  if (stage <= 2 && size === 15) {
    const rep = ticket.filter((n) => lastSet.has(n)).length;
    if (state === 'CACA' && rep !== 7 && rep !== 8) return false;
    if (state === 'CRUZEIRO' && rep !== 8 && rep !== 9) return false;
  }

  const frame = ticket.filter((n) => MOLDURA.has(n)).length;
  const minFrame = stage <= 2 ? Math.round(9 * scale) : Math.round(8 * scale);
  const maxFrame = stage <= 2 ? Math.min(16, Math.round(11 * scale)) : Math.min(17, Math.round(12 * scale));
  if (frame < minFrame || frame > maxFrame) return false;

  const maxEndDigit = stage <= 2 ? 3 : 4;
  if (endDigitCounts.some((v) => v > maxEndDigit)) return false;

  if (stage <= 2) {
    const ticketSet = new Set(ticket);
    if (!Q1.some((q) => ticketSet.has(q))) return false;
    if (!Q2.some((q) => ticketSet.has(q))) return false;
    if (!Q3.some((q) => ticketSet.has(q))) return false;
    if (!Q4.some((q) => ticketSet.has(q))) return false;
    if (size === 15 && colCounts.some((v) => v < 2 || v > 4)) return false;
  }

  return true;
}

function hasNumericSignatureBonus(ticket: number[]): boolean {
  const primesCount = ticket.filter((n) => PRIMOS.has(n)).length;
  const fibCount = ticket.filter((n) => FIBONACCI.has(n)).length;
  return primesCount >= 4 && primesCount <= 6 && fibCount >= 3 && fibCount <= 5;
}
interface TicketSpec {
  pool: number[];
  fixed: number[];
}

interface GreedyEngineConfig {
  ticketSpecs: TicketSpec[];
  allPoolNumbers: number[];
  valveSpecs?: TicketSpec[];
  ticketSize: number;
  explicitMaxVarCap?: number;
  maxVarRatio?: number;
  lastSet: Set<number>;
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM';
  scoreMap: Map<number, number>;
  leaderSet?: Set<number>;
  targetLeadersPerTicket?: number[];
  rng: () => number;
}

function generateCandidatesForSpec(
  spec: TicketSpec,
  ticketSize: number,
  lastSet: Set<number>,
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM',
  scoreMap: Map<number, number>,
  rng: () => number,
  countTarget: number
): number[][] {
  const fixedSet = new Set(spec.fixed);
  const variables = spec.pool.filter((n) => !fixedSet.has(n));
  const needed = ticketSize - spec.fixed.length;
  if (needed < 0 || variables.length < needed) return [];

  const found: number[][] = [];
  const seen = new Set<string>();
  const stages = Array.of<1 | 2 | 3>(1, 2, 3);

  for (const stage of stages) {
    const tries = stage === 1 ? 5000 : stage === 2 ? 4000 : 3000;
    for (let t = 0; t < tries && found.length < countTarget; t++) {
      const picked = weightedPickFromItems(
        variables,
        needed,
        (n) => Math.max(0.5, (scoreMap.get(n) || 0) + 3.5),
        rng
      );
      const full = [...spec.fixed, ...picked].sort((a, b) => a - b);
      const key = full.join(',');
      if (seen.has(key)) continue;
      if (!passesTopologyByStage(full, lastSet, state, stage)) continue;

      seen.add(key);
      found.push(full);
    }
    if (found.length >= countTarget) break;
  }

  return found;
}
function executeGreedySetCover(config: GreedyEngineConfig): {
  tickets: number[][];
  variableFrequency: Record<string, number>;
} {
  const {
    ticketSpecs,
    allPoolNumbers,
    valveSpecs,
    ticketSize,
    explicitMaxVarCap,
    maxVarRatio = MAX_PURE_PARTICIPATION,
    lastSet,
    state,
    scoreMap,
    leaderSet,
    targetLeadersPerTicket,
    rng,
  } = config;

  const K = ticketSpecs.length;
  const perSpecTarget = Math.max(80, Math.ceil(700 / Math.max(1, K)));

  const specCache = new Map<string, number[][]>();
  const candidatesByIndex: number[][][] = ticketSpecs.map((spec) => {
    const cacheKey = `${spec.fixed.join(',')}|${spec.pool.join(',')}`;
    if (!specCache.has(cacheKey)) {
      specCache.set(
        cacheKey,
        generateCandidatesForSpec(
          spec,
          ticketSize,
          lastSet,
          state,
          scoreMap,
          rng,
          Math.max(300, perSpecTarget * 3)
        )
      );
    }
    return specCache.get(cacheKey)!;
  });

  const baseVarCap =
    typeof explicitMaxVarCap === 'number'
      ? explicitMaxVarCap
      : Math.max(1, Math.ceil(maxVarRatio * K));

  const usage = new Map<number, number>();
  for (const n of allPoolNumbers) usage.set(n, 0);

  const pairCoverage = new Map<string, number>();
  const subset14Coverage = new Set<string>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>();

  const enable14If15 = K >= 24 && ticketSize === 15;

  function evaluateCoverageScore(ticket: number[], fixedSet: Set<number>): number {
    const varsInTicket = ticket.filter((n) => !fixedSet.has(n));
    let pairScore = 0;
    for (let i = 0; i < varsInTicket.length; i++) {
      for (let j = i + 1; j < varsInTicket.length; j++) {
        const pairKey = `${varsInTicket[i]}-${varsInTicket[j]}`;
        pairScore += 1 / (1 + (pairCoverage.get(pairKey) || 0));
      }
    }

    let balanceBonus = 0;
    for (const v of varsInTicket) {
      balanceBonus += 1 / (1 + (usage.get(v) || 0));
    }

    let total = pairScore + balanceBonus * 1.8;

    if (enable14If15) {
      let new14Count = 0;
      for (let skip = 0; skip < ticket.length; skip++) {
        const sub14 = ticket.filter((_, idx) => idx !== skip).join(',');
        if (!subset14Coverage.has(sub14)) new14Count++;
      }
      total += new14Count * 0.45;
    }

    if (hasNumericSignatureBonus(ticket)) {
      total *= 1.15;
    }

    return total;
  }

  function registerSelectedTicket(ticket: number[], fixedList: number[]) {
    const fixedSet = new Set(fixedList);
    selectedKeys.add(ticket.join(','));
    selected.push(ticket);

    for (const n of ticket) {
      usage.set(n, (usage.get(n) || 0) + 1);
    }

    const varsInBest = ticket.filter((n) => !fixedSet.has(n));
    for (let a = 0; a < varsInBest.length; a++) {
      for (let b = a + 1; b < varsInBest.length; b++) {
        const pairKey = `${varsInBest[a]}-${varsInBest[b]}`;
        pairCoverage.set(pairKey, (pairCoverage.get(pairKey) || 0) + 1);
      }
    }

    if (enable14If15) {
      for (let skip = 0; skip < ticket.length; skip++) {
        const sub14 = ticket.filter((_, idx) => idx !== skip).join(',');
        subset14Coverage.add(sub14);
      }
    }
  }

  for (let i = 0; i < K; i++) {
    const spec = ticketSpecs[i];
    const fixedSet = new Set(spec.fixed);
    const poolCandidates = candidatesByIndex[i];
    const desiredLeaders = targetLeadersPerTicket?.[i];

    let bestCandidate: number[] | null = null;
    let bestScore = -1;

    for (const minDelta of Array.of(3, 2)) {
      const cap =
        typeof explicitMaxVarCap === 'number'
          ? minDelta === 3
            ? baseVarCap
            : Math.min(K - 1, baseVarCap + 1)
          : baseVarCap;

      for (const cand of poolCandidates) {
        const key = cand.join(',');
        if (selectedKeys.has(key)) continue;

        if (minDelta === 3 || typeof explicitMaxVarCap !== 'number') {
          const exceedsCap = cand.some(
            (n) => !fixedSet.has(n) && (usage.get(n) || 0) >= cap
          );
          if (exceedsCap) continue;
        }

        if (selected.some((prev) => hammingDistance(prev, cand) < minDelta)) continue;

        let leaderBonus = 0;
        if (leaderSet && typeof desiredLeaders === 'number' && ticketSize === 15) {
          const leadersCount = cand.filter((n) => leaderSet.has(n)).length;
          if (leadersCount === desiredLeaders) leaderBonus = 4.0;
        }

        const score = evaluateCoverageScore(cand, fixedSet) + leaderBonus;
        if (score > bestScore) {
          bestScore = score;
          bestCandidate = cand;
        }
      }

      if (bestCandidate) break;
    }

    if (bestCandidate) {
      registerSelectedTicket(bestCandidate, spec.fixed);
    }
  }

  if (selected.length < K && valveSpecs && valveSpecs.length > 0) {
    for (let idx = selected.length; idx < K; idx++) {
      const vSpec = valveSpecs[idx % valveSpecs.length];
      const vCandidates = generateCandidatesForSpec(
        vSpec,
        ticketSize,
        lastSet,
        state,
        scoreMap,
        rng,
        450
      );
      for (const cand of vCandidates) {
        if (selected.length >= K) break;
        const key = cand.join(',');
        if (selectedKeys.has(key)) continue;
        if (selected.some((prev) => hammingDistance(prev, cand) < 2)) continue;
        registerSelectedTicket(cand, vSpec.fixed);
        break;
      }
    }
  }

  const variableFrequency: Record<string, number> = {};
  for (const n of allPoolNumbers) {
    const label = String(n).padStart(2, '0');
    variableFrequency[label] = usage.get(n) || 0;
  }

  return { tickets: selected, variableFrequency };
}
function runSniper15Mode(
  chronological: HistoricalDraw[],
  ticketCount: number,
  ticketSize: number,
  diversifyBolao: boolean,
  batchNumber: number,
  rng: () => number
): EngineOutput {
  const info = buildControlledPools(chronological, rng);
  const bankrollSensor = computeBankrollSensor(chronological, info.state);

  if (info.state !== 'CACA') {
    throw new Error('SNIPER_REQUIRES_HUNT_MODE');
  }

  const K = Math.max(1, Math.min(20, ticketCount));
  const size = Math.max(15, Math.min(20, ticketSize));

  const exhaustedBlocked = info.matrix20Sniper.filter(
    (n) => (info.activeConsecStreak.get(n) || 0) >= 6
  );
  const cleanPool = info.matrix20Sniper.filter(
    (n) => (info.activeConsecStreak.get(n) || 0) < 6
  );

  const thermal4 =
    cleanPool.find((n) => (info.freq4.get(n) || 0) === 4) ||
    cleanPool.find((n) => (info.freq4.get(n) || 0) >= 3) ||
    cleanPool.at(0)!;

  const vacuumPick =
    cleanPool.find(
      (n) => n !== thermal4 && getRow(n) !== getRow(thermal4) && info.vacuumBonusSet.has(n)
    ) ||
    cleanPool.find((n) => n !== thermal4 && getRow(n) !== getRow(thermal4))!;

  const usedRows = new Set(Array.of(getRow(thermal4), getRow(vacuumPick)));
  const rhythm5Pick =
    cleanPool.find(
      (n) =>
        n !== thermal4 &&
        n !== vacuumPick &&
        !usedRows.has(getRow(n)) &&
        (info.freq8.get(n) || 0) >= 5
    ) ||
    cleanPool.find(
      (n) => n !== thermal4 && n !== vacuumPick && !usedRows.has(getRow(n))
    )!;

  const tridentFixed = Array.of(thermal4, vacuumPick, rhythm5Pick)
    .filter((v): v is number => typeof v === 'number')
    .sort((a, b) => a - b);

  const fixedSet = new Set(tridentFixed);
  const variables = info.matrix20Sniper.filter((n) => !fixedSet.has(n));
  const needed = size - tridentFixed.length;

  const survivors: number[][] = [];
  const seenKeys = new Set<string>();

  for (let attempt = 0; attempt < 3500; attempt++) {
    const picked = weightedPickFromItems(
      variables,
      needed,
      (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 3.5),
      rng
    );
    const full = [...tridentFixed, ...picked].sort((a, b) => a - b);
    const key = full.join(',');
    if (seenKeys.has(key)) continue;

    if (countConsecutivesMax(full) > 4) continue;

    const rowCounts: number[] = Array(5).fill(0);
    for (const n of full) rowCounts[getRow(n)]++;
    if (size === 15 && rowCounts.some((v) => v < 2 || v > 4)) continue;

    const odd = full.filter((n) => n % 2 !== 0).length;
    if (size === 15 && odd !== 7 && odd !== 8) continue;

    const sum = full.reduce((acc, n) => acc + n, 0);
    if (size === 15 && (sum < 175 || sum > 215)) continue;

    const primesCount = full.filter((n) => PRIMOS.has(n)).length;
    if (size === 15 && (primesCount < 4 || primesCount > 6)) continue;

    const fibCount = full.filter((n) => FIBONACCI.has(n)).length;
    if (size === 15 && (fibCount < 3 || fibCount > 5)) continue;

    const frame = full.filter((n) => MOLDURA.has(n)).length;
    if (size === 15 && (frame < 9 || frame > 11)) continue;

    const rep = full.filter((n) => info.lastSet.has(n)).length;
    if (size === 15 && rep !== 7 && rep !== 8) continue;

    seenKeys.add(key);
    survivors.push(full);
  }

  if (survivors.length < K * 3) {
    for (let attempt = 0; attempt < 2500 && survivors.length < K * 5; attempt++) {
      const picked = weightedPickFromItems(
        variables,
        needed,
        (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 3.0),
        rng
      );
      const full = [...tridentFixed, ...picked].sort((a, b) => a - b);
      const key = full.join(',');
      if (seenKeys.has(key)) continue;
      if (!passesTopologyByStage(full, info.lastSet, 'CACA', 2)) continue;
      seenKeys.add(key);
      survivors.push(full);
    }
  }

  const selected: number[][] = [];
  const tripleCoverage = new Map<string, number>();

  function scoreSniperCandidate(ticket: number[]): number {
    const vars = ticket.filter((n) => !fixedSet.has(n));
    let psiSum = 0;
    for (const v of vars) psiSum += Math.max(0, info.scoreMap.get(v) || 0);

    let tripleScore = 0;
    for (let i = 0; i < vars.length; i++) {
      for (let j = i + 1; j < vars.length; j++) {
        for (let m = j + 1; m < vars.length; m++) {
          const tKey = `${vars[i]}-${vars[j]}-${vars[m]}`;
          tripleScore += 1 / (1 + (tripleCoverage.get(tKey) || 0));
        }
      }
    }
    return psiSum * 1.4 + tripleScore;
  }

  for (let step = 0; step < K; step++) {
    let bestCand: number[] | null = null;
    let bestVal = -1;

    for (const minDelta of Array.of(3, 2)) {
      for (const cand of survivors) {
        if (selected.some((prev) => hammingDistance(prev, cand) < minDelta)) continue;
        const val = scoreSniperCandidate(cand);
        if (val > bestVal) {
          bestVal = val;
          bestCand = cand;
        }
      }
      if (bestCand) break;
    }

    if (bestCand) {
      selected.push(bestCand);
      const vars = bestCand.filter((n) => !fixedSet.has(n));
      for (let i = 0; i < vars.length; i++) {
        for (let j = i + 1; j < vars.length; j++) {
          for (let m = j + 1; m < vars.length; m++) {
            const tKey = `${vars[i]}-${vars[j]}-${vars[m]}`;
            tripleCoverage.set(tKey, (tripleCoverage.get(tKey) || 0) + 1);
          }
        }
      }
    }
  }

  const variableFrequency: Record<string, number> = {};
  for (const n of info.matrix20Sniper) {
    variableFrequency[String(n).padStart(2, '0')] = selected.filter((t) => t.includes(n)).length;
  }

  return {
    analysis: {
      state: 'CACA',
      stateReason: `Sniper15 Tridente Ativo (Matriz 20 • 3 Fixas em 3 Linhas) — ${info.stateReason}`,
      targetContestNumber: info.targetContestNumber,
      eiNumbers: info.eiNumbers,
      excluded6: info.excluded5Sniper,
      matrix19: info.matrix20Sniper,
      fixedNumbers: tridentFixed,
      convergenceIndex: Math.min(98, info.convergenceIndex + 2),
      batchNumber,
      diversifyBolao,
      bankrollSensor,
      exhaustedBlocked,
      auditSummary: {
        regime: 'CACA',
        matrizAtiva: info.matrix20Sniper,
        excluidas: info.excluded5Sniper,
        fixasAplicadas: tridentFixed,
        exauridasBloqueadas: exhaustedBlocked,
        minDeltaEncontrado: computeMinDelta(selected),
      },
      variableFrequency,
    },
    tickets: selected,
  };
}

export function runV41Engine(
  rawDraws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure' | 'sniper_15',
  ticketCount = 10,
  ticketSize = 15,
  diversifyBolao = false,
  batchNumber = 1
): EngineOutput {
  const chronological = sortChronological(rawDraws);
  if (chronological.length < 2) {
    throw new Error('São necessários pelo menos 2 concursos cadastrados para rodar o motor.');
  }

  const rng = createStochasticRng();

  if (mode === 'sniper_15') {
    return runSniper15Mode(chronological, ticketCount, ticketSize, diversifyBolao, batchNumber, rng);
  }

  const info = buildControlledPools(chronological, rng);
  const bankrollSensor = computeBankrollSensor(chronological, info.state);
  const K = Math.max(1, Math.min(100, ticketCount));
  const size = Math.max(15, Math.min(20, ticketSize));

  const mirrorCount = K >= 15 ? Math.max(1, Math.round(K * 0.2)) : 0;
  const weak2InMatrix = info.matrixRankedDesc.slice(-2);
  const best2InExcluded = info.excludedRankedDesc.slice(0, 2);
  const mirroredMatrix19 = info.matrix19
    .filter((n) => !weak2InMatrix.includes(n))
    .concat(best2InExcluded)
    .sort((a, b) => a - b);

  const expandedAllPool = Array.from(new Set([...info.matrix19, ...mirroredMatrix19]));

  if (mode === 'v4_1_pure') {
    const eiSet = new Set(info.eiNumbers);
    const nonEiRanked = [...info.matrix19]
      .filter((n) => !eiSet.has(n))
      .sort((a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b);

    const leaderAnchors = nonEiRanked.slice(0, 4);
    const leaderRotationPool = nonEiRanked.slice(4, 8);
    const pickedExtraLeaders = weightedPickFromItems(
      leaderRotationPool,
      2,
      (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 2.5),
      rng
    );

    const leaders = [...info.eiNumbers, ...leaderAnchors, ...pickedExtraLeaders].sort((a, b) => a - b);
    const leaderSet = new Set(leaders);
    const satellites = info.matrix19.filter((n) => !leaderSet.has(n)).sort((a, b) => a - b);

    const attackTarget = Math.round(K * 0.7);
    const targetLeadersPerTicket: number[] = Array.from({ length: K }, (_, idx) =>
      idx < attackTarget ? 8 : 6
    );

    const ticketSpecs: TicketSpec[] = Array.from({ length: K }, (_, idx) => {
      const useMirror = mirrorCount > 0 && idx >= K - mirrorCount;
      return {
        pool: useMirror ? mirroredMatrix19 : info.matrix19,
        fixed: [],
      };
    });

    const { tickets, variableFrequency } = executeGreedySetCover({
      ticketSpecs,
      allPoolNumbers: expandedAllPool,
      valveSpecs: ticketSpecs,
      ticketSize: size,
      maxVarRatio: MAX_PURE_PARTICIPATION,
      lastSet: info.lastSet,
      state: info.state,
      scoreMap: info.scoreMap,
      leaderSet,
      targetLeadersPerTicket,
      rng,
    });

    return {
      analysis: {
        state: info.state,
        stateReason: info.stateReason,
        targetContestNumber: info.targetContestNumber,
        eiNumbers: info.eiNumbers,
        excluded6: info.excluded6,
        matrix19: info.matrix19,
        fixedNumbers: [],
        leaders,
        satellites,
        convergenceIndex: info.convergenceIndex,
        batchNumber,
        diversifyBolao,
        bankrollSensor,
        auditSummary: {
          regime: info.state,
          matrizAtiva: info.matrix19,
          excluidas: info.excluded6,
          fixasAplicadas: [],
          exauridasBloqueadas: [],
          minDeltaEncontrado: computeMinDelta(tickets),
        },
        variableFrequency,
      },
      tickets,
    };
  }
  const targetFixedCount = info.state === 'CACA' ? 4 : 2;
  const maxFixedPerLine = info.state === 'CACA' ? 2 : 1;

  const exhaustedBlocked = info.matrix19.filter(
    (n) => (info.activeConsecStreak.get(n) || 0) >= 6
  );

  const passesRhythm8AndExhaustion = (n: number) =>
    (info.freq8.get(n) || 0) >= 4 &&
    (info.streakAbsent.get(n) || 0) <= 2 &&
    (info.activeConsecStreak.get(n) || 0) < 6;

  const last20 = chronological.slice(-20);
  const crossPairScore = new Map<number, number>();
  for (const n of info.matrix19) {
    let pairHits = 0;
    for (const m of info.matrix19) {
      if (m === n || getRow(m) === getRow(n)) continue;
      const coOccurs = last20.filter((d) => d.numbers.includes(n) && d.numbers.includes(m)).length;
      if (coOccurs >= 9) pairHits += coOccurs - 8;
    }
    crossPairScore.set(n, pairHits);
  }

  const approvedRhythm8 = [...info.matrix19]
    .filter(passesRhythm8AndExhaustion)
    .sort((a, b) => {
      const streakA = info.activeConsecStreak.get(a) || 0;
      const streakB = info.activeConsecStreak.get(b) || 0;
      const youngA = streakA === 2 || streakA === 3 ? 1 : 0;
      const youngB = streakB === 2 || streakB === 3 ? 1 : 0;
      if (youngB !== youngA) return youngB - youngA;

      if (info.state === 'CACA') {
        const pairDiff = (crossPairScore.get(b) || 0) - (crossPairScore.get(a) || 0);
        if (pairDiff !== 0) return pairDiff;
      }

      const eiDiff = (info.eiNumbers.includes(b) ? 1 : 0) - (info.eiNumbers.includes(a) ? 1 : 0);
      if (eiDiff !== 0) return eiDiff;
      return (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b;
    });
  const isBolaoRotation = diversifyBolao && batchNumber > 1;
  const baseAnchors = info.state === 'CACA' ? 3 : 2;
  const anchorCount = isBolaoRotation
    ? Math.max(1, baseAnchors - 1)
    : Math.min(baseAnchors, approvedRhythm8.length);
  const rawAnchorCandidates = isBolaoRotation
    ? info.eiOrderedByHeat.slice(0, anchorCount).filter(passesRhythm8AndExhaustion)
    : approvedRhythm8.slice(0, anchorCount);

  const fixedAnchors = selectFixedWithCustomLineCap(
    rawAnchorCandidates,
    anchorCount,
    maxFixedPerLine
  );

  const remainingApproved = approvedRhythm8.filter((n) => !fixedAnchors.includes(n));
  const rotationPool = isBolaoRotation
    ? remainingApproved.slice(2, 7)
    : remainingApproved.slice(0, 6);

  const neededExtraFixed = Math.max(0, targetFixedCount - fixedAnchors.length);
  const weightedExtras = weightedPickFromItems(
    rotationPool.length >= neededExtraFixed ? rotationPool : remainingApproved,
    neededExtraFixed + 3,
    (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 2.5),
    rng
  );

  const fixedOrderedByPriority = selectFixedWithCustomLineCap(
    [...weightedExtras, ...remainingApproved],
    targetFixedCount,
    maxFixedPerLine,
    fixedAnchors
  );
  const fixedNumbers = [...fixedOrderedByPriority].sort((a, b) => a - b);
  const crossLayerCount = K >= 10 ? Math.max(1, Math.round(K * 0.3)) : 0;
  const firstAnchor = fixedOrderedByPriority.at(0);
  const secondFixed = fixedOrderedByPriority.at(1);
  const bestReplacementVar = info.matrixRankedDesc.find(
    (n) =>
      !fixedOrderedByPriority.includes(n) &&
      (typeof firstAnchor !== 'number' || getRow(n) !== getRow(firstAnchor))
  );

  const crossRotatedFixed = fixedOrderedByPriority
    .filter((n) => n !== secondFixed)
    .concat(typeof bestReplacementVar === 'number' ? Array.of(bestReplacementVar) : [])
    .sort((a, b) => a - b);

  const escapeCount = K >= 8 && fixedOrderedByPriority.length >= 3 ? Math.max(1, Math.round(K * 0.2)) : 0;
  const escapeFixedNumbers = fixedOrderedByPriority
    .slice(0, fixedOrderedByPriority.length - 1)
    .sort((a, b) => a - b);

  const ticketSpecs: TicketSpec[] = Array.from({ length: K }, (_, idx) => {
    const useCrossLayer = crossLayerCount > 0 && idx >= K - crossLayerCount;
    const useEscape = !useCrossLayer && escapeCount > 0 && idx < escapeCount;
    const activeMatrix = useCrossLayer ? mirroredMatrix19 : info.matrix19;
    const baseFixedList = useCrossLayer
      ? crossRotatedFixed
      : useEscape
      ? escapeFixedNumbers
      : fixedNumbers;
    return {
      pool: activeMatrix,
      fixed: baseFixedList.filter((f) => activeMatrix.includes(f)),
    };
  });

  const valveSpecs: TicketSpec[] = Array.from({ length: K }, (_, idx) => {
    const useCrossLayer = crossLayerCount > 0 && idx >= K - crossLayerCount;
    const activeMatrix = useCrossLayer ? mirroredMatrix19 : info.matrix19;
    return {
      pool: activeMatrix,
      fixed: escapeFixedNumbers.filter((f) => activeMatrix.includes(f)),
    };
  });
  const variaveisCount = info.matrix19.length - fixedNumbers.length;
  const vagasPorBilhete = size - fixedNumbers.length;
  const mediaExata = Math.ceil((K * vagasPorBilhete) / Math.max(1, variaveisCount));
  const maxAparicoesVariavel = K > 1 ? Math.min(K - 1, mediaExata + 1) : 1;

  const { tickets, variableFrequency } = executeGreedySetCover({
    ticketSpecs,
    allPoolNumbers: expandedAllPool,
    valveSpecs,
    ticketSize: size,
    explicitMaxVarCap: maxAparicoesVariavel,
    lastSet: info.lastSet,
    state: info.state,
    scoreMap: info.scoreMap,
    rng,
  });

  return {
    analysis: {
      state: info.state,
      stateReason: info.stateReason,
      targetContestNumber: info.targetContestNumber,
      eiNumbers: info.eiNumbers,
      excluded6: info.excluded6,
      matrix19: info.matrix19,
      fixedNumbers,
      convergenceIndex: info.convergenceIndex,
      batchNumber,
      diversifyBolao,
      bankrollSensor,
      exhaustedBlocked,
      auditSummary: {
        regime: info.state,
        matrizAtiva: info.matrix19,
        excluidas: info.excluded6,
        fixasAplicadas: fixedNumbers,
        exauridasBloqueadas: exhaustedBlocked,
        minDeltaEncontrado: computeMinDelta(tickets),
      },
      variableFrequency,
    },
    tickets,
  };
}
export function runCustomLabEngine(
  rawDraws: HistoricalDraw[],
  options: CustomLabOptions
): EngineOutput {
  const chronological = sortChronological(rawDraws);
  if (chronological.length < 2) {
    throw new Error('São necessários pelo menos 2 concursos cadastrados.');
  }

  const rng = createStochasticRng();
  const info = buildControlledPools(chronological, rng);
  const bankrollSensor = computeBankrollSensor(chronological, 'CUSTOM');
  const matrixSize = Math.max(17, Math.min(25, options.matrixSize || 19));
  const fixedCount = Math.max(0, Math.min(10, options.fixedCount || 0));
  const K = Math.max(1, Math.min(100, options.ticketCount || 5));
  const size = Math.max(15, Math.min(20, options.ticketSize || 15));
  const diversifyBolao = Boolean(options.diversifyBolao);
  const batchNumber = Math.max(1, Number(options.batchNumber || 1));

  const all25 = Array.from({ length: 25 }, (_, i) => i + 1);
  const eiSet = new Set(info.eiNumbers);
  const othersRanked = all25
    .filter((n) => !eiSet.has(n))
    .sort((a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b);

  const matrix = [...info.eiNumbers, ...othersRanked.slice(0, matrixSize - 3)].sort((a, b) => a - b);
  const matrixSet = new Set(matrix);
  const excluded = all25.filter((n) => !matrixSet.has(n));

  const rankedMatrix = [...matrix].sort(
    (a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b
  );
  const anchorFixed = selectFixedWithCustomLineCap(rankedMatrix, Math.min(3, fixedCount), 2);
  const rotationPool = rankedMatrix.filter((n) => !anchorFixed.includes(n)).slice(0, 6);
  const extraFixed = weightedPickFromItems(
    rotationPool,
    Math.max(0, fixedCount - anchorFixed.length) + 2,
    (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 2.5),
    rng
  );
  const fixedNumbers = selectFixedWithCustomLineCap(
    [...extraFixed, ...rankedMatrix],
    fixedCount,
    2,
    anchorFixed
  ).sort((a, b) => a - b);

  const ticketSpecs: TicketSpec[] = Array.from({ length: K }, () => ({
    pool: matrix,
    fixed: fixedNumbers,
  }));

  const variaveisCount = matrix.length - fixedNumbers.length;
  const vagasPorBilhete = size - fixedNumbers.length;
  const mediaExata = Math.ceil((K * vagasPorBilhete) / Math.max(1, variaveisCount));
  const maxAparicoesVariavel = K > 1 ? Math.min(K - 1, mediaExata + 1) : 1;

  const { tickets, variableFrequency } = executeGreedySetCover({
    ticketSpecs,
    allPoolNumbers: matrix,
    valveSpecs: ticketSpecs,
    ticketSize: size,
    explicitMaxVarCap: maxAparicoesVariavel,
    lastSet: info.lastSet,
    state: 'CUSTOM',
    scoreMap: info.scoreMap,
    rng,
  });

  return {
    analysis: {
      state: 'CUSTOM',
      stateReason: `Laboratório Autoral (${matrixSize} dezenas na matriz, ${fixedCount} fixas).`,
      targetContestNumber: info.targetContestNumber,
      eiNumbers: info.eiNumbers,
      excluded6: excluded,
      matrix19: matrix,
      fixedNumbers,
      convergenceIndex: info.convergenceIndex,
      batchNumber,
      diversifyBolao,
      bankrollSensor,
      auditSummary: {
        regime: 'CUSTOM',
        matrizAtiva: matrix,
        excluidas: excluded,
        fixasAplicadas: fixedNumbers,
        exauridasBloqueadas: [],
        minDeltaEncontrado: computeMinDelta(tickets),
      },
      variableFrequency,
    },
    tickets,
  };
}

export function runBlindBacktest10(
  rawDraws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure' = 'v4_1_elastic_full',
  ticketsPerContest = 10
): {
  summary: {
    testedContests: number;
    avgMatrixHits: number;
    totalPrizeTickets: number;
    tickets14Or15: number;
  };
  rounds: BacktestContestResult[];
} {
  const chronological = sortChronological(rawDraws);
  if (chronological.length < 13) {
    throw new Error('São necessários pelo menos 13 concursos cadastrados para rodar o Backtest Cego de 10 rodadas.');
  }

  const rounds: BacktestContestResult[] = [];
  const startIdx = chronological.length - 10;

  for (let i = startIdx; i < chronological.length; i++) {
    const pastSlice = chronological.slice(0, i);
    const actualDraw = chronological[i];
    const actualSet = new Set(actualDraw.numbers);

    const sim = runV41Engine(pastSlice, mode, ticketsPerContest, 15, false, 1);
    const matrixHits = sim.analysis.matrix19.filter((n) => actualSet.has(n)).length;

    let bestTicketHits = 0;
    let t11 = 0;
    let t12 = 0;
    let t13 = 0;
    let t14 = 0;
    let t15 = 0;

    for (const t of sim.tickets) {
      const h = t.filter((n) => actualSet.has(n)).length;
      if (h > bestTicketHits) bestTicketHits = h;
      if (h === 11) t11++;
      else if (h === 12) t12++;
      else if (h === 13) t13++;
      else if (h === 14) t14++;
      else if (h === 15) t15++;
    }

    rounds.push({
      contestNumber: actualDraw.contest_number,
      state: sim.analysis.state === 'CACA' ? 'CACA' : 'CRUZEIRO',
      matrixHits,
      bestTicketHits,
      tickets11: t11,
      tickets12: t12,
      tickets13: t13,
      tickets14: t14,
      tickets15: t15,
    });
  }

  const avgMatrixHits = Number(
    (rounds.reduce((acc, r) => acc + r.matrixHits, 0) / rounds.length).toFixed(2)
  );
  const totalPrizeTickets = rounds.reduce(
    (acc, r) => acc + r.tickets11 + r.tickets12 + r.tickets13 + r.tickets14 + r.tickets15,
    0
  );
  const tickets14Or15 = rounds.reduce((acc, r) => acc + r.tickets14 + r.tickets15, 0);

  return {
    summary: {
      testedContests: rounds.length,
      avgMatrixHits,
      totalPrizeTickets,
      tickets14Or15,
    },
    rounds: rounds.reverse(),
  };
}
