export * from './engine-core';

import {
  analyzeRegime,
  applyMirrorShield,
  calculateEntrySelectivity,
  createSeededRng,
  CustomLabOptions,
  detectConsecutiveMatrixMisses,
  DrawRecord,
  EngineParams,
  EngineResult,
  EngineRunOutput,
  evaluateLotQuality,
  expandTicketSize,
  FRAME_SET,
  getHammingDistance,
  getRow,
  HistoricalDraw,
  passesCoreFilter,
  passesElasticFilter,
  ScoredNumber,
  scoreNumbers,
  TicketOutput,
} from './engine-core';
import { runLotoEngineV5 } from '../lotofacil-engine';
function selectCustomFixed(
  matItems: ScoredNumber[],
  desiredCount: number,
  diversify: boolean,
  batch: number
): number[] {
  if (desiredCount <= 0) return [];
  const safeCount = desiredCount === 1 ? 2 : desiredCount;
  const eligible = matItems.filter(
    (item) => !item.exhaustedBlocked && item.absence < 3
  );
  const pool = eligible.length >= safeCount ? eligible : matItems;

  const offset =
    diversify && batch >= 2 && pool.length > safeCount
      ? ((batch - 1) * 2) % pool.length
      : 0;
  const rotated =
    offset > 0 ? [...pool.slice(offset), ...pool.slice(0, offset)] : pool;

  const picked: number[] = [];
  const rowCounts = Array.of(0, 0, 0, 0, 0);

  for (const item of rotated) {
    if (picked.length >= safeCount) break;
    const r = getRow(item.num);
    if (rowCounts[r] < 2) {
      picked.push(item.num);
      rowCounts[r]++;
    }
  }

  for (const item of rotated) {
    if (picked.length >= safeCount) break;
    if (!picked.includes(item.num)) picked.push(item.num);
  }

  return picked.sort((a, b) => a - b);
}

function runCustomLabInternal(
  history: DrawRecord[],
  params: EngineParams
): EngineResult {
  const { sorted, regime, bankrollSensor, avgRep2, stateReason, lastDraw } =
    analyzeRegime(history);
  const scores = scoreNumbers(sorted);
  const scoreMap = new Map<number, number>(scores.map((s) => [s.num, s.score]));
  const autoMisses = detectConsecutiveMatrixMisses(sorted);
  const entryAdvisory = calculateEntrySelectivity(
    regime,
    bankrollSensor,
    avgRep2,
    params,
    autoMisses
  );
  const exhaustedBlocked = scores
    .filter((s) => s.exhaustedBlocked)
    .map((s) => s.num);

  const opts = params.customOptions;
  const K = Math.max(1, Math.min(100, Number(opts?.ticketCount || params.ticketCount || 10)));
  const S = Math.max(15, Math.min(20, Number(opts?.ticketSize || params.ticketSize || 15)));
  const matrixLen = Math.max(17, Math.min(25, Number(opts?.matrixSize || 19)));
  const fixedLen = Math.max(0, Math.min(10, Number(opts?.fixedCount ?? 5)));
  const diversify = Boolean(opts?.diversifyBolao ?? params.diversifyBolao);
  const batch = Math.max(1, Number(opts?.batchNumber || params.batchNumber || 1));
  const rawSeed = opts?.variationSeed ?? params.variationSeed;
  const effectiveSeed =
    rawSeed !== undefined
      ? Number(rawSeed)
      : scores.slice(0, 19).reduce((a, b) => a + b.num, 23) + batch * 19;

  const matItems = scores.slice(0, matrixLen);
  const excItems = scores.slice(matrixLen);
  const activeMatrix = matItems.map((i) => i.num);
  const activeExcluded = excItems.map((i) => i.num);
  const fixedNumbers = selectCustomFixed(matItems, fixedLen, diversify, batch);
  const varsPool = activeMatrix.filter((n) => !fixedNumbers.includes(n));

  const weightedPool: number[] = [];
  varsPool.forEach((num, idx) => {
    const w = Math.max(1, 12 - Math.floor(idx / 2));
    for (let k = 0; k < w; k++) weightedPool.push(num);
  });

  const nextRand = createSeededRng(effectiveSeed);
  const candidates: number[][] = [];
  const seen = new Set<string>();
  let attempts = 0;
  while (candidates.length < 2400 && attempts < 30000) {
    attempts++;
    const chosen = new Set<number>(fixedNumbers);
    let guard = 0;
    while (chosen.size < 15 && guard < 150 && weightedPool.length > 0) {
      guard++;
      chosen.add(weightedPool.at(Math.floor(nextRand() * weightedPool.length))!);
    }
    if (chosen.size !== 15) continue;
    const sortedCard = Array.from(chosen).sort((a, b) => a - b);
    const key = sortedCard.join('-');
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(sortedCard);
  }

  candidates.sort((a, b) => {
    const sa = a.reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0);
    const sb = b.reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0);
    return sb - sa;
  });

  const selected: number[][] = [];
  const coreLimit = Math.ceil(0.8 * K);
  const maxVarCap = K >= 4 ? Math.max(2, Math.floor(0.8 * K)) : K;
  const varFreq = new Map<number, number>();
  const fixedSet = new Set(fixedNumbers);

  const tryPick = (requireCore: boolean, enforceCap: boolean) => {
    for (const cand of candidates) {
      if (selected.length >= K) break;
      if (selected.some((ex) => ex.join('-') === cand.join('-'))) continue;
      if (requireCore ? !passesCoreFilter(cand) : !passesElasticFilter(cand)) continue;
      if (selected.some((ex) => getHammingDistance(cand, ex) < 3)) continue;
      if (enforceCap) {
        const over = cand.some(
          (n) => !fixedSet.has(n) && (varFreq.get(n) || 0) + 1 > maxVarCap
        );
        if (over) continue;
      }
      selected.push(cand);
      for (const n of cand) varFreq.set(n, (varFreq.get(n) || 0) + 1);
    }
  };

  tryPick(true, true);
  if (selected.length < K) tryPick(false, true);
  if (selected.length < K) tryPick(false, false);

  const useMirror =
    K >= 15 ||
    (K >= 6 && K <= 14 && Boolean(opts?.useMirrorShield ?? params.useMirrorShield));
  let processed15 = selected;
  let mirrorCardIndices: number[] = [];
  if (useMirror && selected.length > 0 && activeExcluded.length >= 2) {
    const shield = applyMirrorShield(
      selected,
      activeMatrix,
      activeExcluded,
      fixedNumbers,
      0.2
    );
    processed15 = shield.tickets;
    mirrorCardIndices = shield.mirrorCardIndices;
  }

  const lotQuality = evaluateLotQuality(
    processed15,
    activeMatrix,
    activeExcluded,
    fixedNumbers,
    lastDraw,
    scores
  );

  const mirrorSet = new Set(mirrorCardIndices);
  const finalTickets =
    S > 15
      ? expandTicketSize(processed15, activeMatrix, activeExcluded, S)
      : processed15;

  const detailedTickets: TicketOutput[] = finalTickets.map((nums, idx) => {
    const sum = nums.reduce((a, b) => a + b, 0);
    const odd = nums.filter((n) => n % 2 !== 0).length;
    const frame = nums.filter((n) => FRAME_SET.has(n)).length;
    const layer: TicketOutput['layer'] = mirrorSet.has(idx)
      ? 'Espelho ei'
      : idx >= coreLimit
      ? 'Banda Elástica'
      : 'Núcleo';
    return { numbers: nums, layer, sum, odd, even: nums.length - odd, frame };
  });

  const topAvg =
    activeMatrix
      .slice(0, 15)
      .reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0) / 15;
  const convergenceIndex = Math.min(97, Math.max(68, Math.round(62 + topAvg * 48)));

  const analysis = {
    state: regime,
    regime,
    stateReason,
    avgRep2,
    targetContestNumber: lastDraw.contest_number + 1,
    eiNumbers: activeExcluded.slice(0, 2),
    excluded6: activeExcluded,
    excluded: activeExcluded,
    matrix19: activeMatrix,
    fixedNumbers,
    leaders: activeMatrix.slice(0, 9),
    satellites: activeMatrix.slice(9),
    convergenceIndex,
    batchNumber: batch,
    diversifyBolao: diversify,
    mirrorShieldActive: mirrorCardIndices.length > 0,
    mirrorCardIndices,
    bankrollSensor,
    exhaustedBlocked,
    entryAdvisory,
    lotQuality,
  };

  return {
    analysis,
    tickets: finalTickets,
    detailedTickets,
    entryAdvisory,
    lotQuality,
  };
}
export function runV41Engine(
  draws: HistoricalDraw[],
  modeOrParams:
    | 'v4_1_elastic_full'
    | 'v4_1_pure'
    | 'custom_lab'
    | 'sniper_15'
    | EngineParams,
  ticketCount = 10,
  ticketSize = 15,
  diversifyBolao = false,
  batchNumber = 1,
  extraParams?: Partial<EngineParams>
): EngineRunOutput {
  const params: EngineParams =
    typeof modeOrParams === 'object'
      ? modeOrParams
      : {
          mode: modeOrParams,
          ticketCount,
          ticketSize,
          diversifyBolao,
          batchNumber,
          ...extraParams,
        };

  if (params.mode === 'custom_lab') {
    return runCustomLabInternal(draws, params);
  }

  const { sorted, regime, bankrollSensor, avgRep2, lastDraw } = analyzeRegime(draws);
  const scores = scoreNumbers(sorted);
  const scoreMap = new Map<number, number>(scores.map((s) => [s.num, s.score]));
  const autoMisses = detectConsecutiveMatrixMisses(sorted);
  const entryAdvisory = calculateEntrySelectivity(
    regime,
    bankrollSensor,
    avgRep2,
    params,
    autoMisses
  );

  const K = Math.max(1, Math.min(100, Number(params.ticketCount || 10)));
  const S = Math.max(15, Math.min(20, Number(params.ticketSize || 15)));
  const useEi = K >= 15 || (K >= 6 && Boolean(params.useMirrorShield));

    const v5 = runLotoEngineV5({
    draws,
    mode: params.mode || 'v4_1_pure',
    ticketCount: K,

    ticketSize: S,
    variationSeed: params.variationSeed,
    useEi,
    diversifyBolao: Boolean(params.diversifyBolao),
    batchNumber: Math.max(1, Number(params.batchNumber || 1)),
    isBacktest: Boolean(params.disableAnomalies),
  });

  const finalTickets =
    S > 15
      ? expandTicketSize(v5.tickets, v5.matrix19, v5.excluded6, S)
      : v5.tickets;

  const mirrorSet = new Set(v5.mirrorCardIndices);
  const detailedTickets: TicketOutput[] = finalTickets.map((nums, idx) => {
    const sum = nums.reduce((a, b) => a + b, 0);
    const odd = nums.filter((n) => n % 2 !== 0).length;
    const frame = nums.filter((n) => FRAME_SET.has(n)).length;
    const layer: TicketOutput['layer'] = mirrorSet.has(idx)
      ? 'Espelho ei'
      : idx >= Math.ceil(0.7 * K)
      ? 'Banda Elástica'
      : 'Núcleo';
    return { numbers: nums, layer, sum, odd, even: nums.length - odd, frame };
  });

  const topAvg =
    v5.matrix19
      .slice(0, 15)
      .reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0) / 15;
  const convergenceIndex = Math.min(97, Math.max(68, Math.round(62 + topAvg * 48)));

  const lotQuality = {
    score: v5.audit.score,
    warnings: v5.audit.warnings,
  };

  const anomalySummary = {
    exclusionPattern: v5.regimeInfo.regime,
    ticketBlocks: v5.appliedBlocks,
  };

  const analysis = {
    state: v5.regimeInfo.legacyState,
    regime: v5.regimeInfo.legacyState,
    regime5: v5.regimeInfo.regime,
    regimeInfo: v5.regimeInfo,
    advice: v5.advice,
    grid4x4: v5.grid4x4,
    auditV5: v5.audit,
    stateReason: v5.regimeInfo.stateReason,
    avgRep2: v5.regimeInfo.avgRep2,
    targetContestNumber: lastDraw.contest_number + 1,
    eiNumbers: v5.eiNumbers,
    excluded6: v5.excluded6,
    excluded: v5.excluded6,
    matrix19: v5.matrix19,
    fixedNumbers: v5.fixedNumbers,
    leaders: v5.leaders,
    satellites: v5.satellites,
    convergenceIndex,
    batchNumber: Math.max(1, Number(params.batchNumber || 1)),
    diversifyBolao: Boolean(params.diversifyBolao),
    mirrorShieldActive: v5.mirrorCardIndices.length > 0,
    mirrorCardIndices: v5.mirrorCardIndices,
    bankrollSensor,
    exhaustedBlocked: v5.exhaustedBlocked,
    entryAdvisory,
    anomalySummary,
    lotQuality,
  };

  return {
    analysis,
    tickets: finalTickets,
    detailedTickets,
    entryAdvisory,
    anomalySummary,
    lotQuality,
  };
}

export function runCustomLabEngine(
  draws: HistoricalDraw[],
  opts: CustomLabOptions
): EngineRunOutput {
  return runCustomLabInternal(draws, {
    mode: 'custom_lab',
    ticketCount: opts.ticketCount,
    ticketSize: opts.ticketSize,
    diversifyBolao: opts.diversifyBolao,
    batchNumber: opts.batchNumber,
    useMirrorShield: opts.useMirrorShield,
    variationSeed: opts.variationSeed,
    customOptions: opts,
  });
}

export function runBlindBacktest10(
  draws: HistoricalDraw[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure' | 'sniper_15',
  ticketsPerContest = 10
) {
  const chrono = [...draws]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .sort((a, b) => a.contest_number - b.contest_number);

  const effectiveCount = mode === 'sniper_15' ? 12 : ticketsPerContest;

  let targetIndexes: number[] = [];
  if (mode === 'sniper_15') {
    for (let idx = 3; idx < chrono.length; idx++) {
      const pastHistory = chrono.slice(0, idx);
      const { regime } = analyzeRegime(pastHistory);
      if (regime === 'CACA') {
        targetIndexes.push(idx);
      }
    }
    targetIndexes = targetIndexes.slice(-10);
  } else {
    for (let idx = Math.max(3, chrono.length - 10); idx < chrono.length; idx++) {
      targetIndexes.push(idx);
    }
  }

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

  for (const idx of targetIndexes) {
    const targetDraw = chrono.at(idx)!;
    const pastHistory = chrono.slice(0, idx);
    const actualSet = new Set(targetDraw.numbers);

    const v5Sim = runLotoEngineV5({
      draws: pastHistory,
      mode,
      ticketCount: effectiveCount,
      ticketSize: 15,
      isBacktest: true,
    });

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

    const v5Sim = runLotoEngineV5({
      draws: pastHistory,
      mode,
      ticketCount: ticketsPerContest,
      ticketSize: 15,
      isBacktest: true,
    });

    const matrixHits = v5Sim.matrix19.filter((n) => actualSet.has(n)).length;

    let bestTicketHits = 0;
    let tickets11 = 0;
    let tickets12 = 0;
    let tickets13 = 0;
    let tickets14 = 0;
    let tickets15 = 0;

    for (const t of v5Sim.tickets) {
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
      state: v5Sim.regimeInfo.regime,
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
}
