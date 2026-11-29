export type PlanTier = 'free' | 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual';

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  durationDays: number;
  periodLabel: string;
  originalPrice: number;
  price: number;
  discountBadge: string;
  monthlyEquivalent: string;
  maxTicketsPerClick: number;
  maxTicketSize: number;
  allowElasticEngine: boolean;
  allowLedgerAndCycle: boolean;
  allowBolaoDiversify: boolean;
  highlightBadge?: string;
  featuredInTop3: boolean;
  initialSpotsMin: number;
  initialSpotsMax: number;
  perksSummary: string[];
}

export const SUPPORT_CONTACTS = {
  salesEmail: 'lotoenginesupport@gmail.com',
  supportEmail: 'lotoenginesupport@gmail.com',
  whatsappInviteCode: 'DSs5KFGwuIPAvGLyF5LZbe',
  whatsappGroupUrl: 'https://whatsapp.com',
  instagramUrl: '',
  facebookUrl: '',
};

export const PLAN_RANK: Record<PlanTier, number> = {
  free: 0,
  weekly: 1,
  monthly: 2,
  quarterly: 3,
  semiannual: 4,
  annual: 5,
};

export const TICKET_SIZE_METRICS: Record<
  number,
  { combos: number; gainLabel: string; minPlanLabel: string; minRank: number }
> = {
  15: { combos: 1, gainLabel: 'Base padrão (1x)', minPlanLabel: 'Todos', minRank: 1 },
  16: { combos: 16, gainLabel: '+1.500% de cobertura (16x)', minPlanLabel: 'Semestral+', minRank: 4 },
  17: { combos: 136, gainLabel: '+13.500% de cobertura (136x)', minPlanLabel: 'Semestral+', minRank: 4 },
  18: { combos: 816, gainLabel: '+81.500% de cobertura (816x)', minPlanLabel: 'Anual', minRank: 5 },
  19: { combos: 3876, gainLabel: '+387.500% de cobertura (3.876x)', minPlanLabel: 'Anual', minRank: 5 },
  20: { combos: 15504, gainLabel: '+1.550.300% de cobertura (15.504x)', minPlanLabel: 'Anual', minRank: 5 },
};
export const SUBSCRIPTION_PLANS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Conta Gratuita',
    durationDays: 3650,
    periodLabel: 'Acesso gratuito contínuo',
    originalPrice: 0,
    price: 0,
    discountBadge: 'GRÁTIS',
    monthlyEquivalent: 'R$ 0,00 / sempre',
    maxTicketsPerClick: 0,
    maxTicketSize: 15,
    allowElasticEngine: false,
    allowLedgerAndCycle: false,
    allowBolaoDiversify: false,
    featuredInTop3: false,
    initialSpotsMin: 90,
    initialSpotsMax: 99,
    perksSummary: [
      'Acompanhamento dos Resultados Oficiais da Caixa',
      'Acesso à vitrine de Análises & Backtest Cego (10)',
      'Conferidor Rápido de bilhetes (15 dezenas)',
    ],
  },
  {
    id: 'weekly',
    name: 'Plano Semanal',
    durationDays: 7,
    periodLabel: '7 dias de acesso',
    originalPrice: 19.9,
    price: 15.9,
    discountBadge: 'ENTRADA',
    monthlyEquivalent: 'R$ 15,90 / semana',
    maxTicketsPerClick: 6,
    maxTicketSize: 15,
    allowElasticEngine: false,
    allowLedgerAndCycle: false,
    allowBolaoDiversify: false,
    featuredInTop3: false,
    initialSpotsMin: 58,
    initialSpotsMax: 70,
    perksSummary: [
      'Gerações ILIMITADAS por 7 dias (até 6 cartões/clique • 15 dez.)',
      'Motores V4.1 Puro (+842% densidade) e Laboratório Autoral',
      'Conferidor Rápido (15 dez.) + Exportação (WhatsApp, TXT, PDF, CSV)',
    ],
  },
  {
    id: 'monthly',
    name: 'Plano Mensal',
    durationDays: 30,
    periodLabel: '30 dias de acesso',
    originalPrice: 39.9,
    price: 31.9,
    discountBadge: '20% OFF',
    monthlyEquivalent: 'R$ 31,90 / mês',
    maxTicketsPerClick: 10,
    maxTicketSize: 15,
    allowElasticEngine: false,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: false,
    featuredInTop3: true,
    initialSpotsMin: 48,
    initialSpotsMax: 62,
    perksSummary: [
      'Até 10 cartões/clique (15 dez.) nos motores Puro e Laboratório',
      'Libera Livro-Caixa completo, Salvamento e Planejamento de Ciclo',
      'Conferidor Rápido (15 dez.) + Exportação profissional completa',
    ],
  },
  {
    id: 'semiannual',
    name: 'Plano Semestral',
    durationDays: 180,
    periodLabel: '6 meses de acesso',
    originalPrice: 199.9,
    price: 119.9,
    discountBadge: '40% OFF',
    monthlyEquivalent: 'Equivale a R$ 19,98 / mês',
    maxTicketsPerClick: 15,
    maxTicketSize: 17,
    allowElasticEngine: true,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: true,
    highlightBadge: '🔥 MAIS ESCOLHIDO',
    featuredInTop3: true,
    initialSpotsMin: 33,
    initialSpotsMax: 42,
    perksSummary: [
      'Libera Motor V4.1 Elástico (+1.900%) + Escudo Espelho Invertido (ei)',
      'Até 15 cartões/clique + Diversificar Lotes Múltiplos (Bolão)',
      'Geração e Conferência de 16 e 17 dezenas + Livro-Caixa e Ciclo',
    ],
  },
  {
    id: 'annual',
    name: 'Plano Anual',
    durationDays: 365,
    periodLabel: '12 meses de acesso',
    originalPrice: 399.9,
    price: 159.9,
    discountBadge: '60% OFF',
    monthlyEquivalent: 'Equivale a R$ 13,32 / mês',
    maxTicketsPerClick: 30,
    maxTicketSize: 20,
    allowElasticEngine: true,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: true,
    highlightBadge: '👑 MELHOR VANTAGEM',
    featuredInTop3: true,
    initialSpotsMin: 30,
    initialSpotsMax: 37,
    perksSummary: [
      'Até 30 cartões/clique + Escudo Espelho Invertido (ei) máximo',
      'Geração e Conferência de fechamentos de até 20 dezenas',
      'Todos os motores + Diversificar Lotes (Bolão) + Livro-Caixa e Ciclo',
    ],
  },
];

export const PAID_SUBSCRIPTION_PLANS: PlanDefinition[] = SUBSCRIPTION_PLANS.filter(
  (p) => p.id !== 'free'
);

export function getPlanById(id: string): PlanDefinition {
  if (id === 'quarterly') {
    return SUBSCRIPTION_PLANS.find((p) => p.id === 'monthly') || SUBSCRIPTION_PLANS.at(0)!;
  }
  return SUBSCRIPTION_PLANS.find((p) => p.id === id) || SUBSCRIPTION_PLANS.at(0)!;
}

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
