import {
  analyzeRegime,
  applyMirrorShield,
  buildStratifiedMatrix,
  calculateEntrySelectivity,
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

function selectSniperFixed(
  matItems: ScoredNumber[],
  desiredCount: number,
  maxPerRow: number,
  keepTopCount: number,
  diversify: boolean,
  batch: number
): number[] {
  const safeCount = desiredCount <= 1 ? 3 : desiredCount;
  const warmEligible = matItems.filter(
    (item) => !item.exhaustedBlocked && item.absence < 3
  );
  const fallbackEligible = matItems.filter((item) => item.absence < 3);
  const pool =
    warmEligible.length >= safeCount
      ? warmEligible
      : fallbackEligible.length >= safeCount
      ? fallbackEligible
      : matItems;

  const anchor: number[] = [];
  const rowCounts = Array.of(0, 0, 0, 0, 0);

  if (diversify && batch >= 2 && keepTopCount > 0) {
    for (const item of pool) {
      if (anchor.length >= keepTopCount) break;
      const r = getRow(item.num);
      if (rowCounts[r] < maxPerRow) {
        anchor.push(item.num);
        rowCounts[r]++;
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
    const r = getRow(item.num);
    if (rowCounts[r] < maxPerRow) {
      picked.push(item.num);
      rowCounts[r]++;
    }
  }

  if (picked.length < safeCount) {
    for (const item of pool) {
      if (picked.length >= safeCount) break;
      if (!picked.includes(item.num)) picked.push(item.num);
    }
  }

  return picked.sort((a, b) => a - b);
}
function encodeTriples(varList: number[]): number[] {
  const keys: number[] = [];
  for (let i = 0; i < varList.length - 2; i++) {
    const a = varList.at(i)!;
    for (let j = i + 1; j < varList.length - 1; j++) {
      const b = varList.at(j)!;
      for (let m = j + 1; m < varList.length; m++) {
        const c = varList.at(m)!;
        keys.push((a << 10) | (b << 5) | c);
      }
    }
  }
  return keys;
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

function selectComplementSetCover(
  allCandidates: number[][],
  varsPool: number[],
  fixedNumbers: number[],
  scoreMap: Map<number, number>,
  K: number
): { tickets: number[][]; elasticStartIndex: number } {
  const fixedSet = new Set(fixedNumbers);
  const varSet = new Set(varsPool);

  const enriched = allCandidates.map((card) => {
    const cardSet = new Set(card);
    const cardVars = card.filter((n) => varSet.has(n));
    const compVars = varsPool.filter((v) => !cardSet.has(v));
    const compKey = compVars.join('-');
    const compPairs = encodePairs(compVars);
    const varTriples = cardVars.length <= 12 ? encodeTriples(cardVars) : [];
    const baseScore =
      card.reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0) + getAffinityBonus(card);
    return {
      card,
      cardVars,
      compKey,
      compPairs,
      varTriples,
      baseScore,
      coreOk: passesCoreFilter(card),
      elasticOk: passesElasticFilter(card),
    };
  });

  enriched.sort((a, b) => b.baseScore - a.baseScore);

  const selected: number[][] = [];
  const selectedKeys = new Set<string>();
  const varFreq = new Map<number, number>();
  const coveredCompKeys = new Set<string>();
  const coveredCompPairs = new Set<number>();
  const coveredTriples = new Set<number>();

  const coreLimit = Math.ceil(0.8 * K);
  const strictCap = K >= 4 ? Math.max(2, Math.ceil(0.85 * K)) : K;
  const relaxedCap = K >= 4 ? Math.max(2, Math.ceil(0.92 * K)) : K;
  let elasticStartIndex = coreLimit;

  for (let i = 0; i < K; i++) {
    const wantCore = i < coreLimit;
    const tiers = Array.of(
      { useCore: wantCore, cap: strictCap, hamming: 3 },
      { useCore: wantCore, cap: relaxedCap, hamming: 3 },
      { useCore: false, cap: relaxedCap, hamming: 3 },
      { useCore: false, cap: relaxedCap, hamming: 2 },
      { useCore: false, cap: K, hamming: 2 }
    );

    let chosenItem: (typeof enriched)[number] | null = null;

    for (const tier of tiers) {
      let bestGain = -999999;

      for (const item of enriched) {
        const key = item.card.join('-');
        if (selectedKeys.has(key)) continue;
        if (tier.useCore ? !item.coreOk : !item.elasticOk) continue;

        let capOk = true;
        for (const v of item.cardVars) {
          if (!fixedSet.has(v) && (varFreq.get(v) || 0) + 1 > tier.cap) {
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

        let novelty = coveredCompKeys.has(item.compKey) ? 0 : 12.0;
        for (const pk of item.compPairs) {
          if (!coveredCompPairs.has(pk)) novelty += 2.2;
        }
        for (const tk of item.varTriples) {
          if (!coveredTriples.has(tk)) novelty += 0.35;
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
    for (const tk of chosenItem.varTriples) coveredTriples.add(tk);
    for (const v of chosenItem.cardVars) {
      varFreq.set(v, (varFreq.get(v) || 0) + 1);
    }
  }

  return { tickets: selected, elasticStartIndex };
}
export function runSniper15Engine(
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

  const K = Math.max(1, Math.min(100, Number(params.ticketCount || 12)));
  const S = Math.max(15, Math.min(20, Number(params.ticketSize || 15)));
  const diversify = Boolean(params.diversifyBolao);
  const batch = Math.max(1, Number(params.batchNumber || 1));
  const targetConcurso = lastDraw.contest_number + 1;

  if (regime !== 'CACA') {
    const preview = buildStratifiedMatrix(lastDraw, scores, 18, 3, 4);
    const blockedAdvisory = {
      ...entryAdvisory,
      headline: '🔒 SNIPER15 BLOQUEADO (AGUARDANDO MODO CAÇA)',
      actionMessage:
        'O modo Sniper15 exige regime CAÇA ativo (Sinal Amarelo ou Sinal Verde). Utilize o 4.1 Puro enquanto o globo estiver em Cruzeiro.',
    };
    const emptyAnalysis = {
      state: regime,
      regime,
      stateReason: 'Sniper15 exige Modo Caça (compressão térmica) ativo.',
      avgRep2,
      targetContestNumber: targetConcurso,
      eiNumbers: preview.eiNumbers,
      excluded6: preview.excluded,
      excluded: preview.excluded,
      matrix19: preview.matrix,
      fixedNumbers: [],
      leaders: preview.leaders,
      satellites: preview.satellites,
      convergenceIndex: 68,
      batchNumber: batch,
      diversifyBolao: diversify,
      mirrorShieldActive: false,
      mirrorCardIndices: [],
      bankrollSensor,
      exhaustedBlocked,
      entryAdvisory: blockedAdvisory,
    };
    return {
      analysis: emptyAnalysis,
      tickets: [],
      detailedTickets: [],
      entryAdvisory: blockedAdvisory,
    };
  }
  let activeMatrix: number[] = [];
  let activeExcluded: number[] = [];
  let fixedNumbers: number[] = [];
  let leaders: number[] = [];
  let satellites: number[] = [];
  let eiNumbers: number[] = [];
  let raw15: number[][] = [];
  let elasticStartIndex = Math.ceil(0.8 * K);
  let mirrorRatio = 0;
  let exclusionPattern = 'Clássico';

  if (K <= 15) {
    const cutP = avgRep2 >= 10.0 ? 1 : 2;
    const cutA = avgRep2 >= 10.0 ? 6 : 5;
    if (params.disableAnomalies) {
      const built = buildStratifiedMatrix(lastDraw, scores, 18, cutP, cutA);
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
        18,
        cutP,
        cutA,
        targetConcurso
      );
      activeMatrix = org.matrix;
      activeExcluded = org.excluded;
      leaders = org.leaders;
      satellites = org.satellites;
      eiNumbers = org.eiNumbers;
      exclusionPattern = org.appliedExclusionAnomaly;
    }

    const matItems = activeMatrix.map((n) => scoreObjMap.get(n)!);
    fixedNumbers = selectSniperFixed(matItems, 4, 2, 2, diversify, batch);
    const vars14 = activeMatrix.filter((d) => !fixedNumbers.includes(d));
    const varCombos = generateCombinations(vars14, 11);
    const allCandidates = varCombos.map((vc) =>
      [...fixedNumbers, ...vc].sort((a, b) => a - b)
    );

    const cover = selectComplementSetCover(
      allCandidates,
      vars14,
      fixedNumbers,
      scoreMap,
      K
    );
    raw15 = cover.tickets;
    elasticStartIndex = cover.elasticStartIndex;

    if (K === 15 || (K >= 6 && K <= 14 && Boolean(params.useMirrorShield))) {
      mirrorRatio = 0.2;
    }
  } else {
    if (params.disableAnomalies) {
      const built19 = buildStratifiedMatrix(lastDraw, scores, 19, 1, 5);
      const matItems20 = [...built19.matItems, built19.excItems.at(0)!].sort(
        (a, b) => b.score - a.score || a.num - b.num
      );
      activeMatrix = matItems20.map((i) => i.num);
      activeExcluded = built19.excluded.slice(1);
      leaders = activeMatrix.slice(0, 9);
      satellites = activeMatrix.slice(9);
      eiNumbers = activeExcluded.slice(0, 2);
    } else {
      const org = applyOrganicExclusionAnomalies(
        lastDraw.numbers,
        prevDraw.numbers,
        scores,
        20,
        1,
        5,
        targetConcurso
      );
      activeMatrix = org.matrix;
      activeExcluded = org.excluded;
      leaders = org.leaders;
      satellites = org.satellites;
      eiNumbers = org.eiNumbers;
      exclusionPattern = org.appliedExclusionAnomaly;
    }

    const matItems20 = activeMatrix.map((n) => scoreObjMap.get(n)!);
    fixedNumbers = selectSniperFixed(matItems20, 3, 1, 1, diversify, batch);
    const vars17 = activeMatrix.filter((d) => !fixedNumbers.includes(d));
    const varCombos = generateCombinations(vars17, 12);
    const allCandidates = varCombos.map((vc) =>
      [...fixedNumbers, ...vc].sort((a, b) => a - b)
    );

    const cover = selectComplementSetCover(
      allCandidates,
      vars17,
      fixedNumbers,
      scoreMap,
      K
    );
    raw15 = cover.tickets;
    elasticStartIndex = cover.elasticStartIndex;
    mirrorRatio = 0.2;
  }
  let mutated15 = raw15;
  let ticketBlocks: string[] = ['Clássico (100%)'];
  if (!params.disableAnomalies && raw15.length >= 2) {
    const mut = applyOrganicTicketAnomalies(
      raw15,
      activeMatrix,
      activeExcluded,
      fixedNumbers,
      scores,
      'sniper_15',
      targetConcurso
    );
    mutated15 = mut.tickets;
    ticketBlocks = mut.appliedBlocks;
  }

  let processed15 = mutated15;
  let mirrorCardIndices: number[] = [];

  if (mirrorRatio > 0 && mutated15.length > 0) {
    const shield = applyMirrorShield(
      mutated15,
      activeMatrix,
      activeExcluded,
      fixedNumbers,
      mirrorRatio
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
      : idx >= elasticStartIndex
      ? 'Banda Elástica'
      : 'Núcleo';
    return { numbers: nums, layer, sum, odd, even: nums.length - odd, frame };
  });

  const topAvg =
    activeMatrix
      .slice(0, 15)
      .reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0) / 15;
  const convergenceIndex = Math.min(
    98,
    Math.max(72, Math.round(65 + topAvg * 48))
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
