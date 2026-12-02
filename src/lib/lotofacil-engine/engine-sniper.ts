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
  getRow,
  hashSeed,
} from './core';
import { selectElasticFixedByRegime } from './engine-elastic';
import {
  Grid4x4,
  HistoricalDraw,
  Matrix19Result,
  NumberMetrics,
  RegimeDetection,
} from './types';

export interface SniperEngineResult {
  tickets: number[][];
  fixedNumbers: number[];
  matrixRes: Matrix19Result;
  grid4x4: Grid4x4;
  metricsDesc: NumberMetrics[];
  appliedBlocks: string[];
  mirrorCardIndices: number[];
}

function selectSniperTridentFixed(
  matrix19: number[],
  metricsDesc: NumberMetrics[],
  regimeInfo: RegimeDetection,
  elasticFixed: number[]
): number[] {
  const matSet = new Set(matrix19);
  const matMetrics = metricsDesc.filter((m) => matSet.has(m.num));
  const { regime } = regimeInfo;

  let eligible: NumberMetrics[];
  if (regime === 'REBOTE-DE-FUNDO' || regime === 'CRUZEIRO-PROFUNDO') {
    eligible = matMetrics.filter((m) => m.wasPresent && m.streak === 1);
  } else if (regime === 'CAÇA-RESSACA') {
    eligible = matMetrics.filter(
      (m) =>
        (m.wasPresent && (m.streak === 1 || m.streak === 2)) ||
        (!m.wasPresent && (m.jejum === 2 || m.jejum === 3))
    );
  } else if (regime === 'CRUZEIRO-NEUTRO') {
    eligible = matMetrics.filter((m) => m.streak <= 2);
  } else {
    eligible = matMetrics.filter((m) => m.streak <= 3);
  }

  const pool = eligible.length >= 3 ? eligible : matMetrics;

  // Monta base de 3 fixas em 3 linhas distintas
  const pickTrident = (skipNum?: number): number[] => {
    const chosen: number[] = [];
    const usedRows = new Set<number>();
    for (const item of pool) {
      if (item.num === skipNum) continue;
      if (chosen.length >= 3) break;
      if (!usedRows.has(item.row)) {
        chosen.push(item.num);
        usedRows.add(item.row);
      }
    }
    for (const item of pool) {
      if (item.num === skipNum) continue;
      if (chosen.length >= 3) break;
      if (!chosen.includes(item.num)) chosen.push(item.num);
    }
    return chosen.slice(0, 3).sort((a, b) => a - b);
  };

  const firstAttempt = pickTrident();
  const elasticSet = new Set(elasticFixed);
  const isIdenticalToElastic =
    firstAttempt.length === elasticFixed.length &&
    firstAttempt.every((n) => elasticSet.has(n));

  if (isIdenticalToElastic && firstAttempt.length === 3) {
    // Rotaciona a 3ª fixa pelo próximo líder elegível do Q1 garantindo blindagem cruzada
    const rotated = pickTrident(firstAttempt.at(2));
    if (rotated.length === 3) return rotated;
  }

  return firstAttempt;
}

export function runSniperEngineV5(
  drawsDesc: HistoricalDraw[],
  regimeInfo: RegimeDetection,
  k: number,
  seed: number,
  useEi: boolean
): SniperEngineResult {
  const metricsDesc = computeNumberMetrics(drawsDesc, regimeInfo);
  const matrixSize = k >= 16 ? 20 : 19;
  const matrixRes = buildStratifiedMatrix19(metricsDesc, regimeInfo, matrixSize);
  const elasticFixed = selectElasticFixedByRegime(
    matrixRes.matrix19,
    metricsDesc,
    regimeInfo
  );
  const fixedNumbers = selectSniperTridentFixed(
    matrixRes.matrix19,
    metricsDesc,
    regimeInfo,
    elasticFixed
  );
  const fixedSet = new Set(fixedNumbers);
  const grid4x4 = buildGrid4x4(matrixRes.matrix19, fixedNumbers, metricsDesc);
  const lastDrawSet = new Set(drawsDesc.at(0)?.numbers || []);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));

  const isHighCompress =
    regimeInfo.regime === 'CAÇA' ||
    regimeInfo.regime === 'REBOTE-DE-FUNDO' ||
    regimeInfo.regime === 'CRUZEIRO-PROFUNDO';

  const minRepeat = isHighCompress ? 9 : 8;
  const maxRepeat = isHighCompress ? 11 : 10;

  // Cota exata de assimetria Par/Ímpar (30% do lote)
  const asymTargetCount = k >= 6 ? Math.max(2, Math.round(k * 0.3)) : 0;
  const asymIndices = new Set<number>();
  if (asymTargetCount > 0) {
    const candidateSlots = Array.of(4, 6, 8, 2, 1, 5, 7, 9).filter((idx) => idx < k);
    for (const s of candidateSlots.slice(0, asymTargetCount)) {
      asymIndices.add(s);
    }
  }

  const maxVarCap = k >= 4 ? Math.max(2, Math.floor(0.8 * k)) : k;
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>();

  const pickFromQuadrant = (
    quad: number[],
    count: number,
    rng: () => number,
    currentCard: Set<number>
  ) => {
    const avail = quad.filter((n) => !currentCard.has(n));
    const shuffled = [...avail].sort(
      (a, b) =>
        (varFreq.get(a) || 0) - (varFreq.get(b) || 0) ||
        rng() - 0.5 ||
        (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
    );
    for (const n of shuffled) {
      if (currentCard.size >= 15) break;
      if (avail.length - shuffled.filter((x) => currentCard.has(x)).length <= 4 - count) {
        break;
      }
      if ((varFreq.get(n) || 0) < maxVarCap) {
        currentCard.add(n);
      }
      const pickedInQuad = quad.filter((x) => currentCard.has(x)).length;
      if (pickedInQuad >= count) break;
    }
    // Completa se algum atingiu teto
    for (const n of shuffled) {
      const pickedInQuad = quad.filter((x) => currentCard.has(x)).length;
      if (pickedInQuad >= count || currentCard.size >= 15) break;
      currentCard.add(n);
    }
  };

  for (let slot = 0; slot < k; slot++) {
    const blockId = slot < 4 ? 1 : slot < 6 ? 2 : slot < 8 ? 3 : 4;
    const rng = createMulberry32(hashSeed([seed, 'sniper', blockId, slot]));
    const requireAsymmetry = asymIndices.has(slot);

    // 70% do lote: 4 Q1 + 3 Q2 + 3 Q3 + 2 Q4 | 30%: 3 Q1 + 4 Q2 + 3 Q3 + 2 Q4
    const useAltQuota = slot >= Math.ceil(k * 0.7);
    const q1Quota = useAltQuota ? 3 : 4;
    const q2Quota = useAltQuota ? 4 : 3;
    const q3Quota = 3;
    const q4Quota = 2;

    const spec: TicketFilterSpec = {
      targetCrossers: regimeInfo.targetCrossers,
      minRepeat,
      maxRepeat,
      requireAsymmetry,
      allowRun5: regimeInfo.regime === 'CAÇA' && slot === 0,
    };

    let chosenCard: number[] | null = null;

    for (let attempt = 1; attempt <= 2500; attempt++) {
      const softFallback = attempt > 1200;
      const relaxRepeat = attempt > 2000;
      const cardSet = new Set<number>(fixedNumbers);

      pickFromQuadrant(grid4x4.q1, q1Quota, rng, cardSet);
      pickFromQuadrant(grid4x4.q2, q2Quota, rng, cardSet);
      pickFromQuadrant(grid4x4.q3, q3Quota, rng, cardSet);
      pickFromQuadrant(grid4x4.q4, q4Quota, rng, cardSet);

      if (cardSet.size < 15) {
        for (const n of grid4x4.all16) {
          if (cardSet.size >= 15) break;
          cardSet.add(n);
        }
      }

      if (cardSet.size !== 15) continue;
      const sorted = Array.from(cardSet).sort((a, b) => a - b);
      const key = sorted.join('-');
      if (selectedKeys.has(key)) continue;

      let capOk = true;
      for (const n of sorted) {
        if (!fixedSet.has(n) && (varFreq.get(n) || 0) + 1 > maxVarCap) {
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
      const fallbackSet = new Set<number>(fixedNumbers);
      const rankedVars = [...grid4x4.all16].sort(
        (a, b) =>
          (varFreq.get(a) || 0) - (varFreq.get(b) || 0) ||
          (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
      );
      for (const n of rankedVars) {
        if (fallbackSet.size >= 15) break;
        fallbackSet.add(n);
      }
      chosenCard = Array.from(fallbackSet).sort((a, b) => a - b);
    }

    selected.push(chosenCard);
    selectedKeys.add(chosenCard.join('-'));
    for (const n of chosenCard) {
      if (!fixedSet.has(n)) {
        varFreq.set(n, (varFreq.get(n) || 0) + 1);
      }
    }
  }

  let final15 = selected;
  let mirrorCardIndices: number[] = [];

  if (useEi && k >= 8) {
    const tailRes = enforceTailEiContainment(
      selected,
      matrixRes.eiNumbers,
      fixedNumbers,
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
    fixedNumbers,
    metricsDesc,
    hashSeed([seed, 'sniper-cap'])
  );

  const appliedBlocks =
    k === 10
      ? ['Grade 4×4 B1 (4)', 'Grade 4×4 B2 (2)', 'Grade 4×4 B3 (2)', 'Grade 4×4 B4 (2)']
      : [`Grade 4×4 Tridente (${k})`];

  return {
    tickets: final15,
    fixedNumbers,
    matrixRes,
    grid4x4,
    metricsDesc,
    appliedBlocks,
    mirrorCardIndices,
  };
}
