'use client';

import { useEffect, useState } from 'react';
import { formatBRL, TICKET_SIZE_METRICS } from '@/lib/config/plans';

interface CycleRoundRecord {
  contest: number;
  ticketsCount: number;
  invested: number;
  won: number;
  bestHits: number;
  date: string;
}

interface QuickCheckerModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickets: number[][];
  targetContest: number;
}

const CYCLE_24_STORAGE_KEY = 'loto_engine_cycle24_v43';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function QuickCheckerModal({
  isOpen,
  onClose,
  tickets,
  targetContest,
}: QuickCheckerModalProps) {
  const [drawnInput, setDrawnInput] = useState('');
  const [contestInput, setContestInput] = useState(targetContest);
  const [history24, setHistory24] = useState<CycleRoundRecord[]>([]);
  const [checkedResults, setCheckedResults] = useState<Array<{ ticket: number[]; hits: number; prize: number }> | null>(null);
  const [savedToast, setSavedToast] = useState('');

  useEffect(() => {
    setContestInput(targetContest);
  }, [targetContest]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CYCLE_24_STORAGE_KEY);
      if (raw) setHistory24(JSON.parse(raw));
    } catch {
      // Silencioso
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const parsedDrawn = Array.from(
    new Set((drawnInput.match(/\d+/g) || []).map(Number).filter((n) => n >= 1 && n <= 25))
  ).sort((a, b) => a - b);

  const prizeTable: Record<number, number> = {
    11: 7.0,
    12: 14.0,
    13: 35.0,
    14: 1850.0,
    15: 1500000.0,
  };

  function handleCheckNow() {
    if (parsedDrawn.length !== 15) return;
    const drawnSet = new Set(parsedDrawn);
    const res = tickets.map((t) => {
      const hits = t.filter((n) => drawnSet.has(n)).length;
      const prize = prizeTable[hits] || 0;
      return { ticket: t, hits, prize };
    });
    setCheckedResults(res);
    setSavedToast('');
  }

  function handleSaveToCycle24() {
    if (!checkedResults) return;
    const size = tickets.at(0)?.length || 15;
    const defaultMetric = TICKET_SIZE_METRICS;
    const metric = TICKET_SIZE_METRICS[size] || defaultMetric;
    const invested = Number((tickets.length * metric.combos * 3.5).toFixed(2));
    const won = Number(checkedResults.reduce((acc, r) => acc + r.prize, 0).toFixed(2));
    const bestHits = checkedResults.reduce((m, r) => Math.max(m, r.hits), 0);

    const updated = [
      ...history24.filter((h) => h.contest !== contestInput),
      {
        contest: contestInput,
        ticketsCount: tickets.length,
        invested,
        won,
        bestHits,
        date: new Date().toLocaleDateString('pt-BR'),
      },
    ].slice(-24);

    setHistory24(updated);
    localStorage.setItem(CYCLE_24_STORAGE_KEY, JSON.stringify(updated));
    setSavedToast(`✅ Rodada #${contestInput} salva no Ciclo (${updated.length}/24)!`);
  }

  function handleResetCycle24() {
    setHistory24([]);
    localStorage.removeItem(CYCLE_24_STORAGE_KEY);
    setSavedToast('🔄 Ciclo de 24 rodadas reiniciado.');
  }

  const totalInv24 = history24.reduce((a, b) => a + b.invested, 0);
  const totalWon24 = history24.reduce((a, b) => a + b.won, 0);
  const roiNet24 = totalWon24 - totalInv24;
  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.75)', zIndex: 55, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ width: '100%', maxWidth: '480px', backgroundColor: '#ffffff', border: '1.5px solid #930089', borderRadius: '1rem', padding: '1.15rem', maxHeight: '88vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.8rem', color: '#18181b' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: '0.96rem', color: '#6b21a8' }}>
            ✅ Conferidor & Ciclo de 24 Rodadas ({history24.length}/24)
          </strong>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.1rem', color: '#52525b', cursor: 'pointer' }}>✕</button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.4rem', textAlign: 'center' }}>
          <div style={{ padding: '0.45rem', borderRadius: '0.5rem', backgroundColor: '#fef2f2', border: '1px solid #fca5a5' }}>
            <span style={{ display: 'block', fontSize: '0.65rem', color: '#991b1b', fontWeight: 700 }}>Investido</span>
            <strong style={{ fontSize: '0.82rem', color: '#dc2626' }}>{formatBRL(totalInv24)}</strong>
          </div>
          <div style={{ padding: '0.45rem', borderRadius: '0.5rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
            <span style={{ display: 'block', fontSize: '0.65rem', color: '#166534', fontWeight: 700 }}>Retorno</span>
            <strong style={{ fontSize: '0.82rem', color: '#16a34a' }}>{formatBRL(totalWon24)}</strong>
          </div>
          <div style={{ padding: '0.45rem', borderRadius: '0.5rem', backgroundColor: roiNet24 >= 0 ? '#fefce8' : '#fff1f2', border: roiNet24 >= 0 ? '1px solid #facc15' : '1px solid #fda4af' }}>
            <span style={{ display: 'block', fontSize: '0.65rem', color: roiNet24 >= 0 ? '#854d0e' : '#9f1239', fontWeight: 700 }}>ROI Líquido</span>
            <strong style={{ fontSize: '0.82rem', color: roiNet24 >= 0 ? '#ca8a04' : '#e11d48' }}>{formatBRL(roiNet24)}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', padding: '0.75rem', borderRadius: '0.65rem', backgroundColor: '#faf5ff', border: '1px solid #d8b4fe' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem' }}>
            <strong>Concurso Conferido:</strong>
            <input type="number" value={contestInput} onChange={(e) => setContestInput(Number(e.target.value))} style={{ width: '4.8rem', padding: '0.3rem', borderRadius: '0.35rem', border: '1px solid #930089', textAlign: 'center', fontWeight: 800 }} />
          </div>
          <label style={{ fontSize: '0.75rem', color: '#3f3f46' }}>
            Cole as 15 dezenas sorteadas ({parsedDrawn.length}/15):
          </label>
          <textarea
            rows={2}
            placeholder="Ex: 01 02 04 05 07 09 11 12 14 15 17 19 21 23 25"
            value={drawnInput}
            onChange={(e) => setDrawnInput(e.target.value)}
            style={{ width: '100%', padding: '0.55rem', borderRadius: '0.45rem', border: '1px solid #930089', fontSize: '0.8rem' }}
          />
          <button
            type="button"
            disabled={parsedDrawn.length !== 15 || tickets.length === 0}
            onClick={handleCheckNow}
            style={{ width: '100%', padding: '0.65rem', borderRadius: '0.5rem', border: 'none', backgroundColor: parsedDrawn.length === 15 ? '#930089' : '#a1a1aa', color: '#fff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer' }}
          >
            🎯 Conferir {tickets.length} Cartão(ões) Agora
          </button>
        </div>

        {checkedResults && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '0.8rem', color: '#6b21a8' }}>Resultado da Conferência:</strong>
              <button type="button" onClick={handleSaveToCycle24} style={{ padding: '0.35rem 0.65rem', borderRadius: '0.4rem', border: 'none', backgroundColor: '#16a34a', color: '#fff', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}>
                💾 Registrar no Ciclo ({history24.length}/24)
              </button>
            </div>
            {savedToast && <div style={{ fontSize: '0.75rem', color: '#15803d', fontWeight: 700 }}>{savedToast}</div>}
            <div style={{ maxHeight: '170px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              {checkedResults.map((r, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.4rem 0.6rem', borderRadius: '0.4rem', backgroundColor: r.hits >= 11 ? '#dcfce7' : '#fee2e2', border: r.hits >= 11 ? '1px solid #16a34a' : '1px solid #fca5a5', fontSize: '0.74rem' }}>
                  <strong style={{ color: '#18181b' }}>Jogo #{pad2(i + 1)}</strong>
                  <strong style={{ color: r.hits >= 11 ? '#15803d' : '#b91c1c' }}>
                    {r.hits} pts • {formatBRL(r.prize)}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        )}

        {history24.length > 0 && (
          <button type="button" onClick={handleResetCycle24} style={{ padding: '0.45rem', borderRadius: '0.45rem', border: '1px solid #d4d4d8', backgroundColor: '#fafafa', color: '#52525b', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
            🔄 Zerar Histórico do Ciclo de 24 Rodadas
          </button>
        )}
      </div>
    </div>
  );
}
