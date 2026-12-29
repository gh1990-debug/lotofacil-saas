import { classifyRegimeLM, computeMetricsLM, DrawLM } from './core-lm';
import {
  EngineModeLM,
  EngineOutputLM,
  generateLotomaniaTickets,
} from './engine-lm';

export type PlanTierLM = 'FREE' | 'ESSENCIAL' | 'PRO_MULTI' | 'BOLAO_PRO';

export interface RouterRequestLM {
  drawsDesc: DrawLM[];
  targetConcurso: number;
  userId: string;
  plan: PlanTierLM;
  allowSupernova?: boolean;
  clickEpoch?: number;
  bankrollMode?: EngineModeLM;
  customTicketCount?: number;
  includeMirrorBet?: boolean;
  useMirrorShieldEi?: boolean;
  diversifyBolao?: boolean;
  globalBlockedKeys?: Set<string>;
}

export interface RouterResponseLM {
  allowed: boolean;
  reason?: string;
  recommendation: 'JOGAR_AGORA' | 'POUPAR_BANCA';
  recommendedEngine: EngineModeLM;
  recommendedTickets: number;
  stars: number;
  regime: string;
  allocatedTicketsK: number;
  estimatedCostBRL: number;
  eiNumbers?: number[];
  eiCardIndices?: number[];
  output?: EngineOutputLM;
}

function buildComplementTicket(baseTicket: number[]): number[] {
  const used = new Set(baseTicket);
  const mirror: number[] = [];
  for (let n = 0; n < 100; n++) {
    if (!used.has(n)) mirror.push(n);
  }
  return mirror;
}

function mapToPublicRegime(
  rawRegime: string,
  stars: number,
  zeroLines: number
): {
  label: string;
  publicStars: number;
  recommendedEngine: EngineModeLM;
  recommendedTickets: number;
} {
  if (stars === 5 && zeroLines >= 3) {
    return {
      label: 'SUPERNOVA-JACKPOT',
      publicStars: 5,
      recommendedEngine: 'CONSERVATIVE_5STAR',
      recommendedTickets: 10,
    };
  }
  if (rawRegime === 'CAÇA-INÉRCIA-LM' || rawRegime === 'REBOTE-LM' || stars >= 4) {
    return {
      label: 'CLUSTER-CONCENTRADO',
      publicStars: Math.max(4, stars),
      recommendedEngine: 'DYNAMIC_124',
      recommendedTickets: 8,
    };
  }
  if (rawRegime === 'RESSACA-LM' || stars === 3) {
    return {
      label: 'TRANSIÇÃO-TÉRMICA',
      publicStars: 3,
      recommendedEngine: 'DYNAMIC_124',
      recommendedTickets: 6,
    };
  }
  return {
    label: 'ALTA-VOLATILIDADE',
    publicStars: Math.min(2, stars),
    recommendedEngine: 'FIXED_10',
    recommendedTickets: 4,
  };
}

export function routeLotomaniaGeneration(
  req: RouterRequestLM
): RouterResponseLM {
  const config = classifyRegimeLM(req.drawsDesc);
  const bankrollMode: EngineModeLM = req.bankrollMode ?? 'DYNAMIC_124';

  const rowLast = Array(10).fill(0);
  const colLast = Array(10).fill(0);
  for (const n of req.drawsDesc[0].dezenas) {
    rowLast[Math.floor(n / 10)]++;
    colLast[n % 10]++;
  }
  const zeroLines =
    rowLast.filter((c) => c === 0).length + colLast.filter((c) => c === 0).length;

  const {
    label: publicRegime,
    publicStars,
    recommendedEngine,
    recommendedTickets,
  } = mapToPublicRegime(config.regime, config.stars, zeroLines);

  if (req.plan === 'FREE' || req.plan === 'ESSENCIAL') {
    return {
      allowed: false,
      reason: 'Lotomania Engine v1.8 Jackpot disponível a partir do Plano Mensal.',
      recommendation: config.shouldPlayConservative ? 'JOGAR_AGORA' : 'POUPAR_BANCA',
      recommendedEngine,
      recommendedTickets,
      stars: publicStars,
      regime: publicRegime,
      allocatedTicketsK: 0,
      estimatedCostBRL: 0,
    };
  }

  if (bankrollMode === 'CONSERVATIVE_5STAR' && req.allowSupernova === false) {
    return {
      allowed: false,
      reason: '🔥 Motor Supernova exclusivo para assinantes do Trimestral Pro.',
      recommendation: publicStars >= 3 ? 'JOGAR_AGORA' : 'POUPAR_BANCA',
      recommendedEngine,
      recommendedTickets,
      stars: publicStars,
      regime: publicRegime,
      allocatedTicketsK: 0,
      estimatedCostBRL: 0,
    };
  }

  const recommendation: 'JOGAR_AGORA' | 'POUPAR_BANCA' =
    bankrollMode === 'CONSERVATIVE_5STAR' && publicStars < 4
      ? 'POUPAR_BANCA'
      : publicStars >= 3
      ? 'JOGAR_AGORA'
      : 'POUPAR_BANCA';

  const baseRequested = Math.max(1, Math.min(50, Number(req.customTicketCount || 6)));
  const poolKeys = req.globalBlockedKeys ?? new Set<string>();

  const rawOutput = generateLotomaniaTickets(req.drawsDesc, req.targetConcurso, {
    k: baseRequested,
    baseSeed: 20261208,
    userId: req.userId,
    clickEpoch: req.clickEpoch ?? 0,
    bankrollMode,
    diversifyBolao: Boolean(req.diversifyBolao),
    blockedKeys: poolKeys,
  });

  const rankedMetrics = computeMetricsLM(req.drawsDesc, config);
  const poolSet = new Set(rawOutput.poolUsed);
  const eiBorderNumbers = rankedMetrics
    .filter((m) => !poolSet.has(m.num))
    .slice(0, 4)
    .map((m) => m.num)
    .sort((a, b) => a - b);

  const scoreByNum = new Map<number, number>(rankedMetrics.map((m) => [m.num, m.score]));
  const workingTickets = rawOutput.tickets.map((t) => [...t]);
  const eiCardIndices: number[] = [];

  if (req.useMirrorShieldEi && workingTickets.length >= 1 && eiBorderNumbers.length > 0) {
    const shieldCount = Math.max(1, Math.floor(workingTickets.length * 0.25));
    const startIdx = workingTickets.length - shieldCount;
    for (let idx = startIdx; idx < workingTickets.length; idx++) {
      const cardSet = new Set(workingTickets[idx]);
      const weakestInCard = [...cardSet]
        .sort((a, b) => (scoreByNum.get(a) ?? 0) - (scoreByNum.get(b) ?? 0))
        .slice(0, eiBorderNumbers.length);

      let injected = 0;
      for (const eiNum of eiBorderNumbers) {
        if (!cardSet.has(eiNum) && injected < weakestInCard.length) {
          cardSet.delete(weakestInCard[injected]);
          cardSet.add(eiNum);
          injected++;
        }
      }
      if (cardSet.size === 50 && injected > 0) {
        workingTickets[idx] = [...cardSet].sort((a, b) => a - b);
        eiCardIndices.push(idx);
      }
    }
  }

  const protectedOutput: EngineOutputLM = {
    ...rawOutput,
    tickets: workingTickets,
  };

  if (!req.includeMirrorBet) {
    return {
      allowed: true,
      recommendation,
      recommendedEngine,
      recommendedTickets,
      stars: publicStars,
      regime: publicRegime,
      allocatedTicketsK: protectedOutput.tickets.length,
      estimatedCostBRL: protectedOutput.tickets.length * 3.0,
      eiNumbers: eiBorderNumbers,
      eiCardIndices,
      output: protectedOutput,
    };
  }

  const pairedTickets: number[][] = [];
  const pairedTags: EngineOutputLM['tags'] = [];
  const mirrorIndices: number[] = [];
  const mappedEiIndices: number[] = [];
  const eiSet = new Set(eiCardIndices);

  protectedOutput.tickets.forEach((baseCard, idx) => {
    const baseTag = protectedOutput.tags[idx] || 'HIPOTESE-A-INERCIA';
    const currentPos = pairedTickets.length;
    pairedTickets.push(baseCard);
    pairedTags.push(baseTag);
    if (eiSet.has(idx)) mappedEiIndices.push(currentPos);

    const mirrorCard = buildComplementTicket(baseCard);
    const mirrorIdx = pairedTickets.length;
    pairedTickets.push(mirrorCard);
    pairedTags.push('ESPELHO-VACUO');
    mirrorIndices.push(mirrorIdx);
  });

  return {
    allowed: true,
    recommendation,
    recommendedEngine,
    recommendedTickets,
    stars: publicStars,
    regime: publicRegime,
    allocatedTicketsK: pairedTickets.length,
    estimatedCostBRL: pairedTickets.length * 3.0,
    eiNumbers: eiBorderNumbers,
    eiCardIndices: mappedEiIndices,
    output: {
      ...protectedOutput,
      tickets: pairedTickets,
      tags: pairedTags,
      mirrorIndices,
    },
  };
}
