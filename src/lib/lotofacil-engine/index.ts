export * from './types';
export * from './core';
export * from './anomaly-mutator';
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

  // Determinismo no Backtest vs Rotação Inédita por Clique na UI
  const baseSeed = params.isBacktest
    ? hashSeed(['backtest-v5', latestContest, params.mode, k])
    : params.variationSeed !== undefined
    ? hashSeed([Number(params.variationSeed), latestContest, params.mode, batchNumber])
    : hashSeed([latestContest, params.mode, batchNumber]);

  let bestOutput: LotoEngineOutput | null = null;

  // Trava de Garantia 10.0 / 10.0 (Auto-Retry até 5 tentativas)
  for (let retry = 0; retry < 5; retry++) {
    const attemptSeed = (baseSeed + retry * 7919) >>> 0;

    const engineRes =
      params.mode === 'sniper_15'
        ? runSniperEngineV5(drawsDesc, regimeInfo, k, attemptSeed, useEi)
        : params.mode === 'v4_1_elastic_full'
        ? runElasticEngineV5(
            drawsDesc,
            regimeInfo,
            k,
            attemptSeed,
            useEi,
            diversifyBolao,
            batchNumber
          )
        : runPureEngineV5(drawsDesc, regimeInfo, k, attemptSeed, useEi);

    const audit = evaluateLotQualityV5(engineRes.tickets, {
      mode: params.mode,
      regimeInfo,
      fixedNumbers: engineRes.fixedNumbers,
      eiNumbers: engineRes.matrixRes.eiNumbers,
      useEi,
      metricsDesc: engineRes.metricsDesc,
    });

    const exhaustedBlocked = engineRes.metricsDesc
      .filter((m) => m.exhaustedBlocked)
      .map((m) => m.num);

    const currentOutput: LotoEngineOutput = {
      tickets: engineRes.tickets,
      matrix19: engineRes.matrixRes.matrix19,
      excluded6: engineRes.matrixRes.excluded6,
      eiNumbers: engineRes.matrixRes.eiNumbers,
      fixedNumbers: engineRes.fixedNumbers,
      leaders: engineRes.matrixRes.leaders,
      satellites: engineRes.matrixRes.satellites,
      grid4x4: engineRes.grid4x4,
      regimeInfo,
      advice,
      audit,
      targetContestNumber,
      appliedBlocks: engineRes.appliedBlocks,
      mirrorCardIndices: engineRes.mirrorCardIndices,
      exhaustedBlocked,
    };

    if (!bestOutput || currentOutput.audit.score > bestOutput.audit.score) {
      bestOutput = currentOutput;
    }

    if (currentOutput.audit.passed && currentOutput.audit.score === 10.0) {
      return currentOutput;
    }
  }

  return bestOutput!;
}
