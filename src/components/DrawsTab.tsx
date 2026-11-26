'use client';

import { useState } from 'react';

interface DrawItem {
  contest_number: number;
  numbers: number[];
  even_count: number;
  odd_count: number;
  frame_count: number;
  sum_total: number;
}

interface DrawRow {
  id: number;
  contest: string;
  numbersText: string;
}

interface DrawsTabProps {
  draws: DrawItem[];
  onRefresh: () => Promise<void>;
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

function parseBrDate(raw: string): string {
  const parts = String(raw || '').split('/');
  if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`;
  return new Date().toISOString().slice(0, 10);
}

export function DrawsTab({ draws, onRefresh }: DrawsTabProps) {
  const [importStatus, setImportStatus] = useState<string>('Pronto para gravar ou sincronizar.');
  const [importing, setImporting] = useState<boolean>(false);
  const [syncingAuto, setSyncingAuto] = useState<boolean>(false);
  const [rows, setRows] = useState<DrawRow[]>([{ id: 1, contest: '', numbersText: '' }]);

  async function tryBrowserFetchDraw() {
    const endpoints = [
      'https://guidi.dev.br',
      'https://herokuapp.com',
      'https://caixa.gov.br',
    ];

    for (const url of endpoints) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const d = await res.json();
        const rawList = d.listaDezenas || d.dezenas || [];
        const nums = rawList.map((n: string) => parseInt(n, 10)).sort((a: number, b: number) => a - b);
        const contestNum = Number(d.numero || d.concurso);
        if (contestNum && nums.length === 15) {
          const rateio = d.listaRateioPremio || d.premiacoes || [];
          const p15 = rateio.find((p: { faixa: number; valorPremio: number }) => p.faixa === 1)?.valorPremio || 0;
          const p14 = rateio.find((p: { faixa: number; valorPremio: number }) => p.faixa === 2)?.valorPremio || 0;
          return {
            contest_number: contestNum,
            draw_date: parseBrDate(d.dataApuracao || d.data),
            numbers: nums,
            prize_14_value: Number(p14),
            prize_15_value: Number(p15),
          };
        }
      } catch {
        // Tenta próximo endpoint
      }
    }
    return null;
  }

  async function handleAutoSync() {
    setSyncingAuto(true);
    setImportStatus('🔄 Buscando último resultado oficial e conferindo bilhetes...');
    try {
      // 1. Tenta buscar direto pelo IP brasileiro do seu aparelho
      const browserDraw = await tryBrowserFetchDraw();
      if (browserDraw) {
        const postRes = await fetch('/api/cron/sync-caixa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ draws: [browserDraw] }),
        });
        const postData = await postRes.json();
        if (!postData.success) throw new Error(postData.error);
        setImportStatus(
          `✅ Concurso #${browserDraw.contest_number} sincronizado! ${postData.totalSettledTickets} bilhete(s) conferido(s) automaticamente.`
        );
        await onRefresh();
        return;
      }

      // 2. Fallback pelo servidor
      const res = await fetch('/api/cron/sync-caixa', { cache: 'no-store' });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setImportStatus(
        `✅ Concurso #${data.latest_contest} sincronizado! ${data.totalSettledTickets} bilhete(s) conferido(s) automaticamente.`
      );
      await onRefresh();
    } catch (err) {
      setImportStatus(`❌ ${err instanceof Error ? err.message : 'Erro na busca automática'}`);
    } finally {
      setSyncingAuto(false);
    }
  }

  function addRow() {
    const lastRow = rows.at(-1);
    const nextContestNum =
      lastRow && lastRow.contest.trim() !== '' && !Number.isNaN(Number(lastRow.contest))
        ? String(Number(lastRow.contest) + 1)
        : '';
    setRows((prev) => [...prev, { id: Date.now(), contest: nextContestNum, numbersText: '' }]);
  }

  function updateRow(id: number, field: 'contest' | 'numbersText', value: string) {
    let finalValue = value;
    if (field === 'numbersText') {
      const onlyDigits = value.replace(/\D/g, '');
      if (!/[\s,;.\-/|]/.test(value.trim()) && onlyDigits.length === 30) {
        const pairs = onlyDigits.match(/.{1,2}/g);
        if (pairs) finalValue = pairs.join(' ');
      }
    }
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: finalValue } : r)));
  }

  async function saveAllDraws(e: React.FormEvent) {
    e.preventDefault();
    setImporting(true);
    setImportStatus('Enviando e apurando bilhetes...');
    try {
      const drawsPayload = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows.at(i)!;
        const contestNum = Number(row.contest);
        const uniqueNums = parseSmartNumbers(row.numbersText);
        if (!contestNum || contestNum <= 0) throw new Error(`Bloco #${i + 1}: Informe o concurso.`);
        if (uniqueNums.length !== 15) {
          throw new Error(`Concurso #${contestNum}: ${uniqueNums.length}/15 dezenas.`);
        }
        drawsPayload.push({
          contest_number: contestNum,
          draw_date: new Date().toISOString().slice(0, 10),
          numbers: uniqueNums,
          prize_14_value: 0,
          prize_15_value: 0,
        });
      }
      const res = await fetch('/api/cron/sync-caixa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draws: drawsPayload }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setImportStatus(
        `✅ ${data.syncedContests.length} concurso(s) salvo(s) • ${data.totalSettledTickets} bilhete(s) conferido(s)!`
      );
      setRows([{ id: Date.now(), contest: '', numbersText: '' }]);
      await onRefresh();
    } catch (err) {
      setImportStatus(`❌ ${err instanceof Error ? err.message : 'Erro ao salvar'}`);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <button
        type="button"
        disabled={syncingAuto}
        onClick={handleAutoSync}
        style={{ width: '100%', padding: '0.9rem', borderRadius: '0.75rem', border: '1.5px solid #e879f9', background: 'linear-gradient(90deg, #930089, #7e22ce)', color: '#fff', fontSize: '0.9rem', fontWeight: 800, cursor: 'pointer' }}
      >
        {syncingAuto ? '⏳ Sincronizando Caixa...' : '🔄 Buscar Último Sorteio e Apurar Agora'}
      </button>

      <div style={{ padding: '0.8rem', backgroundColor: '#120d18', borderRadius: '0.75rem', border: '1px solid #3b1747', fontSize: '0.82rem' }}>
        {importStatus}
      </div>

      <form onSubmit={saveAllDraws} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
        <h2 style={{ fontSize: '0.95rem', margin: 0, color: '#e879f9' }}>➕ Ou Cadastrar Manualmente (Contingência)</h2>
        {rows.map((row, index) => {
          const count = parseSmartNumbers(row.numbersText).length;
          return (
            <div key={row.id} style={{ padding: '0.85rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #3b1747', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <strong style={{ fontSize: '0.8rem', color: '#e879f9' }}>Sorteio #{index + 1}</strong>
                <span style={{ fontSize: '0.75rem', color: count === 15 ? '#4ade80' : '#fbbf24' }}>{count}/15</span>
              </div>
              <input type="number" placeholder="Concurso..." value={row.contest} onChange={(e) => updateRow(row.id, 'contest', e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '0.5rem', border: '1px solid #3b1747', backgroundColor: '#09060d', color: '#fff', boxSizing: 'border-box' }} />
              <textarea rows={2} placeholder="Cole as 15 dezenas..." value={row.numbersText} onChange={(e) => updateRow(row.id, 'numbersText', e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '0.5rem', border: '1px solid #3b1747', backgroundColor: '#09060d', color: '#fff', boxSizing: 'border-box' }} />
            </div>
          );
        })}
        <button type="button" onClick={addRow} style={{ width: '100%', padding: '0.8rem', backgroundColor: '#1d1129', color: '#f0abfc', border: '1px dashed #930089', borderRadius: '0.75rem', fontWeight: 'bold' }}>➕ Adicionar outro concurso</button>
        <button type="submit" disabled={importing} style={{ width: '100%', padding: '0.9rem', backgroundColor: '#16a34a', color: '#fff', border: 'none', borderRadius: '0.75rem', fontWeight: 'bold' }}>
          {importing ? 'Gravando...' : `💾 Salvar ${rows.length} Concurso(s) e Apurar`}
        </button>
      </form>

      {draws.map((d) => (
        <div key={d.contest_number} style={{ padding: '0.8rem', borderRadius: '0.65rem', backgroundColor: '#120d18', border: '1px solid #3b1747', fontSize: '0.8rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.3rem' }}>
            <strong style={{ color: '#e879f9' }}>#{d.contest_number}</strong>
            <span style={{ color: '#a1a1aa' }}>{d.odd_count}I/{d.even_count}P • Mold {d.frame_count} • Soma {d.sum_total}</span>
          </div>
          <div style={{ color: '#e4e4e7' }}>{d.numbers.map(pad2).join(' ')}</div>
        </div>
      ))}
    </div>
  );
}
