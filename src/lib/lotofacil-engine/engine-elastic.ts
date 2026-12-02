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
import {
  Grid4x4,
  HistoricalDraw,
  Matrix19Result,
  NumberMetrics,
  RegimeDetection,
} from './types';

export interface ElasticEngineResult {
  tickets: number[][];
  fixedNumbers: number[];
  matrixRes: Matrix19Result;
  grid4x4: Grid4x4;
  metricsDesc: NumberMetrics[];
  appliedBlocks: string[];
  mirrorCardIndices: number[];
}

export function selectElasticFixedByRegime(
  matrix19: number[],
  metricsDesc: NumberMetrics[],
  regimeInfo: RegimeDetection,
  diversifyBolao = false,
  batchNumber = 1
): number[] {
  const matSet = new Set(matrix19);
  const matMetrics = metricsDesc.filter((m) => matSet.has(m.num));
  const { regime } = regimeInfo;

  const pickDistinctRows = (pool: NumberMetrics[], count: number, already: number[]): number[] => {
    const chosen = [...already];
    const usedRows = new Set(chosen.map((n) => getRow(n)));
    const offset =
      diversifyBolao && batchNumber >= 2 && pool.length > count
        ? ((batchNumber - 1) * 2) % pool.length
        : 0;
    const rotated = offset > 0 ? [...pool.slice(offset), ...pool.slice(0, offset)] : pool;

    for (const item of rotated) {
      if (chosen.length >= count) break;
      if (chosen.includes(item.num)) continue;
      if (!usedRows.has(item.row)) {
        chosen.push(item.num);
        usedRows.add(item.row);
      }
    }
    for (const item of rotated) {
      if (chosen.length >= count) break;
      if (!chosen.includes(item.num)) chosen.push(item.num);
    }
    return chosen.slice(0, count).sort((a, b) => a - b);
  };

  if (regime === 'CAÇA') {
    const eligible = matMetrics.filter((m) => m.streak <= 3);
    const pool = eligible.length >= 4 ? eligible : matMetrics;
    return pickDistinctRows(pool, 4, []);
  }

  if (regime === 'CAÇA-RESSACA') {
    // 2 presentes jovens (streak 1..2) + 1 ausente de retorno (jejum 2..3), 0 com streak >= 3
    const youngPresent = matMetrics.filter(
      (m) => m.wasPresent && (m.streak === 1 || m.streak === 2)
    );
    const twoPresent = pickDistinctRows(youngPresent, 2, []);
    const returnAbsent = matMetrics.filter(
      (m) => !m.wasPresent && (m.jejum === 2 || m.jejum === 3)
    );
    const fallbackAbsent = matMetrics.filter((m) => !m.wasPresent && m.streak < 3);
    return pickDistinctRows(
      returnAbsent.length > 0 ? returnAbsent : fallbackAbsent,
      3,
      twoPresent
    );
  }

  if (regime === 'REBOTE-DE-FUNDO') {
    // 100% das 3 fixas com streak === 1 (recém-chegadas em lastDraw)
    const streak1 = matMetrics.filter((m) => m.wasPresent && m.streak === 1);
    const fallback = matMetrics.filter((m) => m.streak < 3);
    return pickDistinctRows(streak1.length >= 3 ? streak1 : fallback, 3, []);
  }

  if (regime === 'CRUZEIRO-PROFUNDO') {
    // Proibido streak >= 3 -> 3 fixas exclusivas de streak === 1 em linhas distintas
    const streak1 = matMetrics.filter((m) => m.wasPresent && m.streak === 1);
    const fallback = matMetrics.filter((m) => m.streak < 3);
    return pickDistinctRows(streak1.length >= 3 ? streak1 : fallback, 3, []);
  }

  // CRUZEIRO-NEUTRO: 2 fixas de ciclo médio (streak === 2)
  const streak2 = matMetrics.filter((m) => m.wasPresent && m.streak === 2);
  const fallback = matMetrics.filter((m) => m.streak <= 2);
  return pickDistinctRows(streak2.length >= 2 ? streak2 : fallback, 2, []);
}
export function runElasticEngineV5(
  drawsDesc: HistoricalDraw[],
  regimeInfo: RegimeDetection,
  k: number,
  seed: number,
  useEi: boolean,
  diversifyBolao = false,
  batchNumber = 1
): ElasticEngineResult {
  const metricsDesc = computeNumberMetrics(drawsDesc, regimeInfo);
  const matrixRes = buildStratifiedMatrix19(metricsDesc, regimeInfo, 19);
  const fixedNumbers = selectElasticFixedByRegime(
    matrixRes.matrix19,
    metricsDesc,
    regimeInfo,
    diversifyBolao,
    batchNumber
  );
  const fixedSet = new Set(fixedNumbers);
  const grid4x4 = buildGrid4x4(matrixRes.matrix19, fixedNumbers, metricsDesc);
  const lastDrawSet = new Set(drawsDesc.at(0)?.numbers || []);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));

  const varsPool = matrixRes.matrix19.filter((n) => !fixedSet.has(n));
  const varsNeeded = 15 - fixedNumbers.length;

  const weightedVars: number[] = [];
  varsPool.forEach((num, idx) => {
    const w = Math.max(2, 13 - Math.floor(idx / 2));
    for (let c = 0; c < w; c++) weightedVars.push(num);
  });

  // Cota exata de assimetria (30% do lote)
  const asymTargetCount = k >= 6 ? Math.max(2, Math.round(k * 0.3)) : 0;
  const asymIndices = new Set<number>();
  if (asymTargetCount > 0) {
    const candidateSlots = Array.of(2, 4, 6, 8, 1, 5, 7, 9).filter((idx) => idx < k);
    for (const s of candidateSlots.slice(0, asymTargetCount)) {
      asymIndices.add(s);
    }
  }

  const maxVarCap = k >= 4 ? Math.max(2, Math.floor(0.8 * k)) : k;
  const varFreq = new Map<number, number>();
  const selected: number[][] = [];
  const selectedKeys = new Set<string>();
  const disjointComplementKeys = new Set<string>();

  for (let slot = 0; slot < k; slot++) {
    const rng = createMulberry32(hashSeed([seed, 'elastic', slot]));
    const requireAsymmetry = asymIndices.has(slot);

    // Roteamento bifurcado na CAÇA-RESSACA: 60% (0..5) em 8..9 rep; 40% (6..9) em 10..11 rep
    let minRepeat = 8;
    let maxRepeat = 11;
    if (regimeInfo.regime === 'CAÇA-RESSACA') {
      const splitPoint = Math.ceil(k * 0.6);
      if (slot < splitPoint) {
        minRepeat = 8;
        maxRepeat = 9;
      } else {
        minRepeat = 10;
        maxRepeat = 11;
      }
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
      allowRun5: regimeInfo.regime === 'CAÇA' && slot === 0,
    };

    let chosenCard: number[] | null = null;

    for (let attempt = 1; attempt <= 2500; attempt++) {
      const softFallback = attempt > 1200;
      const relaxRepeat = attempt > 2000;
      const pickSet = new Set<number>(fixedNumbers);
      let guard = 0;

      while (pickSet.size < 15 && guard < 120) {
        guard++;
        const candVar = weightedVars.at(Math.floor(rng() * weightedVars.length))!;
        if ((varFreq.get(candVar) || 0) < maxVarCap) {
          pickSet.add(candVar);
        } else if (guard > 60) {
          pickSet.add(candVar);
        }
      }

      if (pickSet.size !== 15) continue;
      const sorted = Array.from(pickSet).sort((a, b) => a - b);
      const key = sorted.join('-');
      if (selectedKeys.has(key)) continue;

      // Complementos disjuntos das variáveis não utilizadas da matriz
      const compKey = varsPool.filter((v) => !pickSet.has(v)).join('-');
      if (attempt < 900 && disjointComplementKeys.has(compKey)) continue;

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
      disjointComplementKeys.add(compKey);
      break;
    }

    if (!chosenCard) {
      const fallbackSet = new Set<number>(fixedNumbers);
      const rankedVars = [...varsPool].sort(
        (a, b) =>
          (varFreq.get(a) || 0) - (varFreq.get(b) || 0) ||
          (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
      );
      for (const n of rankedVars.slice(0, varsNeeded)) {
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
    hashSeed([seed, 'elastic-cap'])
  );

  const appliedBlocks =
    regimeInfo.regime === 'CAÇA-RESSACA'
      ? [
          `Inversão 8-9 rep (${Math.ceil(k * 0.6)})`,
          `Escudo 10-11 rep (${k - Math.ceil(k * 0.6)})`,
        ]
      : [`Complementos Disjuntos (${k})`];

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
