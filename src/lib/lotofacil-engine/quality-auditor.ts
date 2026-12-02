import { getMaxConsecutive } from './anomaly-mutator';
import {
  FRAME_SET,
  getHammingDistance,
  getSpatialCrossersCount,
} from './core';
import { ElasticBlocks4 } from './engine-elastic';
import {
  AuditReport,
  EngineMode,
  Grid2x10,
  NumberMetrics,
  RegimeDetection,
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

  const fixedSet = new Set(context.fixedNumbers);
  const maxAllowedVarAppearances =
    K === 1 ? 1 : K === 2 ? 2 : Math.max(2, Math.floor(0.8 * K));
  const freqMap = new Map<number, number>();
  for (const card of tickets) {
    for (const n of card) {
      if (!fixedSet.has(n)) {
        freqMap.set(n, (freqMap.get(n) || 0) + 1);
      }
    }
  }
  let maxVarAppearances = 0;
  for (const count of freqMap.values()) {
    if (count > maxVarAppearances) maxVarAppearances = count;
  }
  if (maxVarAppearances > maxAllowedVarAppearances) {
    score -= 2.0;
    warnings.push(
      `Variável repetida ${maxVarAppearances}/${K} (teto ${maxAllowedVarAppearances}/${K}).`
    );
  }
  if (context.mode === 'v4_1_pure' && context.grid2x10) {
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

  if (
    context.mode === 'v4_1_elastic_full' &&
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
      const hasPinned = eb.b4Pinned2.every((n) => card.includes(n));
      if (c1 !== 3 || c2 !== 3 || c3 !== 3 || c4 !== 3 || !hasPinned) {
        score -= 1.0;
        warnings.push('Elastic Supreme v2+: Ponte 3-3-3-3 ou trava B4 violada.');
        break;
      }
    }
  }

  let asymCount = 0;
  for (const card of tickets) {
    const odd = card.filter((n) => n % 2 !== 0).length;
    if (odd === 9 || odd === 6) asymCount++;
  }
  const asymmetryRatio = Number((asymCount / K).toFixed(3));
  if (K >= 6 && (asymmetryRatio < 0.2 || asymmetryRatio > 0.45)) {
    score -= 1.5;
    warnings.push(
      `Assimetria Par/Ímpar fora da faixa 20%..45% (${Math.round(asymmetryRatio * 100)}%).`
    );
  }

  const metricsMap = new Map(context.metricsDesc.map((m) => [m.num, m]));
  const { regime, targetCrossers } = context.regimeInfo;
  if (context.fixedNumbers.length > 0) {
    if (regime === 'CAÇA-RESSACA' || regime === 'CRUZEIRO-PROFUNDO') {
      const hasVeteran = context.fixedNumbers.some(
        (n) => (metricsMap.get(n)?.streak || 0) >= 3
      );
      if (hasVeteran) {
        score -= 1.5;
        warnings.push(`Fixa com streak >= 3 proibida em ${regime}.`);
      }
    } else if (regime === 'REBOTE-DE-FUNDO') {
      const allStreak1 = context.fixedNumbers.every(
        (n) => metricsMap.get(n)?.streak === 1
      );
      if (!allStreak1) {
        score -= 1.5;
        warnings.push('REBOTE-DE-FUNDO exige 100% das fixas com streak === 1.');
      }
    }
  }

  let totalCrossers = 0;
  for (const card of tickets) {
    totalCrossers += getSpatialCrossersCount(card).crossers;
  }
  const avgCrossers = Number((totalCrossers / K).toFixed(2));
  if (avgCrossers < targetCrossers - 0.5) {
    score -= 1.0;
    warnings.push(`Média de cruzadores ${avgCrossers} (< ${targetCrossers - 0.5}).`);
  }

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

  const badPhysics = tickets.some((card) => {
    const sum = card.reduce((a, b) => a + b, 0);
    const frame = card.filter((n) => FRAME_SET.has(n)).length;
    return sum < 168 || sum > 225 || frame < 8 || frame > 11;
  });
  if (badPhysics) {
    score -= 0.5;
    warnings.push('Bilhete fora da janela física (Soma 168..225 / Moldura 8..11).');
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
