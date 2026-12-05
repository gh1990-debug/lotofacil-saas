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

function mapToPublicRegime(rawRegime: string, stars: number, zeroLines: number): {
  label: string;
  publicStars: number;
} {
  if (stars === 5 && zeroLines >= 3) {
    return { label: 'SUPERNOVA-JACKPOT', publicStars: 5 };
  }
  if (rawRegime === 'CAÇA-INÉRCIA-LM' || rawRegime === 'REBOTE-LM' || stars >= 4) {
    return { label: 'CLUSTER-CONCENTRADO', publicStars: Math.max(4, stars) };
  }
  if (rawRegime === 'RESSACA-LM' || stars === 3) {
    return { label: 'TRANSIÇÃO-TÉRMICA', publicStars: 3 };
  }
  return { label: 'ALTA-VOLATILIDADE', publicStars: Math.min(2, stars) };
}

export function routeLotomaniaGeneration(
  req: RouterRequestLM
): RouterResponseLM {
  const config = classifyRegimeLM(req.drawsDesc);
  const bankrollMode = req.bankrollMode ?? 'DYNAMIC_124';

  const rowLast = Array(10).fill(0);
  const colLast = Array(10).fill(0);
  for (const n of req.drawsDesc[0].dezenas) {
    rowLast[Math.floor(n / 10)]++;
    colLast[n % 10]++;
  }
  const zeroLines =
    rowLast.filter((c) => c === 0).length + colLast.filter((c) => c === 0).length;

  const { label: publicRegime, publicStars } = mapToPublicRegime(
    config.regime,
    config.stars,
    zeroLines
  );

  if (req.plan === 'FREE' || req.plan === 'ESSENCIAL') {
    return {
      allowed: false,
      reason:
        'Lotomania Engine v1.8 Jackpot disponível a partir do Plano Mensal.',
      recommendation: config.shouldPlayConservative
        ? 'JOGAR_AGORA'
        : 'POUPAR_BANCA',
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
    blockedKeys: poolKeys,
  });

  if (!req.includeMirrorBet) {
    return {
      allowed: true,
      recommendation,
      stars: publicStars,
      regime: publicRegime,
      allocatedTicketsK: rawOutput.tickets.length,
      estimatedCostBRL: rawOutput.tickets.length * 3.0,
      output: rawOutput,
    };
  }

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
    stars: publicStars,
    regime: publicRegime,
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
