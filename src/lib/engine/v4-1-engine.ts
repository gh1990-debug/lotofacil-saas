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

function sortChronological(rawDraws: HistoricalDraw[]): HistoricalDraw[] {
  return [...rawDraws]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .map((d) => ({
      contest_number: Number(d.contest_number),
      numbers: Array.from(new Set(d.numbers.map(Number))).sort((a, b) => a - b),
    }))
    .sort((a, b) => a.contest_number - b.contest_number);
}

function analyzeHistoricalState(chronological: HistoricalDraw[], rng: () => number) {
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
  const tieJitter = new Map<number, number>();

  for (let n = 1; n <= 25; n++) {
    freq4.set(n, last4.filter((d) => d.numbers.includes(n)).length);
    freq8.set(n, last8.filter((d) => d.numbers.includes(n)).length);
    tieJitter.set(n, (rng() - 0.5) * 2.3);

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
        const thermalA =
          (freq4.get(a) || 0) * 3.0 +
          (lastSet.has(a) ? 1.2 : 0) +
          (freq8.get(a) || 0) * 0.45 +
          (tieJitter.get(a) || 0);
        const thermalB =
          (freq4.get(b) || 0) * 3.0 +
          (lastSet.has(b) ? 1.2 : 0) +
          (freq8.get(b) || 0) * 0.45 +
          (tieJitter.get(b) || 0);
        return thermalB - thermalA;
      })
      .slice(0, 3);
  } else {
    const top2 = [...all25]
      .sort((a, b) => {
        const thermalA =
          (freq4.get(a) || 0) * 3.0 +
          (freq8.get(a) || 0) * 0.5 +
          (tieJitter.get(a) || 0);
        const thermalB =
          (freq4.get(b) || 0) * 3.0 +
          (freq8.get(b) || 0) * 0.5 +
          (tieJitter.get(b) || 0);
        return thermalB - thermalA;
      })
      .slice(0, 2);

    const inertiaCandidates = all25.filter(
      (n) => !top2.includes(n) && (freq4.get(n) || 0) === 2 && lastSet.has(n)
    );
    const fallbackCandidates = all25.filter((n) => !top2.includes(n));
    const sortedThird = (inertiaCandidates.length > 0 ? inertiaCandidates : fallbackCandidates).sort(
      (a, b) =>
        (freq8.get(b) || 0) * 0.6 +
        (tieJitter.get(b) || 0) -
        ((freq8.get(a) || 0) * 0.6 + (tieJitter.get(a) || 0))
    );
    const thirdEi = sortedThird.at(0)!;

    eiNumbers = [...top2, thirdEi];
  }
  const eiOrderedByHeat = [...eiNumbers];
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

  const effectiveScore = (n: number) =>
    (scoreMap.get(n) || 0) + (tieJitter.get(n) || 0);

  const rankedDesc = [...all25].sort(
    (a, b) => effectiveScore(b) - effectiveScore(a)
  );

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

  // Índice de Convergência da Matriz (%) baseado na pontuação espacial Psi média das 19 dezenas
  const avgPsi =
    matrix19.reduce((acc, n) => acc + Math.max(0, scoreMap.get(n) || 0), 0) /
    Math.max(1, matrix19.length);
  const rawPct = Math.round(78 + (avgPsi / 9.5) * 18);
  const convergenceIndex = Math.max(76, Math.min(97, rawPct));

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
    effectiveScore,
    freq8,
    streakAbsent,
    convergenceIndex,
  };
}

interface TicketBuilderRules {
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

function passesTopologyStage(
  ticket: number[],
  lastSet: Set<number>,
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM',
  stage: 1 | 2
): boolean {
  // Máximo 4 consecutivas
  if (countConsecutivesMax(ticket) > 4) return false;

  const size = ticket.length;
  const scale = size / 15;

  // ENTREGA 2: Trava de Equilíbrio das 5 Linhas Horizontais (L1 a L5: min 2 e max 4 em 15 dez.)
  const rowCounts: number[] = Array(5).fill(0);
  const colCounts: number[] = Array(5).fill(0);
  for (const n of ticket) {
    rowCounts[getRow(n)]++;
    colCounts[getCol(n)]++;
  }
  const minRow = size === 15 ? 2 : Math.floor(2 * scale);
  const maxRow = size === 15 ? 4 : Math.ceil(4 * scale);
  if (rowCounts.some((v) => v < minRow || v > maxRow)) return false;

  // Paridade
  const odd = ticket.filter((n) => n % 2 !== 0).length;
  if (size === 15 && (odd < 7 || odd > 9)) return false;

  // Soma
  const sum = ticket.reduce((acc, n) => acc + n, 0);
  const minSum = Math.round(166 * scale);
  const maxSum = Math.round(228 * scale);
  if (sum < minSum || sum > maxSum) return false;

  if (stage === 1) {
    const frame = ticket.filter((n) => FRAME_SET.has(n)).length;
    const minFrame = Math.round(9 * scale);
    const maxFrame = Math.min(16, Math.round(11 * scale));
    if (frame < minFrame || frame > maxFrame) return false;

    if (size === 15) {
      const rep = ticket.filter((n) => lastSet.has(n)).length;
      if (state === 'CACA' && rep !== 7 && rep !== 8) return false;
      if (state === 'CRUZEIRO' && rep !== 8 && rep !== 9) return false;

      if (colCounts.some((v) => v < 2 || v > 4)) return false;
    }
  }

  return true;
}

function rouletteDrawWithoutReplacement(
  candidates: number[],
  pickCount: number,
  usage: Map<number, number>,
  scoreMap: Map<number, number>,
  rng: () => number
): number[] | null {
  if (candidates.length < pickCount) return null;
  const remaining = [...candidates];
  const chosen: number[] = [];

  for (let k = 0; k < pickCount; k++) {
    const weights = remaining.map((n) => {
      const baseScore = Math.max(0.5, (scoreMap.get(n) || 0) + 3.0);
      const usedCount = usage.get(n) || 0;
      return baseScore / (1 + usedCount * 1.5);
    });

    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    let r = rng() * totalWeight;
    let pickedIndex = remaining.length - 1;

    for (let i = 0; i < remaining.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        pickedIndex = i;
        break;
      }
    }

    chosen.push(remaining[pickedIndex]);
    remaining.splice(pickedIndex, 1);
  }

  return chosen;
}

function buildStochasticTickets(rules: TicketBuilderRules): {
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
  const needed = ticketSize - fixed.length;
  if (needed < 0 || variables.length < needed) {
    return { tickets: [], variableFrequency: {} };
  }

  const baseVarCap =
    typeof explicitMaxVarCap === 'number'
      ? explicitMaxVarCap
      : Math.max(1, Math.ceil(maxVarRatio * ticketCount));

  const usage = new Map<number, number>();
  for (const n of pool) usage.set(n, 0);

  const selected: number[][] = [];
  const seenKeys = new Set<string>();

  function sampleCandidate(
    eligibleVars: number[],
    desiredLeaders?: number
  ): number[] | null {
    if (eligibleVars.length < needed) return null;

    if (leaderSet && typeof desiredLeaders === 'number' && ticketSize === 15) {
      const leadersPool = eligibleVars.filter((n) => leaderSet.has(n));
      const satsPool = eligibleVars.filter((n) => !leaderSet.has(n));
      const satNeeded = needed - desiredLeaders;
      if (leadersPool.length >= desiredLeaders && satsPool.length >= satNeeded) {
        const pickedLeaders = rouletteDrawWithoutReplacement(
          leadersPool,
          desiredLeaders,
          usage,
          scoreMap,
          rng
        );
        const pickedSats = rouletteDrawWithoutReplacement(
          satsPool,
          satNeeded,
          usage,
          scoreMap,
          rng
        );
        if (pickedLeaders && pickedSats) {
          return [...fixed, ...pickedLeaders, ...pickedSats].sort((a, b) => a - b);
        }
      }
    }

    const picked = rouletteDrawWithoutReplacement(eligibleVars, needed, usage, scoreMap, rng);
    if (!picked) return null;
    return [...fixed, ...picked].sort((a, b) => a - b);
  }

  // Estágio 1 (25.000 tentativas)
  for (let attempt = 0; attempt < 25000 && selected.length < ticketCount; attempt++) {
    const desiredLeaders = targetLeadersPerTicket?.[selected.length];
    const eligibleVars = variables.filter((n) => (usage.get(n) || 0) < baseVarCap);
    const full = sampleCandidate(eligibleVars, desiredLeaders);
    if (!full) break;

    const key = full.join(',');
    if (seenKeys.has(key)) continue;
    if (selected.some((prev) => hammingDistance(prev, full) < 3)) continue;
    if (!passesTopologyStage(full, lastSet, state, 1)) continue;

    seenKeys.add(key);
    selected.push(full);
    for (const n of full) usage.set(n, (usage.get(n) || 0) + 1);
  }

  // Estágio 2 (25.000 tentativas)
  const stage2Cap = Math.max(baseVarCap, Math.min(ticketCount - 1, baseVarCap + 1));
  for (let attempt = 0; attempt < 25000 && selected.length < ticketCount; attempt++) {
    const eligibleVars = variables.filter((n) => (usage.get(n) || 0) < stage2Cap);
    const full = sampleCandidate(eligibleVars.length >= needed ? eligibleVars : variables);
    if (!full) break;

    const key = full.join(',');
    if (seenKeys.has(key)) continue;
    if (selected.some((prev) => hammingDistance(prev, full) < 2)) continue;
    if (!passesTopologyStage(full, lastSet, state, 2)) continue;

    seenKeys.add(key);
    selected.push(full);
    for (const n of full) usage.set(n, (usage.get(n) || 0) + 1);
  }

  // Estágio 3 (Fechamento Absoluto)
  for (let attempt = 0; attempt < 15000 && selected.length < ticketCount; attempt++) {
    const sortedByLowestUsage = [...variables].sort(
      (a, b) => (usage.get(a) || 0) - (usage.get(b) || 0) || rng() - 0.5
    );
    const full = [...fixed, ...sortedByLowestUsage.slice(0, needed)].sort((a, b) => a - b);
    const key = full.join(',');
    if (seenKeys.has(key)) continue;

    seenKeys.add(key);
    selected.push(full);
    for (const n of full) usage.set(n, (usage.get(n) || 0) + 1);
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
  const info = analyzeHistoricalState(chronological, rng);
  const K = Math.max(1, Math.min(100, ticketCount));
  const size = Math.max(15, Math.min(20, ticketSize));

  if (mode === 'v4_1_pure') {
    const eiSet = new Set(info.eiNumbers);
    const nonEiRanked = [...info.matrix19]
      .filter((n) => !eiSet.has(n))
      .sort((a, b) => info.effectiveScore(b) - info.effectiveScore(a));

    const leaders = [...info.eiNumbers, ...nonEiRanked.slice(0, 6)].sort((a, b) => a - b);
    const leaderSet = new Set(leaders);
    const satellites = info.matrix19.filter((n) => !leaderSet.has(n)).sort((a, b) => a - b);

    const attackTarget = Math.round(K * 0.7);
    const targetLeadersPerTicket: number[] = Array.from({ length: K }, (_, idx) =>
      idx < attackTarget ? 8 : 6
    );

    const { tickets, variableFrequency } = buildStochasticTickets({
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

  // ENTREGA 1: Diversificar Lotes Múltiplos (Bolão)
  // A partir do 2º lote no mesmo concurso, mantém apenas as 2 térmicas principais do termo ei e rotaciona pelo menos 2 das demais fixas
  const isBolaoRotationActive = diversifyBolao && batchNumber > 1;
  const coreEi = isBolaoRotationActive
    ? info.eiOrderedByHeat.slice(0, 2).filter(passesRhythm8)
    : info.eiNumbers.filter(passesRhythm8);

  const fixedSet = new Set(coreEi);

  const absentRanked = [...info.matrix19]
    .filter((n) => !fixedSet.has(n) && !info.lastSet.has(n) && passesRhythm8(n))
    .sort((a, b) => info.effectiveScore(b) - info.effectiveScore(a));

  const remainingApproved = [...info.matrix19]
    .filter((n) => !fixedSet.has(n) && passesRhythm8(n))
    .sort((a, b) => info.effectiveScore(b) - info.effectiveScore(a));

  const candidatePool = Array.from(new Set([...absentRanked, ...remainingApproved]));

  if (isBolaoRotationActive && candidatePool.length > targetFixedCount - fixedSet.size) {
    // Desloca as 2 primeiras candidatas padrão para rotacionar obrigatoriamente pelo menos 2 fixas
    const shift = Math.min(2, candidatePool.length - (targetFixedCount - fixedSet.size));
    const rotatedCandidates = [
      ...candidatePool.slice(shift),
      ...candidatePool.slice(0, shift),
    ];
    for (const n of rotatedCandidates) {
      if (fixedSet.size >= targetFixedCount) break;
      fixedSet.add(n);
    }
  } else {
    for (const n of candidatePool) {
      if (fixedSet.size >= targetFixedCount) break;
      fixedSet.add(n);
    }
  }

  const fixedNumbers = Array.from(fixedSet).sort((a, b) => a - b);
  const variaveisCount = info.matrix19.length - fixedNumbers.length;
  const vagasPorBilhete = size - fixedNumbers.length;
  const mediaExata = Math.ceil((K * vagasPorBilhete) / Math.max(1, variaveisCount));
  const maxAparicoesVariavel = K > 1 ? Math.min(K - 1, mediaExata + 1) : 1;

  const { tickets, variableFrequency } = buildStochasticTickets({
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
  const info = analyzeHistoricalState(chronological, rng);
  const matrixSize = Math.max(17, Math.min(25, options.matrixSize || 19));
  const fixedCount = Math.max(0, Math.min(10, options.fixedCount || 0));
  const K = Math.max(1, Math.min(100, options.ticketCount || 5));
  const size = Math.max(15, Math.min(20, options.ticketSize || 15));
  const diversifyBolao = Boolean(options.diversifyBolao);
  const batchNumber = Math.max(1, Number(options.batchNumber || 1));

  const all25 = Array.from({ length: 25 }, (_, i) => i + 1);
  const eiSet = new Set(info.eiNumbers);
  const othersDesc = all25
    .filter((n) => !eiSet.has(n))
    .sort((a, b) => info.effectiveScore(b) - info.effectiveScore(a));

  const matrix = [...info.eiNumbers, ...othersDesc.slice(0, matrixSize - 3)].sort((a, b) => a - b);
  const matrixSet = new Set(matrix);
  const excluded = all25.filter((n) => !matrixSet.has(n));

  const fixedCandidates = [...matrix].sort(
    (a, b) => info.effectiveScore(b) - info.effectiveScore(a)
  );
  const fixedNumbers = fixedCandidates.slice(0, fixedCount).sort((a, b) => a - b);

  const variaveisCount = matrix.length - fixedNumbers.length;
  const vagasPorBilhete = size - fixedNumbers.length;
  const mediaExata = Math.ceil((K * vagasPorBilhete) / Math.max(1, variaveisCount));
  const maxAparicoesVariavel = K > 1 ? Math.min(K - 1, mediaExata + 1) : 1;

  const { tickets, variableFrequency } = buildStochasticTickets({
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
