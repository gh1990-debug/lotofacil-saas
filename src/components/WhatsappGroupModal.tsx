'use client';

import { useState } from 'react';
import { SUPPORT_CONTACTS } from '@/lib/config/plans';

interface WhatsappGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function WhatsappGroupModal({ isOpen, onClose }: WhatsappGroupModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const inviteCode = SUPPORT_CONTACTS.whatsappInviteCode;
  const webInviteUrl = `https://whatsapp.com{inviteCode}`;
  const nativeAppUrl = `whatsapp://chat?code=${inviteCode}`;
  const qrImageUrl = `https://qrserver.com{encodeURIComponent(webInviteUrl)}`;

  function handleOpenNativeApp() {
    window.location.href = nativeAppUrl;
  }

  function handleCopyInvite() {
    navigator.clipboard.writeText(webInviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  }
  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.85)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ width: '100%', maxWidth: '400px', backgroundColor: '#ffffff', border: '2px solid #16a34a', borderRadius: '1rem', padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem', textAlign: 'center', color: '#18181b' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: '0.96rem', color: '#15803d' }}>
            📲 Comunidade Oficial LOTO ENGINE
          </strong>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.1rem', color: '#52525b', cursor: 'pointer', fontWeight: 800 }}>
            ✕
          </button>
        </div>

        <p style={{ margin: 0, fontSize: '0.76rem', color: '#3f3f46', lineHeight: 1.4 }}>
          No celular, toque no botão verde abaixo para abrir direto no aplicativo WhatsApp. No computador, aponte a câmera para o QR Code:
        </p>

        <img
          src={qrImageUrl}
          alt="QR Code Grupo WhatsApp LOTO ENGINE"
          style={{ width: '175px', height: '175px', margin: '0 auto', borderRadius: '0.6rem', border: '1.5px solid #86efac', padding: '0.35rem', backgroundColor: '#ffffff' }}
        />

        <button
          type="button"
          onClick={handleOpenNativeApp}
          style={{ width: '100%', padding: '0.82rem', borderRadius: '0.55rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontSize: '0.86rem', fontWeight: 800, cursor: 'pointer' }}
        >
          📲 Abrir Direto no App WhatsApp
        </button>

        <button
          type="button"
          onClick={handleCopyInvite}
          style={{ width: '100%', padding: '0.68rem', borderRadius: '0.55rem', border: '1.5px solid #16a34a', backgroundColor: '#f0fdf4', color: '#15803d', fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer' }}
        >
          {copied ? '✅ Link do Grupo Copiado!' : '📋 Copiar Link de Convite'}
        </button>

        <span style={{ fontSize: '0.68rem', color: '#52525b' }}>
          Dica: se preferir, cole o link copiado em qualquer conversa no seu WhatsApp e toque para entrar.
        </span>
      </div>
    </div>
  );
}
