export type RegimeLM =
  | 'RESSACA-LM'
  | 'REBOTE-LM'
  | 'CAÇA-INÉRCIA-LM'
  | 'CRUZEIRO-PROFUNDO-LM'
  | 'CRUZEIRO-NEUTRO-LM';

export interface DrawLM {
  concurso: number;
  data: string;
  dezenas: number[];
}

export interface NumberMetricLM {
  num: number;
  row: number;
  col: number;
  quad: number;
  sector2x5: number;
  cell2x2: number;
  ending: number;
  isBorder: boolean;
  wasPresent: boolean;
  streak: number;
  jejum: number;
  freq4: number;
  freq8: number;
  freq15: number;
  freq30: number;
  leaderImmune: boolean;
  zeroRowColRebound: boolean;
  isLeaderNeighbor: boolean;
  score: number;
}

export interface RegimeConfigLM {
  regime: RegimeLM;
  stars: 1 | 2 | 3 | 4 | 5;
  shouldPlayConservative: boolean;
  weights: [number, number, number, number];
  matrixSize: number;
  anchorCount: number;
  mirrorCount: number;
  lastRep: number;
  prevRep: number;
  avgRep2: number;
}

const BORDER_SET_LM = new Set<number>([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99,
  10, 20, 30, 40, 50, 60, 70, 80, 19, 29, 39, 49, 59, 69, 79, 89,
]);

export const isBorderLM = (n: number): boolean => BORDER_SET_LM.has(n);
export const getQuadLM = (n: number): number =>
  (Math.floor(n / 10) < 5 ? 0 : 2) + (n % 10 < 5 ? 0 : 1);
export const getSector2x5LM = (n: number): number =>
  Math.floor(n / 10) * 2 + (n % 10 < 5 ? 0 : 1);
export const getCell2x2LM = (n: number): number =>
  Math.floor(Math.floor(n / 10) / 2) * 5 + Math.floor((n % 10) / 2);

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function classifyRegimeLM(drawsDesc: DrawLM[]): RegimeConfigLM {
  const s0 = new Set(drawsDesc[0].dezenas);
  const s1 = new Set(drawsDesc[1].dezenas);
  const s2 = new Set(drawsDesc[2].dezenas);
  const lastRep = [...s0].filter((n) => s1.has(n)).length;
  const prevRep = [...s1].filter((n) => s2.has(n)).length;
  const avgRep2 = (lastRep + prevRep) / 2;

  if (lastRep >= 6 || avgRep2 >= 5.5) {
    const isGold = lastRep >= 7 || avgRep2 >= 6.0;
    return {
      regime: 'RESSACA-LM',
      stars: isGold ? 5 : 4,
      shouldPlayConservative: true,
      weights: [0.20, 0.30, 0.30, 0.20],
      matrixSize: 66,
      anchorCount: 4,
      mirrorCount: 2,
      lastRep,
      prevRep,
      avgRep2,
    };
  }
  if (lastRep <= 2 || avgRep2 <= 2.5) {
    const isGold = lastRep <= 1 || avgRep2 <= 2.0;
    return {
      regime: 'REBOTE-LM',
      stars: isGold ? 5 : 4,
      shouldPlayConservative: true,
      weights: [0.40, 0.30, 0.20, 0.10],
      matrixSize: 64,
      anchorCount: 6,
      mirrorCount: 0,
      lastRep,
      prevRep,
      avgRep2,
    };
  }
  if (avgRep2 >= 4.5 && lastRep >= 4 && lastRep <= 5) {
    const isGold = avgRep2 >= 5.0;
    return {
      regime: 'CAÇA-INÉRCIA-LM',
      stars: isGold ? 5 : 3,
      shouldPlayConservative: isGold,
      weights: [0.35, 0.30, 0.20, 0.15],
      matrixSize: 64,
      anchorCount: 6,
      mirrorCount: 0,
      lastRep,
      prevRep,
      avgRep2,
    };
  }
  if (avgRep2 > 2.5 && avgRep2 <= 3.0 && lastRep >= 3) {
    return {
      regime: 'CRUZEIRO-PROFUNDO-LM',
      stars: 2,
      shouldPlayConservative: false,
      weights: [0.35, 0.30, 0.20, 0.15],
      matrixSize: 68,
      anchorCount: 4,
      mirrorCount: 0,
      lastRep,
      prevRep,
      avgRep2,
    };
  }
  return {
    regime: 'CRUZEIRO-NEUTRO-LM',
    stars: 1,
    shouldPlayConservative: false,
    weights: [0.25, 0.25, 0.25, 0.25],
    matrixSize: 70,
    anchorCount: 0,
    mirrorCount: 1,
    lastRep,
    prevRep,
    avgRep2,
  };
}

export function computeMetricsLM(
  drawsDesc: DrawLM[],
  config: RegimeConfigLM
): NumberMetricLM[] {
  const [w4, w8, w15, w30] = config.weights;
  const lastDraw = new Set(drawsDesc[0].dezenas);

  const rowLast = Array(10).fill(0);
  const colLast = Array(10).fill(0);
  const secLast = Array(20).fill(0);
  const secPrev = Array(20).fill(0);
  const cellEmptyStreak = Array(25).fill(0);

  for (const n of drawsDesc[0].dezenas) {
    rowLast[Math.floor(n / 10)]++;
    colLast[n % 10]++;
    secLast[getSector2x5LM(n)]++;
  }
  for (const n of drawsDesc[1].dezenas) {
    secPrev[getSector2x5LM(n)]++;
  }
  for (let c = 0; c < 25; c++) {
    for (let i = 0; i < 6 && i < drawsDesc.length; i++) {
      if (drawsDesc[i].dezenas.some((n) => getCell2x2LM(n) === c)) break;
      cellEmptyStreak[c]++;
    }
  }

  const rowFreq4 = Array(10).fill(0);
  const colFreq4 = Array(10).fill(0);
  const metrics: NumberMetricLM[] = [];
  const leadersSet = new Set<number>();

  for (let num = 0; num < 100; num++) {
    const row = Math.floor(num / 10);
    const col = num % 10;
    const sec = getSector2x5LM(num);
    const cell = getCell2x2LM(num);
    let f4 = 0,
      f8 = 0,
      f15 = 0,
      f30 = 0;

    for (let i = 0; i < 30 && i < drawsDesc.length; i++) {
      if (drawsDesc[i].dezenas.includes(num)) {
        if (i < 4) f4++;
        if (i < 8) f8++;
        if (i < 15) f15++;
        f30++;
      }
    }

    rowFreq4[row] += f4;
    colFreq4[col] += f4;

    const wasPresent = lastDraw.has(num);
    let streak = 0,
      jejum = 0;
    if (wasPresent) {
      for (let i = 0; i < drawsDesc.length; i++) {
        if (drawsDesc[i].dezenas.includes(num)) streak++;
        else break;
      }
    } else {
      for (let i = 0; i < drawsDesc.length; i++) {
        if (!drawsDesc[i].dezenas.includes(num)) jejum++;
        else break;
      }
    }

    const leaderImmune = wasPresent && f15 >= 5;
    if (leaderImmune) leadersSet.add(num);
    const zeroRowColRebound = rowLast[row] === 0 || colLast[col] === 0;

    let score =
      (f4 / 4) * w4 + (f8 / 8) * w8 + (f15 / 15) * w15 + (f30 / 30) * w30;
    if (leaderImmune) score += 0.06;
    if (zeroRowColRebound) score += 0.12;
    if (!wasPresent && jejum === 1 && f30 >= 7) score += 0.10;
    if (streak >= 3) score -= 0.14;

    if (secLast[sec] === 0 && secPrev[sec] === 0) score += 0.10;
    if (secLast[sec] >= 3 && !leaderImmune) score -= 0.12;
    if (cellEmptyStreak[cell] >= 3 && f30 >= 6) score += 0.08;

    metrics.push({
      num,
      row,
      col,
      quad: getQuadLM(num),
      sector2x5: sec,
      cell2x2: cell,
      ending: num % 10,
      isBorder: isBorderLM(num),
      wasPresent,
      streak,
      jejum,
      freq4: f4,
      freq8: f8,
      freq15: f15,
      freq30: f30,
      leaderImmune,
      zeroRowColRebound,
      isLeaderNeighbor: false,
      score,
    });
  }

  const deadRow = rowFreq4.indexOf(Math.min(...rowFreq4));
  const deadCol = colFreq4.indexOf(Math.min(...colFreq4));

  for (const m of metrics) {
    if (leadersSet.has(m.num - 1) || leadersSet.has(m.num + 1)) {
      m.isLeaderNeighbor = true;
    }
    if (
      !m.leaderImmune &&
      !m.zeroRowColRebound &&
      (m.row === deadRow || m.col === deadCol)
    ) {
      m.score -= 0.16;
    }
  }

  return metrics.sort((a, b) => b.score - a.score || a.num - b.num);
}
