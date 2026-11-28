'use client';

import { useState } from 'react';
import {
  formatBRL,
  getPlanById,
  PAID_SUBSCRIPTION_PLANS,
  PLAN_RANK,
  PlanTier,
} from '@/lib/config/plans';

interface PlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogout?: () => void;
  lockedMode?: boolean;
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
  onLogout,
  lockedMode = false,
  userId,
  userEmail,
  currentPlanId,
  scheduledPlanId,
  expiresAt,
  paywallEnabled,
  onPlanUpdated,
}: PlanModalProps) {
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'card_recurring' | 'pix'>('pix');
  const [statusMsg, setStatusMsg] = useState('');
  const [pixData, setPixData] = useState<{
    qrCode: string;
    qrCodeBase64: string | null;
    planName: string;
    price: number;
  } | null>(null);

  if (!isOpen) return null;

  const currentPlan = getPlanById(currentPlanId);
  const isFreePlan = currentPlan.id === 'free';
  const currentRank = PLAN_RANK[currentPlan.id] ?? 0;

  let remainingDays = 0;
  if (expiresAt && !isFreePlan) {
    const diff = new Date(expiresAt).getTime() - Date.now();
    remainingDays = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }
  async function handleSelectPlan(targetPlanId: PlanTier) {
    setProcessingPlan(targetPlanId);
    setStatusMsg('');
    setPixData(null);
    try {
      const targetPlan = getPlanById(targetPlanId);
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
      let data: {
        success?: boolean;
        error?: string;
        checkoutUrl?: string;
        message?: string;
        pixMode?: boolean;
        qrCode?: string;
        qrCodeBase64?: string | null;
      };
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`Resposta inesperada (HTTP ${res.status}).`);
      }

      if (!data.success) throw new Error(data.error || 'Falha ao processar plano.');

      if (data.pixMode && data.qrCode) {
        setPixData({
          qrCode: data.qrCode,
          qrCodeBase64: data.qrCodeBase64 || null,
          planName: targetPlan.name,
          price: targetPlan.price,
        });
        return;
      }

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
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.9)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', overflowY: 'auto' }}>
      <div style={{ width: '100%', maxWidth: '460px', backgroundColor: '#120d18', border: '1.5px solid #930089', borderRadius: '1rem', padding: '1.25rem', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
          <h2 style={{ fontSize: '1.02rem', margin: 0, color: '#f0abfc' }}>
            {lockedMode || isFreePlan ? '💎 Escolha seu Plano para Liberar o Motor' : '⚙️ Gerenciar Minha Assinatura'}
          </h2>
          {lockedMode && onLogout ? (
            <button type="button" onClick={onLogout} style={{ background: 'none', border: '1px solid #3f3f46', borderRadius: '0.4rem', padding: '0.25rem 0.55rem', color: '#fca5a5', fontSize: '0.72rem', cursor: 'pointer' }}>
              Sair da conta
            </button>
          ) : (
            <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#a1a1aa', fontSize: '1.1rem', cursor: 'pointer' }}>✕</button>
          )}
        </div>

        {pixData ? (
          <div style={{ padding: '1rem', borderRadius: '0.8rem', backgroundColor: '#09060d', border: '1.5px solid #16a34a', display: 'flex', flexDirection: 'column', gap: '0.75rem', textAlign: 'center' }}>
            <strong style={{ color: '#4ade80', fontSize: '0.95rem' }}>
              💠 Pix Gerado — {pixData.planName} ({formatBRL(pixData.price)})
            </strong>
            {pixData.qrCodeBase64 && (
              <img
                src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                alt="QR Code Pix"
                style={{ width: '180px', height: '180px', margin: '0 auto', borderRadius: '0.5rem', backgroundColor: '#fff', padding: '0.4rem' }}
              />
            )}
            <p style={{ fontSize: '0.75rem', color: '#d4d4d8', margin: 0 }}>
              Copie o código abaixo e pague no aplicativo do seu banco. A liberação ocorre automaticamente em segundos!
            </p>
            <textarea
              readOnly
              rows={3}
              value={pixData.qrCode}
              style={{ width: '100%', padding: '0.5rem', borderRadius: '0.4rem', border: '1px solid #3b1747', backgroundColor: '#120d18', color: '#e879f9', fontSize: '0.72rem', boxSizing: 'border-box' }}
            />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(pixData.qrCode);
                setStatusMsg('✅ Código Pix Copia e Cola copiado!');
              }}
              style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#16a34a', color: '#fff', fontSize: '0.85rem', fontWeight: 800, cursor: 'pointer' }}
            >
              📋 Copiar Código Pix (Copia e Cola)
            </button>
            <button
              type="button"
              onClick={async () => {
                await onPlanUpdated();
                setStatusMsg('🔄 Verificando confirmação do pagamento...');
              }}
              style={{ width: '100%', padding: '0.6rem', borderRadius: '0.5rem', border: '1px solid #930089', backgroundColor: '#1d1129', color: '#f0abfc', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
            >
              ✅ Já paguei! Atualizar meu acesso agora
            </button>
            {statusMsg && <div style={{ fontSize: '0.78rem', color: '#86efac' }}>{statusMsg}</div>}
            <button type="button" onClick={() => setPixData(null)} style={{ background: 'none', border: 'none', color: '#a1a1aa', fontSize: '0.74rem', cursor: 'pointer' }}>
              ← Escolher outro plano ou forma de pagamento
            </button>
          </div>
        ) : (
          <>
            <div style={{ padding: '0.8rem', borderRadius: '0.7rem', backgroundColor: '#09060d', border: '1px solid #3b1747', fontSize: '0.8rem', marginBottom: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#a1a1aa' }}>Conta:</span>
                <strong style={{ color: '#e4e4e7', fontSize: '0.75rem' }}>{userEmail}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.3rem' }}>
                <span style={{ color: '#a1a1aa' }}>Plano atual:</span>
                <strong style={{ color: lockedMode || isFreePlan ? '#fbbf24' : '#4ade80' }}>
                  {isFreePlan ? 'Conta Gratuita (Somente Leitura & Conferidor)' : `${currentPlan.name} (${remainingDays}d)`}
                </strong>
              </div>
              {scheduledPlanId && (
                <div style={{ marginTop: '0.45rem', paddingTop: '0.4rem', borderTop: '1px solid #271530', color: '#fbbf24', fontSize: '0.74rem' }}>
                  ⏳ Próximo ciclo agendado: <strong>{getPlanById(scheduledPlanId).name}</strong>.
                </div>
              )}
            </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', backgroundColor: '#09060d', padding: '0.3rem', borderRadius: '0.6rem', marginBottom: '0.9rem' }}>
              <button type="button" onClick={() => setPaymentMethod('pix')} style={{ padding: '0.5rem', borderRadius: '0.45rem', border: 'none', fontSize: '0.75rem', fontWeight: 700, backgroundColor: paymentMethod === 'pix' ? '#930089' : 'transparent', color: paymentMethod === 'pix' ? '#fff' : '#a1a1aa' }}>
                💠 Pix (QR Code + Copia e Cola)
              </button>
              <button type="button" onClick={() => setPaymentMethod('card_recurring')} style={{ padding: '0.5rem', borderRadius: '0.45rem', border: 'none', fontSize: '0.75rem', fontWeight: 700, backgroundColor: paymentMethod === 'card_recurring' ? '#930089' : 'transparent', color: paymentMethod === 'card_recurring' ? '#fff' : '#a1a1aa' }}>
                💳 Cartão de Crédito
              </button>
            </div>

            {statusMsg && (
              <div style={{ marginBottom: '0.8rem', padding: '0.65rem', borderRadius: '0.5rem', backgroundColor: statusMsg.startsWith('✅') ? '#14532d' : '#450a0a', color: '#fff', fontSize: '0.78rem' }}>
                {statusMsg}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', paddingTop: '0.35rem' }}>
              {PAID_SUBSCRIPTION_PLANS.map((plan) => {
                const targetRank = PLAN_RANK[plan.id];
                const isSame = plan.id === currentPlan.id;
                const isUpgrade = targetRank > currentRank;

                let actionLabel = lockedMode || isFreePlan ? `🚀 Assinar Agora (${plan.periodLabel})` : `🔄 Renovar (+${plan.durationDays} dias)`;
                if (!lockedMode && !isFreePlan && isUpgrade) actionLabel = `⬆️ Upgrade Imediato (+${plan.durationDays} dias)`;
                else if (!lockedMode && !isFreePlan && !isSame) actionLabel = `⬇️ Agendar após vencimento (+${plan.durationDays} dias)`;

                return (
                  <div key={plan.id} style={{ padding: '0.85rem', borderRadius: '0.75rem', backgroundColor: isSame ? '#1d1129' : '#09060d', border: plan.highlightBadge || isSame ? '1.5px solid #e879f9' : '1px solid #2e1538', fontSize: '0.78rem', position: 'relative' }}>
                    {plan.highlightBadge && (
                      <span style={{ position: 'absolute', top: '-9px', right: '10px', backgroundColor: '#930089', color: '#fff', fontSize: '0.62rem', fontWeight: 800, padding: '0.15rem 0.55rem', borderRadius: '999px' }}>
                        {plan.highlightBadge}
                      </span>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <strong style={{ color: '#fff', fontSize: '0.9rem' }}>{plan.name}</strong>
                        <span style={{ display: 'block', fontSize: '0.7rem', color: '#a1a1aa' }}>{plan.periodLabel}</span>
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
                        <div style={{ color: '#f0abfc', fontSize: '1.08rem', fontWeight: 900, marginTop: '0.1rem' }}>
                          {formatBRL(plan.price)}
                        </div>
                      </div>
                    </div>

                    <div style={{ marginTop: '0.55rem', paddingTop: '0.45rem', borderTop: '1px solid #271530', fontSize: '0.72rem', color: '#e4e4e7', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                      {plan.perksSummary.map((perk, idxPerk) => (
                        <span key={idxPerk}>✅ {perk}</span>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={processingPlan !== null}
                      onClick={() => handleSelectPlan(plan.id)}
                      style={{ marginTop: '0.6rem', width: '100%', padding: '0.58rem', borderRadius: '0.45rem', border: 'none', backgroundColor: lockedMode || isFreePlan || isUpgrade ? '#16a34a' : isSame ? '#930089' : '#27272a', color: '#fff', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      {processingPlan === plan.id ? 'Gerando pagamento...' : paywallEnabled ? actionLabel : `${actionLabel} (Simular)`}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
