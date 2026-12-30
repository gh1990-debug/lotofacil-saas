import { getMaxConsecutive, isStructurallyValidCard, TicketFilterSpec } from '../anomaly-mutator';
import { FRAME_SET, getCol, getRow } from '../core';
import { NumberMetrics, RegimeDetection } from '../types';

export function applyPeakConvergenceV7(params: {
  tickets: number[][];
  metricsDesc: NumberMetrics[];
  regimeInfo: RegimeDetection;
  fixedNumbers: number[];
  eiNumbers: number[];
  blockedKeys: Set<string>;
}): { tickets: number[][]; injectedTwinsCount: number } {
  const { tickets, metricsDesc, regimeInfo, fixedNumbers, eiNumbers, blockedKeys } = params;

  if (tickets.length < 8) {
    return { tickets, injectedTwinsCount: 0 };
  }

  const scoreMap = new Map(metricsDesc.map((m) => [m.num, m.score]));
  const metricsMap = new Map(metricsDesc.map((m) => [m.num, m]));
  const fixedSet = new Set(fixedNumbers);

  // Pool de resgate de fronteira: eiNumbers + posições #18 a #21 do ranking térmico
  const rawRescue = Array.from(
    new Set([
      ...eiNumbers,
      ...metricsDesc.slice(17, 21).map((m) => m.num),
    ])
  );

  if (rawRescue.length === 0) {
    return { tickets, injectedTwinsCount: 0 };
  }

  // Pontua cada cartão atual do lote pelo Score Térmico Conjunto + Simetria de Moldura
  const scoredCards = tickets.map((card, idx) => {
    const thermalSum = card.reduce((acc, n) => acc + (scoreMap.get(n) || 0), 0);
    const frame = card.filter((n) => FRAME_SET.has(n)).length;
    const frameBonus = frame === 9 || frame === 10 ? 0.08 : 0;
    return {
      idx,
      card: [...card],
      totalScore: Number((thermalSum + frameBonus).toFixed(5)),
    };
  });

  // Ordena do cartão mais forte (topo) para o mais fraco (cauda)
  const rankedByPeak = [...scoredCards].sort((a, b) => b.totalScore - a.totalScore);
  const topPeaks = rankedByPeak.slice(0, 2);

  // Alvos de substituição: os 2 cartões de menor score térmico do lote (nunca mexe no slot 0)
  const weakestTailIndices = rankedByPeak
    .filter((item) => item.idx > 0)
    .slice(-2)
    .map((item) => item.idx);

  const resultTickets = tickets.map((t) => [...t]);
  const existingKeys = new Set<string>(resultTickets.map((t) => t.join('-')));
  let injectedTwinsCount = 0;

  const filterSpec: TicketFilterSpec = {
    targetCrossers: regimeInfo.targetCrossers,
    minRepeat: 7,
    maxRepeat: 12,
    requireAsymmetry: false,
    allowRun5: true,
  };

  for (let p = 0; p < topPeaks.length && p < weakestTailIndices.length; p++) {
    const peakCard = topPeaks[p].card;
    const targetReplaceIdx = weakestTailIndices[p];

    // Troca Cirúrgica: prioriza remover dezenas exaustas (streak >= 3 sem imunidade) ou mais fracas
    const removableVars = peakCard
      .filter((n) => !fixedSet.has(n))
      .sort((a, b) => {
        const ma = metricsMap.get(a);
        const mb = metricsMap.get(b);
        const aExhaust = ma && ma.wasPresent && ma.streak >= 3 && !ma.leaderImmune ? 1 : 0;
        const bExhaust = mb && mb.wasPresent && mb.streak >= 3 && !mb.leaderImmune ? 1 : 0;
        if (aExhaust !== bExhaust) return bExhaust - aExhaust;
        return (scoreMap.get(a) || 0) - (scoreMap.get(b) || 0);
      });

    let foundTwin: number[] | null = null;

    for (const dropNum of removableVars.slice(0, 4)) {
      const dropRow = getRow(dropNum);
      const dropCol = getCol(dropNum);

      // Prioriza satélites em rebote (jejum 1-2) que compartilhem linha ou coluna da removida
      const orderedRescue = [...rawRescue].sort((a, b) => {
        const ma = metricsMap.get(a);
        const mb = metricsMap.get(b);
        const aReb =
          (ma && !ma.wasPresent && (ma.jejum === 1 || ma.jejum === 2) ? 2 : 0) +
          (getRow(a) === dropRow || getCol(a) === dropCol ? 1 : 0);
        const bReb =
          (mb && !mb.wasPresent && (mb.jejum === 1 || mb.jejum === 2) ? 2 : 0) +
          (getRow(b) === dropRow || getCol(b) === dropCol ? 1 : 0);
        if (aReb !== bReb) return bReb - aReb;
        return (scoreMap.get(b) || 0) - (scoreMap.get(a) || 0);
      });

      for (const rescueNum of orderedRescue) {
        if (peakCard.includes(rescueNum)) continue;

        const candidate = peakCard
          .filter((n) => n !== dropNum)
          .concat(rescueNum)
          .sort((a, b) => a - b);

        const candKey = candidate.join('-');
        if (
          candidate.length !== 15 ||
          existingKeys.has(candKey) ||
          blockedKeys.has(candKey)
        ) {
          continue;
        }

        const run = getMaxConsecutive(candidate);
        if (run < 2 || run > 6) continue;

        const rows = Array.of(0, 0, 0, 0, 0);
        const cols = Array.of(0, 0, 0, 0, 0);
        for (const n of candidate) {
          rows[getRow(n)]++;
          cols[getCol(n)]++;
        }
        if (rows.some((r) => r === 0 || r === 5) || cols.some((c) => c === 0 || c === 5)) {
          continue;
        }

        if (isStructurallyValidCard(candidate, new Set(), filterSpec, true)) {
          foundTwin = candidate;
          break;
        }
      }
      if (foundTwin) break;
    }

    if (foundTwin) {
      existingKeys.delete(resultTickets[targetReplaceIdx].join('-'));
      resultTickets[targetReplaceIdx] = foundTwin;
      existingKeys.add(foundTwin.join('-'));
      injectedTwinsCount++;
    }
  }

  return {
    tickets: resultTickets,
    injectedTwinsCount,
  };
}
