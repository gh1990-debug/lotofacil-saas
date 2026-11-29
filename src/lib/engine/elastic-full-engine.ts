import {
  analyzeRegime,
  applyMirrorShield,
  buildStratifiedMatrix,
  calculateEntrySelectivity,
  createSeededRng,
  detectConsecutiveMatrixMisses,
  DrawRecord,
  EngineParams,
  EngineResult,
  evaluateLotQuality,
  expandTicketSize,
  FRAME_SET,
  getAffinityBonus,
  getHammingDistance,
  getRow,
  passesCoreFilter,
  passesElasticFilter,
  ScoredNumber,
  scoreNumbers,
  TicketOutput,
} from './engine-core';
import {
  applyOrganicExclusionAnomalies,
  applyOrganicTicketAnomalies,
} from './organic-anomaly-mutator';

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

function selectElasticFixed(
  matItems: ScoredNumber[],
  desiredCount: number,
  maxPerRow: number,
  keepTopCount: number,
  diversify: boolean,
  batch: number,
  requireAllPresent: boolean
): number[] {
  const safeCount = desiredCount <= 1 ? 2 : desiredCount;
  const maxAbsentAllowed = requireAllPresent ? 0 : 1;

  const warmEligible = matItems.filter(
    (item) =>
      !item.exhaustedBlocked &&
      item.absence < 3 &&
      (!requireAllPresent || item.wasPresent)
  );
  const fallbackEligible = matItems.filter(
    (item) => item.absence < 3 && (!requireAllPresent || item.wasPresent)
  );
  const pool =
    warmEligible.length >= safeCount
      ? warmEligible
      : fallbackEligible.length >= safeCount
      ? fallbackEligible
      : matItems.filter((item) => !requireAllPresent || item.wasPresent);

  const anchor: number[] = [];
  const rowCounts = Array.of(0, 0, 0, 0, 0);
  let absentFixedCount = 0;

  const canPickItem = (item: ScoredNumber): boolean => {
    const r = getRow(item.num);
    if (rowCounts[r] >= maxPerRow) return false;
    if (!item.wasPresent && absentFixedCount >= maxAbsentAllowed) return false;
    return true;
  };

  if (diversify && batch >= 2 && keepTopCount > 0) {
    for (const item of pool) {
      if (anchor.length >= keepTopCount) break;
      if (canPickItem(item)) {
        anchor.push(item.num);
        rowCounts[getRow(item.num)]++;
        if (!item.wasPresent) absentFixedCount++;
      }
    }
  }

  const remainingPool = pool.filter((item) => !anchor.includes(item.num));
  const offset =
    diversify && batch >= 2 && remainingPool.length > 0
      ? ((batch - 1) * 2) % remainingPool.length
      : 0;
  const rotated =
    offset > 0
      ? [...remainingPool.slice(offset), ...remainingPool.slice(0, offset)]
      : remainingPool;

  const picked = [...anchor];
  for (const item of rotated) {
    if (picked.length >= safeCount) break;
    if (canPickItem(item)) {
      picked.push(item.num);
      rowCounts[getRow(item.num)]++;
      if (!item.wasPresent) absentFixedCount++;
    }
  }

  if (picked.length < safeCount) {
    for (const item of pool) {
      if (picked.length >= safeCount) break;
      if (
        !picked.includes(item.num) &&
        (item.wasPresent || absentFixedCount < maxAbsentAllowed)
      ) {
        picked.push(item.num);
        if (!item.wasPresent) absentFixedCount++;
      }
    }
  }

  return picked.sort((a, b) => a - b);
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

function selectGreedyComplementCover(
  allCandidates: number[][],
  varsPool: number[],
  fixedNumbers: number[],
  scoreMap: Map<number, number>,
  K: number,
  effectiveSeed: number,
  isDynamicClick: boolean
): { tickets: number[][]; elasticStartIndex: number } {
  const fixedSet = new Set(fixedNumbers);
  const varSet = new Set(varsPool);
  const rng = createSeededRng(effectiveSeed);

  const enriched = allCandidates.map((card) => {
    const cardSet = new Set(card);
    const cardVars = card.filter((n) => varSet.has(n));
    const compVars = varsPool.filter((v) => !cardSet.has(v));
    const compKey = compVars.join('-');
    const compPairs = encodePairs(compVars);
    const jitter = isDynamicClick ? rng() * 0.22 : 0;
    const baseScore =
      card.reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0) +
      getAffinityBonus(card) +
      jitter;
    return {
      card,
      cardVars,
      compKey,
      compPairs,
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
  const varFreq = new Map<number, number>();
  const coveredCompKeys = new Set<string>();
  const coveredCompPairs = new Set<number>();

  const coreLimit = Math.ceil(0.8 * K);
  const strictCap = K >= 4 ? Math.max(2, Math.floor(0.8 * K)) : K;
  const relaxedCap = K >= 4 ? Math.max(2, Math.floor(0.8 * K)) : K;
  let elasticStartIndex = coreLimit;

  for (let i = 0; i < K; i++) {
    const wantCore = i < coreLimit;
    const tiers = Array.of(
      { useCore: wantCore, cap: strictCap, hamming: 3 },
      { useCore: wantCore, cap: relaxedCap, hamming: 3 },
      { useCore: false, cap: relaxedCap, hamming: 3 },
      { useCore: false, cap: relaxedCap, hamming: 2 },
      { useCore: false, cap: K - 1, hamming: 2 }
    );

    let chosenItem: (typeof scanPool)[number] | null = null;

    for (const tier of tiers) {
      let bestGain = -999999;

      for (const item of scanPool) {
        const key = item.card.join('-');
        if (selectedKeys.has(key)) continue;
        if (tier.useCore ? !item.coreOk : !item.elasticOk) continue;

        let capOk = true;
        for (const v of item.cardVars) {
          if (!fixedSet.has(v) && (varFreq.get(v) || 0) + 1 > Math.max(1, tier.cap)) {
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

        let novelty = coveredCompKeys.has(item.compKey) ? 0 : 14.0;
        for (const pk of item.compPairs) {
          if (!coveredCompPairs.has(pk)) novelty += 2.5;
        }

        const totalGain = novelty + item.baseScore * 0.4;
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
    for (const v of chosenItem.cardVars) {
      varFreq.set(v, (varFreq.get(v) || 0) + 1);
    }
  }

  return { tickets: selected, elasticStartIndex };
}
export function runElasticFullEngine(
  history: DrawRecord[],
  params: EngineParams
): EngineResult {
  const { sorted, regime, bankrollSensor, avgRep2, stateReason, lastDraw, prevDraw } =
    analyzeRegime(history);
  const scores = scoreNumbers(sorted);
  const scoreMap = new Map<number, number>(scores.map((s) => [s.num, s.score]));
  const scoreObjMap = new Map<number, ScoredNumber>(scores.map((s) => [s.num, s]));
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

  const matItems = activeMatrix.map((n) => scoreObjMap.get(n)!);
  const fixedNumbers =
    regime === 'CACA'
      ? selectElasticFixed(matItems, 4, 2, 2, diversify, batch, false)
      : selectElasticFixed(matItems, 2, 1, 1, diversify, batch, true);

  const varsPool = activeMatrix.filter((d) => !fixedNumbers.includes(d));
  const neededVars = 15 - fixedNumbers.length;
  const varCombos = generateCombinations(varsPool, neededVars);
  const allCandidates = varCombos.map((vc) =>
    [...fixedNumbers, ...vc].sort((a, b) => a - b)
  );

  const cover = selectGreedyComplementCover(
    allCandidates,
    varsPool,
    fixedNumbers,
    scoreMap,
    K,
    effectiveSeed,
    isDynamicClick
  );

  let mutated15 = cover.tickets;
  let ticketBlocks: string[] = ['Clássico (100%)'];
  if (!params.disableAnomalies && cover.tickets.length >= 2) {
    const mut = applyOrganicTicketAnomalies(
      cover.tickets,
      activeMatrix,
      activeExcluded,
      fixedNumbers,
      scores,
      'v4_1_elastic_full',
      targetConcurso,
      effectiveSeed
    );
    mutated15 = mut.tickets;
    ticketBlocks = mut.appliedBlocks;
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
      fixedNumbers,
      0.3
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
      : idx >= cover.elasticStartIndex
      ? 'Banda Elástica'
      : 'Núcleo';
    return { numbers: nums, layer, sum, odd, even: nums.length - odd, frame };
  });

  const topAvg =
    activeMatrix
      .slice(0, 15)
      .reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0) / 15;
  const convergenceIndex = Math.min(
    97,
    Math.max(68, Math.round(62 + topAvg * 48))
  );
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
    fixedNumbers,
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
