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

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setCurrentIndex((prev) => Math.min(tickets.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, tickets.length, onClose]);

  if (!isOpen || !tickets || tickets.length === 0) return null;

  const currentTicket = tickets[currentIndex] || [];
  const selectedSet = new Set(currentTicket);
  const fixedSet = new Set(fixedNumbers);
  const isMirrorCard = mirrorIndices.includes(currentIndex);
  const isDone = markedSet.has(currentIndex);

  const isLotomania = modality === 'lotomania';
  const allNumbers = isLotomania
    ? Array.from({ length: 100 }, (_, i) => i) // 00..99
    : Array.from({ length: 25 }, (_, i) => i + 1); // 01..25

  const formatNum = (n: number) => String(n).padStart(2, '0');

  const toggleDoneAndNext = () => {
    const nextMarked = new Set(markedSet);
    if (nextMarked.has(currentIndex)) {
      nextMarked.delete(currentIndex);
    } else {
      nextMarked.add(currentIndex);
      if (currentIndex < tickets.length - 1) {
        setCurrentIndex(currentIndex + 1);
      }
    }
    setMarkedSet(nextMarked);
  };

  const handleCopyCurrent = async () => {
    const text = currentTicket.map(formatNum).join(' ');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback silencioso
    }
  };

  const sum = currentTicket.reduce((acc, n) => acc + n, 0);
  const evens = currentTicket.filter((n) => n % 2 === 0).length;
  const odds = currentTicket.length - evens;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-md px-2 py-0.5 text-xs font-bold uppercase ${
                  isLotomania
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {isLotomania ? 'Lotomania' : 'Lotofácil'}
              </span>
              <span className="text-sm font-semibold text-slate-300">
                Volante Rápido • Concurso #{contestNumber}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Marcados: {markedSet.size} de {tickets.length} cartões
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
          >
            Fechar
          </button>
        </div>

        {/* Barra de Status do Cartão Atual */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-800/60 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-base font-extrabold text-white">
              Cartão {currentIndex + 1} / {tickets.length}
            </span>
            {isMirrorCard && (
              <span className="rounded bg-purple-500/20 px-2 py-0.5 font-semibold text-purple-300">
                Espelho Vácuo
              </span>
            )}
            {isDone && (
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-300">
                ✓ Marcado
              </span>
            )}
          </div>
          <div className="text-slate-400">
            Soma: <strong className="text-slate-200">{sum}</strong> •{' '}
            <strong className="text-slate-200">{evens}P / {odds}I</strong>
          </div>
        </div>

        {/* Grade Visual do Volante (5x5 Lotofácil ou 10x10 Lotomania) */}
        <div className="p-4">
          <div
            className={`grid gap-1.5 ${
              isLotomania ? 'grid-cols-10' : 'grid-cols-5 gap-2.5'
            }`}
          >
            {allNumbers.map((num) => {
              const active = selectedSet.has(num);
              const isFixed = active && fixedSet.has(num);

              return (
                <div
                  key={num}
                  className={`flex items-center justify-center rounded-lg font-mono font-bold transition-all select-none ${
                    isLotomania ? 'h-8 text-xs' : 'h-12 text-base'
                  } ${
                    active
                      ? isFixed
                        ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-200 shadow-md'
                        : isLotomania
                        ? 'bg-orange-500 text-white shadow'
                        : 'bg-emerald-500 text-slate-950 shadow'
                      : 'border border-slate-800 bg-slate-950/60 text-slate-600'
                  }`}
                >
                  {formatNum(num)}
                </div>
              );
            })}
          </div>

          {fixedNumbers.length > 0 && (
            <div className="mt-3 flex items-center gap-3 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Âncora / Fixa
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className={`h-2.5 w-2.5 rounded-sm ${
                    isLotomania ? 'bg-orange-500' : 'bg-emerald-500'
                  }`}
                />{' '}
                Dezena Selecionada
              </span>
            </div>
          )}
        </div>

        {/* Controles Inferiores (Navegação + Marcar + Copiar) */}
        <div className="flex flex-col gap-2 border-t border-slate-800 p-4">
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => setCurrentIndex((p) => Math.max(0, p - 1))}
              disabled={currentIndex === 0}
              className="rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              ← Anterior
            </button>

            <button
              onClick={toggleDoneAndNext}
              className={`rounded-xl py-2.5 text-xs font-extrabold transition ${
                isDone
                  ? 'bg-slate-700 text-emerald-300'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {isDone ? 'Desmarcar' : 'Marcar e Avançar ✓'}
            </button>

            <button
              onClick={() =>
                setCurrentIndex((p) => Math.min(tickets.length - 1, p + 1))
              }
              disabled={currentIndex === tickets.length - 1}
              className="rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Próximo →
            </button>
          </div>

          <button
            onClick={handleCopyCurrent}
            className="w-full rounded-xl border border-slate-700 bg-slate-800/70 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            {copied
              ? '✓ Dezenas copiadas para a área de transferência!'
              : `Copiar dezenas do Cartão ${currentIndex + 1}`}
          </button>
        </div>
      </div>
    </div>
  );
}
