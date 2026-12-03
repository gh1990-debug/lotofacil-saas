import { getMaxConsecutive, isStructurallyValidCard, TicketFilterSpec } from './anomaly-mutator';
import {
  buildGrid4x4,
  buildSniperTridentAndPools18,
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
  adaptiveOptions?: SniperAdaptiveOptions
): SniperEngineResult {

  const { metricsDesc, trident } = buildSniperTridentAndPools18(
    drawsDesc,
    regimeInfo,
    [],
    userFrontierSeed
  );

  // Pool curto dinâmico conforme estoque no Livro-Caixa da conta:
  // 1º clique (blockedKeys === 0)  -> Matriz 18 (15 vars/metade: F1[5], F2[5], F3[5])
  // 2º clique (blockedKeys 1..24)  -> Matriz 19 (16 vars/metade: F1[5], F2[5], F3[6])
  // 3º+ clique (blockedKeys > 24)  -> Matriz 20 (17 vars/metade: F1[5], F2[5], F3[7])
    const forceM19 = Boolean(adaptiveOptions?.forceExpandMatrix19);
  const softThird = Boolean(adaptiveOptions?.softThirdAnchor);
  const extraCount =
    blockedKeys.size > 24 ? 2 : blockedKeys.size > 0 || forceM19 ? 1 : 0;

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
  const lastDrawSet = new Set(drawsDesc.at(0)?.numbers || []);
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

  const maxVarCap = k <= 3 ? k : Math.ceil(0.85 * k);
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>(blockedKeys);
  const baseMinHamming = blockedKeys.size > 0 ? 2 : 3;

  // Quebra Natural de Consecutivas: prioriza variáveis que mantêm maxConsecutive <= maxChainAllowed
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
    const attackCount = Math.max(1, Math.round(halfLen * 0.67));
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
      hashSeed([seed, 'sniper15-pure', batchNumber, blockedKeys.size, isHalfB ? 'B' : 'A', slot])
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

    for (let attempt = 1; attempt <= 4500; attempt++) {
      const softFallback = attempt > 1100;
      const relaxRepeat = attempt > 2200;
      const strictCap = attempt <= 3200;

      // Cartões de ataque tentam 5-4-3 nos primeiros 600 intentos e abrem para 4-4-4 mantendo F1[0] (mirrorAnchorC)
      const expandF1Rotation =
        isAttackCard && (batchNumber >= 2 || blockedKeys.size > 0 || attempt > 600);
      const qF1 = isAttackCard && !expandF1Rotation ? 5 : 4;
      const qF2 = 4;
      const qF3 = isAttackCard && !expandF1Rotation ? 3 : 4;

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

      const sum = sorted.reduce((a, b) => a + b, 0);
      if (attempt <= 1500) {
        if (sum < trident.sumRange[0] || sum > trident.sumRange[1]) continue;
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
      // Fallback determinístico exaustivo sobre activeVars preservando activeFixed e mirrorAnchorC
      const otherVars = activeVars.filter((n) => n !== mirrorAnchorC);
      const nVars = otherVars.length;
      const comb: number[] = Array.from({ length: 11 }, (_, idx) => idx);

      const nextComb = (): boolean => {
        let i = 10;
        while (i >= 0 && comb[i] === nVars - 11 + i) i--;
        if (i < 0) return false;
        comb[i]++;
        for (let j = i + 1; j < 11; j++) comb[j] = comb[j - 1] + 1;
        return true;
      };

      const startOffset = Math.floor(rng() * 47);
      for (let skip = 0; skip < startOffset; skip++) {
        if (!nextComb()) break;
      }

      const passRules: Array<{ maxR: number; minH: number; strictGeom: boolean }> = [
        { maxR: 4, minH: 2, strictGeom: true },
        { maxR: 6, minH: 2, strictGeom: true },
        { maxR: 6, minH: blockedKeys.size > 24 ? 1 : 2, strictGeom: false },
      ];

      for (const rule of passRules) {
        const cIdx: number[] = Array.from({ length: 11 }, (_, idx) => idx);
        const stepComb = (): boolean => {
          let i = 10;
          while (i >= 0 && cIdx[i] === nVars - 11 + i) i--;
          if (i < 0) return false;
          cIdx[i]++;
          for (let j = i + 1; j < 11; j++) cIdx[j] = cIdx[j - 1] + 1;
          return true;
        };

        let valid = true;
        while (valid) {
          const picked11 = cIdx.map((idx) => otherVars.at(idx)!);
          const sorted = [...activeFixed, mirrorAnchorC, ...picked11].sort((a, b) => a - b);
          const key = sorted.join('-');

          if (sorted.length === 15 && !selectedKeys.has(key)) {
            const maxRun = getMaxConsecutive(sorted);
            if (maxRun >= 3 && maxRun <= rule.maxR) {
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

    const finalCard =
      chosenCard ||
      [...activeFixed, mirrorAnchorC, ...activeVars.filter((n) => n !== mirrorAnchorC).slice(0, 11)].sort(
        (a, b) => a - b
      );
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
    `Sniper15 Supreme M${matrixSizeLabel} (${k})`,
    `Tridente ${trident.fA}-${trident.fB} + ${trident.fC1}/${trident.fC2}`,
    `Grade 3×5 Híbrida (5-4-3 / 4-4-4)`,
  ];

  return {
    tickets: selected,
    fixedNumbers: [trident.fA, trident.fB, trident.fC1, trident.fC2],
    matrixRes,
    grid4x4,
    sniperTrident18: updatedTrident,
    metricsDesc,
    appliedBlocks,
    mirrorCardIndices: [],
  };
}
