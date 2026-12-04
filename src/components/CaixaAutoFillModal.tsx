'use client';

import React, { useState } from 'react';

export interface CaixaAutoFillModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickets: number[][];
  modality: 'lotofacil' | 'lotomania';
}

export function CaixaAutoFillModal({
  isOpen,
  onClose,
  tickets,
  modality,
}: CaixaAutoFillModalProps) {
  const [copiedGames, setCopiedGames] = useState(false);

  if (!isOpen) return null;

  const copyGames = async () => {
    const clean = tickets
      .map((t) => t.map((n) => String(n).padStart(2, '0')).join(' '))
      .join('\n');
    await navigator.clipboard.writeText(clean);
    setCopiedGames(true);
    setTimeout(() => setCopiedGames(false), 2500);
  };

  const caixaUrl =
    modality === 'lotomania'
      ? 'https://caixa.gov.br'
      : 'https://caixa.gov.br';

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
        padding: '12px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '88vh',
          overflowY: 'auto',
          borderRadius: '16px',
          backgroundColor: '#120d18',
          border: '1px solid #6b21a8',
          padding: '16px',
          color: '#f3e8ff',
          boxShadow: '0 20px 50px rgba(0,0,0,0.85)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #3b1747',
            paddingBottom: '10px',
          }}
        >
          <div>
            <div style={{ fontSize: '15px', fontWeight: 800, color: '#f0abfc' }}>
              🚀 Enviar Jogos para Loterias CAIXA
            </div>
            <div style={{ fontSize: '11px', color: '#a1a1aa', marginTop: '2px' }}>
              Automação via Extensão Chrome ({tickets.length} bilhete{tickets.length > 1 ? 's' : ''})
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              backgroundColor: '#271738',
              color: '#e9d5ff',
              border: '1px solid #581c87',
              borderRadius: '8px',
              padding: '6px 12px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ✕ Fechar
          </button>
        </div>

        <div
          style={{
            marginTop: '12px',
            backgroundColor: '#1d1129',
            border: '1px solid #4c1d95',
            borderRadius: '12px',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            fontSize: '12px',
            lineHeight: 1.45,
          }}
        >
          <strong style={{ color: '#f0abfc' }}>💻 Passo a Passo no Computador (3 Etapas):</strong>
          <div>
            <strong>Etapa 1:</strong> Abra <code style={{ color: '#fbbf24' }}>chrome://extensions</code> no Google Chrome, ligue o <strong>Modo do Desenvolvedor</strong> e carregue a pasta <code style={{ color: '#4ade80' }}>extensao-caixa</code>.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <button
              type="button"
              onClick={copyGames}
              style={{
                padding: '9px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#16a34a',
                color: '#fff',
                fontWeight: 800,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              {copiedGames ? '✅ Copiados!' : '📋 Copiar Jogos'}
            </button>
            <a
              href={caixaUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '9px',
                borderRadius: '8px',
                border: '1px solid #0284c7',
                backgroundColor: '#0c4a6e',
                color: '#bae6fd',
                fontWeight: 800,
                fontSize: '12px',
                textDecoration: 'none',
              }}
            >
              🌐 Abrir CAIXA ↗
            </a>
          </div>
          <div>
            <strong>Etapa 3:</strong> Na tela do volante da CAIXA, clique no ícone da extensão <strong>LOTO ENGINE</strong> no topo direito do Chrome e aperte <strong>Colar Jogos → Enviar ao Carrinho</strong>.
          </div>
        </div>

        <div
          style={{
            marginTop: '10px',
            backgroundColor: '#1a1224',
            border: '1px solid #3b1747',
            borderRadius: '10px',
            padding: '10px',
            fontSize: '11px',
            color: '#cbd5e1',
            lineHeight: 1.4,
          }}
        >
          📱 <strong>Está no celular?</strong> Como o aplicativo Loterias Caixa bloqueia scripts externos no smartphone, utilize o botão <strong style={{ color: '#fde68a' }}>🎯 Volante Rápido</strong> na barra anterior para marcar seus cartões na grade visual com máxima agilidade.
        </div>
      </div>
    </div>
  );
}
