const FRAME_SET = new Set([1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25]);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getRow(n: number): number {
  return Math.floor((n - 1) / 5);
}

function getCol(n: number): number {
  return (n - 1) % 5;
}

function maxConsecutive(card: number[]): number {
  let best = 1;
  let cur = 1;
  for (let i = 1; i < card.length; i++) {
    if (card[i] === card[i - 1] + 1) {
      cur++;
      if (cur > best) best = cur;
    } else {
      cur = 1;
    }
  }
  return best;
}

export function getMissingCycleNumbers(pastDrawsDesc: number[][]): {
  missing: number[];
  cycleAge: number;
} {
  const seen = new Set<number>();
  let cycleAge = 0;

  for (const draw of pastDrawsDesc) {
    cycleAge++;
    for (const n of draw) seen.add(n);
    if (seen.size === 25) {
      return { missing: [], cycleAge: 0 };
    }
  }

  const missing: number[] = [];
  for (let n = 1; n <= 25; n++) {
    if (!seen.has(n)) missing.push(n);
  }
  return { missing, cycleAge };
}

function isValidChaosCard(card: number[], lastSet: Set<number>): boolean {
  if (card.length !== 15) return false;

  const sum = card.reduce((acc, v) => acc + v, 0);
  if (sum < 185 || sum > 205) return false;

  const odd = card.filter((n) => n % 2 !== 0).length;
  if (odd !== 7 && odd !== 8) return false;

  const rep = card.filter((n) => lastSet.has(n)).length;
  if (rep !== 8 && rep !== 9) return false;

  const frame = card.filter((n) => FRAME_SET.has(n)).length;
  if (frame < 8 || frame > 11) return false;

  if (maxConsecutive(card) > 3) return false;

  const rows = Array.of(0, 0, 0, 0, 0);
  const cols = Array.of(0, 0, 0, 0, 0);
  for (const n of card) {
    rows[getRow(n)]++;
    cols[getCol(n)]++;
  }
  return !rows.some((r) => r === 0 || r === 5) && !cols.some((c) => c === 0 || c === 5);
}

function sampleWithoutReplacement(rng: () => number, items: number[], count: number): number[] {
  const pool = [...items];
  const picked: number[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return picked;
}

export function buildControlledChaosPool(
  contestNumber: number,
  rankedNumbers: number[],
  pastDrawsDesc: number[][],
  poolSize = 600
): number[][] {
  const rng = mulberry32(((contestNumber * 2654435761) ^ 0x9e3779b9) >>> 0);
  const lastSet = new Set(pastDrawsDesc[0] || []);
  const { missing, cycleAge } = getMissingCycleNumbers(pastDrawsDesc);

  const top8 = rankedNumbers.slice(0, 8); // Cota: 4
  const mid9 = rankedNumbers.slice(8, 17); // Cota: 6
  const cold8 = rankedNumbers.slice(17, 25); // Cota: 5

  const coldSet = new Set(cold8);
  const priorityCycleCold = cycleAge >= 4 ? missing.filter((n) => coldSet.has(n)) : [];

  const poolSet = new Set<string>();
  const poolList: number[][] = [];
  let attempts = 0;
  const maxAttempts = poolSize * 120;

  while (poolList.length < poolSize && attempts < maxAttempts) {
    attempts++;

    const pTop = sampleWithoutReplacement(rng, top8, 4);
    const pMid = sampleWithoutReplacement(rng, mid9, 6);

    let pCold: number[] = [];
    if (priorityCycleCold.length > 0 && attempts % 10 < 7) {
      const lockedCycle = priorityCycleCold.slice(0, 2);
      const remCold = cold8.filter((n) => !lockedCycle.includes(n));
      pCold = [...lockedCycle, ...sampleWithoutReplacement(rng, remCold, 5 - lockedCycle.length)];
    } else {
      pCold = sampleWithoutReplacement(rng, cold8, 5);
    }

    const card = [...pTop, ...pMid, ...pCold].sort((a, b) => a - b);
    const key = card.join('-');

    if (!poolSet.has(key) && isValidChaosCard(card, lastSet)) {
      poolSet.add(key);
      poolList.push(card);
    }
  }

  for (let i = poolList.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [poolList[i], poolList[j]] = [poolList[j], poolList[i]];
  }

  return poolList;
}

export function allocateChaosTicketsForUser(
  masterPool: number[][],
  userOffset: number,
  k: number,
  blockedKeys: Set<string> = new Set()
): number[][] {
  const total = masterPool.length;
  if (total === 0 || k <= 0) return [];

  const primeStep = 61;
  const selected: number[][] = [];
  const usedLocal = new Set<string>(blockedKeys);
  let cursor = userOffset;
  let safety = 0;

  while (selected.length < k && safety < total) {
    const candidate = masterPool[cursor % total];
    cursor += primeStep;
    safety++;

    const key = candidate.join('-');
    if (usedLocal.has(key)) continue;

    const candSet = new Set(candidate);
    const maxOverlapAllowed = safety > total * 0.6 ? 11 : 10;
    const isTooSimilar = selected.some(
      (prev) => prev.filter((n) => candSet.has(n)).length > maxOverlapAllowed
    );

    if (!isTooSimilar) {
      selected.push(candidate);
      usedLocal.add(key);
    }
  }

  return selected;
}
