import { getMaxConsecutive, isStructurallyValidCard, TicketFilterSpec } from './anomaly-mutator';
import {
  buildGrid2x10,
  buildGrid4x4,
  buildPureMatrix20,
  computeNumberMetrics,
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
  Grid2x10,
  Grid4x4,
  HistoricalDraw,
  Matrix19Result,
  NumberMetrics,
  RegimeDetection,
} from './types';

export interface PureEngineResult {
  tickets: number[][];
  matrixRes: Matrix19Result;
  grid4x4: Grid4x4;
  grid2x10: Grid2x10;
  metricsDesc: NumberMetrics[];
  appliedBlocks: string[];
  mirrorCardIndices: number[];
}

export function runPureEngineV5(
  drawsDesc: HistoricalDraw[],
  regimeInfo: RegimeDetection,
  k: number,
  seed: number,
  _useEi: boolean,
  blockedKeys: Set<string> = new Set(),
  userFrontierSeed?: number,
  isBacktest = false
): PureEngineResult {

  const metricsDesc = computeNumberMetrics(drawsDesc, regimeInfo);
  const matrixRes = buildPureMatrix20(metricsDesc, regimeInfo, userFrontierSeed);
  const grid4x4 = buildGrid4x4(matrixRes.matrix19, [], metricsDesc);
  const grid2x10 = buildGrid2x10(matrixRes.matrix19);
  const lastDrawSet = new Set(drawsDesc.at(0)?.numbers || []);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));

  // Top-10 líderes da Matriz 20 para concentração assimétrica no Núcleo Áureo (61.8%)
  const top10MatrixSet = new Set(matrixRes.matrix19.slice(0, 10));

  const quadrants = Array.of(
    grid2x10.b1,
    grid2x10.b2,
    grid2x10.b3,
    grid2x10.b4,
    grid2x10.b5
  );

  const goldenCoreCount = k >= 4 ? Math.max(2, Math.round(k * 0.618)) : k;
  const maxAllowedLongSeq = Math.max(1, Math.floor(0.2 * k));
  let currentLongSeqCount = 0;

  const totalDemand = blockedKeys.size + k;
  const maxVarCap =
    k <= 3 ? k : totalDemand >= 30 ? Math.ceil(0.95 * k) : Math.ceil(0.88 * k);
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>(blockedKeys);
  const baseMinHamming = totalDemand >= 45 ? 1 : blockedKeys.size > 0 || k >= 20 ? 2 : 3;

  const asymTargetCount = k >= 8 ? Math.max(2, Math.round(k * 0.3)) : 0;
  const asymIndices = new Set<number>();
  if (asymTargetCount > 0) {
    for (let idx = goldenCoreCount; idx < k && asymIndices.size < asymTargetCount; idx++) {
      asymIndices.add(idx);
    }
    const candidateSlots = Array.of(2, 4, 6, 8, 1, 5, 7, 9, 10, 11).filter(
      (idx) => idx < k
    );
    for (const s of candidateSlots) {
      if (asymIndices.size >= asymTargetCount) break;
      asymIndices.add(s);
    }
  }

  // Escolha assimétrica na Grade 2x10: no Núcleo Áureo dá prioridade às dezenas Top-10 da matriz
  const pickFromQuadrant = (
    quad: number[],
    rng: () => number,
    currentCard: number[],
    maxChainAllowed: number,
    preferTopLeaders: boolean
  ): number[] => {
    const picked: number[] = [];
    const rem = [...quad].sort((a, b) => {
      if (preferTopLeaders) {
        const aTop = top10MatrixSet.has(a) ? 1 : 0;
        const bTop = top10MatrixSet.has(b) ? 1 : 0;
        if (aTop !== bTop && rng() < 0.72) return bTop - aTop;
      }
      return (
        (varFreq.get(a) || 0) - (varFreq.get(b) || 0) ||
        rng() - 0.5 ||
        (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
      );
    });

    for (const n of rem) {
      if (picked.length >= 3) break;
      const testCard = [...currentCard, ...picked, n].sort((a, b) => a - b);
      if (getMaxConsecutive(testCard) <= maxChainAllowed) {
        picked.push(n);
      }
    }
    for (const n of rem) {
      if (picked.length >= 3) break;
      if (!picked.includes(n)) picked.push(n);
    }
    return picked;
  };
  for (let slot = 0; slot < k; slot++) {
    const isGoldenCore = slot < goldenCoreCount;
    const rng = createMulberry32(
      hashSeed([seed, 'pure-v60-golden', blockedKeys.size, slot, isGoldenCore ? 'core' : 'tail'])
    );
    const requireAsymmetry = asymIndices.has(slot);

    let minRepeat = 8;
    let maxRepeat = 11;
    if (regimeInfo.regime === 'CAÇA-RESSACA') {
      minRepeat = 8;
      maxRepeat = 10;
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
    const maxChainAllowed = canTakeLongSeq ? 5 : 4;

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

      const built: number[] = [];
      for (const q of quadrants) {
        const pQ = pickFromQuadrant(
          q,
          rng,
          built,
          maxChainAllowed,
          isGoldenCore && attempt <= 1600
        );
        built.push(...pQ);
      }

      const sorted = built.sort((a, b) => a - b);
      if (sorted.length !== 15) continue;

      const key = sorted.join('-');
      if (selectedKeys.has(key)) continue;

      const maxRun = getMaxConsecutive(sorted);
      if (maxRun < 3 || maxRun > maxChainAllowed) continue;

      // Vistoria Geométrica v6.0 (Malha 2x2 + Cruz Central + Diagonais + Anti-Crowd na cauda)
      if (attempt <= 1800) {
        const topo = getTopologyMetrics(sorted);
        if (isGoldenCore) {
          if (topo.corners.some((c) => c < 1 || c > 3)) continue;
          if (topo.crossCount < 4 || topo.crossCount > 7) continue;
          if (topo.diagCount < 3 || topo.diagCount > 7) continue;
        } else {
          if (topo.crossCount < 3 || topo.crossCount > 8) continue;
          if (attempt <= 900 && topo.highAntiCrowdCount < 7) continue;
        }
      }

      if (strictCap && k >= 4) {
        let capOk = true;
        for (const n of sorted) {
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
      const triples = (arr: number[]): number[][] => [
        [arr[0], arr[1], arr[2]],
        [arr[0], arr[1], arr[3]],
        [arr[0], arr[2], arr[3]],
        [arr[1], arr[2], arr[3]],
      ];
      const t1List = triples(grid2x10.b1);
      const t2List = triples(grid2x10.b2);
      const t3List = triples(grid2x10.b3);
      const t4List = triples(grid2x10.b4);
      const t5List = triples(grid2x10.b5);

      const fallbackMaxRun = currentLongSeqCount < maxAllowedLongSeq ? 5 : 4;
      const passRules: Array<{ maxR: number; minH: number; strictGeom: boolean }> = [
        { maxR: fallbackMaxRun, minH: 3, strictGeom: true },
        { maxR: 6, minH: 2, strictGeom: true },
        { maxR: 6, minH: 1, strictGeom: false },
      ];

      for (const rule of passRules) {
        for (const t1 of t1List) {
          for (const t2 of t2List) {
            for (const t3 of t3List) {
              for (const t4 of t4List) {
                for (const t5 of t5List) {
                  const sorted = [...t1, ...t2, ...t3, ...t4, ...t5].sort((a, b) => a - b);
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
          if (chosenCard) break;
        }
        if (chosenCard) break;
      }
    }

    const finalCard =
      chosenCard ||
      [
        ...grid2x10.b1.slice(0, 3),
        ...grid2x10.b2.slice(0, 3),
        ...grid2x10.b3.slice(0, 3),
        ...grid2x10.b4.slice(0, 3),
        ...grid2x10.b5.slice(0, 3),
      ].sort((a, b) => a - b);

    const runLen = getMaxConsecutive(finalCard);
    if (runLen === 5 || runLen === 6) currentLongSeqCount++;

    selected.push(finalCard);
    selectedKeys.add(finalCard.join('-'));
    for (const n of finalCard) {
      varFreq.set(n, (varFreq.get(n) || 0) + 1);
    }
  }

  const appliedBlocks = [
    `Pure v6.0 Áureo M20 (${k})`,
    `Grade 2×10 Assimétrica (3-3-3-3-3)`,
    `Malha 2×2 + Cruz Central`,
  ];

  return {
    tickets: selected,
    matrixRes,
    grid4x4,
    grid2x10,
    metricsDesc,
    appliedBlocks,
    mirrorCardIndices: [],
  };
}
