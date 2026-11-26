import {
  CustomLabOptions,
  DrawRecord,
  EngineAnalysisResult,
  EngineState,
  GenerationMode,
  NumberScore,
} from './types';

function getRowIndex(n: number): number {
  return Math.floor((n - 1) / 5);
}

function getColIndex(n: number): number {
  return (n - 1) % 5;
}

function getNeighbors(n: number): number[] {
  const neighbors: number[] = [];
  const r = getRowIndex(n);
  const c = getColIndex(n);
  if (r > 0) neighbors.push(n - 5);
  if (r < 4) neighbors.push(n + 5);
  if (c > 0) neighbors.push(n - 1);
  if (c < 4) neighbors.push(n + 1);
  return neighbors;
}

export function analyzeDrawsAndBuildMatrix(
  drawsDesc: DrawRecord[],
  mode: GenerationMode,
  customOptions?: CustomLabOptions
): EngineAnalysisResult {
  if (!drawsDesc || drawsDesc.length === 0) {
    throw new Error('Cadastre pelo menos 1 concurso no banco antes de gerar jogos.');
  }

  const sortedDesc = [...drawsDesc].sort(
    (a, b) => b.contest_number - a.contest_number
  );

  const lastDraw = sortedDesc.at(0)!;
  const prevDraw = sortedDesc.at(1);
  const lastSet = new Set(lastDraw.numbers);

  let lastRepeatedCount = 9;
  if (prevDraw) {
    const prevSet = new Set(prevDraw.numbers);
    lastRepeatedCount = lastDraw.numbers.filter((n) => prevSet.has(n)).length;
  }
  const lastReturningAbsentCount = 15 - lastRepeatedCount;

  const window4 = sortedDesc.slice(0, 4);
  const window8 = sortedDesc.slice(0, 8);

  const rawScores: NumberScore[] = [];

  for (let num = 1; num <= 25; num++) {
    let delay = 0;
    for (const d of sortedDesc) {
      if (d.numbers.includes(num)) break;
      delay++;
    }

    const freqIn4 = window4.filter((d) => d.numbers.includes(num)).length;

    let freqIn8 = 0;
    let maxConsecutiveMissIn8 = 0;
    let currentMissRun = 0;

    for (const d of window8) {
      if (d.numbers.includes(num)) {
        freqIn8++;
        currentMissRun = 0;
      } else {
        currentMissRun++;
        if (currentMissRun > maxConsecutiveMissIn8) {
          maxConsecutiveMissIn8 = currentMissRun;
        }
      }
    }

    const wasPresentLast = lastSet.has(num);
    const isThermic = freqIn4 >= 3;
    const isInertia = freqIn4 === 2 && wasPresentLast;
    const rhythmApproved = freqIn8 >= 4 && maxConsecutiveMissIn8 <= 2;

    // Entropia Espacial Base (Ψ)
    let psiScore = delay * 2.5 + (4 - freqIn4) * 1.8;

    const rIdx = getRowIndex(num);
    const cIdx = getColIndex(num);
    const rowHitsLast = lastDraw.numbers.filter((x) => getRowIndex(x) === rIdx).length;
    const colHitsLast = lastDraw.numbers.filter((x) => getColIndex(x) === cIdx).length;

    if (rowHitsLast <= 1) psiScore += 2.2;
    else if (rowHitsLast >= 4) psiScore -= 1.5;

    if (colHitsLast <= 1) psiScore += 2.2;
    else if (colHitsLast >= 4) psiScore -= 1.5;

    // Efeito Par: bônus para duplas vizinhas ausentes no último sorteio
    if (!wasPresentLast) {
      const hasAbsentNeighbor = getNeighbors(num).some((nb) => !lastSet.has(nb));
      if (hasAbsentNeighbor) {
        psiScore += 1.6;
      }
    }

    rawScores.push({
      number: num,
      psiScore: Number(psiScore.toFixed(2)),
      delay,
      freqIn4,
      freqIn8,
      maxConsecutiveMissIn8,
      isThermic,
      isInertia,
      wasPresentLast,
      rhythmApproved,
    });
  }

  // Máquina de Estados Autônoma (CAÇA vs CRUZEIRO)
  let state: EngineState = 'CRUZEIRO';
  if (mode === 'custom_lab') {
    state = 'CUSTOM';
  } else {
    let inHuntState = false;
    const chronological = [...sortedDesc].reverse();

    for (let i = 1; i < chronological.length; i++) {
      const curr = chronological.at(i)!;
      const prev = chronological.at(i - 1)!;
      const prevS = new Set(prev.numbers);
      const rep = curr.numbers.filter((n) => prevS.has(n)).length;
      const retAbsent = 15 - rep;

      if (rep >= 10) {
        inHuntState = true;
      } else if (retAbsent >= 8) {
        inHuntState = false;
      }
    }

    state = inHuntState ? 'CACA' : 'CRUZEIRO';
  }

  // Seleção da Matriz 19 e das 6 Excluídas
  let matrix19: number[] = [];
  let excluded6: number[] = [];

  if (mode === 'custom_lab' && customOptions) {
    if (customOptions.customMatrix && customOptions.customMatrix.length >= 17) {
      matrix19 = [...customOptions.customMatrix].sort((a, b) => a - b);
    } else {
      const ranked = [...rawScores].sort((a, b) => b.psiScore - a.psiScore);
      matrix19 = ranked
        .slice(0, customOptions.matrixSize)
        .map((s) => s.number)
        .sort((a, b) => a - b);
    }
    const mSet = new Set(matrix19);
    excluded6 = Array.from({ length: 25 }, (_, i) => i + 1).filter(
      (n) => !mSet.has(n)
    );
  } else if (state === 'CACA') {
    // Cláusula de Teto: 10 ausentes invioláveis
    const absents10 = rawScores
      .filter((s) => !s.wasPresentLast)
      .map((s) => s.number);

    const last15Sorted = rawScores
      .filter((s) => s.wasPresentLast)
      .sort((a, b) => b.psiScore - a.psiScore);

    const keptFromLast9 = last15Sorted.slice(0, 9).map((s) => s.number);
    excluded6 = last15Sorted
      .slice(9)
      .map((s) => s.number)
      .sort((a, b) => a - b);

    matrix19 = [...absents10, ...keptFromLast9].sort((a, b) => a - b);
  } else {
    // Modo CRUZEIRO: Corte Ortogonal Anti-Vácuo (2 Saturadas + 2 Intermediárias + 2 Baixa Pressão)
    const saturated = rawScores
      .filter((s) => s.freqIn4 >= 3)
      .sort((a, b) => a.psiScore - b.psiScore);

    const intermediate = rawScores
      .filter((s) => s.freqIn4 === 2)
      .sort((a, b) => a.psiScore - b.psiScore);

    const lowPressure = rawScores
      .filter((s) => s.freqIn4 <= 1 && s.delay === 0)
      .sort((a, b) => a.psiScore - b.psiScore);

    const cutSet = new Set<number>();

    for (const s of saturated.slice(0, 2)) cutSet.add(s.number);
    for (const s of intermediate.slice(0, 2)) cutSet.add(s.number);
    for (const s of lowPressure.slice(0, 2)) cutSet.add(s.number);

    if (cutSet.size < 6) {
      const lowestPsiAll = [...rawScores].sort((a, b) => a.psiScore - b.psiScore);
      for (const s of lowestPsiAll) {
        if (cutSet.size >= 6) break;
        if (!cutSet.has(s.number)) cutSet.add(s.number);
      }
    }

    excluded6 = Array.from(cutSet).sort((a, b) => a - b);
    matrix19 = Array.from({ length: 25 }, (_, i) => i + 1).filter(
      (n) => !cutSet.has(n)
    );
  }

  // Seleção das Fixas
  let fixedNumbers: number[] = [];
  const matrixSet = new Set(matrix19);

  if (mode === 'v4_1_pure') {
    fixedNumbers = [];
  } else if (mode === 'custom_lab' && customOptions) {
    if (customOptions.customFixed && customOptions.customFixed.length > 0) {
      fixedNumbers = customOptions.customFixed
        .filter((n) => matrixSet.has(n))
        .sort((a, b) => a - b);
    } else if (customOptions.fixedCount > 0) {
      const candidates = rawScores
        .filter((s) => matrixSet.has(s.number))
        .sort((a, b) => b.freqIn8 - a.freqIn8 || b.psiScore - a.psiScore);
      fixedNumbers = candidates
        .slice(0, customOptions.fixedCount)
        .map((s) => s.number)
        .sort((a, b) => a - b);
    }
  } else {
    // Modo V4.1 Elástico Full (5 fixas no CAÇA / 6 fixas no CRUZEIRO) + Filtro de Ritmo 8 Concursos
    const targetFixedCount = state === 'CACA' ? 5 : 6;

    const rhythmCandidates = rawScores
      .filter((s) => matrixSet.has(s.number) && s.rhythmApproved)
      .sort((a, b) => {
        const scoreA = (a.isInertia ? 10 : 0) + (a.isThermic ? 8 : 0) + a.freqIn8;
        const scoreB = (b.isInertia ? 10 : 0) + (b.isThermic ? 8 : 0) + b.freqIn8;
        return scoreB - scoreA || b.psiScore - a.psiScore;
      });

    if (state === 'CACA') {
      const absentFix = rhythmCandidates
        .filter((s) => !s.wasPresentLast)
        .slice(0, 2);
      const presentFix = rhythmCandidates
        .filter((s) => s.wasPresentLast)
        .slice(0, targetFixedCount - absentFix.length);
      fixedNumbers = [...absentFix, ...presentFix]
        .map((s) => s.number)
        .sort((a, b) => a - b);
    } else {
      fixedNumbers = rhythmCandidates
        .slice(0, targetFixedCount)
        .map((s) => s.number)
        .sort((a, b) => a - b);
    }

    if (fixedNumbers.length < targetFixedCount) {
      const fixedSet = new Set(fixedNumbers);
      const extra = rawScores
        .filter((s) => matrixSet.has(s.number) && !fixedSet.has(s.number))
        .sort((a, b) => b.freqIn8 - a.freqIn8 || b.psiScore - a.psiScore)
        .slice(0, targetFixedCount - fixedNumbers.length)
        .map((s) => s.number);
      fixedNumbers = [...fixedNumbers, ...extra].sort((a, b) => a - b);
    }
  }

  const fixedSet = new Set(fixedNumbers);
  const variableNumbers = matrix19.filter((n) => !fixedSet.has(n));

  return {
    state,
    lastContestNumber: lastDraw.contest_number,
    targetContestNumber: lastDraw.contest_number + 1,
    lastRepeatedCount,
    lastReturningAbsentCount,
    matrix19,
    excluded6,
    fixedNumbers,
    variableNumbers,
    scores: rawScores,
  };
}
