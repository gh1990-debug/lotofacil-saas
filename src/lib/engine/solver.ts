import { analyzeDrawsAndBuildMatrix } from './entropy-and-state';
import {
  CustomLabOptions,
  DrawRecord,
  EngineAnalysisResult,
  GenerationMode,
  GenerationOutput,
} from './types';

const FRAME_SET = new Set<number>([
  1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 20, 21, 22, 23, 24, 25,
]);

function countOverlap(a: number[], b: number[]): number {
  const setB = new Set(b);
  let count = 0;
  for (const n of a) {
    if (setB.has(n)) count++;
  }
  return count;
}

function checkTopology(
  ticket: number[],
  lastDrawNumbers: number[],
  analysis: EngineAnalysisResult,
  mode: GenerationMode,
  customOptions?: CustomLabOptions
): boolean {
  const opts = customOptions?.filters;

  if (mode !== 'custom_lab' || opts?.parity) {
    const even = ticket.filter((n) => n % 2 === 0).length;
    if (even < 6 || even > 8) return false;
  }

  if (mode !== 'custom_lab' || opts?.frame) {
    const frame = ticket.filter((n) => FRAME_SET.has(n)).length;
    if (frame < 9 || frame > 11) return false;
  }

  if (mode !== 'custom_lab' || opts?.sum) {
    const sum = ticket.reduce((acc, n) => acc + n, 0);
    if (sum < 166 || sum > 228) return false;
  }

  if (mode !== 'custom_lab' || opts?.consecutives) {
    let run = 1;
    for (let i = 1; i < ticket.length; i++) {
      if (ticket.at(i)! === ticket.at(i - 1)! + 1) {
        run++;
        if (run > 4) return false;
      } else {
        run = 1;
      }
    }

    if (mode !== 'custom_lab') {
      for (let idx = 0; idx < 5; idx++) {
        const rowCount = ticket.filter((n) => Math.floor((n - 1) / 5) === idx).length;
        const colCount = ticket.filter((n) => (n - 1) % 5 === idx).length;
        if (rowCount < 2 || rowCount > 4) return false;
        if (colCount < 2 || colCount > 4) return false;
      }
    }
  }

  if (mode !== 'custom_lab' || opts?.repeatedFromPrev) {
    const rep = countOverlap(ticket, lastDrawNumbers);
    if (analysis.state === 'CACA') {
      if (rep < 7 || rep > 8) return false;
    } else if (analysis.state === 'CRUZEIRO') {
      if (rep < 8 || rep > 9) return false;
    } else {
      if (rep < 7 || rep > 10) return false;
    }
  }

  return true;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = copy.at(i)!;
    copy[i] = copy.at(j)!;
    copy[j] = temp;
  }
  return copy;
}

export function generateTicketsEngine(
  drawsDesc: DrawRecord[],
  mode: GenerationMode,
  customOptions?: CustomLabOptions
): GenerationOutput {
  const analysis = analyzeDrawsAndBuildMatrix(drawsDesc, mode, customOptions);
  const lastDraw = [...drawsDesc].sort(
    (a, b) => b.contest_number - a.contest_number
  ).at(0)!;

  const targetCount =
    mode === 'custom_lab' && customOptions
      ? Math.min(Math.max(1, customOptions.ticketCount), 100)
      : 5;

  const minDelta =
    mode === 'custom_lab' && customOptions
      ? customOptions.filters.minDistanceDelta
      : 3;

  const maxOverlapAllowed = 15 - minDelta;
  const neededFromVariables = 15 - analysis.fixedNumbers.length;

  if (neededFromVariables < 0 || analysis.variableNumbers.length < neededFromVariables) {
    throw new Error('Configuração de matriz e fixas insuficiente para formar 15 dezenas.');
  }

  const tickets: number[][] = [];
  const maxAttempts = 25000;

  for (let attempt = 0; attempt < maxAttempts && tickets.length < targetCount; attempt++) {
    const pickedVars = shuffleArray(analysis.variableNumbers).slice(0, neededFromVariables);
    const candidate = [...analysis.fixedNumbers, ...pickedVars].sort((a, b) => a - b);

    if (!checkTopology(candidate, lastDraw.numbers, analysis, mode, customOptions)) {
      continue;
    }

    if (minDelta > 0) {
      const collides = tickets.some((existing) => countOverlap(existing, candidate) > maxOverlapAllowed);
      if (collides) continue;
    }

    if (tickets.length === targetCount - 1 && targetCount >= 3) {
      const testPool = [...tickets, candidate];
      const fixedSet = new Set(analysis.fixedNumbers);
      const hasExtraFixed = analysis.variableNumbers.some((v) =>
        testPool.every((t) => t.includes(v) && !fixedSet.has(v))
      );
      if (hasExtraFixed) continue;
    }

    tickets.push(candidate);
  }

  if (tickets.length < targetCount) {
    for (let attempt = 0; attempt < 10000 && tickets.length < targetCount; attempt++) {
      const pickedVars = shuffleArray(analysis.variableNumbers).slice(0, neededFromVariables);
      const candidate = [...analysis.fixedNumbers, ...pickedVars].sort((a, b) => a - b);

      const isDuplicate = tickets.some((existing) => countOverlap(existing, candidate) === 15);
      if (!isDuplicate) {
        tickets.push(candidate);
      }
    }
  }

  return {
    analysis,
    tickets,
  };
}
