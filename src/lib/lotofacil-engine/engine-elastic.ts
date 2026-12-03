import { getMaxConsecutive, isStructurallyValidCard, TicketFilterSpec } from './anomaly-mutator';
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
  _useEi: boolean,
  diversifyBolao = false,
  batchNumber = 1,
  blockedKeys: Set<string> = new Set(),
  userFrontierSeed?: number,
  preRankedMetrics?: NumberMetrics[]
): ElasticEngineResult {
  const metricsDesc = preRankedMetrics ?? computeNumberMetrics(drawsDesc, regimeInfo);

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

  const maxVarCap = k <= 3 ? k : Math.ceil(0.92 * k);
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>(blockedKeys);
  const baseMinHamming = blockedKeys.size > 0 ? 2 : 3;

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
  // Quebra Natural de Consecutivas durante a escolha de cada bloco B1..B4
  const pickBalancedFromBlock = (
    block: number[],
    count: number,
    rng: () => number,
    mustInclude: number[],
    currentCard: number[],
    maxChainAllowed: number
  ): number[] => {
    const picked = [...mustInclude];
    const rem = block
      .filter((n) => !picked.includes(n) && !currentCard.includes(n))
      .sort(
        (a, b) =>
          (varFreq.get(a) || 0) - (varFreq.get(b) || 0) ||
          rng() - 0.5 ||
          (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
      );

    for (const n of rem) {
      if (picked.length >= count) break;
      const testCard = [...currentCard, ...picked, n].sort((a, b) => a - b);
      if (getMaxConsecutive(testCard) <= maxChainAllowed) {
        picked.push(n);
      }
    }
    for (const n of rem) {
      if (picked.length >= count) break;
      if (!picked.includes(n)) picked.push(n);
    }
    return picked;
  };

  const buildBridgeVars = (
    bridgeIdx: number,
    rng: () => number,
    maxChainAllowed: number,
    strictTwoPinned: boolean
  ): number[] => {
    const thirdB4 =
      b4Rotatable2.length > 0
        ? [b4Rotatable2.at(bridgeIdx % b4Rotatable2.length)!]
        : [];
    const mustB4 = strictTwoPinned
      ? [...b4Pinned2, ...thirdB4]
      : b4Pinned2.length > 0
      ? [b4Pinned2.at(bridgeIdx % b4Pinned2.length)!]
      : [];

    const p1 = pickBalancedFromBlock(b1, 3, rng, [], fixedNumbers, maxChainAllowed);
    const w1 = [...fixedNumbers, ...p1];
    const p2 = pickBalancedFromBlock(b2, 3, rng, [], w1, maxChainAllowed);
    const w2 = [...w1, ...p2];
    const p3 = pickBalancedFromBlock(b3, 3, rng, [], w2, maxChainAllowed);
    const w3 = [...w2, ...p3];
    const p4 = pickBalancedFromBlock(b4, 3, rng, mustB4, w3, maxChainAllowed);
    return [...p1, ...p2, ...p3, ...p4];
  };

  for (let slot = 0; slot < k; slot++) {
    const isBridge = slot >= cascataCount;
    const rng = createMulberry32(
      hashSeed([
        seed,
        'elastic-pure-v53',
        batchNumber,
        blockedKeys.size,
        slot,
        isBridge ? 'bridge' : 'cascade',
      ])
    );

    const canTakeLongSeq =
      regimeInfo.regime === 'CAÇA' && currentLongSeqCount < maxAllowedLongSeq;
    const maxChainAllowed = canTakeLongSeq ? 5 : 4;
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

    const spec: TicketFilterSpec = {
      targetCrossers: regimeInfo.targetCrossers,
      minRepeat,
      maxRepeat,
      requireAsymmetry,
      allowRun5: canTakeLongSeq,
    };

    let chosenCard: number[] | null = null;
    const varsNeeded = 15 - fixedNumbers.length;

    for (let attempt = 1; attempt <= 4500; attempt++) {
      const softFallback = isBridge ? attempt > 600 : attempt > 1200;
      const relaxRepeat = isBridge ? attempt > 1200 : attempt > 2200;
      const strictCap = attempt <= 3200;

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
        chosenVars = buildBridgeVars(
          bridgeIdx,
          rng,
          maxChainAllowed,
          attempt <= 1500
        );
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

      const maxRun = getMaxConsecutive(sorted);
      if (maxRun < 3 || maxRun > maxChainAllowed) continue;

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

      if (selected.some((prev) => getHammingDistance(sorted, prev) < baseMinHamming)) {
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
      // Fallback Determinístico Exaustivo (100% limpo, idêntico ao Sniper15)
      const fallbackMaxRun = currentLongSeqCount < maxAllowedLongSeq ? 5 : 4;
      const passRules: Array<{ maxR: number; minH: number; strictGeom: boolean }> = [
        { maxR: fallbackMaxRun, minH: 3, strictGeom: true },
        { maxR: 6, minH: 2, strictGeom: true },
        { maxR: 6, minH: 1, strictGeom: false },
      ];

      for (const rule of passRules) {
        if (isBridge && fixedNumbers.length === 3) {
          // Varredura exaustiva sobre todas as 4x4x4x4 = 256 combinações da Ponte 3-3-3-3 com b4Pinned2
          const b4Combos: number[][] = [
            [b4[0], b4[1], b4[2]],
            [b4[0], b4[1], b4[3]],
            [b4[0], b4[2], b4[3]],
            [b4[1], b4[2], b4[3]],
          ];
          const triples = (arr: number[]): number[][] => [
            [arr[0], arr[1], arr[2]],
            [arr[0], arr[1], arr[3]],
            [arr[0], arr[2], arr[3]],
            [arr[1], arr[2], arr[3]],
          ];

          for (const t1 of triples(b1)) {
            for (const t2 of triples(b2)) {
              for (const t3 of triples(b3)) {
                for (const t4 of b4Combos) {
                  const sorted = [...fixedNumbers, ...t1, ...t2, ...t3, ...t4].sort(
                    (a, b) => a - b
                  );
                  const key = sorted.join('-');
                  if (sorted.length !== 15 || selectedKeys.has(key)) continue;

                  const maxRun = getMaxConsecutive(sorted);
                  if (maxRun < 3 || maxRun > rule.maxR) continue;
                  if (selected.some((prev) => getHammingDistance(sorted, prev) < rule.minH)) {
                    continue;
                  }

                  if (!rule.strictGeom) {
                    chosenCard = sorted;
                    break;
                  }

                  const sum = sorted.reduce((a, b) => a + b, 0);
                  const frame = sorted.filter((n) => FRAME_SET.has(n)).length;
                  const primes = sorted.filter((n) => PRIMES_SET.has(n)).length;
                  const rows = Array.of(0, 0, 0, 0, 0);
                  const cols = Array.of(0, 0, 0, 0, 0);
                  for (const n of sorted) {
                    rows[getRow(n)]++;
                    cols[getCol(n)]++;
                  }
                  if (
                    sum >= 168 &&
                    sum <= 225 &&
                    frame >= 8 &&
                    frame <= 11 &&
                    primes >= 3 &&
                    primes <= 8 &&
                    !rows.some((c) => c === 0 || c === 5) &&
                    !cols.some((c) => c === 0 || c === 5)
                  ) {
                    chosenCard = sorted;
                    break;
                  }
                }
                if (chosenCard) break;
              }
              if (chosenCard) break;
            }
            if (chosenCard) break;
          }
              } else {
          const groupIdx = slot % 3;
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
          const cascadePool = [...includedBlocks.flat(), ...omittedBlock];
          const nVars = cascadePool.length;
          const rVars = varsNeeded;
          const cIdx: number[] = Array.from({ length: rVars }, (_, idx) => idx);
          const stepComb = (): boolean => {
            let i = rVars - 1;
            while (i >= 0 && cIdx[i] === nVars - rVars + i) i--;
            if (i < 0) return false;
            cIdx[i]++;
            for (let j = i + 1; j < rVars; j++) cIdx[j] = cIdx[j - 1] + 1;
            return true;
          };

          let valid = true;
          while (valid) {
            const picked = cIdx.map((idx) => cascadePool.at(idx)!);

            const sorted = [...fixedNumbers, ...picked].sort((a, b) => a - b);
            const key = sorted.join('-');
            if (sorted.length === 15 && !selectedKeys.has(key)) {
              const maxRun = getMaxConsecutive(sorted);
              if (
                maxRun >= 3 &&
                maxRun <= rule.maxR &&
                !selected.some((prev) => getHammingDistance(sorted, prev) < rule.minH)
              ) {
                if (!rule.strictGeom) {
                  chosenCard = sorted;
                  break;
                }
                const sum = sorted.reduce((a, b) => a + b, 0);
                const frame = sorted.filter((n) => FRAME_SET.has(n)).length;
                const primes = sorted.filter((n) => PRIMES_SET.has(n)).length;
                const rows = Array.of(0, 0, 0, 0, 0);
                const cols = Array.of(0, 0, 0, 0, 0);
                for (const n of sorted) {
                  rows[getRow(n)]++;
                  cols[getCol(n)]++;
                }
                if (
                  sum >= 168 &&
                  sum <= 225 &&
                  frame >= 8 &&
                  frame <= 11 &&
                  primes >= 3 &&
                  primes <= 8 &&
                  !rows.some((c) => c === 0 || c === 5) &&
                  !cols.some((c) => c === 0 || c === 5)
                ) {
                  chosenCard = sorted;
                  break;
                }
              }
            }
            valid = stepComb();
          }
        }
        if (chosenCard) break;
      }
    }

    const finalCard =
      chosenCard ||
      [
        ...fixedNumbers,
        ...(isBridge
          ? buildBridgeVars(slot - cascataCount, rng, 6, false).slice(0, varsNeeded)
          : varsAll.slice(0, varsNeeded)),
      ].sort((a, b) => a - b);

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
    tickets: selected,
    fixedNumbers,
    matrixRes,
    grid4x4,
    elasticBlocks,
    metricsDesc,
    appliedBlocks,
    mirrorCardIndices: [],
  };
}
