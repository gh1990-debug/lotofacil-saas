export type PlanTier = 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual';

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  periodLabel: string;
  originalPrice: number;
  price: number;
  discountBadge: string;
  monthlyEquivalent: string;
  maxTicketsPerClick: number;
  highlightBadge?: string;
  featuredInTop3: boolean;
  initialSpotsMin: number;
  initialSpotsMax: number;
}

// =========================================================================
// CENTRAL DE EDIÇÃO RÁPIDA: PREÇOS, PLANOS E CONTATOS DE SUPORTE
// =========================================================================

export const SUPPORT_CONTACTS = {
  salesEmail: 'Gustavo369Pereira@gmail.com', // Dúvidas comerciais na tela de entrada
  supportEmail: 'Gustavo369Pereira@gmail.com', // Suporte dentro do app para assinantes
};

export const SUBSCRIPTION_PLANS: PlanDefinition[] = [
  {
    id: 'weekly',
    name: 'Plano Semanal',
    periodLabel: '7 dias de acesso',
    originalPrice: 24.9,
    price: 19.9,
    discountBadge: 'PREÇO PADRÃO',
    monthlyEquivalent: 'R$ 19,90 / semana',
    maxTicketsPerClick: 6,
    featuredInTop3: false,
    initialSpotsMin: 58,
    initialSpotsMax: 70,
  },
  {
    id: 'monthly',
    name: 'Plano Mensal',
    periodLabel: '30 dias de acesso',
    originalPrice: 49.9,
    price: 39.9,
    discountBadge: '20% OFF',
    monthlyEquivalent: 'R$ 39,90 / mês',
    maxTicketsPerClick: 15,
    featuredInTop3: true,
    initialSpotsMin: 48,
    initialSpotsMax: 62,
  },
  {
    id: 'quarterly',
    name: 'Plano Trimestral',
    periodLabel: '3 meses de acesso',
    originalPrice: 139.9,
    price: 97.9,
    discountBadge: '30% OFF',
    monthlyEquivalent: 'Equivale a R$ 32,63 / mês',
    maxTicketsPerClick: 20,
    featuredInTop3: false,
    initialSpotsMin: 40,
    initialSpotsMax: 52,
  },
  {
    id: 'semiannual',
    name: 'Plano Semestral',
    periodLabel: '6 meses de acesso',
    originalPrice: 249.9,
    price: 149.9,
    discountBadge: '40% OFF',
    monthlyEquivalent: 'Equivale a R$ 24,98 / mês',
    maxTicketsPerClick: 25,
    highlightBadge: '🔥 MAIS ESCOLHIDO',
    featuredInTop3: true,
    initialSpotsMin: 33,
    initialSpotsMax: 42,
  },
  {
    id: 'annual',
    name: 'Plano Anual',
    periodLabel: '12 meses de acesso',
    originalPrice: 499.9,
    price: 199.9,
    discountBadge: '60% OFF',
    monthlyEquivalent: 'Equivale a R$ 16,65 / mês',
    maxTicketsPerClick: 35,
    highlightBadge: '👑 MELHOR VANTAGEM',
    featuredInTop3: true,
    initialSpotsMin: 30,
    initialSpotsMax: 37,
  },
];

export function getPlanById(id: string): PlanDefinition {
  return (
    SUBSCRIPTION_PLANS.find((p) => p.id === id) || SUBSCRIPTION_PLANS.at(1)!
  );
}

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
