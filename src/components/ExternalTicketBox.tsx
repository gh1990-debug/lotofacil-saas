'use client';

import { useState } from 'react';

interface ExternalTicketBoxProps {
  mode: string;
  defaultContest: number;
  cycleGoalInput: number;
  onSaved: () => Promise<void>;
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

export function ExternalTicketBox({
  mode,
  defaultContest,
  cycleGoalInput,
  onSaved,
}: ExternalTicketBoxProps) {
  const [open, setOpen] = useState(false);
  const [contest, setContest] = useState(String(defaultContest || ''));
  const [numbersText, setNumbersText] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const count = parseSmartNumbers(numbersText).length;

  function handleTextChange(val: string) {
    const onlyDigits = val.replace(/\D/g, '');
    if (!/[\s,;.\-/|]/.test(val.trim()) && onlyDigits.length === 30) {
      const pairs = onlyDigits.match(/.{1,2}/g);
      if (pairs) {
        setNumbersText(pairs.join(' '));
        return;
      }
    }
    setNumbersText(val);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      const nums = parseSmartNumbers(numbersText);
      const contestNum = Number(contest);
      if (!contestNum || nums.length !== 15) {
        throw new Error(`Informe o concurso e 15 dezenas (${nums.length}/15).`);
      }
      const res = await fetch('/api/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_external_ticket',
          mode,
          targetContest: contestNum,
          numbers: nums,
          cycleTargetContests: cycleGoalInput,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setMsg(`✅ Jogo salvo no Livro-Caixa (Concurso #${contestNum})!`);
      setNumbersText('');
      await onSaved();
    } catch (err) {
      setMsg(`❌ ${err instanceof Error ? err.message : 'Erro ao salvar'}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ borderRadius: '0.75rem', backgroundColor: '#18181b', border: '1px solid #27272a', padding: '0.75rem' }}>
      <button
        type="button"
        onClick={() => { setOpen(!open); setMsg(''); }}
        style={{ width: '100%', background: 'none', border: 'none', color: '#93c5fd', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', textAlign: 'left', display: 'flex', justifyContent: 'space-between' }}
      >
        <span>➕ Registrar jogo feito fora do sistema</span>
        <span>{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <form onSubmit={handleSave} style={{ marginTop: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label style={{ fontSize: '0.75rem', color: '#a1a1aa' }}>Concurso do bilhete (passado ou futuro):</label>
            <input
              type="number"
              value={contest}
              onChange={(e) => setContest(e.target.value)}
              placeholder="Ex: 3838"
              style={{ width: '5.5rem', padding: '0.4rem', borderRadius: '0.4rem', border: '1px solid #3f3f46', backgroundColor: '#09090b', color: '#fff', textAlign: 'center', fontSize: '0.85rem' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', marginBottom: '0.2rem' }}>
              <span style={{ color: '#a1a1aa' }}>As 15 dezenas (coladas ou separadas):</span>
              <span style={{ color: count === 15 ? '#4ade80' : '#fbbf24', fontWeight: 700 }}>{count}/15</span>
            </div>
            <textarea
              rows={2}
              value={numbersText}
              onChange={(e) => handleTextChange(e.target.value)}
              placeholder="Cole ou digite os 15 números..."
              style={{ width: '100%', padding: '0.5rem', borderRadius: '0.4rem', border: '1px solid #3f3f46', backgroundColor: '#09090b', color: '#fff', fontSize: '0.85rem', boxSizing: 'border-box' }}
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            style={{ width: '100%', padding: '0.65rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#2563eb', color: '#fff', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
          >
            {saving ? 'Salvando...' : '💾 Salvar no Livro-Caixa & Conferir'}
          </button>

          {msg && <div style={{ fontSize: '0.78rem', color: msg.startsWith('✅') ? '#4ade80' : '#fca5a5' }}>{msg}</div>}
        </form>
      )}
    </div>
  );
}
