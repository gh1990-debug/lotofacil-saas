'use client';

import { useState } from 'react';
import {
  formatBRL,
  getPlanById,
  PLAN_RANK,
  PlanTier,
  SUBSCRIPTION_PLANS,
} from '@/lib/config/plans';

interface PlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  userEmail: string;
  currentPlanId: string;
  scheduledPlanId: string | null;
  expiresAt: string | null;
  paywallEnabled: boolean;
  onPlanUpdated: () => Promise<void>;
}

export function PlanModal({
  isOpen,
  onClose,
  userId,
  userEmail,
  currentPlanId,
  scheduledPlanId,
  expiresAt,
  paywallEnabled,
  onPlanUpdated,
}: PlanModalProps) {
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'card_recurring' | 'pix'>('card_recurring');
  const [statusMsg, setStatusMsg] = useState('');

  if (!isOpen) return null;

  const currentPlan = getPlanById(currentPlanId);
  const currentRank = PLAN_RANK[currentPlan.id] || 1;

  let remainingDays = 0;
  if (expiresAt) {
    const diff = new Date(expiresAt).getTime() - Date.now();
    remainingDays = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }

  async function handleSelectPlan(targetPlanId: PlanTier) {
    setProcessingPlan(targetPlanId);
    setStatusMsg('');
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          userEmail,
          targetPlanId,
          paymentMethod,
        }),
      });

      const rawText = await res.text();
      let data: { success?: boolean; error?: string; checkoutUrl?: string; message?: string };
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`Rota retornou status ${res.status}. Verifique se src/app/api/billing/checkout/route.ts existe no GitHub.`);
      }

      if (!data.success) throw new Error(data.error || 'Falha ao processar plano.');

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      setStatusMsg(`✅ ${data.message || 'Plano atualizado com sucesso!'}`);
      await onPlanUpdated();
    } catch (err) {
      setStatusMsg(`❌ ${err instanceof Error ? err.message : 'Erro ao processar plano.'}`);
    } finally {
      setProcessingPlan(null);
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.88)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', overflowY: 'auto' }}>
      <div style={{ width: '100%', maxWidth: '460px', backgroundColor: '#120d18', border: '1.5px solid #930089', borderRadius: '1rem', padding: '1.25rem', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
          <h2 style={{ fontSize: '1.05rem', margin: 0, color: '#f0abfc' }}>⚙️ Gerenciar Minha Assinatura</h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#a1a1aa', fontSize: '1.1rem', cursor: 'pointer' }}>✕</button>
        </div>

        <div style={{ padding: '0.8rem', borderRadius: '0.7rem', backgroundColor: '#09060d', border: '1px solid #3b1747', fontSize: '0.8rem', marginBottom: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#a1a1aa' }}>Plano Vigente:</span>
            <strong style={{ color: '#e879f9' }}>{currentPlan.name}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.3rem' }}>
            <span style={{ color: '#a1a1aa' }}>Tempo restante:</span>
            <strong style={{ color: '#4ade80' }}>
              {expiresAt ? `${remainingDays} dia(s) (até ${new Date(expiresAt).toLocaleDateString('pt-BR')})` : 'Ativo'}
            </strong>
          </div>
          {scheduledPlanId && (
            <div style={{ marginTop: '0.45rem', paddingTop: '0.4rem', borderTop: '1px solid #271530', color: '#fbbf24', fontSize: '0.74rem' }}>
              ⏳ Próximo ciclo agendado: <strong>{getPlanById(scheduledPlanId).name}</strong> (inicia automaticamente após o vencimento atual).
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', backgroundColor: '#09060d', padding: '0.3rem', borderRadius: '0.6rem', marginBottom: '0.9rem' }}>
          <button type="button" onClick={() => setPaymentMethod('card_recurring')} style={{ padding: '0.5rem', borderRadius: '0.45rem', border: 'none', fontSize: '0.75rem', fontWeight: 700, backgroundColor: paymentMethod === 'card_recurring' ? '#930089' : 'transparent', color: paymentMethod === 'card_recurring' ? '#fff' : '#a1a1aa' }}>
            💳 Cartão (Recorrente)
          </button>
          <button type="button" onClick={() => setPaymentMethod('pix')} style={{ padding: '0.5rem', borderRadius: '0.45rem', border: 'none', fontSize: '0.75rem', fontWeight: 700, backgroundColor: paymentMethod === 'pix' ? '#930089' : 'transparent', color: paymentMethod === 'pix' ? '#fff' : '#a1a1aa' }}>
            💠 Pix (Soma Dias)
          </button>
        </div>

        {statusMsg && (
          <div style={{ marginBottom: '0.8rem', padding: '0.65rem', borderRadius: '0.5rem', backgroundColor: statusMsg.startsWith('✅') ? '#14532d' : '#450a0a', color: '#fff', fontSize: '0.78rem' }}>
            {statusMsg}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', paddingTop: '0.35rem' }}>
          {SUBSCRIPTION_PLANS.map((plan) => {
            const targetRank = PLAN_RANK[plan.id];
            const isSame = plan.id === currentPlan.id;
            const isUpgrade = targetRank > currentRank;

            let actionLabel = `🔄 Renovar (+${plan.durationDays} dias)`;
            if (isUpgrade) actionLabel = `⬆️ Upgrade Imediato (+${plan.durationDays} dias)`;
            else if (!isSame) actionLabel = `⬇️ Agendar após vencimento (+${plan.durationDays} dias)`;

            return (
              <div key={plan.id} style={{ padding: '0.85rem', borderRadius: '0.75rem', backgroundColor: isSame ? '#1d1129' : '#09060d', border: plan.highlightBadge || isSame ? '1.5px solid #e879f9' : '1px solid #2e1538', fontSize: '0.78rem', position: 'relative' }}>
                {plan.highlightBadge && (
                  <span style={{ position: 'absolute', top: '-9px', right: '10px', backgroundColor: '#930089', color: '#fff', fontSize: '0.62rem', fontWeight: 800, padding: '0.15rem 0.55rem', borderRadius: '999px' }}>
                    {plan.highlightBadge}
                  </span>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <strong style={{ color: '#fff', fontSize: '0.88rem' }}>{plan.name}</strong>
                    <span style={{ display: 'block', fontSize: '0.7rem', color: '#a1a1aa' }}>
                      Até {plan.maxTicketsPerClick} cartões/clique • Até {plan.maxTicketSize} dez.
                    </span>
                    <span style={{ display: 'block', fontSize: '0.68rem', color: '#86efac', marginTop: '0.15rem' }}>
                      {plan.monthlyEquivalent}
                    </span>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: '0.68rem', color: '#71717a', textDecoration: 'line-through', marginRight: '0.35rem' }}>
                      {formatBRL(plan.originalPrice)}
                    </span>
                    <span style={{ fontSize: '0.62rem', fontWeight: 800, backgroundColor: '#14532d', color: '#86efac', padding: '0.12rem 0.35rem', borderRadius: '0.25rem' }}>
                      {plan.discountBadge}
                    </span>
                    <div style={{ color: '#f0abfc', fontSize: '1.05rem', fontWeight: 900, marginTop: '0.1rem' }}>
                      {formatBRL(plan.price)}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={processingPlan !== null}
                  onClick={() => handleSelectPlan(plan.id)}
                  style={{ marginTop: '0.6rem', width: '100%', padding: '0.55rem', borderRadius: '0.45rem', border: 'none', backgroundColor: isUpgrade ? '#16a34a' : isSame ? '#930089' : '#27272a', color: '#fff', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  {processingPlan === plan.id ? 'Processando...' : paywallEnabled ? actionLabel : `${actionLabel} (Simular)`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
