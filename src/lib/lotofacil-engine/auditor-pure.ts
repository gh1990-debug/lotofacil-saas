import { getMaxConsecutive } from './anomaly-mutator';
import { FRAME_SET, getHammingDistance, getSpatialCrossersCount } from './core';
import { AuditContext } from './quality-auditor';
import { AuditReport } from './types';

export function auditPureLot(
  tickets: number[][],
  context: AuditContext
): AuditReport {
  const K = tickets.length;
  const warnings: string[] = [];
  let score = 10.0;
  const { targetCrossers } = context.regimeInfo;
  const blockedCount = context.blockedKeys?.size ?? 0;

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
      targetCrossers,
    };
  }

  // 1. Unicidade & Hamming (-3.0 pts máx)
  let minPairwiseHamming = 15;
  const keys = new Set<string>();
  let hasDuplicate = false;

  for (let i = 0; i < K; i++) {
    const kStr = tickets.at(i)!.join('-');
    if (keys.has(kStr)) hasDuplicate = true;
    keys.add(kStr);
    for (let j = i + 1; j < K; j++) {
      const h = getHammingDistance(tickets.at(i)!, tickets.at(j)!);
      if (h < minPairwiseHamming) minPairwiseHamming = h;
    }
  }

  const minHammingRequired = blockedCount > 0 ? 2 : 3;
  if (hasDuplicate) {
    score -= 3.0;
    warnings.push('Pure Supreme: bilhete duplicado detectado no lote.');
  } else if (K >= 2 && minPairwiseHamming < minHammingRequired) {
    score -= 3.0;
    warnings.push(
      `Pure Supreme: Hamming mínimo ${minPairwiseHamming} (< ${minHammingRequired}).`
    );
  }

  // Frequências de todas as 25 dezenas
  const freqMap = new Map<number, number>();
  for (const card of tickets) {
    for (const n of card) {
      freqMap.set(n, (freqMap.get(n) || 0) + 1);
    }
  }
  let maxVarAppearances = 0;
  for (const c of freqMap.values()) {
    if (c > maxVarAppearances) maxVarAppearances = c;
  }

  // 2. Invariante de 0 Fixas (-2.0 pts máx)
  if (K >= 3 && maxVarAppearances === K) {
    score -= 2.0;
    warnings.push('Pure Supreme: invariante de 0 fixas violada (dezena em 100% dos cartões).');
  }

  // 3. Conformidade da Grade 2 × 10 (-2.0 pts máx)
  if (context.grid2x10) {
    const g = context.grid2x10;
    const coreLimit = context.useEi && K >= 8 ? K - 2 : K;
    const quads = Array.of(g.b1, g.b2, g.b3, g.b4, g.b5);
    const badQuota = tickets.slice(0, coreLimit).some((card) =>
      quads.some((q) => card.filter((n) => q.includes(n)).length !== 3)
    );
    if (badQuota) {
      score -= 2.0;
      warnings.push('Pure Supreme: cota 3-3-3-3-3 da Grade 2×10 violada.');
    }
  }

  // 4. Densidade Uniforme (-1.5 pt máx)
  const maxAllowedVarAppearances = K <= 3 ? K : Math.ceil(0.85 * K);
  if (K >= 4 && maxVarAppearances > maxAllowedVarAppearances) {
    score -= 1.5;
    warnings.push(
      `Pure Supreme: densidade acima do teto (${maxVarAppearances}/${K} > ${maxAllowedVarAppearances}/${K}).`
    );
  }

  // 5. Geometria, Cruzadores & Sequências (-1.5 pt máx)
  let maxBatchConsecutive = 0;
  let longSeqCount = 0;
  let asymCount = 0;
  let totalCrossers = 0;
  let badGeom = false;

  for (const card of tickets) {
    const run = getMaxConsecutive(card);
    if (run > maxBatchConsecutive) maxBatchConsecutive = run;
    if (run === 5 || run === 6) longSeqCount++;

    const odd = card.filter((n) => n % 2 !== 0).length;
    if (odd === 9 || odd === 6) asymCount++;

    const sum = card.reduce((a, b) => a + b, 0);
    const frame = card.filter((n) => FRAME_SET.has(n)).length;
    if (run < 3 || run > 6 || sum < 168 || sum > 225 || frame < 8 || frame > 11) {
      badGeom = true;
    }

    totalCrossers += getSpatialCrossersCount(card).crossers;
  }

  const maxAllowedLongSeq = Math.max(1, Math.floor(0.2 * K));
  const avgCrossers = Number((totalCrossers / K).toFixed(2));
  const asymmetryRatio = Number((asymCount / K).toFixed(3));

  if (
    badGeom ||
    longSeqCount > maxAllowedLongSeq ||
    avgCrossers < targetCrossers - 1.0
  ) {
    score -= 1.5;
    warnings.push(
      'Pure Supreme: geometria física, sequência consecutiva ou densidade de cruzadores fora da janela.'
    );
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
