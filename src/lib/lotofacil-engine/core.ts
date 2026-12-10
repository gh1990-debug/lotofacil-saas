import {
  GenerationAdvice,
  Grid2x10,
  Grid4x4,
  HistoricalDraw,
  Matrix19Result,
  NumberMetrics,
  RegimeDetection,
  SniperTrident18,
} from './types';

export const FRAME_SET = new Set(
  Array.of(1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25)
);

export const PRIMES_SET = new Set(Array.of(2, 3, 5, 7, 11, 13, 17, 19, 23));

export function getRow(n: number): number {
  return Math.floor((n - 1) / 5);
}

export function getCol(n: number): number {
  return (n - 1) % 5;
}

export function hashSeed(parts: Array<number | string>): number {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    const str = String(p);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h >>> 0;
}

export function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getHammingDistance(a: number[], b: number[]): number {
  const setB = new Set(b);
  let diff = 0;
  for (const n of a) {
    if (!setB.has(n)) diff++;
  }
  return diff;
}

export function getSpatialCrossersCount(ticket: number[]): {
  crossers: number;
  maxCol: number;
  maxRow: number;
} {
  const rowCounts = Array.of(0, 0, 0, 0, 0);
  const colCounts = Array.of(0, 0, 0, 0, 0);
  for (const n of ticket) {
    rowCounts[getRow(n)]++;
    colCounts[getCol(n)]++;
  }
  let crossers = 0;
  for (const n of ticket) {
    if (rowCounts[getRow(n)] >= 3 && colCounts[getCol(n)] >= 3) {
      crossers++;
    }
  }
  return {
    crossers,
    maxCol: Math.max(...colCounts),
    maxRow: Math.max(...rowCounts),
  };
}

export function normalizeDrawsDesc(draws: HistoricalDraw[]): HistoricalDraw[] {
  const byContest = new Map<number, HistoricalDraw>();
  for (const d of draws) {
    if (Array.isArray(d.numbers) && d.numbers.length === 15) {
      byContest.set(Number(d.contest_number), {
        ...d,
        contest_number: Number(d.contest_number),
        numbers: [...d.numbers].map(Number).sort((a, b) => a - b),
      });
    }
  }
  return Array.from(byContest.values()).sort(
    (a, b) => b.contest_number - a.contest_number
  );
}
export function detectRegime5(drawsDesc: HistoricalDraw[]): RegimeDetection {
  const ordered = normalizeDrawsDesc(drawsDesc);
  const d0 = ordered.at(0);
  const d1 = ordered.at(1);
  const d2 = ordered.at(2);

  if (!d0 || !d1) {
    return {
      regime: 'CRUZEIRO-NEUTRO',
      legacyState: 'CRUZEIRO',
      lastRep: 9,
      prevRep: 9,
      avgRep2: 9.0,
      stateReason: 'Base inicial em equilíbrio estatístico (9P / 6A).',
      weights: { w4: 0.25, w8: 0.25, w15: 0.25, w30: 0.25 },
      targetPresentInMatrix: 12,
      targetAbsentInMatrix: 7,
      targetCrossers: 7,
    };
  }

  const set1 = new Set(d1.numbers);
  const lastRep = d0.numbers.filter((n) => set1.has(n)).length;

  let prevRep = lastRep;
  if (d2) {
    const set2 = new Set(d2.numbers);
    prevRep = d1.numbers.filter((n) => set2.has(n)).length;
  }

  const avgRep2 = Number(((lastRep + prevRep) / 2).toFixed(2));

  if (lastRep >= 11 || avgRep2 >= 10.5) {
    return {
      regime: 'CAÇA-RESSACA',
      legacyState: 'CACA',
      lastRep,
      prevRep,
      avgRep2,
      stateReason: `Saturação extrema (${lastRep} rep em #${d0.contest_number}; média ${avgRep2}). Compressão 12P+7A ativa.`,
      weights: { w4: 0.4, w8: 0.35, w15: 0.15, w30: 0.1 },
      targetPresentInMatrix: 12,
      targetAbsentInMatrix: 7,
      targetCrossers: 6,
    };
  }

    if (lastRep <= 7 || (lastRep === 8 && avgRep2 <= 7.5)) {
    return {
      regime: 'REBOTE-DE-FUNDO',
      legacyState: 'CACA',
      lastRep,
      prevRep,
      avgRep2,
      stateReason: `Renovação violenta (${lastRep} rep em #${d0.contest_number}; ${15 - lastRep} ausentes entraram). Matriz equilibrada 12P+7A ativa.`,
      weights: { w4: 0.45, w8: 0.3, w15: 0.15, w30: 0.1 },
      targetPresentInMatrix: 12,
      targetAbsentInMatrix: 7,
      targetCrossers: 8,
    };
  }

  if (avgRep2 >= 9.5 && lastRep <= 10) {
    return {
      regime: 'CAÇA',
      legacyState: 'CACA',
      lastRep,
      prevRep,
      avgRep2,
      stateReason: `Compressão térmica plena (${lastRep} rep em #${d0.contest_number}; média ${avgRep2}). Matriz otimizada 13P+6A.`,
      weights: { w4: 0.3, w8: 0.3, w15: 0.25, w30: 0.15 },
      targetPresentInMatrix: 13,
      targetAbsentInMatrix: 6,
      targetCrossers: 8,
    };
  }

  if (avgRep2 <= 8.5 && lastRep >= 8) {
    return {
      regime: 'CRUZEIRO-PROFUNDO',
      legacyState: 'CRUZEIRO',
      lastRep,
      prevRep,
      avgRep2,
      stateReason: `Pós-rebote / Contra-ataque (${lastRep} rep em #${d0.contest_number}; média ${avgRep2}): lente curta 4/8 + matriz 12P+7A.`,
      weights: { w4: 0.45, w8: 0.3, w15: 0.15, w30: 0.1 },
      targetPresentInMatrix: 12,
      targetAbsentInMatrix: 7,
      targetCrossers: 8,
    };
  }

  return {
    regime: 'CRUZEIRO-NEUTRO',
    legacyState: 'CRUZEIRO',
    lastRep,
    prevRep,
    avgRep2,
    stateReason: `Equilíbrio estatístico (${lastRep} rep em #${d0.contest_number}; média ${avgRep2}). Matriz 12P+7A.`,
    weights: { w4: 0.25, w8: 0.25, w15: 0.25, w30: 0.25 },
    targetPresentInMatrix: 12,
    targetAbsentInMatrix: 7,
    targetCrossers: 7,
  };
}

export function buildGenerationAdvice(info: RegimeDetection): GenerationAdvice {
  const { regime, lastRep, avgRep2 } = info;
  if (regime === 'CAÇA-RESSACA') {
    return {
      regime,
      badgeLabel: 'CAÇA-RESSACA (INVERSÃO)',
      badgeColor: 'amber',
      recommendedMotors: ['v4_1_elastic_full', 'sniper_15', 'v4_1_pure'],
      primaryEngineTip:
        'Saturação extrema detectada: use Elastic Supreme v2+ ou Sniper15 Supreme (Matriz 18 • Tridente 2+1/1) para capturar a ressaca, ou Pure Supreme para alta recorrência.',
      lastRep,
      avgRep2,
    };
  }
  if (regime === 'REBOTE-DE-FUNDO') {
    return {
      regime,
      badgeLabel: 'REBOTE DE FUNDO',
      badgeColor: 'cyan',
      recommendedMotors: ['sniper_15', 'v4_1_elastic_full', 'v4_1_pure'],
      primaryEngineTip:
        'Rebote de fundo ativo: ataque com Sniper15 Supreme (Tridente 2+1/1 na Grade 3×5) ou Pure Supreme (Matriz 20 • Grade 2×10).',
      lastRep,
      avgRep2,
    };
  }
  if (regime === 'CAÇA') {
    return {
      regime,
      badgeLabel: 'CAÇA PLENA',
      badgeColor: 'emerald',
      recommendedMotors: ['sniper_15', 'v4_1_elastic_full', 'v4_1_pure'],
      primaryEngineTip:
        'Cenário Caça Plena: opere Sniper15 Supreme (teto 14/15 pts) + Elastic Supreme v2+ (motor de caixa) + Pure Supreme (Matriz 20 • Grade 2×10).',
      lastRep,
      avgRep2,
    };
  }
  if (regime === 'CRUZEIRO-PROFUNDO') {
    return {
      regime,
      badgeLabel: 'CRUZEIRO PROFUNDO (CONTRA-ATAQUE)',
      badgeColor: 'indigo',
      recommendedMotors: ['v4_1_elastic_full', 'v4_1_pure', 'sniper_15'],
      primaryEngineTip:
        'Cruzeiro Profundo (Contra-Ataque): ativada lente curta 4/8 + inversão. Use Elastic Supreme v2+ (3 âncoras jovens) ou Pure Supreme.',
      lastRep,
      avgRep2,
    };
  }
  return {
    regime: 'CRUZEIRO-NEUTRO',
    badgeLabel: 'CRUZEIRO NEUTRO (TRANSIÇÃO)',
    badgeColor: 'slate',
    recommendedMotors: ['v4_1_pure', 'v4_1_elastic_full'],
    primaryEngineTip:
      'Cruzeiro Neutro (Equilíbrio): priorize Pure Supreme (Matriz 20 • Grade 2×10 • 0 fixas) para alta recorrência e cobertura uniforme.',
    lastRep,
    avgRep2,
  };
}
export function computeNumberMetrics(
  drawsDesc: HistoricalDraw[],
  regimeInfo: RegimeDetection
): NumberMetrics[] {
  const ordered = normalizeDrawsDesc(drawsDesc);
  const lastDrawNums = ordered.at(0)?.numbers || [];
  const lastDrawSet = new Set(lastDrawNums);

  const rowHitsLast = Array.of(0, 0, 0, 0, 0);
  const colHitsLast = Array.of(0, 0, 0, 0, 0);
  for (const n of lastDrawNums) {
    rowHitsLast[getRow(n)]++;
    colHitsLast[getCol(n)]++;
  }

  const { w4, w8, w15, w30 } = regimeInfo.weights;
  const metrics: NumberMetrics[] = [];

  for (let num = 1; num <= 25; num++) {
    let freq4 = 0;
    let freq8 = 0;
    let freq15 = 0;
    let freq30 = 0;
    let jejum = 0;
    let streak = 0;
    let foundFirst = false;

    const limit = Math.min(30, ordered.length);
    for (let i = 0; i < limit; i++) {
      const has = ordered.at(i)!.numbers.includes(num);
      if (has) {
        if (i < 4) freq4++;
        if (i < 8) freq8++;
        if (i < 15) freq15++;
        freq30++;
      }
      if (!foundFirst) {
        if (has) {
          streak++;
        } else if (streak > 0) {
          foundFirst = true;
        } else {
          jejum++;
        }
      } else if (streak === 0 && has) {
        foundFirst = true;
      }
    }

    const wasPresent = lastDrawSet.has(num);
    const leaderImmune = wasPresent && freq15 >= 11;
    let neighborsCount = 0;
    if (num > 1 && lastDrawSet.has(num - 1)) neighborsCount++;
    if (num < 25 && lastDrawSet.has(num + 1)) neighborsCount++;

    const r = getRow(num);
    const c = getCol(num);
    const spatialLc = rowHitsLast[r] + colHitsLast[c];

    const r4 = freq4 / Math.max(1, Math.min(4, ordered.length));
    const r8 = freq8 / Math.max(1, Math.min(8, ordered.length));
    const r15 = freq15 / Math.max(1, Math.min(15, ordered.length));
    const r30 = freq30 / Math.max(1, Math.min(30, ordered.length));

    let score = r4 * w4 + r8 * w8 + r15 * w15 + r30 * w30;

    if (regimeInfo.regime === 'CAÇA') {
      if (streak === 1 || streak === 2) score += 0.08;
      if (streak >= 4 && !leaderImmune) score *= 0.6;
    } else if (regimeInfo.regime === 'CAÇA-RESSACA') {
      if (streak >= 4 && !leaderImmune) score *= 0.45;
      else if (streak === 3 && !leaderImmune) score *= 0.72;
      if (!wasPresent && (jejum === 2 || jejum === 3)) score += 0.14;
      if (wasPresent && (streak === 1 || streak === 2)) score += 0.08;
    } else if (regimeInfo.regime === 'REBOTE-DE-FUNDO') {
      if (wasPresent && streak === 1) score += 0.16;
      if (!wasPresent && jejum === 1) score += 0.09;
    } else if (regimeInfo.regime === 'CRUZEIRO-PROFUNDO') {
      if (!wasPresent && jejum === 1) score += 0.18;
      if (wasPresent && streak === 1) score += 0.12;
      if (streak >= 3 && !leaderImmune) score *= 0.65;
    } else {
      if (streak === 2) score += 0.07;
      if (!wasPresent && (jejum === 1 || jejum === 2)) score += 0.07;
    }

    if (leaderImmune) score += 0.06;
    score += neighborsCount * 0.015 + spatialLc * 0.004;

    metrics.push({
      num,
      freq4,
      freq8,
      freq15,
      freq30,
      jejum,
      streak,
      wasPresent,
      neighborsCount,
      row: r,
      col: c,
      isFrame: FRAME_SET.has(num),
      isPrime: PRIMES_SET.has(num),
      score: Number(score.toFixed(5)),
      exhaustedBlocked: streak >= 4 && !leaderImmune,
      leaderImmune,
    });
  }

  return metrics.sort((a, b) => b.score - a.score || a.num - b.num);
}

export function validateRotatedStructure(
  matrix: number[],
  fixedNumbers: number[],
  metricsDesc: NumberMetrics[]
): boolean {
  if (matrix.length < 18) return false;

  const rowCounts = Array.of(0, 0, 0, 0, 0);
  const colCounts = Array.of(0, 0, 0, 0, 0);
  let oddCount = 0;
  let sumAll = 0;

  for (const n of matrix) {
    rowCounts[getRow(n)]++;
    colCounts[getCol(n)]++;
    if (n % 2 !== 0) oddCount++;
    sumAll += n;
  }

  if (rowCounts.some((c) => c < 2) || colCounts.some((c) => c < 2)) {
    return false;
  }

  for (let r = 0; r < 4; r++) {
    if (rowCounts[r] + rowCounts[r + 1] >= 10) {
      return false;
    }
  }

  const minOdd = Math.floor(matrix.length * 0.4);
  const maxOdd = Math.ceil(matrix.length * 0.62);
  if (oddCount < minOdd || oddCount > maxOdd) {
    return false;
  }

  const avgNum = sumAll / matrix.length;
  if (avgNum < 11.2 || avgNum > 14.8) {
    return false;
  }

  if (fixedNumbers.length >= 2) {
    const metricsMap = new Map(metricsDesc.map((m) => [m.num, m]));
    const fixedRows = new Set<number>();
    for (const f of fixedNumbers) {
      const m = metricsMap.get(f);
      if (m && m.streak >= 4 && !m.leaderImmune) return false;
      fixedRows.add(getRow(f));
    }
    if (fixedRows.size < Math.min(fixedNumbers.length, 3)) {
      return false;
    }
  }

  return true;
}
export function buildOptimizedMatrix19(
  metricsDesc: NumberMetrics[],
  regimeInfo: RegimeDetection,
  targetSize = 19,
  userSeed?: number
): Matrix19Result {
  const { targetPresentInMatrix, targetAbsentInMatrix, regime } = regimeInfo;

  const top9 = new Set(metricsDesc.slice(0, 9).map((m) => m.num));
  const mid8 = new Set(metricsDesc.slice(9, 17).map((m) => m.num));
  const bot8 = new Set(metricsDesc.slice(17, 25).map((m) => m.num));

  const presentPool = metricsDesc.filter((m) => m.wasPresent);
  const absentPool = metricsDesc.filter((m) => !m.wasPresent);

  const sortedPresentForKeep = [...presentPool].sort((a, b) => {
    if (a.leaderImmune !== b.leaderImmune) return Number(b.leaderImmune) - Number(a.leaderImmune);
    const aCutPriority =
      regime === 'CAÇA-RESSACA' && a.streak >= 3 ? 2 : a.streak >= 4 ? 1 : 0;
    const bCutPriority =
      regime === 'CAÇA-RESSACA' && b.streak >= 3 ? 2 : b.streak >= 4 ? 1 : 0;
    if (aCutPriority !== bCutPriority) return aCutPriority - bCutPriority;
    return b.score - a.score || a.num - b.num;
  });

  const sortedAbsentForRescue = [...absentPool].sort((a, b) => {
    const aRet = a.jejum === 1 ? 2 : a.jejum === 2 ? 1 : 0;
    const bRet = b.jejum === 1 ? 2 : b.jejum === 2 ? 1 : 0;
    if (aRet !== bRet) return bRet - aRet;
    return b.score - a.score || a.num - b.num;
  });

  const selected = new Set<number>();

  for (const item of sortedPresentForKeep.slice(0, targetPresentInMatrix)) {
    selected.add(item.num);
  }

  for (const item of sortedAbsentForRescue.slice(0, targetAbsentInMatrix)) {
    if (selected.size >= 19) break;
    selected.add(item.num);
  }

  const countMid = () => Array.from(selected).filter((n) => mid8.has(n)).length;
  if (countMid() < 4) {
    for (const item of metricsDesc.filter((m) => mid8.has(m.num) && !selected.has(m.num))) {
      if (countMid() >= 4) break;
      const dropCand = Array.from(selected)
        .filter((n) => {
          const m = metricsDesc.find((x) => x.num === n);
          return (
            !m?.leaderImmune &&
            !top9.has(n) &&
            !mid8.has(n) &&
            item.wasPresent === presentPool.some((p) => p.num === n)
          );
        })
        .reverse()
        .at(0);
      if (dropCand !== undefined) {
        selected.delete(dropCand);
        selected.add(item.num);
      }
    }
  }

  const baseSnapshot = new Set<number>(selected);

  if (userSeed !== undefined) {
    const rng = createMulberry32(hashSeed([userSeed, 'elastic-frontier']));
    const scoreMapTmp = new Map(metricsDesc.map((m) => [m.num, m.score]));
    const orderedSel = Array.from(selected).sort(
      (a, b) => (scoreMapTmp.get(b) || 0) - (scoreMapTmp.get(a) || 0)
    );
    const frontierOut = orderedSel.at(-1);
    const frontierPool = metricsDesc
      .slice(18, 22)
      .filter((m) => !selected.has(m.num) && !m.exhaustedBlocked);
    if (frontierOut !== undefined && frontierPool.length > 0 && rng() < 0.65) {
      const mOut = metricsDesc.find((m) => m.num === frontierOut);
      if (!mOut?.leaderImmune) {
        const pickIn = frontierPool.at(Math.floor(rng() * frontierPool.length))!;
        selected.delete(frontierOut);
        selected.add(pickIn.num);
        if (!validateRotatedStructure(Array.from(selected), [], metricsDesc)) {
          selected.clear();
          for (const n of baseSnapshot) selected.add(n);
        }
      }
    }
  }

  if (targetSize >= 20 && selected.size < 20) {
    const frontier20 = metricsDesc.filter((m) => !selected.has(m.num)).slice(0, 3);
    if (frontier20.length > 0) {
      const idx =
        userSeed !== undefined
          ? Math.floor(createMulberry32(hashSeed([userSeed, 'm20-extra']))() * frontier20.length)
          : 0;
      const chosenExtra = frontier20.at(idx)!.num;
      selected.add(chosenExtra);
      if (!validateRotatedStructure(Array.from(selected), [], metricsDesc)) {
        selected.delete(chosenExtra);
        selected.add(frontier20.at(0)!.num);
      }
    }
  }

  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));
  const matrix19 = Array.from(selected).sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );
  const excluded6 = metricsDesc
    .filter((m) => !selected.has(m.num))
    .map((m) => m.num);

  const eiNumbers = [...excluded6]
    .sort((a, b) => {
      const ma = metricsDesc.find((m) => m.num === a);
      const mb = metricsDesc.find((m) => m.num === b);
      return (
        Number(mb?.wasPresent || false) - Number(ma?.wasPresent || false) ||
        (mb?.score || 0) - (ma?.score || 0)
      );
    })
    .slice(0, 2);

  return {
    matrix19,
    excluded6,
    eiNumbers,
    leaders: matrix19.slice(0, 9),
    satellites: matrix19.slice(9),
    presentCount: matrix19.filter((n) => presentPool.some((p) => p.num === n)).length,
    absentCount: matrix19.filter((n) => absentPool.some((p) => p.num === n)).length,
    thirdsSplit: [
      matrix19.filter((n) => top9.has(n)).length,
      matrix19.filter((n) => mid8.has(n)).length,
      matrix19.filter((n) => bot8.has(n)).length,
    ],
  };
}

export const buildStratifiedMatrix19 = buildOptimizedMatrix19;

export function buildPureMatrix20(
  metricsDesc: NumberMetrics[],
  regimeInfo: RegimeDetection,
  userSeed?: number
): Matrix19Result {
  const top9 = new Set(metricsDesc.slice(0, 9).map((m) => m.num));
  const mid8 = new Set(metricsDesc.slice(9, 17).map((m) => m.num));
  const bot8 = new Set(metricsDesc.slice(17, 25).map((m) => m.num));

  const killCandidates = [...metricsDesc]
    .filter((m) => !m.leaderImmune)
    .sort((a, b) => {
      const aDead =
        (a.wasPresent && a.streak >= 4 ? 3 : 0) +
        (!a.wasPresent && a.jejum >= 4 && a.neighborsCount === 0 ? 3 : 0) +
        (regimeInfo.regime === 'CAÇA-RESSACA' && a.wasPresent && a.streak >= 3 ? 2 : 0) -
        (!a.wasPresent && a.jejum === 1 ? 2 : 0);
      const bDead =
        (b.wasPresent && b.streak >= 4 ? 3 : 0) +
        (!b.wasPresent && b.jejum >= 4 && b.neighborsCount === 0 ? 3 : 0) +
        (regimeInfo.regime === 'CAÇA-RESSACA' && b.wasPresent && b.streak >= 3 ? 2 : 0) -
        (!b.wasPresent && b.jejum === 1 ? 2 : 0);
      if (aDead !== bDead) return bDead - aDead;
      return a.score - b.score || b.num - a.num;
    });

  const hardDead3 = killCandidates.slice(0, 3).map((m) => m.num);
  const frontier4 = killCandidates.slice(3, 7).map((m) => m.num);

  let softDead2 = frontier4.slice(0, 2);
  if (userSeed !== undefined && frontier4.length >= 3) {
    const rng = createMulberry32(hashSeed([userSeed, 'pure-frontier-20']));
    const shuffled = [...frontier4].sort(() => rng() - 0.5);
    const candidateDead = shuffled.slice(0, 2);
    const testSet = new Set<number>([...hardDead3, ...candidateDead]);
    const testMatrix = metricsDesc.filter((m) => !testSet.has(m.num)).map((m) => m.num);
    if (validateRotatedStructure(testMatrix, [], metricsDesc)) {
      softDead2 = candidateDead;
    }
  }

  const deadSet = new Set<number>([...hardDead3, ...softDead2]);

  const liveMid = metricsDesc.filter((m) => mid8.has(m.num) && !deadSet.has(m.num));
  if (liveMid.length < 6) {
    const reviveMid = metricsDesc.find((m) => mid8.has(m.num) && deadSet.has(m.num));
    const dropTop = metricsDesc
      .filter((m) => !m.leaderImmune && !mid8.has(m.num) && !deadSet.has(m.num))
      .reverse()
      .at(0);
    if (reviveMid && dropTop) {
      deadSet.delete(reviveMid.num);
      deadSet.add(dropTop.num);
    }
  }

  const matrix20 = metricsDesc.filter((m) => !deadSet.has(m.num)).map((m) => m.num);
  const excluded5 = metricsDesc.filter((m) => deadSet.has(m.num)).map((m) => m.num);
  const eiNumbers = matrix20.slice(-2);

  return {
    matrix19: matrix20,
    excluded6: excluded5,
    eiNumbers,
    leaders: matrix20.slice(0, 10),
    satellites: matrix20.slice(10),
    presentCount: matrix20.filter((n) => metricsDesc.find((m) => m.num === n)?.wasPresent).length,
    absentCount: matrix20.filter((n) => !metricsDesc.find((m) => m.num === n)?.wasPresent).length,
    thirdsSplit: [
      matrix20.filter((n) => top9.has(n)).length,
      matrix20.filter((n) => mid8.has(n)).length,
      matrix20.filter((n) => bot8.has(n)).length,
    ],
  };
}

export function buildGrid2x10(matrix20: number[]): Grid2x10 {
  const all20 = matrix20.slice(0, 20);
  const pick = (idxs: number[]) =>
    idxs.map((i) => all20.at(i)!).filter((n) => n !== undefined);

  return {
    b1: pick(Array.of(0, 1, 10, 11)),
    b2: pick(Array.of(2, 3, 12, 13)),
    b3: pick(Array.of(4, 5, 14, 15)),
    b4: pick(Array.of(6, 7, 16, 17)),
    b5: pick(Array.of(8, 9, 18, 19)),
    all20,
  };
}

export function buildGrid4x4(
  matrix19: number[],
  fixedNumbers: number[],
  metricsDesc: NumberMetrics[]
): Grid4x4 {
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
    indices.map((idx) => all16.at(idx - 1)!).filter((n) => n !== undefined);

  return {
    q1: pickIdx(Array.of(1, 2, 5, 6)),
    q2: pickIdx(Array.of(3, 4, 7, 8)),
    q3: pickIdx(Array.of(9, 10, 13, 14)),
    q4: pickIdx(Array.of(11, 12, 15, 16)),
    all16,
  };
}

function pickWeightedItem<T>(
  items: T[],
  getWeight: (item: T, idx: number) => number,
  rng: () => number
): T {
  const weights = items.map((it, idx) => Math.max(0.05, getWeight(it, idx)));
  const total = weights.reduce((acc, w) => acc + w, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}
export function buildSniperTridentAndPools18(
  drawsDesc: HistoricalDraw[],
  regimeInfo: RegimeDetection,
  elasticFixed: number[] = [],
  userSeed?: number,
  clickSeed?: number
): { metricsDesc: NumberMetrics[]; trident: SniperTrident18 } {
  const ordered = normalizeDrawsDesc(drawsDesc);
  const baseMetrics = computeNumberMetrics(ordered, regimeInfo);
  const last10 = ordered.slice(0, 10);
  const lastDrawNums = ordered.at(0)?.numbers || [];

  const sniperMetrics = baseMetrics
    .map((m) => {
      let bonus = 0;
      if (!m.wasPresent && m.freq30 >= 18 && m.jejum === 2) bonus += 0.22;
      else if (!m.wasPresent && m.jejum === 1) bonus += 0.14;
      return { ...m, score: Number((m.score + bonus).toFixed(5)) };
    })
    .sort((a, b) => b.score - a.score || a.num - b.num);

  const { regime } = regimeInfo;
  let eligible: NumberMetrics[];
  if (regime === 'REBOTE-DE-FUNDO' || regime === 'CRUZEIRO-PROFUNDO') {
    eligible = sniperMetrics.filter((m) => m.wasPresent && m.streak === 1);
  } else if (regime === 'CAÇA-RESSACA') {
    eligible = sniperMetrics.filter(
      (m) =>
        (m.wasPresent && (m.streak === 1 || m.streak === 2)) ||
        (!m.wasPresent && (m.jejum === 1 || m.jejum === 2))
    );
  } else {
    eligible = sniperMetrics.filter((m) => m.streak <= 3);
  }
  const pool = eligible.length >= 6 ? eligible : sniperMetrics;

  const hasOrganicSeed = userSeed !== undefined || clickSeed !== undefined;
  const sniperRng = createMulberry32(
    hashSeed([userSeed ?? 0, clickSeed ?? 0, ordered.at(0)?.contest_number ?? 0, 'sniper15-trident-pool'])
  );

  const fACandidates = pool.slice(0, Math.min(3, pool.length));
  const fAItem = hasOrganicSeed
    ? pickWeightedItem(fACandidates, (m, idx) => (m.score + 0.2) * (1.35 - idx * 0.2), sniperRng)
    : fACandidates.at(0)!;

  const fBOrthogonalPool = pool.filter(
    (m) => m.num !== fAItem.num && m.row !== fAItem.row && m.col !== fAItem.col
  );
  const fBRowPool = pool.filter((m) => m.num !== fAItem.num && m.row !== fAItem.row);
  const fBCandidatesRaw =
    fBOrthogonalPool.length >= 2
      ? fBOrthogonalPool
      : fBRowPool.length >= 2
      ? fBRowPool
      : pool.filter((m) => m.num !== fAItem.num);
  const fBCandidates = fBCandidatesRaw.slice(0, Math.min(4, fBCandidatesRaw.length));
  const fBItem = hasOrganicSeed
    ? pickWeightedItem(fBCandidates, (m, idx) => (m.score + 0.2) * (1.3 - idx * 0.18), sniperRng)
    : fBCandidates.at(0)!;

  const fA = fAItem.num;
  const fB = fBItem.num;
  const pairOdd = (fA % 2 !== 0 ? 1 : 0) + (fB % 2 !== 0 ? 1 : 0);

  const coOccur10 = (cand: number): number => {
    let hits = 0;
    for (const d of last10) {
      if (d.numbers.includes(cand) && (d.numbers.includes(fA) || d.numbers.includes(fB))) {
        hits++;
      }
    }
    return hits;
  };

  const cCandidates = pool
    .filter(
      (m) =>
        m.num !== fA &&
        m.num !== fB &&
        m.row !== fAItem.row &&
        m.row !== fBItem.row &&
        m.col !== fAItem.col &&
        m.col !== fBItem.col &&
        (pairOdd + (m.num % 2 !== 0 ? 1 : 0) === 1 ||
          pairOdd + (m.num % 2 !== 0 ? 1 : 0) === 2)
    )
    .sort(
      (a, b) =>
        b.score + coOccur10(b.num) * 0.02 - (a.score + coOccur10(a.num) * 0.02) ||
        a.num - b.num
    );

  const fallbackC = pool.filter((m) => m.num !== fA && m.num !== fB);
  const cPool = cCandidates.length >= 2 ? cCandidates : fallbackC;

  const elasticSet = new Set(elasticFixed);
  const cRotationWindow = cPool.slice(0, Math.min(5, cPool.length));

  let fC1 = cRotationWindow.at(0)!.num;
  let fC2 = cRotationWindow.at(1)!.num;

  if (hasOrganicSeed && cRotationWindow.length >= 3) {
    const pickC1 = pickWeightedItem(
      cRotationWindow,
      (m, idx) => (m.score + 0.2) * (1.3 - idx * 0.16),
      sniperRng
    );
    const remForC2 = cRotationWindow.filter((m) => m.num !== pickC1.num);
    const pickC2 = pickWeightedItem(
      remForC2,
      (m, idx) => (m.score + 0.2) * (1.25 - idx * 0.16),
      sniperRng
    );
    fC1 = pickC1.num;
    fC2 = pickC2.num;
  }

  const sameAsElastic =
    elasticFixed.length === 3 &&
    [fA, fB, fC1].every((n) => elasticSet.has(n));
  if (sameAsElastic && cPool.length >= 3) {
    const alt = cPool.find((m) => m.num !== fC1 && m.num !== fC2);
    if (alt) fC1 = alt.num;
  }

  const tridentSet = new Set([fA, fB, fC1, fC2]);
  const nonTrident = sniperMetrics.filter((m) => !tridentSet.has(m.num));

  const rowFreq4 = Array.of(0, 0, 0, 0, 0);
  const rowImmune = Array.of(0, 0, 0, 0, 0);
  for (const m of sniperMetrics) {
    rowFreq4[m.row] += m.freq4;
    if (m.leaderImmune) rowImmune[m.row]++;
  }
  let weakRow = 0;
  let minRowScore = 999;
  for (let r = 0; r < 5; r++) {
    if (rowImmune[r] <= 1 && rowFreq4[r] < minRowScore) {
      minRowScore = rowFreq4[r];
      weakRow = r;
    }
  }

  const rankedVars = [...nonTrident].sort((a, b) => {
    if (a.leaderImmune !== b.leaderImmune) return Number(b.leaderImmune) - Number(a.leaderImmune);
    const aWeakZone = a.row === weakRow && !a.wasPresent && a.jejum >= 3 ? 1 : 0;
    const bWeakZone = b.row === weakRow && !b.wasPresent && b.jejum >= 3 ? 1 : 0;
    if (aWeakZone !== bWeakZone) return aWeakZone - bWeakZone;
    return b.score - a.score || a.num - b.num;
  });

  const lockedCore10 = rankedVars.slice(0, 10).map((m) => m.num);
  const frontierPool = rankedVars.slice(10, 17).map((m) => m.num);

  let tail4 = frontierPool.slice(0, 4);
  if (hasOrganicSeed && frontierPool.length >= 5) {
    const edgeRng = createMulberry32(
      hashSeed([userSeed ?? 0, clickSeed ?? 0, 'sniper-edge-14-21'])
    );
    for (let tryRot = 0; tryRot < 10; tryRot++) {
      const candTail = [...frontierPool].sort(() => edgeRng() - 0.5).slice(0, 4);
      const candMatrix18 = [fA, fB, fC1, fC2, ...lockedCore10, ...candTail];
      if (validateRotatedStructure(candMatrix18, [fA, fB, fC1], sniperMetrics)) {
        tail4 = candTail;
        break;
      }
    }
  }

  const remVars14 = [...lockedCore10, ...tail4];
  const activeSet18 = new Set<number>([fA, fB, fC1, fC2, ...remVars14]);
  const excluded6 = sniperMetrics
    .filter((m) => !activeSet18.has(m.num))
    .map((m) => m.num);

  const varsA = [fC2, ...remVars14];
  const varsB = [fC1, ...remVars14];

  const eiNumbers = [...excluded6]
    .sort((a, b) => {
      const ma = sniperMetrics.find((m) => m.num === a);
      const mb = sniperMetrics.find((m) => m.num === b);
      return (mb?.score || 0) - (ma?.score || 0);
    })
    .slice(0, 2);

  const lastSum = lastDrawNums.reduce((a, b) => a + b, 0);
  const lastOdd = lastDrawNums.filter((n) => n % 2 !== 0).length;
  const sumRange: [number, number] =
    lastSum >= 212
      ? (Array.of(170, 202) as [number, number])
      : lastSum <= 176
      ? (Array.of(192, 224) as [number, number])
      : (Array.of(168, 225) as [number, number]);
  const preferEven: boolean | null =
    lastOdd >= 10 ? true : lastOdd <= 5 ? false : null;

  return {
    metricsDesc: sniperMetrics,
    trident: {
      fA,
      fB,
      fC1,
      fC2,
      fixedA: [fA, fB, fC1].sort((a, b) => a - b),
      fixedB: [fA, fB, fC2].sort((a, b) => a - b),
      varsA,
      varsB,
      f1A: varsA.slice(0, 5),
      f2A: varsA.slice(5, 10),
      f3A: varsA.slice(10, 15),
      f1B: varsB.slice(0, 5),
      f2B: varsB.slice(5, 10),
      f3B: varsB.slice(10, 15),
      excluded6,
      eiNumbers,
      sumRange,
      preferEven,
    },
  };
}
