'use client';

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISPLAY_DURATION_MS = 10000;

export function InstallAppBanner({ triggerKey = 'guest' }: { triggerKey?: string }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    try {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
      if (isStandalone) {
        setVisible(false);
        return;
      }

      const ua = window.navigator.userAgent.toLowerCase();
      const iosDevice = /iphone|ipad|ipod/.test(ua);
      setIsIos(iosDevice);
      setProgress(100);
      setVisible(true);

      const handleBeforeInstall = (e: Event) => {
        e.preventDefault();
        setDeferredPrompt(e as BeforeInstallPromptEvent);
        setProgress(100);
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
  }, [triggerKey]);

  useEffect(() => {
    if (!visible || showIosGuide) return;

    const startTime = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, 100 - (elapsed / DISPLAY_DURATION_MS) * 100);
      setProgress(remaining);
      if (elapsed >= DISPLAY_DURATION_MS) {
        clearInterval(interval);
        setVisible(false);
      }
    }, 100);

    return () => clearInterval(interval);
  }, [visible, showIosGuide]);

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
    } else {
      setShowIosGuide(!showIosGuide);
    }
  }

  function handleDismiss() {
    setVisible(false);
    setShowIosGuide(false);
  }

  if (!visible) return null;

  return (
    <div
      style={{
        backgroundColor: '#f3e8ff',
        borderBottom: '1.5px solid #c084fc',
        padding: '0.5rem 0.85rem 0.35rem 0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.35rem',
        zIndex: 35,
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
          gap: '0.45rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <img
            src="/icon.png?v=3"
            alt="LOTO ENGINE"
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '6px',
              objectFit: 'cover',
              flexShrink: 0,
            }}
          />
          <div style={{ fontSize: '0.72rem', lineHeight: 1.25 }}>
            <strong style={{ color: '#581c87', display: 'block' }}>
              📲 App LOTO ENGINE não instalado
            </strong>
            <span style={{ color: '#3f3f46', fontSize: '0.67rem' }}>
              Instale na tela inicial para acesso rápido
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
          <button
            type="button"
            onClick={handleInstallClick}
            style={{
              padding: '0.34rem 0.62rem',
              borderRadius: '999px',
              border: 'none',
              backgroundColor: '#930089',
              color: '#ffffff',
              fontSize: '0.69rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {deferredPrompt ? 'Baixar App' : 'Como Instalar'}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Recuar aviso"
            style={{
              padding: '0.28rem 0.45rem',
              borderRadius: '0.4rem',
              border: '1px solid #d8b4fe',
              backgroundColor: '#ffffff',
              color: '#6b21a8',
              fontSize: '0.68rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕ Recuar
          </button>
        </div>
      </div>

      {showIosGuide && (
        <div
          style={{
            maxWidth: '520px',
            width: '100%',
            margin: '0 auto',
            padding: '0.45rem 0.65rem',
            borderRadius: '0.5rem',
            backgroundColor: '#ffffff',
            border: '1px solid #c084fc',
            fontSize: '0.71rem',
            color: '#18181b',
            textAlign: 'center',
          }}
        >
          {isIos ? (
            <>
              No Safari, toque no ícone de <strong>Compartilhar (↑)</strong> na barra inferior e escolha <strong>&ldquo;Adicionar à Tela de Início&rdquo;</strong>.
            </>
          ) : (
            <>
              No menu do navegador (<strong>⋮</strong>), toque em <strong>&ldquo;Instalar aplicativo&rdquo;</strong> ou <strong>&ldquo;Adicionar à tela inicial&rdquo;</strong>.
            </>
          )}
        </div>
      )}

      {/* Barrinha discreta de contagem regressiva (10s) */}
      <div
        style={{
          maxWidth: '520px',
          width: '100%',
          margin: '0 auto',
          height: '2px',
          backgroundColor: '#e9d5ff',
          borderRadius: '999px',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${progress}%`,
            height: '100%',
            backgroundColor: '#930089',
            transition: 'width 0.1s linear',
          }}
        />
      </div>
    </div>
  );
}
