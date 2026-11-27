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
  };
}

interface TicketBuilderRules {
  pool: number[];
  fixed: number[];
  ticketCount: number;
  ticketSize: number;
  maxVarRatio: number; // 0.75 para Elástico, 0.85 para Puro
  lastSet: Set<number>;
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM';
  scoreMap: Map<number, number>;
  leaderSet?: Set<number>;
  targetLeadersPerTicket?: number[];
}

function passesHardTopology(
  ticket: number[],
  lastSet: Set<number>,
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM',
  strictPhaseAndGrid: boolean
): boolean {
  // TRAVA 3: Máximo 4 dezenas consecutivas (rejeita 5 ou mais seguidas)
  if (countConsecutivesMax(ticket) > 4) return false;

  const size = ticket.length;
  const scale = size / 15;

  // Paridade
  const odd = ticket.filter((n) => n % 2 !== 0).length;
  if (size === 15 && (odd < 7 || odd > 9)) return false;

  // Moldura
  const frame = ticket.filter((n) => FRAME_SET.has(n)).length;
  const minFrame = Math.round(9 * scale);
  const maxFrame = Math.min(16, Math.round(11 * scale));
  if (frame < minFrame || frame > maxFrame) return false;

  // Soma
  const sum = ticket.reduce((acc, n) => acc + n, 0);
  const minSum = Math.round(166 * scale);
  const maxSum = Math.round(228 * scale);
  if (sum < minSum || sum > maxSum) return false;

  if (strictPhaseAndGrid && size === 15) {
    // Acoplamento de Fase (Phi)
    const rep = ticket.filter((n) => lastSet.has(n)).length;
    if (state === 'CACA' && rep !== 7 && rep !== 8) return false;
    if (state === 'CRUZEIRO' && rep !== 8 && rep !== 9) return false;

    // Distribuição por Linhas e Colunas (2 a 4)
    const r: number[] = Array(5).fill(0);
    const c: number[] = Array(5).fill(0);
    for (const n of ticket) {
      r[getRow(n)]++;
      c[getCol(n)]++;
    }
    if (r.some((v) => v < 2 || v > 4) || c.some((v) => v < 2 || v > 4)) return false;
  }

  return true;
}

function buildBalancedTickets(rules: TicketBuilderRules): {
  tickets: number[][];
  variableFrequency: Record<string, number>;
} {
  const {
    pool,
    fixed,
    ticketCount,
    ticketSize,
    maxVarRatio,
    lastSet,
    state,
    scoreMap,
    leaderSet,
    targetLeadersPerTicket,
  } = rules;

  const fixedSet = new Set(fixed);
  const variables = pool.filter((n) => !fixedSet.has(n));
  const needed = ticketSize - fixed.length;
  if (needed < 0 || variables.length < needed) {
    return { tickets: [], variableFrequency: {} };
  }

  // TRAVA 1: Teto máximo de aparições para impedir fixas ocultas
  const hardVarCap = Math.max(1, Math.ceil(maxVarRatio * ticketCount));
  const usage = new Map<number, number>();
  for (const n of pool) usage.set(n, 0);

  const selected: number[][] = [];
  const seenKeys = new Set<string>();

  function weightedPickVariables(
    eligibleVars: number[],
    pickCount: number,
    desiredLeaders?: number
  ): number[] | null {
    if (eligibleVars.length < pickCount) return null;

    // Embaralhamento ponderado inversamente ao número de aparições atuais (usage)
    const scored = eligibleVars.map((n) => {
      const used = usage.get(n) || 0;
      const psi = scoreMap.get(n) || 0;
      const inverseUsageWeight = 1 / Math.pow(used + 1, 2.4);
      const priorityKey = Math.random() * inverseUsageWeight * (1 + Math.max(0, psi) * 0.08);
      return { n, priorityKey };
    });

    scored.sort((a, b) => b.priorityKey - a.priorityKey);

    if (leaderSet && typeof desiredLeaders === 'number' && ticketSize === 15) {
      const leadersPool = scored.filter((x) => leaderSet.has(x.n)).map((x) => x.n);
      const satsPool = scored.filter((x) => !leaderSet.has(x.n)).map((x) => x.n);
      const satCount = pickCount - desiredLeaders;
      if (leadersPool.length < desiredLeaders || satsPool.length < satCount) {
        return scored.slice(0, pickCount).map((x) => x.n);
      }
      return [...leadersPool.slice(0, desiredLeaders), ...satsPool.slice(0, satCount)];
    }

    return scored.slice(0, pickCount).map((x) => x.n);
  }

  for (let idx = 0; idx < ticketCount; idx++) {
    const desiredLeaders = targetLeadersPerTicket?.[idx];
    let acceptedTicket: number[] | null = null;

    // Tenta até 4000 amostras ponderadas respeitando TODAS as 4 travas rígidas
    for (let attempt = 0; attempt < 4000; attempt++) {
      const strictTopo = attempt < 2800;
      const eligibleVars = variables.filter((n) => (usage.get(n) || 0) < hardVarCap);
      const picked = weightedPickVariables(eligibleVars, needed, desiredLeaders);
      if (!picked) break;

      const full = [...fixed, ...picked].sort((a, b) => a - b);
      const key = full.join(',');
      if (seenKeys.has(key)) continue;

      // TRAVA 2: Anti-Colisão rígida Δ >= 3 (interseção <= 12 em 15 dez.)
      const hasCollision = selected.some((prev) => hammingDistance(prev, full) < 3);
      if (hasCollision) continue;

      // TRAVA 3 + Topologia
      if (!passesHardTopology(full, lastSet, state, strictTopo)) continue;

      acceptedTicket = full;
      break;
    }

    // Fallback determinístico balanceado apenas se o espaço estrito esgotar antes de K
    if (!acceptedTicket) {
      const sortedByLowestUsage = [...variables]
        .filter((n) => (usage.get(n) || 0) < hardVarCap)
        .sort((a, b) => (usage.get(a) || 0) - (usage.get(b) || 0) || Math.random() - 0.5);

      if (sortedByLowestUsage.length >= needed) {
        const candidate = [...fixed, ...sortedByLowestUsage.slice(0, needed)].sort((a, b) => a - b);
        const key = candidate.join(',');
        const hasCollision = selected.some((prev) => hammingDistance(prev, candidate) < 3);
        if (!seenKeys.has(key) && !hasCollision && countConsecutivesMax(candidate) <= 4) {
          acceptedTicket = candidate;
        }
      }
    }

    if (acceptedTicket) {
      seenKeys.add(acceptedTicket.join(','));
      selected.push(acceptedTicket);
      for (const n of acceptedTicket) {
        usage.set(n, (usage.get(n) || 0) + 1);
      }
    }
  }

  // Log de auditoria comprovando distribuição das 19 dezenas sem fixas ocultas
  const variableFrequency: Record<string, number> = {};
  for (const n of pool) {
    const label = String(n).padStart(2, '0');
    variableFrequency[label] = usage.get(n) || 0;
  }
  console.log(
    `[LOTO ENGINE AUDIT] Modo=${state} | Bilhetes=${selected.length}/${ticketCount} | TetoVariavel=${hardVarCap} | Frequencia19:`,
    JSON.stringify(variableFrequency)
  );

  return { tickets: selected, variableFrequency };
}


export function runV41Engine(
  rawDraws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure',
  ticketCount = 10,
  ticketSize = 15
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

    const attackTarget = Math.round(K * 0.7);
    const targetLeadersPerTicket: number[] = Array.from({ length: K }, (_, idx) =>
      idx < attackTarget ? 8 : 6
    );

    const { tickets, variableFrequency } = buildBalancedTickets({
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
        variableFrequency,
      },
      tickets,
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

  const { tickets, variableFrequency } = buildBalancedTickets({
    pool: info.matrix19,
    fixed: fixedNumbers,
    ticketCount: K,
    ticketSize: size,
    maxVarRatio: 0.75,
    lastSet: info.lastSet,
    state: info.state,
    scoreMap: info.scoreMap,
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

  const info = analyzeHistoricalState(chronological);
  const matrixSize = Math.max(17, Math.min(25, options.matrixSize || 19));
  const fixedCount = Math.max(0, Math.min(10, options.fixedCount || 0));
  const K = Math.max(1, Math.min(100, options.ticketCount || 5));
  const size = Math.max(15, Math.min(20, options.ticketSize || 15));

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

  const { tickets, variableFrequency } = buildBalancedTickets({
    pool: matrix,
    fixed: fixedNumbers,
    ticketCount: K,
    ticketSize: size,
    maxVarRatio: 0.8,
    lastSet: info.lastSet,
    state: 'CUSTOM',
    scoreMap: info.scoreMap,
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
      variableFrequency,
    },
    tickets,
  };
}
