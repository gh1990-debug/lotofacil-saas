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
  ticketSize: number,
  customOptions?: CustomLabOptions
): boolean {
  const opts = customOptions?.filters;
  const scale = ticketSize / 15;

  if (mode !== 'custom_lab' || opts?.parity) {
    const even = ticket.filter((n) => n % 2 === 0).length;
    const minEven = Math.floor(6 * scale);
    const maxEven = Math.ceil(8.5 * scale);
    if (even < minEven || even > maxEven) return false;
  }

  if (mode !== 'custom_lab' || opts?.frame) {
    const frame = ticket.filter((n) => FRAME_SET.has(n)).length;
    const minFrame = Math.floor(9 * scale);
    const maxFrame = Math.ceil(11.5 * scale);
    if (frame < minFrame || frame > maxFrame) return false;
  }

  if (mode !== 'custom_lab' || opts?.sum) {
    const sum = ticket.reduce((acc, n) => acc + n, 0);
    const minSum = Math.floor(166 * scale);
    const maxSum = Math.ceil(228 * scale);
    if (sum < minSum || sum > maxSum) return false;
  }

  if (mode !== 'custom_lab' || opts?.consecutives) {
    let run = 1;
    const maxRunAllowed = ticketSize >= 18 ? 6 : ticketSize >= 16 ? 5 : 4;
    for (let i = 1; i < ticket.length; i++) {
      if (ticket.at(i)! === ticket.at(i - 1)! + 1) {
        run++;
        if (run > maxRunAllowed) return false;
      } else {
        run = 1;
      }
    }
  }

  if (mode !== 'custom_lab' || opts?.repeatedFromPrev) {
    const rep = countOverlap(ticket, lastDrawNumbers);
    const minRep = Math.floor(7 * scale);
    const maxRep = Math.ceil(9.5 * scale);
    if (rep < minRep || rep > maxRep) return false;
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
  const ticketSize = Math.min(Math.max(15, customOptions?.ticketSize ?? 15), 20);
  const analysis = analyzeDrawsAndBuildMatrix(drawsDesc, mode, customOptions);

  // Expande a matriz base proporcionalmente se o cliente escolheu 16 a 20 dezenas por cartão
  const minMatrixNeeded = Math.min(25, Math.max(analysis.matrix19.length, ticketSize + 2));
  let poolMatrix = [...analysis.matrix19];

  if (poolMatrix.length < minMatrixNeeded) {
    const existingSet = new Set(poolMatrix);
    const rankedExtra = [...analysis.scores]
      .filter((s) => !existingSet.has(s.number))
      .sort((a, b) => b.psiScore - a.psiScore)
      .slice(0, minMatrixNeeded - poolMatrix.length)
      .map((s) => s.number);
    poolMatrix = [...poolMatrix, ...rankedExtra].sort((a, b) => a - b);
  }

  const fixedSet = new Set(analysis.fixedNumbers);
  const variablePool = poolMatrix.filter((n) => !fixedSet.has(n));

  const lastDraw = [...drawsDesc]
    .sort((a, b) => b.contest_number - a.contest_number)
    .at(0)!;

  const requestedCount = customOptions?.ticketCount ?? 5;
  const targetCount = Math.min(Math.max(1, requestedCount), 100);
  const minDelta = ticketSize >= 18 ? 2 : 3;
  const maxOverlapAllowed = ticketSize - minDelta;
  const neededFromVariables = ticketSize - analysis.fixedNumbers.length;

  if (neededFromVariables < 0 || variablePool.length < neededFromVariables) {
    throw new Error('Ajuste o tamanho da matriz para comportar as dezenas escolhidas.');
  }

  const tickets: number[][] = [];
  const maxAttempts = 25000;

  for (let attempt = 0; attempt < maxAttempts && tickets.length < targetCount; attempt++) {
    const pickedVars = shuffleArray(variablePool).slice(0, neededFromVariables);
    const candidate = [...analysis.fixedNumbers, ...pickedVars].sort((a, b) => a - b);

    if (!checkTopology(candidate, lastDraw.numbers, analysis, mode, ticketSize, customOptions)) {
      continue;
    }

    const collides = tickets.some((existing) => countOverlap(existing, candidate) > maxOverlapAllowed);
    if (collides) continue;

    tickets.push(candidate);
  }

  if (tickets.length < targetCount) {
    for (let attempt = 0; attempt < 10000 && tickets.length < targetCount; attempt++) {
      const pickedVars = shuffleArray(variablePool).slice(0, neededFromVariables);
      const candidate = [...analysis.fixedNumbers, ...pickedVars].sort((a, b) => a - b);
      const isDuplicate = tickets.some((existing) => countOverlap(existing, candidate) === ticketSize);
      if (!isDuplicate) {
        tickets.push(candidate);
      }
    }
  }

  return {
    analysis: {
      ...analysis,
      matrix19: poolMatrix,
      variableNumbers: variablePool,
    },
    tickets,
  };
}
