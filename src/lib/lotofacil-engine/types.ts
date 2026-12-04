export type Regime5 =
  | 'CAÇA'
  | 'CAÇA-TRANSIÇÃO'
  | 'CAÇA-RESSACA'
  | 'REBOTE-DE-FUNDO'
  | 'CRUZEIRO-PROFUNDO'
  | 'CRUZEIRO-NEUTRO';

export type EngineMode =
  | 'v4_1_pure'
  | 'v4_1_elastic_full'
  | 'sniper_15'
  | 'custom_lab';

export type BadgeColor = 'emerald' | 'amber' | 'cyan' | 'indigo' | 'slate';

export interface HistoricalDraw {
  contest_number: number;
  numbers: number[];
  draw_date?: string;
}

export interface NumberMetrics {
  num: number;
  freq4: number;
  freq8: number;
  freq15: number;
  freq30: number;
  jejum: number;
  streak: number;
  wasPresent: boolean;
  neighborsCount: number;
  row: number;
  col: number;
  isFrame: boolean;
  isPrime: boolean;
  score: number;
  exhaustedBlocked: boolean;
  leaderImmune: boolean;
}

export interface Matrix19Result {
  matrix19: number[];
  excluded6: number[];
  eiNumbers: number[];
  leaders: number[];
  satellites: number[];
  presentCount: number;
  absentCount: number;
  thirdsSplit: [number, number, number];
}

export interface Grid4x4 {
  q1: number[];
  q2: number[];
  q3: number[];
  q4: number[];
  all16: number[];
}

export interface Grid2x10 {
  b1: number[];
  b2: number[];
  b3: number[];
  b4: number[];
  b5: number[];
  all20: number[];
}

export interface SniperTrident18 {
  fA: number;
  fB: number;
  fC1: number;
  fC2: number;
  fixedA: number[];
  fixedB: number[];
  varsA: number[];
  varsB: number[];
  f1A: number[];
  f2A: number[];
  f3A: number[];
  f1B: number[];
  f2B: number[];
  f3B: number[];
  excluded6: number[];
  eiNumbers: number[];
  sumRange: [number, number];
  preferEven: boolean | null;
}

export interface RegimeDetection {
  regime: Regime5;
  legacyState: 'CACA' | 'CRUZEIRO';
  lastRep: number;
  prevRep: number;
  avgRep2: number;
  stateReason: string;
  weights: {
    w4: number;
    w8: number;
    w15: number;
    w30: number;
  };
  targetPresentInMatrix: number;
  targetAbsentInMatrix: number;
  targetCrossers: number;
}

export interface GenerationAdvice {
  regime: Regime5;
  badgeLabel: string;
  badgeColor: BadgeColor;
  recommendedMotors: EngineMode[];
  primaryEngineTip: string;
  lastRep: number;
  avgRep2: number;
  stars?: 1 | 2 | 3 | 4 | 5;
  alert15Points?: boolean;
  isPostZeroEconomic?: boolean;
}

export interface AuditReport {
  score: number;
  passed: boolean;
  warnings: string[];
  minPairwiseHamming: number;
  maxVarAppearances: number;
  maxAllowedVarAppearances: number;
  asymmetryRatio: number;
  avgCrossers: number;
  targetCrossers: number;
}

export interface LotoEngineInput {
  draws: HistoricalDraw[];
  mode: EngineMode;
  ticketCount: number;
  ticketSize?: number;
  userId?: string;
  variationSeed?: number;
  useEi?: boolean;
  diversifyBolao?: boolean;
  batchNumber?: number;
  isBacktest?: boolean;
  blockedKeys?: string[];
  isProPlan?: boolean;
  customOptions?: {
    matrixSize?: number;
    fixedCount?: number;
  };
}

export interface LotoEngineOutput {
  tickets: number[][];
  matrix19: number[];
  excluded6: number[];
  eiNumbers: number[];
  fixedNumbers: number[];
  leaders: number[];
  satellites: number[];
  grid4x4: Grid4x4;
  grid2x10?: Grid2x10;
  sniperTrident18?: SniperTrident18;
  regimeInfo: RegimeDetection;
  advice: GenerationAdvice;
  audit: AuditReport;
  targetContestNumber: number;
  appliedBlocks: string[];
  mirrorCardIndices: number[];
  exhaustedBlocked: number[];
}
