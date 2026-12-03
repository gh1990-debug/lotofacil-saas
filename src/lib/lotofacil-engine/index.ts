export * from './types';
export * from './core';
export * from './anomaly-mutator';
export * from './auditor-pure';
export * from './auditor-elastic';
export * from './auditor-sniper';
export * from './quality-auditor';
export * from './engine-pure';
export * from './engine-elastic';
export * from './engine-sniper';

import {
  buildGenerationAdvice,
  detectRegime5,
  hashSeed,
  normalizeDrawsDesc,
} from './core';
import { runElasticEngineV5 } from './engine-elastic';
import { runPureEngineV5 } from './engine-pure';
import { runSniperEngineV5 } from './engine-sniper';
import { evaluateLotQualityV5 } from './quality-auditor';
import { LotoEngineInput, LotoEngineOutput } from './types';

export function runLotoEngineV5(params: LotoEngineInput): LotoEngineOutput {
  const drawsDesc = normalizeDrawsDesc(params.draws);
  const latestContest = drawsDesc.at(0)?.contest_number || 0;
  const targetContestNumber = latestContest + 1;

  const regimeInfo = detectRegime5(drawsDesc);
  const advice = buildGenerationAdvice(regimeInfo);

  const k = Math.max(1, Math.min(100, Number(params.ticketCount || 10)));
  const useEi = params.useEi ?? k >= 8;
  const diversifyBolao = Boolean(params.diversifyBolao);
  const batchNumber = Math.max(1, Number(params.batchNumber || 1));
  const blockedSet = new Set<string>(params.blockedKeys || []);
  const userKey = String(params.userId || 'anon');

  const isBacktest = Boolean(params.isBacktest);
  const userSeed = isBacktest
    ? hashSeed(['backtest-v53-supreme', latestContest, params.mode, k])
    : hashSeed([
        latestContest,
        userKey,
        params.mode,
        batchNumber,
        params.variationSeed !== undefined ? Number(params.variationSeed) : Date.now(),
      ]);

  const frontierSeed = isBacktest ? undefined : userSeed;

  let bestOutput: LotoEngineOutput | null = null;
  const maxRetries = 8;

  for (let retry = 0; retry < maxRetries; retry++) {
    const attemptSeed = (userSeed + retry * 7919) >>> 0;

    if (params.mode === 'sniper_15') {
      const sniperRes = runSniperEngineV5(
        drawsDesc,
        regimeInfo,
        k,
        attemptSeed,
        useEi,
        batchNumber,
        blockedSet,
        frontierSeed
      );
      const audit = evaluateLotQualityV5(sniperRes.tickets, {
        mode: params.mode,
        regimeInfo,
        fixedNumbers: sniperRes.fixedNumbers,
        eiNumbers: sniperRes.matrixRes.eiNumbers,
        useEi,
        metricsDesc: sniperRes.metricsDesc,
        blockedKeys: blockedSet,
        sniperTrident18: sniperRes.sniperTrident18,
      });
      const currentOutput: LotoEngineOutput = {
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
        appliedBlocks: sniperRes.appliedBlocks,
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
    } else if (params.mode === 'v4_1_elastic_full') {
      const elasticRes = runElasticEngineV5(
        drawsDesc,
        regimeInfo,
        k,
        attemptSeed,
        useEi,
        diversifyBolao,
        batchNumber,
        blockedSet,
        frontierSeed
      );
      const audit = evaluateLotQualityV5(elasticRes.tickets, {
        mode: params.mode,
        regimeInfo,
        fixedNumbers: elasticRes.fixedNumbers,
        eiNumbers: elasticRes.matrixRes.eiNumbers,
        useEi,
        metricsDesc: elasticRes.metricsDesc,
        blockedKeys: blockedSet,
        elasticBlocks: elasticRes.elasticBlocks,
      });
      const currentOutput: LotoEngineOutput = {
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
        appliedBlocks: elasticRes.appliedBlocks,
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
        mode: params.mode,
        regimeInfo,
        fixedNumbers: [],
        eiNumbers: pureRes.matrixRes.eiNumbers,
        useEi,
        metricsDesc: pureRes.metricsDesc,
        blockedKeys: blockedSet,
        grid2x10: pureRes.grid2x10,
      });
      const currentOutput: LotoEngineOutput = {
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
