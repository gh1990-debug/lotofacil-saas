export type PlanTier = 'free' | 'weekly' | 'monthly' | 'semiannual' | 'annual';

export interface PlanConfig {
  id: PlanTier;
  name: string;
  badge?: string;
  highlight?: boolean;
  tagline?: string;
  description?: string;
  periodLabel: string;
  durationDays: number;
  price: number;
  priceCents: number;
  priceFormatted: string;
  monthlyEquivalent: string;
  maxTicketsPerClick: number;
  maxTicketSize: number;
  allowElasticEngine: boolean;
  allowSniperEngine: boolean;
  allowLedgerAndCycle: boolean;
  allowBolaoDiversify: boolean;
  features: string[];
}

export const SUPPORT_CONTACTS = {
  supportEmail: 'suporte@lotoengine.com.br',
  whatsappGroupUrl: 'https://whatsapp.com',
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
    tagline: 'Explore o sistema e confira bilhetes grátis',
    description: 'Acesso ao Conferidor Rápido, Cenário Térmico e Backtest Cego.',
    periodLabel: 'Grátis',
    durationDays: 0,
    price: 0,
    priceCents: 0,
    priceFormatted: 'R$ 0,00',
    monthlyEquivalent: 'Acesso livre',
    maxTicketsPerClick: 0,
    maxTicketSize: 15,
    allowElasticEngine: false,
    allowSniperEngine: false,
    allowLedgerAndCycle: false,
    allowBolaoDiversify: false,
    features: [
      'Conferidor Rápido de Bilhetes',
      'Análise de Cenário Térmico e Histórico',
      'Auditoria Cega (Backtest) liberada',
    ],
  },
  {
    id: 'weekly',
    name: 'Plano Semanal',
    tagline: 'Entrada rápida com Pure Supreme (Matriz 20)',
    description: 'Ideal para testar a geração blindada por 7 dias.',
    periodLabel: '7 dias',
    durationDays: 7,
    price: 19.9,
    priceCents: 1990,
    priceFormatted: 'R$ 19,90',
    monthlyEquivalent: '7 dias de acesso',
    maxTicketsPerClick: 10,
    maxTicketSize: 15,
    allowElasticEngine: false,
    allowSniperEngine: false,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: false,
    features: [
      'Pure Supreme (Matriz 20 • Grade 2×10 • Alta Recorrência)',
      'Cartões de 15 dezenas (até 10 por clique)',
      'Livro-Caixa + Planejamento de Ciclo',
    ],
  },
  {
    id: 'monthly',
    name: 'Plano Mensal',
    tagline: 'Constância diária e fechamentos de 16 dezenas',
    description: 'Geração ilimitada no Pure Supreme com até 25 cartões por clique.',
    periodLabel: '30 dias',
    durationDays: 30,
    price: 49.9,
    priceCents: 4990,
    priceFormatted: 'R$ 49,90',
    monthlyEquivalent: 'R$ 49,90 / mês',
    maxTicketsPerClick: 25,
    maxTicketSize: 16,
    allowElasticEngine: false,
    allowSniperEngine: false,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: false,
    features: [
      'Pure Supreme (Matriz 20 • Grade 2×10 • Alta Recorrência)',
      'Cartões de 15 e 16 dezenas (até 25 por clique)',
      'Livro-Caixa + Planejamento de Ciclo',
    ],
  },
  {
    id: 'semiannual',
    name: 'Plano Semestral',
    badge: 'MAIS ESCOLHIDO',
    highlight: true,
    tagline: 'Libera Elástico Full (Matador) + Bolão',
    description: 'Desbloqueia o motor Elástico Full, Lab Autoral e cartões até 18 dezenas.',
    periodLabel: '180 dias',
    durationDays: 180,
    price: 199.9,
    priceCents: 19990,
    priceFormatted: 'R$ 199,90',
    monthlyEquivalent: 'R$ 33,31 / mês',
    maxTicketsPerClick: 50,
    maxTicketSize: 18,
    allowElasticEngine: true,
    allowSniperEngine: false,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: true,
    features: [
      'Motor Elástico Full (Matador) + Pure Supreme + Lab Autoral',
      'Cartões de 15 até 18 dezenas (até 50 por clique)',
      'Escudo Espelho Invertido (ei) + Diversificação de Bolão',
      'Livro-Caixa + Planejamento de Ciclo',
    ],
  },
  {
    id: 'annual',
    name: 'Plano Anual',
    badge: 'ELITE • TODOS OS MOTORES',
    tagline: 'Acesso total: Sniper15 + Elástico Full + 20 dezenas',
    description: 'Todos os motores liberados, incluindo o Sniper15 exclusivo.',
    periodLabel: '365 dias',
    durationDays: 365,
    price: 299.9,
    priceCents: 29990,
    priceFormatted: 'R$ 299,90',
    monthlyEquivalent: 'R$ 24,99 / mês',
    maxTicketsPerClick: 100,
    maxTicketSize: 20,
    allowElasticEngine: true,
    allowSniperEngine: true,
    allowLedgerAndCycle: true,
    allowBolaoDiversify: true,
    features: [
      'Modo Sniper15 Exclusivo (Grade 4×4 Tridente) + Elástico Full + Pure Supreme',
      'Cartões de 15 até 20 dezenas (máximo poder combinatório)',
      'Até 100 cartões por clique + Diversificação de Bolão',
      'Livro-Caixa + Planejamento de Ciclo + Suporte Prioritário',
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
