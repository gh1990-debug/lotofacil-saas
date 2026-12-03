import {
  balanceAntiMonopolyCap,
  enforceTailEiContainment,
  getMaxConsecutive,
  isStructurallyValidCard,
  TicketFilterSpec,
} from './anomaly-mutator';
import {
  buildGrid4x4,
  buildOptimizedMatrix19,
  computeNumberMetrics,
  createMulberry32,
  FRAME_SET,
  getCol,
  getHammingDistance,
  getRow,
  hashSeed,
  PRIMES_SET,
} from './core';
import {
  Grid4x4,
  HistoricalDraw,
  Matrix19Result,
  NumberMetrics,
  RegimeDetection,
} from './types';

export interface ElasticBlocks4 {
  b1: number[];
  b2: number[];
  b3: number[];
  b4: number[];
  b4Pinned2: number[];
  cascataCount: number;
  ponteCount: number;
}

export interface ElasticEngineResult {
  tickets: number[][];
  fixedNumbers: number[];
  matrixRes: Matrix19Result;
  grid4x4: Grid4x4;
  elasticBlocks: ElasticBlocks4;
  metricsDesc: NumberMetrics[];
  appliedBlocks: string[];
  mirrorCardIndices: number[];
}

export function selectElasticFixedByRegime(
  matrix19: number[],
  metricsDesc: NumberMetrics[],
  regimeInfo: RegimeDetection,
  diversifyBolao = false,
  batchNumber = 1,
  userSeed?: number
): number[] {
  const matSet = new Set(matrix19);
  const matMetrics = metricsDesc.filter((m) => matSet.has(m.num));
  const { regime } = regimeInfo;

  const sortWithFloorPriority = (list: NumberMetrics[]) =>
    [...list].sort((a, b) => {
      const aFloor =
        a.freq30 >= 20 && a.freq15 >= 10 && a.streak >= 1 && a.streak <= 2 ? 1 : 0;
      const bFloor =
        b.freq30 >= 20 && b.freq15 >= 10 && b.streak >= 1 && b.streak <= 2 ? 1 : 0;
      if (aFloor !== bFloor) return bFloor - aFloor;
      return b.score - a.score || a.num - b.num;
    });

  const pickDistinctRows = (
    pool: NumberMetrics[],
    count: number,
    already: number[]
  ): number[] => {
    const orderedPool = sortWithFloorPriority(pool);
    const chosen = [...already];
    const usedRows = new Set(chosen.map((n) => getRow(n)));
    const offset =
      diversifyBolao && batchNumber >= 2 && orderedPool.length > count
        ? ((batchNumber - 1) * 2) % orderedPool.length
        : 0;
    const rotated =
      offset > 0
        ? [...orderedPool.slice(offset), ...orderedPool.slice(0, offset)]
        : orderedPool;

    // Trava as primeiras (count - 1) âncoras e gira a última entre as 2 melhores candidatas por usuário
    for (const item of rotated) {
      if (chosen.length >= Math.max(1, count - 1)) break;
      if (chosen.includes(item.num)) continue;
      if (!usedRows.has(item.row)) {
        chosen.push(item.num);
        usedRows.add(item.row);
      }
    }

    const lastCandidates = rotated.filter(
      (item) => !chosen.includes(item.num) && !usedRows.has(item.row)
    );
    const fallbackLast = rotated.filter((item) => !chosen.includes(item.num));
    const finalPool = lastCandidates.length > 0 ? lastCandidates : fallbackLast;

    if (chosen.length < count && finalPool.length > 0) {
      const top2 = finalPool.slice(0, Math.min(2, finalPool.length));
      const pickIdx =
        userSeed !== undefined && top2.length === 2
          ? Math.floor(createMulberry32(hashSeed([userSeed, 'elastic-anchor-3']))() * 2)
          : 0;
      chosen.push(top2.at(pickIdx)!.num);
    }

    for (const item of rotated) {
      if (chosen.length >= count) break;
      if (!chosen.includes(item.num)) chosen.push(item.num);
    }
    return chosen.slice(0, count).sort((a, b) => a - b);
  };

  if (regime === 'CAÇA-RESSACA') {
    const youngPresent = matMetrics.filter(
      (m) => m.wasPresent && (m.streak === 1 || m.streak === 2)
    );
    const twoPresent = pickDistinctRows(youngPresent, 2, []);
    const returnAbsent = matMetrics.filter(
      (m) => !m.wasPresent && (m.jejum === 1 || m.jejum === 2)
    );
    const fallbackAbsent = matMetrics.filter((m) => !m.wasPresent && m.streak < 3);
    return pickDistinctRows(
      returnAbsent.length > 0 ? returnAbsent : fallbackAbsent,
      3,
      twoPresent
    );
  }

  if (regime === 'REBOTE-DE-FUNDO') {
    const streak1 = matMetrics.filter((m) => m.wasPresent && m.streak === 1);
    const fallback = matMetrics.filter((m) => m.streak < 3);
    return pickDistinctRows(streak1.length >= 3 ? streak1 : fallback, 3, []);
  }

  if (regime === 'CRUZEIRO-PROFUNDO') {
    const streak1 = matMetrics.filter((m) => m.wasPresent && m.streak === 1);
    const fallback = matMetrics.filter((m) => m.streak < 3);
    return pickDistinctRows(streak1.length >= 3 ? streak1 : fallback, 3, []);
  }

  if (regime === 'CRUZEIRO-NEUTRO') {
    const streak2 = matMetrics.filter((m) => m.wasPresent && m.streak === 2);
    const fallback = matMetrics.filter((m) => m.streak <= 2);
    return pickDistinctRows(streak2.length >= 2 ? streak2 : fallback, 2, []);
  }

  const eligible = matMetrics.filter((m) => m.streak <= 3);
  const pool = eligible.length >= 3 ? eligible : matMetrics;
  return pickDistinctRows(pool, 3, []);
}
export function runElasticEngineV5(
  drawsDesc: HistoricalDraw[],
  regimeInfo: RegimeDetection,
  k: number,
  seed: number,
  useEi: boolean,
  diversifyBolao = false,
  batchNumber = 1,
  blockedKeys: Set<string> = new Set(),
  userFrontierSeed?: number
): ElasticEngineResult {
  const metricsDesc = computeNumberMetrics(drawsDesc, regimeInfo);
  const targetMatrixSize = blockedKeys.size >= 10 ? 20 : 19;
  const matrixRes = buildOptimizedMatrix19(
    metricsDesc,
    regimeInfo,
    targetMatrixSize,
    userFrontierSeed
  );
  const fixedNumbers = selectElasticFixedByRegime(
    matrixRes.matrix19,
    metricsDesc,
    regimeInfo,
    diversifyBolao,
    batchNumber,
    userFrontierSeed
  );
  const fixedSet = new Set(fixedNumbers);
  const grid4x4 = buildGrid4x4(matrixRes.matrix19, fixedNumbers, metricsDesc);
  const lastDrawSet = new Set(drawsDesc.at(0)?.numbers || []);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));
  const metricsMap = new Map(metricsDesc.map((m) => [m.num, m]));

  const varsAll = matrixRes.matrix19
    .filter((n) => !fixedSet.has(n))
    .sort((a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b);

  if (varsAll.length < 16) {
    for (const m of metricsDesc) {
      if (varsAll.length >= 16) break;
      if (!fixedSet.has(m.num) && !varsAll.includes(m.num)) {
        varsAll.push(m.num);
      }
    }
  }

  const b1 = varsAll.slice(0, 4);
  const b2 = varsAll.slice(4, 8);
  const b3 = varsAll.slice(8, 12);
  const b4Raw = varsAll.slice(12, 16);
  const extra17 = varsAll.slice(16);

  const b4 = [...b4Raw].sort((a, b) => {
    const ma = metricsMap.get(a);
    const mb = metricsMap.get(b);
    const aRet = ma && !ma.wasPresent && (ma.jejum === 1 || ma.jejum === 2) ? 1 : 0;
    const bRet = mb && !mb.wasPresent && (mb.jejum === 1 || mb.jejum === 2) ? 1 : 0;
    if (aRet !== bRet) return bRet - aRet;
    return (mb?.score || 0) - (ma?.score || 0) || a - b;
  });

  const b4Pinned2 = b4.slice(0, 2);
  const b4Rotatable2 = b4.slice(2, 4);

  const ponteCount = k >= 4 ? Math.max(1, Math.round(0.25 * k)) : 0;
  const cascataCount = k - ponteCount;
  const maxAllowedLongSeq = Math.max(1, Math.floor(0.2 * k));
  let currentLongSeqCount = 0;

  const maxVarCap = k <= 3 ? k : Math.ceil(0.8 * k);
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>(blockedKeys);

  const asymTargetCount = k >= 8 ? Math.max(2, Math.round(k * 0.3)) : 0;
  const asymIndices = new Set<number>();
  if (asymTargetCount > 0) {
    const candidateSlots = Array.of(2, 4, 6, 8, 1, 5, 7, 9, 10, 11).filter(
      (idx) => idx < k
    );
    for (const s of candidateSlots.slice(0, asymTargetCount)) {
      asymIndices.add(s);
    }
  }

  const pickBalancedFromBlock = (
    block: number[],
    count: number,
    rng: () => number,
    mustInclude: number[] = []
  ): number[] => {
    const picked = [...mustInclude];
    const rem = block
      .filter((n) => !picked.includes(n))
      .sort(
        (a, b) =>
          (varFreq.get(a) || 0) - (varFreq.get(b) || 0) ||
          rng() - 0.5 ||
          (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
      );
    for (const n of rem) {
      if (picked.length >= count) break;
      picked.push(n);
    }
    return picked;
  };
  for (let slot = 0; slot < k; slot++) {
    const isBridge = slot >= cascataCount;
    const rng = createMulberry32(
      hashSeed([seed, 'elastic-supreme-v2', batchNumber, blockedKeys.size, slot, isBridge ? 'bridge' : 'cascade'])
    );
    const requireAsymmetry = asymIndices.has(slot);

    let minRepeat = 8;
    let maxRepeat = 11;
    if (regimeInfo.regime === 'CAÇA-RESSACA') {
      const splitPoint = Math.ceil(k * 0.6);
      minRepeat = slot < splitPoint ? 8 : 10;
      maxRepeat = slot < splitPoint ? 9 : 11;
    } else if (
      regimeInfo.regime === 'CAÇA' ||
      regimeInfo.regime === 'REBOTE-DE-FUNDO' ||
      regimeInfo.regime === 'CRUZEIRO-PROFUNDO'
    ) {
      minRepeat = 9;
      maxRepeat = 11;
    } else {
      minRepeat = 8;
      maxRepeat = 10;
    }

    const canTakeLongSeq =
      regimeInfo.regime === 'CAÇA' && currentLongSeqCount < maxAllowedLongSeq;

    const spec: TicketFilterSpec = {
      targetCrossers: regimeInfo.targetCrossers,
      minRepeat,
      maxRepeat,
      requireAsymmetry,
      allowRun5: canTakeLongSeq,
    };

    let chosenCard: number[] | null = null;
    const varsNeeded = 15 - fixedNumbers.length;

    for (let attempt = 1; attempt <= 3500; attempt++) {
      const softFallback = attempt > 1200;
      const relaxRepeat = attempt > 2200;
      const strictCap = attempt <= 2800;

      let chosenVars: number[] = [];

      if (!isBridge) {
        const groupIdx = slot % 3;
        const cyclePass = Math.floor(slot / 3);
        const includedBlocks =
          groupIdx === 0
            ? [b1, b2, b3]
            : groupIdx === 1
            ? [b1, b2, b4]
            : [b1, b3, b4];
        const omittedBlock =
          groupIdx === 0
            ? [...b4, ...extra17]
            : groupIdx === 1
            ? [...b3, ...extra17]
            : [...b2, ...extra17];

        const baseVars = includedBlocks.flat();
        if (cyclePass === 0 && batchNumber === 1 && blockedKeys.size === 0 && attempt <= 350) {
          chosenVars = [...baseVars];
        } else {
          const swapCount = cyclePass >= 2 || attempt > 800 ? 2 : 1;
          const weakCandidates = [...includedBlocks[2]].sort(() => rng() - 0.5);
          const toDrop = new Set(weakCandidates.slice(0, swapCount));
          const toAdd = [...omittedBlock]
            .sort(() => rng() - 0.5)
            .slice(0, swapCount);

          chosenVars = baseVars.filter((n) => !toDrop.has(n)).concat(toAdd);
        }
      } else {
        const bridgeIdx = slot - cascataCount;
        const thirdB4 =
          b4Rotatable2.length > 0
            ? [b4Rotatable2.at(bridgeIdx % b4Rotatable2.length)!]
            : [];
        chosenVars = [
          ...pickBalancedFromBlock(b1, 3, rng),
          ...pickBalancedFromBlock(b2, 3, rng),
          ...pickBalancedFromBlock(b3, 3, rng),
          ...pickBalancedFromBlock(b4, 3, rng, [...b4Pinned2, ...thirdB4]),
        ];
      }

      if (chosenVars.length > varsNeeded) {
        chosenVars = chosenVars
          .sort((a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0))
          .slice(0, varsNeeded);
      } else if (chosenVars.length < varsNeeded) {
        for (const v of varsAll) {
          if (chosenVars.length >= varsNeeded) break;
          if (!chosenVars.includes(v)) chosenVars.push(v);
        }
      }

      const sorted = [...fixedNumbers, ...chosenVars].sort((a, b) => a - b);
      if (sorted.length !== 15) continue;

      const key = sorted.join('-');
      if (selectedKeys.has(key)) continue;

      if (strictCap && k >= 4) {
        let capOk = true;
        for (const n of sorted) {
          if (!fixedSet.has(n) && !b1.includes(n) && (varFreq.get(n) || 0) + 1 > maxVarCap) {
            capOk = false;
            break;
          }
        }
        if (!capOk) continue;
      }

      if (selected.some((prev) => getHammingDistance(sorted, prev) < 3)) {
        continue;
      }

      const activeSpec: TicketFilterSpec = relaxRepeat
        ? { ...spec, minRepeat: 7, maxRepeat: 12 }
        : spec;

      if (!isStructurallyValidCard(sorted, lastDrawSet, activeSpec, softFallback)) {
        continue;
      }

      chosenCard = sorted;
      break;
    }

    if (!chosenCard) {
      for (let guard = 0; guard < 5000; guard++) {
        const candVars = isBridge
          ? [
              ...pickBalancedFromBlock(b1, 3, rng),
              ...pickBalancedFromBlock(b2, 3, rng),
              ...pickBalancedFromBlock(b3, 3, rng),
              ...pickBalancedFromBlock(b4, 3, rng, b4Pinned2),
            ].slice(0, varsNeeded)
          : [...varsAll].sort(() => rng() - 0.5).slice(0, varsNeeded);

        const sorted = [...fixedNumbers, ...candVars].sort((a, b) => a - b);
        const key = sorted.join('-');
        if (sorted.length !== 15 || selectedKeys.has(key)) continue;
        const maxRun = getMaxConsecutive(sorted);
        if (maxRun < 3 || maxRun > 4) continue;
        const sum = sorted.reduce((a, b) => a + b, 0);
        const frame = sorted.filter((n) => FRAME_SET.has(n)).length;
        const primes = sorted.filter((n) => PRIMES_SET.has(n)).length;
        if (sum < 168 || sum > 225 || frame < 8 || frame > 11 || primes < 3 || primes > 8) {
          continue;
        }
        const rows = Array.of(0, 0, 0, 0, 0);
        const cols = Array.of(0, 0, 0, 0, 0);
        for (const n of sorted) {
          rows[getRow(n)]++;
          cols[getCol(n)]++;
        }
        if (rows.some((c) => c === 0 || c === 5) || cols.some((c) => c === 0 || c === 5)) {
          continue;
        }
        if (selected.some((prev) => getHammingDistance(sorted, prev) < 3)) continue;
        chosenCard = sorted;
        break;
      }
    }

    if (!chosenCard) {
      for (let guard = 0; guard < 5000; guard++) {
        const candVars = isBridge
          ? [
              ...pickBalancedFromBlock(b1, 3, rng),
              ...pickBalancedFromBlock(b2, 3, rng),
              ...pickBalancedFromBlock(b3, 3, rng),
              ...pickBalancedFromBlock(b4, 3, rng, b4Pinned2),
            ].slice(0, varsNeeded)
          : [...varsAll].sort(() => rng() - 0.5).slice(0, varsNeeded);
        const sorted = [...fixedNumbers, ...candVars].sort((a, b) => a - b);
        const maxRun = getMaxConsecutive(sorted);
        if (
          sorted.length === 15 &&
          !selectedKeys.has(sorted.join('-')) &&
          maxRun >= 3 &&
          maxRun <= 6 &&
          !selected.some((prev) => getHammingDistance(sorted, prev) < 3)
        ) {
          chosenCard = sorted;
          break;
        }
      }
    }

    const fallbackVars = isBridge
      ? [
          ...pickBalancedFromBlock(b1, 3, rng),
          ...pickBalancedFromBlock(b2, 3, rng),
          ...pickBalancedFromBlock(b3, 3, rng),
          ...pickBalancedFromBlock(b4, 3, rng, b4Pinned2),
        ].slice(0, varsNeeded)
      : varsAll.slice(0, varsNeeded);

    const finalCard = chosenCard || [...fixedNumbers, ...fallbackVars].sort((a, b) => a - b);
    const runLen = getMaxConsecutive(finalCard);
    if (runLen === 5 || runLen === 6) currentLongSeqCount++;

    selected.push(finalCard);
    selectedKeys.add(finalCard.join('-'));
    for (const n of finalCard) {
      if (!fixedSet.has(n)) {
        varFreq.set(n, (varFreq.get(n) || 0) + 1);
      }
    }
  }

  let final15 = selected;
  let mirrorCardIndices: number[] = [];

  if (useEi && k >= 8) {
    const cascataSlice = selected.slice(0, cascataCount);
    const ponteSlice = selected.slice(cascataCount);
    if (cascataSlice.length >= 2) {
      const tailRes = enforceTailEiContainment(
        cascataSlice,
        matrixRes.eiNumbers,
        fixedNumbers,
        metricsDesc,
        lastDrawSet,
        regimeInfo.regime
      );
      final15 = [...tailRes.tickets, ...ponteSlice];
      mirrorCardIndices = tailRes.mirrorCardIndices;
    }
  }

  const bridgeCardIndices: number[] = [];
  for (let idx = cascataCount; idx < k; idx++) {
    bridgeCardIndices.push(idx);
  }

  final15 = balanceAntiMonopolyCap(
    final15,
    [...b2, ...b3, ...b4],
    [...fixedNumbers, ...b1],
    metricsDesc,
    hashSeed([seed, 'elastic-supreme-cap', batchNumber]),
    bridgeCardIndices
  );

  const elasticBlocks: ElasticBlocks4 = {
    b1,
    b2,
    b3,
    b4,
    b4Pinned2,
    cascataCount,
    ponteCount,
  };

  const appliedBlocks =
    ponteCount > 0
      ? [
          `Elastic Supreme v2+ M${matrixRes.matrix19.length} (${k})`,
          `Cascata Ortogonal (${cascataCount})`,
          `Ponte 3-3-3-3 (${ponteCount})`,
        ]
      : [`Elastic Supreme v2+ • Cascata (${k})`];

  return {
    tickets: final15,
    fixedNumbers,
    matrixRes,
    grid4x4,
    elasticBlocks,
    metricsDesc,
    appliedBlocks,
    mirrorCardIndices,
  };
}
