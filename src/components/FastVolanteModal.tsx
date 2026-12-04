'use client';

import React, { useEffect, useState } from 'react';

export interface FastVolanteModalProps {
  isOpen: boolean;
  onClose: () => void;
  modality: 'lotofacil' | 'lotomania';
  contestNumber: number;
  tickets: number[][];
  fixedNumbers?: number[];
  mirrorIndices?: number[];
}

export function FastVolanteModal({
  isOpen,
  onClose,
  modality,
  contestNumber,
  tickets,
  fixedNumbers = [],
  mirrorIndices = [],
}: FastVolanteModalProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [markedSet, setMarkedSet] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCurrentIndex(0);
    setMarkedSet(new Set());
    setCopied(false);
  }, [tickets, isOpen]);

  if (!isOpen || !tickets || tickets.length === 0) return null;

  const currentTicket = tickets[currentIndex] || [];
  const selectedSet = new Set(currentTicket);
  const fixedSet = new Set(fixedNumbers);
  const isMirrorCard = mirrorIndices.includes(currentIndex);
  const isDone = markedSet.has(currentIndex);
  const isLotomania = modality === 'lotomania';

  const allNumbers = isLotomania
    ? Array.from({ length: 100 }, (_, i) => i)
    : Array.from({ length: 25 }, (_, i) => i + 1);

  const formatNum = (n: number) => String(n).padStart(2, '0');

  const toggleDoneAndNext = () => {
    const nextMarked = new Set(markedSet);
    if (nextMarked.has(currentIndex)) {
      nextMarked.delete(currentIndex);
    } else {
      nextMarked.add(currentIndex);
      if (currentIndex < tickets.length - 1) setCurrentIndex(currentIndex + 1);
    }
    setMarkedSet(nextMarked);
  };

  const handleCopyCurrent = async () => {
    await navigator.clipboard.writeText(currentTicket.map(formatNum).join(' '));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const sum = currentTicket.reduce((acc, n) => acc + n, 0);
  const evens = currentTicket.filter((n) => n % 2 === 0).length;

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
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: '16px',
          backgroundColor: '#120d18',
          border: '1px solid #6b21a8',
          padding: '14px',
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
            paddingBottom: '8px',
          }}
        >
          <div>
            <strong
              style={{
                color: isLotomania ? '#fb923c' : '#4ade80',
                fontSize: '14px',
              }}
            >
              🎯 Volante Rápido • {isLotomania ? 'Lotomania' : 'Lotofácil'} #{contestNumber}
            </strong>
            <div style={{ fontSize: '11px', color: '#a1a1aa' }}>
              Marcados: {markedSet.size} de {tickets.length} cartões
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
              padding: '5px 10px',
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
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: '#1d1129',
            padding: '8px 10px',
            borderRadius: '8px',
            marginTop: '8px',
            fontSize: '12px',
          }}
        >
          <strong>
            Cartão {currentIndex + 1} / {tickets.length}{' '}
            {isMirrorCard && <span style={{ color: '#c084fc' }}>(Espelho)</span>}{' '}
            {isDone && <span style={{ color: '#4ade80' }}>✓</span>}
          </strong>
          <span style={{ color: '#a1a1aa' }}>
            Soma: <strong style={{ color: '#fff' }}>{sum}</strong> • {evens}P/
            {currentTicket.length - evens}I
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isLotomania ? 'repeat(10, 1fr)' : 'repeat(5, 1fr)',
            gap: isLotomania ? '4px' : '8px',
            marginTop: '12px',
          }}
        >
          {allNumbers.map((num) => {
            const active = selectedSet.has(num);
            const isFixed = active && fixedSet.has(num);
            return (
              <div
                key={num}
                style={{
                  height: isLotomania ? '28px' : '44px',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: 'monospace',
                  fontWeight: 800,
                  fontSize: isLotomania ? '11px' : '15px',
                  backgroundColor: active
                    ? isFixed
                      ? '#fbbf24'
                      : isLotomania
                      ? '#ea580c'
                      : '#16a34a'
                    : '#1a1224',
                  color: active ? (isFixed ? '#090d16' : '#fff') : '#52525b',
                  border: active ? 'none' : '1px solid #2e1d42',
                }}
              >
                {formatNum(num)}
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1.4fr 1fr',
            gap: '6px',
            marginTop: '12px',
          }}
        >
          <button
            type="button"
            disabled={currentIndex === 0}
            onClick={() => setCurrentIndex((p) => Math.max(0, p - 1))}
            style={{
              padding: '10px',
              borderRadius: '8px',
              border: '1px solid #4c1d95',
              backgroundColor: '#1d1129',
              color: '#fff',
              fontWeight: 700,
              fontSize: '12px',
              opacity: currentIndex === 0 ? 0.4 : 1,
            }}
          >
            ← Anterior
          </button>
          <button
            type="button"
            onClick={toggleDoneAndNext}
            style={{
              padding: '10px',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: isDone ? '#334155' : '#16a34a',
              color: '#fff',
              fontWeight: 800,
              fontSize: '12px',
            }}
          >
            {isDone ? 'Desmarcar' : 'Marcar e Avançar ✓'}
          </button>
          <button
            type="button"
            disabled={currentIndex === tickets.length - 1}
            onClick={() =>
              setCurrentIndex((p) => Math.min(tickets.length - 1, p + 1))
            }
            style={{
              padding: '10px',
              borderRadius: '8px',
              border: '1px solid #4c1d95',
              backgroundColor: '#1d1129',
              color: '#fff',
              fontWeight: 700,
              fontSize: '12px',
              opacity: currentIndex === tickets.length - 1 ? 0.4 : 1,
            }}
          >
            Próximo →
          </button>
        </div>

        <button
          type="button"
          onClick={handleCopyCurrent}
          style={{
            width: '100%',
            marginTop: '8px',
            padding: '9px',
            borderRadius: '8px',
            border: '1px solid #4c1d95',
            backgroundColor: '#271738',
            color: '#f0abfc',
            fontWeight: 700,
            fontSize: '12px',
          }}
        >
          {copied ? '✓ Dezenas copiadas!' : `📋 Copiar Cartão ${currentIndex + 1}`}
        </button>
      </div>
    </div>
  );
}
