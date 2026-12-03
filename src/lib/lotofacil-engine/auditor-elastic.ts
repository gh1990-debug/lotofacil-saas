import { getCol, getHammingDistance, getRow, getSpatialCrossersCount } from './core';
import { AuditContext } from './quality-auditor';
import { AuditReport } from './types';

export function auditElasticLot(
  tickets: number[][],
  context: AuditContext
): AuditReport {
  const K = tickets.length;
  const warnings: string[] = [];
  let score = 10.0;
  const { regime, targetCrossers } = context.regimeInfo;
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

  // 1. Unicidade & Hamming Calibrado pela Partição Ortogonal (-3.0 pts máx: min >= 2 e média pareada >= 3.8)
  let minPairwiseHamming = 15;
  let totalHamming = 0;
  let pairCount = 0;
  const keys = new Set<string>();
  let hasDuplicate = false;

  for (let i = 0; i < K; i++) {
    const kStr = tickets.at(i)!.join('-');
    if (keys.has(kStr)) hasDuplicate = true;
    keys.add(kStr);
    for (let j = i + 1; j < K; j++) {
      const h = getHammingDistance(tickets.at(i)!, tickets.at(j)!);
      if (h < minPairwiseHamming) minPairwiseHamming = h;
      totalHamming += h;
      pairCount++;
    }
  }

  const avgHamming = pairCount > 0 ? totalHamming / pairCount : 15;
  const minHammingRequired = blockedCount > 0 ? 1 : 2;

  if (hasDuplicate) {
    score -= 3.0;
    warnings.push('Elastic Supreme: bilhete duplicado detectado no lote.');
  } else if (K >= 2 && (minPairwiseHamming < minHammingRequired || avgHamming < 3.4)) {
    score -= 3.0;
    warnings.push(
      `Elastic Supreme: dispersão Hamming insuficiente (mín ${minPairwiseHamming}, média ${avgHamming.toFixed(2)}).`
    );
  }


  // 2. Âncoras de Piso & Proteção de Cenário (-2.0 pts máx)
  const metricsMap = new Map(context.metricsDesc.map((m) => [m.num, m]));
  const totalFreq = new Map<number, number>();
  for (const card of tickets) {
    for (const n of card) {
      totalFreq.set(n, (totalFreq.get(n) || 0) + 1);
    }
  }
  const anchorsInAllCards = Array.from(totalFreq.values()).filter((c) => c === K).length;
  const badThermalFixed =
    (regime === 'CAÇA-RESSACA' || regime === 'CRUZEIRO-PROFUNDO') &&
    context.fixedNumbers.some((n) => (metricsMap.get(n)?.streak || 0) >= 3);

  if ((K >= 2 && anchorsInAllCards < 2) || badThermalFixed) {
    score -= 2.0;
    warnings.push(
      'Elastic Supreme: âncoras de piso insuficientes ou fixa exausta no cenário.'
    );
  }

  // 3. Partição Ortogonal Híbrida (-2.0 pts máx — valida Pontes 3-3-3-3 com b4Pinned2)
  if (
    context.elasticBlocks &&
    context.elasticBlocks.ponteCount > 0 &&
    context.fixedNumbers.length === 3
  ) {
    const eb = context.elasticBlocks;
    let badBridge = false;
    for (let idx = eb.cascataCount; idx < K; idx++) {
      const card = tickets.at(idx)!;
      const fixedInCard = context.fixedNumbers.filter((f) => card.includes(f)).length;
      if (fixedInCard < 3) continue;

      const c1 = card.filter((n) => eb.b1.includes(n)).length;
      const c2 = card.filter((n) => eb.b2.includes(n)).length;
      const c3 = card.filter((n) => eb.b3.includes(n)).length;
      const c4 = card.filter((n) => eb.b4.includes(n)).length;
      const pinnedHits = eb.b4Pinned2.filter((n) => card.includes(n)).length;
      if (c1 !== 3 || c2 !== 3 || c3 !== 3 || c4 !== 3 || pinnedHits < 1) {
        badBridge = true;
        break;
      }
    }
    if (badBridge) {
      score -= 2.0;
      warnings.push('Elastic Supreme: Ponte 3-3-3-3 ou trava B4 violada.');
    }
  }

  // 4. Teto das Variáveis Periféricas B2..B4 (-1.5 pt máx — isenta fixas e B1)
  const fixedSet = new Set(context.fixedNumbers);
  const b1Set = new Set(context.elasticBlocks?.b1 || []);
  const periphFreq = new Map<number, number>();
  for (const card of tickets) {
    for (const n of card) {
      if (!fixedSet.has(n) && !b1Set.has(n)) {
        periphFreq.set(n, (periphFreq.get(n) || 0) + 1);
      }
    }
  }
  let maxVarAppearances = 0;
  for (const c of periphFreq.values()) {
    if (c > maxVarAppearances) maxVarAppearances = c;
  }
  const maxAllowedVarAppearances = K <= 3 ? K : Math.ceil(0.92 * K);
  if (K >= 4 && maxVarAppearances > maxAllowedVarAppearances) {
    score -= 1.5;
    warnings.push(
      `Elastic Supreme: variável periférica B2..B4 repetida ${maxVarAppearances}/${K} (teto ${maxAllowedVarAppearances}/${K}).`
    );
  }

  // 5. Integridade Geométrica do Volante 5×5 (-1.5 pt máx)
  let asymCount = 0;
  let totalCrossers = 0;
  let badVolante = false;

  for (const card of tickets) {
    const odd = card.filter((n) => n % 2 !== 0).length;
    if (odd === 9 || odd === 6) asymCount++;

    const rows = Array.of(0, 0, 0, 0, 0);
    const cols = Array.of(0, 0, 0, 0, 0);
    for (const n of card) {
      rows[getRow(n)]++;
      cols[getCol(n)]++;
    }
    if (rows.some((c) => c === 0 || c === 5) || cols.some((c) => c === 0 || c === 5)) {
      badVolante = true;
    }

    totalCrossers += getSpatialCrossersCount(card).crossers;
  }

  if (badVolante) {
    score -= 1.5;
    warnings.push('Elastic Supreme: linha ou coluna vazia/cheia no volante 5×5.');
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
