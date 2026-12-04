import { normalizeDrawsDesc } from '../core';
import {
  EngineMode,
  HistoricalDraw,
  NumberMetrics,
  RegimeDetection,
} from '../types';

export type Regime5Type = RegimeDetection['regime'];

export interface AdaptiveLayerResult {
  enableAdaptiveLayer: boolean;
  leaderHitRate6: number;
  volatilityGateActive: boolean;
  collectiveFatigueActive: boolean;
  isTransition95: boolean;
  selfHealingDriftActive: boolean;
  stars: 1 | 2 | 3 | 4 | 5;
  alert15Points: boolean;
  doubleBounceActive: boolean;
  doubleBounceNumbers: number[];
  gangorraNumbers: number[];
  harmonicNumbers: number[];
  recommendedEngine: EngineMode;
  adjustedMetricsDesc: NumberMetrics[];
  sniperAdaptiveFlags: {
    forceExpandMatrix19: boolean;
    softThirdAnchor: boolean;
  };
}

/**
 * Sensor A: Avalia os últimos 6 concursos fechados (t-6 a t-1) e calcula
 * o percentual de dezenas líderes (freq15 >= 11 na janela anterior) que
 * realmente saíram no concurso seguinte.
 */
export function computeLeaderHitRate6(drawsDesc: HistoricalDraw[]): number {
  const ordered = normalizeDrawsDesc(drawsDesc);
  if (ordered.length < 22) return 0.65;

  let totalLeaders = 0;
  let totalHits = 0;

  for (let offset = 0; offset < 6; offset++) {
    const targetDraw = ordered.at(offset);
    const window15 = ordered.slice(offset + 1, offset + 16);
    if (!targetDraw || window15.length < 15) break;

    const targetSet = new Set(targetDraw.numbers);
    for (let num = 1; num <= 25; num++) {
      let freq15 = 0;
      for (const d of window15) {
        if (d.numbers.includes(num)) freq15++;
      }
      if (freq15 >= 11) {
        totalLeaders++;
        if (targetSet.has(num)) totalHits++;
      }
    }
  }

  if (totalLeaders === 0) return 0.6;
  return Number((totalHits / totalLeaders).toFixed(4));
}

/**
 * Sensor Self-Healing: Mede a deriva térmica nos últimos 15 concursos.
 * Se a retenção média estiver abaixo de 8.65, ativa expansão de transição.
 */
export function computeSelfHealingDrift(drawsDesc: HistoricalDraw[]): boolean {
  const ordered = normalizeDrawsDesc(drawsDesc);
  if (ordered.length < 16) return false;
  let sumRep = 0;
  for (let i = 0; i < 15; i++) {
    const sA = new Set(ordered[i].numbers);
    const rep = ordered[i + 1].numbers.filter((n) => sA.has(n)).length;
    sumRep += rep;
  }
  return sumRep / 15 < 8.65;
}

/**
 * Roteador Especialista por Regime Térmico
 */
export function getSpecialistEngine(regime: Regime5Type): EngineMode {
  if (
    regime === 'CAÇA' ||
    regime === 'CAÇA-TRANSIÇÃO' ||
    regime === 'REBOTE-DE-FUNDO'
  ) {
    return 'sniper_15';
  }
  if (regime === 'CAÇA-RESSACA' || regime === 'CRUZEIRO-PROFUNDO') {
    return 'v4_1_elastic_full';
  }
  return 'v4_1_pure';
}

/**
 * Pré-condicionador não-invasivo v5.9-APEX SELF-HEALING
 * Acopla: Fadiga Coletiva, Borda 9.5 (CAÇA-TRANSIÇÃO), Gangorra (jejum===1),
 * Pulso Harmônico (1-0-1-0-1) e Rebote Espacial 5x5 (Linha/Coluna <= 1).
 */
export function applyAdaptiveLayer(params: {
  drawsDesc: HistoricalDraw[];
  regime: Regime5Type;
  metricsDesc: NumberMetrics[];
  enableAdaptiveLayer?: boolean;
  lastRep?: number;
  avgRep2?: number;
}): AdaptiveLayerResult {
  const enabled = params.enableAdaptiveLayer ?? true;
  const ordered = normalizeDrawsDesc(params.drawsDesc);
  const lastRep = params.lastRep ?? 9;
  const avgRep2 = params.avgRep2 ?? 9;

  // Detecta Borda 9.5 (CAÇA-TRANSIÇÃO)
  const isTransition95 =
    params.regime === 'CAÇA-TRANSIÇÃO' ||
    (params.regime === 'CAÇA' && avgRep2 >= 9.5 && avgRep2 < 10.0);

  // Detecta Fadiga Coletiva Presente (>= 6 dezenas em t-1 com streak >= 3)
  const tiredCount = params.metricsDesc.filter(
    (m) => m.wasPresent && m.streak >= 3
  ).length;
  const collectiveFatigueActive = tiredCount >= 6;

  // Sensor Self-Healing
  const selfHealingDriftActive = computeSelfHealingDrift(ordered);

  // Classificação de Estrelas (1..5) e Alerta Relâmpago de 15 Pontos
  let stars: 1 | 2 | 3 | 4 | 5 = 3;
  if (params.regime === 'CAÇA-RESSACA') stars = 5;
  else if (params.regime === 'REBOTE-DE-FUNDO') stars = lastRep <= 6 ? 5 : 4;
  else if (params.regime === 'CAÇA' && !isTransition95) stars = 5;
  else if (isTransition95) stars = collectiveFatigueActive ? 3 : 4;
  else if (params.regime === 'CRUZEIRO-PROFUNDO') stars = 3;
  else stars = 1;

  const alert15Points =
    params.regime === 'CAÇA' && !isTransition95 && !collectiveFatigueActive;

  const recommendedEngine = getSpecialistEngine(
    isTransition95 ? 'CAÇA-TRANSIÇÃO' : params.regime
  );

  if (!enabled) {
    return {
      enableAdaptiveLayer: false,
      leaderHitRate6: 0,
      volatilityGateActive: false,
      collectiveFatigueActive: false,
      isTransition95: false,
      selfHealingDriftActive: false,
      stars,
      alert15Points: false,
      doubleBounceActive: false,
      doubleBounceNumbers: [],
      gangorraNumbers: [],
      harmonicNumbers: [],
      recommendedEngine,
      adjustedMetricsDesc: params.metricsDesc,
      sniperAdaptiveFlags: {
        forceExpandMatrix19: false,
        softThirdAnchor: false,
      },
    };
  }

  // Sensor A: Leader Hit-Rate 6
  const leaderHitRate6 = computeLeaderHitRate6(ordered);
  const volatilityGateActive =
    leaderHitRate6 < 0.55 ||
    collectiveFatigueActive ||
    isTransition95 ||
    selfHealingDriftActive;

  // Sensor B: Double-Bounce Detector (!wasPresent && jejum === 2 && freq30 >= 18)
  const doubleBounceCandidates = params.metricsDesc
    .filter((m) => !m.wasPresent && m.jejum === 2 && m.freq30 >= 18)
    .sort((a, b) => b.score - a.score || b.freq30 - a.freq30 || a.num - b.num);

  const doubleBounceActive = doubleBounceCandidates.length >= 2;
  const doubleBounceNumbers = doubleBounceActive
    ? doubleBounceCandidates.slice(0, 2).map((m) => m.num)
    : [];

  // Sensor C: Rebote Espacial 5x5 (Linha ou Coluna <= 1 acerto em t-1)
  const rowLastCounts: number[] = Array(5).fill(0);
  const colLastCounts: number[] = Array(5).fill(0);
  if (ordered[0]) {
    for (const n of ordered[0].numbers) {
      rowLastCounts[Math.floor((n - 1) / 5)]++;
      colLastCounts[(n - 1) % 5]++;
    }
  }

  const boostDoubleSet = new Set(doubleBounceNumbers);
  const gangorraNumbers: number[] = [];
  const harmonicNumbers: number[] = [];

  const adjustedMetricsDesc = params.metricsDesc
    .map((m) => {
      let delta = 0;

      // 1. Double-Bounce (+0.08)
      if (boostDoubleSet.has(m.num)) delta += 0.08;

      // 2. Sensor Gangorra T-2 -> T (jejum === 1)
      if (!m.wasPresent && m.jejum === 1 && m.freq30 >= 16) {
        delta += isTransition95 || collectiveFatigueActive ? 0.12 : 0.08;
        gangorraNumbers.push(m.num);
      }

      // 3. Pulso Harmônico (1-0-1-0-1 em t-1, t-3, t-5)
      if (
        ordered.length >= 5 &&
        ordered[0].numbers.includes(m.num) &&
        !ordered[1].numbers.includes(m.num) &&
        ordered[2].numbers.includes(m.num) &&
        !ordered[3].numbers.includes(m.num) &&
        ordered[4].numbers.includes(m.num)
      ) {
        delta += 0.08;
        harmonicNumbers.push(m.num);
      }

      // 4. Rebote Espacial 5x5 (Linha/Coluna <= 1 em t-1 -> +0.11)
      const r = Math.floor((m.num - 1) / 5);
      const c = (m.num - 1) % 5;
      if (rowLastCounts[r] <= 1 || colLastCounts[c] <= 1) {
        delta += 0.11;
      }

      // 5. Penalidade de Fadiga Coletiva para sequências >= 4
      if (collectiveFatigueActive && m.wasPresent && m.streak >= 4) {
        delta -= 0.14;
      }

      return {
        ...m,
        score: Number((m.score + delta).toFixed(5)),
      };
    })
    .sort((a, b) => b.score - a.score || a.num - b.num);

  return {
    enableAdaptiveLayer: true,
    leaderHitRate6,
    volatilityGateActive,
    collectiveFatigueActive,
    isTransition95,
    selfHealingDriftActive,
    stars,
    alert15Points,
    doubleBounceActive,
    doubleBounceNumbers,
    gangorraNumbers,
    harmonicNumbers,
    recommendedEngine,
    adjustedMetricsDesc,
    sniperAdaptiveFlags: {
      forceExpandMatrix19: volatilityGateActive,
      softThirdAnchor: volatilityGateActive,
    },
  };
}
