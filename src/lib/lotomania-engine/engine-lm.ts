import {
  classifyRegimeLM,
  computeMetricsLM,
  DrawLM,
  mulberry32,
  NumberMetricLM,
} from './core-lm';

export type TicketTagLM =
  | 'HIPOTESE-A-INERCIA'
  | 'HIPOTESE-B-REVERSAO'
  | 'OVERDRIVE-SUPERNOVA'
  | 'ESPELHO-VACUO';

export interface EngineOptionsLM {
  k: number;
  baseSeed: number;
  userId: string;
  clickEpoch: number;
  blockedKeys?: Set<string>;
}

export interface EngineOutputLM {
  tickets: number[][];
  tags: TicketTagLM[];
  mirrorIndices: number[];
  poolUsed: number[];
  anchorsUsed: number[];
}

function hashStringSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function weightedSampleWithoutReplacement(
  candidates: NumberMetricLM[],
  count: number,
  rng: () => number,
  hypothesisBias: 'INERCIA' | 'REVERSAO' | 'SUPERNOVA'
): number[] {
  const pool = candidates.map((m, idx) => {
    // Peso base fortemente ancorado no ranking estatístico (força preservada)
    const rankWeight = Math.max(0.15, 1.35 - idx * 0.015);
    let biasMult = 1.0;

    if (hypothesisBias === 'INERCIA') {
      if (m.leaderImmune || m.freq4 >= 2) biasMult = 1.35;
      else if (m.jejum >= 3) biasMult = 0.78;
    } else if (hypothesisBias === 'REVERSAO') {
      if (m.zeroRowColRebound || (!m.wasPresent && m.jejum >= 1)) biasMult = 1.38;
      else if (m.streak >= 2) biasMult = 0.72;
    } else {
      // SUPERNOVA: concentração máxima nos setores 2x5 e linhas/colunas zeradas
      if (m.zeroRowColRebound || m.leaderImmune) biasMult = 1.45;
    }

    return {
      num: m.num,
      weight: Math.max(0.05, (m.score + 0.35) * rankWeight * biasMult),
    };
  });

  const picked: number[] = [];
  while (picked.length < count && pool.length > 0) {
    let totalW = 0;
    for (const item of pool) totalW += item.weight;

    let r = rng() * totalW;
    let chosenIdx = 0;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) {
        chosenIdx = i;
        break;
      }
    }

    picked.push(pool[chosenIdx].num);
    pool.splice(chosenIdx, 1);
  }

  return picked;
}

function balanceTicketConstraints(
  selected: number[],
  allMetricsByNum: Map<number, NumberMetricLM>,
  rng: () => number
): number[] {
  const set = new Set(selected);

  // Garante distribuição saudável de pares/ímpares (entre 21 e 29 pares)
  let evens = [...set].filter((n) => n % 2 === 0).length;
  let guard = 0;

  while ((evens < 21 || evens > 29) && guard < 30) {
    guard++;
    const needMoreEvens = evens < 21;
    const removable = [...set].filter((n) => (n % 2 === 0) !== needMoreEvens);
    const addable = Array.from({ length: 100 }, (_, n) => n).filter(
      (n) => !set.has(n) && (n % 2 === 0) === needMoreEvens
    );

    if (removable.length === 0 || addable.length === 0) break;

    removable.sort(
      (a, b) =>
        (allMetricsByNum.get(a)?.score ?? 0) - (allMetricsByNum.get(b)?.score ?? 0)
    );
    addable.sort(
      (a, b) =>
        (allMetricsByNum.get(b)?.score ?? 0) - (allMetricsByNum.get(a)?.score ?? 0)
    );

    const remCandidate = removable[Math.floor(rng() * Math.min(4, removable.length))];
    const addCandidate = addable[Math.floor(rng() * Math.min(6, addable.length))];

    set.delete(remCandidate);
    set.add(addCandidate);
    evens = [...set].filter((n) => n % 2 === 0).length;
  }

  return [...set].sort((a, b) => a - b);
}

function hammingDistanceLM(a: number[], b: number[]): number {
  const setB = new Set(b);
  let common = 0;
  for (const n of a) {
    if (setB.has(n)) common++;
  }
  return 50 - common;
}

export function generateLotomaniaTickets(
  drawsDesc: DrawLM[],
  targetConcurso: number,
  options: EngineOptionsLM
): EngineOutputLM {
  const config = classifyRegimeLM(drawsDesc);
  const rankedMetrics = computeMetricsLM(drawsDesc, config);
  const metricsByNum = new Map<number, NumberMetricLM>(
    rankedMetrics.map((m) => [m.num, m])
  );

  // Semente combinada por usuário, concurso alvo e clique (rotação ativa garantida)
  const combinedSeed =
    (options.baseSeed ^
      hashStringSeed(`${options.userId}:${targetConcurso}`) ^
      Math.imul(options.clickEpoch + 1, 2654435761)) >>>
    0;
  const rng = mulberry32(combinedSeed);

  // Pool Elite da Malha Fina 2x5 (Top 64..70 dezenas ranqueadas pelo motor)
  const elitePoolSize = Math.min(74, Math.max(62, config.matrixSize));
  const elitePool = rankedMetrics.slice(0, elitePoolSize);

  // Rotação ativa das âncoras: mantém o núcleo forte e alterna 2 âncoras de borda a cada clique
  const coreAnchorsCount = Math.max(2, config.anchorCount - 2);
  const coreAnchors = elitePool.slice(0, coreAnchorsCount).map((m) => m.num);
  const rotatingCandidates = elitePool.slice(coreAnchorsCount, coreAnchorsCount + 10);
  const rotatedExtra = weightedSampleWithoutReplacement(
    rotatingCandidates,
    Math.max(0, config.anchorCount - coreAnchorsCount),
    rng,
    'INERCIA'
  );
  const anchorsUsed = Array.from(new Set([...coreAnchors, ...rotatedExtra])).sort(
    (a, b) => a - b
  );

  const tickets: number[][] = [];
  const tags: TicketTagLM[] = [];
  const mirrorIndices: number[] = [];
  const seenKeys = new Set<string>(options.blockedKeys ?? []);

  const targetCount = Math.max(1, Math.min(50, options.k));
  const rowLast = Array(10).fill(0);
  const colLast = Array(10).fill(0);
  for (const n of drawsDesc[0].dezenas) {
    rowLast[Math.floor(n / 10)]++;
    colLast[n % 10]++;
  }
  const zeroLines =
    rowLast.filter((c) => c === 0).length + colLast.filter((c) => c === 0).length;
  const isSupernova = config.stars === 5 && zeroLines >= 3;

  let attempts = 0;
  const maxAttempts = targetCount * 45;

  while (tickets.length < targetCount && attempts < maxAttempts) {
    attempts++;
    const idx = tickets.length;

    let tag: TicketTagLM = 'HIPOTESE-A-INERCIA';
    let bias: 'INERCIA' | 'REVERSAO' | 'SUPERNOVA' = 'INERCIA';

    if (isSupernova && idx % 3 === 0) {
      tag = 'OVERDRIVE-SUPERNOVA';
      bias = 'SUPERNOVA';
    } else if (idx % 2 === 1) {
      tag = 'HIPOTESE-B-REVERSAO';
      bias = 'REVERSAO';
    }

    // Cada bilhete usa parte das âncoras rotacionadas + amostragem ponderada do pool elite
    const activeAnchors =
      bias === 'REVERSAO'
        ? anchorsUsed.slice(0, Math.max(2, Math.floor(anchorsUsed.length / 2)))
        : anchorsUsed;

    const anchorSet = new Set(activeAnchors);
    const remainingPool = elitePool.filter((m) => !anchorSet.has(m.num));
    const sampledRest = weightedSampleWithoutReplacement(
      remainingPool,
      50 - activeAnchors.length,
      rng,
      bias
    );

    const balanced = balanceTicketConstraints(
      [...activeAnchors, ...sampledRest],
      metricsByNum,
      rng
    );

    const key = balanced.join('-');
    if (seenKeys.has(key)) continue;

    // Garante diversidade mínima entre cartões do mesmo lote (Hamming >= 8)
    const tooSimilar = tickets.some((prev) => hammingDistanceLM(prev, balanced) < 8);
    if (tooSimilar && attempts < maxAttempts * 0.75) continue;

    seenKeys.add(key);
    tickets.push(balanced);
    tags.push(tag);
  }

  return {
    tickets,
    tags,
    mirrorIndices,
    poolUsed: elitePool.map((m) => m.num),
    anchorsUsed,
  };
}
