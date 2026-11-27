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
    variableFrequency?: Record<string, number>;
  };
  tickets: number[][];
}

const FRAME_SET = new Set(
  Array.of(1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25)
);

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

function sortChronological(rawDraws: HistoricalDraw[]): HistoricalDraw[] {
  return [...rawDraws]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .map((d) => ({
      contest_number: Number(d.contest_number),
      numbers: Array.from(new Set(d.numbers.map(Number))).sort((a, b) => a - b),
    }))
    .sort((a, b) => a.contest_number - b.contest_number);
}

function analyzeControlledPools(chronological: HistoricalDraw[], rng: () => number) {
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

  for (let n = 1; n <= 25; n++) {
    freq4.set(n, last4.filter((d) => d.numbers.includes(n)).length);
    freq8.set(n, last8.filter((d) => d.numbers.includes(n)).length);

    let jejum = 0;
    for (let i = chronological.length - 1; i >= 0; i--) {
      if (!chronological[i].numbers.includes(n)) jejum++;
      else break;
    }
    streakAbsent.set(n, jejum);
  }

  // Entropia Espacial (Psi) determinística
  const rowHitsLast: number[] = Array(5).fill(0);
  const colHitsLast: number[] = Array(5).fill(0);
  for (const n of lastDraw.numbers) {
    rowHitsLast[getRow(n)]++;
    colHitsLast[getCol(n)]++;
  }

  const scoreMap = new Map<number, number>();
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

    if (isAbsent) {
      const leftAbsent = n > 1 && getRow(n - 1) === getRow(n) && !lastSet.has(n - 1);
      const rightAbsent = n < 25 && getRow(n + 1) === getRow(n) && !lastSet.has(n + 1);
      if (leftAbsent || rightAbsent) score += 1.0;
    }

    scoreMap.set(n, Number(score.toFixed(2)));
  }

  const all25 = Array.from({ length: 25 }, (_, i) => i + 1);

  // 1. POOL ei (3 Vagas: 2 Âncoras Rígidas + 3ª Vaga em Rotação Estreita dentre 3 candidatas)
  const thermalRanked = [...all25].sort((a, b) => {
    const f4Diff = (freq4.get(b) || 0) - (freq4.get(a) || 0);
    if (f4Diff !== 0) return f4Diff;
    const inLastDiff = (lastSet.has(b) ? 1 : 0) - (lastSet.has(a) ? 1 : 0);
    if (inLastDiff !== 0) return inLastDiff;
    const f8Diff = (freq8.get(b) || 0) - (freq8.get(a) || 0);
    if (f8Diff !== 0) return f8Diff;
    return (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0);
  });

  const eiAnchors = thermalRanked.slice(0, 2);
  let thirdPool: number[] = [];
  if (state === 'CACA') {
    thirdPool = thermalRanked.slice(2, 5);
  } else {
    const thirdThermal = thermalRanked.at(2);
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
  const eiOrderedByHeat = [...eiAnchors, ...pickedThirdEi];
  const eiNumbers = [...eiOrderedByHeat].sort((a, b) => a - b);
  const eiSet = new Set(eiNumbers);

  // Ranking global DESC pelo score Psi
  const rankedDescPsi = [...all25].sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );

  // 2. POOL DE EXCLUÍDAS (6 Vagas: 4 Âncoras Piores + 2 Vagas em Rotação Estreita dentre as 4 de borda inferior)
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

  const avgPsi =
    matrix19.reduce((acc, n) => acc + Math.max(0, scoreMap.get(n) || 0), 0) /
    Math.max(1, matrix19.length);
  const convergenceIndex = Math.max(76, Math.min(97, Math.round(78 + (avgPsi / 9.5) * 18)));

  return {
    state,
    stateReason,
    targetContestNumber: lastDraw.contest_number + 1,
    lastSet,
    eiNumbers,
    eiOrderedByHeat,
    excluded6,
    matrix19,
    scoreMap,
    freq8,
    streakAbsent,
    convergenceIndex,
  };
}

interface SetCoverRules {
  pool: number[];
  fixed: number[];
  ticketCount: number;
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

function passesStrictTopology(
  ticket: number[],
  lastSet: Set<number>,
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM',
  strictPhase: boolean
): boolean {
  // Máximo 4 consecutivas
  if (countConsecutivesMax(ticket) > 4) return false;

  const size = ticket.length;
  const scale = size / 15;

  // 2 a 4 dezenas em cada uma das 5 linhas horizontais (L1..L5)
  const rowCounts: number[] = Array(5).fill(0);
  const colCounts: number[] = Array(5).fill(0);
  for (const n of ticket) {
    rowCounts[getRow(n)]++;
    colCounts[getCol(n)]++;
  }
  const minRow = size === 15 ? 2 : Math.floor(2 * scale);
  const maxRow = size === 15 ? 4 : Math.ceil(4 * scale);
  if (rowCounts.some((v) => v < minRow || v > maxRow)) return false;

  // Paridade 7I/8P a 9I/6P
  const odd = ticket.filter((n) => n % 2 !== 0).length;
  if (size === 15 && (odd < 7 || odd > 9)) return false;

  // Moldura 9-11
  const frame = ticket.filter((n) => FRAME_SET.has(n)).length;
  const minFrame = Math.round(9 * scale);
  const maxFrame = Math.min(16, Math.round(11 * scale));
  if (frame < minFrame || frame > maxFrame) return false;

  // Soma 166-228
  const sum = ticket.reduce((acc, n) => acc + n, 0);
  const minSum = Math.round(166 * scale);
  const maxSum = Math.round(228 * scale);
  if (sum < minSum || sum > maxSum) return false;

  if (strictPhase && size === 15) {
    const rep = ticket.filter((n) => lastSet.has(n)).length;
    if (state === 'CACA' && rep !== 7 && rep !== 8) return false;
    if (state === 'CRUZEIRO' && rep !== 8 && rep !== 9) return false;
    if (colCounts.some((v) => v < 2 || v > 4)) return false;
  }

  return true;
}

function generateValidatedUniverse(
  pool: number[],
  fixed: number[],
  ticketSize: number,
  lastSet: Set<number>,
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM',
  scoreMap: Map<number, number>,
  rng: () => number,
  targetPoolSize = 600
): number[][] {
  const fixedSet = new Set(fixed);
  const variables = pool.filter((n) => !fixedSet.has(n));
  const needed = ticketSize - fixed.length;
  if (needed < 0 || variables.length < needed) return [];

  const validTickets: number[][] = [];
  const seenKeys = new Set<string>();

  // Amostragem ponderada pelo score Psi para coletar até 600 candidatos topológicos
  for (let attempt = 0; attempt < 22000 && validTickets.length < targetPoolSize; attempt++) {
    const strictPhase = attempt < 15000;
    const pickedVars = weightedPickFromItems(
      variables,
      needed,
      (n) => Math.max(0.5, (scoreMap.get(n) || 0) + 3.5),
      rng
    );
    const full = [...fixed, ...pickedVars].sort((a, b) => a - b);
    const key = full.join(',');
    if (seenKeys.has(key)) continue;

    if (!passesStrictTopology(full, lastSet, state, strictPhase)) continue;

    seenKeys.add(key);
    validTickets.push(full);
  }

  // Fallback garantindo que mesmo em cenários muito restritos tenhamos candidatos válidos
  if (validTickets.length < 30) {
    for (let attempt = 0; attempt < 10000 && validTickets.length < 150; attempt++) {
      const pickedVars = weightedPickFromItems(variables, needed, () => 1, rng);
      const full = [...fixed, ...pickedVars].sort((a, b) => a - b);
      const key = full.join(',');
      if (seenKeys.has(key)) continue;
      if (countConsecutivesMax(full) > 4) continue;
      seenKeys.add(key);
      validTickets.push(full);
    }
  }

  return validTickets;
}

function buildGreedySetCoverTickets(rules: SetCoverRules): {
  tickets: number[][];
  variableFrequency: Record<string, number>;
} {
  const {
    pool,
    fixed,
    ticketCount,
    ticketSize,
    explicitMaxVarCap,
    maxVarRatio = 0.85,
    lastSet,
    state,
    scoreMap,
    leaderSet,
    targetLeadersPerTicket,
    rng,
  } = rules;

  const fixedSet = new Set(fixed);
  const variables = pool.filter((n) => !fixedSet.has(n));
  const universe = generateValidatedUniverse(
    pool,
    fixed,
    ticketSize,
    lastSet,
    state,
    scoreMap,
    rng,
    600
  );

  const baseVarCap =
    typeof explicitMaxVarCap === 'number'
      ? explicitMaxVarCap
      : Math.max(1, Math.ceil(maxVarRatio * ticketCount));

  const usage = new Map<number, number>();
  for (const n of pool) usage.set(n, 0);

  const pairCoverage = new Map<string, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>();

  const preferredDelta = ticketCount > 12 ? 2 : 3;

  function scoreCandidateCoverage(ticket: number[]): number {
    const varsInTicket = ticket.filter((n) => !fixedSet.has(n));
    let pairScore = 0;
    for (let i = 0; i < varsInTicket.length; i++) {
      for (let j = i + 1; j < varsInTicket.length; j++) {
        const pairKey = `${varsInTicket[i]}-${varsInTicket[j]}`;
        const timesCovered = pairCoverage.get(pairKey) || 0;
        pairScore += 1 / (1 + timesCovered);
      }
    }

    let balanceBonus = 0;
    for (const v of varsInTicket) {
      const used = usage.get(v) || 0;
      balanceBonus += 1 / (1 + used);
    }

    return pairScore + balanceBonus * 1.8;
  }

  for (let i = 0; i < ticketCount; i++) {
    const desiredLeaders = targetLeadersPerTicket?.[i];
    let bestCandidate: number[] | null = null;
    let bestScore = -1;

    const deltaSteps = Array.of(preferredDelta, 2, 1).filter(
      (d, idx, arr) => arr.indexOf(d) === idx
    );

    for (const minDelta of deltaSteps) {
      const cap = minDelta === preferredDelta ? baseVarCap : Math.min(ticketCount - 1, baseVarCap + 1);

      for (const cand of universe) {
        const key = cand.join(',');
        if (selectedKeys.has(key)) continue;

        if (minDelta >= 2) {
          const exceedsCap = cand.some(
            (n) => !fixedSet.has(n) && (usage.get(n) || 0) >= cap
          );
          if (exceedsCap) continue;
        }

        if (selected.some((prev) => hammingDistance(prev, cand) < minDelta)) continue;

        let leaderBonus = 0;
        if (leaderSet && typeof desiredLeaders === 'number' && ticketSize === 15) {
          const leadersCount = cand.filter((n) => leaderSet.has(n)).length;
          if (leadersCount === desiredLeaders) leaderBonus = 3.5;
        }

        const totalCovScore = scoreCandidateCoverage(cand) + leaderBonus;
        if (totalCovScore > bestScore) {
          bestScore = totalCovScore;
          bestCandidate = cand;
        }
      }

      if (bestCandidate) break;
    }

    if (bestCandidate) {
      selectedKeys.add(bestCandidate.join(','));
      selected.push(bestCandidate);

      for (const n of bestCandidate) {
        usage.set(n, (usage.get(n) || 0) + 1);
      }

      const varsInBest = bestCandidate.filter((n) => !fixedSet.has(n));
      for (let a = 0; a < varsInBest.length; a++) {
        for (let b = a + 1; b < varsInBest.length; b++) {
          const pairKey = `${varsInBest[a]}-${varsInBest[b]}`;
          pairCoverage.set(pairKey, (pairCoverage.get(pairKey) || 0) + 1);
        }
      }
    }
  }

  const variableFrequency: Record<string, number> = {};
  for (const n of pool) {
    const label = String(n).padStart(2, '0');
    variableFrequency[label] = usage.get(n) || 0;
  }

  return { tickets: selected, variableFrequency };
}

export function runV41Engine(
  rawDraws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure',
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
  const info = analyzeControlledPools(chronological, rng);
  const K = Math.max(1, Math.min(100, ticketCount));
  const size = Math.max(15, Math.min(20, ticketSize));

  if (mode === 'v4_1_pure') {
    const eiSet = new Set(info.eiNumbers);
    const nonEiRanked = [...info.matrix19]
      .filter((n) => !eiSet.has(n))
      .sort((a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b);

    // 4 Líderes Âncoras + 2 Líderes rotacionados dentre as próximas 4 melhores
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

    const { tickets, variableFrequency } = buildGreedySetCoverTickets({
      pool: info.matrix19,
      fixed: [],
      ticketCount: K,
      ticketSize: size,
      maxVarRatio: 0.85,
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
        variableFrequency,
      },
      tickets,
    };
  }

  const targetFixedCount = info.state === 'CACA' ? 6 : 5;
  const passesRhythm8 = (n: number) =>
    (info.freq8.get(n) || 0) >= 4 && (info.streakAbsent.get(n) || 0) <= 2;

  // Todas as candidatas aprovadas no Filtro de Ritmo de 8 Jogos ordenadas por score Psi DESC
  const approvedRhythm8 = [...info.matrix19]
    .filter(passesRhythm8)
    .sort((a, b) => {
      const eiDiff = (info.eiNumbers.includes(b) ? 1 : 0) - (info.eiNumbers.includes(a) ? 1 : 0);
      if (eiDiff !== 0) return eiDiff;
      const absDiff = (!info.lastSet.has(b) ? 1 : 0) - (!info.lastSet.has(a) ? 1 : 0);
      if (absDiff !== 0) return absDiff;
      return (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b;
    });

  // Se Diversificar Bolão ativo a partir do Lote #2, ancora apenas as 2 térmicas ei e rotaciona o restante
  const isBolaoRotation = diversifyBolao && batchNumber > 1;
  const anchorCount = isBolaoRotation ? 2 : Math.min(3, approvedRhythm8.length);
  const fixedAnchors = isBolaoRotation
    ? info.eiOrderedByHeat.slice(0, 2).filter(passesRhythm8)
    : approvedRhythm8.slice(0, anchorCount);

  const remainingApproved = approvedRhythm8.filter((n) => !fixedAnchors.includes(n));
  const rotationPool = isBolaoRotation
    ? remainingApproved.slice(2, 7)
    : remainingApproved.slice(0, 5);

  const neededExtraFixed = Math.max(0, targetFixedCount - fixedAnchors.length);
  const pickedExtraFixed = weightedPickFromItems(
    rotationPool.length >= neededExtraFixed ? rotationPool : remainingApproved,
    neededExtraFixed,
    (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 2.5),
    rng
  );

  const fixedNumbers = [...fixedAnchors, ...pickedExtraFixed].sort((a, b) => a - b);

  const variaveisCount = info.matrix19.length - fixedNumbers.length;
  const vagasPorBilhete = size - fixedNumbers.length;
  const mediaExata = Math.ceil((K * vagasPorBilhete) / Math.max(1, variaveisCount));
  const maxAparicoesVariavel = K > 1 ? Math.min(K - 1, mediaExata + 1) : 1;

  const { tickets, variableFrequency } = buildGreedySetCoverTickets({
    pool: info.matrix19,
    fixed: fixedNumbers,
    ticketCount: K,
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
  const info = analyzeControlledPools(chronological, rng);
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
  const anchorFixed = rankedMatrix.slice(0, Math.min(3, fixedCount));
  const rotationPool = rankedMatrix.slice(anchorFixed.length, anchorFixed.length + 5);
  const extraFixed = weightedPickFromItems(
    rotationPool,
    Math.max(0, fixedCount - anchorFixed.length),
    (n) => Math.max(0.5, (info.scoreMap.get(n) || 0) + 2.5),
    rng
  );
  const fixedNumbers = [...anchorFixed, ...extraFixed].sort((a, b) => a - b);

  const variaveisCount = matrix.length - fixedNumbers.length;
  const vagasPorBilhete = size - fixedNumbers.length;
  const mediaExata = Math.ceil((K * vagasPorBilhete) / Math.max(1, variaveisCount));
  const maxAparicoesVariavel = K > 1 ? Math.min(K - 1, mediaExata + 1) : 1;

  const { tickets, variableFrequency } = buildGreedySetCoverTickets({
    pool: matrix,
    fixed: fixedNumbers,
    ticketCount: K,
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
      variableFrequency,
    },
    tickets,
  };
}
