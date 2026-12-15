export type PlanTier = 'free' | 'weekly' | 'monthly' | 'quarterly' | 'quarterly_pro';
export const APP_VERSION = 'v6.0';

export const PLAN_RANK: Record<PlanTier, number> = {
  free: 0,
  weekly: 1,
  monthly: 2,
  quarterly: 3,
  quarterly_pro: 4,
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
  allowManualMirrorEi: boolean;
  allowVipCommunity: boolean;
  initialSpotsMin: number;
  initialSpotsMax: number;
  perksSummary: string[];
  features: string[];
}

export const SUPPORT_CONTACTS = {
  supportEmail: 'lotoenginesupport@gmail.com',
  salesEmail: 'lotoenginesupport@gmail.com',
  whatsappGroupUrl: 'https://chat.whatsapp.com/DSs5KFGwuIPAvGLyF5LZbe?s=cl&p=a&iam=2',
  whatsappInviteCode: 'DSs5KFGwuIPAvGLyF5LZbe',
};


export const SOCIAL_LINKS = {
  tiktok: 'https://tiktok.com',
  instagram: 'https://instagram.com',
  youtube: 'https://youtube.com',
  kwai: 'https://kwai.com',
  telegram: 'https://t.me',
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
    minPlanLabel: 'Mensal+',
    minRank: 2,
  },
  18: {
    combos: 816,
    gainLabel: '816x combinações (15 dez.)',
    minPlanLabel: 'Trimestral+',
    minRank: 3,
  },
  19: {
    combos: 3876,
    gainLabel: '3.876x combinações (15 dez.)',
    minPlanLabel: 'Trimestral Pro',
    minRank: 4,
  },
  20: {
    combos: 15504,
    gainLabel: '15.504x combinações (15 dez.)',
    minPlanLabel: 'Trimestral Pro',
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
    allowManualMirrorEi: false,
    allowVipCommunity: false,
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
    originalPrice: 19.9,
    price: 12.9,
    priceCents: 1290,
    discountBadge: '35% OFF',
    priceFormatted: 'R$ 12,90',
    monthlyEquivalent: 'R$ 1,84 / dia • Acesso 7 dias',
    maxTicketsPerClick: 10,
    maxTicketSize: 15,
    allowElasticEngine: false,
    allowSniperEngine: false,
    allowLotomaniaEngine: false,
    allowLedgerAndCycle: false,
    allowBolaoDiversify: false,
    allowManualMirrorEi: false,
    allowVipCommunity: false,
    initialSpotsMin: 14,
    initialSpotsMax: 22,
    perksSummary: [
      'Puro ${APP_VERSION} (Matriz 20 • Grade 2×10 • Alta Recorrência)',
      'Cartões Lotofácil de 15 dezenas (até 10 por clique)',
      'Volante Rápido + Conferidor Inteligente',
    ],
    features: [
      'Puro ${APP_VERSION} (Matriz 20 • Grade 2×10 • Alta Recorrência)',
      'Cartões Lotofácil de 15 dezenas (até 10 por clique)',
      'Volante Rápido + Conferidor Inteligente',
    ],
  },
  {
    id: 'monthly',
    name: 'Plano Mensal',
    badge: 'MAIS ESCOLHIDO',
    highlightBadge: 'MAIS ESCOLHIDO',
    featuredInTop3: true,
    periodLabel: '30 dias',
    durationDays: 30,
    originalPrice: 51.6,
    price: 32.9,
    priceCents: 3290,
    discountBadge: '36% OFF',
    priceFormatted: 'R$ 32,90',
    monthlyEquivalent: 'R$ 1,09 / dia • 30 dias',
    maxTicketsPerClick: 15,
    maxTicketSize: 17,
    allowElasticEngine: true,
    allowSniperEngine: false,
    allowLotomaniaEngine: true,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: false,
    allowManualMirrorEi: false,
    allowVipCommunity: false,
    initialSpotsMin: 10,
    initialSpotsMax: 16,
    perksSummary: [
      'Motor Elástico ${APP_VERSION} + Puro + Repescagem Moldura',
      'Lotomania Jackpot v1.8 Liberada (Malha Fina 2×5 + Espelho)',
      'Cartões Lotofácil de 15 até 17 dezenas (até 15 por clique)',
      'Escudo Espelho (ei) Automático em 15 cartões + Controle de Banca',
    ],
    features: [
      'Motor Elástico ${APP_VERSION} + Puro + Repescagem Moldura',
      'Lotomania Jackpot v1.8 Liberada (Malha Fina 2×5 + Espelho)',
      'Cartões Lotofácil de 15 até 17 dezenas (até 15 por clique)',
      'Escudo Espelho (ei) Automático em 15 cartões + Controle de Banca',
    ],
  },
  {
    id: 'quarterly',
    name: 'Plano Trimestral',
    badge: 'ESCUDO (ei) + BOLÃO',
    highlightBadge: 'ESCUDO ESPELHO (ei) LIBERADO',
    featuredInTop3: true,
    periodLabel: '90 dias',
    durationDays: 90,
    originalPrice: 119.7,
    price: 79.9,
    priceCents: 7990,
    discountBadge: '33% OFF',
    priceFormatted: 'R$ 79,90',
    monthlyEquivalent: 'R$ 26,63 / mês (R$ 0,88/dia)',
    maxTicketsPerClick: 25,
    maxTicketSize: 18,
    allowElasticEngine: true,
    allowSniperEngine: false,
    allowLotomaniaEngine: true,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: true,
    allowManualMirrorEi: true,
    allowVipCommunity: true,
    initialSpotsMin: 7,
    initialSpotsMax: 13,
    perksSummary: [
      '🪞 Escudo Espelho Invertido (ei) Total (Opcional 6–14 + Auto ≥15)',
      'Diversificação de Lotes Múltiplos (Bolão) + Extensão Loterias Caixa',
      'Cartões Lotofácil de 15 até 18 dezenas (até 25 por clique)',
      'Motor Elástico ${APP_VERSION} + Lotomania Jackpot v1.8 + Grupo VIP',
    ],
    features: [
      '🪞 Escudo Espelho Invertido (ei) Total (Opcional 6–14 + Auto ≥15)',
      'Diversificação de Lotes Múltiplos (Bolão) + Extensão Loterias Caixa',
      'Cartões Lotofácil de 15 até 18 dezenas (até 25 por clique)',
      'Motor Elástico ${APP_VERSION} + Lotomania Jackpot v1.8 + Grupo VIP',
    ],
  },
  {
    id: 'quarterly_pro',
    name: 'Trimestral Pro',
    badge: 'ELITE • TODOS OS MOTORES',
    highlightBadge: 'ELITE • SNIPER15 + SUPERNOVA',
    featuredInTop3: true,
    periodLabel: '90 dias',
    durationDays: 90,
    originalPrice: 149.7,
    price: 99.9,
    priceCents: 9990,
    discountBadge: '33% OFF',
    priceFormatted: 'R$ 99,90',
    monthlyEquivalent: 'R$ 33,30 / mês (R$ 1,11/dia)',
    maxTicketsPerClick: 25,
    maxTicketSize: 20,
    allowElasticEngine: true,
    allowSniperEngine: true,
    allowLotomaniaEngine: true,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: true,
    allowManualMirrorEi: true,
    allowVipCommunity: true,
    initialSpotsMin: 5,
    initialSpotsMax: 9,
    perksSummary: [
      '🎯 Sniper15 ${APP_VERSION} - APEX (Extrator 19→15) + Escudo Espelho (ei) Total',
      '🟠 Lotomania Jackpot v1.8 Completa (Overdrive Supernova + Espelho 0 Pt)',
      'Cartões Lotofácil de 15 até 20 dezenas (até 25 por clique)',
      'Extensão Loterias Caixa + Diversificação de Bolão + Comunidade VIP',
    ],
    features: [
      '🎯 Sniper15 ${APP_VERSION} - APEX (Extrator 19→15) + Escudo Espelho (ei) Total',
      '🟠 Lotomania Jackpot v1.8 Completa (Overdrive Supernova + Espelho 0 Pt)',
      'Cartões Lotofácil de 15 até 20 dezenas (até 25 por clique)',
      'Extensão Loterias Caixa + Diversificação de Bolão + Comunidade VIP',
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
  if (planId === 'semiannual') {
    return PLANS_LIST.find((p) => p.id === 'quarterly') || PLANS_LIST[0];
  }
  if (planId === 'annual') {
    return PLANS_LIST.find((p) => p.id === 'quarterly_pro') || PLANS_LIST[0];
  }
  return PLANS_LIST.find((p) => p.id === planId) || PLANS_LIST[0];
}
