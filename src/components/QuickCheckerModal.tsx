'use client';

import { useEffect, useState } from 'react';
import { formatBRL, TICKET_SIZE_METRICS } from '@/lib/config/plans';

interface QuickCheckerModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickets: number[][];
  targetContest: number;
  maxTicketSize: number;
  drawnNumbersMap: Record<number, number[]>;
  onOpenPlans?: () => void;
}

interface CheckerRow {
  id: number;
  text: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseSmartNumbers(raw: string): number[] {
  const cleaned = raw.trim();
  if (!cleaned) return [];
  const tokens = /[\s,;.\-/|]+/.test(cleaned)
    ? cleaned.split(/[\s,;.\-/|]+/).filter(Boolean)
    : cleaned.replace(/\D/g, '').match(/.{1,2}/g) || [];
  const valid = tokens
    .map((t) => parseInt(t, 10))
    .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 25);
  return Array.from(new Set(valid));
}

function formatAutoPairs(val: string): string {
  const onlyDigits = val.replace(/\D/g, '');
  if (
    !/[\s,;.\-/|]/.test(val.trim()) &&
    onlyDigits.length >= 30 &&
    onlyDigits.length <= 40 &&
    onlyDigits.length % 2 === 0
  ) {
    const pairs = onlyDigits.match(/.{1,2}/g);
    if (pairs) return pairs.join(' ');
  }
  return val;
}

function calcCombinations(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = (res * (n - i + 1)) / i;
  }
  return Math.round(res);
}

function computeTicketPrize(ticket: number[], drawnSet: Set<number>): { hits: number; prize: number } {
  const prizeTable: Record<number, number> = {
    11: 7.0,
    12: 14.0,
    13: 35.0,
    14: 1850.0,
    15: 1500000.0,
  };
  const totalMarked = ticket.length;
  const k = ticket.filter((n) => drawnSet.has(n)).length;
  const m = totalMarked - k;

  if (totalMarked === 15) {
    return { hits: k, prize: prizeTable[k] || 0 };
  }

  let totalPrize = 0;
  for (let h = 11; h <= 15; h++) {
    if (k >= h && m >= 15 - h) {
      const combos = calcCombinations(k, h) * calcCombinations(m, 15 - h);
      totalPrize += combos * (prizeTable[h] || 0);
    }
  }
  return { hits: k, prize: totalPrize };
}

export function QuickCheckerModal({
  isOpen,
  onClose,
  tickets,
  targetContest,
  maxTicketSize,
  drawnNumbersMap,
  onOpenPlans,
}: QuickCheckerModalProps) {
  const [drawnInput, setDrawnInput] = useState('');
  const [contestInput, setContestInput] = useState(targetContest);
  const [rows, setRows] = useState<CheckerRow[]>([{ id: 1, text: '' }]);
  const [errorMsg, setErrorMsg] = useState('');
  const [checkedResults, setCheckedResults] = useState<Array<{
    label: string;
    size: number;
    hits: number;
    prize: number;
  }> | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setContestInput(targetContest);
    setErrorMsg('');
    setCheckedResults(null);

    const official = drawnNumbersMap[targetContest];
    if (official && official.length === 15) {
      setDrawnInput(official.map(pad2).join(' '));
    } else {
      setDrawnInput('');
    }

    if (tickets && tickets.length > 0) {
      setRows(
        tickets.map((t, idx) => ({
          id: idx + 1,
          text: t.map(pad2).join(' '),
        }))
      );
    } else {
      setRows([{ id: Date.now(), text: '' }]);
    }
  }, [isOpen, targetContest, tickets, drawnNumbersMap]);

  if (!isOpen) return null;

  const parsedDrawn = parseSmartNumbers(drawnInput);
  const officialForContest = drawnNumbersMap[contestInput];

  async function handlePasteDrawn() {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setDrawnInput(formatAutoPairs(clip));
    } catch {
      setErrorMsg('⚠️ Cole manualmente na caixa (permissão de leitura bloqueada).');
    }
  }

  async function handlePasteRow(id: number) {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setRows((prev) =>
          prev.map((r) => (r.id === id ? { ...r, text: formatAutoPairs(clip) } : r))
        );
      }
    } catch {
      setErrorMsg('⚠️ Cole manualmente no campo do bilhete.');
    }
  }

  function handleAddRow() {
    setRows((prev) => [...prev, { id: Date.now() + Math.random(), text: '' }]);
    setCheckedResults(null);
  }

  function handleRemoveRow(id: number) {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.id !== id));
    setCheckedResults(null);
  }

  function handleCheckNow() {
    setErrorMsg('');
    if (parsedDrawn.length !== 15) {
      setErrorMsg(`Informe exatamente 15 dezenas sorteadas (${parsedDrawn.length}/15 detectadas).`);
      return;
    }

    const validList: Array<{ label: string; nums: number[] }> = [];
    for (let i = 0; i < rows.length; i++) {
      const raw = rows[i].text.trim();
      if (!raw) continue;
      const nums = parseSmartNumbers(raw);
      if (nums.length < 15 || nums.length > 20) {
        setErrorMsg(`Bilhete #${pad2(i + 1)}: precisa ter entre 15 e 20 dezenas (${nums.length} detectadas).`);
        return;
      }
      if (nums.length > maxTicketSize) {
        setErrorMsg(
          `Bilhete #${pad2(i + 1)} tem ${nums.length} dezenas. Seu plano atual confere até ${maxTicketSize} dezenas (Semestral: até 17 • Anual: até 20).`
        );
        return;
      }
      validList.push({ label: `Bilhete #${pad2(i + 1)}`, nums });
    }

    if (validList.length === 0) {
      setErrorMsg('Preencha ou cole pelo menos 1 bilhete válido para conferir.');
      return;
    }

    const drawnSet = new Set(parsedDrawn);
    const res = validList.map((item) => {
      const { hits, prize } = computeTicketPrize(item.nums, drawnSet);
      return {
        label: item.label,
        size: item.nums.length,
        hits,
        prize,
      };
    });
    setCheckedResults(res);
  }
  const totalWon = checkedResults
    ? checkedResults.reduce((acc, r) => acc + r.prize, 0)
    : 0;
  const totalCost = checkedResults
    ? checkedResults.reduce((acc, r) => {
        const combos = TICKET_SIZE_METRICS[r.size]?.combos ?? 1;
        return acc + combos * 3.5;
      }, 0)
    : 0;
  const netBalance = totalWon - totalCost;
  const winningCount = checkedResults
    ? checkedResults.filter((r) => r.hits >= 11).length
    : 0;

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.78)', zIndex: 55, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ width: '100%', maxWidth: '480px', backgroundColor: '#ffffff', border: '1.5px solid #930089', borderRadius: '1rem', padding: '1.1rem', maxHeight: '90vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem', color: '#18181b' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong style={{ fontSize: '0.96rem', color: '#6b21a8', display: 'block' }}>
              ✅ Conferidor Rápido de Bilhetes
            </strong>
            <span style={{ fontSize: '0.7rem', color: '#52525b' }}>
              Seu plano confere bilhetes de <strong>15 até {maxTicketSize} dezenas</strong>
            </span>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.15rem', color: '#52525b', cursor: 'pointer' }}>✕</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', padding: '0.75rem', borderRadius: '0.65rem', backgroundColor: '#faf5ff', border: '1px solid #d8b4fe' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem' }}>
            <strong>Concurso Alvo:</strong>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <input
                type="number"
                value={contestInput}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  setContestInput(num);
                  setCheckedResults(null);
                }}
                style={{ width: '4.8rem', padding: '0.3rem', borderRadius: '0.35rem', border: '1px solid #930089', textAlign: 'center', fontWeight: 800 }}
              />
              {officialForContest && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawnInput(officialForContest.map(pad2).join(' '));
                    setCheckedResults(null);
                  }}
                  style={{ padding: '0.32rem 0.5rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#16a34a', color: '#fff', fontSize: '0.68rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  ⚡ Puxar Oficial
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: '#3f3f46' }}>
            <span>15 dezenas sorteadas ({parsedDrawn.length}/15):</span>
            <button type="button" onClick={handlePasteDrawn} style={{ padding: '0.2rem 0.45rem', borderRadius: '0.3rem', border: '1px solid #930089', backgroundColor: '#ffffff', color: '#6b21a8', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer' }}>
              📋 Colar
            </button>
          </div>
          <textarea
            rows={2}
            placeholder="Cole juntas (010204...) ou separadas por espaço..."
            value={drawnInput}
            onChange={(e) => {
              setDrawnInput(formatAutoPairs(e.target.value));
              setCheckedResults(null);
            }}
            style={{ width: '100%', padding: '0.5rem', borderRadius: '0.45rem', border: '1px solid #930089', fontSize: '0.8rem', boxSizing: 'border-box' }}
          />
        </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <strong style={{ fontSize: '0.8rem', color: '#6b21a8' }}>
            🎟️ Seus Bilhetes para Conferir ({rows.length}):
          </strong>
          {rows.map((row, idx) => {
            const count = parseSmartNumbers(row.text).length;
            const okCount = count >= 15 && count <= maxTicketSize;
            return (
              <div key={row.id} style={{ padding: '0.55rem', borderRadius: '0.5rem', backgroundColor: '#faf5ff', border: '1px solid #d8b4fe' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', marginBottom: '0.25rem' }}>
                  <strong style={{ color: '#581c87' }}>Bilhete #{pad2(idx + 1)}</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontWeight: 700, color: count === 0 ? '#71717a' : okCount ? '#15803d' : '#b91c1c' }}>
                      {count}/{maxTicketSize === 15 ? '15' : `15-${maxTicketSize}`} dez.
                    </span>
                    <button type="button" onClick={() => handlePasteRow(row.id)} style={{ padding: '0.15rem 0.4rem', borderRadius: '0.3rem', border: '1px solid #930089', backgroundColor: '#fff', color: '#6b21a8', fontSize: '0.66rem', fontWeight: 700, cursor: 'pointer' }}>
                      📋 Colar
                    </button>
                    {rows.length > 1 && (
                      <button type="button" onClick={() => handleRemoveRow(row.id)} style={{ background: 'none', border: 'none', color: '#b91c1c', fontWeight: 800, cursor: 'pointer', padding: 0 }}>
                        ✕
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  rows={2}
                  placeholder={`Cole ou digite de 15 a ${maxTicketSize} dezenas...`}
                  value={row.text}
                  onChange={(e) => {
                    const formatted = formatAutoPairs(e.target.value);
                    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, text: formatted } : r)));
                    setCheckedResults(null);
                  }}
                  style={{ width: '100%', padding: '0.45rem', borderRadius: '0.4rem', border: '1px solid #c084fc', fontSize: '0.8rem', boxSizing: 'border-box' }}
                />
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddRow}
            style={{ background: 'none', border: '1px dashed #930089', borderRadius: '0.45rem', padding: '0.45rem', color: '#6b21a8', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
          >
            ➕ Acrescentar +1 bilhete
          </button>
        </div>

        {errorMsg && (
          <div style={{ padding: '0.6rem', borderRadius: '0.5rem', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c', fontSize: '0.75rem', fontWeight: 700 }}>
            ❌ {errorMsg}
            {maxTicketSize < 20 && onOpenPlans && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPlans();
                }}
                style={{ display: 'block', marginTop: '0.35rem', background: 'none', border: 'none', color: '#6b21a8', textDecoration: 'underline', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer', padding: 0 }}
              >
                🔓 Liberar conferência de 16 a 20 dezenas (Ver Planos) →
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleCheckNow}
          style={{ width: '100%', padding: '0.72rem', borderRadius: '0.55rem', border: 'none', backgroundColor: '#930089', color: '#fff', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer' }}
        >
          🎯 Conferir e Somar Prêmios Agora
        </button>

        {checkedResults && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', textAlign: 'center' }}>
              <div style={{ padding: '0.45rem', borderRadius: '0.45rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
                <span style={{ display: 'block', fontSize: '0.64rem', color: '#166534', fontWeight: 700 }}>Total Premiado</span>
                <strong style={{ fontSize: '0.84rem', color: '#15803d' }}>{formatBRL(totalWon)}</strong>
              </div>
              <div style={{ padding: '0.45rem', borderRadius: '0.45rem', backgroundColor: '#faf5ff', border: '1px solid #d8b4fe' }}>
                <span style={{ display: 'block', fontSize: '0.64rem', color: '#581c87', fontWeight: 700 }}>Cartões 11+ pts</span>
                <strong style={{ fontSize: '0.84rem', color: '#6b21a8' }}>{winningCount} / {checkedResults.length}</strong>
              </div>
              <div style={{ padding: '0.45rem', borderRadius: '0.45rem', backgroundColor: netBalance >= 0 ? '#fefce8' : '#fff1f2', border: netBalance >= 0 ? '1px solid #facc15' : '1px solid #fda4af' }}>
                <span style={{ display: 'block', fontSize: '0.64rem', color: netBalance >= 0 ? '#854d0e' : '#9f1239', fontWeight: 700 }}>Saldo Líquido</span>
                <strong style={{ fontSize: '0.84rem', color: netBalance >= 0 ? '#ca8a04' : '#e11d48' }}>{formatBRL(netBalance)}</strong>
              </div>
            </div>

            <div style={{ maxHeight: '165px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
              {checkedResults.map((r, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', backgroundColor: r.hits >= 11 ? '#dcfce7' : '#fee2e2', border: r.hits >= 11 ? '1px solid #16a34a' : '1px solid #fca5a5', fontSize: '0.74rem' }}>
                  <strong style={{ color: '#18181b' }}>{r.label} ({r.size} dez.)</strong>
                  <strong style={{ color: r.hits >= 11 ? '#15803d' : '#b91c1c' }}>
                    {r.hits} pts • {formatBRL(r.prize)}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
