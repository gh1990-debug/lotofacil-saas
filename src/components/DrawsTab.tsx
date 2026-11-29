'use client';

import { useState } from 'react';
import {
  AuditPerformanceSummary,
  ContestAuditReport,
} from '@/lib/engine/audit-report';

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
  isAdmin: boolean;
  draws: DrawItem[];
  auditReports: ContestAuditReport[];
  auditSummary: AuditPerformanceSummary | null;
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
  if (parts.length === 3) return `${parts.at(2)}-${parts.at(1)}-${parts.at(0)}`;
  return new Date().toISOString().slice(0, 10);
}
export function DrawsTab({
  isAdmin,
  draws,
  auditReports,
  auditSummary,
  onRefresh,
}: DrawsTabProps) {
  const [subTab, setSubTab] = useState<'resultados' | 'analises'>('resultados');
  const [analysisEngine, setAnalysisEngine] = useState<'elastic' | 'pure'>('elastic');
  const [expandedAuditContest, setExpandedAuditContest] = useState<number | null>(
    auditReports.at(0)?.contestNumber ?? null
  );
  const [copiedContest, setCopiedContest] = useState<number | null>(null);

  const [importStatus, setImportStatus] = useState<string>('Pronto para gravar ou sincronizar.');
  const [importing, setImporting] = useState<boolean>(false);
  const [syncingAuto, setSyncingAuto] = useState<boolean>(false);
  const [rows, setRows] = useState<DrawRow[]>([{ id: 1, contest: '', numbersText: '' }]);

  function handleCopyDraw(contestNum: number, nums: number[]) {
    navigator.clipboard.writeText(nums.map(pad2).join(' '));
    setCopiedContest(contestNum);
    setTimeout(() => setCopiedContest(null), 2500);
  }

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', backgroundColor: '#120d18', padding: '0.32rem', borderRadius: '0.75rem', border: '1px solid #3b1747' }}>
        <button
          type="button"
          onClick={() => setSubTab('resultados')}
          style={{
            padding: '0.58rem 0.3rem',
            borderRadius: '0.5rem',
            border: 'none',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            backgroundColor: subTab === 'resultados' ? '#930089' : 'transparent',
            color: subTab === 'resultados' ? '#fff' : '#a1a1aa',
          }}
        >
          📋 Resultados Oficiais
        </button>
        <button
          type="button"
          onClick={() => setSubTab('analises')}
          style={{
            padding: '0.58rem 0.3rem',
            borderRadius: '0.5rem',
            border: 'none',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            backgroundColor: subTab === 'analises' ? '#7e22ce' : 'transparent',
            color: subTab === 'analises' ? '#fff' : '#a1a1aa',
          }}
        >
          📈 Análises ({auditReports.length})
        </button>
      </div>

      {subTab === 'analises' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          {auditSummary && auditSummary.totalAudited > 0 && (
            <div style={{ padding: '0.9rem', borderRadius: '0.85rem', backgroundColor: '#120d18', border: '1.5px solid #930089', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.88rem', color: '#6b21a8' }}>
                  🏆 Performance Auditada ({auditSummary.totalAudited} Concursos)
                </strong>
                <span style={{ backgroundColor: '#dcfce7', border: '1px solid #86efac', color: '#15803d', padding: '0.15rem 0.5rem', borderRadius: '999px', fontSize: '0.66rem', fontWeight: 800 }}>
                  100% Transparente
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', textAlign: 'center' }}>
                <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#faf5ff', border: '1px solid #d8b4fe' }}>
                  <span style={{ display: 'block', fontSize: '0.66rem', color: '#581c87', fontWeight: 700 }}>Média Matriz Dinâmica</span>
                  <strong style={{ fontSize: '0.9rem', color: '#6b21a8' }}>
                    {analysisEngine === 'elastic' ? auditSummary.elasticAvgMatrixHits : auditSummary.pureAvgMatrixHits} / 15 pts
                  </strong>
                </div>
                <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
                  <span style={{ display: 'block', fontSize: '0.66rem', color: '#166534', fontWeight: 700 }}>Retenção 12+ pts</span>
                  <strong style={{ fontSize: '0.9rem', color: '#15803d' }}>
                    {analysisEngine === 'elastic' ? auditSummary.elastic12PlusRate : auditSummary.pure12PlusRate}% dos sorteios
                  </strong>
                </div>
                <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#fefce8', border: '1px solid #facc15' }}>
                  <span style={{ display: 'block', fontSize: '0.66rem', color: '#854d0e', fontWeight: 700 }}>Caça vs. Cruzeiro</span>
                  <strong style={{ fontSize: '0.82rem', color: '#b45309' }}>
                    🔥 {auditSummary.cacaAvgHits} pts • 🌊 {auditSummary.cruzeiroAvgHits} pts
                  </strong>
                </div>
                <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#eff6ff', border: '1px solid #93c5fd' }}>
                  <span style={{ display: 'block', fontSize: '0.66rem', color: '#1e40af', fontWeight: 700 }}>Acerto das Fixas</span>
                  <strong style={{ fontSize: '0.9rem', color: '#0369a1' }}>
                    {auditSummary.fixedHitRate}% cravadas
                  </strong>
                </div>
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', backgroundColor: '#faf5ff', padding: '0.28rem', borderRadius: '0.6rem', border: '1px solid #d8b4fe' }}>
            <button
              type="button"
              onClick={() => setAnalysisEngine('elastic')}
              style={{
                padding: '0.45rem',
                borderRadius: '0.42rem',
                border: 'none',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
                backgroundColor: analysisEngine === 'elastic' ? '#930089' : 'transparent',
                color: analysisEngine === 'elastic' ? '#fff' : '#581c87',
              }}
            >
              ⚡ Motor 4.1 Elástico
            </button>
            <button
              type="button"
              onClick={() => setAnalysisEngine('pure')}
              style={{
                padding: '0.45rem',
                borderRadius: '0.42rem',
                border: 'none',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
                backgroundColor: analysisEngine === 'pure' ? '#7e22ce' : 'transparent',
                color: analysisEngine === 'pure' ? '#fff' : '#581c87',
              }}
            >
              🎯 Motor 4.1 Puro
            </button>
          </div>
          {auditReports.length === 0 ? (
            <div style={{ padding: '1rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #3b1747', fontSize: '0.8rem', textAlign: 'center' }}>
              Aguardando histórico mínimo de 3 concursos para gerar auditoria comparativa.
            </div>
          ) : (
            auditReports.map((rep) => {
              const detail = analysisEngine === 'elastic' ? rep.elastic : rep.pure;
              const isOpen = expandedAuditContest === rep.contestNumber;
              const actualSet = new Set(rep.actualNumbers);

              return (
                <div
                  key={rep.contestNumber}
                  style={{
                    borderRadius: '0.8rem',
                    backgroundColor: '#120d18',
                    border: isOpen ? '1.5px solid #930089' : '1px solid #d8b4fe',
                    overflow: 'hidden',
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedAuditContest(isOpen ? null : rep.contestNumber)
                    }
                    style={{
                      width: '100%',
                      padding: '0.82rem 0.9rem',
                      background: 'none',
                      border: 'none',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: '0.9rem', color: '#6b21a8', display: 'block' }}>
                        Concurso #{rep.contestNumber} •{' '}
                        {detail.state === 'CACA' ? '🔥 Modo Caça' : '🌊 Modo Cruzeiro'}
                      </strong>
                      <span style={{ fontSize: '0.74rem', fontWeight: 700, color: detail.matrixHits >= 12 ? '#15803d' : '#b45309' }}>
                        🧬 Matriz {detail.matrix19.length}: {detail.matrixHits}/15 acertos
                        {detail.fixedNumbers.length > 0
                          ? ` • 📌 Fixas: ${detail.fixedHits.length}/${detail.fixedNumbers.length}`
                          : ''}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.76rem', color: '#6b21a8', fontWeight: 800 }}>
                      {isOpen ? '▲ Fechar' : '▼ Auditar'}
                    </span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: '0 0.9rem 0.9rem 0.9rem', borderTop: '1px solid #e9d5ff', paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: '0.76rem' }}>
                      <div style={{ padding: '0.65rem', borderRadius: '0.6rem', backgroundColor: '#faf5ff', border: '1px solid #c084fc', display: 'flex', flexDirection: 'column', gap: '0.28rem', lineHeight: 1.45 }}>
                        <strong style={{ color: '#6b21a8', fontSize: '0.8rem' }}>
                          🧠 Parecer Analítico do Motor:
                        </strong>
                        {detail.opinionLines.map((line, idxL) => (
                          <span key={idxL} style={{ color: '#18181b' }}>{line}</span>
                        ))}
                      </div>

                      <div style={{ padding: '0.55rem', borderRadius: '0.5rem', backgroundColor: '#dcfce7', border: '1px solid #16a34a', color: '#15803d' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                          <strong>🎯 Resultado Oficial #{rep.contestNumber}:</strong>
                          <button
                            type="button"
                            onClick={() => handleCopyDraw(rep.contestNumber, rep.actualNumbers)}
                            style={{ padding: '0.15rem 0.45rem', borderRadius: '0.3rem', border: '1px solid #15803d', backgroundColor: '#fff', color: '#15803d', fontSize: '0.66rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            {copiedContest === rep.contestNumber ? '✅ Copiado' : '📋 Copiar'}
                          </button>
                        </div>
                        <strong>{rep.actualNumbers.map(pad2).join(' ')}</strong>
                      </div>

                      <div>
                        <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#6b21a8' }}>
                          🧬 Matriz Selecionada ({detail.matrix19.length} dez. • {detail.matrixHits} acertos):
                        </strong>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                          {detail.matrix19.map((n) => {
                            const hit = actualSet.has(n);
                            return (
                              <span
                                key={n}
                                style={{
                                  padding: '0.16rem 0.4rem',
                                  borderRadius: '0.32rem',
                                  fontWeight: 700,
                                  fontSize: '0.72rem',
                                  backgroundColor: hit ? '#16a34a' : '#ffffff',
                                  border: hit ? '1px solid #15803d' : '1px solid #d8b4fe',
                                  color: hit ? '#ffffff' : '#6b21a8',
                                }}
                              >
                                {pad2(n)}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {detail.fixedNumbers.length > 0 && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#b45309' }}>
                            📌 Fixas Definidas ({detail.fixedHits.length}/{detail.fixedNumbers.length} acertadas):
                          </strong>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                            {detail.fixedNumbers.map((n) => {
                              const hit = actualSet.has(n);
                              return (
                                <span
                                  key={n}
                                  style={{
                                    padding: '0.16rem 0.45rem',
                                    borderRadius: '0.32rem',
                                    fontWeight: 800,
                                    fontSize: '0.72rem',
                                    backgroundColor: hit ? '#16a34a' : '#fee2e2',
                                    border: hit ? '1px solid #15803d' : '1px solid #fca5a5',
                                    color: hit ? '#ffffff' : '#b91c1c',
                                  }}
                                >
                                  {pad2(n)} {hit ? '✓' : '✕'}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#b91c1c' }}>
                          ✂️ Auditoria das {detail.excluded6.length} Excluídas (Verde = corte certeiro | Vermelho = escapou):
                        </strong>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                          {detail.excluded6.map((n) => {
                            const leaked = actualSet.has(n);
                            return (
                              <span
                                key={n}
                                style={{
                                  padding: '0.16rem 0.45rem',
                                  borderRadius: '0.32rem',
                                  fontWeight: 800,
                                  fontSize: '0.72rem',
                                  backgroundColor: leaked ? '#dc2626' : '#f0fdf4',
                                  border: leaked ? '1px solid #991b1b' : '1px solid #86efac',
                                  color: leaked ? '#ffffff' : '#15803d',
                                }}
                              >
                                {pad2(n)} {leaked ? '⚠️ Saiu' : '✓ Fora'}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {isAdmin && (
            <>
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
            </>
          )}

          {draws.map((d) => (
            <div key={d.contest_number} style={{ padding: '0.8rem', borderRadius: '0.65rem', backgroundColor: '#120d18', border: '1px solid #3b1747', fontSize: '0.8rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                <strong style={{ color: '#e879f9' }}>Concurso #{d.contest_number}</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <span style={{ color: '#a1a1aa', fontSize: '0.74rem' }}>{d.odd_count}I/{d.even_count}P • Mold {d.frame_count} • Soma {d.sum_total}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyDraw(d.contest_number, d.numbers)}
                    style={{ padding: '0.15rem 0.42rem', borderRadius: '0.3rem', border: '1px solid #c084fc', backgroundColor: '#faf5ff', color: '#6b21a8', fontSize: '0.66rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {copiedContest === d.contest_number ? '✅' : '📋'}
                  </button>
                </div>
              </div>
              <div style={{ color: '#e4e4e7', fontWeight: 700 }}>{d.numbers.map(pad2).join(' ')}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
