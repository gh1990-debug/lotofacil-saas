import { getMaxConsecutive } from './anomaly-mutator';
import { FRAME_SET, getHammingDistance, getSpatialCrossersCount } from './core';
import { AuditContext } from './quality-auditor';
import { AuditReport } from './types';

export function auditSniperLot(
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

  const minHammingRequired = blockedCount > 0 ? 1 : 2;
  if (hasDuplicate) {
    score -= 3.0;
    warnings.push('Sniper15 Supreme: bilhete duplicado detectado no lote.');
  } else if (K >= 2 && minPairwiseHamming < minHammingRequired) {
    score -= 3.0;
    warnings.push(
      `Sniper15 Supreme: Hamming mínimo ${minPairwiseHamming} (< ${minHammingRequired}).`
    );
  }

  // 2. Integridade do Tridente 2 + 1/1 & Inclusão Cruzada F_C1 <-> F_C2 (-2.5 pts máx)
  let tridentViolated = false;

  if (K >= 2) {
    // Detecta diretamente nos bilhetes as âncoras presentes em 100% do lote (F_A, F_B)
    const allNums = Array.from({ length: 25 }, (_, i) => i + 1);
    const coreAnchors = allNums.filter((n) => tickets.every((c) => c.includes(n)));

    if (coreAnchors.length < 2) {
      tridentViolated = true;
    } else if (K >= 4) {
      const coreSet = new Set(coreAnchors);
      const half = Math.ceil(K / 2);
      const halfA = tickets.slice(0, half);
      const halfB = tickets.slice(half);

      const anchorsA = allNums.filter(
        (n) => !coreSet.has(n) && halfA.every((c) => c.includes(n))
      );
      const anchorsB = allNums.filter(
        (n) => !coreSet.has(n) && halfB.every((c) => c.includes(n))
      );

      if (anchorsA.length === 0 || anchorsB.length === 0) {
        tridentViolated = true;
      } else {
        const fC1 = anchorsA[0];
        const fC2 = anchorsB.find((n) => n !== fC1) ?? anchorsB[0];
        const crossAOk = halfA.some((c) => c.includes(fC2));
        const crossBOk = halfB.some((c) => c.includes(fC1));
        if (fC1 === fC2 || !crossAOk || !crossBOk) {
          tridentViolated = true;
        }
      }
    }
  }


  if (tridentViolated) {
    score -= 2.5;
    warnings.push(
      'Sniper15 Supreme: integridade do Tridente 2+1/1 ou Inclusão Cruzada F_C1 <-> F_C2 violada.'
    );
  }

  // 3. Teto de Concentração da Matriz Comprimida (-2.0 pts máx — isenta 3 fixas ativas e fixa espelhada F1[0])
  const protectedSet = tr
    ? new Set([tr.fA, tr.fB, tr.fC1, tr.fC2])
    : new Set(context.fixedNumbers);
  const varFreq = new Map<number, number>();
  for (const card of tickets) {
    for (const n of card) {
      if (!protectedSet.has(n)) {
        varFreq.set(n, (varFreq.get(n) || 0) + 1);
      }
    }
  }
  let maxVarAppearances = 0;
  for (const c of varFreq.values()) {
    if (c > maxVarAppearances) maxVarAppearances = c;
  }
  const maxAllowedVarAppearances = K <= 3 ? K : Math.ceil(0.92 * K);
  if (K >= 4 && maxVarAppearances > maxAllowedVarAppearances) {
    score -= 2.0;
    warnings.push(
      `Sniper15 Supreme: variável repetida ${maxVarAppearances}/${K} (teto ${maxAllowedVarAppearances}/${K}).`
    );
  }

  // 4. Quebra Natural de Sequências & Geometria / Elástico de Soma (-2.5 pts máx)
  let longSeqCount = 0;
  let asymCount = 0;
  let totalCrossers = 0;
  let badGeom = false;
  const sumMin = tr ? tr.sumRange[0] : 168;
  const sumMax = tr ? tr.sumRange[1] : 225;

  for (const card of tickets) {
    const run = getMaxConsecutive(card);
    if (run === 5 || run === 6) longSeqCount++;

    const odd = card.filter((n) => n % 2 !== 0).length;
    if (odd === 9 || odd === 6) asymCount++;

    const sum = card.reduce((a, b) => a + b, 0);
    const frame = card.filter((n) => FRAME_SET.has(n)).length;
    if (run < 3 || run > 6 || sum < sumMin || sum > sumMax || frame < 8 || frame > 11) {
      badGeom = true;
    }

    totalCrossers += getSpatialCrossersCount(card).crossers;
  }

  const maxAllowedLongSeq = Math.max(1, Math.floor(0.2 * K));
  if (badGeom || longSeqCount > maxAllowedLongSeq) {
    score -= 2.5;
    warnings.push(
      'Sniper15 Supreme: sequência consecutiva (7+), moldura ou janela de soma violada.'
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
    asymmetryRatio: Number((asymCount / K).toFixed(3)),
    avgCrossers: Number((totalCrossers / K).toFixed(2)),
    targetCrossers,
  };
}
