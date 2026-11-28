'use client';

import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

interface ExternalTicketBoxProps {
  mode: string;
  defaultContest: number;
  maxTicketSize: number;
  cycleGoalInput: number;
  onSaved: () => Promise<void>;
}

interface TicketRow {
  id: number;
  numbersText: string;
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
  maxTicketSize,
  cycleGoalInput,
  onSaved,
}: ExternalTicketBoxProps) {
  const [open, setOpen] = useState(false);
  const [contest, setContest] = useState(String(defaultContest || ''));
  const [ticketRows, setTicketRows] = useState<TicketRow[]>([{ id: 1, numbersText: '' }]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  function addTicketRow() {
    if (ticketRows.length >= 10) return;
    setTicketRows((prev) => [...prev, { id: Date.now() + Math.random(), numbersText: '' }]);
  }

  function removeTicketRow(id: number) {
    if (ticketRows.length === 1) return;
    setTicketRows((prev) => prev.filter((r) => r.id !== id));
  }

  function handleTextChange(id: number, val: string) {
    let formatted = val;
    const onlyDigits = val.replace(/\D/g, '');
    if (
      !/[\s,;.\-/|]/.test(val.trim()) &&
      onlyDigits.length >= 30 &&
      onlyDigits.length <= 40 &&
      onlyDigits.length % 2 === 0
    ) {
      const pairs = onlyDigits.match(/.{1,2}/g);
      if (pairs) formatted = pairs.join(' ');
    }
    setTicketRows((prev) => prev.map((r) => (r.id === id ? { ...r, numbersText: formatted } : r)));
  }
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      const { data: sessionData } = await supabaseBrowser.auth.getSession();
      const userId = sessionData.session?.user?.id;
      if (!userId) throw new Error('Sessão expirada. Faça login novamente.');

      const contestNum = Number(contest);
      if (!contestNum || contestNum <= 0) {
        throw new Error('Informe o número do concurso na caixa principal.');
      }

      const ticketsList: number[][] = [];
      for (let i = 0; i < ticketRows.length; i++) {
        const row = ticketRows.at(i)!;
        const nums = parseSmartNumbers(row.numbersText);
        if (nums.length < 15 || nums.length > maxTicketSize) {
          throw new Error(
            `Bilhete #${i + 1}: precisa ter entre 15 e ${maxTicketSize} dezenas no seu plano (${nums.length} detectadas).`
          );
        }
        ticketsList.push(nums);
      }

      const res = await fetch('/api/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_external_ticket',
          userId,
          mode,
          targetContest: contestNum,
          ticketsList,
          cycleTargetContests: cycleGoalInput,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      setMsg(`✅ ${ticketsList.length} bilhete(s) salvo(s) no Livro-Caixa (Concurso #${contestNum})!`);
      setTicketRows([{ id: Date.now(), numbersText: '' }]);
      await onSaved();
    } catch (err) {
      setMsg(`❌ ${err instanceof Error ? err.message : 'Erro ao salvar'}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ borderRadius: '0.75rem', backgroundColor: '#ffffff', border: '1.5px solid #c084fc', padding: '0.8rem' }}>
      <button
        type="button"
        onClick={() => { setOpen(!open); setMsg(''); }}
        style={{ width: '100%', background: 'none', border: 'none', color: '#6b21a8', fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer', textAlign: 'left', display: 'flex', justifyContent: 'space-between' }}
      >
        <span>➕ Registrar jogos feitos fora do sistema (até 10)</span>
        <span>{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <form onSubmit={handleSave} style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#ffffff', padding: '0.55rem 0.7rem', borderRadius: '0.5rem', border: '1px solid #d8b4fe' }}>
            <label style={{ fontSize: '0.76rem', color: '#581c87', fontWeight: 700 }}>
              Concurso de todos os bilhetes abaixo:
            </label>
            <input
              type="number"
              value={contest}
              onChange={(e) => setContest(e.target.value)}
              placeholder="Ex: 3838"
              style={{ width: '5.5rem', padding: '0.35rem', borderRadius: '0.4rem', border: '1.5px solid #930089', backgroundColor: '#ffffff', color: '#581c87', textAlign: 'center', fontSize: '0.85rem', fontWeight: 800 }}
            />
          </div>

          <span style={{ fontSize: '0.7rem', color: '#3f3f46' }}>
            Seu plano aceita de <strong>15 até {maxTicketSize} dezenas</strong> por bilhete externo.
          </span>

          {ticketRows.map((row, index) => {
            const count = parseSmartNumbers(row.numbersText).length;
            const validCount = count >= 15 && count <= maxTicketSize;

            return (
              <div key={row.id} style={{ padding: '0.6rem', borderRadius: '0.5rem', backgroundColor: '#ffffff', border: '1.5px solid #d8b4fe' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', marginBottom: '0.25rem' }}>
                  <strong style={{ color: '#6b21a8' }}>Bilhete #{index + 1}</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ color: validCount ? '#15803d' : '#b45309', fontWeight: 800 }}>
                      {count}/{maxTicketSize === 15 ? '15' : `15-${maxTicketSize}`} dez.
                    </span>
                    {ticketRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeTicketRow(row.id)}
                        style={{ background: 'none', border: 'none', color: '#b91c1c', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer', padding: 0 }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={row.numbersText}
                  onChange={(e) => handleTextChange(row.id, e.target.value)}
                  placeholder={`Cole ou digite de 15 a ${maxTicketSize} dezenas...`}
                  style={{ width: '100%', padding: '0.45rem', borderRadius: '0.4rem', border: '1.5px solid #930089', backgroundColor: '#ffffff', color: '#18181b', fontSize: '0.82rem', fontWeight: 700, boxSizing: 'border-box' }}
                />
              </div>
            );
          })}

          {ticketRows.length < 10 && (
            <button
              type="button"
              onClick={addTicketRow}
              style={{ width: '100%', padding: '0.55rem', borderRadius: '0.45rem', border: '1px dashed #930089', backgroundColor: '#faf5ff', color: '#6b21a8', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
            >
              ➕ Adicionar outro bilhete ({ticketRows.length}/10)
            </button>
          )}

          <button
            type="submit"
            disabled={saving}
            style={{ width: '100%', padding: '0.7rem', borderRadius: '0.5rem', border: 'none', background: 'linear-gradient(90deg, #930089, #7e22ce)', color: '#fff', fontSize: '0.82rem', fontWeight: 800, cursor: 'pointer' }}
          >
            {saving ? 'Salvando...' : `💾 Salvar ${ticketRows.length} Bilhete(s) no Livro-Caixa`}
          </button>

          {msg && <div style={{ fontSize: '0.78rem', color: msg.startsWith('✅') ? '#15803d' : '#b91c1c', fontWeight: 700 }}>{msg}</div>}
        </form>
      )}
    </div>
  );
}
