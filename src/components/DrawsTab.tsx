'use client';

import { useEffect, useState } from 'react';
import {
  AuditPerformanceSummary,
  ContestAuditReport,
} from '@/lib/engine/audit-report';

interface DrawItem {
  contest_number: number;
  numbers: number[];
  even_count?: number;
  odd_count?: number;
  frame_count?: number;
  sum_total?: number;
  draw_date?: string | null;
  prize_14_value?: number | null;
  prize_15_value?: number | null;
}

interface DrawRow {
  id: number;
  contest: string;
  numbersText: string;
  prize14Text: string;
  prize15Text: string;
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

function parseBRLCurrencyInput(raw: string): number {
  const cleaned = String(raw || '').replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return 0;
  if (cleaned.includes(',')) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    const val = Number(normalized);
    return Number.isFinite(val) ? Number(val.toFixed(2)) : 0;
  }
  const val = Number(cleaned);
  return Number.isFinite(val) ? Number(val.toFixed(2)) : 0;
}

function parseSmartNumbers(raw: string, modality: 'lotofacil' | 'lotomania'): number[] {
  const cleaned = raw.trim();
  if (!cleaned) return [];
  const tokens = /[\s,;.\-/|]+/.test(cleaned)
    ? cleaned.split(/[\s,;.\-/|]+/).filter(Boolean)
    : cleaned.replace(/\D/g, '').match(/.{1,2}/g) || [];
  const minVal = modality === 'lotomania' ? 0 : 1;
  const maxVal = modality === 'lotomania' ? 99 : 25;
  const valid = tokens
    .map((t) => parseInt(t, 10))
    .filter((n) => !Number.isNaN(n) && n >= minVal && n <= maxVal);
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

  const [manualModality, setManualModality] = useState<'lotofacil' | 'lotomania'>('lotofacil');
  const [openDrawer, setOpenDrawer] = useState<'lotofacil' | 'lotomania' | null>('lotofacil');
  const [lfPage, setLfPage] = useState(1);

  const [lmDraws, setLmDraws] = useState<DrawItem[]>([]);
  const [lmPage, setLmPage] = useState(1);
  const [lmTotalPages, setLmTotalPages] = useState(1);
  const [lmTotalItems, setLmTotalItems] = useState(0);
  const [lmLoading, setLmLoading] = useState(false);

  const [importStatus, setImportStatus] = useState<string>('Pronto para gravar ou sincronizar.');
  const [importing, setImporting] = useState<boolean>(false);
  const [syncingAuto, setSyncingAuto] = useState<boolean>(false);
  const [rows, setRows] = useState<DrawRow[]>([
    { id: 1, contest: '', numbersText: '', prize14Text: '', prize15Text: '' },
  ]);

  async function loadLotomaniaPage(targetPage: number) {
    setLmLoading(true);
    try {
      const res = await fetch(`/api/draws/lotomania?page=${targetPage}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setLmDraws(data.draws || []);
        setLmPage(data.page || 1);
        setLmTotalPages(data.totalPages || 1);
        setLmTotalItems(data.totalItems || 0);
      }
    } finally {
      setLmLoading(false);
    }
  }

  useEffect(() => {
    loadLotomaniaPage(lmPage);
  }, [lmPage]);
  function handleCopyDraw(contestNum: number, nums: number[]) {
    navigator.clipboard.writeText(nums.map(pad2).join(' '));
    setCopiedContest(contestNum);
    setTimeout(() => setCopiedContest(null), 2500);
  }

  async function tryBrowserFetchDraw() {
    const endpoints = [
      ['https://servicebus2.', 'caixa.gov.br', '/portaldeloterias/api/lotofacil'].join(''),
      ['https://loteriascaixa-api.', 'herokuapp.com', '/api/lotofacil/latest'].join(''),
      ['https://api.', 'guidi.dev.br', '/loteria/lotofacil/ultimo'].join(''),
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
    setImportStatus('🔄 Buscando últimos resultados oficiais (Lotofácil & Lotomania)...');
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
          `✅ Concurso #${browserDraw.contest_number} sincronizado! ${postData.totalSettledTickets} bilhete(s) conferido(s).`
        );
        await onRefresh();
        await loadLotomaniaPage(1);
        return;
      }

      const res = await fetch('/api/cron/sync-caixa', { cache: 'no-store' });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setImportStatus(
        `✅ Sincronização concluída! Lotofácil: #${data.synced?.lotofacil || data.latest_contest || '-'} | Lotomania: #${data.synced?.lotomania || '-'}`
      );
      await onRefresh();
      await loadLotomaniaPage(1);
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
    setRows((prev) => [
      ...prev,
      { id: Date.now(), contest: nextContestNum, numbersText: '', prize14Text: '', prize15Text: '' },
    ]);
  }

  function removeRow(id: number) {
    setRows((prev) =>
      prev.length > 1
        ? prev.filter((r) => r.id !== id)
        : [{ id: Date.now(), contest: '', numbersText: '', prize14Text: '', prize15Text: '' }]
    );
  }

  async function handleDeleteDraw(modality: 'lotofacil' | 'lotomania', contestNum: number) {
    const label = modality === 'lotomania' ? 'Lotomania' : 'Lotofácil';
    if (!window.confirm(`Deseja realmente excluir o Concurso #${contestNum} (${label})?`)) {
      return;
    }
    try {
      const url =
        modality === 'lotomania'
          ? `/api/draws/lotomania?contest=${contestNum}`
          : `/api/cron/sync-caixa?contest=${contestNum}`;
      const res = await fetch(url, { method: 'DELETE' });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Falha ao excluir.');
      setImportStatus(`🗑️ Concurso #${contestNum} (${label}) excluído com sucesso.`);
      if (modality === 'lotomania') {
        await loadLotomaniaPage(lmPage);
      } else {
        await onRefresh();
      }
    } catch (err) {
      setImportStatus(`❌ ${err instanceof Error ? err.message : 'Erro ao excluir concurso.'}`);
    }
  }

  function updateRow(
    id: number,
    field: 'contest' | 'numbersText' | 'prize14Text' | 'prize15Text',
    value: string
  ) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  }
  async function saveAllDraws(e: React.FormEvent) {
    e.preventDefault();
    setImporting(true);
    const requiredCount = manualModality === 'lotomania' ? 20 : 15;
    setImportStatus(`Gravando concurso(s) da ${manualModality === 'lotomania' ? 'Lotomania' : 'Lotofácil'}...`);
    try {
      const drawsPayload = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows.at(i)!;
        const contestNum = Number(row.contest);
        const uniqueNums = parseSmartNumbers(row.numbersText, manualModality);
        if (!contestNum || contestNum <= 0) throw new Error(`Bloco #${i + 1}: Informe o concurso.`);
        if (uniqueNums.length !== requiredCount) {
          throw new Error(`Concurso #${contestNum}: ${uniqueNums.length}/${requiredCount} dezenas.`);
        }
        drawsPayload.push({
          contest_number: contestNum,
          draw_date: new Date().toISOString().slice(0, 10),
          numbers: uniqueNums,
          prize_14_value:
            manualModality === 'lotofacil' ? parseBRLCurrencyInput(row.prize14Text) : 0,
          prize_15_value:
            manualModality === 'lotofacil' ? parseBRLCurrencyInput(row.prize15Text) : 0,
        });
      }

      const targetEndpoint =
        manualModality === 'lotomania' ? '/api/draws/lotomania' : '/api/cron/sync-caixa';

      const res = await fetch(targetEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draws: drawsPayload }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      setImportStatus(
        manualModality === 'lotomania'
          ? `✅ ${data.syncedContests.length} concurso(s) da Lotomania gravado(s) na base!`
          : `✅ ${data.syncedContests.length} concurso(s) salvo(s) • ${data.totalSettledTickets} bilhete(s) conferido(s)!`
      );
      setRows([{ id: Date.now(), contest: '', numbersText: '', prize14Text: '', prize15Text: '' }]);
      if (manualModality === 'lotomania') {
        await loadLotomaniaPage(1);
        setOpenDrawer('lotomania');
      } else {
        await onRefresh();
        setOpenDrawer('lotofacil');
      }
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <h2 style={{ fontSize: '0.95rem', margin: 0, color: '#e879f9' }}>➕ Cadastrar Manualmente</h2>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', padding: '0.25rem', borderRadius: '0.6rem', backgroundColor: '#120d18', border: '1px solid #6b21a8' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setManualModality('lotofacil');
                        setRows([{ id: Date.now(), contest: '', numbersText: '', prize14Text: '', prize15Text: '' }]);
                      }}
                      style={{
                        padding: '0.38rem 0.65rem',
                        borderRadius: '0.45rem',
                        border: 'none',
                        fontSize: '0.74rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                        backgroundColor: manualModality === 'lotofacil' ? '#930089' : 'transparent',
                        color: manualModality === 'lotofacil' ? '#ffffff' : '#6b21a8',
                      }}
                    >
                      🟣 Lotofácil (15)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setManualModality('lotomania');
                        setRows([{ id: Date.now(), contest: '', numbersText: '', prize14Text: '', prize15Text: '' }]);
                      }}
                      style={{
                        padding: '0.38rem 0.65rem',
                        borderRadius: '0.45rem',
                        border: 'none',
                        fontSize: '0.74rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                        backgroundColor: manualModality === 'lotomania' ? '#ea580c' : 'transparent',
                        color: manualModality === 'lotomania' ? '#ffffff' : '#c2410c',
                      }}
                    >
                      🟠 Lotomania (20)
                    </button>
                  </div>
                </div>

                {rows.map((row, index) => {
                  const reqCount = manualModality === 'lotomania' ? 20 : 15;
                  const count = parseSmartNumbers(row.numbersText, manualModality).length;
                  return (
                    <div key={row.id} style={{ padding: '0.85rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: manualModality === 'lotomania' ? '1.5px solid #ea580c' : '1px solid #3b1747', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '0.8rem', color: manualModality === 'lotomania' ? '#c2410c' : '#e879f9' }}>
                          Sorteio #{index + 1} ({manualModality === 'lotomania' ? 'Lotomania' : 'Lotofácil'})
                        </strong>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span style={{ fontSize: '0.75rem', fontWeight: 800, color: count === reqCount ? '#15803d' : '#b45309' }}>
                            {count}/{reqCount}
                          </span>
                          {(rows.length > 1 || row.contest !== '' || row.numbersText !== '') && (
                            <button
                              type="button"
                              onClick={() => removeRow(row.id)}
                              title="Fechar / Limpar este bloco"
                              style={{
                                width: '22px',
                                height: '22px',
                                borderRadius: '6px',
                                border: '1px solid #ef4444',
                                backgroundColor: '#fee2e2',
                                color: '#b91c1c',
                                fontSize: '0.72rem',
                                fontWeight: 900,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>

                                           <input
                        type="number"
                        placeholder="Concurso..."
                        value={row.contest}
                        onChange={(e) => updateRow(row.id, 'contest', e.target.value)}
                        style={{ width: '100%', padding: '0.6rem', borderRadius: '0.5rem', border: '1px solid #3b1747', backgroundColor: '#09060d', color: '#fff', boxSizing: 'border-box' }}
                      />

                      {manualModality === 'lotofacil' && (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.7rem', color: '#15803d', fontWeight: 800, marginBottom: '0.22rem' }}>
                              💰 Prêmio 14 pts (R$)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="Ex: 1.850,45"
                              value={row.prize14Text}
                              onChange={(e) => updateRow(row.id, 'prize14Text', e.target.value)}
                              style={{
                                width: '100%',
                                padding: '0.55rem 0.6rem',
                                borderRadius: '0.5rem',
                                border: '1.5px solid #16a34a',
                                backgroundColor: '#f0fdf4',
                                color: '#14532d',
                                fontSize: '0.82rem',
                                fontWeight: 800,
                                boxSizing: 'border-box',
                              }}
                            />
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.7rem', color: '#b45309', fontWeight: 800, marginBottom: '0.22rem' }}>
                              🏆 Prêmio 15 pts (R$)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="Ex: 1.500.000,00"
                              value={row.prize15Text}
                              onChange={(e) => updateRow(row.id, 'prize15Text', e.target.value)}
                              style={{
                                width: '100%',
                                padding: '0.55rem 0.6rem',
                                borderRadius: '0.5rem',
                                border: '1.5px solid #eab308',
                                backgroundColor: '#fefce8',
                                color: '#78350f',
                                fontSize: '0.82rem',
                                fontWeight: 800,
                                boxSizing: 'border-box',
                              }}
                            />
                          </div>
                        </div>
                      )}

                      <textarea
                        rows={2}
                        placeholder={`Cole ou digite as ${reqCount} dezenas (ex: 010203... ou 01 02 03...)`}

                      {manualModality === 'lotofacil' && (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.68rem', color: '#86efac', fontWeight: 700, marginBottom: '0.22rem' }}>
                              💰 Prêmio 14 pts (R$)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="Ex: 1.850,45"
                              value={row.prize14Text}
                              onChange={(e) => updateRow(row.id, 'prize14Text', e.target.value)}
                              style={{
                                width: '100%',
                                padding: '0.52rem 0.6rem',
                                borderRadius: '0.5rem',
                                border: '1px solid #16a34a',
                                backgroundColor: '#09060d',
                                color: '#86efac',
                                fontSize: '0.82rem',
                                fontWeight: 800,
                                boxSizing: 'border-box',
                              }}
                            />
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.68rem', color: '#fde047', fontWeight: 700, marginBottom: '0.22rem' }}>
                              🏆 Prêmio 15 pts (R$)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="Ex: 1.500.000,00"
                              value={row.prize15Text}
                              onChange={(e) => updateRow(row.id, 'prize15Text', e.target.value)}
                              style={{
                                width: '100%',
                                padding: '0.52rem 0.6rem',
                                borderRadius: '0.5rem',
                                border: '1px solid #eab308',
                                backgroundColor: '#09060d',
                                color: '#fde047',
                                fontSize: '0.82rem',
                                fontWeight: 800,
                                boxSizing: 'border-box',
                              }}
                            />
                          </div>
                        </div>
                      )}
                      <textarea
                        rows={2}
                        placeholder={`Cole ou digite as ${reqCount} dezenas (ex: 010203... ou 01 02 03...)`}
                        value={row.numbersText}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const onlyDigits = raw.replace(/\D/g, '');
                          const shouldFormat =
                            /[\n\r,;.\-/|]/.test(raw) ||
                            (!/\s/.test(raw.trim()) && onlyDigits.length >= 4);
                          const formatted = shouldFormat
                            ? (onlyDigits.match(/.{1,2}/g) || []).join(' ')
                            : raw;
                          updateRow(row.id, 'numbersText', formatted);
                        }}
                        style={{
                          width: '100%',
                          padding: '0.6rem',
                          borderRadius: '0.5rem',
                          border: '1px solid #3b1747',
                          backgroundColor: '#09060d',
                          color: '#fff',
                          fontFamily: 'monospace',
                          fontSize: '0.88rem',
                          letterSpacing: '0.04em',
                          whiteSpace: 'normal',
                          boxSizing: 'border-box',
                        }}
                      />
                      {count > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.15rem' }}>
                          {parseSmartNumbers(row.numbersText, manualModality).map((num) => (
                            <span
                              key={num}
                              style={{
                                padding: '0.2rem 0.45rem',
                                borderRadius: '0.35rem',
                                backgroundColor: manualModality === 'lotomania' ? '#ea580c' : '#930089',
                                color: '#ffffff',
                                fontSize: '0.75rem',
                                fontWeight: 800,
                                fontFamily: 'monospace',
                              }}
                            >
                              {pad2(num)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <button type="button" onClick={addRow} style={{ width: '100%', padding: '0.8rem', backgroundColor: '#1d1129', color: '#f0abfc', border: '1px dashed #930089', borderRadius: '0.75rem', fontWeight: 'bold' }}>
                  ➕ Adicionar outro concurso
                </button>
                <button type="submit" disabled={importing} style={{ width: '100%', padding: '0.9rem', backgroundColor: manualModality === 'lotomania' ? '#ea580c' : '#16a34a', color: '#fff', border: 'none', borderRadius: '0.75rem', fontWeight: 'bold' }}>
                  {importing ? 'Gravando...' : `💾 Salvar ${rows.length} Concurso(s) (${manualModality === 'lotomania' ? 'Lotomania' : 'Lotofácil'})`}
                </button>
              </form>
            </>
          )}

          {/* MENU DE GAVETA CLICÁVEL COM AURA CORRESPONDENTE (LOTOFÁCIL | LOTOMANIA) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginTop: '0.25rem' }}>
            <button
              type="button"
              onClick={() => setOpenDrawer((prev) => (prev === 'lotofacil' ? null : 'lotofacil'))}
              style={{
                padding: '0.85rem 0.6rem',
                borderRadius: '0.85rem',
                border: openDrawer === 'lotofacil' ? '2px solid #930089' : '1.5px solid #c084fc',
                backgroundColor: openDrawer === 'lotofacil' ? '#faf5ff' : '#ffffff',
                boxShadow:
                  openDrawer === 'lotofacil'
                    ? '0 0 18px rgba(147, 0, 137, 0.45), inset 0 0 8px rgba(147, 0, 137, 0.15)'
                    : '0 0 10px rgba(147, 0, 137, 0.2)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.2rem',
              }}
            >
              <span style={{ fontSize: '0.92rem', fontWeight: 900, letterSpacing: '0.04em', color: '#6b21a8', textShadow: '0 0 10px rgba(147, 0, 137, 0.35)' }}>
                LOTOFÁCIL
              </span>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#581c87' }}>
                {draws.length} conc. • {openDrawer === 'lotofacil' ? '▲ Recolher' : '▼ Abrir'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setOpenDrawer((prev) => (prev === 'lotomania' ? null : 'lotomania'))}
              style={{
                padding: '0.85rem 0.6rem',
                borderRadius: '0.85rem',
                border: openDrawer === 'lotomania' ? '2px solid #ea580c' : '1.5px solid #fdba74',
                backgroundColor: openDrawer === 'lotomania' ? '#fff7ed' : '#ffffff',
                boxShadow:
                  openDrawer === 'lotomania'
                    ? '0 0 18px rgba(234, 88, 12, 0.45), inset 0 0 8px rgba(234, 88, 12, 0.15)'
                    : '0 0 10px rgba(234, 88, 12, 0.2)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.2rem',
              }}
            >
              <span style={{ fontSize: '0.92rem', fontWeight: 900, letterSpacing: '0.04em', color: '#c2410c', textShadow: '0 0 10px rgba(234, 88, 12, 0.35)' }}>
                LOTOMANIA
              </span>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#9a3412' }}>
                {lmTotalItems} conc. • {openDrawer === 'lotomania' ? '▲ Recolher' : '▼ Abrir'}
              </span>
            </button>
          </div>

          {openDrawer === 'lotofacil' && (() => {
            const pageSize = 10;
            const lfTotalPages = Math.max(1, Math.ceil(draws.length / pageSize));
            const safeLfPage = Math.min(lfPage, lfTotalPages);
            const slicedLf = draws.slice((safeLfPage - 1) * pageSize, safeLfPage * pageSize);

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {slicedLf.map((d) => (
                  <div key={d.contest_number} style={{ padding: '0.8rem', borderRadius: '0.65rem', backgroundColor: '#120d18', border: '1.5px solid #c084fc', fontSize: '0.8rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <strong style={{ color: '#6b21a8' }}>Concurso #{d.contest_number}</strong>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span style={{ color: '#52525b', fontSize: '0.72rem' }}>{d.odd_count}I/{d.even_count}P • Soma {d.sum_total}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyDraw(d.contest_number, d.numbers)}
                          style={{ padding: '0.15rem 0.42rem', borderRadius: '0.3rem', border: '1px solid #c084fc', backgroundColor: '#faf5ff', color: '#6b21a8', fontSize: '0.66rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          {copiedContest === d.contest_number ? '✅' : '📋'}
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteDraw('lotofacil', d.contest_number)}
                            title="Excluir concurso"
                            style={{ padding: '0.15rem 0.42rem', borderRadius: '0.3rem', border: '1px solid #fca5a5', backgroundColor: '#fee2e2', color: '#b91c1c', fontSize: '0.66rem', fontWeight: 900, cursor: 'pointer' }}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                    <div style={{ color: '#18181b', fontWeight: 800, fontFamily: 'monospace' }}>{d.numbers.map(pad2).join(' ')}</div>
                  </div>
                ))}

                {lfTotalPages > 1 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '4px', marginTop: '4px' }}>
                    {Array.from({ length: lfTotalPages }, (_, i) => i + 1).map((pNum) => (
                      <button
                        key={pNum}
                        type="button"
                        onClick={() => setLfPage(pNum)}
                        style={{
                          minWidth: '26px',
                          height: '26px',
                          padding: '0 6px',
                          borderRadius: '6px',
                          border: pNum === safeLfPage ? '1.5px solid #930089' : '1px solid #d8b4fe',
                          backgroundColor: pNum === safeLfPage ? '#930089' : '#ffffff',
                          color: pNum === safeLfPage ? '#ffffff' : '#6b21a8',
                          fontSize: '11px',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {pNum}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {openDrawer === 'lotomania' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              {lmLoading ? (
                <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.8rem' }}>
                  ⏳ Carregando concursos da Lotomania...
                </div>
              ) : lmDraws.length === 0 ? (
                <div style={{ padding: '1rem', borderRadius: '0.65rem', backgroundColor: '#fff7ed', border: '1px solid #fdba74', textAlign: 'center', fontSize: '0.8rem', color: '#9a3412' }}>
                  Nenhum concurso da Lotomania gravado ainda. Use o formulário acima (selecionando 🟠 Lotomania) ou a busca automática.
                </div>
              ) : (
                <>
                  {lmDraws.map((d) => (
                    <div key={d.contest_number} style={{ padding: '0.8rem', borderRadius: '0.65rem', backgroundColor: '#fff7ed', border: '1.5px solid #fb923c', fontSize: '0.8rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <strong style={{ color: '#c2410c' }}>Concurso #{d.contest_number}</strong>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{ color: '#7c2d12', fontSize: '0.72rem' }}>{d.draw_date || ''}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyDraw(d.contest_number, d.numbers)}
                            style={{ padding: '0.15rem 0.42rem', borderRadius: '0.3rem', border: '1px solid #fb923c', backgroundColor: '#ffffff', color: '#c2410c', fontSize: '0.66rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            {copiedContest === d.contest_number ? '✅' : '📋'}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteDraw('lotomania', d.contest_number)}
                              title="Excluir concurso"
                              style={{ padding: '0.15rem 0.42rem', borderRadius: '0.3rem', border: '1px solid #fca5a5', backgroundColor: '#fee2e2', color: '#b91c1c', fontSize: '0.66rem', fontWeight: 900, cursor: 'pointer' }}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                      <div style={{ color: '#18181b', fontWeight: 800, fontFamily: 'monospace', lineHeight: 1.5 }}>
                        {d.numbers.map(pad2).join(' ')}
                      </div>
                    </div>
                  ))}

                  {lmTotalPages > 1 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '4px', marginTop: '4px' }}>
                      {Array.from({ length: lmTotalPages }, (_, i) => i + 1).map((pNum) => (
                        <button
                          key={pNum}
                          type="button"
                          onClick={() => setLmPage(pNum)}
                          style={{
                            minWidth: '26px',
                            height: '26px',
                            padding: '0 6px',
                            borderRadius: '6px',
                            border: pNum === lmPage ? '1.5px solid #ea580c' : '1px solid #fdba74',
                            backgroundColor: pNum === lmPage ? '#ea580c' : '#ffffff',
                            color: pNum === lmPage ? '#ffffff' : '#c2410c',
                            fontSize: '11px',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {pNum}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
