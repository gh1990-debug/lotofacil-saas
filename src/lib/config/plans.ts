export type PlanTier = 'free' | 'weekly' | 'monthly' | 'semiannual' | 'annual';

export const PLAN_RANK: Record<PlanTier, number> = {
  free: 0,
  weekly: 1,
  monthly: 2,
  semiannual: 3,
  annual: 4,
};

export interface PlanConfig {
  id: PlanTier;
  name: string;
  badge?: string;
  highlightBadge?: string;
  featuredInTop3: boolean;
  periodLabel: string;
  durationDays: number;
  originalPrice: number;
  price: number;
  priceCents: number;
  discountBadge: string;
  priceFormatted: string;
  monthlyEquivalent: string;
  maxTicketsPerClick: number;
  maxTicketSize: number;
  allowElasticEngine: boolean;
  allowSniperEngine: boolean;
  allowLotomaniaEngine: boolean;
  allowLedgerAndCycle: boolean;
  allowBolaoDiversify: boolean;
  initialSpotsMin: number;
  initialSpotsMax: number;
  perksSummary: string[];
  features: string[];
}

export const SUPPORT_CONTACTS = {
  supportEmail: 'suporte@lotoengine.com.br',
  salesEmail: 'contato@lotoengine.com.br',
  whatsappGroupUrl: 'https://whatsapp.com',
  whatsappInviteCode: '',
};

export const TICKET_SIZE_METRICS: Record<
  number,
  { combos: number; gainLabel: string; minPlanLabel: string; minRank: number }
> = {
  15: {
    combos: 1,
    gainLabel: 'Base padrão (1x)',
    minPlanLabel: 'Todos os planos',
    minRank: 1,
  },
  16: {
    combos: 16,
    gainLabel: '16x combinações (15 dez.)',
    minPlanLabel: 'Mensal+',
    minRank: 2,
  },
  17: {
    combos: 136,
    gainLabel: '136x combinações (15 dez.)',
    minPlanLabel: 'Semestral+',
    minRank: 3,
  },
  18: {
    combos: 816,
    gainLabel: '816x combinações (15 dez.)',
    minPlanLabel: 'Semestral+',
    minRank: 3,
  },
  19: {
    combos: 3876,
    gainLabel: '3.876x combinações (15 dez.)',
    minPlanLabel: 'Anual',
    minRank: 4,
  },
  20: {
    combos: 15504,
    gainLabel: '15.504x combinações (15 dez.)',
    minPlanLabel: 'Anual',
    minRank: 4,
  },
};

export const PLANS_LIST: PlanConfig[] = [
  {
    id: 'free',
    name: 'Conta Gratuita',
    featuredInTop3: false,
    periodLabel: 'Grátis',
    durationDays: 0,
    originalPrice: 0,
    price: 0,
    priceCents: 0,
    discountBadge: 'GRÁTIS',
    priceFormatted: 'R$ 0,00',
    monthlyEquivalent: 'Acesso livre',
    maxTicketsPerClick: 0,
    maxTicketSize: 15,
    allowElasticEngine: false,
    allowSniperEngine: false,
    allowLotomaniaEngine: false,
    allowLedgerAndCycle: false,
    allowBolaoDiversify: false,
    initialSpotsMin: 99,
    initialSpotsMax: 99,
    perksSummary: [
      'Conferidor Rápido de Bilhetes',
      'Análise de Cenário Térmico e Histórico',
      'Auditoria Cega (Backtest) liberada',
    ],
    features: [
      'Conferidor Rápido de Bilhetes',
      'Análise de Cenário Térmico e Histórico',
      'Auditoria Cega (Backtest) liberada',
    ],
  },
  {
    id: 'weekly',
    name: 'Plano Semanal',
    featuredInTop3: false,
    periodLabel: '7 dias',
    durationDays: 7,
    originalPrice: 29.9,
    price: 19.9,
    priceCents: 1990,
    discountBadge: '33% OFF',
    priceFormatted: 'R$ 19,90',
    monthlyEquivalent: '7 dias de acesso completo',
    maxTicketsPerClick: 10,
    maxTicketSize: 15,
    allowElasticEngine: false,
    allowSniperEngine: false,
    allowLotomaniaEngine: false,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: false,
    initialSpotsMin: 14,
    initialSpotsMax: 22,
    perksSummary: [
      'Pure Supreme v5.9 (Matriz 20 • Grade 2×10 • Alta Recorrência)',
      'Cartões de 15 dezenas (até 10 por clique)',
      'Livro-Caixa + Planejamento de Ciclo',
    ],
    features: [
      'Pure Supreme v5.9 (Matriz 20 • Grade 2×10 • Alta Recorrência)',
      'Cartões de 15 dezenas (até 10 por clique)',
      'Livro-Caixa + Planejamento de Ciclo',
    ],
  },
  {
    id: 'monthly',
    name: 'Plano Mensal',
    featuredInTop3: true,
    periodLabel: '30 dias',
    durationDays: 30,
    originalPrice: 79.9,
    price: 49.9,
    priceCents: 4990,
    discountBadge: '38% OFF',
    priceFormatted: 'R$ 49,90',
    monthlyEquivalent: 'R$ 49,90 / mês',
    maxTicketsPerClick: 25,
    maxTicketSize: 16,
    allowElasticEngine: false,
    allowSniperEngine: false,
    allowLotomaniaEngine: false,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: false,
    initialSpotsMin: 11,
    initialSpotsMax: 18,
    perksSummary: [
      'Pure Supreme v5.9 (Matriz 20 • Grade 2×10 • Alta Recorrência)',
      'Cartões de 15 e 16 dezenas (até 25 por clique)',
      'Livro-Caixa + Planejamento de Ciclo',
    ],
    features: [
      'Pure Supreme v5.9 (Matriz 20 • Grade 2×10 • Alta Recorrência)',
      'Cartões de 15 e 16 dezenas (até 25 por clique)',
      'Livro-Caixa + Planejamento de Ciclo',
    ],
  },
  {
    id: 'semiannual',
    name: 'Plano Semestral',
    badge: 'MAIS ESCOLHIDO',
    highlightBadge: 'MAIS ESCOLHIDO',
    featuredInTop3: true,
    periodLabel: '180 dias',
    durationDays: 180,
    originalPrice: 299.4,
    price: 199.9,
    priceCents: 19990,
    discountBadge: '33% OFF',
    priceFormatted: 'R$ 199,90',
    monthlyEquivalent: 'R$ 33,31 / mês',
    maxTicketsPerClick: 50,
    maxTicketSize: 18,
    allowElasticEngine: true,
    allowSniperEngine: false,
    allowLotomaniaEngine: true,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: true,
    initialSpotsMin: 8,
    initialSpotsMax: 14,
    perksSummary: [
      'Motor Elástico Full v5.9 + Pure Supreme + Repescagem Moldura',
      'Lotomania Jackpot v1.8 Liberada (Malha Fina 2×5 + Espelho 0 Ponto)',
      'Cartões Lotofácil de 15 até 18 dezenas (até 50 por clique)',
      'Escudo Espelho Invertido (ei) + Diversificação de Bolão + Livro-Caixa',
    ],
    features: [
      'Motor Elástico Full v5.9 + Pure Supreme + Repescagem Moldura',
      'Lotomania Jackpot v1.8 Liberada (Malha Fina 2×5 + Espelho 0 Ponto)',
      'Cartões Lotofácil de 15 até 18 dezenas (até 50 por clique)',
      'Escudo Espelho Invertido (ei) + Diversificação de Bolão + Livro-Caixa',
    ],
  },
  {
    id: 'annual',
    name: 'Plano Anual',
    badge: 'ELITE • TODOS OS MOTORES',
    highlightBadge: 'ELITE • SNIPER15 + LOTOMANIA',
    featuredInTop3: true,
    periodLabel: '365 dias',
    durationDays: 365,
    originalPrice: 598.8,
    price: 299.9,
    priceCents: 29990,
    discountBadge: '50% OFF',
    priceFormatted: 'R$ 299,90',
    monthlyEquivalent: 'R$ 24,99 / mês',
    maxTicketsPerClick: 100,
    maxTicketSize: 20,
    allowElasticEngine: true,
    allowSniperEngine: true,
    allowLotomaniaEngine: true,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: true,
    initialSpotsMin: 7,
    initialSpotsMax: 11,
    perksSummary: [
      'Sniper15 v5.9-APEX (Extrator 19→15) + Elástico Full + Pure Supreme',
      'Lotomania Jackpot v1.8 Completa (Overdrive Supernova + Rede Pool)',
      'Cartões Lotofácil de 15 até 20 dezenas (até 100 por clique)',
      'Diversificação de Bolão + Livro-Caixa + Suporte Prioritário',
    ],
    features: [
      'Sniper15 v5.9-APEX (Extrator 19→15) + Elástico Full + Pure Supreme',
      'Lotomania Jackpot v1.8 Completa (Overdrive Supernova + Rede Pool)',
      'Cartões Lotofácil de 15 até 20 dezenas (até 100 por clique)',
      'Diversificação de Bolão + Livro-Caixa + Suporte Prioritário',
    ],
  },
];

export const SUBSCRIPTION_PLANS: PlanConfig[] = PLANS_LIST;

export const PAID_SUBSCRIPTION_PLANS: PlanConfig[] = PLANS_LIST.filter(
  (p) => p.id !== 'free'
);

export function formatBRL(value: number): string {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function getPlanById(planId: string): PlanConfig {
  return PLANS_LIST.find((p) => p.id === planId) || PLANS_LIST[0];
}
