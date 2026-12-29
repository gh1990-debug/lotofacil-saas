'use client';

import { useState } from 'react';
import { formatBRL } from '@/lib/config/plans';

interface BankrollWidgetProps {
  isLmTab: boolean;
  openingBankroll: number;
  adjustments: number;
  currentBankroll: number;
  updating: boolean;
  onAdjust: (operation: 'deposit' | 'withdraw', amount: number) => Promise<void>;
}

export function BankrollWidget({
  isLmTab,
  openingBankroll,
  adjustments,
  currentBankroll,
  updating,
  onAdjust,
}: BankrollWidgetProps) {
  const [activeOp, setActiveOp] = useState<'deposit' | 'withdraw' | null>(null);
  const [amountText, setAmountText] = useState('');
  const [feedback, setFeedback] = useState('');

  const accentColor = isLmTab ? '#ea580c' : '#930089';
  const titleColor = isLmTab ? '#c2410c' : '#6b21a8';
  const hasBankrollSetup =
    Math.abs(openingBankroll) > 0.001 || Math.abs(adjustments) > 0.001;

  function parseCurrencyInput(raw: string): number {
    const clean = raw.replace(/[^\d.,]/g, '').replace(',', '.');
    const val = Number(clean);
    return Number.isFinite(val) ? Number(val.toFixed(2)) : 0;
  }

  async function handleConfirm() {
    if (!activeOp) return;
    const val = parseCurrencyInput(amountText);
    if (val <= 0) return;

    await onAdjust(activeOp, val);
    setFeedback(
      activeOp === 'deposit'
        ? `✅ Aporte de ${formatBRL(val)} adicionado à banca!`
        : `✅ Saque de ${formatBRL(val)} abatido da banca!`
    );
    setAmountText('');
    setActiveOp(null);
    setTimeout(() => setFeedback(''), 3000);
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.45rem',
        backgroundColor: '#09060d',
        padding: '0.62rem 0.75rem',
        borderRadius: '0.55rem',
        border: '1px solid #3b1747',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.4rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: '0.68rem', color: '#a1a1aa', fontWeight: 700 }}>
            💰 Banca em Caixa ({isLmTab ? 'Lotomania' : 'Lotofácil'})
          </span>
          <strong
            style={{
              fontSize: '0.95rem',
              color: currentBankroll >= 0 ? '#16a34a' : '#e11d48',
              fontWeight: 900,
            }}
          >
            {formatBRL(currentBankroll)}
          </strong>
          {hasBankrollSetup && (
            <span style={{ fontSize: '0.62rem', color: '#71717a', fontWeight: 600 }}>
              Início: {formatBRL(openingBankroll)} • Movim.:{' '}
              {adjustments >= 0 ? `+${formatBRL(adjustments)}` : formatBRL(adjustments)}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <button
            type="button"
            disabled={updating}
            onClick={() => {
              setActiveOp(activeOp === 'deposit' ? null : 'deposit');
              setAmountText('');
            }}
            style={{
              padding: '0.34rem 0.58rem',
              borderRadius: '0.4rem',
              border: '1px solid #16a34a',
              backgroundColor: activeOp === 'deposit' ? '#16a34a' : '#f0fdf4',
              color: activeOp === 'deposit' ? '#ffffff' : '#15803d',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            + Aportar
          </button>

          <button
            type="button"
            disabled={updating}
            onClick={() => {
              setActiveOp(activeOp === 'withdraw' ? null : 'withdraw');
              setAmountText('');
            }}
            style={{
              padding: '0.34rem 0.58rem',
              borderRadius: '0.4rem',
              border: '1px solid #f59e0b',
              backgroundColor: activeOp === 'withdraw' ? '#d97706' : '#fefce8',
              color: activeOp === 'withdraw' ? '#ffffff' : '#92400e',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            - Sacar
          </button>
        </div>
      </div>

      {activeOp && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            paddingTop: '0.4rem',
            borderTop: '1px solid #2e1538',
          }}
        >
          <span style={{ fontSize: '0.74rem', color: titleColor, fontWeight: 800 }}>
            {activeOp === 'deposit' ? 'Valor do Aporte (R$):' : 'Valor do Saque (R$):'}
          </span>
          <input
            type="text"
            inputMode="decimal"
            placeholder="Ex: 500,00"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            style={{
              flex: 1,
              minWidth: '5rem',
              padding: '0.34rem 0.45rem',
              borderRadius: '0.4rem',
              border: `1px solid ${accentColor}`,
              backgroundColor: '#ffffff',
              color: '#18181b',
              fontSize: '0.82rem',
              fontWeight: 800,
              textAlign: 'right',
            }}
          />
          <button
            type="button"
            disabled={updating || parseCurrencyInput(amountText) <= 0}
            onClick={handleConfirm}
            style={{
              padding: '0.36rem 0.65rem',
              borderRadius: '0.4rem',
              border: 'none',
              backgroundColor: activeOp === 'deposit' ? '#16a34a' : '#d97706',
              color: '#ffffff',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {updating ? '...' : 'Confirmar'}
          </button>
          <button
            type="button"
            onClick={() => setActiveOp(null)}
            style={{
              padding: '0.34rem 0.45rem',
              borderRadius: '0.4rem',
              border: '1px solid #52525b',
              backgroundColor: 'transparent',
              color: '#a1a1aa',
              fontSize: '0.7rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>
      )}

      {feedback && (
        <div style={{ textAlign: 'right', fontSize: '0.7rem', color: '#4ade80', fontWeight: 800 }}>
          {feedback}
        </div>
      )}
    </div>
  );
}
