import { getMaxConsecutive } from './anomaly-mutator';
import {
  FRAME_SET,
  getCol,
  getHammingDistance,
  getRow,
  getSpatialCrossersCount,
  PRIMES_SET,
} from './core';
import { ElasticBlocks4 } from './engine-elastic';
import {
  AuditReport,
  EngineMode,
  Grid2x10,
  NumberMetrics,
  RegimeDetection,
  SniperTrident18,
} from './types';

export interface AuditContext {
  mode: EngineMode;
  regimeInfo: RegimeDetection;
  fixedNumbers: number[];
  eiNumbers: number[];
  useEi: boolean;
  metricsDesc: NumberMetrics[];
  grid2x10?: Grid2x10;
  elasticBlocks?: ElasticBlocks4;
  sniperTrident18?: SniperTrident18;
}

export function evaluateLotQualityV5(
  tickets: number[][],
  context: AuditContext
): AuditReport {
  const K = tickets.length;
  const warnings: string[] = [];
  let score = 10.0;

  if (K === 0) {
    return {
      score: 0,
      passed: false,
      warnings: ['Lote vazio.'],
      minPairwiseHamming: 0,
      maxVarAppearances: 0,
      maxAllowedVarAppearances: 0,
      asymmetryRatio: 0,
      avgCrossers: 0,
      targetCrossers: context.regimeInfo.targetCrossers,
    };
  }

  // 1A. Hamming >= 3 Universal em 100% dos pares (desconto único por lote)
  let minPairwiseHamming = 15;
  for (let i = 0; i < K - 1; i++) {
    for (let j = i + 1; j < K; j++) {
      const h = getHammingDistance(tickets.at(i)!, tickets.at(j)!);
      if (h < minPairwiseHamming) minPairwiseHamming = h;
    }
  }
  if (K >= 2 && minPairwiseHamming < 3) {
    score -= 3.0;
    warnings.push(`Hamming mínimo ${minPairwiseHamming} (< 3).`);
  }

  // 1B. Sequências Consecutivas: 3..6 em 100%; máx Math.max(1, Math.floor(0.20 * K)) com 5 ou 6
  let maxBatchConsecutive = 0;
  let longSeqCount = 0;
  for (const card of tickets) {
    const run = getMaxConsecutive(card);
    if (run > maxBatchConsecutive) maxBatchConsecutive = run;
    if (run === 5 || run === 6) longSeqCount++;
  }
  const maxAllowedLongSeq = Math.max(1, Math.floor(0.2 * K));
  if (maxBatchConsecutive > 6 || longSeqCount > maxAllowedLongSeq) {
    score -= 3.0;
    warnings.push(
      `Sequência consecutiva fora da cota (máx ${maxBatchConsecutive}, longas 5-6: ${longSeqCount}/${maxAllowedLongSeq}).`
    );
  }

  // 1C. Assimetria Par/Ímpar (20%..45% exigida apenas quando K >= 8)
  let asymCount = 0;
  for (const card of tickets) {
    const odd = card.filter((n) => n % 2 !== 0).length;
    if (odd === 9 || odd === 6) asymCount++;
  }
  const asymmetryRatio = Number((asymCount / K).toFixed(3));
  if (K >= 8 && (asymmetryRatio < 0.2 || asymmetryRatio > 0.45)) {
    score -= 1.5;
    warnings.push(
      `Assimetria Par/Ímpar fora da faixa 20%..45% (${Math.round(asymmetryRatio * 100)}%).`
    );
  }

  // 1D. Contenção eiNumbers na Cauda (apenas quando K >= 8 && useEi)
  if (K >= 8 && context.useEi && context.eiNumbers.length >= 2) {
    const ei1 = context.eiNumbers.at(0)!;
    const ei2 = context.eiNumbers.at(1)!;
    const c1 = tickets.at(K - 2)!;
    const c2 = tickets.at(K - 1)!;
    const hasTailEi =
      c1.includes(ei1) && c1.includes(ei2) && c2.includes(ei1) && c2.includes(ei2);
    if (!hasTailEi) {
      score -= 0.5;
      warnings.push('Contenção eiNumbers ausente nos 2 bilhetes finais.');
    }
  }

  // 1E. Janela Física (Soma 168..225, Moldura 8..11, Primos 3..8, sem linha/coluna vazia ou cheia)
  const badPhysics = tickets.some((card) => {
    const sum = card.reduce((a, b) => a + b, 0);
    const frame = card.filter((n) => FRAME_SET.has(n)).length;
    const primes = card.filter((n) => PRIMES_SET.has(n)).length;
    const rows = Array.of(0, 0, 0, 0, 0);
    const cols = Array.of(0, 0, 0, 0, 0);
    for (const n of card) {
      rows[getRow(n)]++;
      cols[getCol(n)]++;
    }
    return (
      sum < 168 ||
      sum > 225 ||
      frame < 8 ||
      frame > 11 ||
      primes < 3 ||
      primes > 8 ||
      rows.some((c) => c === 0 || c === 5) ||
      cols.some((c) => c === 0 || c === 5)
    );
  });
  if (badPhysics) {
    score -= 0.5;
    warnings.push('Bilhete fora da janela física (Soma/Moldura/Primos/L×C).');
  }
  const fixedSet = new Set(context.fixedNumbers);
  const metricsMap = new Map(context.metricsDesc.map((m) => [m.num, m]));
  const { regime, targetCrossers } = context.regimeInfo;
  const maxAllowedVarAppearances =
    K <= 3
      ? K
      : context.mode === 'sniper_15'
      ? Math.ceil(0.85 * K)
      : Math.ceil(0.8 * K);
  let maxVarAppearances = 0;

  switch (context.mode) {
    case 'v4_1_pure': {
      const freqMap = new Map<number, number>();
      for (const card of tickets) {
        for (const n of card) {
          freqMap.set(n, (freqMap.get(n) || 0) + 1);
        }
      }
      for (const count of freqMap.values()) {
        if (count > maxVarAppearances) maxVarAppearances = count;
      }
      if (K >= 4 && maxVarAppearances > maxAllowedVarAppearances) {
        score -= 2.0;
        warnings.push(
          `Pure Supreme: dezena repetida ${maxVarAppearances}/${K} (teto ${maxAllowedVarAppearances}/${K}).`
        );
      }

      if (context.grid2x10) {
        const g = context.grid2x10;
        const coreLimit = context.useEi && K >= 8 ? K - 2 : K;
        const quads = Array.of(g.b1, g.b2, g.b3, g.b4, g.b5);
        const badQuota = tickets.slice(0, coreLimit).some((card) =>
          quads.some((q) => card.filter((n) => q.includes(n)).length !== 3)
        );
        if (badQuota) {
          score -= 1.0;
          warnings.push('Pure Supreme: cota 3-3-3-3-3 da Grade 2×10 violada.');
        }
      }
      break;
    }

    case 'v4_1_elastic_full': {
      const b1Set = new Set(context.elasticBlocks?.b1 || []);
      const freqMap = new Map<number, number>();
      for (const card of tickets) {
        for (const n of card) {
          if (!fixedSet.has(n) && !b1Set.has(n)) {
            freqMap.set(n, (freqMap.get(n) || 0) + 1);
          }
        }
      }
      for (const count of freqMap.values()) {
        if (count > maxVarAppearances) maxVarAppearances = count;
      }
      if (K >= 4 && maxVarAppearances > maxAllowedVarAppearances) {
        score -= 2.0;
        warnings.push(
          `Elastic Supreme: variável B2..B4 repetida ${maxVarAppearances}/${K} (teto ${maxAllowedVarAppearances}/${K}).`
        );
      }

      if (
        context.elasticBlocks &&
        context.elasticBlocks.ponteCount > 0 &&
        context.fixedNumbers.length === 3
      ) {
        const eb = context.elasticBlocks;
        const coreEnd = context.useEi && K >= 8 ? K - 2 : K;
        for (let idx = eb.cascataCount; idx < coreEnd; idx++) {
          const card = tickets.at(idx)!;
          const c1 = card.filter((n) => eb.b1.includes(n)).length;
          const c2 = card.filter((n) => eb.b2.includes(n)).length;
          const c3 = card.filter((n) => eb.b3.includes(n)).length;
          const c4 = card.filter((n) => eb.b4.includes(n)).length;
          const pinnedHits = eb.b4Pinned2.filter((n) => card.includes(n)).length;
          if (c1 !== 3 || c2 !== 3 || c3 !== 3 || c4 !== 3 || pinnedHits < 1) {
            score -= 1.0;
            warnings.push('Elastic Supreme: Ponte 3-3-3-3 ou trava B4 violada.');
            break;
          }
        }
      }

      if (context.fixedNumbers.length > 0) {
        if (regime === 'CAÇA-RESSACA' || regime === 'CRUZEIRO-PROFUNDO') {
          if (context.fixedNumbers.some((n) => (metricsMap.get(n)?.streak || 0) >= 3)) {
            score -= 1.5;
            warnings.push(`Fixa com streak >= 3 proibida em ${regime}.`);
          }
        } else if (regime === 'REBOTE-DE-FUNDO') {
          if (!context.fixedNumbers.every((n) => metricsMap.get(n)?.streak === 1)) {
            score -= 1.5;
            warnings.push('REBOTE-DE-FUNDO exige 100% das fixas com streak === 1.');
          }
        }
      }
      break;
    }

    default: {
      const tr = context.sniperTrident18;
      if (tr) {
        const tridentAll = new Set([tr.fA, tr.fB, tr.fC1, tr.fC2]);
        const f1All = new Set([...tr.f1A, ...tr.f1B]);
        const freqMap = new Map<number, number>();
        for (const card of tickets) {
          for (const n of card) {
            if (!tridentAll.has(n) && !f1All.has(n)) {
              freqMap.set(n, (freqMap.get(n) || 0) + 1);
            }
          }
        }
        for (const count of freqMap.values()) {
          if (count > maxVarAppearances) maxVarAppearances = count;
        }
        if (K >= 4 && maxVarAppearances > maxAllowedVarAppearances) {
          score -= 2.0;
          warnings.push(
            `Sniper15 Supreme: variável repetida ${maxVarAppearances}/${K} (teto ${maxAllowedVarAppearances}/${K}).`
          );
        }

        if (!tr.f1A.includes(tr.fC2) || !tr.f1B.includes(tr.fC1)) {
          score -= 1.0;
          warnings.push('Sniper15 Supreme: inclusão cruzada F_C1 <-> F_C2 ausente.');
        }

        if (regime === 'CAÇA-RESSACA' || regime === 'CRUZEIRO-PROFUNDO') {
          if ([tr.fA, tr.fB, tr.fC1, tr.fC2].some((n) => (metricsMap.get(n)?.streak || 0) >= 3)) {
            score -= 1.5;
            warnings.push(`Tridente com streak >= 3 proibido em ${regime}.`);
          }
        } else if (regime === 'REBOTE-DE-FUNDO') {
          if (![tr.fA, tr.fB, tr.fC1, tr.fC2].every((n) => metricsMap.get(n)?.streak === 1)) {
            score -= 1.5;
            warnings.push('REBOTE-DE-FUNDO exige Tridente com streak === 1.');
          }
        }
      }
      break;
    }
  }

  // 3. Densidade de Cruzadores Espaciais L×C
  let totalCrossers = 0;
  for (const card of tickets) {
    totalCrossers += getSpatialCrossersCount(card).crossers;
  }
  const avgCrossers = Number((totalCrossers / K).toFixed(2));
  if (avgCrossers < targetCrossers - 1.0) {
    score -= 1.0;
    warnings.push(`Média de cruzadores ${avgCrossers} (< ${targetCrossers - 1.0}).`);
  }

  const finalScore = Math.max(0, Number(score.toFixed(1)));
  return {
    score: finalScore,
    passed: finalScore === 10.0 && warnings.length === 0,
    warnings,
    minPairwiseHamming,
    maxVarAppearances,
    maxAllowedVarAppearances,
    asymmetryRatio,
    avgCrossers,
    targetCrossers,
  };
}
