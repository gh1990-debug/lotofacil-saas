export type GenerationMode = 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab';
export type EngineState = 'CACA' | 'CRUZEIRO' | 'CUSTOM';

export interface DrawRecord {
  contest_number: number;
  draw_date: string;
  numbers: number[];
  repeated_from_prev: number | null;
}

export interface NumberScore {
  number: number;
  psiScore: number;
  delay: number;
  freqIn4: number;
  freqIn8: number;
  maxConsecutiveMissIn8: number;
  isThermic: boolean;
  isInertia: boolean;
  wasPresentLast: boolean;
  rhythmApproved: boolean;
}

export interface CustomLabOptions {
  matrixSize: number;
  customMatrix?: number[];
  fixedCount: number;
  customFixed?: number[];
  ticketCount: number;
  ticketSize?: number;
  filters: {
    parity: boolean;
    frame: boolean;
    sum: boolean;
    consecutives: boolean;
    repeatedFromPrev: boolean;
    minDistanceDelta: number;
  };
}

export interface EngineAnalysisResult {
  state: EngineState;
  lastContestNumber: number;
  targetContestNumber: number;
  lastRepeatedCount: number;
  lastReturningAbsentCount: number;
  matrix19: number[];
  excluded6: number[];
  fixedNumbers: number[];
  variableNumbers: number[];
  scores: NumberScore[];
}

export interface GenerationOutput {
  analysis: EngineAnalysisResult;
  tickets: number[][];
}
