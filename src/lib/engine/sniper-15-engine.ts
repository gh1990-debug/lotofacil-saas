import {
  buildStratifiedMatrix,
  computeNumberMetrics,
  createMulberry32,
  EngineParams,
  FRAME_SET,
  getCol,
  getHammingDistance,
  getRow,
  hashSeed,
  HistoricalDraw,
  NumberMetrics,
  PRIMES_SET,
  RegimeState,
} from './engine-core';
import {
  applyOrganicAnomalyMutation,
  enforceAntiMonopolyCap,
  enforceExactAsymmetryQuota,
  enforceMirrorShieldOnTail,
  getSpatialCrossersCount,
  isValidSniperTicket,
  SniperFilterConfig,
} from './organic-anomaly-mutator';

export interface SniperGrid4x4 {
  q1: number[];
  q2: number[];
  q3: number[];
  q4: number[];
  all16: number[];
}

export interface Sniper15Result {
  tickets: number[][];
  fixedNumbers: number[];
  grid4x4: SniperGrid4x4;
  matrix19: number[];
  excluded6: number[];
  mirrorNumbers: number[];
  mirrorCardIndices: number[];
  leaders: number[];
  satellites: number[];
  metrics: NumberMetrics[];
  appliedBlocks: string[];
  targetCrossers: number;
  usedFallbackCount: number;
}

export function selectSniper3Fixed(
  matrix19: number[],
  metricsDesc: NumberMetrics[],
  regime: RegimeState,
  diversifyBolao = false,
  batchNumber = 1
): number[] {
  const matSet = new Set(matrix19);
  const matMetrics = metricsDesc.filter((m) => matSet.has(m.num));
  const pool =
    regime === 'CACA'
      ? matMetrics.filter((m) => m.streak <= 3)
      : matMetrics.filter((m) => m.streak <= 2);

  const candidates = pool.length >= 3 ? pool : matMetrics;
  const offset =
    diversifyBolao && batchNumber >= 2 && candidates.length > 3
      ? ((batchNumber - 1) * 2) % candidates.length
      : 0;
  const rotated =
    offset > 0
      ? [...candidates.slice(offset), ...candidates.slice(0, offset)]
      : candidates;

  const chosen: number[] = [];
  const usedRows = new Set<number>();

  for (const item of rotated) {
    if (chosen.length >= 3) break;
    if (!usedRows.has(item.row)) {
      chosen.push(item.num);
      usedRows.add(item.row);
    }
  }

  for (const item of rotated) {
    if (chosen.length >= 3) break;
    if (!chosen.includes(item.num)) {
      chosen.push(item.num);
    }
  }

  return chosen.slice(0, 3).sort((a, b) => a - b);
}

export function buildSniperGrid4x4(
  matrix19: number[],
  fixedNumbers: number[],
  metricsDesc: NumberMetrics[]
): SniperGrid4x4 {
  const fixedSet = new Set(fixedNumbers);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));

  const varsSorted = matrix19
    .filter((n) => !fixedSet.has(n))
    .sort((a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b);

  if (varsSorted.length < 16) {
    for (const m of metricsDesc) {
      if (varsSorted.length >= 16) break;
      if (!fixedSet.has(m.num) && !varsSorted.includes(m.num)) {
        varsSorted.push(m.num);
      }
    }
  }

  const all16 = varsSorted.slice(0, 16);
  const pickIdx = (indices: number[]) =>
    indices.map((idx) => all16[idx - 1]).filter((n) => n !== undefined);

  return {
    q1: pickIdx([1, 2, 5, 6]),
    q2: pickIdx([3, 4, 7, 8]),
    q3: pickIdx([9, 10, 13, 14]),
    q4: pickIdx([11, 12, 15, 16]),
    all16,
  };
}
export function runSniper15Engine(
  drawsDesc: HistoricalDraw[],
  regime: RegimeState,
  lastRep: number,
  params: EngineParams
): Sniper15Result {
  const K = Math.max(1, Math.min(100, Number(params.ticketCount || 10)));
  const seedBase =
    params.variationSeed !== undefined
      ? Number(params.variationSeed)
      : hashSeed([
          drawsDesc[0]?.contest_number || 0,
          'sniper_15',
          params.batchNumber || 1,
        ]);

  const metricsDesc = computeNumberMetrics(drawsDesc, regime);
  const matrixSize = K >= 16 ? 20 : 19;
  const matrixRes = buildStratifiedMatrix(metricsDesc, regime, lastRep, matrixSize);

  const fixedNumbers = selectSniper3Fixed(
    matrixRes.matrix19,
    metricsDesc,
    regime,
    Boolean(params.diversifyBolao),
    Math.max(1, Number(params.batchNumber || 1))
  );
  const fixedSet = new Set(fixedNumbers);
  const grid = buildSniperGrid4x4(matrixRes.matrix19, fixedNumbers, metricsDesc);
  const lastDrawSet = new Set(drawsDesc[0]?.numbers || []);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));

  const isExtremeHangover = lastRep >= 11;
  const isStrongRebound = lastRep <= 7;
  const targetCrossers = isExtremeHangover ? 6 : 8;
  const minRepeat = isExtremeHangover ? 8 : isStrongRebound ? 9 : regime === 'CACA' ? 9 : 8;
  const maxRepeat = isExtremeHangover ? 11 : regime === 'CACA' ? 11 : 10;

  const selected: number[][] = [];
  const selectedKeys = new Set<string>();
  const varFreq = new Map<number, number>();
  const maxVarCap = K >= 4 ? Math.max(2, Math.floor(0.8 * K)) : K;
  let usedFallbackCount = 0;

  const asymTargetCount = K >= 6 ? Math.max(2, Math.round(K * 0.3)) : 0;
  const asymSlotIndices = new Set<number>();
  if (asymTargetCount > 0) {
    const candidateSlots = [2, 4, 6, 8, 1, 5, 7, 9, 10, 11].filter((idx) => idx < K);
    for (const s of candidateSlots.slice(0, asymTargetCount)) {
      asymSlotIndices.add(s);
    }
  }

  const pickFromQuadrant = (
    quad: number[],
    count: number,
    rng: () => number,
    currentCard: Set<number>,
    strictCap: boolean
  ) => {
    const avail = quad.filter((n) => !currentCard.has(n));
    const shuffled = [...avail].sort(
      (a, b) =>
        (strictCap ? (varFreq.get(a) || 0) - (varFreq.get(b) || 0) : 0) ||
        rng() - 0.5 ||
        (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
    );
    for (const n of shuffled) {
      if (currentCard.size >= 15) break;
      const pickedInQuad = quad.filter((x) => currentCard.has(x)).length;
      if (pickedInQuad >= count) break;
      if (!strictCap || (varFreq.get(n) || 0) < maxVarCap) {
        currentCard.add(n);
      }
    }
    for (const n of shuffled) {
      const pickedInQuad = quad.filter((x) => currentCard.has(x)).length;
      if (pickedInQuad >= count || currentCard.size >= 15) break;
      currentCard.add(n);
    }
  };

  for (let slot = 0; slot < K; slot++) {
    const blockId =
      K === 12
        ? slot < 4
          ? 1
          : slot < 8
          ? 2
          : slot < 10
          ? 3
          : 4
        : slot < 4
        ? 1
        : slot < 6
        ? 2
        : slot < 8
        ? 3
        : 4;

    const rng = createMulberry32(hashSeed([seedBase, 'sniper15', blockId, slot]));
    const requireAsymmetry = asymSlotIndices.has(slot);

    const q1Quota = K === 12 && slot >= 10 ? 3 : 4;
    const q2Quota = K === 12 && slot >= 10 ? 4 : 3;
    const q3Quota = 3;
    const q4Quota = 2;

    const filterCfg: SniperFilterConfig = {
      targetCrossers,
      minRepeat,
      maxRepeat,
      requireAsymmetry,
      allowRun5: regime === 'CACA' && slot === 0,
    };

    let chosenCard: number[] | null = null;

    for (let attempt = 1; attempt <= 2500; attempt++) {
      const softFallback = attempt > 1100;
      const relaxRepeat = attempt > 1800;
      const strictCap = attempt <= 2100;
      const cardSet = new Set<number>(fixedNumbers);

      pickFromQuadrant(grid.q1, q1Quota, rng, cardSet, strictCap);
      pickFromQuadrant(grid.q2, q2Quota, rng, cardSet, strictCap);
      pickFromQuadrant(grid.q3, q3Quota, rng, cardSet, strictCap);
      pickFromQuadrant(grid.q4, q4Quota, rng, cardSet, strictCap);

      if (cardSet.size < 15) {
        for (const n of grid.all16) {
          if (cardSet.size >= 15) break;
          cardSet.add(n);
        }
      }

      if (cardSet.size !== 15) continue;
      const sorted = Array.from(cardSet).sort((a, b) => a - b);
      const key = sorted.join('-');
      if (selectedKeys.has(key)) continue;

      if (strictCap) {
        let capExceeded = false;
        for (const n of sorted) {
          if (!fixedSet.has(n) && (varFreq.get(n) || 0) + 1 > maxVarCap) {
            capExceeded = true;
            break;
          }
        }
        if (capExceeded) continue;
      }

      let hammingOk = true;
      for (const prev of selected) {
        if (getHammingDistance(sorted, prev) < 3) {
          hammingOk = false;
          break;
        }
      }
      if (!hammingOk) continue;

      const activeCfg: SniperFilterConfig = relaxRepeat
        ? { ...filterCfg, minRepeat: 7, maxRepeat: 12 }
        : filterCfg;

      if (!isValidSniperTicket(sorted, lastDrawSet, activeCfg, softFallback)) {
        continue;
      }

      chosenCard = sorted;
      break;
    }

    if (!chosenCard) {
      usedFallbackCount++;
      const fallbackSet = new Set<number>(fixedNumbers);
      const pool = metricsDesc.map((m) => m.num).filter((n) => !fixedSet.has(n));
      for (const n of pool) {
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

  if (!params.disableAnomalies) {
    final15 = enforceExactAsymmetryQuota(
      final15,
      fixedNumbers,
      metricsDesc,
      lastDrawSet,
      hashSeed([seedBase, 'sniper-asym'])
    );

    final15 = applyOrganicAnomalyMutation(
      final15,
      matrixRes.matrix19,
      fixedNumbers,
      metricsDesc,
      lastDrawSet,
      regime,
      hashSeed([seedBase, 'sniper-anomaly']),
      true
    );

    const useMirrorShield = params.useMirrorShield !== false;
    if (useMirrorShield && K >= 8) {
      const mirrorRes = enforceMirrorShieldOnTail(
        final15,
        matrixRes.mirrorNumbers,
        fixedNumbers,
        metricsDesc,
        lastDrawSet,
        regime
      );
      final15 = mirrorRes.tickets;
      mirrorCardIndices = mirrorRes.mirrorCardIndices;
    }

    final15 = enforceAntiMonopolyCap(
      final15,
      matrixRes.matrix19,
      fixedNumbers,
      metricsDesc,
      hashSeed([seedBase, 'sniper-cap'])
    );
  }

  const appliedBlocks =
    K === 12
      ? ['Grade 4×4 B1 (4)', 'Grade 4×4 B2 (4)', 'Grade 4×4 B3 (2)', 'Grade 4×4 B4 (2)']
      : K === 10
      ? ['Grade 4×4 B1 (4)', 'Grade 4×4 B2 (2)', 'Grade 4×4 B3 (2)', 'Grade 4×4 B4 (2)']
      : [`Grade 4×4 (${K} cartões)`];

  return {
    tickets: final15,
    fixedNumbers,
    grid4x4: grid,
    matrix19: matrixRes.matrix19,
    excluded6: matrixRes.excluded6,
    mirrorNumbers: matrixRes.mirrorNumbers,
    mirrorCardIndices,
    leaders: matrixRes.leaders,
    satellites: matrixRes.satellites,
    metrics: metricsDesc,
    appliedBlocks,
    targetCrossers,
    usedFallbackCount,
  };
}

export function validateSniperTicketMetrics(ticket: number[]) {
  const odd = ticket.filter((n) => n % 2 !== 0).length;
  const frame = ticket.filter((n) => FRAME_SET.has(n)).length;
  const sum = ticket.reduce((a, b) => a + b, 0);
  const primes = ticket.filter((n) => PRIMES_SET.has(n)).length;
  const { crossers } = getSpatialCrossersCount(ticket);
  const rows = Array.of(0, 0, 0, 0, 0);
  const cols = Array.of(0, 0, 0, 0, 0);
  for (const n of ticket) {
    rows[getRow(n)]++;
    cols[getCol(n)]++;
  }
  return { odd, frame, sum, primes, crossers, rows, cols };
}
