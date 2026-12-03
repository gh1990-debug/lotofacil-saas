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
export * from './adaptive/AdaptiveLayer';
export * from './adaptive/engine-router';

import { generateSupremeTickets } from './adaptive/engine-router';
import { LotoEngineInput, LotoEngineOutput } from './types';

export function runLotoEngineV5(
  params: LotoEngineInput & { enableAdaptiveLayer?: boolean }
): LotoEngineOutput {
  return generateSupremeTickets({
    ...params,
    forcedEngine: params.mode,
    enableAdaptiveLayer: params.enableAdaptiveLayer ?? true,
  });
}
