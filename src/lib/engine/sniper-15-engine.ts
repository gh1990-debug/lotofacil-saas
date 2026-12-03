import {
  balanceAntiMonopolyCap,
  enforceTailEiContainment,
  getMaxConsecutive,
  isStructurallyValidCard,
  TicketFilterSpec,
} from './anomaly-mutator';
import {
  buildGrid4x4,
  buildSniperTridentAndPools18,
  createMulberry32,
  FRAME_SET,
  getHammingDistance,
  hashSeed,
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

export function runSniperEngineV5(
  drawsDesc: HistoricalDraw[],
  regimeInfo: RegimeDetection,
  k: number,
  seed: number,
  useEi: boolean,
  batchNumber = 1,
  blockedKeys: Set<string> = new Set()
): SniperEngineResult {
  const { metricsDesc, trident } = buildSniperTridentAndPools18(
    drawsDesc,
    regimeInfo
  );

  // Se o Livro-Caixa já possui bilhetes salvos para este concurso, incorpora a 19ª dezena viva como válvula de escape
  const tridentSet = new Set([trident.fA, trident.fB, trident.fC1, trident.fC2]);
  const extraLive =
    blockedKeys.size > 0
      ? metricsDesc
          .filter(
            (m) =>
              !tridentSet.has(m.num) &&
              !trident.varsA.includes(m.num) &&
              !trident.varsB.includes(m.num)
          )
          .slice(0, 2)
          .map((m) => m.num)
      : [];

  const matrix18 = Array.from(
    new Set([...trident.fixedA, ...trident.varsA, ...extraLive])
  );
  const grid4x4 = buildGrid4x4(matrix18, trident.fixedA, metricsDesc);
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

  const maxVarCap = k <= 3 ? k : Math.ceil(0.8 * k);
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>(blockedKeys);

  const pickFromBand = (
    band: number[],
    count: number,
    rng: () => number,
    mustInclude: number[],
    f1Exempt: boolean
  ): number[] => {
    const picked = [...mustInclude];
    const rem = band
      .filter((n) => !picked.includes(n))
      .sort(
        (a, b) =>
          (!f1Exempt ? (varFreq.get(a) || 0) - (varFreq.get(b) || 0) : 0) ||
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
    const isHalfB = slot >= half;
    const localIdx = isHalfB ? slot - half : slot;
    const halfLen = isHalfB ? k - half : half;
    const attackCount = Math.max(1, Math.round(halfLen * 0.67));
    const isAttackCard = localIdx < attackCount;

    const activeFixed = isHalfB ? trident.fixedB : trident.fixedA;
    const activeFixedSet = new Set(activeFixed);
    const f1 = isHalfB ? trident.f1B : trident.f1A;
    const f2 = isHalfB ? trident.f2B : trident.f2A;
    const f3 = isHalfB
      ? [...trident.f3B, ...extraLive]
      : [...trident.f3A, ...extraLive];
    const activeVars = isHalfB
      ? [...trident.varsB, ...extraLive]
      : [...trident.varsA, ...extraLive];

    const rng = createMulberry32(
      hashSeed([seed, 'sniper15-supreme', batchNumber, isHalfB ? 'B' : 'A', slot])
    );

    const canTakeLongSeq =
      regimeInfo.regime === 'CAÇA' && currentLongSeqCount < maxAllowedLongSeq;

    const requireAsymmetry = k >= 8 && !isAttackCard && localIdx % 2 === 0;

    const spec: TicketFilterSpec = {
      targetCrossers: regimeInfo.targetCrossers,
      minRepeat,
      maxRepeat,
      requireAsymmetry,
      allowRun5: canTakeLongSeq,
    };

    let chosenCard: number[] | null = null;
    const minHammingSameHalf = isAttackCard ? 2 : 3;

    for (let attempt = 1; attempt <= 4500; attempt++) {
      const softFallback = attempt > 1100;
      const relaxRepeat = attempt > 2200;
      const strictCap = attempt <= 3200;

      const expandF1Rotation =
        isAttackCard && (batchNumber >= 2 || blockedKeys.size > 0 || attempt > 900);
      const qF1 = isAttackCard && !expandF1Rotation ? 5 : 4;
      const qF2 = 4;
      const qF3 = isAttackCard && !expandF1Rotation ? 3 : 4;

      const pF1 =
        isAttackCard && !expandF1Rotation
          ? [...f1]
          : pickFromBand(f1, qF1, rng, [f1.at(0)!], false);
      const pF2 = pickFromBand(f2, qF2, rng, [], false);
      const pF3 = pickFromBand(f3, qF3, rng, [], false);

      const sorted = [...activeFixed, ...pF1, ...pF2, ...pF3].sort((a, b) => a - b);
      if (sorted.length !== 15) continue;

      const key = sorted.join('-');
      if (selectedKeys.has(key)) continue;

      const sum = sorted.reduce((a, b) => a + b, 0);
      if (attempt <= 1600) {
        if (sum < trident.sumRange[0] || sum > trident.sumRange[1]) continue;
        if (trident.preferEven !== null && attempt <= 800) {
          const odd = sorted.filter((n) => n % 2 !== 0).length;
          if (trident.preferEven && odd > 7) continue;
          if (!trident.preferEven && odd < 8) continue;
        }
      }

      if (strictCap && k >= 4) {
        const f1Set = new Set(f1);
        let capOk = true;
        for (const n of sorted) {
          if (activeFixedSet.has(n)) continue;
          if (isAttackCard && !expandF1Rotation && f1Set.has(n)) continue;
          if ((varFreq.get(n) || 0) + 1 > maxVarCap) {
            capOk = false;
            break;
          }
        }
        if (!capOk) continue;
      }

      let hammingOk = true;
      for (let prevIdx = 0; prevIdx < selected.length; prevIdx++) {
        const prevHalfB = prevIdx >= half;
        const reqH = prevHalfB === isHalfB ? minHammingSameHalf : 3;
        if (getHammingDistance(sorted, selected.at(prevIdx)!) < reqH) {
          hammingOk = false;
          break;
        }
      }
      if (!hammingOk) continue;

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
      // Fallback blindado: exige maxRun 3..4, Soma 168..225, Moldura 8..11 e Hamming >= 2 (3 entre metades)
      for (let guard = 0; guard < 8000; guard++) {
        const mustPin = guard < 5000 ? [f1.at(0)!] : [];
        const remPool = activeVars.filter((n) => !mustPin.includes(n));
        const shuffledVars = [...remPool].sort(() => rng() - 0.5);
        const sorted = [...activeFixed, ...mustPin, ...shuffledVars.slice(0, 12 - mustPin.length)].sort(
          (a, b) => a - b
        );
        const key = sorted.join('-');
        if (sorted.length !== 15 || selectedKeys.has(key)) continue;

        const maxRun = getMaxConsecutive(sorted);
        if (maxRun < 3 || maxRun > 4) continue;

        const sum = sorted.reduce((a, b) => a + b, 0);
        const frame = sorted.filter((n) => FRAME_SET.has(n)).length;
        if (sum < 168 || sum > 225 || frame < 8 || frame > 11) continue;

        let hammingOk = true;
        for (let prevIdx = 0; prevIdx < selected.length; prevIdx++) {
          const prevHalfB = prevIdx >= half;
          const reqH = prevHalfB === isHalfB ? minHammingSameHalf : 3;
          if (getHammingDistance(sorted, selected.at(prevIdx)!) < reqH) {
            hammingOk = false;
            break;
          }
        }
        if (!hammingOk) continue;

        chosenCard = sorted;
        break;
      }
    }

    if (!chosenCard) {
      // Último recurso absoluto garantindo maxRun <= 6 e Hamming >= 2
      for (let guard = 0; guard < 5000; guard++) {
        const shuffledVars = [...activeVars].sort(() => rng() - 0.5);
        const sorted = [...activeFixed, ...shuffledVars.slice(0, 12)].sort((a, b) => a - b);
        if (selectedKeys.has(sorted.join('-'))) continue;
        if (getMaxConsecutive(sorted) > 6) continue;
        if (selected.some((prev) => getHammingDistance(sorted, prev) < 2)) continue;
        chosenCard = sorted;
        break;
      }
    }

    const finalCard = chosenCard || [...activeFixed, ...activeVars.slice(0, 12)].sort((a, b) => a - b);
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

  let final15 = selected;
  let mirrorCardIndices: number[] = [];

  if (useEi && k >= 8) {
    const tailRes = enforceTailEiContainment(
      selected,
      trident.eiNumbers,
      [trident.fA, trident.fB, trident.fC1, trident.fC2],
      metricsDesc,
      lastDrawSet,
      regimeInfo.regime
    );
    final15 = tailRes.tickets;
    mirrorCardIndices = tailRes.mirrorCardIndices;
  }

  const protectedCore = Array.from(
    new Set([
      trident.fA,
      trident.fB,
      trident.fC1,
      trident.fC2,
      ...trident.f1A,
      ...trident.f1B,
    ])
  );
  final15 = balanceAntiMonopolyCap(
    final15,
    matrix18,
    protectedCore,
    metricsDesc,
    hashSeed([seed, 'sniper-supreme-cap', batchNumber])
  );

  const matrixRes: Matrix19Result = {
    matrix19: matrix18,
    excluded6: trident.excluded6,
    eiNumbers: trident.eiNumbers,
    leaders: matrix18.slice(0, 9),
    satellites: matrix18.slice(9),
    presentCount: matrix18.filter((n) => metricsDesc.find((m) => m.num === n)?.wasPresent).length,
    absentCount: matrix18.filter((n) => !metricsDesc.find((m) => m.num === n)?.wasPresent).length,
    thirdsSplit: [
      matrix18.filter((n) => metricsDesc.slice(0, 9).some((m) => m.num === n)).length,
      matrix18.filter((n) => metricsDesc.slice(9, 17).some((m) => m.num === n)).length,
      matrix18.filter((n) => metricsDesc.slice(17, 25).some((m) => m.num === n)).length,
    ],
  };

  const appliedBlocks = [
    `Sniper15 Supreme M18 (${k})`,
    `Tridente ${trident.fA}-${trident.fB} + ${trident.fC1}/${trident.fC2}`,
    `Grade 3×5 Híbrida (5-4-3 / 4-4-4)`,
  ];

  return {
    tickets: final15,
    fixedNumbers: [trident.fA, trident.fB, trident.fC1, trident.fC2],
    matrixRes,
    grid4x4,
    sniperTrident18: trident,
    metricsDesc,
    appliedBlocks,
    mirrorCardIndices,
  };
}
