'use client';

import { useState } from 'react';
import {
  formatBRL,
  getPlanById,
  PAID_SUBSCRIPTION_PLANS,
  PlanTier,
} from '@/lib/config/plans';

interface ManagedUser {
  id: string;
  email: string;
  email_confirmed?: boolean;
  last_sign_in_at?: string | null;
  is_admin: boolean;
  plan_tier: string;
  scheduled_plan_tier?: string | null;
  subscription_status: string;
  subscription_expires_at: string | null;
  created_at?: string;
  tickets_total?: number;
  tickets_lf?: number;
  tickets_lm?: number;
  winning_tickets?: number;
  total_prize_won?: number;
}

interface SystemStats {
  totalTicketsSystem: number;
  totalLfTickets: number;
  totalLmTickets: number;
  totalWinningTicketsSystem?: number;
  totalPrizeWonSystem?: number;
  latestLfContest: number | null;
  latestLfDate: string | null;
  latestLmContest: number | null;
  latestLmDate: string | null;
  paywallEnabled: boolean;
  telegramConfigured: boolean;
  mpConfigured: boolean;
}

function fmtDateShort(iso?: string | null): string {
  if (!iso) return 'Nunca';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminUsersPanel({ adminId }: { adminId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [adminTab, setAdminTab] = useState<'users' | 'system'>('users');
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'winners' | 'free' | 'expiring'>('all');
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [customDaysMap, setCustomDaysMap] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');

  async function loadUsers() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/users?adminId=${encodeURIComponent(adminId)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success) {
        setUsers(data.users || []);
        if (data.systemStats) setSystemStats(data.systemStats);
      } else {
        setFeedback(`❌ ${data.error}`);
      }
    } catch {
      setFeedback('❌ Falha ao carregar dados do Painel ADM.');
    } finally {
      setLoading(false);
    }
  }

  function handleToggle() {
    const next = !expanded;
    setExpanded(next);
    if (next && users.length === 0) {
      loadUsers();
    }
  }

  async function handleDaysDelta(targetUserId: string, planTier: PlanTier, deltaDays: number) {
    setBusyUser(targetUserId);
    setFeedback('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminId,
          action: 'update_user',
          targetUserId,
          planTier,
          deltaDays,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setFeedback(data.message || '✅ Atualizado com sucesso!');
      await loadUsers();
    } catch (err) {
      setFeedback(`❌ ${err instanceof Error ? err.message : 'Erro ao atualizar.'}`);
    } finally {
      setBusyUser(null);
    }
  }

  async function handleSetTierOnly(targetUserId: string, planTier: PlanTier) {
    setBusyUser(targetUserId);
    setFeedback('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminId,
          action: 'set_tier_only',
          targetUserId,
          planTier,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setFeedback(data.message || '✅ Plano alterado!');
      await loadUsers();
    } catch (err) {
      setFeedback(`❌ ${err instanceof Error ? err.message : 'Erro ao alterar plano.'}`);
    } finally {
      setBusyUser(null);
    }
  }

  async function handleRevoke(targetUserId: string) {
    setBusyUser(targetUserId);
    setFeedback('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId, action: 'revoke', targetUserId, revoke: true }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setFeedback(data.message || '🔒 Acesso suspenso.');
      await loadUsers();
    } catch (err) {
      setFeedback(`❌ ${err instanceof Error ? err.message : 'Erro ao suspender.'}`);
    } finally {
      setBusyUser(null);
    }
  }
  async function handleTestTelegram() {
    setBusyUser('__system__');
    setFeedback('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId, action: 'test_telegram' }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setFeedback(data.message || '✅ Aviso enviado no Telegram!');
    } catch (err) {
      setFeedback(`❌ ${err instanceof Error ? err.message : 'Erro no Telegram.'}`);
    } finally {
      setBusyUser(null);
    }
  }

  async function handleTogglePaywall() {
    if (!systemStats) return;
    setBusyUser('__system__');
    setFeedback('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminId,
          action: 'toggle_paywall',
          paywallEnabled: !systemStats.paywallEnabled,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setFeedback(data.message || '✅ Paywall atualizado!');
      await loadUsers();
    } catch (err) {
      setFeedback(`❌ ${err instanceof Error ? err.message : 'Erro ao alternar paywall.'}`);
    } finally {
      setBusyUser(null);
    }
  }

  const nonAdminUsers = users.filter((u) => !u.is_admin);
  const activeUsers = nonAdminUsers.filter(
    (u) =>
      u.subscription_status === 'active' &&
      (!u.subscription_expires_at || new Date(u.subscription_expires_at).getTime() > Date.now())
  );
  const winnersUsers = nonAdminUsers.filter((u) => (u.winning_tickets ?? 0) > 0);
  const expiringUsers = activeUsers.filter((u) => {
    if (!u.subscription_expires_at) return false;
    const days = Math.ceil(
      (new Date(u.subscription_expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    );
    return days >= 0 && days <= 5;
  });

  const estimatedRevenue = activeUsers.reduce(
    (sum, u) => sum + getPlanById(u.plan_tier).price,
    0
  );

  const filtered = nonAdminUsers.filter((u) => {
    const matchesSearch =
      u.email.toLowerCase().includes(search.trim().toLowerCase()) ||
      u.id.toLowerCase().includes(search.trim().toLowerCase());
    if (!matchesSearch) return false;

    const isAct =
      u.subscription_status === 'active' &&
      (!u.subscription_expires_at || new Date(u.subscription_expires_at).getTime() > Date.now());

    if (statusFilter === 'active') return isAct;
    if (statusFilter === 'winners') return (u.winning_tickets ?? 0) > 0;
    if (statusFilter === 'free') return !isAct;
    if (statusFilter === 'expiring') {
      if (!isAct || !u.subscription_expires_at) return false;
      const d = Math.ceil(
        (new Date(u.subscription_expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
      );
      return d >= 0 && d <= 5;
    }
    return true;
  });

  return (
    <div
      style={{
        marginBottom: '0.9rem',
        padding: '0.85rem 0.9rem',
        borderRadius: '0.85rem',
        backgroundColor: '#120d18',
        border: '1.5px solid #930089',
        fontSize: '0.78rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ color: '#f0abfc', fontSize: '0.86rem' }}>
          👑 Painel ADM PRO — Gestão & Sistema
        </strong>
        <button
          type="button"
          onClick={handleToggle}
          style={{
            padding: '0.3rem 0.7rem',
            borderRadius: '999px',
            border: '1px solid #e879f9',
            backgroundColor: expanded ? '#930089' : '#1d1129',
            color: '#fff',
            fontSize: '0.72rem',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          {expanded ? 'Fechar' : 'Gerenciar'}
        </button>
      </div>

      {expanded && (
        <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem', textAlign: 'center' }}>
            <div style={{ padding: '0.45rem 0.25rem', borderRadius: '0.45rem', backgroundColor: '#09060d', border: '1px solid #2e1538' }}>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#a1a1aa' }}>Contas</span>
              <strong style={{ color: '#fff', fontSize: '0.82rem' }}>{nonAdminUsers.length}</strong>
            </div>
            <div style={{ padding: '0.45rem 0.25rem', borderRadius: '0.45rem', backgroundColor: '#09060d', border: '1px solid #2e1538' }}>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#a1a1aa' }}>Ativos</span>
              <strong style={{ color: '#4ade80', fontSize: '0.82rem' }}>{activeUsers.length}</strong>
            </div>
            <div style={{ padding: '0.45rem 0.25rem', borderRadius: '0.45rem', backgroundColor: '#09060d', border: '1px solid #2e1538' }}>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#a1a1aa' }}>Premiados</span>
              <strong style={{ color: '#fbbf24', fontSize: '0.82rem' }}>{winnersUsers.length}</strong>
            </div>
            <div style={{ padding: '0.45rem 0.25rem', borderRadius: '0.45rem', backgroundColor: '#09060d', border: '1px solid #2e1538' }}>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#a1a1aa' }}>Receita Ativa</span>
              <strong style={{ color: '#f0abfc', fontSize: '0.78rem' }}>{formatBRL(estimatedRevenue)}</strong>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', backgroundColor: '#09060d', padding: '0.28rem', borderRadius: '0.55rem', border: '1px solid #3b1747' }}>
            <button
              type="button"
              onClick={() => setAdminTab('users')}
              style={{
                padding: '0.45rem',
                borderRadius: '0.42rem',
                border: 'none',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
                backgroundColor: adminTab === 'users' ? '#930089' : 'transparent',
                color: adminTab === 'users' ? '#fff' : '#d8b4fe',
              }}
            >
              👥 Clientes & Dias ({nonAdminUsers.length})
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('system')}
              style={{
                padding: '0.45rem',
                borderRadius: '0.42rem',
                border: 'none',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
                backgroundColor: adminTab === 'system' ? '#930089' : 'transparent',
                color: adminTab === 'system' ? '#fff' : '#d8b4fe',
              }}
            >
              ⚙️ Sistema & Alertas
            </button>
          </div>
          {feedback && (
            <div style={{ padding: '0.5rem 0.65rem', borderRadius: '0.45rem', backgroundColor: feedback.startsWith('❌') ? '#450a0a' : '#14532d', color: feedback.startsWith('❌') ? '#fca5a5' : '#86efac', fontSize: '0.73rem', fontWeight: 700 }}>
              {feedback}
            </div>
          )}

          {adminTab === 'system' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ padding: '0.65rem', borderRadius: '0.55rem', backgroundColor: '#09060d', border: '1px solid #2e1538', display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.74rem', color: '#e4e4e7' }}>
                <strong style={{ color: '#f0abfc' }}>📊 Telemetria do Banco & Premiações:</strong>
                <div>🎟️ Total de bilhetes salvos na banca: <strong>{systemStats?.totalTicketsSystem ?? 0}</strong> (🟣 {systemStats?.totalLfTickets ?? 0} LF • 🟠 {systemStats?.totalLmTickets ?? 0} LM)</div>
                <div>🏆 Bilhetes premiados no app: <strong>{systemStats?.totalWinningTicketsSystem ?? 0}</strong> • Total ganho: <strong style={{ color: '#4ade80' }}>{formatBRL(systemStats?.totalPrizeWonSystem ?? 0)}</strong></div>
                <div>🟣 Último concurso Lotofácil: <strong>#{systemStats?.latestLfContest || '—'}</strong> ({systemStats?.latestLfDate || '—'})</div>
                <div>🟠 Último concurso Lotomania: <strong>#{systemStats?.latestLmContest || '—'}</strong> ({systemStats?.latestLmDate || '—'})</div>
                <div>💳 Mercado Pago Token: <strong>{systemStats?.mpConfigured ? '✅ Configurado' : '⚠️ Ausente'}</strong></div>
                <div>📲 Bot Telegram Vendas: <strong>{systemStats?.telegramConfigured ? '✅ Configurado' : '⚠️ Pendente na Vercel'}</strong></div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                <button
                  type="button"
                  disabled={busyUser === '__system__'}
                  onClick={handleTestTelegram}
                  style={{
                    padding: '0.6rem 0.5rem',
                    borderRadius: '0.5rem',
                    border: '1px solid #0284c7',
                    backgroundColor: '#0c4a6e',
                    color: '#e0f2fe',
                    fontSize: '0.73rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  🔔 Testar Aviso Telegram
                </button>

                <button
                  type="button"
                  disabled={busyUser === '__system__'}
                  onClick={handleTogglePaywall}
                  style={{
                    padding: '0.6rem 0.5rem',
                    borderRadius: '0.5rem',
                    border: 'none',
                    backgroundColor: systemStats?.paywallEnabled ? '#15803d' : '#b45309',
                    color: '#ffffff',
                    fontSize: '0.73rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {systemStats?.paywallEnabled ? '🔒 Paywall: ATIVO' : '🔓 Paywall: ABERTO'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {(
                  [
                    { id: 'all', label: `Todos (${nonAdminUsers.length})` },
                    { id: 'active', label: `Ativos (${activeUsers.length})` },
                    { id: 'winners', label: `🏆 Premiados (${winnersUsers.length})` },
                    { id: 'free', label: `Gratuitos (${nonAdminUsers.length - activeUsers.length})` },
                    { id: 'expiring', label: `Venc. ≤5d (${expiringUsers.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    style={{
                      padding: '0.25rem 0.5rem',
                      borderRadius: '999px',
                      border: statusFilter === tab.id ? '1px solid #f0abfc' : '1px solid #3b1747',
                      backgroundColor: statusFilter === tab.id ? '#930089' : '#09060d',
                      color: statusFilter === tab.id ? '#fff' : '#d4d4d8',
                      fontSize: '0.67rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <input
                  type="text"
                  placeholder="Buscar por e-mail ou ID..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '0.45rem 0.6rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #3b1747',
                    backgroundColor: '#09060d',
                    color: '#fff',
                    fontSize: '0.75rem',
                  }}
                />
                <button
                  type="button"
                  onClick={loadUsers}
                  disabled={loading}
                  style={{
                    padding: '0.45rem 0.65rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #3b1747',
                    backgroundColor: '#1d1129',
                    color: '#e879f9',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {loading ? '...' : '🔄'}
                </button>
              </div>

              <div style={{ maxHeight: '360px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {filtered.map((u) => {
                  const plan = getPlanById(u.plan_tier);
                  const isActive =
                    u.subscription_status === 'active' &&
                    (!u.subscription_expires_at ||
                      new Date(u.subscription_expires_at).getTime() > Date.now());
                  const daysLeft = u.subscription_expires_at
                    ? Math.max(
                        0,
                        Math.ceil(
                          (new Date(u.subscription_expires_at).getTime() - Date.now()) /
                            (1000 * 60 * 60 * 24)
                        )
                      )
                    : 0;
                  const customDaysVal = customDaysMap[u.id] ?? '7';

                  return (
                    <div
                      key={u.id}
                      style={{
                        padding: '0.65rem',
                        borderRadius: '0.6rem',
                        backgroundColor: '#09060d',
                        border: isActive ? '1px solid #581c87' : '1px solid #27272a',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.42rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                        <strong style={{ color: '#f4f4f5', fontSize: '0.74rem', wordBreak: 'break-all' }}>
                          {u.email}
                        </strong>
                        <span
                          style={{
                            padding: '0.14rem 0.45rem',
                            borderRadius: '0.3rem',
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            flexShrink: 0,
                            backgroundColor: isActive ? '#14532d' : '#27272a',
                            color: isActive ? '#86efac' : '#a1a1aa',
                          }}
                        >
                          {isActive ? `${plan.name} (${daysLeft}d)` : 'Gratuito / Inativo'}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.66rem', color: '#a1a1aa', display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                        <span>📅 Cad: {fmtDateShort(u.created_at)}</span>
                        <span>🔑 Login: {fmtDateShort(u.last_sign_in_at)}</span>
                        <span>🎟️ Jogos: {u.tickets_total ?? 0}</span>
                        {(u.winning_tickets ?? 0) > 0 && (
                          <span
                            style={{
                              padding: '0.1rem 0.42rem',
                              borderRadius: '0.3rem',
                              backgroundColor: '#14532d',
                              border: '1px solid #16a34a',
                              color: '#86efac',
                              fontWeight: 800,
                            }}
                          >
                            🏆 {u.winning_tickets} premiado(s) • {formatBRL(u.total_prize_won ?? 0)}
                          </span>
                        )}
                        {isActive && u.subscription_expires_at && (
                          <span>⏳ Vence: {fmtDateShort(u.subscription_expires_at)}</span>
                        )}
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem' }}>
                        {PAID_SUBSCRIPTION_PLANS.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={busyUser === u.id}
                            onClick={() => handleDaysDelta(u.id, p.id, p.durationDays)}
                            style={{
                              padding: '0.24rem 0.45rem',
                              borderRadius: '0.32rem',
                              border: '1px solid #581c87',
                              backgroundColor: '#1d1129',
                              color: '#f0abfc',
                              fontSize: '0.65rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            +{p.durationDays}d {p.name}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap', paddingTop: '0.2rem', borderTop: '1px solid #1e1b2e' }}>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={customDaysVal}
                          onChange={(e) =>
                            setCustomDaysMap((prev) => ({ ...prev, [u.id]: e.target.value }))
                          }
                          style={{
                            width: '3.2rem',
                            padding: '0.22rem 0.3rem',
                            borderRadius: '0.3rem',
                            border: '1px solid #581c87',
                            backgroundColor: '#120d18',
                            color: '#fff',
                            fontSize: '0.68rem',
                            textAlign: 'center',
                            fontWeight: 700,
                          }}
                        />
                        <button
                          type="button"
                          disabled={busyUser === u.id}
                          onClick={() => {
                            const d = Math.max(1, Number(customDaysVal) || 1);
                            handleDaysDelta(u.id, (u.plan_tier as PlanTier) || 'monthly', d);
                          }}
                          style={{
                            padding: '0.24rem 0.45rem',
                            borderRadius: '0.3rem',
                            border: '1px solid #15803d',
                            backgroundColor: '#14532d',
                            color: '#86efac',
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          + Dias
                        </button>
                        <button
                          type="button"
                          disabled={busyUser === u.id || !isActive}
                          onClick={() => {
                            const d = Math.max(1, Number(customDaysVal) || 1);
                            handleDaysDelta(u.id, (u.plan_tier as PlanTier) || 'monthly', -d);
                          }}
                          style={{
                            padding: '0.24rem 0.45rem',
                            borderRadius: '0.3rem',
                            border: '1px solid #92400e',
                            backgroundColor: '#451a03',
                            color: '#fde68a',
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            cursor: isActive ? 'pointer' : 'not-allowed',
                            opacity: isActive ? 1 : 0.45,
                          }}
                        >
                          - Dias
                        </button>

                        {isActive && (
                          <select
                            value={u.plan_tier}
                            disabled={busyUser === u.id}
                            onChange={(e) => handleSetTierOnly(u.id, e.target.value as PlanTier)}
                            style={{
                              padding: '0.22rem 0.35rem',
                              borderRadius: '0.3rem',
                              border: '1px solid #3b1747',
                              backgroundColor: '#1d1129',
                              color: '#e9d5ff',
                              fontSize: '0.65rem',
                              fontWeight: 700,
                            }}
                          >
                            {PAID_SUBSCRIPTION_PLANS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        )}

                        {isActive && (
                          <button
                            type="button"
                            disabled={busyUser === u.id}
                            onClick={() => handleRevoke(u.id)}
                            style={{
                              padding: '0.24rem 0.45rem',
                              borderRadius: '0.3rem',
                              border: '1px solid #7f1d1d',
                              backgroundColor: '#450a0a',
                              color: '#fca5a5',
                              fontSize: '0.65rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Bloquear
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
