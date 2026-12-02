import {
  createMulberry32,
  FRAME_SET,
  getCol,
  getHammingDistance,
  getRow,
  getSpatialCrossersCount,
} from './core';
import { NumberMetrics, Regime5 } from './types';

export interface TicketFilterSpec {
  targetCrossers: number;
  minRepeat: number;
  maxRepeat: number;
  requireAsymmetry: boolean;
  allowRun5: boolean;
}

export function isStructurallyValidCard(
  card: number[],
  lastDrawSet: Set<number>,
  spec: TicketFilterSpec,
  softFallback: boolean
): boolean {
  if (card.length !== 15) return false;

  let sum = 0;
  let odd = 0;
  let frame = 0;
  let rep = 0;
  let maxRun = 1;
  let curRun = 1;
  const rows = Array.of(0, 0, 0, 0, 0);
  const cols = Array.of(0, 0, 0, 0, 0);

  for (let i = 0; i < card.length; i++) {
    const n = card.at(i)!;
    sum += n;
    if (n % 2 !== 0) odd++;
    if (FRAME_SET.has(n)) frame++;
    if (lastDrawSet.has(n)) rep++;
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

  if (sum < 168 || sum > 225) return false;
  if (frame < 8 || frame > 11) return false;
  if (rep < spec.minRepeat || rep > spec.maxRepeat) return false;

  const maxAllowedRun = spec.allowRun5 ? 5 : 4;
  if (maxRun > maxAllowedRun) return false;

  if (rows.some((r) => r === 5) || cols.some((c) => c === 5)) return false;

  if (spec.requireAsymmetry) {
    if (odd !== 9 && odd !== 6) return false;
  } else {
    if (odd !== 7 && odd !== 8) return false;
  }

  const spatial = getSpatialCrossersCount(card);
  const reqCross = softFallback
    ? Math.max(5, spec.targetCrossers - 1)
    : spec.targetCrossers;
  const reqCol = softFallback ? 3 : 4;

  if (spatial.crossers < reqCross) return false;
  if (spatial.maxCol < reqCol) return false;

  return true;
}

export function enforceTailEiContainment(
  tickets: number[][],
  eiNumbers: number[],
  fixedNumbers: number[],
  metricsDesc: NumberMetrics[],
  lastDrawSet: Set<number>,
  regime: Regime5
): { tickets: number[][]; mirrorCardIndices: number[] } {
  const K = tickets.length;
  if (K < 8 || eiNumbers.length < 2) {
    return { tickets, mirrorCardIndices: [] };
  }

  const fixedSet = new Set(fixedNumbers);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));
  const maxVarCap = Math.max(2, Math.floor(0.8 * K));
  const ei1 = eiNumbers.at(0)!;
  const ei2 = eiNumbers.at(1)!;
  const result = tickets.map((t) => [...t].sort((a, b) => a - b));
  const mirrorCardIndices: number[] = [];

  const freqWithout = (num: number, skipIdx: number): number => {
    let count = 0;
    for (let idx = 0; idx < result.length; idx++) {
      if (idx !== skipIdx && result.at(idx)!.includes(num)) count++;
    }
    return count;
  };

  for (let tailIdx = K - 2; tailIdx < K; tailIdx++) {
    const base = result.at(tailIdx)!;
    const removable = base
      .filter((n) => !fixedSet.has(n) && n !== ei1 && n !== ei2)
      .sort((a, b) => {
        const fDiff = freqWithout(b, tailIdx) - freqWithout(a, tailIdx);
        if (fDiff !== 0) return fDiff;
        return (scoreMap.get(a) || 0) - (scoreMap.get(b) || 0);
      });

    let applied = false;
    for (let i = 0; i < Math.min(7, removable.length - 1) && !applied; i++) {
      for (let j = i + 1; j < Math.min(8, removable.length) && !applied; j++) {
        const d1 = removable.at(i)!;
        const d2 = removable.at(j)!;
        const cand = base
          .filter((n) => n !== d1 && n !== d2 && n !== ei1 && n !== ei2)
          .concat(Array.of(ei1, ei2))
          .sort((a, b) => a - b);

        if (cand.length !== 15) continue;
        const sum = cand.reduce((a, b) => a + b, 0);
        const frame = cand.filter((n) => FRAME_SET.has(n)).length;
        const odd = cand.filter((n) => n % 2 !== 0).length;
        if (sum < 168 || sum > 225 || frame < 8 || frame > 11 || odd < 6 || odd > 9) {
          continue;
        }

        let hammingOk = true;
        for (let other = 0; other < result.length; other++) {
          if (other !== tailIdx && getHammingDistance(cand, result.at(other)!) < 3) {
            hammingOk = false;
            break;
          }
        }
        if (!hammingOk) continue;

        let capOk = true;
        for (const n of cand) {
          if (!fixedSet.has(n) && freqWithout(n, tailIdx) + 1 > maxVarCap) {
            capOk = false;
            break;
          }
        }
        if (!capOk) continue;

        if (regime === 'CAÇA' && lastDrawSet.size > 0) {
          // Mantém sanidade mesmo com borda ei
        }
        result[tailIdx] = cand;
        mirrorCardIndices.push(tailIdx);
        applied = true;
      }
    }
  }

  return { tickets: result, mirrorCardIndices };
}
export function balanceAntiMonopolyCap(
  tickets: number[][],
  matrix: number[],
  fixedNumbers: number[],
  metricsDesc: NumberMetrics[],
  seed: number
): number[][] {
  const K = tickets.length;
  if (K < 4) {
    return tickets.map((t) => [...t].sort((a, b) => a - b));
  }

  const maxAllowed = Math.max(2, Math.floor(0.8 * K));
  const fixedSet = new Set(fixedNumbers);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));
  const rng = createMulberry32(seed);
  const result = tickets.map((t) => [...t].sort((a, b) => a - b));

  const sortedMatrix = [...matrix].sort(
    (a, b) => (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0) || a - b
  );

  const getFreq = (num: number): number => {
    let c = 0;
    for (const card of result) {
      if (card.includes(num)) c++;
    }
    return c;
  };

  for (let idx = K - 1; idx >= 0; idx--) {
    let changed = true;
    let guard = 0;
    while (changed && guard < 18) {
      guard++;
      changed = false;
      const curr = result.at(idx)!;
      const overNums = curr
        .filter((d) => !fixedSet.has(d) && getFreq(d) > maxAllowed)
        .sort((a, b) => (scoreMap.get(a) || 0) - (scoreMap.get(b) || 0));

      if (overNums.length === 0) break;

      for (const dropNum of overNums) {
        const candidates = sortedMatrix.filter(
          (n) => !curr.includes(n) && getFreq(n) < maxAllowed
        );
        // Pequena rotação determinística para evitar colisão
        const rot = candidates.length > 1 ? Math.floor(rng() * Math.min(3, candidates.length)) : 0;
        const orderedCands =
          rot > 0 ? [...candidates.slice(rot), ...candidates.slice(0, rot)] : candidates;

        let replaced = false;
        for (const candNum of orderedCands) {
          const nextCard = curr
            .filter((n) => n !== dropNum)
            .concat(Array.of(candNum))
            .sort((a, b) => a - b);

          const sum = nextCard.reduce((a, b) => a + b, 0);
          const frame = nextCard.filter((n) => FRAME_SET.has(n)).length;
          const odd = nextCard.filter((n) => n % 2 !== 0).length;
          if (sum < 168 || sum > 225 || frame < 8 || frame > 11 || odd < 6 || odd > 9) {
            continue;
          }

          let hammingOk = true;
          for (let other = 0; other < K; other++) {
            if (other !== idx && getHammingDistance(nextCard, result.at(other)!) < 3) {
              hammingOk = false;
              break;
            }
          }
          if (!hammingOk) continue;

          result[idx] = nextCard;
          changed = true;
          replaced = true;
          break;
        }
        if (replaced) break;
      }
    }
  }

  return result.map((card) => [...card].sort((a, b) => a - b));
}
