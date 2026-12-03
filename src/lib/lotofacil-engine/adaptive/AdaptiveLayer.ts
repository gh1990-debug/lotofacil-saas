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
  doubleBounceActive: boolean;
  doubleBounceNumbers: number[];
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
 * Roteador Especialista por Regime Térmico
 */
export function getSpecialistEngine(regime: Regime5Type): EngineMode {
  if (regime === 'CAÇA' || regime === 'REBOTE-DE-FUNDO') {
    return 'sniper_15';
  }
  if (regime === 'CAÇA-RESSACA' || regime === 'CRUZEIRO-PROFUNDO') {
    return 'v4_1_elastic_full';
  }
  return 'v4_1_pure';
}

/**
 * Pré-condicionador não-invasivo (Decorator / Middleware)
 */
export function applyAdaptiveLayer(params: {
  drawsDesc: HistoricalDraw[];
  regime: Regime5Type;
  metricsDesc: NumberMetrics[];
  enableAdaptiveLayer?: boolean;
}): AdaptiveLayerResult {
  const enabled = params.enableAdaptiveLayer ?? true;
  const recommendedEngine = getSpecialistEngine(params.regime);

  if (!enabled) {
    return {
      enableAdaptiveLayer: false,
      leaderHitRate6: 0,
      volatilityGateActive: false,
      doubleBounceActive: false,
      doubleBounceNumbers: [],
      recommendedEngine,
      adjustedMetricsDesc: params.metricsDesc,
      sniperAdaptiveFlags: {
        forceExpandMatrix19: false,
        softThirdAnchor: false,
      },
    };
  }

  // Sensor A: Leader Hit-Rate 6
  const leaderHitRate6 = computeLeaderHitRate6(params.drawsDesc);
  const volatilityGateActive = leaderHitRate6 < 0.55;

  // Sensor B: Double-Bounce Detector (!wasPresent && jejum === 2 && freq30 >= 18)
  const doubleBounceCandidates = params.metricsDesc
    .filter((m) => !m.wasPresent && m.jejum === 2 && m.freq30 >= 18)
    .sort((a, b) => b.score - a.score || b.freq30 - a.freq30 || a.num - b.num);

  const doubleBounceActive = doubleBounceCandidates.length >= 2;
  const doubleBounceNumbers = doubleBounceActive
    ? doubleBounceCandidates.slice(0, 2).map((m) => m.num)
    : [];

  let adjustedMetricsDesc = params.metricsDesc;
  if (doubleBounceActive) {
    const boostSet = new Set(doubleBounceNumbers);
    adjustedMetricsDesc = params.metricsDesc
      .map((m) =>
        boostSet.has(m.num)
          ? { ...m, score: Number((m.score + 0.08).toFixed(5)) }
          : { ...m }
      )
      .sort((a, b) => b.score - a.score || a.num - b.num);
  }

  return {
    enableAdaptiveLayer: true,
    leaderHitRate6,
    volatilityGateActive,
    doubleBounceActive,
    doubleBounceNumbers,
    recommendedEngine,
    adjustedMetricsDesc,
    sniperAdaptiveFlags: {
      forceExpandMatrix19: volatilityGateActive,
      softThirdAnchor: volatilityGateActive,
    },
  };
}
