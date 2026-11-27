'use client';

import { useState } from 'react';
import { formatBRL, getPlanById, PlanTier, SUBSCRIPTION_PLANS } from '@/lib/config/plans';

interface ManagedUser {
  id: string;
  email: string;
  is_admin: boolean;
  plan_tier: string;
  subscription_status: string;
  subscription_expires_at: string | null;
}

export function AdminUsersPanel({ adminId }: { adminId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [search, setSearch] = useState('');
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  async function loadUsers() {
    setLoading(true);
    setFeedback('');
    try {
      const res = await fetch(`/api/admin/users?adminId=${encodeURIComponent(adminId)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success) setUsers(data.users || []);
      else setFeedback(`❌ ${data.error}`);
    } catch {
      setFeedback('❌ Falha ao carregar assinantes.');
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

  async function handleGrant(targetUserId: string, planTier: PlanTier, addDays: number) {
    setBusyUser(targetUserId);
    setFeedback('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId, targetUserId, planTier, addDays }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setFeedback(`✅ Plano atualizado (+${addDays} dias)!`);
      await loadUsers();
    } catch (err) {
      setFeedback(`❌ ${err instanceof Error ? err.message : 'Erro ao liberar.'}`);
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
        body: JSON.stringify({ adminId, targetUserId, revoke: true }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setFeedback('🔒 Acesso suspenso.');
      await loadUsers();
    } catch (err) {
      setFeedback(`❌ ${err instanceof Error ? err.message : 'Erro ao suspender.'}`);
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
  const estimatedRevenue = activeUsers.reduce(
    (sum, u) => sum + getPlanById(u.plan_tier).price,
    0
  );

  const filtered = nonAdminUsers.filter((u) =>
    u.email.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div
      style={{
        marginBottom: '0.9rem',
        padding: '0.8rem 0.9rem',
        borderRadius: '0.75rem',
        backgroundColor: '#120d18',
        border: '1px solid #930089',
        fontSize: '0.78rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ color: '#f0abfc' }}>👑 Painel ADM — Assinantes & Receita</strong>
        <button
          type="button"
          onClick={handleToggle}
          style={{
            padding: '0.28rem 0.65rem',
            borderRadius: '999px',
            border: '1px solid #e879f9',
            backgroundColor: expanded ? '#930089' : '#1d1129',
            color: '#fff',
            fontSize: '0.72rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {expanded ? 'Fechar' : 'Gerenciar'}
        </button>
      </div>

      {expanded && (
        <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.4rem', textAlign: 'center' }}>
            <div style={{ padding: '0.45rem', borderRadius: '0.45rem', backgroundColor: '#09060d', border: '1px solid #2e1538' }}>
              <span style={{ display: 'block', fontSize: '0.65rem', color: '#a1a1aa' }}>Contas</span>
              <strong style={{ color: '#fff' }}>{nonAdminUsers.length}</strong>
            </div>
            <div style={{ padding: '0.45rem', borderRadius: '0.45rem', backgroundColor: '#09060d', border: '1px solid #2e1538' }}>
              <span style={{ display: 'block', fontSize: '0.65rem', color: '#a1a1aa' }}>Ativos</span>
              <strong style={{ color: '#4ade80' }}>{activeUsers.length}</strong>
            </div>
            <div style={{ padding: '0.45rem', borderRadius: '0.45rem', backgroundColor: '#09060d', border: '1px solid #2e1538' }}>
              <span style={{ display: 'block', fontSize: '0.65rem', color: '#a1a1aa' }}>Receita Ativa</span>
              <strong style={{ color: '#f0abfc' }}>{formatBRL(estimatedRevenue)}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <input
              type="text"
              placeholder="Buscar cliente por e-mail..."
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

          {feedback && <div style={{ fontSize: '0.74rem', color: '#86efac' }}>{feedback}</div>}

          <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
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

              return (
                <div
                  key={u.id}
                  style={{
                    padding: '0.6rem',
                    borderRadius: '0.55rem',
                    backgroundColor: '#09060d',
                    border: '1px solid #2e1538',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: '#e4e4e7', fontSize: '0.73rem', wordBreak: 'break-all' }}>
                      {u.email}
                    </strong>
                    <span
                      style={{
                        padding: '0.12rem 0.4rem',
                        borderRadius: '0.25rem',
                        fontSize: '0.65rem',
                        fontWeight: 800,
                        backgroundColor: isActive ? '#14532d' : '#450a0a',
                        color: isActive ? '#86efac' : '#fca5a5',
                      }}
                    >
                      {isActive ? `${plan.name.replace('Plano ', '')} (${daysLeft}d)` : 'Inativo'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                    {SUBSCRIPTION_PLANS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={busyUser === u.id}
                        onClick={() => handleGrant(u.id, p.id, p.durationDays)}
                        style={{
                          padding: '0.22rem 0.45rem',
                          borderRadius: '0.3rem',
                          border: '1px solid #3b1747',
                          backgroundColor: '#1d1129',
                          color: '#f0abfc',
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        +{p.durationDays}d ({p.name.replace('Plano ', '')})
                      </button>
                    ))}
                    {isActive && (
                      <button
                        type="button"
                        disabled={busyUser === u.id}
                        onClick={() => handleRevoke(u.id)}
                        style={{
                          padding: '0.22rem 0.45rem',
                          borderRadius: '0.3rem',
                          border: '1px solid #7f1d1d',
                          backgroundColor: '#450a0a',
                          color: '#fca5a5',
                          fontSize: '0.66rem',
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
        </div>
      )}
    </div>
  );
}
