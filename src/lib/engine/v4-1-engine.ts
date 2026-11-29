export interface HistoricalDraw {
  contest_number: number;
  numbers: number[];
}

export interface CustomLabOptions {
  matrixSize: number;
  fixedCount: number;
  ticketCount: number;
  ticketSize: number;
  diversifyBolao?: boolean;
  batchNumber?: number;
}

export interface EngineAnalysisResult {
  state: 'CACA' | 'CRUZEIRO';
  stateReason: string;
  avgRep2: number;
  targetContestNumber: number;
  eiNumbers: number[];
  excluded6: number[];
  matrix19: number[];
  fixedNumbers: number[];
  leaders: number[];
  satellites: number[];
  convergenceIndex: number;
  batchNumber: number;
  diversifyBolao: boolean;
  bankrollSensor: {
    signal: 'GREEN' | 'YELLOW' | 'BLUE';
    title: string;
    recommendation: string;
  };
  exhaustedBlocked: number[];
}

export interface EngineRunOutput {
  analysis: EngineAnalysisResult;
  tickets: number[][];
}

const FRAME_SET = new Set(Array.of(1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25));

function getRow(n: number): number {
  return Math.floor((n - 1) / 5);
}

function getCol(n: number): number {
  return (n - 1) % 5;
}

function getHammingDistance(cardA: number[], cardB: number[]): number {
  const setB = new Set(cardB);
  let diff = 0;
  for (const x of cardA) {
    if (!setB.has(x)) diff++;
  }
  return diff;
}

function isStructurallyValid(ticket: number[], elasticBand: boolean): boolean {
  let sum = 0;
  let odd = 0;
  let frame = 0;
  const rowCounts = Array.of(0, 0, 0, 0, 0);
  let maxConsecutive = 1;
  let currConsecutive = 1;

  for (let i = 0; i < ticket.length; i++) {
    const n = ticket[i];
    sum += n;
    if (n % 2 !== 0) odd++;
    if (FRAME_SET.has(n)) frame++;
    rowCounts[getRow(n)]++;

    if (i > 0) {
      if (n === ticket[i - 1] + 1) {
        currConsecutive++;
        if (currConsecutive > maxConsecutive) maxConsecutive = currConsecutive;
      } else {
        currConsecutive = 1;
      }
    }
  }

  if (elasticBand) {
    const rowsOk = rowCounts.every((c) => c >= 1 && c <= 5);
    return (
      sum >= 166 &&
      sum <= 224 &&
      odd >= 6 &&
      odd <= 9 &&
      frame >= 8 &&
      frame <= 12 &&
      rowsOk &&
      maxConsecutive <= 5
    );
  }

  const rowsOk = rowCounts.every((c) => c >= 2 && c <= 4);
  return (
    sum >= 175 &&
    sum <= 215 &&
    (odd === 7 || odd === 8) &&
    frame >= 9 &&
    frame <= 11 &&
    rowsOk &&
    maxConsecutive <= 4
  );
}
function analyzeSeries(chrono: HistoricalDraw[]) {
  let state: 'CACA' | 'CRUZEIRO' = 'CRUZEIRO';
  let consecutiveCaca = 0;
  let lastRep = 0;
  let prevRep = 0;
  let avgRep2 = 0;
  let stateReason = 'Fluxo regular de renovação (Modo Cruzeiro).';

  for (let i = 1; i < chrono.length; i++) {
    const prevSet = new Set(chrono[i - 1].numbers);
    const currNums = chrono[i].numbers;
    const rep = currNums.filter((n) => prevSet.has(n)).length;
    const absRet = 15 - rep;
    avgRep2 = i >= 2 ? Number(((rep + lastRep) / 2).toFixed(2)) : rep;

    if ((rep >= 10 || absRet <= 5) && (i < 2 || avgRep2 >= 9.0)) {
      state = 'CACA';
      consecutiveCaca++;
      stateReason = `Alta compressão confirmada (${rep} repetidas • média térmica ${avgRep2}).`;
    } else if (i >= 2 && rep >= 9 && lastRep >= 9) {
      state = 'CACA';
      consecutiveCaca++;
      stateReason = `Compressão sustentada por 2 rodadas seguidas (${lastRep} e ${rep} repetidas).`;
    } else if (absRet >= 8 || rep <= 7) {
      state = 'CRUZEIRO';
      consecutiveCaca = 0;
      stateReason = `Renovação ampla (${absRet} ausentes retornaram) — Modo Cruzeiro ativo.`;
    } else if (state === 'CACA') {
      consecutiveCaca++;
    }

    prevRep = lastRep;
    lastRep = rep;
  }

  const peakWithoutConfirm = state === 'CRUZEIRO' && (lastRep >= 10 || prevRep >= 10);
  const bankrollSensor: EngineAnalysisResult['bankrollSensor'] =
    state === 'CACA' && consecutiveCaca >= 2
      ? {
          signal: 'GREEN',
          title: '🟢 Sinal Verde — Janela Ofensiva Confirmada',
          recommendation: `Modo Caça sustentado (${consecutiveCaca} rodadas • média ${avgRep2}). Ideal para fixas e concentração.`,
        }
      : state === 'CACA' || peakWithoutConfirm
      ? {
          signal: 'YELLOW',
          title: '🟡 Sinal Amarelo — Transição Térmica',
          recommendation: `Compressão inicial detectada (média térmica ${avgRep2}). Mantenha gestão moderada de cartões.`,
        }
      : {
          signal: 'BLUE',
          title: '🔵 Sinal Azul — Mercado em Renovação',
          recommendation: `Modo Cruzeiro ativo (média térmica ${avgRep2}). Priorize dispersão equilibrada na matriz.`,
        };

  return { state, stateReason, avgRep2, bankrollSensor };
}
function scoreAllNumbers(chrono: HistoricalDraw[]) {
  const total = chrono.length;
  const lastDraw = chrono.at(-1)?.numbers || [];
  const lastSet = new Set(lastDraw);
  const last5 = chrono.slice(-5);
  const last8 = chrono.slice(-8);
  const last10 = chrono.slice(-10);
  const last15 = chrono.slice(-15);

  const lastRowCounts = Array.of(0, 0, 0, 0, 0);
  const lastColCounts = Array.of(0, 0, 0, 0, 0);
  for (const n of lastDraw) {
    lastRowCounts[getRow(n)]++;
    lastColCounts[getCol(n)]++;
  }

  const absenceMap = new Map<number, number>();
  for (let num = 1; num <= 25; num++) {
    let abs = 0;
    for (let i = total - 1; i >= 0; i--) {
      if (chrono[i].numbers.includes(num)) break;
      abs++;
    }
    absenceMap.set(num, abs);
  }

  const scores: Array<{
    num: number;
    score: number;
    rhythm8: number;
    streak: number;
    exhausted: boolean;
    wasPresent: boolean;
  }> = [];

  for (let num = 1; num <= 25; num++) {
    const f5 = last5.filter((d) => d.numbers.includes(num)).length / Math.max(1, last5.length);
    const f10 = last10.filter((d) => d.numbers.includes(num)).length / Math.max(1, last10.length);
    const f15 = last15.filter((d) => d.numbers.includes(num)).length / Math.max(1, last15.length);
    const weightedFreq = (f5 * 3.0 + f10 * 2.0 + f15 * 1.0) / 6.0;

    const rhythm8 = last8.filter((d) => d.numbers.includes(num)).length;
    const absence = absenceMap.get(num) || 0;

    let streak = 0;
    for (let i = total - 1; i >= 0; i--) {
      if (!chrono[i].numbers.includes(num)) break;
      streak++;
    }

    let delayBonus = 0;
    if (absence === 2) delayBonus = 0.2;
    else if (absence === 3) delayBonus = 0.26;
    else if (absence === 1) delayBonus = 0.06;
    else if (absence >= 5) delayBonus = -0.14;

    if (absence > 0) {
      const leftAbsent = num > 1 && (absenceMap.get(num - 1) || 0) > 0;
      const rightAbsent = num < 25 && (absenceMap.get(num + 1) || 0) > 0;
      if (leftAbsent || rightAbsent) delayBonus += 0.06;
    }

    let geomBonus = 0;
    const rCnt = lastRowCounts[getRow(num)];
    const cCnt = lastColCounts[getCol(num)];
    if (rCnt <= 1) geomBonus += 0.05;
    else if (rCnt >= 4) geomBonus -= 0.05;
    if (cCnt <= 1) geomBonus += 0.05;
    else if (cCnt >= 4) geomBonus -= 0.05;

    const exhausted = rhythm8 >= 7 || streak >= 6;
    const exhaustPenalty = exhausted ? -0.22 : 0;

    const score = Number(
      (weightedFreq + delayBonus + geomBonus + exhaustPenalty).toFixed(4)
    );

    scores.push({
      num,
      score,
      rhythm8,
      streak,
      exhausted,
      wasPresent: lastSet.has(num),
    });
  }

  scores.sort((a, b) => b.score - a.score || a.num - b.num);
  return scores;
}
function buildStratifiedMatrix(
  ranked: ReturnType<typeof scoreAllNumbers>,
  state: 'CACA' | 'CRUZEIRO',
  matrixLen: number
) {
  let matItems: typeof ranked = [];
  let excItems: typeof ranked = [];

  if (matrixLen === 19) {
    const groupP = ranked.filter((r) => r.wasPresent);
    const groupA = ranked.filter((r) => !r.wasPresent);

    const cutP = state === 'CACA' ? 1 : 2;
    const cutA = state === 'CACA' ? 5 : 4;

    const keepP = groupP.slice(0, Math.max(0, groupP.length - cutP));
    const dropP = groupP.slice(Math.max(0, groupP.length - cutP));

    const keepA = groupA.slice(0, Math.max(0, groupA.length - cutA));
    const dropA = groupA.slice(Math.max(0, groupA.length - cutA));

    matItems = [...keepP, ...keepA].sort((a, b) => b.score - a.score || a.num - b.num);
    excItems = [...dropP, ...dropA].sort((a, b) => b.score - a.score || a.num - b.num);

    let guard = 0;
    while (guard < 15) {
      guard++;
      const rowCounts = Array.of(0, 0, 0, 0, 0);
      for (const item of matItems) rowCounts[getRow(item.num)]++;

      const deficientRow = rowCounts.findIndex((c) => c <= 2);
      if (deficientRow === -1) break;

      const promoteIdx = excItems.findIndex((item) => getRow(item.num) === deficientRow);
      if (promoteIdx === -1) break;

      const candidatePromote = excItems.at(promoteIdx)!;
      let demoteIdx = -1;

      for (let i = matItems.length - 1; i >= 0; i--) {
        const m = matItems[i];
        if (rowCounts[getRow(m.num)] >= 4 && m.wasPresent === candidatePromote.wasPresent) {
          demoteIdx = i;
          break;
        }
      }
      if (demoteIdx === -1) {
        for (let i = matItems.length - 1; i >= 0; i--) {
          if (rowCounts[getRow(matItems[i].num)] >= 4) {
            demoteIdx = i;
            break;
          }
        }
      }
      if (demoteIdx === -1) break;

      const promoted = excItems.splice(promoteIdx, 1).at(0)!;
      const demoted = matItems.splice(demoteIdx, 1).at(0)!;
      matItems.push(promoted);
      excItems.push(demoted);

      matItems.sort((a, b) => b.score - a.score || a.num - b.num);
      excItems.sort((a, b) => b.score - a.score || a.num - b.num);
    }
  } else {
    matItems = [...ranked.slice(0, matrixLen)];
    excItems = [...ranked.slice(matrixLen)];
  }

  return { matItems, excItems };
}

function selectFixedNumbers(
  matItems: ReturnType<typeof scoreAllNumbers>,
  desiredCount: number,
  maxPerRow: number,
  batchOffset: number
): number[] {
  if (desiredCount <= 0) return [];
  const eligible = matItems.filter((item) => !item.exhausted).slice(0, 12);
  const pool = eligible.length >= desiredCount ? eligible : matItems.slice(0, 14);

  const rotated =
    batchOffset > 0 && pool.length > desiredCount
      ? [...pool.slice(batchOffset % pool.length), ...pool.slice(0, batchOffset % pool.length)]
      : pool;

  const picked: number[] = [];
  const rowCounts: Record<number, number> = {};

  for (const item of rotated) {
    if (picked.length >= desiredCount) break;
    const r = getRow(item.num);
    if ((rowCounts[r] || 0) < maxPerRow) {
      picked.push(item.num);
      rowCounts[r] = (rowCounts[r] || 0) + 1;
    }
  }

  if (picked.length < desiredCount) {
    for (const item of pool) {
      if (picked.length >= desiredCount) break;
      if (!picked.includes(item.num)) picked.push(item.num);
    }
  }

  return picked.sort((a, b) => a - b);
}
function generateCandidatePool(
  matrix: number[],
  fixed: number[],
  scoreMap: Map<number, number>,
  targetPoolSize: number,
  elasticBand: boolean,
  attackBias: boolean
): number[][] {
  const fixedSet = new Set(fixed);
  const variablePool = matrix.filter((n) => !fixedSet.has(n));

  const weightedPool: number[] = [];
  variablePool.forEach((num, idx) => {
    const weight = attackBias ? Math.max(1, 14 - idx) : Math.max(2, 10 - Math.floor(idx / 2));
    for (let w = 0; w < weight; w++) weightedPool.push(num);
  });

  const candidates: number[][] = [];
  const seenKeys = new Set<string>();
  let seed =
    matrix.reduce((a, b) => a + b, 17) +
    (elasticBand ? 97 : 31) +
    (attackBias ? 13 : 7);

  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  let attempts = 0;
  const maxAttempts = 35000;

  while (candidates.length < targetPoolSize && attempts < maxAttempts) {
    attempts++;
    const chosen = new Set<number>(fixed);
    let guard = 0;
    while (chosen.size < 15 && guard < 150) {
      guard++;
      const pick = weightedPool[Math.floor(nextRand() * weightedPool.length)];
      chosen.add(pick);
    }
    if (chosen.size !== 15) continue;

    const sorted = Array.from(chosen).sort((a, b) => a - b);
    if (!isStructurallyValid(sorted, elasticBand)) continue;

    const key = sorted.join('-');
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    candidates.push(sorted);
  }

  candidates.sort((a, b) => {
    const sa = a.reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0);
    const sb = b.reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0);
    return sb - sa;
  });

  return candidates;
}

function selectGreedySetCover(
  pool: number[][],
  countNeeded: number,
  alreadySelected: number[][],
  fixedNumbers: number[],
  strictVariableCap: number,
  relaxedVariableCap: number,
  minHammingPrimary: number
): number[][] {
  if (countNeeded <= 0) return [];
  const fixedSet = new Set(fixedNumbers);
  const chosen: number[][] = [];
  const freqMap = new Map<number, number>();
  const coveredPairs = new Set<string>();

  for (const prev of alreadySelected) {
    for (const n of prev) freqMap.set(n, (freqMap.get(n) || 0) + 1);
  }

  const pickPass = (capLimit: number, hammingLimit: number, requireNewPair: boolean) => {
    for (const cand of pool) {
      if (chosen.length >= countNeeded) break;
      const allExisting = [...alreadySelected, ...chosen];
      if (allExisting.some((ex) => ex.join('-') === cand.join('-'))) continue;
      if (allExisting.some((ex) => getHammingDistance(cand, ex) < hammingLimit)) continue;

      let exceedsCap = false;
      for (const n of cand) {
        if (fixedSet.has(n)) continue;
        if ((freqMap.get(n) || 0) + 1 > capLimit) {
          exceedsCap = true;
          break;
        }
      }
      if (exceedsCap) continue;

      if (requireNewPair && chosen.length > 0) {
        let newPairs = 0;
        for (let i = 0; i < cand.length; i += 2) {
          for (let j = i + 1; j < cand.length; j += 3) {
            const pk = `${cand[i]}_${cand[j]}`;
            if (!coveredPairs.has(pk)) newPairs++;
          }
        }
        if (newPairs === 0) continue;
      }

      for (let i = 0; i < cand.length; i += 2) {
        for (let j = i + 1; j < cand.length; j += 3) {
          coveredPairs.add(`${cand[i]}_${cand[j]}`);
        }
      }
      for (const n of cand) freqMap.set(n, (freqMap.get(n) || 0) + 1);
      chosen.push(cand);
    }
  };

  pickPass(strictVariableCap, minHammingPrimary, true);
  if (chosen.length < countNeeded) {
    pickPass(strictVariableCap, minHammingPrimary, false);
  }
  if (chosen.length < countNeeded && relaxedVariableCap > strictVariableCap) {
    pickPass(relaxedVariableCap, minHammingPrimary, false);
  }
  if (chosen.length < countNeeded && minHammingPrimary > 2) {
    pickPass(strictVariableCap, 2, false);
  }
  if (chosen.length < countNeeded) {
    pickPass(Math.max(relaxedVariableCap, strictVariableCap), 2, false);
  }

  return chosen;
}
function expandTicketSize(base15: number[], matrix: number[], targetSize: number): number[] {
  if (targetSize <= 15) return base15;
  const set = new Set(base15);
  for (const n of matrix) {
    if (set.size >= targetSize) break;
    set.add(n);
  }
  for (let n = 1; n <= 25 && set.size < targetSize; n++) {
    set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

function buildFinalBatch(
  draws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab' | 'sniper_15',
  ticketCount: number,
  ticketSize: number,
  diversifyBolao: boolean,
  batchNumber: number,
  customOpts?: CustomLabOptions
): EngineRunOutput {
  const chrono = [...draws]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .sort((a, b) => a.contest_number - b.contest_number);

  const lastContest = chrono.at(-1)?.contest_number || 0;
  const { state, stateReason, avgRep2, bankrollSensor } = analyzeSeries(chrono);

  if (mode === 'sniper_15' && state !== 'CACA') {
    throw new Error('SNIPER_REQUIRES_HUNT_MODE');
  }

  const ranked = scoreAllNumbers(chrono);
  const scoreMap = new Map<number, number>(ranked.map((r) => [r.num, r.score]));
  const exhaustedBlocked = ranked.filter((r) => r.exhausted).map((r) => r.num);

  const matrixLen =
    mode === 'sniper_15'
      ? 20
      : mode === 'custom_lab' && customOpts
      ? Math.max(17, Math.min(25, customOpts.matrixSize))
      : 19;

  const { matItems, excItems } = buildStratifiedMatrix(ranked, state, matrixLen);
  const matrix = matItems.map((r) => r.num);
  const leaders = matItems.slice(0, 9).map((r) => r.num);
  const satellites = matItems.slice(9).map((r) => r.num);
  const excluded = excItems.map((r) => r.num);
  const eiNumbers = excluded.slice(0, 3);

  const batchOffset = diversifyBolao && batchNumber > 1 ? (batchNumber - 1) * 2 : 0;

  let fixedNumbers: number[] = [];
  if (mode === 'v4_1_elastic_full') {
    fixedNumbers =
      state === 'CACA'
        ? selectFixedNumbers(matItems, 4, 2, batchOffset)
        : selectFixedNumbers(matItems, 2, 1, batchOffset);
  } else if (mode === 'sniper_15') {
    fixedNumbers = selectFixedNumbers(matItems, 3, 1, batchOffset);
  } else if (mode === 'custom_lab' && customOpts) {
    fixedNumbers = selectFixedNumbers(
      matItems,
      Math.max(0, Math.min(10, customOpts.fixedCount)),
      2,
      batchOffset
    );
  }

  const K = Math.max(1, Math.min(100, ticketCount));
  const crossLayerCount =
    mode === 'v4_1_elastic_full' && K >= 15
      ? Math.max(1, Math.round(K * 0.3))
      : mode === 'v4_1_pure' && K >= 15
      ? Math.max(1, Math.round(K * 0.2))
      : 0;

  const mainCount = K - crossLayerCount;
  const elasticTailCount = mainCount >= 5 ? Math.max(1, Math.round(mainCount * 0.18)) : 0;
  const strictMainCount = mainCount - elasticTailCount;

  const isPure = mode === 'v4_1_pure';
  const strictVariableCap = isPure
    ? K >= 3
      ? Math.max(1, Math.floor(0.8 * K))
      : K
    : K >= 4
    ? Math.min(K - 1, Math.max(2, Math.floor(0.85 * K)))
    : K;

  const relaxedVariableCap = isPure
    ? K >= 3
      ? Math.min(K - 1, Math.ceil(0.85 * K))
      : K
    : K >= 4
    ? K - 1
    : K;

  const minHammingPrimary = 3;

  const strictPool = generateCandidatePool(
    matrix,
    fixedNumbers,
    scoreMap,
    mode === 'sniper_15' ? 3500 : 2200,
    false,
    true
  );

  const selectedMain = selectGreedySetCover(
    strictPool,
    strictMainCount,
    [],
    fixedNumbers,
    strictVariableCap,
    relaxedVariableCap,
    minHammingPrimary
  );

  if (elasticTailCount > 0 || selectedMain.length < mainCount) {
    const missingMain = mainCount - selectedMain.length;
    const elasticPool = generateCandidatePool(
      matrix,
      fixedNumbers,
      scoreMap,
      1800,
      true,
      false
    );
    const tailCards = selectGreedySetCover(
      elasticPool,
      missingMain,
      selectedMain,
      fixedNumbers,
      strictVariableCap,
      relaxedVariableCap,
      minHammingPrimary
    );
    selectedMain.push(...tailCards);
  }

  const mirrorCards: number[][] = [];
  if (crossLayerCount > 0 && excluded.length >= 2) {
    const mirrorBase = [
      ...matrix.slice(0, matrix.length - 2),
      excluded.at(0)!,
      excluded.at(1)!,
    ];
    const mirrorPool = generateCandidatePool(
      mirrorBase,
      fixedNumbers,
      scoreMap,
      1500,
      true,
      false
    );
    const pickedMirror = selectGreedySetCover(
      mirrorPool,
      crossLayerCount,
      selectedMain,
      fixedNumbers,
      strictVariableCap,
      relaxedVariableCap,
      minHammingPrimary
    );
    mirrorCards.push(...pickedMirror);
  }

  const final15 = [...selectedMain, ...mirrorCards];

  if (final15.length < K) {
    const fallbackPool = generateCandidatePool(
      matrix,
      fixedNumbers,
      scoreMap,
      1800,
      true,
      false
    );
    const extra = selectGreedySetCover(
      fallbackPool,
      K - final15.length,
      final15,
      fixedNumbers,
      relaxedVariableCap,
      K >= 4 ? K - 1 : K,
      2
    );
    final15.push(...extra);
  }

  const finalTickets = final15
    .slice(0, K)
    .map((t) => expandTicketSize(t, matrix, ticketSize));

  const topScoreAvg =
    matItems.slice(0, 15).reduce((a, b) => a + b.score, 0) / 15;
  const convergenceIndex = Math.min(97, Math.max(68, Math.round(62 + topScoreAvg * 48)));

  return {
    analysis: {
      state,
      stateReason,
      avgRep2,
      targetContestNumber: lastContest + 1,
      eiNumbers,
      excluded6: excluded,
      matrix19: matrix,
      fixedNumbers,
      leaders,
      satellites,
      convergenceIndex,
      batchNumber,
      diversifyBolao,
      bankrollSensor,
      exhaustedBlocked,
    },
    tickets: finalTickets,
  };
}

export function runV41Engine(
  draws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab' | 'sniper_15',
  ticketCount: number,
  ticketSize = 15,
  diversifyBolao = false,
  batchNumber = 1
): EngineRunOutput {
  return buildFinalBatch(draws, mode, ticketCount, ticketSize, diversifyBolao, batchNumber);
}

export function runCustomLabEngine(
  draws: HistoricalDraw[],
  opts: CustomLabOptions
): EngineRunOutput {
  return buildFinalBatch(
    draws,
    'custom_lab',
    opts.ticketCount,
    opts.ticketSize,
    Boolean(opts.diversifyBolao),
    Number(opts.batchNumber || 1),
    opts
  );
}

export function runBlindBacktest10(
  draws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure',
  ticketsPerContest = 10
) {
  const chrono = [...draws]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .sort((a, b) => a.contest_number - b.contest_number);

  const testSlice = chrono.slice(-10);
  const rounds: Array<{
    contestNumber: number;
    state: string;
    matrixHits: number;
    bestTicketHits: number;
    tickets11: number;
    tickets12: number;
    tickets13: number;
    tickets14: number;
    tickets15: number;
  }> = [];

  for (const targetDraw of testSlice) {
    const idx = chrono.findIndex((d) => d.contest_number === targetDraw.contest_number);
    if (idx < 3) continue;
    const pastHistory = chrono.slice(0, idx);
    const actualSet = new Set(targetDraw.numbers);

    const sim = runV41Engine(pastHistory, mode, ticketsPerContest, 15, false, 1);
    const matrixHits = sim.analysis.matrix19.filter((n) => actualSet.has(n)).length;

    let bestTicketHits = 0;
    let tickets11 = 0;
    let tickets12 = 0;
    let tickets13 = 0;
    let tickets14 = 0;
    let tickets15 = 0;

    for (const t of sim.tickets) {
      const h = t.filter((n) => actualSet.has(n)).length;
      if (h > bestTicketHits) bestTicketHits = h;
      if (h === 11) tickets11++;
      else if (h === 12) tickets12++;
      else if (h === 13) tickets13++;
      else if (h === 14) tickets14++;
      else if (h === 15) tickets15++;
    }

    rounds.push({
      contestNumber: targetDraw.contest_number,
      state: sim.analysis.state,
      matrixHits,
      bestTicketHits,
      tickets11,
      tickets12,
      tickets13,
      tickets14,
      tickets15,
    });
  }

  const testedContests = Math.max(1, rounds.length);
  const avgMatrixHits = Number(
    (rounds.reduce((acc, r) => acc + r.matrixHits, 0) / testedContests).toFixed(1)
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
