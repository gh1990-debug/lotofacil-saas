import { createMulberry32, hashSeed } from './core';
import { runLotoEngineV5 } from './index';
import { EngineMode, HistoricalDraw } from './types';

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
    badge: 'SINAL VERDE • SNIPER15 ÁUREO M18',
    headline: 'Inércia Térmica Confirmada — Ataque Máximo Ativo',
    description:
      'Continuidade direcional com líderes estáveis no topo. A engine SNIPER15 v6.0 Áureo está ativa com Tridente Espacial (fA+fB+fC1/fC2), Proporção Áurea (61.8% ataque) e Vistoria Geométrica (Malha 2×2 + Cruz + Diagonais).',
    bankrollAdvice: 'Recomendação de Banca: Jogar 10 a 12 bilhetes (R$ 35,00 a R$ 42,00).',
    allowDefaultGeneration: true,
  },
  AMARELO: {
    badge: 'SINAL AMARELO • ELÁSTICO ÁUREO M19',
    headline: 'Reversão / Proteção de Ressaca — Blindagem Ativa',
    description:
      'Cenário de quebra de sequência ou rebote de fundo. O sistema transferiu a operação para o ELÁSTICO v6.0 Áureo com 3 fixas em linhas/cantos distintos, Núcleo Top-12 e Ponte de Cauda.',
    bankrollAdvice: 'Recomendação de Banca: Jogar 8 a 10 bilhetes (R$ 28,00 a R$ 35,00).',
    allowDefaultGeneration: true,
  },
  LARANJA: {
    badge: 'SINAL LARANJA • PURO ÁUREO GRADE 2×10',
    headline: 'Mercado Lateral — Operação Cirúrgica de Alta Recorrência',
    description:
      'Concurso com achatamento do topo do ranking. Ativamos o PURE v6.0 Áureo sobre a Matriz 20 com Grade 2×10 Assimétrica (3-3-3-3-3), concentração Top-10 e Vistoria Topológica.',
    bankrollAdvice: 'Recomendação de Banca: Jogar 3 a 6 bilhetes (R$ 10,50 a R$ 21,00).',
    allowDefaultGeneration: true,
  },
  VERMELHO: {
    badge: 'SINAL VERMELHO • PAUSA TÁTICA RECOMENDADA',
    headline: 'Alta Entropia — Proteja seu Caixa ou Jogue no Modo Mínimo',
    description:
      'Concurso sem tendência direcional clara. A recomendação oficial para preservar capital para os dias Verde e Amarelo é pular este concurso (0 bilhetes). Caso queira participar hoje, utilize o PURE v6.0 Áureo.',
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
  const d0Anomaly = d0Sum < 176 || d0Sum > 214 || d0Odd < 6 || d0Odd > 9;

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

  if (avgRep2 >= 9.5 && lastRep >= 8 && lastRep <= 10 && !d0Anomaly && f15Top5 >= 47) {
    return {
      regime: 'CAÇA',
      engine: 'SNIPER15',
      legacyMode: 'sniper_15',
      signal: 'VERDE',
      action: 'ATAQUE_SNIPER_AUREO',
      recommendedTickets: 12,
      optionalMinimal: 6,
      lastRep,
      avgRep2,
      d0Sum,
      d0Odd,
      f15Top5,
      uxAlert: SIGNAL_UX_COPY_V67.VERDE,
    };
  }

  if ((lastRep <= 7 || (lastRep === 8 && avgRep2 <= 7.5)) && f15Top5 >= 47) {
    return {
      regime: 'REBOTE-DE-FUNDO',
      engine: 'ELASTICO',
      legacyMode: 'v4_1_elastic_full',
      signal: 'AMARELO',
      action: 'REBOTE_ELASTICO_AUREO',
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

  if (avgRep2 <= 8.5 && lastRep >= 8 && f15Top5 >= 48) {
    return {
      regime: 'CRUZEIRO-PROFUNDO',
      engine: 'PURO',
      legacyMode: 'v4_1_pure',
      signal: 'LARANJA',
      action: 'PURE_AUREO_2X10',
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
  poolSize = 12,
  customUserSeed?: number,
  blockedKeys: string[] = [],
  isBacktestMode = false
): MasterPoolResultV67 {

  const meta = detectRegimeV67(pastDrawsDesc);
  const engine = overrideEngine || meta.engine;

  const targetMode: EngineMode =
    engine === 'SNIPER15'
      ? 'sniper_15'
      : engine === 'PURO'
      ? 'v4_1_pure'
      : 'v4_1_elastic_full';

  const poolSet = new Set<string>(blockedKeys);
  const poolList: number[][] = [];
  let matrixActive: number[] = [];
  let fixedNumbers: number[] = [];
  let excludedNumbers: number[] = [];
  const baseSeed = customUserSeed ?? hashSeed([contestNumber, engine, 'v60-aureo']);

  const batchChunkSize = Math.min(25, Math.max(1, poolSize));
  const maxBatches = Math.ceil(poolSize / batchChunkSize) + 2;

  for (let batch = 1; batch <= maxBatches && poolList.length < poolSize; batch++) {
    const needed = Math.min(batchChunkSize, poolSize - poolList.length);
    const res = runLotoEngineV5({
      draws: pastDrawsDesc,
      mode: targetMode,
      ticketCount: needed,
      ticketSize: 15,
      userId: `user-${baseSeed}-${contestNumber}-${engine}`,
      variationSeed: hashSeed([baseSeed, contestNumber, engine, batch]),
      useEi: true,
      diversifyBolao: batch >= 2,
      batchNumber: batch,
      isProPlan: true,

      blockedKeys: Array.from(poolSet),
      enableAdaptiveLayer: engine === 'SNIPER15',
      isBacktest: isBacktestMode,
    });


    if (batch === 1) {
      matrixActive = res.matrix19 || [];
      fixedNumbers = res.fixedNumbers || [];
      excludedNumbers = res.excluded6 || [];
    }

    for (const card of res.tickets) {
      if (poolList.length >= poolSize) break;
      const key = card.join('-');
      if (!poolSet.has(key)) {
        poolSet.add(key);
        poolList.push(card);
      }
    }
  }

  const rngShuffle = createMulberry32(
    hashSeed([baseSeed + 99991, contestNumber, engine, 'v60-shuffle'])
  );
  for (let i = poolList.length - 1; i > 0; i--) {
    const j = Math.floor(rngShuffle() * (i + 1));
    [poolList[i], poolList[j]] = [poolList[j], poolList[i]];
  }

  if (excludedNumbers.length === 0 && matrixActive.length > 0) {
    const activeSet = new Set(matrixActive);
    excludedNumbers = Array.from({ length: 25 }, (_, i) => i + 1).filter(
      (n) => !activeSet.has(n)
    );
  }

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
  const maxOverlap = useChaosOverlap ? 11 : 13;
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
