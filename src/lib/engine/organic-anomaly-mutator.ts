import {
  buildStratifiedMatrix,
  createSeededRng,
  FRAME_SET,
  getCol,
  getHammingDistance,
  getRow,
  NumberScore,
  PRIMES_SET,
} from './engine-core';

const CORNERS_SET = new Set(Array.of(1, 5, 21, 25));
const MIOLO_SET = new Set(Array.of(7, 8, 9, 12, 13, 14, 17, 18, 19));
const DIAG_SET = new Set(Array.of(1, 7, 13, 19, 25, 5, 9, 17, 21));

function seededPickWeighted(
  items: Array<{ id: string; weight: number }>,
  seedBase: number,
  excludeIds?: Set<string>
): string {
  const pool = excludeIds
    ? items.filter((it) => !excludeIds.has(it.id))
    : items;
  const active = pool.length > 0 ? pool : items;
  const totalWeight = active.reduce((acc, it) => acc + it.weight, 0);
  const rng = createSeededRng(seedBase);
  const roll = rng() * totalWeight;
  let acc = 0;
  for (const it of active) {
    acc += it.weight;
    if (roll <= acc) return it.id;
  }
  return active.at(0)!.id;
}

const EXCL_WEIGHTS = Array.of(
  { id: 'EXCL-01', weight: 68 },
  { id: 'EXCL-02', weight: 64 },
  { id: 'EXCL-03', weight: 44 },
  { id: 'EXCL-04', weight: 39 },
  { id: 'EXCL-05', weight: 36 },
  { id: 'EXCL-06', weight: 29 },
  { id: 'EXCL-07', weight: 24 },
  { id: 'EXCL-08', weight: 23 },
  { id: 'EXCL-09', weight: 22 },
  { id: 'EXCL-10', weight: 21 },
  { id: 'EXCL-11', weight: 20 },
  { id: 'EXCL-12', weight: 18 },
  { id: 'EXCL-13', weight: 16 },
  { id: 'EXCL-14', weight: 15 },
  { id: 'EXCL-15', weight: 14 }
);

const ANOM_WEIGHTS = Array.of(
  { id: 'ANOM-01', weight: 42 },
  { id: 'ANOM-02', weight: 35 },
  { id: 'ANOM-03', weight: 31 },
  { id: 'ANOM-04', weight: 28 },
  { id: 'ANOM-05', weight: 27 },
  { id: 'ANOM-06', weight: 26 },
  { id: 'ANOM-07', weight: 25 },
  { id: 'ANOM-08', weight: 24 },
  { id: 'ANOM-09', weight: 23 },
  { id: 'ANOM-10', weight: 23 },
  { id: 'ANOM-11', weight: 22 },
  { id: 'ANOM-12', weight: 22 },
  { id: 'ANOM-13', weight: 20 },
  { id: 'ANOM-14', weight: 18 },
  { id: 'ANOM-15', weight: 12 }
);
function swapBoundaryNumbers(
  matSet: Set<number>,
  excSet: Set<number>,
  scoreMap: Map<number, number>,
  protectedTop: Set<number>,
  lastSet: Set<number>,
  wantToExclude: (n: number) => boolean,
  canPromote: (n: number) => boolean,
  maxSwaps: number
) {
  let swaps = 0;
  while (swaps < maxSwaps) {
    const presCutByRow = Array.of(0, 0, 0, 0, 0);
    for (const e of excSet) {
      if (lastSet.has(e)) presCutByRow[getRow(e)]++;
    }

    const outCands = Array.from(matSet)
      .filter((n) => {
        if (protectedTop.has(n) || !wantToExclude(n)) return false;
        if (lastSet.has(n) && presCutByRow[getRow(n)] >= 2) return false;
        return true;
      })
      .sort((a, b) => (scoreMap.get(a) || 0) - (scoreMap.get(b) || 0));

    let chosenOut = -1;
    let chosenIn = -1;

    for (const drop of outCands) {
      const samePresence = lastSet.has(drop);
      const inCands = Array.from(excSet)
        .filter((n) => lastSet.has(n) === samePresence && canPromote(n))
        .sort((a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0));

      if (inCands.length > 0) {
        chosenOut = drop;
        chosenIn = inCands.at(0)!;
        break;
      }
    }

    if (chosenOut === -1 || chosenIn === -1) break;
    matSet.delete(chosenOut);
    excSet.add(chosenOut);
    excSet.delete(chosenIn);
    matSet.add(chosenIn);
    swaps++;
  }
}

export function applyOrganicExclusionAnomalies(
  lastDraw: number[],
  prevDraw: number[],
  scores: NumberScore[],
  targetMatrixSize: 17 | 18 | 19 | 20,
  baseCutP: number,
  baseCutA: number,
  targetConcurso: number,
  effectiveSeed?: number
): {
  matrix: number[];
  leaders: number[];
  satellites: number[];
  excluded: number[];
  eiNumbers: number[];
  appliedExclusionAnomaly: string;
} {
  const safeSize = targetMatrixSize === 20 ? 19 : targetMatrixSize;
  const built = buildStratifiedMatrix(
    { contest_number: targetConcurso - 1, numbers: lastDraw },
    scores,
    safeSize,
    baseCutP,
    baseCutA
  );

  const matSet = new Set<number>(built.matrix);
  const excSet = new Set<number>(built.excluded);

  if (targetMatrixSize === 20 && excSet.size > 0) {
    const topExc = built.excluded.at(0)!;
    excSet.delete(topExc);
    matSet.add(topExc);
  }

  const scoreMap = new Map<number, number>(scores.map((s) => [s.num, s.score]));
  const scoreObjMap = new Map<number, NumberScore>(scores.map((s) => [s.num, s]));
  const protectedTop = new Set<number>(scores.slice(0, 7).map((s) => s.num));
  const lastSet = new Set<number>(lastDraw);
  const prevSet = new Set<number>(prevDraw);

  const seedForExcl =
    effectiveSeed !== undefined ? effectiveSeed : targetConcurso * 31 + targetMatrixSize;
  const anomalyId = seededPickWeighted(EXCL_WEIGHTS, seedForExcl);
  if (anomalyId === 'EXCL-01') {
    const doubleAbsent = (n: number) => !lastSet.has(n) && !prevSet.has(n);
    const currDouble = Array.from(excSet).filter(doubleAbsent).length;
    if (currDouble < 3) {
      swapBoundaryNumbers(
        matSet,
        excSet,
        scoreMap,
        protectedTop,
        lastSet,
        doubleAbsent,
        (n) => !doubleAbsent(n),
        3 - currDouble
      );
    }
  } else if (anomalyId === 'EXCL-02') {
    const halfLow = targetConcurso % 2 === 0;
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => lastSet.has(n) && (halfLow ? n <= 13 : n >= 13),
      (n) => lastSet.has(n) && (halfLow ? n > 13 : n < 13),
      2
    );
  } else if (anomalyId === 'EXCL-03' || anomalyId === 'EXCL-04') {
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => excSet.has(n - 1) || excSet.has(n + 1),
      (n) => !excSet.has(n - 1) && !excSet.has(n + 1),
      2
    );
  } else if (anomalyId === 'EXCL-05') {
    const matOdd = Array.from(matSet).filter((n) => n % 2 !== 0).length;
    const cutOdd = matOdd < Math.floor(targetMatrixSize / 2);
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => (cutOdd ? n % 2 !== 0 : n % 2 === 0),
      (n) => (cutOdd ? n % 2 === 0 : n % 2 !== 0),
      2
    );
  } else if (anomalyId === 'EXCL-06') {
    const topHalf = targetConcurso % 2 === 1;
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => (topHalf ? getRow(n) <= 1 : getRow(n) >= 3),
      (n) => (topHalf ? getRow(n) >= 2 : getRow(n) <= 2),
      2
    );
  } else if (anomalyId === 'EXCL-07') {
    let bestRow = 0;
    let bestAvg = -999;
    for (let r = 0; r < 5; r++) {
      const numsR = Array.from({ length: 5 }, (_, c) => r * 5 + c + 1);
      const avg = numsR.reduce((a, b) => a + (scoreMap.get(b) || 0), 0) / 5;
      if (avg > bestAvg) {
        bestAvg = avg;
        bestRow = r;
      }
    }
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => getRow(n) !== bestRow,
      (n) => getRow(n) === bestRow,
      3
    );
  } else if (anomalyId === 'EXCL-08') {
    let bestCol = 0;
    let bestAvg = -999;
    for (let c = 0; c < 5; c++) {
      const numsC = Array.from({ length: 5 }, (_, r) => r * 5 + c + 1);
      const avg = numsC.reduce((a, b) => a + (scoreMap.get(b) || 0), 0) / 5;
      if (avg > bestAvg) {
        bestAvg = avg;
        bestCol = c;
      }
    }
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => getCol(n) !== bestCol,
      (n) => getCol(n) === bestCol,
      3
    );
  }
  if (anomalyId === 'EXCL-09') {
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => (scoreObjMap.get(n)?.streak || 0) >= 4,
      (n) => (scoreObjMap.get(n)?.streak || 0) <= 1,
      2
    );
  } else if (anomalyId === 'EXCL-10') {
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => MIOLO_SET.has(n),
      (n) => !MIOLO_SET.has(n),
      2
    );
  } else if (anomalyId === 'EXCL-11') {
    const lowTail = targetConcurso % 2 === 0;
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => (lowTail ? n <= 10 : n >= 16),
      (n) => (lowTail ? n > 10 : n < 16),
      2
    );
  } else if (anomalyId === 'EXCL-12') {
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => {
        const abs = scoreObjMap.get(n)?.absence || 0;
        return abs === 1 || abs === 2;
      },
      (n) => (scoreObjMap.get(n)?.absence || 0) >= 4,
      2
    );
  } else if (anomalyId === 'EXCL-13') {
    let coldRow = 0;
    let minAvg = 999;
    for (let r = 0; r < 5; r++) {
      const numsR = Array.from({ length: 5 }, (_, c) => r * 5 + c + 1);
      const avg = numsR.reduce((a, b) => a + (scoreMap.get(b) || 0), 0) / 5;
      if (avg < minAvg) {
        minAvg = avg;
        coldRow = r;
      }
    }
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => getRow(n) === coldRow,
      (n) => getRow(n) !== coldRow,
      2
    );
  } else if (anomalyId === 'EXCL-14') {
    let coldCol = 0;
    let minAvg = 999;
    for (let c = 0; c < 5; c++) {
      const numsC = Array.from({ length: 5 }, (_, r) => r * 5 + c + 1);
      const avg = numsC.reduce((a, b) => a + (scoreMap.get(b) || 0), 0) / 5;
      if (avg < minAvg) {
        minAvg = avg;
        coldCol = c;
      }
    }
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => getCol(n) === coldCol,
      (n) => getCol(n) !== coldCol,
      2
    );
  } else if (anomalyId === 'EXCL-15') {
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => CORNERS_SET.has(n) || DIAG_SET.has(n),
      (n) => !CORNERS_SET.has(n) && !DIAG_SET.has(n),
      2
    );
  }

  const matrix = Array.from(matSet).sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );
  const excluded = Array.from(excSet).sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );
  const leaderCount = targetMatrixSize === 17 ? 8 : 9;
  const eiNumbers = [...excluded]
    .sort((a, b) => Number(lastSet.has(b)) - Number(lastSet.has(a)) || (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0))
    .slice(0, 2);

  return {
    matrix,
    leaders: matrix.slice(0, leaderCount),
    satellites: matrix.slice(leaderCount),
    excluded,
    eiNumbers,
    appliedExclusionAnomaly: anomalyId,
  };
}
function isTicketSane(card: number[]): boolean {
  if (card.length !== 15) return false;
  let sum = 0;
  let odd = 0;
  const rows = Array.of(0, 0, 0, 0, 0);
  const cols = Array.of(0, 0, 0, 0, 0);
  let maxRun = 1;
  let curRun = 1;

  for (let i = 0; i < card.length; i++) {
    const n = card.at(i)!;
    sum += n;
    if (n % 2 !== 0) odd++;
    rows[getRow(n)]++;
    cols[getCol(n)]++;
    if (i > 0) {
      if (n === card.at(i - 1)! + 1) {
        curRun++;
        if (curRun > maxRun) maxRun = curRun;
      } else {
        curRun = 1;
      }
    }
  }

  const fullRows = rows.filter((c) => c === 5).length;
  const fullCols = cols.filter((c) => c === 5).length;
  return (
    sum >= 158 &&
    sum <= 232 &&
    odd >= 5 &&
    odd <= 10 &&
    maxRun <= 6 &&
    fullRows <= 1 &&
    fullCols <= 1
  );
}

function countInOtherTickets(
  num: number,
  allTickets: number[][],
  excludeIdx: number
): number {
  let count = 0;
  for (let idx = 0; idx < allTickets.length; idx++) {
    if (idx !== excludeIdx && allTickets.at(idx)!.includes(num)) {
      count++;
    }
  }
  return count;
}

function mutateSingleTicket(
  baseCard: number[],
  matrix: number[],
  eiPriority: number[],
  fixedSet: Set<number>,
  scoreMap: Map<number, number>,
  scoreObjMap: Map<number, NumberScore>,
  anomId: string,
  allTickets: number[][],
  cardIdx: number,
  preferOddAsym: boolean,
  maxNonFixedCap: number
): number[] {
  const sortedBase = [...baseCard].sort((a, b) => a - b);
  const removable = sortedBase
    .filter((n) => !fixedSet.has(n))
    .sort((a, b) => (scoreMap.get(a) || 0) - (scoreMap.get(b) || 0));

  if (removable.length < 2) return sortedBase;

  const canAddNum = (n: number): boolean => {
    if (fixedSet.has(n)) return true;
    if (allTickets.length < 4) return true;
    return countInOtherTickets(n, allTickets, cardIdx) < maxNonFixedCap;
  };

  const passesAllHamming = (cand: number[]): boolean => {
    for (let idx = 0; idx < allTickets.length; idx++) {
      if (idx !== cardIdx && getHammingDistance(cand, allTickets.at(idx)!) < 3) {
        return false;
      }
    }
    return true;
  };

  if (anomId === 'ANOM-15' && eiPriority.length >= 2) {
    const ei1 = eiPriority.at(0)!;
    const ei2 = eiPriority.at(1)!;
    // Tenta primeiro injetar as 2 dezenas de eiNumbers (ei1 e ei2)
    if (canAddNum(ei1) && canAddNum(ei2)) {
      for (let i = 0; i < Math.min(8, removable.length - 1); i++) {
        for (let j = i + 1; j < Math.min(9, removable.length); j++) {
          const drop1 = removable.at(i)!;
          const drop2 = removable.at(j)!;
          const cand = sortedBase
            .filter((n) => n !== drop1 && n !== drop2 && n !== ei1 && n !== ei2)
            .concat(Array.of(ei1, ei2))
            .sort((a, b) => a - b);
          if (cand.length === 15 && isTicketSane(cand) && passesAllHamming(cand)) {
            return cand;
          }
        }
      }
    }
    // Fallback garantido: injeta ao menos 1 dezena de eiNumbers (ei1 ou ei2)
    for (const eiSingle of Array.of(ei1, ei2)) {
      if (!canAddNum(eiSingle) || sortedBase.includes(eiSingle)) continue;
      for (const drop of removable) {
        const cand = sortedBase
          .filter((n) => n !== drop)
          .concat(Array.of(eiSingle))
          .sort((a, b) => a - b);
        if (cand.length === 15 && isTicketSane(cand) && passesAllHamming(cand)) {
          return cand;
        }
      }
    }
  }

  const cardSet = new Set(sortedBase);
  const available = matrix.filter((n) => !cardSet.has(n) && canAddNum(n));
  if (available.length === 0) return sortedBase;

  const scoreByAnom = (candCard: number[]): number => {
    const odd = candCard.filter((n) => n % 2 !== 0).length;
    const sum = candCard.reduce((a, b) => a + b, 0);
    const frame = candCard.filter((n) => FRAME_SET.has(n)).length;
    const primes = candCard.filter((n) => PRIMES_SET.has(n)).length;
    const corners = candCard.filter((n) => CORNERS_SET.has(n)).length;

    let maxRun = 1;
    let cur = 1;
    let runs3 = 0;
    let maxGap = 1;
    for (let i = 1; i < candCard.length; i++) {
      const gap = candCard.at(i)! - candCard.at(i - 1)!;
      if (gap > maxGap) maxGap = gap;
      if (gap === 1) {
        cur++;
        if (cur > maxRun) maxRun = cur;
        if (cur === 3) runs3++;
      } else {
        cur = 1;
      }
    }

    const rows = Array.of(0, 0, 0, 0, 0);
    const cols = Array.of(0, 0, 0, 0, 0);
    for (const n of candCard) {
      rows[getRow(n)]++;
      cols[getCol(n)]++;
    }

    if (anomId === 'ANOM-01') return maxRun >= 5 ? 20 + maxRun : maxRun * 2;
    if (anomId === 'ANOM-02') {
      const targetOdd = preferOddAsym ? 9 : 6;
      return odd === targetOdd ? 30 : Math.abs(odd - 7.5) * 6;
    }
    if (anomId === 'ANOM-03') return sum <= 174 || sum >= 216 ? 25 : Math.abs(sum - 195);
    if (anomId === 'ANOM-04') return runs3 * 8;
    if (anomId === 'ANOM-05') return Math.max(rows.at(0)! + rows.at(1)!, rows.at(3)! + rows.at(4)!) * 4;
    if (anomId === 'ANOM-06') return Math.abs(frame - 10) * 6;
    if (anomId === 'ANOM-07') return maxGap >= 4 ? 22 + maxGap : maxGap * 3;
    if (anomId === 'ANOM-08') return corners === 4 || corners <= 1 ? 22 : corners * 2;
    if (anomId === 'ANOM-09') return Math.max(...rows) * 5;
    if (anomId === 'ANOM-10') return Math.max(...cols) * 5;
    if (anomId === 'ANOM-11') return rows.includes(1) ? 20 : 0;
    if (anomId === 'ANOM-12') return cols.includes(1) ? 20 : 0;
    if (anomId === 'ANOM-13') {
      let adjPairs = 0;
      for (let i = 1; i < candCard.length; i++) {
        const a = candCard.at(i - 1)!;
        const b = candCard.at(i)!;
        if (
          b === a + 1 &&
          !scoreObjMap.get(a)?.wasPresent &&
          !scoreObjMap.get(b)?.wasPresent
        ) {
          adjPairs++;
        }
      }
      return adjPairs * 10;
    }
    if (anomId === 'ANOM-14') return primes >= 7 || primes <= 3 ? 22 : Math.abs(primes - 5) * 4;
    return Math.abs(odd - 7.5) * 7;
  };
  let bestCard = sortedBase;
  let bestMetric = scoreByAnom(sortedBase);

  for (const drop of removable.slice(0, 7)) {
    for (const add of available) {
      if (!canAddNum(add)) continue;
      const next = sortedBase
        .filter((n) => n !== drop)
        .concat(Array.of(add))
        .sort((a, b) => a - b);
      if (!isTicketSane(next) || !passesAllHamming(next)) continue;
      const m = scoreByAnom(next);
      if (m > bestMetric) {
        bestMetric = m;
        bestCard = next;
      }
    }
  }

  if (bestCard === sortedBase && removable.length >= 2 && available.length >= 2) {
    const dropA = removable.at(0)!;
    const dropB = removable.at(1)!;
    for (let i = 0; i < available.length - 1; i++) {
      const addA = available.at(i)!;
      if (!canAddNum(addA)) continue;
      for (let j = i + 1; j < available.length; j++) {
        const addB = available.at(j)!;
        if (!canAddNum(addB)) continue;
        const next = sortedBase
          .filter((n) => n !== dropA && n !== dropB)
          .concat(Array.of(addA, addB))
          .sort((a, b) => a - b);
        if (!isTicketSane(next) || !passesAllHamming(next)) continue;
        const m = scoreByAnom(next);
        if (m > bestMetric) {
          bestMetric = m;
          bestCard = next;
        }
      }
    }
  }

  return bestCard;
}
export function applyOrganicTicketAnomalies(
  tickets: number[][],
  matrix: number[],
  excluded: number[],
  fixedNumbers: number[],
  scores: NumberScore[],
  mode: 'v4_1_pure' | 'v4_1_elastic_full' | 'sniper_15',
  targetConcurso: number,
  effectiveSeed?: number
): { tickets: number[][]; appliedBlocks: string[] } {
  const K = tickets.length;
  if (K < 2) {
    return {
      tickets: tickets.map((t) => [...t].sort((a, b) => a - b)),
      appliedBlocks: ['Clássico (100%)'],
    };
  }

  const seedBase = effectiveSeed !== undefined ? effectiveSeed : targetConcurso;
  const classicRatio =
    mode === 'sniper_15' ? 0.5 : mode === 'v4_1_elastic_full' ? 0.3 : 0.2;
  const classicCount = Math.max(1, Math.round(K * classicRatio));
  const anomTotal = Math.max(0, K - classicCount);

  if (anomTotal === 0) {
    return {
      tickets: tickets.map((t) => [...t].sort((a, b) => a - b)),
      appliedBlocks: [`Clássico (${K})`],
    };
  }

  const fixedSet = new Set(fixedNumbers);
  const scoreMap = new Map<number, number>(scores.map((s) => [s.num, s.score]));
  const scoreObjMap = new Map<number, NumberScore>(scores.map((s) => [s.num, s]));
  const eiPriority = [...excluded].sort(
    (a, b) =>
      Number(scoreObjMap.get(b)?.wasPresent || false) -
        Number(scoreObjMap.get(a)?.wasPresent || false) ||
      (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
  );

  const leadersTop9 = matrix.slice(0, 9);
  const oddInLeaders = leadersTop9.filter((n) => n % 2 !== 0).length;
  const preferOddAsym = oddInLeaders >= 5;
  const maxNonFixedCap = K >= 4 ? Math.max(2, Math.floor(0.8 * K)) : K;

  const numAnomBlocks = K >= 15 ? Math.min(5, anomTotal) : Math.min(3, anomTotal);
  const blockSizes: number[] = [];
  let rem = anomTotal;
  for (let b = 0; b < numAnomBlocks; b++) {
    const slotsLeft = numAnomBlocks - b;
    const sz = Math.ceil(rem / slotsLeft);
    blockSizes.push(sz);
    rem -= sz;
  }

  const usedAnomIds = new Set<string>();
  const blockAnomIds: string[] = [];

  for (let b = 0; b < blockSizes.length; b++) {
    let chosenId: string;
    if (K >= 6 && blockSizes.length >= 2 && b === 1) {
      chosenId = 'ANOM-02';
    } else if (K >= 6 && blockSizes.length === 1 && b === 0) {
      chosenId = 'ANOM-02';
    } else if (K >= 8 && b === blockSizes.length - 1) {
      chosenId = 'ANOM-15';
    } else {
      const forbid = new Set(usedAnomIds);
      if (K >= 6) forbid.add('ANOM-02');
      if (K >= 8) forbid.add('ANOM-15');
      chosenId = seededPickWeighted(
        ANOM_WEIGHTS,
        seedBase * 97 + (b + 1) * 17,
        forbid
      );
    }
    usedAnomIds.add(chosenId);
    blockAnomIds.push(chosenId);
  }

  const result = tickets.map((t) => [...t].sort((a, b) => a - b));
  const appliedBlocks: string[] = [`Clássico (${classicCount})`];

  let cursor = classicCount;
  for (let b = 0; b < blockSizes.length; b++) {
    const countInBlock = blockSizes.at(b)!;
    const anomId = blockAnomIds.at(b)!;
    appliedBlocks.push(`${anomId} (${countInBlock})`);

    for (let step = 0; step < countInBlock && cursor < K; step++) {
      result[cursor] = mutateSingleTicket(
        result.at(cursor)!,
        matrix,
        eiPriority,
        fixedSet,
        scoreMap,
        scoreObjMap,
        anomId,
        result,
        cursor,
        preferOddAsym,
        maxNonFixedCap
      );
      cursor++;
    }
  }

  // Injeção Obrigatória de eiNumbers nos 2 Bilhetes Finais (#09 e #10, K >= 8)
  if (K >= 8 && eiPriority.length >= 2) {
    for (let tailIdx = K - 2; tailIdx < K; tailIdx++) {
      result[tailIdx] = mutateSingleTicket(
        result.at(tailIdx)!,
        matrix,
        eiPriority,
        fixedSet,
        scoreMap,
        scoreObjMap,
        'ANOM-15',
        result,
        tailIdx,
        preferOddAsym,
        maxNonFixedCap
      );
    }
  }

  // Trava Final Anti-Colisão Pós-Mutação (Hamming >= 3 em 100% dos pares)
  for (let i = 1; i < K; i++) {
    let collides = false;
    for (let j = 0; j < i; j++) {
      if (getHammingDistance(result.at(i)!, result.at(j)!) < 3) {
        collides = true;
        break;
      }
    }
    if (collides) {
      const fallbackAnom = K >= 8 && i >= K - 2 ? 'ANOM-15' : 'ANOM-02';
      result[i] = mutateSingleTicket(
        result.at(i)!,
        matrix,
        eiPriority,
        fixedSet,
        scoreMap,
        scoreObjMap,
        fallbackAnom,
        result,
        i,
        preferOddAsym,
        maxNonFixedCap
      );
    }
  }

  const sortedResult = result.map((card) => [...card].sort((a, b) => a - b));
  return { tickets: sortedResult, appliedBlocks };
}
  if (anomalyId === 'EXCL-09') {
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => (scoreObjMap.get(n)?.streak || 0) >= 4,
      (n) => (scoreObjMap.get(n)?.streak || 0) <= 1,
      2
    );
  } else if (anomalyId === 'EXCL-10') {
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => MIOLO_SET.has(n),
      (n) => !MIOLO_SET.has(n),
      2
    );
  } else if (anomalyId === 'EXCL-11') {
    const lowTail = targetConcurso % 2 === 0;
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => (lowTail ? n <= 10 : n >= 16),
      (n) => (lowTail ? n > 10 : n < 16),
      2
    );
  } else if (anomalyId === 'EXCL-12') {
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => {
        const abs = scoreObjMap.get(n)?.absence || 0;
        return abs === 1 || abs === 2;
      },
      (n) => (scoreObjMap.get(n)?.absence || 0) >= 4,
      2
    );
  } else if (anomalyId === 'EXCL-13') {
    let coldRow = 0;
    let minAvg = 999;
    for (let r = 0; r < 5; r++) {
      const numsR = Array.from({ length: 5 }, (_, c) => r * 5 + c + 1);
      const avg = numsR.reduce((a, b) => a + (scoreMap.get(b) || 0), 0) / 5;
      if (avg < minAvg) {
        minAvg = avg;
        coldRow = r;
      }
    }
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => getRow(n) === coldRow,
      (n) => getRow(n) !== coldRow,
      2
    );
  } else if (anomalyId === 'EXCL-14') {
    let coldCol = 0;
    let minAvg = 999;
    for (let c = 0; c < 5; c++) {
      const numsC = Array.from({ length: 5 }, (_, r) => r * 5 + c + 1);
      const avg = numsC.reduce((a, b) => a + (scoreMap.get(b) || 0), 0) / 5;
      if (avg < minAvg) {
        minAvg = avg;
        coldCol = c;
      }
    }
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => getCol(n) === coldCol,
      (n) => getCol(n) !== coldCol,
      2
    );
  } else if (anomalyId === 'EXCL-15') {
    swapBoundaryNumbers(
      matSet,
      excSet,
      scoreMap,
      protectedTop,
      lastSet,
      (n) => CORNERS_SET.has(n) || DIAG_SET.has(n),
      (n) => !CORNERS_SET.has(n) && !DIAG_SET.has(n),
      2
    );
  }

  const matrix = Array.from(matSet).sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );
  const excluded = Array.from(excSet).sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );
  const leaderCount = targetMatrixSize === 17 ? 8 : 9;
  const eiNumbers = [...excluded]
    .sort((a, b) => Number(lastSet.has(b)) - Number(lastSet.has(a)) || (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0))
    .slice(0, 2);

  return {
    matrix,
    leaders: matrix.slice(0, leaderCount),
    satellites: matrix.slice(leaderCount),
    excluded,
    eiNumbers,
    appliedExclusionAnomaly: anomalyId,
  };
}
function isTicketSane(card: number[]): boolean {
  if (card.length !== 15) return false;
  let sum = 0;
  let odd = 0;
  const rows = Array.of(0, 0, 0, 0, 0);
  const cols = Array.of(0, 0, 0, 0, 0);
  let maxRun = 1;
  let curRun = 1;

  for (let i = 0; i < card.length; i++) {
    const n = card.at(i)!;
    sum += n;
    if (n % 2 !== 0) odd++;
    rows[getRow(n)]++;
    cols[getCol(n)]++;
    if (i > 0) {
      if (n === card.at(i - 1)! + 1) {
        curRun++;
        if (curRun > maxRun) maxRun = curRun;
      } else {
        curRun = 1;
      }
    }
  }

  const fullRows = rows.filter((c) => c === 5).length;
  const fullCols = cols.filter((c) => c === 5).length;
  return (
    sum >= 158 &&
    sum <= 232 &&
    odd >= 5 &&
    odd <= 10 &&
    maxRun <= 6 &&
    fullRows <= 1 &&
    fullCols <= 1
  );
}

function countInOtherTickets(
  num: number,
  allTickets: number[][],
  excludeIdx: number
): number {
  let count = 0;
  for (let idx = 0; idx < allTickets.length; idx++) {
    if (idx !== excludeIdx && allTickets.at(idx)!.includes(num)) {
      count++;
    }
  }
  return count;
}

function mutateSingleTicket(
  baseCard: number[],
  matrix: number[],
  eiPriority: number[],
  fixedSet: Set<number>,
  scoreMap: Map<number, number>,
  scoreObjMap: Map<number, NumberScore>,
  anomId: string,
  allTickets: number[][],
  cardIdx: number,
  preferOddAsym: boolean,
  maxNonFixedCap: number
): number[] {
  const sortedBase = [...baseCard].sort((a, b) => a - b);
  const removable = sortedBase
    .filter((n) => !fixedSet.has(n))
    .sort((a, b) => {
      const freqDiff =
        countInOtherTickets(b, allTickets, cardIdx) -
        countInOtherTickets(a, allTickets, cardIdx);
      if (freqDiff !== 0) return freqDiff;
      return (scoreMap.get(a) || 0) - (scoreMap.get(b) || 0);
    });

  if (removable.length < 2) return sortedBase;

  const canAddNum = (n: number): boolean => {
    if (fixedSet.has(n)) return true;
    if (allTickets.length < 4) return true;
    return countInOtherTickets(n, allTickets, cardIdx) < maxNonFixedCap;
  };

  const passesAllHamming = (cand: number[]): boolean => {
    for (let idx = 0; idx < allTickets.length; idx++) {
      if (idx !== cardIdx && getHammingDistance(cand, allTickets.at(idx)!) < 3) {
        return false;
      }
    }
    return true;
  };

  if (anomId === 'ANOM-15' && eiPriority.length >= 2) {
    const ei1 = eiPriority.at(0)!;
    const ei2 = eiPriority.at(1)!;
    if (canAddNum(ei1) && canAddNum(ei2)) {
      for (let i = 0; i < Math.min(8, removable.length - 1); i++) {
        for (let j = i + 1; j < Math.min(9, removable.length); j++) {
          const drop1 = removable.at(i)!;
          const drop2 = removable.at(j)!;
          const cand = sortedBase
            .filter((n) => n !== drop1 && n !== drop2 && n !== ei1 && n !== ei2)
            .concat(Array.of(ei1, ei2))
            .sort((a, b) => a - b);
          if (cand.length === 15 && isTicketSane(cand) && passesAllHamming(cand)) {
            return cand;
          }
        }
      }
    }
    for (const eiSingle of Array.of(ei1, ei2)) {
      if (!canAddNum(eiSingle) || sortedBase.includes(eiSingle)) continue;
      for (const drop of removable) {
        const cand = sortedBase
          .filter((n) => n !== drop)
          .concat(Array.of(eiSingle))
          .sort((a, b) => a - b);
        if (cand.length === 15 && isTicketSane(cand) && passesAllHamming(cand)) {
          return cand;
        }
      }
    }
  }

  const cardSet = new Set(sortedBase);
  const available = matrix.filter((n) => !cardSet.has(n) && canAddNum(n));
  if (available.length === 0) return sortedBase;

  const scoreByAnom = (candCard: number[]): number => {
    const odd = candCard.filter((n) => n % 2 !== 0).length;
    const sum = candCard.reduce((a, b) => a + b, 0);
    const frame = candCard.filter((n) => FRAME_SET.has(n)).length;
    const primes = candCard.filter((n) => PRIMES_SET.has(n)).length;
    const corners = candCard.filter((n) => CORNERS_SET.has(n)).length;

    let maxRun = 1;
    let cur = 1;
    let runs3 = 0;
    let maxGap = 1;
    for (let i = 1; i < candCard.length; i++) {
      const gap = candCard.at(i)! - candCard.at(i - 1)!;
      if (gap > maxGap) maxGap = gap;
      if (gap === 1) {
        cur++;
        if (cur > maxRun) maxRun = cur;
        if (cur === 3) runs3++;
      } else {
        cur = 1;
      }
    }

    const rows = Array.of(0, 0, 0, 0, 0);
    const cols = Array.of(0, 0, 0, 0, 0);
    for (const n of candCard) {
      rows[getRow(n)]++;
      cols[getCol(n)]++;
    }

    if (anomId === 'ANOM-01') return maxRun >= 5 ? 20 + maxRun : maxRun * 2;
    if (anomId === 'ANOM-02') {
      const targetOdd = preferOddAsym ? 9 : 6;
      return odd === targetOdd ? 30 : Math.abs(odd - 7.5) * 6;
    }
    if (anomId === 'ANOM-03') return sum <= 174 || sum >= 216 ? 25 : Math.abs(sum - 195);
    if (anomId === 'ANOM-04') return runs3 * 8;
    if (anomId === 'ANOM-05') return Math.max(rows.at(0)! + rows.at(1)!, rows.at(3)! + rows.at(4)!) * 4;
    if (anomId === 'ANOM-06') return Math.abs(frame - 10) * 6;
    if (anomId === 'ANOM-07') return maxGap >= 4 ? 22 + maxGap : maxGap * 3;
    if (anomId === 'ANOM-08') return corners === 4 || corners <= 1 ? 22 : corners * 2;
    if (anomId === 'ANOM-09') return Math.max(...rows) * 5;
    if (anomId === 'ANOM-10') return Math.max(...cols) * 5;
    if (anomId === 'ANOM-11') return rows.includes(1) ? 20 : 0;
    if (anomId === 'ANOM-12') return cols.includes(1) ? 20 : 0;
    if (anomId === 'ANOM-13') {
      let adjPairs = 0;
      for (let i = 1; i < candCard.length; i++) {
        const a = candCard.at(i - 1)!;
        const b = candCard.at(i)!;
        if (
          b === a + 1 &&
          !scoreObjMap.get(a)?.wasPresent &&
          !scoreObjMap.get(b)?.wasPresent
        ) {
          adjPairs++;
        }
      }
      return adjPairs * 10;
    }
    if (anomId === 'ANOM-14') return primes >= 7 || primes <= 3 ? 22 : Math.abs(primes - 5) * 4;
    return Math.abs(odd - 7.5) * 7;
  };
  let bestCard = sortedBase;
  let bestMetric = scoreByAnom(sortedBase);

  for (const drop of removable.slice(0, 7)) {
    for (const add of available) {
      if (!canAddNum(add)) continue;
      const next = sortedBase
        .filter((n) => n !== drop)
        .concat(Array.of(add))
        .sort((a, b) => a - b);
      if (!isTicketSane(next) || !passesAllHamming(next)) continue;
      const m = scoreByAnom(next);
      if (m > bestMetric) {
        bestMetric = m;
        bestCard = next;
      }
    }
  }

  if (bestCard === sortedBase && removable.length >= 2 && available.length >= 2) {
    const dropA = removable.at(0)!;
    const dropB = removable.at(1)!;
    for (let i = 0; i < available.length - 1; i++) {
      const addA = available.at(i)!;
      if (!canAddNum(addA)) continue;
      for (let j = i + 1; j < available.length; j++) {
        const addB = available.at(j)!;
        if (!canAddNum(addB)) continue;
        const next = sortedBase
          .filter((n) => n !== dropA && n !== dropB)
          .concat(Array.of(addA, addB))
          .sort((a, b) => a - b);
        if (!isTicketSane(next) || !passesAllHamming(next)) continue;
        const m = scoreByAnom(next);
        if (m > bestMetric) {
          bestMetric = m;
          bestCard = next;
        }
      }
    }
  }

  return bestCard;
}
export function applyOrganicTicketAnomalies(
  tickets: number[][],
  matrix: number[],
  excluded: number[],
  fixedNumbers: number[],
  scores: NumberScore[],
  mode: 'v4_1_pure' | 'v4_1_elastic_full' | 'sniper_15',
  targetConcurso: number,
  effectiveSeed?: number
): { tickets: number[][]; appliedBlocks: string[] } {
  const K = tickets.length;
  if (K < 2) {
    return {
      tickets: tickets.map((t) => [...t].sort((a, b) => a - b)),
      appliedBlocks: ['Clássico (100%)'],
    };
  }

  const seedBase = effectiveSeed !== undefined ? effectiveSeed : targetConcurso;
  const classicRatio =
    mode === 'sniper_15' ? 0.5 : mode === 'v4_1_elastic_full' ? 0.3 : 0.2;
  const classicCount = Math.max(1, Math.round(K * classicRatio));
  const anomTotal = Math.max(0, K - classicCount);

  if (anomTotal === 0) {
    return {
      tickets: tickets.map((t) => [...t].sort((a, b) => a - b)),
      appliedBlocks: [`Clássico (${K})`],
    };
  }

  const fixedSet = new Set(fixedNumbers);
  const scoreMap = new Map<number, number>(scores.map((s) => [s.num, s.score]));
  const scoreObjMap = new Map<number, NumberScore>(scores.map((s) => [s.num, s]));
  const eiPriority = [...excluded].sort(
    (a, b) =>
      Number(scoreObjMap.get(b)?.wasPresent || false) -
        Number(scoreObjMap.get(a)?.wasPresent || false) ||
      (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
  );

  const leadersTop9 = matrix.slice(0, 9);
  const oddInLeaders = leadersTop9.filter((n) => n % 2 !== 0).length;
  const preferOddAsym = oddInLeaders >= 5;
  const maxNonFixedCap = K >= 4 ? Math.max(2, Math.floor(0.8 * K)) : K;

  const numAnomBlocks = K >= 15 ? Math.min(5, anomTotal) : Math.min(3, anomTotal);
  const blockSizes: number[] = [];
  let rem = anomTotal;
  for (let b = 0; b < numAnomBlocks; b++) {
    const slotsLeft = numAnomBlocks - b;
    const sz = Math.ceil(rem / slotsLeft);
    blockSizes.push(sz);
    rem -= sz;
  }

  const usedAnomIds = new Set<string>();
  const blockAnomIds: string[] = [];

  for (let b = 0; b < blockSizes.length; b++) {
    let chosenId: string;
    if (K >= 6 && blockSizes.length >= 2 && b === 1) {
      chosenId = 'ANOM-02';
    } else if (K >= 6 && blockSizes.length === 1 && b === 0) {
      chosenId = 'ANOM-02';
    } else if (K >= 8 && b === blockSizes.length - 1) {
      chosenId = 'ANOM-15';
    } else {
      const forbid = new Set(usedAnomIds);
      if (K >= 6) forbid.add('ANOM-02');
      if (K >= 8) forbid.add('ANOM-15');
      chosenId = seededPickWeighted(
        ANOM_WEIGHTS,
        seedBase * 97 + (b + 1) * 17,
        forbid
      );
    }
    usedAnomIds.add(chosenId);
    blockAnomIds.push(chosenId);
  }

  const result = tickets.map((t) => [...t].sort((a, b) => a - b));
  const appliedBlocks: string[] = [`Clássico (${classicCount})`];

  let cursor = classicCount;
  for (let b = 0; b < blockSizes.length; b++) {
    const countInBlock = blockSizes.at(b)!;
    const anomId = blockAnomIds.at(b)!;
    appliedBlocks.push(`${anomId} (${countInBlock})`);

    for (let step = 0; step < countInBlock && cursor < K; step++) {
      result[cursor] = mutateSingleTicket(
        result.at(cursor)!,
        matrix,
        eiPriority,
        fixedSet,
        scoreMap,
        scoreObjMap,
        anomId,
        result,
        cursor,
        preferOddAsym,
        maxNonFixedCap
      );
      cursor++;
    }
  }

  // Injeção Obrigatória de eiNumbers nos 2 Bilhetes Finais (#09 e #10, K >= 8)
  if (K >= 8 && eiPriority.length >= 2) {
    for (let tailIdx = K - 2; tailIdx < K; tailIdx++) {
      result[tailIdx] = mutateSingleTicket(
        result.at(tailIdx)!,
        matrix,
        eiPriority,
        fixedSet,
        scoreMap,
        scoreObjMap,
        'ANOM-15',
        result,
        tailIdx,
        preferOddAsym,
        maxNonFixedCap
      );
    }
  }

  // Trava Final Anti-Colisão Pós-Mutação (Hamming >= 3 em 100% dos pares)
  for (let i = 1; i < K; i++) {
    let collides = false;
    for (let j = 0; j < i; j++) {
      if (getHammingDistance(result.at(i)!, result.at(j)!) < 3) {
        collides = true;
        break;
      }
    }
    if (collides) {
      const fallbackAnom = K >= 8 && i >= K - 2 ? 'ANOM-15' : 'ANOM-02';
      result[i] = mutateSingleTicket(
        result.at(i)!,
        matrix,
        eiPriority,
        fixedSet,
        scoreMap,
        scoreObjMap,
        fallbackAnom,
        result,
        i,
        preferOddAsym,
        maxNonFixedCap
      );
    }
  }

  const sortedResult = result.map((card) => [...card].sort((a, b) => a - b));
  return { tickets: sortedResult, appliedBlocks };
}
