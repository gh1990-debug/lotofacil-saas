import { auditElasticLot } from './auditor-elastic';
import { auditPureLot } from './auditor-pure';
import { auditSniperLot } from './auditor-sniper';
import { ElasticBlocks4 } from './engine-elastic';
import {
  AuditReport,
  EngineMode,
  Grid2x10,
  NumberMetrics,
  RegimeDetection,
  SniperTrident18,
} from './types';

export interface AuditContext {
  mode: EngineMode;
  regimeInfo: RegimeDetection;
  fixedNumbers: number[];
  eiNumbers: number[];
  useEi: boolean;
  metricsDesc: NumberMetrics[];
  blockedKeys?: Set<string>;
  grid2x10?: Grid2x10;
  elasticBlocks?: ElasticBlocks4;
  sniperTrident18?: SniperTrident18;
  expectedMatrixSize?: number;
  requireStrictThirdAnchor?: boolean;
}


export function evaluateLotQualityV5(
  tickets: number[][],
  context: AuditContext
): AuditReport {
  if (context.mode === 'v4_1_pure') {
    return auditPureLot(tickets, context);
  }
  if (context.mode === 'v4_1_elastic_full') {
    return auditElasticLot(tickets, context);
  }
  return auditSniperLot(tickets, context);
}
