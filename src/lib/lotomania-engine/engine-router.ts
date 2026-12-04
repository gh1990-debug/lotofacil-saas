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

export function routeLotomaniaGeneration(
  req: RouterRequestLM
): RouterResponseLM {
  const config = classifyRegimeLM(req.drawsDesc);
  const bankrollMode = req.bankrollMode ?? 'DYNAMIC_124';

  if (req.plan === 'FREE' || req.plan === 'ESSENCIAL') {
    return {
      allowed: false,
      reason:
        'Lotomania Engine v1.8 Jackpot disponível nos planos Semestral e Anual.',
      recommendation: config.shouldPlayConservative
        ? 'JOGAR_AGORA'
        : 'POUPAR_BANCA',
      stars: config.stars,
      regime: config.regime,
      allocatedTicketsK: 0,
      estimatedCostBRL: 0,
    };
  }

  if (!config.shouldPlayConservative && req.plan !== 'BOLAO_PRO') {
    return {
      allowed: true,
      recommendation: 'POUPAR_BANCA',
      stars: config.stars,
      regime: config.regime,
      allocatedTicketsK: 0,
      estimatedCostBRL: 0,
    };
  }

  if (bankrollMode === 'CONSERVATIVE_5STAR' && config.stars < 5) {
    return {
      allowed: true,
      recommendation: 'POUPAR_BANCA',
      stars: config.stars,
      regime: config.regime,
      allocatedTicketsK: 0,
      estimatedCostBRL: 0,
    };
  }

  const rowLast = Array(10).fill(0);
  const colLast = Array(10).fill(0);
  for (const n of req.drawsDesc[0].dezenas) {
    rowLast[Math.floor(n / 10)]++;
    colLast[n % 10]++;
  }
  const zeroLines =
    rowLast.filter((c) => c === 0).length + colLast.filter((c) => c === 0).length;
  const isSupernova = config.stars === 5 && zeroLines >= 3;

  let k = 10;
  if (req.plan === 'BOLAO_PRO') {
    k = 50;
  } else if (bankrollMode === 'DYNAMIC_124') {
    if (isSupernova) k = 16;
    else if (config.stars === 5) k = 12;
    else if (config.stars === 4) k = 10;
    else k = 4;
  }

  const poolKeys = req.globalBlockedKeys ?? new Set<string>();
  const output = generateLotomaniaTickets(req.drawsDesc, req.targetConcurso, {
    k,
    baseSeed: 20261208,
    userId: req.userId,
    clickEpoch: req.clickEpoch ?? 0,
    blockedKeys: poolKeys,
  });

  return {
    allowed: true,
    recommendation: 'JOGAR_AGORA',
    stars: config.stars,
    regime: config.regime,
    allocatedTicketsK: output.tickets.length,
    estimatedCostBRL: output.tickets.length * 3.0,
    output,
  };
}
