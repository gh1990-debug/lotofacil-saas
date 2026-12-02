import {
  balanceAntiMonopolyCap,
  enforceTailEiContainment,
  isStructurallyValidCard,
  TicketFilterSpec,
} from './anomaly-mutator';
import {
  buildGrid2x10,
  buildGrid4x4,
  buildPureMatrix20,
  computeNumberMetrics,
  createMulberry32,
  getHammingDistance,
  hashSeed,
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
  fixedNumbers: number[];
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
  useEi: boolean
): PureEngineResult {
  const metricsDesc = computeNumberMetrics(drawsDesc, regimeInfo);
  const matrixRes = buildPureMatrix20(metricsDesc, regimeInfo);
  const grid2x10 = buildGrid2x10(matrixRes.matrix19);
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

  const maxVarCap = k >= 4 ? Math.max(2, Math.floor(0.8 * k)) : k;
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>();
  const quads = Array.of(
    grid2x10.b1,
    grid2x10.b2,
    grid2x10.b3,
    grid2x10.b4,
    grid2x10.b5
  );

  const buildQuota3Card = (rng: () => number, enforceUniformCap: boolean): number[] => {
    const picked: number[] = [];
    for (const q of quads) {
      const ordered = [...q].sort((a, b) => {
        const fDiff = (varFreq.get(a) || 0) - (varFreq.get(b) || 0);
        if (fDiff !== 0) return fDiff;
        return rng() - 0.5 || (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0);
      });
      let qCount = 0;
      for (const n of ordered) {
        if (qCount >= 3) break;
        if (!enforceUniformCap || (varFreq.get(n) || 0) < maxVarCap) {
          picked.push(n);
          qCount++;
        }
      }
      for (const n of ordered) {
        if (qCount >= 3) break;
        if (!picked.includes(n)) {
          picked.push(n);
          qCount++;
        }
      }
    }
    return picked.sort((a, b) => a - b);
  };
  for (let slot = 0; slot < k; slot++) {
    const blockId = slot < 3 ? 1 : slot < 6 ? 2 : slot < 8 ? 3 : 4;
    const rng = createMulberry32(hashSeed([seed, 'pure-supreme', blockId, slot]));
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
      const softFallback = attempt > 1100;
      const relaxRepeat = attempt > 1900;
      const sorted = buildQuota3Card(rng, attempt <= 2100);

      if (sorted.length !== 15) continue;
      const key = sorted.join('-');
      if (selectedKeys.has(key)) continue;

      if (attempt <= 2100) {
        let capOk = true;
        for (const n of sorted) {
          if ((varFreq.get(n) || 0) + 1 > maxVarCap) {
            capOk = false;
            break;
          }
        }
        if (!capOk) continue;
      }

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
      chosenCard = buildQuota3Card(rng, false);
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
    hashSeed([seed, 'pure-supreme-cap'])
  );

  const appliedBlocks =
    k === 10
      ? ['Pure Supreme M20', 'Grade 2×10 (3-3-3-3-3)', 'Blocos 3-3-2-2']
      : [`Pure Supreme M20 • Grade 2×10 (${k})`];

  return {
    tickets: final15,
    fixedNumbers: [],
    matrixRes,
    grid4x4,
    grid2x10,
    metricsDesc,
    appliedBlocks,
    mirrorCardIndices,
  };
}
