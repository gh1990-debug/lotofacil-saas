'use client';

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'loto_engine_install_dismissed_v1';

export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
      if (isStandalone) return;

      const dismissed = sessionStorage.getItem(DISMISS_KEY);
      if (dismissed === '1') return;

      const ua = window.navigator.userAgent.toLowerCase();
      const iosDevice = /iphone|ipad|ipod/.test(ua);
      setIsIos(iosDevice);

      if (iosDevice) {
        setVisible(true);
      }

      const handleBeforeInstall = (e: Event) => {
        e.preventDefault();
        setDeferredPrompt(e as BeforeInstallPromptEvent);
        setVisible(true);
      };

      const handleAppInstalled = () => {
        setVisible(false);
        setDeferredPrompt(null);
      };

      window.addEventListener('beforeinstallprompt', handleBeforeInstall);
      window.addEventListener('appinstalled', handleAppInstalled);

      return () => {
        window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
        window.removeEventListener('appinstalled', handleAppInstalled);
      };
    } catch {
      // Silencioso
    }
  }, []);

  async function handleInstallClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setVisible(false);
      }
      setDeferredPrompt(null);
    } else if (isIos) {
      setShowIosGuide(!showIosGuide);
    }
  }

  function handleDismiss() {
    setVisible(false);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Silencioso
    }
  }

  if (!visible) return null;

  return (
    <div
      style={{
        backgroundColor: '#f3e8ff',
        borderBottom: '1px solid #d8b4fe',
        padding: '0.55rem 0.9rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.4rem',
        zIndex: 30,
      }}
    >
      <div
        style={{
          maxWidth: '520px',
          width: '100%',
          margin: '0 auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          <img
            src="/icon.png?v=3"
            alt="LOTO ENGINE"
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '7px',
              objectFit: 'cover',
              flexShrink: 0,
            }}
          />
          <div style={{ fontSize: '0.73rem', lineHeight: 1.25 }}>
            <strong style={{ color: '#581c87', display: 'block' }}>
              📲 Instale o App LOTO ENGINE
            </strong>
            <span style={{ color: '#3f3f46', fontSize: '0.68rem' }}>
              Acesso rápido direto da tela inicial do celular
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
          <button
            type="button"
            onClick={handleInstallClick}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '999px',
              border: 'none',
              backgroundColor: '#930089',
              color: '#ffffff',
              fontSize: '0.7rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {isIos ? 'Como Instalar' : 'Instalar'}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Fechar aviso"
            style={{
              background: 'none',
              border: 'none',
              color: '#6b21a8',
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              padding: '0.15rem 0.3rem',
            }}
          >
            ✕
          </button>
        </div>
      </div>

      {showIosGuide && isIos && (
        <div
          style={{
            maxWidth: '520px',
            width: '100%',
            margin: '0 auto',
            padding: '0.45rem 0.65rem',
            borderRadius: '0.5rem',
            backgroundColor: '#ffffff',
            border: '1px solid #c084fc',
            fontSize: '0.72rem',
            color: '#18181b',
            textAlign: 'center',
          }}
        >
          No Safari, toque no ícone de <strong>Compartilhar (↑)</strong> na barra inferior e escolha <strong>&ldquo;Adicionar à Tela de Início&rdquo;</strong>.
        </div>
      )}
    </div>
  );
}
