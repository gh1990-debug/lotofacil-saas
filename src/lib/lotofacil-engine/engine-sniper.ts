import { getMaxConsecutive, isStructurallyValidCard, TicketFilterSpec } from './anomaly-mutator';
import {
  buildGrid4x4,
  buildSniperTridentAndPools18,
  createMulberry32,
  FRAME_SET,
  getCol,
  getHammingDistance,
  getRow,
  getTopologyMetrics,
  hashSeed,
  PRIMES_SET,
} from './core';
import {
  Grid4x4,
  HistoricalDraw,
  Matrix19Result,
  NumberMetrics,
  RegimeDetection,
  SniperTrident18,
} from './types';

export interface SniperEngineResult {
  tickets: number[][];
  fixedNumbers: number[];
  matrixRes: Matrix19Result;
  grid4x4: Grid4x4;
  sniperTrident18: SniperTrident18;
  metricsDesc: NumberMetrics[];
  appliedBlocks: string[];
  mirrorCardIndices: number[];
}

export interface SniperAdaptiveOptions {
  forceExpandMatrix19?: boolean;
  softThirdAnchor?: boolean;
}

export function runSniperEngineV5(
  drawsDesc: HistoricalDraw[],
  regimeInfo: RegimeDetection,
  k: number,
  seed: number,
  _useEi: boolean,
  batchNumber = 1,

  blockedKeys: Set<string> = new Set(),
  userFrontierSeed?: number,
  adaptiveOptions?: SniperAdaptiveOptions,
  isBacktest = false
): SniperEngineResult {

  const { metricsDesc, trident } = buildSniperTridentAndPools18(
    drawsDesc,
    regimeInfo,
    [],
    userFrontierSeed,
    seed
  );

  const forceM19 = Boolean(adaptiveOptions?.forceExpandMatrix19);
  const softThird = Boolean(adaptiveOptions?.softThirdAnchor);
  const totalDemand = blockedKeys.size + k;
  const extraCount =
    totalDemand > 36 ? 2 : blockedKeys.size > 0 || forceM19 || k >= 18 ? 1 : 0;

  const tridentSet = new Set([trident.fA, trident.fB, trident.fC1, trident.fC2]);
  const extraLive =
    extraCount > 0
      ? metricsDesc
          .filter(
            (m) =>
              !tridentSet.has(m.num) &&
              !trident.varsA.includes(m.num) &&
              !trident.varsB.includes(m.num)
          )
          .slice(0, extraCount)
          .map((m) => m.num)
      : [];

  const activeMatrix = Array.from(
    new Set([...trident.fixedA, ...trident.varsA, ...extraLive])
  );
  const grid4x4 = buildGrid4x4(activeMatrix, trident.fixedA, metricsDesc);
  const lastDrawNums = drawsDesc.at(0)?.numbers || [];
  const lastDrawSet = new Set(lastDrawNums);
  const lastFrameCount = lastDrawNums.filter((n) => FRAME_SET.has(n)).length;
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));

  const isHighCompress =
    regimeInfo.regime === 'CAÇA' ||
    regimeInfo.regime === 'REBOTE-DE-FUNDO' ||
    regimeInfo.regime === 'CRUZEIRO-PROFUNDO';

  const minRepeat = isHighCompress ? 9 : 8;
  const maxRepeat = isHighCompress ? 11 : 10;

  const half = Math.ceil(k / 2);
  const maxAllowedLongSeq = Math.max(1, Math.floor(0.2 * k));
  let currentLongSeqCount = 0;

  const maxVarCap =
    k <= 3 ? k : totalDemand >= 30 ? Math.ceil(0.95 * k) : Math.ceil(0.86 * k);
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>(blockedKeys);
  const baseMinHamming = totalDemand >= 45 ? 1 : blockedKeys.size > 0 || k >= 20 ? 2 : 3;

  const pickFromBand = (
    band: number[],
    count: number,
    rng: () => number,
    currentCard: number[],
    mustInclude: number[],
    maxChainAllowed: number
  ): number[] => {
    const picked = [...mustInclude];
    const rem = band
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

  for (let slot = 0; slot < k; slot++) {
    const isHalfB = slot >= half;
    const localIdx = isHalfB ? slot - half : slot;
    const halfLen = isHalfB ? k - half : half;
    const attackCount = Math.max(1, Math.round(halfLen * 0.618));
    const isAttackCard = localIdx < attackCount;

    const baseThird = isHalfB ? trident.fC2 : trident.fC1;
    const altThird = isHalfB ? trident.fC1 : trident.fC2;
    const relaxThisSlot =
      softThird && !isAttackCard && localIdx === halfLen - 1 && halfLen >= 5;
    const activeFixed = relaxThisSlot
      ? [trident.fA, trident.fB].sort((a, b) => a - b)
      : isHalfB
      ? trident.fixedB
      : trident.fixedA;
    const activeFixedSet = new Set(activeFixed);
    const mirrorAnchorC = relaxThisSlot ? baseThird : altThird;

    const f1 = isHalfB ? trident.f1B : trident.f1A;
    const f2 = isHalfB ? trident.f2B : trident.f2A;
    const f3 = isHalfB
      ? [...trident.f3B, ...extraLive]
      : [...trident.f3A, ...extraLive];
    const activeVars = isHalfB
      ? [...trident.varsB, ...extraLive]
      : [...trident.varsA, ...extraLive];

    const rng = createMulberry32(
      hashSeed([seed, 'sniper15-v60-golden', batchNumber, blockedKeys.size, isHalfB ? 'B' : 'A', slot])
    );

    const canTakeLongSeq =
      regimeInfo.regime === 'CAÇA' && currentLongSeqCount < maxAllowedLongSeq;
    const maxChainAllowed = canTakeLongSeq ? 5 : 4;
    const requireAsymmetry = k >= 8 && !isAttackCard && localIdx % 2 === 0;

    const spec: TicketFilterSpec = {
      targetCrossers: regimeInfo.targetCrossers,
      minRepeat,
      maxRepeat,
      requireAsymmetry,
      allowRun5: canTakeLongSeq,
    };
    let chosenCard: number[] | null = null;

    const maxAttempts = isBacktest ? 550 : 4500;
   
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {

      const softFallback = attempt > 1100;
      const relaxRepeat = attempt > 2200;
      const strictCap = attempt <= 3200;

      const missingFixedCompensation = 3 - activeFixed.length;
      const expandF1Rotation =
        isAttackCard && (batchNumber >= 2 || blockedKeys.size > 0 || attempt > 600);
      const qF1 = isAttackCard && !expandF1Rotation ? 5 : 4;
      const qF2 = 4;
      const qF3 = (isAttackCard && !expandF1Rotation ? 3 : 4) + missingFixedCompensation;

      const pF1 =
        isAttackCard && !expandF1Rotation
          ? [...f1]
          : pickFromBand(f1, qF1, rng, activeFixed, [mirrorAnchorC], maxChainAllowed);
      const withF1 = [...activeFixed, ...pF1];
      const pF2 = pickFromBand(f2, qF2, rng, withF1, [], maxChainAllowed);
      const withF2 = [...withF1, ...pF2];
      const pF3 = pickFromBand(f3, qF3, rng, withF2, [], maxChainAllowed);

      const sorted = [...withF2, ...pF3].sort((a, b) => a - b);
      if (sorted.length !== 15) continue;

      const key = sorted.join('-');
      if (selectedKeys.has(key)) continue;

      const maxRun = getMaxConsecutive(sorted);
      if (maxRun < 3 || maxRun > maxChainAllowed) continue;

      if (attempt <= 1800) {
        const topo = getTopologyMetrics(sorted);
        if (isAttackCard) {
          if (topo.corners.some((c) => c < 1 || c > 3)) continue;
          if (topo.crossCount < 4 || topo.crossCount > 7) continue;
          if (topo.diagCount < 3 || topo.diagCount > 7) continue;
        } else {
          if (topo.crossCount < 3 || topo.crossCount > 8) continue;
          if (attempt <= 900 && topo.highAntiCrowdCount < 7) continue;
        }
      }

      const sum = sorted.reduce((a, b) => a + b, 0);
      if (attempt <= 1500) {
        if (sum < trident.sumRange[0] || sum > trident.sumRange[1]) continue;
        if (isAttackCard && attempt <= 1050) {
          const cardFrame = sorted.filter((n) => FRAME_SET.has(n)).length;
          if (lastFrameCount <= 8 && cardFrame < 10) continue;
          if (lastFrameCount >= 11 && cardFrame > 9) continue;
        }
        if (trident.preferEven !== null && attempt <= 750) {
          const odd = sorted.filter((n) => n % 2 !== 0).length;
          if (trident.preferEven && odd > 7) continue;
          if (!trident.preferEven && odd < 8) continue;
        }
      }

      if (strictCap && k >= 4) {
        const f1Set = new Set(f1);
        let capOk = true;
        for (const n of sorted) {
          if (activeFixedSet.has(n) || n === mirrorAnchorC) continue;
          if (isAttackCard && !expandF1Rotation && f1Set.has(n)) continue;
          if ((varFreq.get(n) || 0) + 1 > maxVarCap) {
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
      const needVars = 15 - activeFixed.length - 1;
      const fallbackExtra = metricsDesc
        .filter((m) => !activeFixedSet.has(m.num) && !activeVars.includes(m.num))
        .slice(0, 3)
        .map((m) => m.num);
      const expandedVars = Array.from(new Set([...activeVars, ...fallbackExtra]));
      const otherVars = expandedVars.filter((n) => n !== mirrorAnchorC);
      const nVars = otherVars.length;

      const passRules: Array<{ maxR: number; minH: number; strictGeom: boolean }> = [
        { maxR: 4, minH: 3, strictGeom: true },
        { maxR: 5, minH: 2, strictGeom: true },
        { maxR: 6, minH: 2, strictGeom: false },
        { maxR: 7, minH: 1, strictGeom: false },
      ];

      for (const rule of passRules) {
        const cIdx: number[] = Array.from({ length: needVars }, (_, idx) => idx);
        const stepComb = (): boolean => {
          let i = needVars - 1;
          while (i >= 0 && cIdx[i] === nVars - needVars + i) i--;
          if (i < 0) return false;
          cIdx[i]++;
          for (let j = i + 1; j < needVars; j++) cIdx[j] = cIdx[j - 1] + 1;
          return true;
        };

        let valid = nVars >= needVars;
        while (valid) {
          const pickedVars = cIdx.map((idx) => otherVars.at(idx)!);
          const sorted = [...activeFixed, mirrorAnchorC, ...pickedVars].sort((a, b) => a - b);
          const key = sorted.join('-');

          if (sorted.length === 15 && !selectedKeys.has(key)) {
            const maxRun = getMaxConsecutive(sorted);
            if (maxRun >= 2 && maxRun <= rule.maxR) {
              const hammingOk = !selected.some(
                (prev) => getHammingDistance(sorted, prev) < rule.minH
              );
              if (hammingOk) {
                if (!rule.strictGeom) {
                  chosenCard = sorted;
                  break;
                }
                const sum = sorted.reduce((a, b) => a + b, 0);
                const frame = sorted.filter((n) => FRAME_SET.has(n)).length;
                const primes = sorted.filter((n) => PRIMES_SET.has(n)).length;
                if (
                  sum >= 168 &&
                  sum <= 225 &&
                  frame >= 8 &&
                  frame <= 11 &&
                  primes >= 3 &&
                  primes <= 8
                ) {
                  const rows = Array.of(0, 0, 0, 0, 0);
                  const cols = Array.of(0, 0, 0, 0, 0);
                  for (const n of sorted) {
                    rows[getRow(n)]++;
                    cols[getCol(n)]++;
                  }
                  if (
                    !rows.some((c) => c === 0 || c === 5) &&
                    !cols.some((c) => c === 0 || c === 5)
                  ) {
                    chosenCard = sorted;
                    break;
                  }
                }
              }
            }
          }
          valid = stepComb();
        }
        if (chosenCard) break;
      }
    }

    const needFallback = 15 - activeFixed.length - 1;
    const finalCard =
      chosenCard ||
      [
        ...activeFixed,
        mirrorAnchorC,
        ...activeVars.filter((n) => n !== mirrorAnchorC).slice(0, needFallback),
      ].sort((a, b) => a - b);

    const runLen = getMaxConsecutive(finalCard);
    if (runLen === 5 || runLen === 6) currentLongSeqCount++;

    selected.push(finalCard);
    selectedKeys.add(finalCard.join('-'));
    for (const n of finalCard) {
      if (!activeFixedSet.has(n)) {
        varFreq.set(n, (varFreq.get(n) || 0) + 1);
      }
    }
  }

  // Refino v6.8.3: Injeta as 2 dezenas de borda (eiNumbers) nos 2 últimos cartões da cauda com validação estrutural
  const mirrorCardIndices = Array.of<number>();
  if (_useEi && k >= 10 && trident.eiNumbers.length >= 2 && selected.length >= 10) {
    const tailSlots = Array.of(half - 1, selected.length - 1);
    const protectedAnchors = new Set([trident.fA, trident.fB, trident.fC1, trident.fC2]);
    const tailSpec: TicketFilterSpec = {
      targetCrossers: regimeInfo.targetCrossers,
      minRepeat: Math.max(7, minRepeat - 1),
      maxRepeat: Math.min(12, maxRepeat + 1),
      requireAsymmetry: false,
      allowRun5: true,
    };

    tailSlots.forEach((slotIdx, idxEi) => {
      const eiNum = trident.eiNumbers[idxEi % trident.eiNumbers.length];
      const baseCard = selected[slotIdx];
      if (!baseCard || baseCard.includes(eiNum)) return;

      const candidatesToDrop = [...baseCard]
        .filter((n) => !protectedAnchors.has(n))
        .sort((a, b) => (scoreMap.get(a) || 0) - (scoreMap.get(b) || 0));

      for (const dropVar of candidatesToDrop.slice(0, 3)) {
        const nextCard = baseCard
          .filter((n) => n !== dropVar)
          .concat(eiNum)
          .sort((a, b) => a - b);
        const nextKey = nextCard.join('-');
        if (
          nextCard.length === 15 &&
          !selectedKeys.has(nextKey) &&
          isStructurallyValidCard(nextCard, lastDrawSet, tailSpec, true)
        ) {
          selectedKeys.delete(baseCard.join('-'));
          selected[slotIdx] = nextCard;
          selectedKeys.add(nextKey);
          mirrorCardIndices.push(slotIdx);
          break;
        }
      }
    });
  }

  const matrixSizeLabel = 18 + extraCount;
  const updatedTrident: SniperTrident18 = {
    ...trident,
    varsA: [trident.fC2, ...trident.varsA.filter((n) => n !== trident.fC2), ...extraLive],
    varsB: [trident.fC1, ...trident.varsB.filter((n) => n !== trident.fC1), ...extraLive],
    f3A: [...trident.f3A, ...extraLive],
    f3B: [...trident.f3B, ...extraLive],
    excluded6: trident.excluded6.filter((n) => !extraLive.includes(n)),
  };

  const matrixRes: Matrix19Result = {
    matrix19: activeMatrix,
    excluded6: updatedTrident.excluded6,
    eiNumbers: trident.eiNumbers,
    leaders: activeMatrix.slice(0, 9),
    satellites: activeMatrix.slice(9),
    presentCount: activeMatrix.filter((n) => metricsDesc.find((m) => m.num === n)?.wasPresent).length,
    absentCount: activeMatrix.filter((n) => !metricsDesc.find((m) => m.num === n)?.wasPresent).length,
    thirdsSplit: [
      activeMatrix.filter((n) => metricsDesc.slice(0, 9).some((m) => m.num === n)).length,
      activeMatrix.filter((n) => metricsDesc.slice(9, 17).some((m) => m.num === n)).length,
      activeMatrix.filter((n) => metricsDesc.slice(17, 25).some((m) => m.num === n)).length,
    ],
  };

  const appliedBlocks = [
    `Sniper15 v6.0 Áureo M${matrixSizeLabel} (${k})`,
    `Tridente Espacial ${trident.fA}-${trident.fB} + ${trident.fC1}/${trident.fC2}`,
    `Malha 2×2 + Cruz + Diagonais`,
  ];

  return {
    tickets: selected,
    fixedNumbers: [trident.fA, trident.fB, trident.fC1, trident.fC2],
    matrixRes,
    grid4x4,
    sniperTrident18: updatedTrident,
    metricsDesc,
    appliedBlocks,
    mirrorCardIndices,
  };
}
