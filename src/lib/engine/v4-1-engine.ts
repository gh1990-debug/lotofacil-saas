export * from './engine-core';

import {
  analyzeRegime,
  applyMirrorShield,
  buildStratifiedMatrix,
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
  getAffinityBonus,
  getHammingDistance,
  getRow,
  HistoricalDraw,
  passesCoreFilter,
  passesElasticFilter,
  ScoredNumber,
  scoreNumbers,
  TicketOutput,
} from './engine-core';
import { runElasticFullEngine } from './elastic-full-engine';
import {
  applyOrganicExclusionAnomalies,
  applyOrganicTicketAnomalies,
} from './organic-anomaly-mutator';
import { runSniper15Engine } from './sniper-15-engine';

function generateCombinations(pool: number[], k: number): number[][] {
  const results: number[][] = [];
  const current: number[] = [];

  function backtrack(start: number) {
    if (current.length === k) {
      results.push([...current]);
      return;
    }
    const maxStart = pool.length - (k - current.length);
    for (let i = start; i <= maxStart; i++) {
      current.push(pool.at(i)!);
      backtrack(i + 1);
      current.pop();
    }
  }

  backtrack(0);
  return results;
}

function encodePairs(varList: number[]): number[] {
  const keys: number[] = [];
  for (let i = 0; i < varList.length - 1; i++) {
    const a = varList.at(i)!;
    for (let j = i + 1; j < varList.length; j++) {
      const b = varList.at(j)!;
      keys.push((a << 5) | b);
    }
  }
  return keys;
}
function selectGravitationalPure(
  activeMatrix: number[],
  leaders: number[],
  satellites: number[],
  scoreMap: Map<number, number>,
  K: number,
  diversify: boolean,
  batch: number,
  effectiveSeed: number,
  isDynamicClick: boolean
): { tickets: number[][]; elasticStartIndex: number } {
  const allCandidates = generateCombinations(activeMatrix, 15);
  const leaderSet = new Set(leaders);
  const satelliteSet = new Set(satellites);
  const rng = createSeededRng(effectiveSeed);

  const enriched = allCandidates.map((card) => {
    const cardSet = new Set(card);
    const compVars = activeMatrix.filter((v) => !cardSet.has(v));
    const compKey = compVars.join('-');
    const compPairs = encodePairs(compVars);

    let leaderCount = 0;
    let satCount = 0;
    let baseScore = getAffinityBonus(card) + (isDynamicClick ? rng() * 0.22 : 0);

    for (const n of card) {
      if (leaderSet.has(n)) leaderCount++;
      if (satelliteSet.has(n)) satCount++;
      let sc = scoreMap.get(n) || 0;
      if (diversify && batch >= 2) {
        const wave = ((n * 7 + batch * 13) % 11) * 0.012;
        sc += wave;
      }
      baseScore += sc;
    }

    return {
      card,
      compKey,
      compPairs,
      leaderCount,
      satCount,
      baseScore,
      coreOk: passesCoreFilter(card),
      elasticOk: passesElasticFilter(card),
    };
  });

  enriched.sort((a, b) => b.baseScore - a.baseScore);

  const startOffset =
    isDynamicClick && enriched.length > 1
      ? Math.floor(rng() * Math.min(24, enriched.length))
      : 0;
  const scanPool =
    startOffset > 0
      ? [...enriched.slice(startOffset), ...enriched.slice(0, startOffset)]
      : enriched;

  const selected: number[][] = [];
  const selectedKeys = new Set<string>();
  const numFreq = new Map<number, number>();
  const coveredCompKeys = new Set<string>();
  const coveredCompPairs = new Set<number>();

  const attackLimit = Math.ceil(0.7 * K);
  const strictCap = K >= 3 ? Math.max(1, Math.floor(0.8 * K)) : K;
  const relaxedCap = K >= 3 ? Math.max(1, Math.floor(0.8 * K)) : K;
  let elasticStartIndex = attackLimit;

  for (let i = 0; i < K; i++) {
    const isAttackPhase = i < attackLimit;
    const tiers = Array.of(
      { useCore: isAttackPhase, cap: strictCap, hamming: 3 },
      { useCore: isAttackPhase, cap: relaxedCap, hamming: 3 },
      { useCore: false, cap: relaxedCap, hamming: 3 },
      { useCore: false, cap: K - 1, hamming: 3 }
    );

    let chosenItem: (typeof scanPool)[number] | null = null;

    for (const tier of tiers) {
      let bestGain = -999999;

      for (const item of scanPool) {
        const key = item.card.join('-');
        if (selectedKeys.has(key)) continue;
        if (tier.useCore ? !item.coreOk : !item.elasticOk) continue;

        let capOk = true;
        for (const n of item.card) {
          if ((numFreq.get(n) || 0) + 1 > Math.max(1, tier.cap)) {
            capOk = false;
            break;
          }
        }
        if (!capOk) continue;

        let hammingOk = true;
        for (const prev of selected) {
          if (getHammingDistance(item.card, prev) < tier.hamming) {
            hammingOk = false;
            break;
          }
        }
        if (!hammingOk) continue;

        let novelty = coveredCompKeys.has(item.compKey) ? 0 : 10.0;
        for (const pk of item.compPairs) {
          if (!coveredCompPairs.has(pk)) novelty += 2.0;
        }

        let gravityBonus = 0;
        if (isAttackPhase) {
          gravityBonus =
            item.leaderCount >= 7 && item.leaderCount <= 8
              ? 6.5
              : item.leaderCount * 0.7;
        } else {
          let uncoveredSat = 0;
          for (const n of item.card) {
            if (satelliteSet.has(n) && (numFreq.get(n) || 0) === 0) uncoveredSat++;
          }
          gravityBonus = uncoveredSat * 4.5 + item.satCount * 0.6;
        }

        const totalGain = novelty + gravityBonus + item.baseScore * 0.45;
        if (totalGain > bestGain) {
          bestGain = totalGain;
          chosenItem = item;
        }
      }

      if (chosenItem) {
        if (!chosenItem.coreOk && i < elasticStartIndex) {
          elasticStartIndex = i;
        }
        break;
      }
    }

    if (!chosenItem) break;
    selected.push(chosenItem.card);
    selectedKeys.add(chosenItem.card.join('-'));
    coveredCompKeys.add(chosenItem.compKey);
    for (const pk of chosenItem.compPairs) coveredCompPairs.add(pk);
    for (const n of chosenItem.card) {
      numFreq.set(n, (numFreq.get(n) || 0) + 1);
    }
  }

  return { tickets: selected, elasticStartIndex };
}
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
      : activeMatrixSeed(scores, batch);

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

  const tryPick = (requireCore: boolean, hammingMin: number, enforceCap: boolean) => {
    for (const cand of candidates) {
      if (selected.length >= K) break;
      if (selected.some((ex) => ex.join('-') === cand.join('-'))) continue;
      if (requireCore ? !passesCoreFilter(cand) : !passesElasticFilter(cand)) continue;
      if (selected.some((ex) => getHammingDistance(cand, ex) < hammingMin)) continue;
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

  tryPick(true, 3, true);
  if (selected.length < K) tryPick(false, 3, true);
  if (selected.length < K) tryPick(false, 3, false);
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

function activeMatrixSeed(scores: ScoredNumber[], batch: number): number {
  return scores.slice(0, 19).reduce((a, b) => a + b.num, 23) + batch * 19;
}
function runPureGravitationalInternal(
  history: DrawRecord[],
  params: EngineParams
): EngineResult {
  const { sorted, regime, bankrollSensor, avgRep2, stateReason, lastDraw, prevDraw } =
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

  const K = Math.max(1, Math.min(100, Number(params.ticketCount || 10)));
  const S = Math.max(15, Math.min(20, Number(params.ticketSize || 15)));
  const diversify = Boolean(params.diversifyBolao);
  const batch = Math.max(1, Number(params.batchNumber || 1));
  const targetConcurso = lastDraw.contest_number + 1;
  const isDynamicClick = params.variationSeed !== undefined;
  const effectiveSeed = isDynamicClick ? Number(params.variationSeed) : targetConcurso;

  const cutP = regime === 'CACA' ? 1 : 2;
  const cutA = regime === 'CACA' ? 5 : 4;

  let activeMatrix: number[] = [];
  let activeExcluded: number[] = [];
  let leaders: number[] = [];
  let satellites: number[] = [];
  let eiNumbers: number[] = [];
  let exclusionPattern = 'Clássico';

  if (params.disableAnomalies) {
    const built = buildStratifiedMatrix(lastDraw, scores, 19, cutP, cutA);
    activeMatrix = built.matrix;
    activeExcluded = built.excluded;
    leaders = built.leaders;
    satellites = built.satellites;
    eiNumbers = built.eiNumbers;
  } else {
    const org = applyOrganicExclusionAnomalies(
      lastDraw.numbers,
      prevDraw.numbers,
      scores,
      19,
      cutP,
      cutA,
      targetConcurso,
      effectiveSeed
    );
    activeMatrix = org.matrix;
    activeExcluded = org.excluded;
    leaders = org.leaders;
    satellites = org.satellites;
    eiNumbers = org.eiNumbers;
    exclusionPattern = org.appliedExclusionAnomaly;
  }

  const cover = selectGravitationalPure(
    activeMatrix,
    leaders,
    satellites,
    scoreMap,
    K,
    diversify,
    batch,
    effectiveSeed,
    isDynamicClick
  );

  let mutated15 = [...cover.tickets];
  let ticketBlocks: string[] = ['Clássico (100%)'];
  if (!params.disableAnomalies && cover.tickets.length >= 2) {
    const mut = applyOrganicTicketAnomalies(
      cover.tickets,
      activeMatrix,
      activeExcluded,
      [],
      scores,
      'v4_1_pure',
      targetConcurso,
      effectiveSeed
    );
    mutated15 = [...mut.tickets];
    ticketBlocks = mut.appliedBlocks;
  }

  if (mutated15.length >= 2) {
    const repairPool = generateCombinations(activeMatrix, 15)
      .filter((c) => passesElasticFilter(c))
      .sort((a, b) => {
        const sa = a.reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0);
        const sb = b.reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0);
        return sb - sa;
      });
    const strictMaxCap = Math.max(2, Math.floor(0.8 * K));

    const freqWithout = (list: number[][], num: number, skipIdx: number): number => {
      let count = 0;
      for (let idx = 0; idx < list.length; idx++) {
        if (idx !== skipIdx && list.at(idx)!.includes(num)) count++;
      }
      return count;
    };

    for (let i = 0; i < mutated15.length - 1; i++) {
      for (let j = i + 1; j < mutated15.length; j++) {
        if (getHammingDistance(mutated15.at(i)!, mutated15.at(j)!) < 3) {
          const replacement = repairPool.find((cand) => {
            for (let idx = 0; idx < mutated15.length; idx++) {
              if (idx !== j && getHammingDistance(cand, mutated15.at(idx)!) < 3) {
                return false;
              }
            }
            if (K >= 4) {
              for (const n of cand) {
                if (freqWithout(mutated15, n, j) + 1 > strictMaxCap) {
                  return false;
                }
              }
            }
            return true;
          });
          if (replacement) {
            mutated15[j] = [...replacement].sort((a, b) => a - b);
          }
        }
      }
    }
  }
  const useMirror =
    K >= 15 || (K >= 6 && K <= 14 && Boolean(params.useMirrorShield));
  let processed15 = mutated15;
  let mirrorCardIndices: number[] = [];

  if (useMirror && mutated15.length > 0) {
    const shield = applyMirrorShield(
      mutated15,
      activeMatrix,
      activeExcluded,
      [],
      0.2
    );
    processed15 = shield.tickets;
    mirrorCardIndices = shield.mirrorCardIndices;
  }

  const lotQuality = evaluateLotQuality(
    processed15,
    activeMatrix,
    activeExcluded,
    [],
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
      : idx >= cover.elasticStartIndex
      ? 'Banda Elástica'
      : 'Núcleo';
    return { numbers: nums, layer, sum, odd, even: nums.length - odd, frame };
  });

  const topAvg =
    activeMatrix
      .slice(0, 15)
      .reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0) / 15;
  const convergenceIndex = Math.min(97, Math.max(68, Math.round(62 + topAvg * 48)));
  const anomalySummary = { exclusionPattern, ticketBlocks };

  const analysis = {
    state: regime,
    regime,
    stateReason,
    avgRep2,
    targetContestNumber: targetConcurso,
    eiNumbers,
    excluded6: activeExcluded,
    excluded: activeExcluded,
    matrix19: activeMatrix,
    fixedNumbers: [],
    leaders,
    satellites,
    convergenceIndex,
    batchNumber: batch,
    diversifyBolao: diversify,
    mirrorShieldActive: mirrorCardIndices.length > 0,
    mirrorCardIndices,
    bankrollSensor,
    exhaustedBlocked,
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

  if (params.mode === 'sniper_15') {
    return runSniper15Engine(draws, params);
  }
  if (params.mode === 'v4_1_elastic_full') {
    return runElasticFullEngine(draws, params);
  }
  if (params.mode === 'custom_lab') {
    return runCustomLabInternal(draws, params);
  }
  return runPureGravitationalInternal(draws, params);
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
