'use client';

import { useState } from 'react';

interface DrawRow {
  id: number;
  contest: string;
  numbersText: string;
}

function parseSmartNumbers(raw: string): number[] {
  const cleaned = raw.trim();
  if (!cleaned) return [];

  let tokens: string[] = [];

  // Se houver separadores (espaço, vírgula, traço, ponto, quebra de linha)
  if (/[\s,;.\-/|]+/.test(cleaned)) {
    tokens = cleaned.split(/[\s,;.\-/|]+/).filter(Boolean);
  } else {
    // Se vier tudo colado sem espaços (ex: 010204050709101214151820212325)
    const digitsOnly = cleaned.replace(/\D/g, '');
    tokens = digitsOnly.match(/.{1,2}/g) || [];
  }

  const valid = tokens
    .map((t) => parseInt(t, 10))
    .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 25);

  return Array.from(new Set(valid));
}

export default function Home() {
  const [status, setStatus] = useState<string>('Pronto para gravar no Supabase.');
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<DrawRow[]>([
    { id: 1, contest: '', numbersText: '' },
  ]);

  function addRow() {
    const lastRow = rows.at(-1);
    const nextContestNum =
      lastRow && lastRow.contest.trim() !== '' && !Number.isNaN(Number(lastRow.contest))
        ? String(Number(lastRow.contest) + 1)
        : '';

    setRows((prev) => [
      ...prev,
      { id: Date.now(), contest: nextContestNum, numbersText: '' },
    ]);
  }

  function removeRow(id: number) {
    if (rows.length === 1) return;
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  function updateRow(id: number, field: 'contest' | 'numbersText', value: string) {
    let finalValue = value;

    // Se o usuário colou 30 dígitos grudados (ex: 010203...), já formata na tela com espaços!
    if (field === 'numbersText') {
      const onlyDigits = value.replace(/\D/g, '');
      if (!/[\s,;.\-/|]/.test(value.trim()) && onlyDigits.length === 30) {
        const pairs = onlyDigits.match(/.{1,2}/g);
        if (pairs) {
          finalValue = pairs.join(' ');
        }
      }
    }

    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: finalValue } : r))
    );
  }

  async function saveAllDraws(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setStatus('Validando e enviando concursos para o Supabase...');

    try {
      const drawsPayload = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows.at(i)!;
        const contestNum = Number(row.contest);
        const uniqueNums = parseSmartNumbers(row.numbersText);

        if (!contestNum || contestNum <= 0) {
          throw new Error(`Bloco #${i + 1}: Informe o número do concurso.`);
        }

        if (uniqueNums.length !== 15) {
          throw new Error(
            `Concurso #${contestNum}: Você informou ${uniqueNums.length} dezenas válidas (precisa de exatamente 15).`
          );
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

      setStatus(
        `✅ Sucesso! ${data.synced_contests.length} concurso(s) gravado(s) no Supabase (até o #${data.latest_contest})!`
      );

      setRows([{ id: Date.now(), contest: '', numbersText: '' }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar';
      setStatus(`❌ ${msg}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ padding: '1.25rem', fontFamily: 'sans-serif', maxWidth: '500px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '1.4rem', marginBottom: '0.25rem' }}>Lotofácil Engine V4.1</h1>
      <p style={{ color: '#a1a1aa', marginBottom: '1.25rem', fontSize: '0.9rem' }}>
        Importação em Lote para o Banco de Dados
      </p>

      <form onSubmit={saveAllDraws} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {rows.map((row, index) => {
          const detectedCount = parseSmartNumbers(row.numbersText).length;

          return (
            <div
              key={row.id}
              style={{
                padding: '1rem',
                borderRadius: '0.75rem',
                backgroundColor: '#18181b',
                border: '1px solid #27272a',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: '#4ade80' }}>
                  Sorteio #{index + 1}
                </span>
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeRow(row.id)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#f87171',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    ✕ Remover
                  </button>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem', color: '#a1a1aa' }}>
                  Número do Concurso
                </label>
                <input
                  type="number"
                  placeholder="Digite o número do concurso..."
                  value={row.contest}
                  onChange={(e) => updateRow(row.id, 'contest', e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.65rem',
                    borderRadius: '0.5rem',
                    border: '1px solid #3f3f46',
                    backgroundColor: '#09090b',
                    color: '#ffffff',
                    fontSize: '1rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                  <label style={{ fontSize: '0.8rem', color: '#a1a1aa' }}>
                    As 15 Dezenas (coladas ou separadas)
                  </label>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 'bold',
                      color: detectedCount === 15 ? '#4ade80' : '#fbbf24',
                    }}
                  >
                    {detectedCount}/15 dezenas
                  </span>
                </div>
                <textarea
                  rows={2}
                  placeholder="Cole os números (ex: 01020405... ou 01 02 04 05...)"
                  value={row.numbersText}
                  onChange={(e) => updateRow(row.id, 'numbersText', e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.65rem',
                    borderRadius: '0.5rem',
                    border: '1px solid #3f3f46',
                    backgroundColor: '#09090b',
                    color: '#ffffff',
                    fontSize: '0.95rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={addRow}
          style={{
            width: '100%',
            padding: '0.85rem',
            backgroundColor: '#27272a',
            color: '#e4e4e7',
            border: '1px dashed #52525b',
            borderRadius: '0.75rem',
            fontSize: '0.95rem',
            fontWeight: 'bold',
            cursor: 'pointer',
          }}
        >
          ➕ Adicionar outro concurso abaixo
        </button>

        <button
          type="submit"
          disabled={loading}
          style={{
            width: '100%',
            padding: '1rem',
            backgroundColor: loading ? '#27272a' : '#16a34a',
            color: '#ffffff',
            border: 'none',
            borderRadius: '0.75rem',
            fontSize: '1rem',
            fontWeight: 'bold',
            cursor: 'pointer',
          }}
        >
          {loading
            ? 'Gravando no Supabase...'
            : `💾 Salvar ${rows.length} Concurso(s) no Banco`}
        </button>
      </form>

      <div
        style={{
          marginTop: '1.25rem',
          padding: '1rem',
          backgroundColor: '#18181b',
          borderRadius: '0.75rem',
          border: '1px solid #27272a',
          fontSize: '0.9rem',
        }}
      >
        {status}
      </div>
    </main>
  );
}
