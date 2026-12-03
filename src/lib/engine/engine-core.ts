export interface HistoricalDraw {
  contest_number: number;
  numbers: number[];
}

export type DrawRecord = HistoricalDraw;

export interface CustomLabOptions {
  matrixSize: number;
  fixedCount: number;
  ticketCount: number;
  ticketSize: number;
  diversifyBolao?: boolean;
  batchNumber?: number;
  useMirrorShield?: boolean;
  variationSeed?: number;
}

export interface EngineParams {
  mode?: 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab' | 'sniper_15';
  ticketCount?: number;
  ticketSize?: number;
  diversifyBolao?: boolean;
  batchNumber?: number;
  useMirrorShield?: boolean;
  disableAnomalies?: boolean;
  variationSeed?: number;
  blockedKeys?: string[];
  userId?: string;
  jackpotTier?: 'REGULAR' | 'ACCUMULATED' | 'SPECIAL';
  estimatedPrize?: number;
  consecutiveMatrixMisses?: number;
  customOptions?: CustomLabOptions;
}

export interface EntryAdvisory {
  opportunityIndex: number;
  baseRtpPercent: number;
  totalEvPercent: number;
  recommendedMode: 'NONE' | 'v4_1_pure' | 'v4_1_elastic_full' | 'sniper_15';
  recommendedTickets: { min: number; max: number };
  statusLevel: 'STOP' | 'SHIELD' | 'CAUTION' | 'MODERATE' | 'GO' | 'STRONG' | 'MAX_ATTACK';
  headline: string;
  actionMessage: string;
}

export interface AnomalySummary {
  exclusionPattern: string;
  ticketBlocks: string[];
}

export interface LotQualityReport {
  score: number;
  warnings: string[];
}

export interface TicketOutput {
  numbers: number[];
  layer: 'Núcleo' | 'Banda Elástica' | 'Espelho ei';
  sum: number;
  odd: number;
  even: number;
  frame: number;
}

export interface EngineAnalysisResult {
  state: 'CACA' | 'CRUZEIRO';
  regime: 'CACA' | 'CRUZEIRO';
  stateReason: string;
  avgRep2: number;
  targetContestNumber: number;
  eiNumbers: number[];
  excluded6: number[];
  excluded: number[];
  matrix19: number[];
  fixedNumbers: number[];
  leaders: number[];
  satellites: number[];
  convergenceIndex: number;
  batchNumber: number;
  diversifyBolao: boolean;
  mirrorShieldActive: boolean;
  mirrorCardIndices: number[];
  bankrollSensor: {
    signal: 'GREEN' | 'YELLOW' | 'BLUE';
    title: string;
    recommendation: string;
  };
  exhaustedBlocked: number[];
  entryAdvisory: EntryAdvisory;
  anomalySummary?: AnomalySummary;
  lotQuality?: LotQualityReport;
}

export interface EngineRunOutput {
  analysis: EngineAnalysisResult;
  tickets: number[][];
  detailedTickets?: TicketOutput[];
  entryAdvisory: EntryAdvisory;
  anomalySummary?: AnomalySummary;
  lotQuality?: LotQualityReport;
}

export type EngineResult = EngineRunOutput;

export interface ScoredNumber {
  num: number;
  score: number;
  absence: number;
  rhythm8: number;
  streak: number;
  exhaustedBlocked: boolean;
  wasPresent: boolean;
}

export type NumberScore = ScoredNumber;

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const FRAME_SET = new Set(
  Array.of(1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25)
);

export const PRIMES_SET = new Set(Array.of(2, 3, 5, 7, 11, 13, 17, 19, 23));

export const FIBONACCI_SET = new Set(Array.of(1, 2, 3, 5, 8, 13, 21));

export function getRow(n: number): number {
  return Math.floor((n - 1) / 5);
}

export function getCol(n: number): number {
  return (n - 1) % 5;
}

export function getHammingDistance(cardA: number[], cardB: number[]): number {
  const setB = new Set(cardB);
  let diff = 0;
  for (const x of cardA) {
    if (!setB.has(x)) diff++;
  }
  return diff;
}

export function countPrimesAndFib(cards: number[]): { primes: number; fib: number } {
  let primes = 0;
  let fib = 0;
  for (const n of cards) {
    if (PRIMES_SET.has(n)) primes++;
    if (FIBONACCI_SET.has(n)) fib++;
  }
  return { primes, fib };
}

export function getAffinityBonus(cards: number[]): number {
  const { primes, fib } = countPrimesAndFib(cards);
  let bonus = 0;
  if (primes >= 4 && primes <= 6) bonus += 0.15;
  if (fib >= 3 && fib <= 5) bonus += 0.15;
  return bonus;
}

export function passesCoreFilter(cards: number[]): boolean {
  let sum = 0;
  let odd = 0;
  let frame = 0;
  const rowCounts = Array.of(0, 0, 0, 0, 0);
  let maxConsecutive = 1;
  let currConsecutive = 1;

  for (let i = 0; i < cards.length; i++) {
    const n = cards.at(i)!;
    sum += n;
    if (n % 2 !== 0) odd++;
    if (FRAME_SET.has(n)) frame++;
    rowCounts[getRow(n)]++;

    if (i > 0) {
      if (n === cards.at(i - 1)! + 1) {
        currConsecutive++;
        if (currConsecutive > maxConsecutive) maxConsecutive = currConsecutive;
      } else {
        currConsecutive = 1;
      }
    }
  }

  const rowsOk = rowCounts.every((c) => c >= 2 && c <= 4);
  return (
    sum >= 175 &&
    sum <= 215 &&
    (odd === 7 || odd === 8) &&
    frame >= 9 &&
    frame <= 11 &&
    rowsOk &&
    maxConsecutive <= 4
  );
}

export function passesElasticFilter(cards: number[]): boolean {
  let sum = 0;
  let odd = 0;
  let frame = 0;
  const rowCounts = Array.of(0, 0, 0, 0, 0);
  let maxConsecutive = 1;
  let currConsecutive = 1;

  for (let i = 0; i < cards.length; i++) {
    const n = cards.at(i)!;
    sum += n;
    if (n % 2 !== 0) odd++;
    if (FRAME_SET.has(n)) frame++;
    rowCounts[getRow(n)]++;

    if (i > 0) {
      if (n === cards.at(i - 1)! + 1) {
        currConsecutive++;
        if (currConsecutive > maxConsecutive) maxConsecutive = currConsecutive;
      } else {
        currConsecutive = 1;
      }
    }
  }

  const rowsOk = rowCounts.every((c) => c >= 1 && c <= 5);
  return (
    sum >= 166 &&
    sum <= 224 &&
    odd >= 6 &&
    odd <= 9 &&
    frame >= 8 &&
    frame <= 12 &&
    rowsOk &&
    maxConsecutive <= 4
  );
}

export function analyzeRegime(history: DrawRecord[]) {
  const sorted = [...history]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .sort((a, b) => a.contest_number - b.contest_number);

  let regime: 'CACA' | 'CRUZEIRO' = 'CRUZEIRO';
  let consecutiveCaca = 0;
  let lastRep = 0;
  let prevRep = 0;
  let avgRep2 = 0;
  let stateReason = 'Fluxo regular de renovação (Modo Cruzeiro).';

  for (let i = 1; i < sorted.length; i++) {
    const prevSet = new Set(sorted.at(i - 1)!.numbers);
    const currNums = sorted.at(i)!.numbers;
    const rep = currNums.filter((n) => prevSet.has(n)).length;
    const aus = 15 - rep;
    avgRep2 = i >= 2 ? Number(((rep + lastRep) / 2).toFixed(2)) : rep;

    if ((rep >= 10 && avgRep2 >= 9.0) || (i >= 2 && rep >= 9 && lastRep >= 9)) {
      regime = 'CACA';
      consecutiveCaca++;
      stateReason = `Alta compressão confirmada (${rep} repetidas • média térmica ${avgRep2}).`;
    } else if (aus >= 8 || rep <= 7) {
      regime = 'CRUZEIRO';
      consecutiveCaca = 0;
      stateReason = `Renovação ampla (${aus} ausentes retornaram) — Modo Cruzeiro ativo.`;
    } else if (regime === 'CACA') {
      consecutiveCaca++;
    }

    prevRep = lastRep;
    lastRep = rep;
  }

  const peakWithoutConfirm = regime === 'CRUZEIRO' && (lastRep >= 10 || prevRep >= 10);
  const bankrollSensor: EngineAnalysisResult['bankrollSensor'] =
    regime === 'CACA' && consecutiveCaca >= 2
      ? {
          signal: 'GREEN',
          title: '🟢 Sinal Verde — Janela Ofensiva Confirmada',
          recommendation: `Modo Caça sustentado (${consecutiveCaca} rodadas • média ${avgRep2}). Ideal para fixas e concentração.`,
        }
      : regime === 'CACA' || peakWithoutConfirm
      ? {
          signal: 'YELLOW',
          title: '🟡 Sinal Amarelo — Transição Térmica',
          recommendation: `Compressão inicial detectada (média térmica ${avgRep2}). Mantenha gestão moderada de cartões.`,
        }
      : {
          signal: 'BLUE',
          title: '🔵 Sinal Azul — Mercado em Renovação',
          recommendation: `Modo Cruzeiro ativo (média térmica ${avgRep2}). Priorize dispersão equilibrada na matriz.`,
        };

  const lastDraw = sorted.at(-1) || { contest_number: 0, numbers: [] };
  const prevDraw = sorted.at(-2) || { contest_number: 0, numbers: [] };
  return { sorted, regime, bankrollSensor, avgRep2, stateReason, lastDraw, prevDraw };
}
export function scoreNumbers(sorted: DrawRecord[]): ScoredNumber[] {
  const total = sorted.length;
  const lastDraw = sorted.at(-1)?.numbers || [];
  const lastSet = new Set(lastDraw);
  const last5 = sorted.slice(-5);
  const last8 = sorted.slice(-8);
  const last10 = sorted.slice(-10);
  const last15 = sorted.slice(-15);

  const lastRowCounts = Array.of(0, 0, 0, 0, 0);
  const lastColCounts = Array.of(0, 0, 0, 0, 0);
  for (const n of lastDraw) {
    lastRowCounts[getRow(n)]++;
    lastColCounts[getCol(n)]++;
  }

  const absenceMap = new Map<number, number>();
  for (let num = 1; num <= 25; num++) {
    let abs = 0;
    for (let i = total - 1; i >= 0; i--) {
      if (sorted.at(i)!.numbers.includes(num)) break;
      abs++;
    }
    absenceMap.set(num, abs);
  }

  const scores: ScoredNumber[] = [];
  for (let num = 1; num <= 25; num++) {
    const f5 = last5.filter((d) => d.numbers.includes(num)).length / Math.max(1, last5.length);
    const f10 = last10.filter((d) => d.numbers.includes(num)).length / Math.max(1, last10.length);
    const f15 = last15.filter((d) => d.numbers.includes(num)).length / Math.max(1, last15.length);
    const weightedFreq = (f5 * 3.0 + f10 * 2.0 + f15 * 1.0) / 6.0;

    const rhythm8 = last8.filter((d) => d.numbers.includes(num)).length;
    const absence = absenceMap.get(num) || 0;

    let streak = 0;
    for (let i = total - 1; i >= 0; i--) {
      if (!sorted.at(i)!.numbers.includes(num)) break;
      streak++;
    }

    let delayBonus = 0;
    if (absence === 2) delayBonus = 0.2;
    else if (absence === 3) delayBonus = 0.26;
    else if (absence === 1) delayBonus = 0.06;
    else if (absence >= 5) delayBonus = -0.14;

    if (absence > 0) {
      const leftAbsent = num > 1 && (absenceMap.get(num - 1) || 0) > 0;
      const rightAbsent = num < 25 && (absenceMap.get(num + 1) || 0) > 0;
      if (leftAbsent || rightAbsent) delayBonus += 0.06;
    }

    let geomBonus = 0;
    const rCnt = lastRowCounts[getRow(num)];
    const cCnt = lastColCounts[getCol(num)];
    if (rCnt <= 1) geomBonus += 0.05;
    else if (rCnt >= 4) geomBonus -= 0.05;
    if (cCnt <= 1) geomBonus += 0.05;
    else if (cCnt >= 4) geomBonus -= 0.05;

    const exhaustedBlocked = rhythm8 >= 7 || streak >= 6;
    const exhaustPenalty = exhaustedBlocked ? -0.22 : 0;

    const score = Number((weightedFreq + delayBonus + geomBonus + exhaustPenalty).toFixed(4));
    scores.push({
      num,
      score,
      absence,
      rhythm8,
      streak,
      exhaustedBlocked,
      wasPresent: lastSet.has(num),
    });
  }

  scores.sort((a, b) => b.score - a.score || a.num - b.num);
  return scores;
}

export function buildStratifiedMatrix(
  lastDraw: DrawRecord,
  scores: ScoredNumber[],
  targetSize: number,
  cutP: number,
  cutA: number
) {
  let safeCutP = cutP;
  let safeCutA = cutA;
  if (targetSize === 19 && safeCutP + safeCutA !== 6) {
    safeCutP = 2;
    safeCutA = 4;
  } else if (targetSize === 18 && safeCutP + safeCutA !== 7) {
    safeCutP = 3;
    safeCutA = 4;
  }

  const lastSet = new Set(lastDraw.numbers);
  const groupP = scores.filter((s) => lastSet.has(s.num));
  const groupA = scores.filter((s) => !lastSet.has(s.num));

  const keepP = groupP.slice(0, Math.max(0, groupP.length - safeCutP));
  const dropP = groupP.slice(Math.max(0, groupP.length - safeCutP));
  const keepA = groupA.slice(0, Math.max(0, groupA.length - safeCutA));
  const dropA = groupA.slice(Math.max(0, groupA.length - safeCutA));

  const matItems = [...keepP, ...keepA].sort((a, b) => b.score - a.score || a.num - b.num);
  const excItems = [...dropP, ...dropA].sort((a, b) => b.score - a.score || a.num - b.num);

  let guard = 0;
  while (guard < 25) {
    guard++;
    const rowCounts = Array.of(0, 0, 0, 0, 0);
    const presentCutByRow = Array.of(0, 0, 0, 0, 0);
    for (const item of matItems) rowCounts[getRow(item.num)]++;
    for (const item of excItems) {
      if (item.wasPresent) presentCutByRow[getRow(item.num)]++;
    }

    const overCutRow = presentCutByRow.findIndex((c) => c >= 3);
    const deficientRow =
      overCutRow !== -1 ? overCutRow : rowCounts.findIndex((c) => c <= 2);
    if (deficientRow === -1) break;

    const promoteIdx = excItems.findIndex(
      (item) =>
        getRow(item.num) === deficientRow &&
        (overCutRow === -1 || item.wasPresent)
    );
    if (promoteIdx === -1) break;

    const candidatePromote = excItems.at(promoteIdx)!;
    let demoteIdx = -1;

    for (let i = matItems.length - 1; i >= 0; i--) {
      const m = matItems.at(i)!;
      const rM = getRow(m.num);
      const safeRow = overCutRow !== -1 ? presentCutByRow[rM] <= 1 : rowCounts[rM] >= 4;
      if (safeRow && m.wasPresent === candidatePromote.wasPresent) {
        demoteIdx = i;
        break;
      }
    }
    if (demoteIdx === -1) break;

    const promoted = excItems.splice(promoteIdx, 1).at(0)!;
    const demoted = matItems.splice(demoteIdx, 1).at(0)!;
    matItems.push(promoted);
    excItems.push(demoted);

    matItems.sort((a, b) => b.score - a.score || a.num - b.num);
    excItems.sort((a, b) => b.score - a.score || a.num - b.num);
  }

  const matrix = matItems.map((i) => i.num);
  const excluded = excItems.map((i) => i.num);
  const leaderCount = targetSize === 17 ? 8 : 9;
  const leaders = matrix.slice(0, leaderCount);
  const satellites = matrix.slice(leaderCount);
  const eiNumbers = [...excItems]
    .sort((a, b) => Number(b.wasPresent) - Number(a.wasPresent) || b.score - a.score)
    .slice(0, 2)
    .map((i) => i.num);

  return { matrix, leaders, satellites, excluded, eiNumbers, matItems, excItems };
}
export function applyMirrorShield(
  tickets: number[][],
  matrix: number[],
  excluded: number[],
  fixedNumbers: number[],
  ratio: number
): { tickets: number[][]; mirrorCardIndices: number[] } {
  if (tickets.length === 0 || excluded.length < 2) {
    return { tickets, mirrorCardIndices: [] };
  }
  const mirrorCount = Math.max(1, Math.floor(tickets.length * ratio));
  const startIdx = Math.max(0, tickets.length - mirrorCount);
  const fixedSet = new Set(fixedNumbers);
  const scoreRank = new Map<number, number>();
  matrix.forEach((n, idx) => scoreRank.set(n, idx));

  const ei1 = excluded.at(0)!;
  const ei2 = excluded.at(1)!;
  const result = tickets.map((t) => [...t]);
  const mirrorCardIndices: number[] = [];

  for (let i = startIdx; i < result.length; i++) {
    const card = result.at(i)!;
    const removable = card
      .filter((n) => !fixedSet.has(n) && n !== ei1 && n !== ei2)
      .sort((a, b) => (scoreRank.get(b) ?? 0) - (scoreRank.get(a) ?? 0));

    if (removable.length < 2) continue;
    const dropA = removable.at(0)!;
    const dropB = removable.at(1)!;
    const nextCard = card
      .filter((n) => n !== dropA && n !== dropB)
      .concat(Array.of(ei1, ei2))
      .sort((a, b) => a - b);

    const uniqueNext = Array.from(new Set(nextCard));
    if (uniqueNext.length !== 15) continue;

    const others = result.filter((_, idx) => idx !== i);
    const hammingOk = others.every((ex) => getHammingDistance(uniqueNext, ex) >= 3);
    if (passesElasticFilter(uniqueNext) && hammingOk) {
      result[i] = uniqueNext;
      mirrorCardIndices.push(i);
    }
  }

  return { tickets: result, mirrorCardIndices };
}

export function expandTicketSize(
  tickets: number[][],
  matrix: number[],
  excluded: number[],
  ticketSize: number
): number[][] {
  if (ticketSize <= 15) return tickets;
  const pool = [...matrix];
  for (const e of excluded) {
    if (pool.length >= Math.max(ticketSize, matrix.length)) break;
    if (!pool.includes(e)) pool.push(e);
  }
  for (let n = 1; n <= 25 && pool.length < ticketSize; n++) {
    if (!pool.includes(n)) pool.push(n);
  }

  return tickets.map((card) => {
    const set = new Set(card);
    while (set.size < ticketSize) {
      const oddNow = Array.from(set).filter((x) => x % 2 !== 0).length;
      const wantOdd = oddNow <= Math.floor(set.size / 2);
      const rowCounts = Array.of(0, 0, 0, 0, 0);
      for (const x of set) rowCounts[getRow(x)]++;

      let bestCandidate = -1;
      let bestScore = -999;

      for (let idx = 0; idx < pool.length; idx++) {
        const cand = pool.at(idx)!;
        if (set.has(cand)) continue;
        const isOdd = cand % 2 !== 0;
        const parityBonus = isOdd === wantOdd ? 2.5 : 0;
        const rowBonus = rowCounts[getRow(cand)] <= 2 ? 2.0 : rowCounts[getRow(cand)] === 3 ? 0.8 : -1.0;
        const rankBonus = (pool.length - idx) * 0.15;
        const total = parityBonus + rowBonus + rankBonus;
        if (total > bestScore) {
          bestScore = total;
          bestCandidate = cand;
        }
      }

      if (bestCandidate === -1) break;
      set.add(bestCandidate);
    }
    return Array.from(set).sort((a, b) => a - b);
  });
}
export function evaluateLotQuality(
  tickets: number[][],
  matrix: number[],
  excluded: number[],
  fixedNumbers: number[],
  lastDraw: DrawRecord,
  scores?: ScoredNumber[]
): LotQualityReport {
  let score = 10.0;
  const warnings: string[] = [];
  if (tickets.length === 0) return { score: 0, warnings: ['Nenhum bilhete gerado.'] };

  if (tickets.length >= 6) {
    const asymCount = tickets.filter((t) => {
      const odd = t.slice(0, 15).filter((n) => n % 2 !== 0).length;
      return odd === 9 || odd === 6;
    }).length;
    if (asymCount === 0) {
      score -= 1.5;
      warnings.push('0% dos bilhetes possuem assimetria 9I/6P ou 6I/9P.');
    }
  }

  const fixedSet = new Set(fixedNumbers);
  const maxAllowedVar = tickets.length >= 4 ? Math.max(2, Math.floor(0.8 * tickets.length)) : tickets.length;
  if (tickets.length >= 4) {
    const freq = new Map<number, number>();
    for (const t of tickets) {
      for (const n of t) {
        if (!fixedSet.has(n)) {
          freq.set(n, (freq.get(n) || 0) + 1);
        }
      }
    }
    const overCapped = Array.from(freq.entries()).filter(([, c]) => c > maxAllowedVar);
    if (overCapped.length > 0) {
      score -= 1.5;
      warnings.push('Variável não-fixa ultrapassou o teto de 80% do lote.');
    }
  }

  if (fixedNumbers.length === 1) {
    score -= 1.5;
    warnings.push('Fixa única isolada detectada.');
  }

  if (scores && fixedNumbers.length > 0) {
    const sMap = new Map<number, ScoredNumber>(scores.map((s) => [s.num, s]));
    const coldFixed = fixedNumbers.filter((f) => (sMap.get(f)?.absence || 0) >= 3);
    if (coldFixed.length > 0) {
      score -= 1.5;
      warnings.push(`Fixa(s) com jejum >= 3 jogos: ${coldFixed.join(', ')}.`);
    }
  }

  let hammingCollision = false;
  for (let i = 0; i < tickets.length - 1 && !hammingCollision; i++) {
    for (let j = i + 1; j < tickets.length; j++) {
      if (getHammingDistance(tickets.at(i)!, tickets.at(j)!) < 3) {
        hammingCollision = true;
        break;
      }
    }
  }
  if (hammingCollision) {
    score -= 1.5;
    warnings.push('Colisão Hamming < 3 detectada entre bilhetes.');
  }

  if (tickets.length >= 8 && excluded.length >= 1) {
    const excSet = new Set(excluded);
    const tail = tickets.slice(-2);
    const bothHaveEdge = tail.every((t) => t.some((n) => excSet.has(n)));
    if (!bothHaveEdge) {
      score -= 1.0;
      warnings.push('Os 2 bilhetes finais devem conter contenção de borda (eiNumbers).');
    }
  }

  const lastSet = new Set(lastDraw.numbers);
  const presInMat = matrix.filter((n) => lastSet.has(n)).length;
  if (matrix.length === 19 && presInMat !== 14 && presInMat !== 13) {
    score -= 0.5;
    warnings.push(`Matriz 19 fora da proporção 14P+5A / 13P+6A (${presInMat}P).`);
  }

  return {
    score: Number(Math.max(0, score).toFixed(1)),
    warnings,
  };
}

export function detectConsecutiveMatrixMisses(sorted: DrawRecord[]): number {
  if (sorted.length < 5) return 0;
  let misses = 0;
  for (let offset = 0; offset < 2; offset++) {
    const targetIdx = sorted.length - 1 - offset;
    if (targetIdx < 3) break;
    const past = sorted.slice(0, targetIdx);
    const actualSet = new Set(sorted.at(targetIdx)!.numbers);
    const { regime, lastDraw } = analyzeRegime(past);
    const scores = scoreNumbers(past);
    const mat =
      regime === 'CACA'
        ? buildStratifiedMatrix(lastDraw, scores, 19, 1, 5).matrix
        : buildStratifiedMatrix(lastDraw, scores, 19, 2, 4).matrix;
    const hits = mat.filter((n) => actualSet.has(n)).length;
    if (hits < 11) misses++;
    else break;
  }
  return misses;
}
export function calculateEntrySelectivity(
  regime: 'CACA' | 'CRUZEIRO',
  bankrollSensor: EngineAnalysisResult['bankrollSensor'],
  avgRep2: number,
  params?: EngineParams,
  autoMisses = 0
): EntryAdvisory {
  const prize = Number(params?.estimatedPrize || 0);
  const tier: 'REGULAR' | 'ACCUMULATED' | 'SPECIAL' =
    prize >= 50_000_000
      ? 'SPECIAL'
      : prize >= 4_000_000
      ? 'ACCUMULATED'
      : params?.jackpotTier || 'REGULAR';

  const misses =
    typeof params?.consecutiveMatrixMisses === 'number'
      ? params.consecutiveMatrixMisses
      : autoMisses;

  let base: EntryAdvisory;
  if (regime === 'CRUZEIRO' && tier === 'REGULAR') {
    base = {
      opportunityIndex: 22,
      baseRtpPercent: 36.2,
      totalEvPercent: 54.0,
      recommendedMode: 'NONE',
      recommendedTickets: { min: 0, max: 5 },
      statusLevel: 'STOP',
      headline: '🛑 NÃO JOGAR (MODO OBSERVAÇÃO)',
      actionMessage:
        'Mercado em dispersão (Cruzeiro) e prêmio base. Não aposte agora ou limite-se a no máximo 5 bilhetes no 4.1 Puro para manter presença.',
    };
  } else if (regime === 'CRUZEIRO') {
    base = {
      opportunityIndex: tier === 'SPECIAL' ? 65 : 48,
      baseRtpPercent: 38.5,
      totalEvPercent: tier === 'SPECIAL' ? 145.0 : 89.0,
      recommendedMode: 'v4_1_pure',
      recommendedTickets: { min: 5, max: 8 },
      statusLevel: 'CAUTION',
      headline: '⚠️ MÃO REDUZIDA (CAUTELA)',
      actionMessage:
        'Pote inflado, mas globo em renovação ampla (Cruzeiro). Jogue entre 5 e 8 bilhetes exclusivamente no 4.1 Puro (0 fixas) para evitar quebra de fixas.',
    };
  } else if (bankrollSensor.signal === 'YELLOW' && tier === 'REGULAR') {
    base = {
      opportunityIndex: 64,
      baseRtpPercent: 64.0,
      totalEvPercent: 91.5,
      recommendedMode: 'v4_1_elastic_full',
      recommendedTickets: { min: 6, max: 10 },
      statusLevel: 'MODERATE',
      headline: '🟡 ENTRADA MODERADA (TRANSIÇÃO CAÇA)',
      actionMessage:
        'Primeira rodada entrando em compressão. Opere entre 6 e 10 bilhetes no Elástico Full aguardando confirmação do Sinal Verde.',
    };
  } else if (bankrollSensor.signal === 'YELLOW') {
    base = {
      opportunityIndex: 82,
      baseRtpPercent: 71.5,
      totalEvPercent: 134.0,
      recommendedMode: 'v4_1_elastic_full',
      recommendedTickets: { min: 10, max: 12 },
      statusLevel: 'STRONG',
      headline: '🔥 OPORTUNIDADE FORTE (+EV)',
      actionMessage:
        'Compressão iniciando com prêmio acumulado. Entre com 10 bilhetes no Elástico Full ou 12 bilhetes no Sniper15.',
    };
  } else if (tier === 'REGULAR') {
    base = {
      opportunityIndex: 78,
      baseRtpPercent: 68.4,
      totalEvPercent: 97.4,
      recommendedMode: 'sniper_15',
      recommendedTickets: { min: 10, max: 12 },
      statusLevel: 'GO',
      headline: '🟢 CENÁRIO CONFIRMADO (SINAL VERDE)',
      actionMessage:
        'Alta compressão confirmada no globo. Cenário ideal para rodar o lote padrão completo: 10 bilhetes no Elástico Full ou 12 no Sniper15.',
    };
  } else {
    base = {
      opportunityIndex: Math.min(99, Math.round(92 + (avgRep2 - 9.0) * 3)),
      baseRtpPercent: 83.7,
      totalEvPercent: tier === 'SPECIAL' ? 210.0 : 152.2,
      recommendedMode: 'sniper_15',
      recommendedTickets: { min: 12, max: 24 },
      statusLevel: 'MAX_ATTACK',
      headline: '🚀 ESTÁ TOP — VAI COM TUDO (CARGA MÁXIMA +EV)',
      actionMessage:
        'Convergência máxima: globo em alta compressão + prêmio acumulado. Acione volume máximo (12 bilhetes no Sniper15 + 10 no Elástico Full).',
    };
  }

  if (misses >= 2) {
    return {
      ...base,
      opportunityIndex: Math.max(10, base.opportunityIndex - 25),
      recommendedMode: 'v4_1_pure',
      recommendedTickets: { min: 0, max: 5 },
      statusLevel: 'SHIELD',
      headline: '🛡️ ESCUDO DEFENSIVO ATIVO (PROTEÇÃO DE BANCA)',
      actionMessage:
        'Anomalia de variância detectada (< 11 pts na matriz por 2+ concursos). Reduza a aposta pela metade (máx. 5 bilhetes no 4.1 Puro) até o globo estabilizar.',
    };
  }

  return base;
}
