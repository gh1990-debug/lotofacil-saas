'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { LegalModal } from '@/components/LegalModal';
import { InstallAppBanner } from '@/components/InstallAppBanner';
import { WhatsappGroupModal } from '@/components/WhatsappGroupModal';
import {
  formatBRL,
  PAID_SUBSCRIPTION_PLANS,
  PlanTier,
  SUBSCRIPTION_PLANS,
  SUPPORT_CONTACTS,
} from '@/lib/config/plans';

interface AuthScreenProps {
  onPendingCheckout?: (userId: string, email: string, planId: PlanTier) => void;
}

const SPOTS_STORAGE_KEY = 'loto_engine_spots_v3';
const LAST_VISIT_KEY = 'loto_engine_last_visit_v3';

export function AuthScreen({ onPendingCheckout }: AuthScreenProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'forgot'>('login');
  const [selectedPlan, setSelectedPlan] = useState<PlanTier>('free');
  const [paymentMethod, setPaymentMethod] = useState<'card_recurring' | 'pix'>('pix');
  const [showAllPlans, setShowAllPlans] = useState(false);
  const [legalTab, setLegalTab] = useState<'terms' | 'privacy' | 'responsible' | null>(null);
  const [waModalOpen, setWaModalOpen] = useState(false);

  const [fullName, setFullName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'err' | 'ok'; text: string } | null>(null);

  const [spotsMap, setSpotsMap] = useState<Record<string, number>>({});
  useEffect(() => {
    try {
      const savedRaw = localStorage.getItem(SPOTS_STORAGE_KEY);
      const lastVisit = Number(localStorage.getItem(LAST_VISIT_KEY) || '0');
      const now = Date.now();

      if (!savedRaw) {
        const initial: Record<string, number> = {};
        for (const p of PAID_SUBSCRIPTION_PLANS) {
          const range = p.initialSpotsMax - p.initialSpotsMin + 1;
          initial[p.id] = p.initialSpotsMin + Math.floor(Math.random() * range);
        }
        localStorage.setItem(SPOTS_STORAGE_KEY, JSON.stringify(initial));
        localStorage.setItem(LAST_VISIT_KEY, String(now));
        setSpotsMap(initial);
      } else {
        const parsed = JSON.parse(savedRaw) as Record<string, number>;
        if (now - lastVisit > 15000) {
          const updated: Record<string, number> = {};
          for (const p of PAID_SUBSCRIPTION_PLANS) {
            const current = parsed[p.id] ?? p.initialSpotsMin;
            const drop = 2 + Math.floor(Math.random() * 4);
            updated[p.id] = Math.max(7, current - drop);
          }
          localStorage.setItem(SPOTS_STORAGE_KEY, JSON.stringify(updated));
          localStorage.setItem(LAST_VISIT_KEY, String(now));
          setSpotsMap(updated);
        } else {
          setSpotsMap(parsed);
        }
      }
    } catch {
      // Silencioso
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);

    try {
      if (authTab === 'forgot') {
        const { error } = await supabaseBrowser.auth.resetPasswordForEmail(email.trim());
        if (error) throw error;
        setFeedback({
          type: 'ok',
          text: '✅ Enviamos um link de redefinição de senha para o seu e-mail!',
        });
      } else if (authTab === 'register') {
        const cleanPhone = whatsapp.replace(/\D/g, '');
        const { data, error } = await supabaseBrowser.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              whatsapp: cleanPhone,
              chosen_plan: selectedPlan,
            },
          },
        });
        if (error) throw error;

        if (data.user) {
          if (selectedPlan === 'free') {
            setFeedback({
              type: 'ok',
              text: '✅ Conta Gratuita criada! Entrando no sistema...',
            });
            return;
          }

          if (onPendingCheckout) {
            onPendingCheckout(data.user.id, email.trim(), selectedPlan);
          }
          const res = await fetch('/api/billing/checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: data.user.id,
              userEmail: email.trim(),
              targetPlanId: selectedPlan,
              paymentMethod,
            }),
          });
          const rawText = await res.text();
          try {
            const checkoutData = JSON.parse(rawText);
            if (checkoutData.checkoutUrl) {
              window.location.href = checkoutData.checkoutUrl;
              return;
            }
          } catch {
            // Segue para o app / modal de plano
          }
        }
      } else {
        const { error } = await supabaseBrowser.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro na operação.';
      setFeedback({ type: 'err', text: `❌ ${msg}` });
    } finally {
      setLoading(false);
    }
  }

  const visiblePlans = showAllPlans
    ? PAID_SUBSCRIPTION_PLANS
    : PAID_SUBSCRIPTION_PLANS.filter((p) => p.featuredInTop3);
  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#07050a', color: '#fafafa', fontFamily: 'sans-serif', padding: '1.5rem 1rem 3rem 1rem', backgroundImage: 'radial-gradient(circle at top, #360940 0%, #07050a 55%)' }}>
      <InstallAppBanner />
      <WhatsappGroupModal isOpen={waModalOpen} onClose={() => setWaModalOpen(false)} />
      <LegalModal
        isOpen={legalTab !== null}
        initialTab={legalTab || 'terms'}
        onClose={() => setLegalTab(null)}
      />

      <div style={{ maxWidth: '480px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ textAlign: 'center', paddingTop: '0.5rem' }}>
          <div style={{ display: 'inline-block' }}>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 900, letterSpacing: '0.07em', margin: 0, background: 'linear-gradient(90deg, #f0abfc, #a855f7, #930089)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              LOTO ENGINE
            </h1>
            <span style={{ display: 'block', textAlign: 'right', fontSize: '0.62rem', color: '#c084fc', fontWeight: 700, marginTop: '-3px' }}>
              v4.5 FINAL
            </span>
          </div>
          <p style={{ fontSize: '0.8rem', color: '#a1a1aa', margin: '0.35rem 0 0 0' }}>
            Inteligência Estatística & Combinatória de Alta Performance
          </p>
        </div>

        <div style={{ backgroundColor: '#120d18', border: '1px solid #3b1747', borderRadius: '1rem', padding: '1.35rem', boxShadow: '0 15px 35px rgba(0,0,0,0.65)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', backgroundColor: '#09060d', padding: '0.3rem', borderRadius: '0.65rem', marginBottom: '1.1rem' }}>
            <button type="button" onClick={() => { setAuthTab('login'); setFeedback(null); }} style={{ padding: '0.55rem', borderRadius: '0.45rem', border: 'none', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', backgroundColor: authTab === 'login' ? '#930089' : 'transparent', color: authTab === 'login' ? '#fff' : '#a1a1aa' }}>
              Entrar
            </button>
            <button type="button" onClick={() => { setAuthTab('register'); setFeedback(null); }} style={{ padding: '0.55rem', borderRadius: '0.45rem', border: 'none', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', backgroundColor: authTab === 'register' ? '#930089' : 'transparent', color: authTab === 'register' ? '#fff' : '#a1a1aa' }}>
              Criar Conta Grátis
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            {authTab === 'register' && (
              <>
                <input type="text" required placeholder="Seu nome completo" value={fullName} onChange={(e) => setFullName(e.target.value)} style={{ width: '100%', padding: '0.75rem', borderRadius: '0.55rem', border: '1px solid #3b1747', backgroundColor: '#09060d', color: '#fff', boxSizing: 'border-box' }} />
                <input type="tel" placeholder="WhatsApp com DDD (opcional — alertas e grupo VIP)" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} style={{ width: '100%', padding: '0.75rem', borderRadius: '0.55rem', border: '1px solid #3b1747', backgroundColor: '#09060d', color: '#fff', boxSizing: 'border-box' }} />
                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', color: '#d8b4fe', marginBottom: '0.3rem' }}>
                    Modalidade inicial:
                  </label>
                  <select value={selectedPlan} onChange={(e) => setSelectedPlan(e.target.value as PlanTier)} style={{ width: '100%', padding: '0.75rem', borderRadius: '0.55rem', border: '1px solid #930089', backgroundColor: '#09060d', color: '#fff', fontSize: '0.84rem', fontWeight: 700 }}>
                    {SUBSCRIPTION_PLANS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.price === 0 ? 'GRÁTIS (Sem pagamento agora)' : `${formatBRL(p.price)} (${p.discountBadge})`}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedPlan !== 'free' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', color: '#d8b4fe', marginBottom: '0.3rem' }}>
                      Forma de pagamento:
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', backgroundColor: '#09060d', padding: '0.3rem', borderRadius: '0.55rem', border: '1px solid #3b1747' }}>
                      <button type="button" onClick={() => setPaymentMethod('pix')} style={{ padding: '0.55rem', borderRadius: '0.4rem', border: 'none', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', backgroundColor: paymentMethod === 'pix' ? '#930089' : 'transparent', color: paymentMethod === 'pix' ? '#fff' : '#a1a1aa' }}>
                        💠 Pix (QR Code)
                      </button>
                      <button type="button" onClick={() => setPaymentMethod('card_recurring')} style={{ padding: '0.55rem', borderRadius: '0.4rem', border: 'none', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', backgroundColor: paymentMethod === 'card_recurring' ? '#930089' : 'transparent', color: paymentMethod === 'card_recurring' ? '#fff' : '#a1a1aa' }}>
                        💳 Cartão de Crédito
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            <input type="email" required placeholder="Seu e-mail" value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: '100%', padding: '0.75rem', borderRadius: '0.55rem', border: '1px solid #3b1747', backgroundColor: '#09060d', color: '#fff', boxSizing: 'border-box' }} />

            {authTab !== 'forgot' && (
              <input type="password" required minLength={6} placeholder="Sua senha (mín. 6 caracteres)" value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: '100%', padding: '0.75rem', borderRadius: '0.55rem', border: '1px solid #3b1747', backgroundColor: '#09060d', color: '#fff', boxSizing: 'border-box' }} />
            )}

            {feedback && (
              <div style={{ padding: '0.65rem', borderRadius: '0.5rem', backgroundColor: feedback.type === 'err' ? '#450a0a' : '#14532d', color: feedback.type === 'err' ? '#fca5a5' : '#86efac', fontSize: '0.8rem' }}>
                {feedback.text}
              </div>
            )}

            <button type="submit" disabled={loading} style={{ width: '100%', padding: '0.9rem', borderRadius: '0.6rem', border: 'none', background: 'linear-gradient(90deg, #930089, #7e22ce)', color: '#fff', fontSize: '0.95rem', fontWeight: 800, cursor: 'pointer' }}>
              {loading
                ? 'Processando...'
                : authTab === 'forgot'
                ? 'Enviar Link de Recuperação'
                : authTab === 'register'
                ? selectedPlan === 'free'
                  ? '🆓 Entrar Gratuitamente Agora'
                  : 'Continuar para Adesão do Plano'
                : 'Entrar no Sistema'}
            </button>
          </form>

          <div style={{ marginTop: '0.85rem', display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
            <button type="button" onClick={() => { setAuthTab(authTab === 'forgot' ? 'login' : 'forgot'); setFeedback(null); }} style={{ background: 'none', border: 'none', color: '#a1a1aa', cursor: 'pointer', padding: 0 }}>
              {authTab === 'forgot' ? '← Voltar ao login' : 'Esqueceu sua senha?'}
            </button>
            {authTab === 'login' && (
              <button type="button" onClick={() => { setAuthTab('register'); setSelectedPlan('free'); setFeedback(null); }} style={{ background: 'none', border: 'none', color: '#e879f9', fontWeight: 700, cursor: 'pointer', padding: 0 }}>
                Criar conta grátis →
              </button>
            )}
          </div>
        </div>
        {SUPPORT_CONTACTS.whatsappInviteCode && (
          <button
            type="button"
            onClick={() => setWaModalOpen(true)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.85rem 1rem',
              borderRadius: '0.85rem',
              backgroundColor: '#f0fdf4',
              border: '1.5px solid #16a34a',
              color: '#14532d',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <div>
              <strong style={{ display: 'block', fontSize: '0.84rem', color: '#15803d' }}>
                📲 Comunidade Oficial LOTO ENGINE
              </strong>
              <span style={{ fontSize: '0.72rem', color: '#166534' }}>
                Entre no grupo do WhatsApp para alertas de acumulados e novidades
              </span>
            </div>
            <span style={{ backgroundColor: '#16a34a', color: '#fff', padding: '0.35rem 0.65rem', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 800, flexShrink: 0 }}>
              Entrar →
            </span>
          </button>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '0.95rem', margin: 0, color: '#f0abfc' }}>💎 Planos de Acesso Oficial</h2>
            <button type="button" onClick={() => setShowAllPlans(!showAllPlans)} style={{ background: 'none', border: '1px solid #3b1747', borderRadius: '999px', padding: '0.25rem 0.65rem', color: '#d8b4fe', fontSize: '0.72rem', cursor: 'pointer' }}>
              {showAllPlans ? 'Ver 3 principais' : 'Ver todos os planos'}
            </button>
          </div>

          {visiblePlans.map((plan) => {
            const isSelected = selectedPlan === plan.id;
            const spotsLeft = spotsMap[plan.id] ?? plan.initialSpotsMin;

            return (
              <div
                key={plan.id}
                onClick={() => { setSelectedPlan(plan.id); setAuthTab('register'); }}
                style={{
                  padding: '1rem',
                  borderRadius: '0.9rem',
                  backgroundColor: isSelected ? '#1d1129' : '#120d18',
                  border: plan.highlightBadge || isSelected ? '1.5px solid #c084fc' : '1px solid #2e1538',
                  cursor: 'pointer',
                  position: 'relative',
                }}
              >
                {plan.highlightBadge && (
                  <span style={{ position: 'absolute', top: '-10px', right: '12px', backgroundColor: '#930089', color: '#fff', fontSize: '0.65rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '999px' }}>
                    {plan.highlightBadge}
                  </span>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <strong style={{ fontSize: '0.98rem', color: '#fff' }}>{plan.name}</strong>
                    <span style={{ display: 'block', fontSize: '0.72rem', color: '#a1a1aa' }}>{plan.periodLabel}</span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: '0.72rem', color: '#71717a', textDecoration: 'line-through', marginRight: '0.4rem' }}>
                      {formatBRL(plan.originalPrice)}
                    </span>
                    <span style={{ fontSize: '0.68rem', fontWeight: 800, backgroundColor: '#14532d', color: '#86efac', padding: '0.15rem 0.4rem', borderRadius: '0.3rem' }}>
                      {plan.discountBadge}
                    </span>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#f0abfc', marginTop: '0.1rem' }}>
                      {formatBRL(plan.price)}
                    </div>
                    <span style={{ fontSize: '0.68rem', color: '#a1a1aa' }}>{plan.monthlyEquivalent}</span>
                  </div>
                </div>

                <div style={{ marginTop: '0.65rem', paddingTop: '0.55rem', borderTop: '1px solid #271530', fontSize: '0.75rem', color: '#e4e4e7', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  {plan.perksSummary.map((perk, i) => (
                    <span key={i}>✅ {perk}</span>
                  ))}
                  <span style={{ color: '#fbbf24', fontSize: '0.72rem', marginTop: '0.2rem' }}>
                    ⏳ Restam apenas <strong>{spotsLeft} vagas</strong> nesta condição promocional
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <footer style={{ textAlign: 'center', fontSize: '0.72rem', color: '#a1a1aa', paddingTop: '0.75rem', borderTop: '1px solid #2e1538', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div>
            Dúvidas antes de assinar? Fale com nosso time:{' '}
            <a href={`mailto:${SUPPORT_CONTACTS.salesEmail}?subject=Duvida%20LOTO%20ENGINE`} style={{ color: '#e879f9', fontWeight: 700, textDecoration: 'none' }}>
              {SUPPORT_CONTACTS.salesEmail}
            </a>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setLegalTab('terms')} style={{ background: 'none', border: 'none', color: '#d8b4fe', textDecoration: 'underline', fontSize: '0.72rem', cursor: 'pointer', padding: 0 }}>
              Termos de Uso
            </button>
            <span>•</span>
            <button type="button" onClick={() => setLegalTab('responsible')} style={{ background: 'none', border: 'none', color: '#fbbf24', textDecoration: 'underline', fontSize: '0.72rem', cursor: 'pointer', padding: 0 }}>
              🔞 Jogo Responsável (+18)
            </button>
            <span>•</span>
            <button type="button" onClick={() => setLegalTab('privacy')} style={{ background: 'none', border: 'none', color: '#d8b4fe', textDecoration: 'underline', fontSize: '0.72rem', cursor: 'pointer', padding: 0 }}>
              Privacidade
            </button>
          </div>
          <p style={{ margin: 0, fontSize: '0.66rem', color: '#71717a', lineHeight: 1.4 }}>
            Ferramenta independente de análise estatística e combinatória. Não possui vínculo com a Caixa Econômica Federal e não garante premiações futuras. Proibido para menores de 18 anos.
          </p>
        </footer>
      </div>
    </div>
  );
}
