import {
  balanceAntiMonopolyCap,
  enforceTailEiContainment,
  isStructurallyValidCard,
  TicketFilterSpec,
} from './anomaly-mutator';
import {
  buildGrid4x4,
  buildStratifiedMatrix19,
  computeNumberMetrics,
  createMulberry32,
  getHammingDistance,
  hashSeed,
} from './core';
import {
  Grid4x4,
  HistoricalDraw,
  Matrix19Result,
  NumberMetrics,
  RegimeDetection,
} from './types';

export interface PureEngineResult {
  tickets: number[][];
  fixedNumbers: number[];
  matrixRes: Matrix19Result;
  grid4x4: Grid4x4;
  metricsDesc: NumberMetrics[];
  appliedBlocks: string[];
  mirrorCardIndices: number[];
}

export function runPureEngineV5(
  drawsDesc: HistoricalDraw[],
  regimeInfo: RegimeDetection,
  k: number,
  seed: number,
  useEi: boolean
): PureEngineResult {
  const metricsDesc = computeNumberMetrics(drawsDesc, regimeInfo);
  const matrixRes = buildStratifiedMatrix19(metricsDesc, regimeInfo, 19);
  const grid4x4 = buildGrid4x4(matrixRes.matrix19, [], metricsDesc);
  const lastDrawSet = new Set(drawsDesc.at(0)?.numbers || []);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));

  const isHighCompress =
    regimeInfo.regime === 'CAÇA' ||
    regimeInfo.regime === 'REBOTE-DE-FUNDO' ||
    regimeInfo.regime === 'CRUZEIRO-PROFUNDO';

  const minRepeat = isHighCompress ? 9 : 8;
  const maxRepeat = isHighCompress ? 11 : 10;

  const asymTargetCount = k >= 6 ? Math.max(2, Math.round(k * 0.3)) : 0;
  const asymIndices = new Set<number>();
  if (asymTargetCount > 0) {
    const candidateSlots = Array.of(3, 4, 6, 7, 1, 5, 8, 9).filter((idx) => idx < k);
    for (const s of candidateSlots.slice(0, asymTargetCount)) {
      asymIndices.add(s);
    }
  }

  const weightedPool: number[] = [];
  matrixRes.matrix19.forEach((num, idx) => {
    const w = Math.max(2, 14 - Math.floor(idx / 2));
    for (let c = 0; c < w; c++) weightedPool.push(num);
  });

  const maxVarCap = k >= 4 ? Math.max(2, Math.floor(0.8 * k)) : k;
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>();

  for (let slot = 0; slot < k; slot++) {
    const blockId = slot < 3 ? 1 : slot < 6 ? 2 : slot < 8 ? 3 : 4;
    const rng = createMulberry32(hashSeed([seed, 'pure', blockId, slot]));
    const requireAsymmetry = asymIndices.has(slot);

    const spec: TicketFilterSpec = {
      targetCrossers: regimeInfo.targetCrossers,
      minRepeat,
      maxRepeat,
      requireAsymmetry,
      allowRun5: regimeInfo.regime === 'CAÇA' && slot === 0,
    };

    let chosenCard: number[] | null = null;

    for (let attempt = 1; attempt <= 2500; attempt++) {
      const softFallback = attempt > 1000;
      const relaxRepeat = attempt > 1800;
      const pickSet = new Set<number>();
      let guard = 0;

      while (pickSet.size < 15 && guard < 150) {
        guard++;
        const candNum = weightedPool.at(Math.floor(rng() * weightedPool.length))!;
        if ((varFreq.get(candNum) || 0) < maxVarCap) {
          pickSet.add(candNum);
        } else if (guard > 55) {
          pickSet.add(candNum);
        }
      }

      if (pickSet.size !== 15) continue;
      const sorted = Array.from(pickSet).sort((a, b) => a - b);
      const key = sorted.join('-');
      if (selectedKeys.has(key)) continue;

      let capOk = true;
      for (const n of sorted) {
        if ((varFreq.get(n) || 0) + 1 > maxVarCap) {
          capOk = false;
          break;
        }
      }
      if (!capOk) continue;

      let hammingOk = true;
      for (const prev of selected) {
        if (getHammingDistance(sorted, prev) < 3) {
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
      // Garantia absoluta de 15 dezenas: preenche respeitando teto e completa com as melhores restantes se necessário
      const fallbackSet = new Set<number>();
      const rankedMatrix = [...matrixRes.matrix19].sort(
        (a, b) =>
          (varFreq.get(a) || 0) - (varFreq.get(b) || 0) ||
          (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
      );

      for (const n of rankedMatrix) {
        if (fallbackSet.size >= 15) break;
        if ((varFreq.get(n) || 0) < maxVarCap) {
          fallbackSet.add(n);
        }
      }

      for (const n of rankedMatrix) {
        if (fallbackSet.size >= 15) break;
        fallbackSet.add(n);
      }

      if (fallbackSet.size < 15) {
        for (const m of metricsDesc) {
          if (fallbackSet.size >= 15) break;
          fallbackSet.add(m.num);
        }
      }

      chosenCard = Array.from(fallbackSet).sort((a, b) => a - b);
    }

    selected.push(chosenCard);
    selectedKeys.add(chosenCard.join('-'));
    for (const n of chosenCard) {
      varFreq.set(n, (varFreq.get(n) || 0) + 1);
    }
  }

  let final15 = selected;
  let mirrorCardIndices: number[] = [];

  if (useEi && k >= 8) {
    const tailRes = enforceTailEiContainment(
      selected,
      matrixRes.eiNumbers,
      [],
      metricsDesc,
      lastDrawSet,
      regimeInfo.regime
    );
    final15 = tailRes.tickets;
    mirrorCardIndices = tailRes.mirrorCardIndices;
  }

  final15 = balanceAntiMonopolyCap(
    final15,
    matrixRes.matrix19,
    [],
    metricsDesc,
    hashSeed([seed, 'pure-cap'])
  );

  const appliedBlocks =
    k === 10
      ? ['Bloco 1 (3)', 'Bloco 2 (3)', 'Bloco 3 (2)', 'Bloco 4 (2)']
      : [`Roteador Gravitacional (${k})`];

  return {
    tickets: final15,
    fixedNumbers: [],
    matrixRes,
    grid4x4,
    metricsDesc,
    appliedBlocks,
    mirrorCardIndices,
  };
}
