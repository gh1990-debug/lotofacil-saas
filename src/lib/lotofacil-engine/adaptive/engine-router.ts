import {
  buildGenerationAdvice,
  computeNumberMetrics,
  detectRegime5,
  hashSeed,
  normalizeDrawsDesc,
} from '../core';
import { runElasticEngineV5 } from '../engine-elastic';
import { runPureEngineV5 } from '../engine-pure';
import { runSniperEngineV5 } from '../engine-sniper';
import { evaluateLotQualityV5 } from '../quality-auditor';
import { EngineMode, LotoEngineInput, LotoEngineOutput, NumberMetrics } from '../types';
import { AdaptiveLayerResult, applyAdaptiveLayer } from './AdaptiveLayer';
import { applyPeakConvergenceV7 } from './convergence-optimizer';

const BORDER_LF = new Set<number>([1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25]);
const CENTRAL_CROSS_LF = new Set<number>([3, 8, 11, 12, 13, 14, 15, 18, 23]);

export interface SupremeRouterInput extends Omit<LotoEngineInput, 'mode'> {
  mode?: EngineMode | 'auto';
  forcedEngine?: EngineMode | 'auto';
  enableAdaptiveLayer?: boolean;
}

export interface SupremeRouterOutput extends LotoEngineOutput {
  selectedMode: EngineMode;
  adaptiveInfo: AdaptiveLayerResult;
}

function buildApexExplosionTickets(
  metricsDesc: NumberMetrics[],
  np: number,
  na: number
): number[][] {
  const presentSorted = metricsDesc.filter((m) => m.wasPresent);
  const absentSorted = metricsDesc.filter((m) => !m.wasPresent);

  const effNp = Math.min(np, presentSorted.length);
  const effNa = Math.min(na, absentSorted.length);
  const m19 = [...presentSorted.slice(0, effNp), ...absentSorted.slice(0, effNa)];

  const apex1Raw = [
    ...presentSorted.slice(0, Math.max(1, effNp - 2)).map((m) => m.num),
    ...absentSorted.slice(0, Math.max(1, effNa - 2)).map((m) => m.num),
  ];
  for (const m of m19) {
    if (apex1Raw.length >= 15) break;
    if (!apex1Raw.includes(m.num)) apex1Raw.push(m.num);
  }
  const apex1 = apex1Raw.slice(0, 15).sort((a, b) => a - b);

  const reservePool = [
    ...presentSorted.slice(Math.max(0, effNp - 2), effNp),
    ...absentSorted.slice(Math.max(0, effNa - 2), effNa),
  ].sort((a, b) => b.score - a.score);

  const tiredInApex1 = new Set(
    m19.filter((m) => apex1.includes(m.num) && m.streak >= 3).map((m) => m.num)
  );
  const apex2Set = new Set(apex1);
  let removed = 0;
  for (const num of apex1) {
    if (tiredInApex1.has(num) && removed < 2) {
      apex2Set.delete(num);
      removed++;
    }
  }
  for (const res of reservePool) {
    if (apex2Set.size >= 15) break;
    if (!apex2Set.has(res.num)) apex2Set.add(res.num);
  }
  for (const m of m19) {
    if (apex2Set.size >= 15) break;
    if (!apex2Set.has(m.num)) apex2Set.add(m.num);
  }
  const apex2 = [...apex2Set].slice(0, 15).sort((a, b) => a - b);

  const apex3Set = new Set(apex1);
  for (let i = 0; i <= apex1.length - 4; i++) {
    if (
      apex1[i + 1] === apex1[i] + 1 &&
      apex1[i + 2] === apex1[i] + 2 &&
      apex1[i + 3] === apex1[i] + 3
    ) {
      apex3Set.delete(apex1[i + 2]);
      const crossReserve =
        reservePool.find((r) => !apex3Set.has(r.num) && CENTRAL_CROSS_LF.has(r.num)) ||
        reservePool.find((r) => !apex3Set.has(r.num));
      if (crossReserve) apex3Set.add(crossReserve.num);
      break;
    }
  }
  for (const m of m19) {
    if (apex3Set.size >= 15) break;
    if (!apex3Set.has(m.num)) apex3Set.add(m.num);
  }
  const apex3 = [...apex3Set].slice(0, 15).sort((a, b) => a - b);

  return [apex1, apex2, apex3];
}

export function generateSupremeTickets(
  req: SupremeRouterInput
): SupremeRouterOutput {
  const drawsDesc = normalizeDrawsDesc(req.draws);
  const latestContest = drawsDesc.at(0)?.contest_number || 0;
  const targetContestNumber = latestContest + 1;

  const regimeInfo = detectRegime5(drawsDesc);
  const baseMetricsDesc = computeNumberMetrics(drawsDesc, regimeInfo);
  const adaptiveInfo = applyAdaptiveLayer({
    drawsDesc,
    regime: regimeInfo.regime,
    metricsDesc: baseMetricsDesc,
    enableAdaptiveLayer: req.enableAdaptiveLayer ?? true,
    lastRep: regimeInfo.lastRep,
    avgRep2: regimeInfo.avgRep2,
  });

  if (adaptiveInfo.isTransition95 && regimeInfo.regime === 'CAÇA') {
    regimeInfo.regime = 'CAÇA-TRANSIÇÃO';
    regimeInfo.targetPresentInMatrix = 12;
    regimeInfo.targetAbsentInMatrix = 7;
    regimeInfo.stateReason += ' | Borda 9.5 detectada -> CAÇA-TRANSIÇÃO (12P+7A)';
  }

  const requestedMode = req.forcedEngine ?? req.mode ?? 'auto';
  const resolvedMode: EngineMode =
    requestedMode === 'auto' ? adaptiveInfo.recommendedEngine : requestedMode;

  const baseAdvice = buildGenerationAdvice(regimeInfo);
  const isPostZeroEconomic =
    targetContestNumber % 10 === 1 && adaptiveInfo.stars <= 3 && !req.diversifyBolao;

  const advice = {
    ...baseAdvice,
    regime: regimeInfo.regime,
    stars: adaptiveInfo.stars,
    alert15Points: adaptiveInfo.alert15Points,
    isPostZeroEconomic,
  };
  const k = Math.max(1, Math.min(100, Number(req.ticketCount || 10)));

  const useEi = req.useEi ?? k >= 8;
  const diversifyBolao = Boolean(req.diversifyBolao);
  const batchNumber = Math.max(1, Number(req.batchNumber || 1));
  const blockedSet = new Set<string>(req.blockedKeys || []);
  const userKey = String(req.userId || 'anon');

  const isBacktest = Boolean(req.isBacktest);
  const userSeed = isBacktest
    ? hashSeed(['backtest-v59-apex-self-healing', latestContest, resolvedMode, k])
    : hashSeed([
        latestContest,
        userKey,
        resolvedMode,
        batchNumber,
        req.variationSeed !== undefined ? Number(req.variationSeed) : Date.now(),
      ]);

    const frontierSeed = isBacktest ? undefined : userSeed;
  let bestOutput: SupremeRouterOutput | null = null;
  const maxRetries = isBacktest ? 1 : 8;

  for (let retry = 0; retry < maxRetries; retry++) {
    const attemptSeed = (userSeed + retry * 7919) >>> 0;

    if (resolvedMode === 'sniper_15') {
      const sniperRes = runSniperEngineV5(
        drawsDesc,
        regimeInfo,
        k,
        attemptSeed,
        useEi,
        batchNumber,
        blockedSet,
        frontierSeed,
        adaptiveInfo.sniperAdaptiveFlags,
        isBacktest
      );

      const expectedMatrixSize =
        blockedSet.size > 24
          ? 20
          : blockedSet.size > 0 || adaptiveInfo.sniperAdaptiveFlags.forceExpandMatrix19
          ? 19
          : 18;

      const audit = evaluateLotQualityV5(sniperRes.tickets, {
        mode: resolvedMode,
        regimeInfo,
        fixedNumbers: sniperRes.fixedNumbers,
        eiNumbers: sniperRes.matrixRes.eiNumbers,
        useEi,
        metricsDesc: sniperRes.metricsDesc,
        blockedKeys: blockedSet,
        sniperTrident18: sniperRes.sniperTrident18,
        expectedMatrixSize,
        requireStrictThirdAnchor: !adaptiveInfo.sniperAdaptiveFlags.softThirdAnchor,
      });

      const currentOutput: SupremeRouterOutput = {
        selectedMode: resolvedMode,
        adaptiveInfo,
        tickets: sniperRes.tickets,
        matrix19: sniperRes.matrixRes.matrix19,
        excluded6: sniperRes.matrixRes.excluded6,
        eiNumbers: sniperRes.matrixRes.eiNumbers,
        fixedNumbers: sniperRes.fixedNumbers,
        leaders: sniperRes.matrixRes.leaders,
        satellites: sniperRes.matrixRes.satellites,
        grid4x4: sniperRes.grid4x4,
        sniperTrident18: sniperRes.sniperTrident18,
        regimeInfo,
        advice,
        audit,
        targetContestNumber,
        appliedBlocks: [
          ...sniperRes.appliedBlocks,
          ...(adaptiveInfo.volatilityGateActive ? ['Adaptive Volatility Gate (M19)'] : []),
          ...(adaptiveInfo.collectiveFatigueActive ? ['Fadiga Coletiva Guard'] : []),
        ],
        mirrorCardIndices: sniperRes.mirrorCardIndices,
        exhaustedBlocked: sniperRes.metricsDesc
          .filter((m) => m.exhaustedBlocked)
          .map((m) => m.num),
      };

      if (!bestOutput || currentOutput.audit.score > bestOutput.audit.score) {
        bestOutput = currentOutput;
      }
      if (currentOutput.audit.passed && currentOutput.audit.score === 10.0) {
        break;
      }
    } else if (resolvedMode === 'v4_1_elastic_full') {
      const elasticRes = runElasticEngineV5(
        drawsDesc,
        regimeInfo,
        k,
        attemptSeed,
        useEi,
        diversifyBolao,
        batchNumber,
        blockedSet,
        frontierSeed,
        adaptiveInfo.adjustedMetricsDesc,
        isBacktest
      );


      const audit = evaluateLotQualityV5(elasticRes.tickets, {
        mode: resolvedMode,
        regimeInfo,
        fixedNumbers: elasticRes.fixedNumbers,
        eiNumbers: elasticRes.matrixRes.eiNumbers,
        useEi,
        metricsDesc: elasticRes.metricsDesc,
        blockedKeys: blockedSet,
        elasticBlocks: elasticRes.elasticBlocks,
      });

      const currentOutput: SupremeRouterOutput = {
        selectedMode: resolvedMode,
        adaptiveInfo,
        tickets: elasticRes.tickets,
        matrix19: elasticRes.matrixRes.matrix19,
        excluded6: elasticRes.matrixRes.excluded6,
        eiNumbers: elasticRes.matrixRes.eiNumbers,
        fixedNumbers: elasticRes.fixedNumbers,
        leaders: elasticRes.matrixRes.leaders,
        satellites: elasticRes.matrixRes.satellites,
        grid4x4: elasticRes.grid4x4,
        regimeInfo,
        advice,
        audit,
        targetContestNumber,
        appliedBlocks: [
          ...elasticRes.appliedBlocks,
          ...(adaptiveInfo.doubleBounceActive
            ? [`Double-Bounce (${adaptiveInfo.doubleBounceNumbers.join(',')})`]
            : []),
          ...(adaptiveInfo.gangorraNumbers.length > 0 ? ['Sensor Gangorra 5x5'] : []),
        ],
        mirrorCardIndices: elasticRes.mirrorCardIndices,
        exhaustedBlocked: elasticRes.metricsDesc
          .filter((m) => m.exhaustedBlocked)
          .map((m) => m.num),
      };

      if (!bestOutput || currentOutput.audit.score > bestOutput.audit.score) {
        bestOutput = currentOutput;
      }
      if (currentOutput.audit.passed && currentOutput.audit.score === 10.0) {
        break;
      }
    } else {
      const pureRes = runPureEngineV5(
        drawsDesc,
        regimeInfo,
        k,
        attemptSeed,
        useEi,
        blockedSet,
        frontierSeed,
        isBacktest
      );


      const audit = evaluateLotQualityV5(pureRes.tickets, {
        mode: resolvedMode,
        regimeInfo,
        fixedNumbers: [],
        eiNumbers: pureRes.matrixRes.eiNumbers,
        useEi,
        metricsDesc: pureRes.metricsDesc,
        blockedKeys: blockedSet,
        grid2x10: pureRes.grid2x10,
      });

      const currentOutput: SupremeRouterOutput = {
        selectedMode: resolvedMode,
        adaptiveInfo,
        tickets: pureRes.tickets,
        matrix19: pureRes.matrixRes.matrix19,
        excluded6: pureRes.matrixRes.excluded6,
        eiNumbers: pureRes.matrixRes.eiNumbers,
        fixedNumbers: [],
        leaders: pureRes.matrixRes.leaders,
        satellites: pureRes.matrixRes.satellites,
        grid4x4: pureRes.grid4x4,
        grid2x10: pureRes.grid2x10,
        regimeInfo,
        advice,
        audit,
        targetContestNumber,
        appliedBlocks: pureRes.appliedBlocks,
        mirrorCardIndices: pureRes.mirrorCardIndices,
        exhaustedBlocked: pureRes.metricsDesc
          .filter((m) => m.exhaustedBlocked)
          .map((m) => m.num),
      };

      if (!bestOutput || currentOutput.audit.score > bestOutput.audit.score) {
        bestOutput = currentOutput;
      }
      if (currentOutput.audit.passed && currentOutput.audit.score === 10.0) {
        break;
      }
    }
  }

  // --- CAMADA FINAL v5.9-APEX: Injeta Extratores 19->15 e Repescagem Moldura #20/#21 (apenas Elástico/Puro) ---
  if (
    bestOutput &&
    bestOutput.tickets.length >= 6 &&
    !diversifyBolao &&
    bestOutput.selectedMode !== 'sniper_15'
  ) {
    const finalTickets = bestOutput.tickets.map((t) => [...t]);
    const apexTickets = buildApexExplosionTickets(
      adaptiveInfo.adjustedMetricsDesc,
      regimeInfo.targetPresentInMatrix,
      regimeInfo.targetAbsentInMatrix
    );

    const apexSlots = Math.min(3, Math.floor(finalTickets.length * 0.25));
    const existingKeys = new Set(finalTickets.map((t) => t.join('-')));
    for (let a = 0; a < apexSlots; a++) {
      const candidate = apexTickets[a];
      const key = candidate.join('-');
      if (candidate.length === 15 && !existingKeys.has(key) && !blockedSet.has(key)) {
        const targetIdx = finalTickets.length - apexSlots + a;
        existingKeys.delete(finalTickets[targetIdx].join('-'));
        finalTickets[targetIdx] = candidate;
        existingKeys.add(key);
      }
    }

    if (req.isProPlan && !isPostZeroEconomic) {
      const border20_21 = adaptiveInfo.adjustedMetricsDesc
        .slice(19, 23)
        .filter((m) => BORDER_LF.has(m.num))
        .slice(0, 2)
        .map((m) => m.num);

      if (border20_21.length > 0 && finalTickets.length > 0) {
        const baseSeedTicket = finalTickets[0];
        const mioloSwap = baseSeedTicket
          .filter((n) => !BORDER_LF.has(n))
          .slice(-border20_21.length);

        const protectedSet = new Set(bestOutput.mirrorCardIndices || []);
        let replaceCursor = finalTickets.length - 1;

        for (let r = 0; r < border20_21.length; r++) {
          const nextSet = new Set(baseSeedTicket);
          nextSet.delete(mioloSwap[r]);
          nextSet.add(border20_21[r]);
          if (nextSet.size === 15) {
            const repTicket = [...nextSet].sort((a, b) => a - b);
            const rKey = repTicket.join('-');
            if (!existingKeys.has(rKey) && !blockedSet.has(rKey)) {
              while (replaceCursor > 0 && protectedSet.has(replaceCursor)) {
                replaceCursor--;
              }
              if (replaceCursor > 0) {
                existingKeys.delete(finalTickets[replaceCursor].join('-'));
                finalTickets[replaceCursor] = repTicket;
                existingKeys.add(rKey);
                replaceCursor--;
              }
            }
          }
        }
      }
    }

    bestOutput = {
      ...bestOutput,
      tickets: finalTickets.slice(0, k),
      appliedBlocks: [
        ...bestOutput.appliedBlocks,
        'v5.9-APEX Extrator (19->15)',
        ...(req.isProPlan && !isPostZeroEconomic ? ['Repescagem Moldura #20/#21'] : []),
      ],
    };
  }

  // --- ÓRBITA DE CONVERGÊNCIA 13->14 E 14->15 (Cartões Gêmeos Hamming = 2) ---
  if (bestOutput && bestOutput.tickets.length >= 8 && !diversifyBolao) {
    const convRes = applyPeakConvergenceV7({
      tickets: bestOutput.tickets,
      metricsDesc: adaptiveInfo.adjustedMetricsDesc,
      regimeInfo,
      fixedNumbers: bestOutput.fixedNumbers || Array.of<number>(),
      eiNumbers: bestOutput.eiNumbers || Array.of<number>(),
      blockedKeys: blockedSet,
    });

    if (convRes.injectedTwinsCount > 0) {

      bestOutput = {
        ...bestOutput,
        tickets: convRes.tickets,
        appliedBlocks: [
          ...bestOutput.appliedBlocks,
          `Órbita Gêmea 14/15 (${convRes.injectedTwinsCount}× H=2)`,
        ],
      };
    }
  }

  return bestOutput!;
}
