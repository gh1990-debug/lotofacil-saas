export type PlanTier = 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual';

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
  highlightBadge?: string;
  featuredInTop3: boolean;
  initialSpotsMin: number;
  initialSpotsMax: number;
  perksSummary: string[];
}

export const SUPPORT_CONTACTS = {
  salesEmail: 'Gustavo369Pereira@gmail.com',
  supportEmail: 'Gustavo369Pereira@gmail.com',
};

export const PLAN_RANK: Record<PlanTier, number> = {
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
    id: 'weekly',
    name: 'Plano Semanal',
    durationDays: 7,
    periodLabel: '7 dias de acesso',
    originalPrice: 24.9,
    price: 19.9,
    discountBadge: 'PREÇO PADRÃO',
    monthlyEquivalent: 'R$ 19,90 / semana',
    maxTicketsPerClick: 6,
    maxTicketSize: 15,
    allowElasticEngine: false,
    featuredInTop3: false,
    initialSpotsMin: 58,
    initialSpotsMax: 70,
    perksSummary: [
      'Gerações ILIMITADAS durante todo o período',
      'Até 6 cartões simultâneos por clique (15 dezenas)',
      'Motores V4.1 Puro (+842% densidade) e Laboratório',
    ],
  },
  {
    id: 'monthly',
    name: 'Plano Mensal',
    durationDays: 30,
    periodLabel: '30 dias de acesso',
    originalPrice: 49.9,
    price: 39.9,
    discountBadge: '20% OFF',
    monthlyEquivalent: 'R$ 39,90 / mês',
    maxTicketsPerClick: 15,
    maxTicketSize: 15,
    allowElasticEngine: true,
    featuredInTop3: true,
    initialSpotsMin: 48,
    initialSpotsMax: 62,
    perksSummary: [
      'Gerações ILIMITADAS durante todo o período',
      'Até 15 cartões simultâneos por clique (15 dezenas)',
      'Desbloqueia Motor V4.1 Elástico (+1.900% concentração)',
    ],
  },
  {
    id: 'quarterly',
    name: 'Plano Trimestral',
    durationDays: 90,
    periodLabel: '3 meses de acesso',
    originalPrice: 139.9,
    price: 97.9,
    discountBadge: '30% OFF',
    monthlyEquivalent: 'Equivale a R$ 32,63 / mês',
    maxTicketsPerClick: 20,
    maxTicketSize: 15,
    allowElasticEngine: true,
    featuredInTop3: false,
    initialSpotsMin: 40,
    initialSpotsMax: 52,
    perksSummary: [
      'Gerações ILIMITADAS durante todo o período',
      'Até 20 cartões simultâneos por clique (15 dezenas)',
      'Todos os 3 motores liberados (+842% a +1.900%)',
    ],
  },
  {
    id: 'semiannual',
    name: 'Plano Semestral',
    durationDays: 180,
    periodLabel: '6 meses de acesso',
    originalPrice: 249.9,
    price: 149.9,
    discountBadge: '40% OFF',
    monthlyEquivalent: 'Equivale a R$ 24,98 / mês',
    maxTicketsPerClick: 25,
    maxTicketSize: 17,
    allowElasticEngine: true,
    highlightBadge: '🔥 MAIS ESCOLHIDO',
    featuredInTop3: true,
    initialSpotsMin: 33,
    initialSpotsMax: 42,
    perksSummary: [
      'Gerações ILIMITADAS durante todo o período',
      'Até 25 cartões simultâneos por clique',
      'Desbloqueia fechamentos de 16 e 17 dezenas (+13.500% cobertura)',
      'Todos os 3 motores liberados (+842% a +1.900%)',
    ],
  },
  {
    id: 'annual',
    name: 'Plano Anual',
    durationDays: 365,
    periodLabel: '12 meses de acesso',
    originalPrice: 499.9,
    price: 199.9,
    discountBadge: '60% OFF',
    monthlyEquivalent: 'Equivale a R$ 16,65 / mês',
    maxTicketsPerClick: 35,
    maxTicketSize: 20,
    allowElasticEngine: true,
    highlightBadge: '👑 MELHOR VANTAGEM',
    featuredInTop3: true,
    initialSpotsMin: 30,
    initialSpotsMax: 37,
    perksSummary: [
      'Gerações ILIMITADAS durante todo o período',
      'Até 35 cartões simultâneos por clique',
      'Desbloqueia fechamentos de até 20 dezenas (+1.550.300% cobertura)',
      'Todos os 3 motores liberados (+842% a +1.900%)',
    ],
  },
];

export function getPlanById(id: string): PlanDefinition {
  return SUBSCRIPTION_PLANS.find((p) => p.id === id) || SUBSCRIPTION_PLANS.at(0)!;
}

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
