'use client';

import { SOCIAL_LINKS, SUPPORT_CONTACTS } from '@/lib/config/plans';

interface WhatsappGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  canAccessVipWhatsapp?: boolean;
  onOpenPlans?: () => void;
}

export function WhatsappGroupModal({
  isOpen,
  onClose,
  canAccessVipWhatsapp = false,
  onOpenPlans,
}: WhatsappGroupModalProps) {
  if (!isOpen) return null;

  const networks = [
    {
      name: 'TikTok',
      handle: 'Cortes & Estratégias Rápidas',
      url: SOCIAL_LINKS.tiktok,
      bg: '#09090b',
      border: '#3f3f46',
      accent: '#22d3ee',
      icon: '🎵',
    },
    {
      name: 'Instagram',
      handle: 'Resultados & Bastidores',
      url: SOCIAL_LINKS.instagram,
      bg: '#2e1028',
      border: '#db2777',
      accent: '#f472b6',
      icon: '📸',
    },
    {
      name: 'YouTube',
      handle: 'Análises Completas & Tutoriais',
      url: SOCIAL_LINKS.youtube,
      bg: '#2b0d0d',
      border: '#dc2626',
      accent: '#f87171',
      icon: '▶️',
    },
    {
      name: 'Kwai',
      handle: 'Dicas Diárias & Palpites Térmicos',
      url: SOCIAL_LINKS.kwai,
      bg: '#2c1507',
      border: '#ea580c',
      accent: '#fb923c',
      icon: '🔥',
    },
    {
      name: 'Telegram',
      handle: 'Canal de Alertas em Tempo Real',
      url: SOCIAL_LINKS.telegram,
      bg: '#0c2438',
      border: '#0284c7',
      accent: '#38bdf8',
      icon: '✈️',
    },
  ];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        backgroundColor: 'rgba(5, 3, 10, 0.88)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '440px',
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: '1rem',
          backgroundColor: '#120d18',
          border: '1.5px solid #930089',
          padding: '1.15rem',
          color: '#f3e8ff',
          boxShadow: '0 20px 50px rgba(0,0,0,0.85)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #3b1747',
            paddingBottom: '0.65rem',
          }}
        >
          <div>
            <strong style={{ display: 'block', fontSize: '0.98rem', color: '#f0abfc' }}>
              🌐 Comunidade & Redes Oficiais
            </strong>
            <span style={{ fontSize: '0.72rem', color: '#a1a1aa' }}>
              Acompanhe análises diárias, vídeos e alertas do LOTO ENGINE
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              backgroundColor: '#271738',
              color: '#e9d5ff',
              border: '1px solid #581c87',
              borderRadius: '0.5rem',
              padding: '0.35rem 0.65rem',
              fontSize: '0.75rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕ Fechar
          </button>
        </div>

        {/* GRUPO VIP WHATSAPP — EXCLUSIVO TRIMESTRAL / TRIMESTRAL PRO */}
        {canAccessVipWhatsapp ? (
          <div
            style={{
              padding: '0.85rem',
              borderRadius: '0.8rem',
              backgroundColor: '#052e16',
              border: '1.5px solid #22c55e',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '0.86rem', color: '#86efac' }}>
                📲 Grupo VIP WhatsApp (Liberado)
              </strong>
              <span
                style={{
                  fontSize: '0.62rem',
                  fontWeight: 900,
                  padding: '0.15rem 0.45rem',
                  borderRadius: '999px',
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                }}
              >
                TRIMESTRAL+
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.74rem', color: '#dcfce7', lineHeight: 1.4 }}>
              Seu plano dá acesso direto ao nosso grupo fechado de alertas térmicos, bolões e suporte prioritário.
            </p>
            <a
              href={SUPPORT_CONTACTS.whatsappGroupUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'block',
                textAlign: 'center',
                padding: '0.68rem',
                borderRadius: '0.55rem',
                backgroundColor: '#16a34a',
                color: '#ffffff',
                fontSize: '0.8rem',
                fontWeight: 900,
                textDecoration: 'none',
              }}
            >
              🚀 Entrar no Grupo VIP do WhatsApp ↗
            </a>
          </div>
        ) : (
          <div
            style={{
              padding: '0.8rem',
              borderRadius: '0.8rem',
              backgroundColor: '#1d1129',
              border: '1px solid #6b21a8',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem',
            }}
          >
            <strong style={{ fontSize: '0.82rem', color: '#fbbf24' }}>
              🔒 Grupo VIP WhatsApp — Exclusivo Trimestral+
            </strong>
            <span style={{ fontSize: '0.73rem', color: '#d4d4d8', lineHeight: 1.4 }}>
              O ingresso no grupo fechado do WhatsApp é um benefício exclusivo para assinantes dos planos <strong>Trimestral</strong> e <strong>Trimestral Pro</strong>.
            </span>
            {onOpenPlans && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPlans();
                }}
                style={{
                  padding: '0.55rem',
                  borderRadius: '0.5rem',
                  border: 'none',
                  background: 'linear-gradient(90deg, #930089, #7e22ce)',
                  color: '#ffffff',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ⬆️ Conhecer Planos Trimestral / Pro
              </button>
            )}
          </div>
        )}

        {/* REDES SOCIAIS OFICIAIS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <strong style={{ fontSize: '0.78rem', color: '#d8b4fe' }}>
            📱 Siga nossos canais oficiais:
          </strong>
          {networks.map((net) => (
            <a
              key={net.name}
              href={net.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.6rem 0.75rem',
                borderRadius: '0.65rem',
                backgroundColor: net.bg,
                border: `1px solid ${net.border}`,
                textDecoration: 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <span style={{ fontSize: '1.1rem' }}>{net.icon}</span>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.8rem', color: '#ffffff' }}>
                    {net.name}
                  </strong>
                  <span style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1' }}>
                    {net.handle}
                  </span>
                </div>
              </div>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, color: net.accent }}>
                Seguir ↗
              </span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
