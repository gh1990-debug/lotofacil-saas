export interface HistoricalDraw {
  contest_number: number;
  numbers: number[];
}

export interface CustomLabOptions {
  matrixSize: number;
  fixedCount: number;
  ticketCount: number;
  ticketSize?: number;
  batchIndex?: number;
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
    batchNumber?: number;
    totalValidUniverse?: number;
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

function computeStructuralScore(ticket: number[], scoreMap: Map<number, number>): number {
  const rowCounts: number[] = Array(5).fill(0);
  const colCounts: number[] = Array(5).fill(0);
  let psiSum = 0;
  for (const n of ticket) {
    rowCounts[getRow(n)]++;
    colCounts[getCol(n)]++;
    psiSum += scoreMap.get(n) || 0;
  }
  const ideal = ticket.length / 5;
  let variance = 0;
  for (let i = 0; i < 5; i++) {
    variance += Math.abs(rowCounts[i] - ideal) + Math.abs(colCounts[i] - ideal);
  }
  return Number((psiSum - variance * 2.5).toFixed(4));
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

function analyzeHistoricalState(chronological: HistoricalDraw[]) {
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
      ? `Compressão ativa (${lastRepeated} repetidas / ${lastAbsentReturned} ausentes retornaram no #${lastDraw.contest_number} vs #${prevDraw.contest_number}).`
      : `Fluxo de descarga (${lastAbsentReturned} ausentes retornaram / ${lastRepeated} repetidas no #${lastDraw.contest_number}).`;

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

  const all25 = Array.from({ length: 25 }, (_, i) => i + 1);
  let eiNumbers: number[] = [];

  if (state === 'CACA') {
    eiNumbers = [...all25]
      .sort((a, b) => {
        const diff4 = (freq4.get(b) || 0) - (freq4.get(a) || 0);
        if (diff4 !== 0) return diff4;
        const inLastDiff = (lastSet.has(b) ? 1 : 0) - (lastSet.has(a) ? 1 : 0);
        if (inLastDiff !== 0) return inLastDiff;
        const diff8 = (freq8.get(b) || 0) - (freq8.get(a) || 0);
        if (diff8 !== 0) return diff8;
        return a - b;
      })
      .slice(0, 3);
  } else {
    const top2 = [...all25]
      .sort((a, b) => {
        const diff4 = (freq4.get(b) || 0) - (freq4.get(a) || 0);
        if (diff4 !== 0) return diff4;
        const diff8 = (freq8.get(b) || 0) - (freq8.get(a) || 0);
        if (diff8 !== 0) return diff8;
        return a - b;
      })
      .slice(0, 2);

    const inertiaCandidates = all25.filter(
      (n) => !top2.includes(n) && (freq4.get(n) || 0) === 2 && lastSet.has(n)
    );
    const fallbackCandidates = all25.filter((n) => !top2.includes(n));
    const sortedThird = (inertiaCandidates.length > 0 ? inertiaCandidates : fallbackCandidates).sort(
      (a, b) => (freq8.get(b) || 0) - (freq8.get(a) || 0) || a - b
    );
    const thirdEi = sortedThird.at(0)!;

    eiNumbers = [...top2, thirdEi];
  }
  eiNumbers.sort((a, b) => a - b);
  const eiSet = new Set(eiNumbers);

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

  const rankedDesc = [...all25].sort((a, b) => {
    const diff = (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0);
    if (diff !== 0) return diff;
    return a - b;
  });

  let excluded6: number[] = [];
  if (state === 'CACA') {
    const presentNonEiAsc = rankedDesc
      .filter((n) => lastSet.has(n) && !eiSet.has(n))
      .reverse();
    excluded6 = presentNonEiAsc.slice(0, 6);
  } else {
    const nonEiAsc = rankedDesc.filter((n) => !eiSet.has(n)).reverse();
    excluded6 = nonEiAsc.slice(0, 6);
  }
  excluded6.sort((a, b) => a - b);
  const excludedSet = new Set(excluded6);

  const matrix19 = all25.filter((n) => !excludedSet.has(n));
  const hasVacuumCorridor = rowHitsLast.some((h) => h === 0) || colHitsLast.some((h) => h === 0);

  return {
    state,
    stateReason,
    targetContestNumber: lastDraw.contest_number + 1,
    lastSet,
    eiNumbers,
    excluded6,
    matrix19,
    scoreMap,
    freq8,
    streakAbsent,
    hasVacuumCorridor,
  };
}

function generateFullRankedUniverse(
  pool: number[],
  fixed: number[],
  ticketSize: number,
  lastSet: Set<number>,
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM',
  allowFiveConsec: boolean,
  scoreMap: Map<number, number>,
  maxUniverse = 25000
): number[][] {
  const fixedSet = new Set(fixed);
  const variables = pool.filter((n) => !fixedSet.has(n));
  const needed = ticketSize - fixed.length;
  if (needed < 0 || variables.length < needed) return [];

  const scale = ticketSize / 15;
  const minSum = Math.round(166 * scale);
  const maxSum = Math.round(228 * scale);
  const minFrame = Math.round(9 * scale);
  const maxFrame = Math.min(16, Math.round(11 * scale));
  const maxRunAllowed = allowFiveConsec ? 5 : 4;

  const candidates: Array<{ ticket: number[]; balance: number }> = [];
  const current: number[] = [];

  function backtrack(startIdx: number) {
    if (candidates.length >= maxUniverse) return;
    if (current.length === needed) {
      const full = [...fixed, ...current].sort((a, b) => a - b);

      if (ticketSize === 15) {
        const rep = full.filter((n) => lastSet.has(n)).length;
        if (state === 'CACA' && rep !== 7 && rep !== 8) return;
        if (state === 'CRUZEIRO' && rep !== 8 && rep !== 9) return;
      }

      const odd = full.filter((n) => n % 2 !== 0).length;
      if (ticketSize === 15 && (odd < 7 || odd > 9)) return;

      const frame = full.filter((n) => FRAME_SET.has(n)).length;
      if (frame < minFrame || frame > maxFrame) return;

      const sum = full.reduce((acc, n) => acc + n, 0);
      if (sum < minSum || sum > maxSum) return;

      if (countConsecutivesMax(full) > maxRunAllowed) return;

      if (ticketSize === 15) {
        const r: number[] = Array(5).fill(0);
        const c: number[] = Array(5).fill(0);
        for (const n of full) {
          r[getRow(n)]++;
          c[getCol(n)]++;
        }
        if (r.some((v) => v < 2 || v > 4) || c.some((v) => v < 2 || v > 4)) return;
      }

      candidates.push({
        ticket: full,
        balance: computeStructuralScore(full, scoreMap),
      });
      return;
    }

    for (let i = startIdx; i <= variables.length - (needed - current.length); i++) {
      current.push(variables[i]);
      backtrack(i + 1);
      current.pop();
    }
  }

  backtrack(0);

  return candidates
    .sort((a, b) => b.balance - a.balance)
    .map((c) => c.ticket);
}

// Extrai o lote sequencial determinístico (Lote 0 = topo do ranking, Lote 1 = próximos melhores não repetidos, etc.)
function extractBatchFromRankedUniverse(
  rankedUniverse: number[][],
  count: number,
  batchIndex: number,
  fixedSet: Set<number>,
  maxAppearances: number,
  strictDelta = 3
): number[][] {
  if (rankedUniverse.length === 0) return [];
  const totalBatches = Math.max(1, Math.floor(rankedUniverse.length / count));
  const targetBatch = Math.max(0, batchIndex) % totalBatches;

  const globallyConsumed = new Set<string>();
  let currentBatchResult: number[][] = [];

  for (let b = 0; b <= targetBatch; b++) {
    const batch: number[][] = [];
    const usage = new Map<number, number>();
    const deltaLevels = Array.of(strictDelta, 2, 1);

    for (const minDelta of deltaLevels) {
      if (batch.length >= count) break;
      const enforceCap = minDelta >= 2;

      for (const cand of rankedUniverse) {
        if (batch.length >= count) break;
        const key = cand.join(',');
        if (globallyConsumed.has(key)) continue;

        if (enforceCap) {
          const exceedsCap = cand.some(
            (n) => !fixedSet.has(n) && (usage.get(n) || 0) >= maxAppearances
          );
          if (exceedsCap) continue;
        }

        const tooClose = batch.some((s) => hammingDistance(s, cand) < minDelta);
        if (tooClose) continue;

        globallyConsumed.add(key);
        batch.push(cand);
        for (const n of cand) {
          usage.set(n, (usage.get(n) || 0) + 1);
        }
      }
    }

    currentBatchResult = batch;
    if (globallyConsumed.size >= rankedUniverse.length) break;
  }

  return currentBatchResult;
}

export function runV41Engine(
  rawDraws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure',
  ticketCount = 10,
  ticketSize = 15,
  batchIndex = 0
): EngineOutput {
  const chronological = sortChronological(rawDraws);
  if (chronological.length < 2) {
    throw new Error('São necessários pelo menos 2 concursos cadastrados para rodar o motor.');
  }

  const info = analyzeHistoricalState(chronological);
  const K = Math.max(1, Math.min(100, ticketCount));
  const size = Math.max(15, Math.min(20, ticketSize));

  if (mode === 'v4_1_pure') {
    const eiSet = new Set(info.eiNumbers);
    const nonEiRanked = [...info.matrix19]
      .filter((n) => !eiSet.has(n))
      .sort((a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b);

    const leaders = [...info.eiNumbers, ...nonEiRanked.slice(0, 6)].sort((a, b) => a - b);
    const leaderSet = new Set(leaders);
    const satellites = info.matrix19.filter((n) => !leaderSet.has(n)).sort((a, b) => a - b);

    const allCandidates = generateFullRankedUniverse(
      info.matrix19,
      [],
      size,
      info.lastSet,
      info.state,
      false,
      info.scoreMap,
      25000
    );

    const attackTarget = Math.round(K * 0.7);
    const defenseTarget = K - attackTarget;

    const attackCandidates =
      size === 15
        ? allCandidates.filter((t) => t.filter((n) => leaderSet.has(n)).length === 8)
        : allCandidates;
    const defenseCandidates =
      size === 15
        ? allCandidates.filter((t) => t.filter((n) => leaderSet.has(n)).length === 6)
        : allCandidates;

    const maxCap = Math.max(1, Math.ceil(0.85 * K));
    const attackTickets = extractBatchFromRankedUniverse(
      attackCandidates.length > 0 ? attackCandidates : allCandidates,
      attackTarget,
      batchIndex,
      new Set(),
      maxCap,
      3
    );
    const defenseTickets = extractBatchFromRankedUniverse(
      defenseCandidates.length > 0 ? defenseCandidates : allCandidates,
      defenseTarget,
      batchIndex,
      new Set(),
      maxCap,
      3
    );

    const combined = [...attackTickets, ...defenseTickets];
    if (combined.length < K) {
      const extra = extractBatchFromRankedUniverse(allCandidates, K, batchIndex, new Set(), maxCap, 3);
      for (const t of extra) {
        if (combined.length >= K) break;
        if (!combined.some((c) => c.join(',') === t.join(','))) combined.push(t);
      }
    }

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
        batchNumber: batchIndex + 1,
        totalValidUniverse: allCandidates.length,
      },
      tickets: combined.slice(0, K),
    };
  }

  const targetFixedCount = info.state === 'CACA' ? 6 : 5;
  const passesRhythm8 = (n: number) =>
    (info.freq8.get(n) || 0) >= 4 && (info.streakAbsent.get(n) || 0) <= 2;

  const fixedEi = info.eiNumbers.filter(passesRhythm8);
  const fixedSet = new Set(fixedEi);

  const absentRanked = [...info.matrix19]
    .filter((n) => !fixedSet.has(n) && !info.lastSet.has(n) && passesRhythm8(n))
    .sort((a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b);

  for (const n of absentRanked) {
    if (fixedSet.size >= targetFixedCount) break;
    fixedSet.add(n);
  }

  if (fixedSet.size < targetFixedCount) {
    const remainingApproved = [...info.matrix19]
      .filter((n) => !fixedSet.has(n) && passesRhythm8(n))
      .sort((a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b);
    for (const n of remainingApproved) {
      if (fixedSet.size >= targetFixedCount) break;
      fixedSet.add(n);
    }
  }

  const fixedNumbers = Array.from(fixedSet).sort((a, b) => a - b);
  const candidates = generateFullRankedUniverse(
    info.matrix19,
    fixedNumbers,
    size,
    info.lastSet,
    info.state,
    info.hasVacuumCorridor,
    info.scoreMap,
    25000
  );

  const maxCap = Math.max(1, Math.ceil(0.8 * K));
  const tickets = extractBatchFromRankedUniverse(candidates, K, batchIndex, fixedSet, maxCap, 3);

  return {
    analysis: {
      state: info.state,
      stateReason: info.stateReason,
      targetContestNumber: info.targetContestNumber,
      eiNumbers: info.eiNumbers,
      excluded6: info.excluded6,
      matrix19: info.matrix19,
      fixedNumbers,
      batchNumber: batchIndex + 1,
      totalValidUniverse: candidates.length,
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

  const info = analyzeHistoricalState(chronological);
  const matrixSize = Math.max(17, Math.min(25, options.matrixSize || 19));
  const fixedCount = Math.max(0, Math.min(10, options.fixedCount || 0));
  const K = Math.max(1, Math.min(100, options.ticketCount || 5));
  const size = Math.max(15, Math.min(20, options.ticketSize || 15));
  const batchIndex = Number(options.batchIndex || 0);

  const all25 = Array.from({ length: 25 }, (_, i) => i + 1);
  const eiSet = new Set(info.eiNumbers);
  const othersDesc = all25
    .filter((n) => !eiSet.has(n))
    .sort((a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b);

  const matrix = [...info.eiNumbers, ...othersDesc.slice(0, matrixSize - 3)].sort((a, b) => a - b);
  const matrixSet = new Set(matrix);
  const excluded = all25.filter((n) => !matrixSet.has(n));

  const fixedCandidates = [...matrix].sort(
    (a, b) => (info.scoreMap.get(b) || 0) - (info.scoreMap.get(a) || 0) || a - b
  );
  const fixedNumbers = fixedCandidates.slice(0, fixedCount).sort((a, b) => a - b);

  const candidates = generateFullRankedUniverse(
    matrix,
    fixedNumbers,
    size,
    info.lastSet,
    'CUSTOM',
    false,
    info.scoreMap,
    25000
  );

  const maxCap = Math.max(1, Math.ceil(0.85 * K));
  const tickets = extractBatchFromRankedUniverse(candidates, K, batchIndex, new Set(fixedNumbers), maxCap, 3);

  return {
    analysis: {
      state: 'CUSTOM',
      stateReason: `Laboratório Autoral (${matrixSize} dezenas na matriz, ${fixedCount} fixas).`,
      targetContestNumber: info.targetContestNumber,
      eiNumbers: info.eiNumbers,
      excluded6: excluded,
      matrix19: matrix,
      fixedNumbers,
      batchNumber: batchIndex + 1,
      totalValidUniverse: candidates.length,
    },
    tickets,
  };
}
