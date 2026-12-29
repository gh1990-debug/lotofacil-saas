import { getMaxConsecutive } from './anomaly-mutator';
import {
  CENTRAL_CROSS_SET,
  CORNER_SETS,
  createMulberry32,
  DIAGONAL_D1_SET,
  DIAGONAL_D2_SET,
  FIBONACCI_SPIRAL_SET,
  FRAME_SET,
  getCol,
  getCornerIndex,
  getRow,
  hashSeed,
} from './core';
import { HistoricalDraw } from './types';

export type SignalColorV67 = 'VERDE' | 'AMARELO' | 'LARANJA' | 'VERMELHO';
export type EngineV67Type = 'SNIPER15' | 'ELASTICO' | 'PURO';

export interface SignalUxCopyItem {
  badge: string;
  headline: string;
  description: string;
  bankrollAdvice: string;
  allowDefaultGeneration: boolean;
}

export const SIGNAL_UX_COPY_V67: Record<SignalColorV67, SignalUxCopyItem> = {
  VERDE: {
    badge: 'SINAL VERDE • ALTA ASSIMETRIA',
    headline: 'Cenário Favorável para Ataque Máximo',
    description:
      'O mercado apresenta forte continuidade ou ponto claro de rebote com líderes estáveis no topo do ranking. A engine SNIPER15 v6.7 está ativa com foco em conversão de 13, 14 e 15 pontos.',
    bankrollAdvice: 'Recomendação de Banca: Jogar 10 bilhetes (R$ 35,00).',
    allowDefaultGeneration: true,
  },
  AMARELO: {
    badge: 'SINAL AMARELO • PROTEÇÃO DE RESSACA',
    headline: 'Quebra de Sequência em Curso — Modo Blindagem Ativo',
    description:
      'O último sorteio apresentou alta repetição ou anomalia de soma/paridade. O sistema transferiu automaticamente a operação para a engine ELÁSTICO v6.7 com polarização de ímpares e cobertura de dezenas em jejum.',
    bankrollAdvice: 'Recomendação de Banca: Jogar 8 a 10 bilhetes (R$ 28,00 a R$ 35,00).',
    allowDefaultGeneration: true,
  },
  LARANJA: {
    badge: 'SINAL LARANJA • MATRIZ 20 GRADE 3-3-3-3-3',
    headline: 'Mercado Lateral — Operação Cirúrgica de Alta Recorrência',
    description:
      'Concurso com achatamento do topo do ranking. Ativamos o Motor Puro v6.8.1 sobre a Matriz 20 Imune (Grade 3-3-3-3-3 + Rebote de Ciclo + Proteção Anti-Buraco) com dispersão máxima entre bilhetes.',
    bankrollAdvice: 'Recomendação de Banca: Jogar 3 bilhetes (R$ 10,50).',
    allowDefaultGeneration: true,
  },
  VERMELHO: {
    badge: 'SINAL VERMELHO • PAUSA TÁTICA RECOMENDADA',
    headline: 'Alta Entropia — Proteja seu Caixa ou Jogue no Modo Mínimo',
    description:
      'Concurso sem tendência direcional. A recomendação oficial para preservar seu capital de giro para os dias de Sinal Verde e Amarelo é pular este concurso (0 bilhetes). Caso queira participar hoje, utilize o Motor Puro v6.8.1 (Matriz 20 Grade 3-3-3-3-3).',
    bankrollAdvice:
      'Recomendação de Banca: Oficial: 0 bilhetes (Não jogar) | Opcional diário: 2 bilhetes (R$ 7,00).',
    allowDefaultGeneration: false,
  },
};

export interface RegimeMetaV67 {
  regime: 'CAÇA' | 'REBOTE-DE-FUNDO' | 'CAÇA-RESSACA' | 'CRUZEIRO-PROFUNDO' | 'CRUZEIRO-NEUTRO';
  engine: EngineV67Type;
  legacyMode: 'sniper_15' | 'v4_1_elastic_full' | 'v4_1_pure';
  signal: SignalColorV67;
  action: string;
  recommendedTickets: number;
  optionalMinimal: number;
  lastRep: number;
  avgRep2: number;
  d0Sum: number;
  d0Odd: number;
  f15Top5: number;
  uxAlert: SignalUxCopyItem;
}

export function detectRegimeV67(pastDrawsDesc: HistoricalDraw[]): RegimeMetaV67 {
  const d0 = pastDrawsDesc.at(0)?.numbers || [];
  const d1 = pastDrawsDesc.at(1)?.numbers || [];
  const d2 = pastDrawsDesc.at(2)?.numbers || [];

  const set0 = new Set(d0);
  const set1 = new Set(d1);
  const lastRep = d0.filter((n) => set1.has(n)).length;
  const prevRep = d2.length > 0 ? d1.filter((n) => new Set(d2).has(n)).length : lastRep;
  const avgRep2 = Number(((lastRep + prevRep) / 2).toFixed(2));

  const d0Sum = d0.reduce((acc, n) => acc + n, 0);
  const d0Odd = d0.filter((n) => n % 2 !== 0).length;
  const d0Anomaly = d0Sum < 180 || d0Sum > 210 || d0Odd < 6 || d0Odd > 9;

  const recent15 = pastDrawsDesc.slice(0, 15);
  const f15Counts: number[] = [];
  for (let num = 1; num <= 25; num++) {
    let c = 0;
    for (const d of recent15) {
      if (d.numbers.includes(num)) c++;
    }
    f15Counts.push(c);
  }
  f15Counts.sort((a, b) => b - a);
  const f15Top5 = f15Counts.slice(0, 5).reduce((acc, v) => acc + v, 0);

  if (
    lastRep >= 11 ||
    avgRep2 >= 10.5 ||
    (avgRep2 >= 9.5 && lastRep <= 10 && d0Anomaly)
  ) {
    return {
      regime: 'CAÇA-RESSACA',
      engine: 'ELASTICO',
      legacyMode: 'v4_1_elastic_full',
      signal: 'AMARELO',
      action: 'PROTECAO_ATIVA',
      recommendedTickets: 10,
      optionalMinimal: 4,
      lastRep,
      avgRep2,
      d0Sum,
      d0Odd,
      f15Top5,
      uxAlert: SIGNAL_UX_COPY_V67.AMARELO,
    };
  }

  if ((lastRep <= 7 || (lastRep === 8 && avgRep2 <= 7.5)) && f15Top5 >= 47) {
    return {
      regime: 'REBOTE-DE-FUNDO',
      engine: 'SNIPER15',
      legacyMode: 'sniper_15',
      signal: 'VERDE',
      action: 'ATAQUE_REVERSAO',
      recommendedTickets: 10,
      optionalMinimal: 4,
      lastRep,
      avgRep2,
      d0Sum,
      d0Odd,
      f15Top5,
      uxAlert: SIGNAL_UX_COPY_V67.VERDE,
    };
  }

  if (avgRep2 >= 9.5 && lastRep <= 10 && !d0Anomaly && f15Top5 >= 47) {
    return {
      regime: 'CAÇA',
      engine: 'SNIPER15',
      legacyMode: 'sniper_15',
      signal: 'VERDE',
      action: 'ATAQUE_MAXIMO',
      recommendedTickets: 10,
      optionalMinimal: 4,
      lastRep,
      avgRep2,
      d0Sum,
      d0Odd,
      f15Top5,
      uxAlert: SIGNAL_UX_COPY_V67.VERDE,
    };
  }

  if (avgRep2 <= 8.5 && lastRep >= 8 && f15Top5 >= 48) {
    return {
      regime: 'CRUZEIRO-PROFUNDO',
      engine: 'PURO',
      legacyMode: 'v4_1_pure',
      signal: 'LARANJA',
      action: 'MATRIZ20_GRADE_3',
      recommendedTickets: 3,
      optionalMinimal: 2,
      lastRep,
      avgRep2,
      d0Sum,
      d0Odd,
      f15Top5,
      uxAlert: SIGNAL_UX_COPY_V67.LARANJA,
    };
  }

  return {
    regime: 'CRUZEIRO-NEUTRO',
    engine: 'PURO',
    legacyMode: 'v4_1_pure',
    signal: 'VERMELHO',
    action: 'PAUSA_TATICA',
    recommendedTickets: 0,
    optionalMinimal: 2,
    lastRep,
    avgRep2,
    d0Sum,
    d0Odd,
    f15Top5,
    uxAlert: SIGNAL_UX_COPY_V67.VERMELHO,
  };
}

interface ScoredNumV67 {
  num: number;
  score: number;
  wasPresent: boolean;
  streak: number;
  jejum: number;
  f15: number;
  row: number;
  col: number;
  corner: number;
}

export function scoreNumbersV67(
  pastDrawsDesc: HistoricalDraw[],
  regime: RegimeMetaV67['regime']
): ScoredNumV67[] {
  const d0 = pastDrawsDesc.at(0)?.numbers || [];
  const lastSet = new Set(d0);
  const cornerHitsLast = CORNER_SETS.map((cSet) => d0.filter((n) => cSet.has(n)).length);
  const w4 = 0.4472;
  const w8 = 0.2764;
  const w15 = 0.1708;
  const w30 = 0.1056;

  const recent4 = pastDrawsDesc.slice(0, 4);
  const recent8 = pastDrawsDesc.slice(0, 8);
  const recent15 = pastDrawsDesc.slice(0, 15);
  const recent30 = pastDrawsDesc.slice(0, 30);

  const scored: ScoredNumV67[] = [];

  for (let num = 1; num <= 25; num++) {
    const f4 = recent4.filter((d) => d.numbers.includes(num)).length;
    const f8 = recent8.filter((d) => d.numbers.includes(num)).length;
    const f15 = recent15.filter((d) => d.numbers.includes(num)).length;
    const f30 = recent30.filter((d) => d.numbers.includes(num)).length;

    let streak = 0;
    let jejum = 0;
    for (const d of recent30) {
      if (d.numbers.includes(num)) {
        if (jejum === 0) streak++;
        else break;
      } else {
        if (streak === 0) jejum++;
        else break;
      }
    }

    const wasPresent = lastSet.has(num);
    const leaderImmune = wasPresent && f15 >= 11;
    const neighbors =
      (lastSet.has(num - 1) ? 1 : 0) + (lastSet.has(num + 1) ? 1 : 0);

    let score =
      (f4 / 4.0) * w4 + (f8 / 8.0) * w8 + (f15 / 15.0) * w15 + (f30 / 30.0) * w30;

    if (regime === 'CAÇA') {
      if (streak === 1 || streak === 2) score += 0.08;
      if (streak >= 4 && !leaderImmune) score *= 0.6;
    } else if (regime === 'CAÇA-RESSACA') {
      if (streak >= 4 && !leaderImmune) score *= 0.45;
      else if (streak === 3 && !leaderImmune) score *= 0.72;
      if (!wasPresent && (jejum === 2 || jejum === 3)) score += 0.14;
      if (wasPresent && (streak === 1 || streak === 2)) score += 0.08;
    } else if (regime === 'REBOTE-DE-FUNDO') {
      if (wasPresent && streak === 1) score += 0.16;
      if (!wasPresent && jejum === 1) score += 0.09;
    } else if (regime === 'CRUZEIRO-PROFUNDO') {
      if (!wasPresent && jejum === 1) score += 0.05;
      if (!wasPresent && jejum >= 3 && f15 >= 7) score += 0.065;
      if (f8 >= 4 && f8 <= 6) score += 0.08;
      if (wasPresent && streak === 1) score += 0.12;
      if (streak >= 3 && f15 < 10) score -= 0.05;
      else if (streak >= 3 && !leaderImmune) score *= 0.65;
    } else {
      if (streak === 2) score += 0.07;
      if (!wasPresent && (jejum === 1 || jejum === 2)) score += 0.07;
      if (!wasPresent && jejum >= 3 && f15 >= 7) score += 0.065;
      if (streak >= 3 && f15 < 10) score -= 0.05;
    }

    const cIdx = getCornerIndex(num);
    if (cIdx >= 0 && cornerHitsLast[cIdx] <= 1 && !wasPresent) {
      score += cornerHitsLast[cIdx] === 0 ? 0.035 : 0.02;
    }
    if (FIBONACCI_SPIRAL_SET.has(num)) score += 0.014;
    if (
      CENTRAL_CROSS_SET.has(num) ||
      DIAGONAL_D1_SET.has(num) ||
      DIAGONAL_D2_SET.has(num)
    ) {
      score += 0.01;
    }
    if (leaderImmune) score += 0.06;
    score += neighbors * 0.015;

    scored.push({
      num,
      score,
      wasPresent,
      streak,
      jejum,
      f15,
      row: getRow(num),
      col: getCol(num),
      corner: cIdx,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.num - b.num);
  return scored;
}
export function validCardV67(
  card: number[],
  lastSet: Set<number>,
  regime: RegimeMetaV67['regime'],
  d0Odd: number,
  strictFrame: boolean,
  isPureCruzeiro = false,
  lastRep = 9,
  relaxCruzeiro = false
): boolean {
  if (card.length !== 15) return false;
  const sum = card.reduce((acc, n) => acc + n, 0);
  const odd = card.filter((n) => n % 2 !== 0).length;
  const rep = card.filter((n) => lastSet.has(n)).length;
  const frame = card.filter((n) => FRAME_SET.has(n)).length;
  const run = getMaxConsecutive(card);

  if (isPureCruzeiro && !relaxCruzeiro) {
    const minRep = lastRep >= 10 ? 7 : 8;
    const maxRep = lastRep >= 10 ? 9 : 10;
    if (sum < 176 || sum > 216 || rep < minRep || rep > maxRep || run < 3 || run > 4) {
      return false;
    }
    if (d0Odd >= 10 && odd !== 6 && odd !== 7) return false;
    if (d0Odd <= 5 && odd !== 8 && odd !== 9) return false;
    if (odd < 6 || odd > 9) return false;
    if (frame < 8 || frame > 11) return false;

    const rows = Array.of(0, 0, 0, 0, 0);
    const cols = Array.of(0, 0, 0, 0, 0);
    for (const n of card) {
      rows[getRow(n)]++;
      cols[getCol(n)]++;
    }
    if (rows.some((r) => r < 2 || r > 4) || cols.some((c) => c < 2 || c > 4)) {
      return false;
    }
    return true;
  }

  if (sum < 168 || sum > 225 || rep < 7 || rep > 10 || run < 3 || run > 5) {
    return false;
  }

  if (regime === 'CAÇA-RESSACA') {
    if (d0Odd >= 9 && odd !== 6 && odd !== 7) return false;
    if (d0Odd <= 6 && odd !== 8 && odd !== 9) return false;
    if (odd < 6 || odd > 9) return false;
  } else {
    if (odd < 6 || odd > 9) return false;
  }

  if (strictFrame) {
    if (frame !== 9 && frame !== 10) return false;
  } else {
    if (frame < 8 || frame > 11) return false;
  }

  const rows = Array.of(0, 0, 0, 0, 0);
  const cols = Array.of(0, 0, 0, 0, 0);
  for (const n of card) {
    rows[getRow(n)]++;
    cols[getCol(n)]++;
  }
  if (rows.some((r) => r === 0 || r === 5) || cols.some((c) => c === 0 || c === 5)) {
    return false;
  }

  return true;
}

function weightedSampleWithoutReplacement(
  rng: () => number,
  items: number[],
  weights: number[],
  k: number
): number[] {
  const pool = [...items];
  const w = [...weights];
  const chosen: number[] = [];
  for (let step = 0; step < k && pool.length > 0; step++) {
    const tot = w.reduce((acc, v) => acc + v, 0);
    const r = rng() * tot;
    let acc = 0;
    for (let idx = 0; idx < w.length; idx++) {
      acc += w[idx];
      if (acc >= r || idx === w.length - 1) {
        chosen.push(pool.splice(idx, 1)[0]);
        w.splice(idx, 1);
        break;
      }
    }
  }
  return chosen;
}

export interface MasterPoolResultV67 {
  meta: RegimeMetaV67;
  matrixActive: number[];
  fixedNumbers: number[];
  excludedNumbers: number[];
  poolSize: number;
  pool: number[][];
}

export function buildMasterPoolV67(
  contestNumber: number,
  pastDrawsDesc: HistoricalDraw[],
  overrideEngine?: EngineV67Type,
  poolSize = 600
): MasterPoolResultV67 {
  const meta = detectRegimeV67(pastDrawsDesc);
  const engine = overrideEngine || meta.engine;
  const regime = meta.regime;
  const d0 = pastDrawsDesc.at(0)?.numbers || [];
  const lastSet = new Set(d0);
  const scored = scoreNumbersV67(pastDrawsDesc, regime);
  const rankedNums = scored.map((x) => x.num);
  const weightsMap = new Map(scored.map((x) => [x.num, Math.max(0.05, x.score)]));

  const isPureCruzeiro =
    engine === 'PURO' && (meta.signal === 'LARANJA' || meta.signal === 'VERMELHO');

  const rng = createMulberry32(
    hashSeed([contestNumber, engine, isPureCruzeiro ? 'v681-pure-m20' : 'v67-master-pool'])
  );
  const poolSet = new Set<string>();
  const poolList: number[][] = [];

  let attempts = 0;
  const maxAttempts = poolSize * 55;

  let matrixActive: number[] = [];
  let fixedNumbers: number[] = [];

  let fA = rankedNums[0];
  let others: number[] = rankedNums.slice(1, 4);
  let b1: number[] = [];
  let b2: number[] = [];
  let b3: number[] = [];
  let b4: number[] = [];
  let b4Pinned2: number[] = [];
  let mat20: number[] = [];
  let pureBands: number[][] = [];

  if (engine === 'SNIPER15') {
    const validAnchors = scored.filter((x) => x.streak <= 3);
    const anchorList = validAnchors.length >= 4 ? validAnchors : scored;
    fA = anchorList[0].num;
    others = anchorList.slice(1, 4).map((x) => x.num);
    matrixActive = rankedNums.slice(0, 19);
    fixedNumbers = [fA];
  } else if (engine === 'ELASTICO') {
    const targetP = regime === 'CAÇA' ? 13 : 12;
    const present = scored.filter((x) => x.wasPresent).slice(0, targetP).map((x) => x.num);
    const absent = scored
      .filter((x) => !x.wasPresent)
      .slice(0, 19 - targetP)
      .map((x) => x.num);
    const mat19 = Array.from(new Set([...present, ...absent]));
    for (const n of rankedNums) {
      if (mat19.length >= 19) break;
      if (!mat19.includes(n)) mat19.push(n);
    }

    const matSet = new Set(mat19);
    const matItems = scored.filter((x) => matSet.has(x.num));
    const anchorPool =
      regime === 'CRUZEIRO-PROFUNDO'
        ? matItems.filter((x) => x.f15 >= 9 && x.streak <= 3)
        : matItems.filter((x) => x.streak <= 3);
    const effectiveAnchors = anchorPool.length >= 3 ? anchorPool : matItems;

    const fixedEl: number[] = [];
    const usedR = new Set<number>();
    const usedC = new Set<number>();
    for (const it of effectiveAnchors) {
      if (fixedEl.length >= 3) break;
      if (!usedR.has(it.row) && (it.corner === -1 || !usedC.has(it.corner))) {
        fixedEl.push(it.num);
        usedR.add(it.row);
        if (it.corner >= 0) usedC.add(it.corner);
      }
    }
    for (const it of effectiveAnchors) {
      if (fixedEl.length >= 3) break;
      if (!fixedEl.includes(it.num)) fixedEl.push(it.num);
    }

    fixedNumbers = fixedEl.sort((a, b) => a - b);
    matrixActive = mat19;
    const fixedSet = new Set(fixedNumbers);
    const varsAll = mat19.filter((n) => !fixedSet.has(n));
    b1 = varsAll.slice(0, 4);
    b2 = varsAll.slice(4, 8);
    b3 = varsAll.slice(8, 12);
    b4 = varsAll.slice(12, 16);
    b4Pinned2 = b4.slice(0, 2);
  } else if (isPureCruzeiro) {
    // Motor Puro v6.8.1: Top-20 Imune estratificado em 5 faixas de 4 dezenas (cota 3-3-3-3-3)
    mat20 = rankedNums.slice(0, 20);
    pureBands = [
      mat20.slice(0, 4),
      mat20.slice(4, 8),
      mat20.slice(8, 12),
      mat20.slice(12, 16),
      mat20.slice(16, 20),
    ];
    matrixActive = mat20;
    fixedNumbers = [];
  } else {
    const present = scored.filter((x) => x.wasPresent).slice(0, 12).map((x) => x.num);
    const absent = scored.filter((x) => !x.wasPresent).slice(0, 8).map((x) => x.num);
    mat20 = Array.from(new Set([...present, ...absent]));
    for (const n of rankedNums) {
      if (mat20.length >= 20) break;
      if (!mat20.includes(n)) mat20.push(n);
    }
    matrixActive = mat20;
    fixedNumbers = [];
  }

  while (poolList.length < poolSize && attempts < maxAttempts) {
    attempts++;
    const strictFrame = attempts % 10 < 7;
    let card: number[] = [];

    if (engine === 'SNIPER15') {
      const mode = attempts % 10;
      let baseFixed: number[];
      let candPool: number[];
      if (mode < 6) {
        baseFixed = [fA];
        candPool = rankedNums.slice(0, 19).filter((n) => n !== fA);
      } else if (mode < 8) {
        const sec = others[attempts % others.length];
        baseFixed = [sec];
        candPool = rankedNums.slice(0, 19).filter((n) => n !== sec);
      } else {
        baseFixed = [fA];
        candPool = rankedNums.slice(0, 20).filter((n) => n !== fA);
      }
      const wCand = candPool.map((n) => weightsMap.get(n) || 0.1);
      const picked = weightedSampleWithoutReplacement(
        rng,
        candPool,
        wCand,
        15 - baseFixed.length
      );
      card = [...baseFixed, ...picked].sort((a, b) => a - b);
    } else if (engine === 'ELASTICO') {
      const isBridge = attempts % 10 >= 7;
      if (isBridge && b4.length >= 4) {
        const p1 = weightedSampleWithoutReplacement(
          rng,
          b1,
          b1.map((n) => weightsMap.get(n) || 0.1),
          3
        );
        const p2 = weightedSampleWithoutReplacement(
          rng,
          b2,
          b2.map((n) => weightsMap.get(n) || 0.1),
          3
        );
        const p3 = weightedSampleWithoutReplacement(
          rng,
          b3,
          b3.map((n) => weightsMap.get(n) || 0.1),
          3
        );
        const remB4 = b4.filter((n) => !b4Pinned2.includes(n));
        const p4Extra = weightedSampleWithoutReplacement(
          rng,
          remB4,
          remB4.map((n) => weightsMap.get(n) || 0.1),
          1
        );
        card = [...fixedNumbers, ...p1, ...p2, ...p3, ...b4Pinned2, ...p4Extra].sort(
          (a, b) => a - b
        );
      } else {
        const top12 = [...b1, ...b2, ...b3];
        const candPool = attempts % 10 < 5 ? top12 : [...top12, ...b4];
        const wCand = candPool.map((n) => weightsMap.get(n) || 0.1);
        const picked = weightedSampleWithoutReplacement(
          rng,
          candPool,
          wCand,
          15 - fixedNumbers.length
        );
        card = [...fixedNumbers, ...picked].sort((a, b) => a - b);
      }
    } else if (isPureCruzeiro) {
      const picked: number[] = [];
      for (const band of pureBands) {
        const bandWeights = band.map((n) => weightsMap.get(n) || 0.1);
        const chosen3 = weightedSampleWithoutReplacement(rng, band, bandWeights, 3);
        picked.push(...chosen3);
      }
      card = picked.sort((a, b) => a - b);
    } else {
      const wCand = mat20.map((n) => weightsMap.get(n) || 0.1);
      card = weightedSampleWithoutReplacement(rng, mat20, wCand, 15).sort((a, b) => a - b);
    }

    const key = card.join('-');
    const relaxCruzeiro = attempts > maxAttempts * 0.6;
    if (
      !poolSet.has(key) &&
      validCardV67(
        card,
        lastSet,
        regime,
        meta.d0Odd,
        strictFrame,
        isPureCruzeiro,
        meta.lastRep,
        relaxCruzeiro
      )
    ) {
      poolSet.add(key);
      poolList.push(card);
    }

  }

  const rngShuffle = createMulberry32(hashSeed([contestNumber + 99991, engine, 'shuffle']));
  for (let i = poolList.length - 1; i > 0; i--) {
    const j = Math.floor(rngShuffle() * (i + 1));
    [poolList[i], poolList[j]] = [poolList[j], poolList[i]];
  }

  const activeSet = new Set(matrixActive);
  const excludedNumbers = Array.from({ length: 25 }, (_, i) => i + 1).filter(
    (n) => !activeSet.has(n)
  );

  return {
    meta,
    matrixActive,
    fixedNumbers,
    excludedNumbers,
    poolSize: poolList.length,
    pool: poolList,
  };
}

export function allocateEqualitarianTicketsV67(
  masterPool: number[][],
  userOffset: number,
  k: number,
  blockedKeys: Set<string> = new Set(),
  useChaosOverlap = false
): number[][] {
  const total = masterPool.length;
  if (total === 0 || k <= 0) return [];
  const primeStep = 61;
  const maxOverlap = useChaosOverlap ? 10 : 12;
  const selected: number[][] = [];
  const usedLocal = new Set<string>(blockedKeys);

  for (let i = 0; i < total && selected.length < k; i++) {
    const candidate = masterPool[(userOffset + i * primeStep) % total];
    const key = candidate.join('-');
    if (usedLocal.has(key)) continue;

    const candSet = new Set(candidate);
    const tooClose = selected.some(
      (prev) => prev.filter((n) => candSet.has(n)).length > maxOverlap
    );
    if (tooClose && i < total * 0.75) continue;

    selected.push(candidate);
    usedLocal.add(key);
  }

  return selected;
}
