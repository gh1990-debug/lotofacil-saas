import { classifyRegimeLM, DrawLM } from './core-lm';
import { EngineOutputLM, generateLotomaniaTickets } from './engine-lm';

export type PlanTierLM = 'FREE' | 'ESSENCIAL' | 'PRO_MULTI' | 'BOLAO_PRO';

export interface RouterRequestLM {
  drawsDesc: DrawLM[];
  targetConcurso: number;
  userId: string;
  plan: PlanTierLM;
  clickEpoch?: number;
  bankrollMode?: 'DYNAMIC_124' | 'FIXED_10' | 'CONSERVATIVE_5STAR';
  customTicketCount?: number;
  includeMirrorBet?: boolean;
  globalBlockedKeys?: Set<string>;
}

export interface RouterResponseLM {
  allowed: boolean;
  reason?: string;
  recommendation: 'JOGAR_AGORA' | 'POUPAR_BANCA';
  stars: number;
  regime: string;
  allocatedTicketsK: number;
  estimatedCostBRL: number;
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

export function routeLotomaniaGeneration(
  req: RouterRequestLM
): RouterResponseLM {
  const config = classifyRegimeLM(req.drawsDesc);
  const bankrollMode = req.bankrollMode ?? 'DYNAMIC_124';

  if (req.plan === 'FREE' || req.plan === 'ESSENCIAL') {
    return {
      allowed: false,
      reason:
        'Lotomania Engine v1.8 Jackpot disponível a partir do Plano Mensal.',
      recommendation: config.shouldPlayConservative
        ? 'JOGAR_AGORA'
        : 'POUPAR_BANCA',
      stars: config.stars,
      regime: config.regime,
      allocatedTicketsK: 0,
      estimatedCostBRL: 0,
    };
  }

  const recommendation: 'JOGAR_AGORA' | 'POUPAR_BANCA' =
    bankrollMode === 'CONSERVATIVE_5STAR' && config.stars < 5
      ? 'POUPAR_BANCA'
      : config.shouldPlayConservative
      ? 'JOGAR_AGORA'
      : 'POUPAR_BANCA';

  const baseRequested = Math.max(1, Math.min(50, Number(req.customTicketCount || 6)));
  const poolKeys = req.globalBlockedKeys ?? new Set<string>();

  const rawOutput = generateLotomaniaTickets(req.drawsDesc, req.targetConcurso, {
    k: baseRequested,
    baseSeed: 20261208,
    userId: req.userId,
    clickEpoch: req.clickEpoch ?? 0,
    blockedKeys: poolKeys,
  });

  if (!req.includeMirrorBet) {
    return {
      allowed: true,
      recommendation,
      stars: config.stars,
      regime: config.regime,
      allocatedTicketsK: rawOutput.tickets.length,
      estimatedCostBRL: rawOutput.tickets.length * 3.0,
      output: rawOutput,
    };
  }

  // Modo Aposta Espelho (Canhoto CAIXA): para cada cartão principal, gera o complementar exato das 50 dezenas ausentes
  const pairedTickets: number[][] = [];
  const pairedTags: string[] = [];
  const mirrorIndices: number[] = [];

  rawOutput.tickets.forEach((baseCard, idx) => {
    const baseTag = rawOutput.tags[idx] || 'MULTI-HIPOTESE';
    pairedTickets.push(baseCard);
    pairedTags.push(baseTag);

    const mirrorCard = buildComplementTicket(baseCard);
    const mirrorIdx = pairedTickets.length;
    pairedTickets.push(mirrorCard);
    pairedTags.push(`ESPELHO DO CARTÃO ${String(pairedTickets.length - 1).padStart(2, '0')}`);
    mirrorIndices.push(mirrorIdx);
  });

  return {
    allowed: true,
    recommendation,
    stars: config.stars,
    regime: config.regime,
    allocatedTicketsK: pairedTickets.length,
    estimatedCostBRL: pairedTickets.length * 3.0,
    output: {
      ...rawOutput,
      tickets: pairedTickets,
      tags: pairedTags,
      mirrorIndices,
    },
  };
}
