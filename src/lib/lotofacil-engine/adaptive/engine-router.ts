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
import { EngineMode, LotoEngineInput, LotoEngineOutput } from '../types';
import { AdaptiveLayerResult, applyAdaptiveLayer } from './AdaptiveLayer';

export interface SupremeRouterInput extends Omit<LotoEngineInput, 'mode'> {
  mode?: EngineMode | 'auto';
  forcedEngine?: EngineMode | 'auto';
  enableAdaptiveLayer?: boolean;
}

export interface SupremeRouterOutput extends LotoEngineOutput {
  selectedMode: EngineMode;
  adaptiveInfo: AdaptiveLayerResult;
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
  });

  const requestedMode = req.forcedEngine ?? req.mode ?? 'auto';
  const resolvedMode: EngineMode =
    requestedMode === 'auto' ? adaptiveInfo.recommendedEngine : requestedMode;

  const advice = buildGenerationAdvice(regimeInfo);
  const k = Math.max(1, Math.min(100, Number(req.ticketCount || 10)));
  const useEi = req.useEi ?? k >= 8;
  const diversifyBolao = Boolean(req.diversifyBolao);
  const batchNumber = Math.max(1, Number(req.batchNumber || 1));
  const blockedSet = new Set<string>(req.blockedKeys || []);
  const userKey = String(req.userId || 'anon');

  const isBacktest = Boolean(req.isBacktest);
  const userSeed = isBacktest
    ? hashSeed(['backtest-v53-supreme-adaptive', latestContest, resolvedMode, k])
    : hashSeed([
        latestContest,
        userKey,
        resolvedMode,
        batchNumber,
        req.variationSeed !== undefined ? Number(req.variationSeed) : Date.now(),
      ]);

  const frontierSeed = isBacktest ? undefined : userSeed;
  let bestOutput: SupremeRouterOutput | null = null;
  const maxRetries = 8;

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
        adaptiveInfo.sniperAdaptiveFlags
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
        return currentOutput;
      }
    } else if (resolvedMode === 'v4_1_elastic_full') {
      const preRankedOverride = adaptiveInfo.doubleBounceActive
        ? adaptiveInfo.adjustedMetricsDesc
        : undefined;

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
        preRankedOverride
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
        return currentOutput;
      }
    } else {
      const pureRes = runPureEngineV5(
        drawsDesc,
        regimeInfo,
        k,
        attemptSeed,
        useEi,
        blockedSet,
        frontierSeed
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
        return currentOutput;
      }
    }
  }

  return bestOutput!;
}
