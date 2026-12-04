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
  const [rows, setRows] = useState<DrawRow[]>([{ id: 1, contest: '', numbersText: '' }]);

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
    setRows((prev) => [...prev, { id: Date.now(), contest: nextContestNum, numbersText: '' }]);
  }

  function removeRow(id: number) {
    setRows((prev) =>
      prev.length > 1
        ? prev.filter((r) => r.id !== id)
        : [{ id: Date.now(), contest: '', numbersText: '' }]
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

  function updateRow(id: number, field: 'contest' | 'numbersText', value: string) {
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
          prize_14_value: 0,
          prize_15_value: 0,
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
      setRows([{ id: Date.now(), contest: '', numbersText: '' }]);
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
