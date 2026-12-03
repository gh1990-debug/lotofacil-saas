import {
  createMulberry32,
  FRAME_SET,
  getCol,
  getHammingDistance,
  getRow,
  getSpatialCrossersCount,
  PRIMES_SET,
} from './core';
import { NumberMetrics, Regime5 } from './types';

export interface TicketFilterSpec {
  targetCrossers: number;
  minRepeat: number;
  maxRepeat: number;
  requireAsymmetry: boolean;
  allowRun5: boolean;
}

export function getMaxConsecutive(ticket: number[]): number {
  let maxRun = 1;
  let curr = 1;
  for (let i = 1; i < ticket.length; i++) {
    if (ticket[i] === ticket[i - 1] + 1) {
      curr++;
      if (curr > maxRun) maxRun = curr;
    } else {
      curr = 1;
    }
  }
  return maxRun;
}

export function isStructurallyValidCard(
  ticket: number[],
  lastDrawSet: Set<number>,
  spec: TicketFilterSpec,
  softFallback = false
): boolean {
  if (ticket.length !== 15) return false;

  const maxRun = getMaxConsecutive(ticket);
  if (maxRun < 3 || maxRun > 6) return false;

  const odd = ticket.filter((n) => n % 2 !== 0).length;
  if (spec.requireAsymmetry) {
    if (odd !== 9 && odd !== 6) return false;
  } else if (odd !== 7 && odd !== 8) {
    return false;
  }

  const frame = ticket.filter((n) => FRAME_SET.has(n)).length;
  if (frame < 8 || frame > 11) return false;

  const sum = ticket.reduce((a, b) => a + b, 0);
  if (sum < 168 || sum > 225) return false;

  const primes = ticket.filter((n) => PRIMES_SET.has(n)).length;
  if (primes < 3 || primes > 8) return false;

  const rowCounts = Array.of(0, 0, 0, 0, 0);
  const colCounts = Array.of(0, 0, 0, 0, 0);
  for (const n of ticket) {
    rowCounts[getRow(n)]++;
    colCounts[getCol(n)]++;
  }
  if (rowCounts.some((c) => c === 0 || c === 5)) return false;
  if (colCounts.some((c) => c === 0 || c === 5)) return false;

  if (!spec.allowRun5 && maxRun >= 5) return false;

  const rep = ticket.filter((n) => lastDrawSet.has(n)).length;
  if (rep < spec.minRepeat || rep > spec.maxRepeat) return false;

  const { crossers, maxCol } = getSpatialCrossersCount(ticket);
  const minCrossers = softFallback
    ? Math.max(4, spec.targetCrossers - 1)
    : spec.targetCrossers;
  const minMaxCol = softFallback ? 3 : 4;

  if (crossers < minCrossers) return false;
  if (maxCol < minMaxCol) return false;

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

  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));
  const fixedSet = new Set(fixedNumbers);
  const [ei1, ei2] = eiNumbers;
  const tailIndices = Array.of(K - 2, K - 1);
  const updated = tickets.map((t) => [...t]);
  const appliedIndices: number[] = [];

  for (const idx of tailIndices) {
    const baseCard = [...updated.at(idx)!];
    const neededEi = [ei1, ei2].filter((n) => !baseCard.includes(n));
    if (neededEi.length === 0) {
      appliedIndices.push(idx);
      continue;
    }

    const removable = baseCard
      .filter((n) => !fixedSet.has(n) && n !== ei1 && n !== ei2)
      .sort((a, b) => (scoreMap.get(a) || 0) - (scoreMap.get(b) || 0));

    let bestCandidate: number[] | null = null;
    const maxTry = Math.min(8, removable.length);

    for (let i = 0; i < maxTry; i++) {
      for (let j = i + 1; j < maxTry; j++) {
        const dropA = removable.at(i)!;
        const dropB = removable.at(j)!;
        const nextCard = baseCard
          .filter((n) => n !== dropA && n !== dropB)
          .concat(neededEi)
          .sort((a, b) => a - b);

        if (nextCard.length !== 15) continue;

        const maxRun = getMaxConsecutive(nextCard);
        if (maxRun < 3 || maxRun > 4) continue;

        const sum = nextCard.reduce((a, b) => a + b, 0);
        const frame = nextCard.filter((n) => FRAME_SET.has(n)).length;
        const odd = nextCard.filter((n) => n % 2 !== 0).length;
        const rep = nextCard.filter((n) => lastDrawSet.has(n)).length;

        if (sum < 168 || sum > 225) continue;
        if (frame < 8 || frame > 11) continue;
        if (odd < 6 || odd > 9) continue;
        if (regime !== 'CAÇA-RESSACA' && (rep < 7 || rep > 12)) continue;

        const otherCards = updated.filter((_, oIdx) => oIdx !== idx);
        const minH = Math.min(
          ...otherCards.map((o) => getHammingDistance(nextCard, o))
        );
        if (minH >= 3) {
          bestCandidate = nextCard;
          break;
        }
      }
      if (bestCandidate) break;
    }

    if (bestCandidate) {
      updated[idx] = bestCandidate;
      appliedIndices.push(idx);
    }
  }

  return { tickets: updated, mirrorCardIndices: appliedIndices };
}

export function balanceAntiMonopolyCap(
  tickets: number[][],
  matrix19: number[],
  fixedNumbers: number[],
  metricsDesc: NumberMetrics[],
  seed: number,
  protectedCardIndices: number[] = []
): number[][] {
  const K = tickets.length;
  if (K < 4) return tickets;

  const maxCap = Math.min(K - 1, Math.ceil(0.8 * K));
  const fixedSet = new Set(fixedNumbers);
  const protectedCardsSet = new Set(protectedCardIndices);
  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));
  const rng = createMulberry32(seed);
  const updated = tickets.map((t) => [...t]);

  for (let pass = 0; pass < 40; pass++) {
    const counts = new Map<number, number>();
    for (const card of updated) {
      for (const n of card) {
        if (!fixedSet.has(n)) counts.set(n, (counts.get(n) || 0) + 1);
      }
    }

    const overEntry = Array.from(counts.entries()).find(([, c]) => c > maxCap);
    if (!overEntry) break;

    const [overNum] = overEntry;
    const underPool = matrix19
      .filter((n) => !fixedSet.has(n) && (counts.get(n) || 0) < maxCap)
      .sort(
        (a, b) =>
          (counts.get(a) || 0) - (counts.get(b) || 0) ||
          (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0)
      );

    if (underPool.length === 0) break;

    const candidateCardIndices = updated
      .map((card, idx) => ({ card, idx }))
      .filter(({ card, idx }) => !protectedCardsSet.has(idx) && card.includes(overNum))
      .sort((a, b) => a.idx - b.idx || rng() - 0.5);

    let swapped = false;
    for (const { idx } of candidateCardIndices) {
      const card = updated.at(idx)!;
      const origOdd = card.filter((n) => n % 2 !== 0).length;
      for (const repNum of underPool) {
        if (card.includes(repNum)) continue;
        const nextCard = card
          .map((n) => (n === overNum ? repNum : n))
          .sort((a, b) => a - b);

        const maxRun = getMaxConsecutive(nextCard);
        if (maxRun < 3 || maxRun > 4) continue;

        const sum = nextCard.reduce((a, b) => a + b, 0);
        const frame = nextCard.filter((n) => FRAME_SET.has(n)).length;
        const nextOdd = nextCard.filter((n) => n % 2 !== 0).length;
        if (sum < 168 || sum > 225 || frame < 8 || frame > 11 || nextOdd !== origOdd) {
          continue;
        }

        const otherCards = updated.filter((_, oIdx) => oIdx !== idx);
        const minH = Math.min(
          ...otherCards.map((o) => getHammingDistance(nextCard, o))
        );
        if (minH >= 3) {
          updated[idx] = nextCard;
          swapped = true;
          break;
        }
      }
      if (swapped) break;
    }
    if (!swapped) break;
  }

  return updated;
}
