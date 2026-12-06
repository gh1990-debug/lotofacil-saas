'use client';

import { useEffect, useRef, useState } from 'react';
import { FastVolanteModal } from './FastVolanteModal';
import { CaixaAutoFillModal } from './CaixaAutoFillModal';

interface LotomaniaDetailedTicket {
  index: number;
  numbers: number[];
  tag: string;
  isMirror: boolean;
  isEiShield?: boolean;
  sum: number;
  evens: number;
}

interface LotomaniaPanelProps {
  userId: string;
  isProOrAdmin: boolean;
  manualMirrorUnlocked?: boolean;
  bolaoUnlocked?: boolean;
  maxTicketsPerClick?: number;
  onOpenPlanModal: () => void;
  onSaveTicketsToLedger?: (tickets: number[][], targetContest: number) => Promise<string | void>;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getScenarioStyle(rawRegime: string): {
  title: string;
  desc: string;
  bg: string;
  border: string;
  color: string;
} {
  const r = String(rawRegime || '').toUpperCase();
  if (r.includes('SUPERNOVA')) {
    return {
      title: '🔥 SUPERNOVA-JACKPOT',
      desc: 'Máxima convergência térmica detectada! Cenário ideal para ataque completo com Aposta Espelho.',
      bg: '#fff7ed',
      border: '#ea580c',
      color: '#9a3412',
    };
  }
  if (r.includes('CLUSTER')) {
    return {
      title: '⚡ CLUSTER-CONCENTRADO',
      desc: 'Forte agrupamento na Malha Fina 2×5. Cenário recomendado para entrada agressiva.',
      bg: '#fefce8',
      border: '#eab308',
      color: '#854d0e',
    };
  }
  if (r.includes('TRANSI')) {
    return {
      title: '⚖️ TRANSIÇÃO-TÉRMICA',
      desc: 'Ciclo em mudança de padrão. Entrada moderada recomendada com gestão equilibrada.',
      bg: '#eff6ff',
      border: '#3b82f6',
      color: '#1e40af',
    };
  }
  return {
    title: '🛡️ ALTA-VOLATILIDADE',
    desc: 'Dispersão elevada no volante. Recomendado cautela ou defesa com Aposta Espelho.',
    bg: '#fef2f2',
    border: '#ef4444',
    color: '#991b1b',
  };
}

export function LotomaniaPanel({
  userId,
  isProOrAdmin,
  manualMirrorUnlocked = false,
  bolaoUnlocked = false,
  maxTicketsPerClick = 25,
  onOpenPlanModal,
  onSaveTicketsToLedger,
}: LotomaniaPanelProps) {
  const [bankrollMode, setBankrollMode] = useState<'DYNAMIC_124' | 'FIXED_10' | 'CONSERVATIVE_5STAR'>('DYNAMIC_124');
  const [ticketCount, setTicketCount] = useState<number>(6);
  const [ticketCountText, setTicketCountText] = useState<string>('6');
  const [includeMirrorBet, setIncludeMirrorBet] = useState<boolean>(false);
  const [useMirrorShieldEi, setUseMirrorShieldEi] = useState<boolean>(false);
  const [diversifyBolao, setDiversifyBolao] = useState<boolean>(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [clickEpoch, setClickEpoch] = useState(0);

  const [targetContest, setTargetContest] = useState<number>(0);
  const [stars, setStars] = useState<number>(3);
  const [regime, setRegime] = useState<string>('TRANSIÇÃO-TÉRMICA');
  const [recommendation, setRecommendation] = useState<string>('JOGAR_AGORA');
  const [estimatedCost, setEstimatedCost] = useState<number>(0);
  const [eiNumbers, setEiNumbers] = useState<number[]>([]);
  const [tickets, setTickets] = useState<number[][]>([]);
  const [detailedTickets, setDetailedTickets] = useState<LotomaniaDetailedTicket[]>([]);
  const [copiedAll, setCopiedAll] = useState(false);
  const [showFastVolante, setShowFastVolante] = useState(false);
  const [showCaixaModal, setShowCaixaModal] = useState(false);
  const [savingLedger, setSavingLedger] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState('');
  const resultsAnchorRef = useRef<HTMLDivElement | null>(null);

  const safeMax = Math.max(1, maxTicketsPerClick);
  const isEiOptionalRange = ticketCount >= 6 && ticketCount < 15;
  const isEiAutoRange = ticketCount >= 15;
  const eiActiveForBatch =
    isEiAutoRange || (isEiOptionalRange && manualMirrorUnlocked && useMirrorShieldEi);
  const eiProtectedCount = eiActiveForBatch ? Math.max(1, Math.floor(ticketCount * 0.25)) : 0;

  useEffect(() => {
    fetch('/api/engine/generate', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.regime) {
          setRegime(String(d.regime));
          setStars(Number(d.stars || 3));
          if (d.targetContestNumber) setTargetContest(Number(d.targetContestNumber));
        }
      })
      .catch(() => {});
  }, []);

  async function handleGenerateLotomania() {
    if (!isProOrAdmin) {
      onOpenPlanModal();
      return;
    }
    const validCount = Math.max(1, Math.min(safeMax, Number(ticketCountText) || ticketCount || 1));
    setTicketCount(validCount);
    setTicketCountText(String(validCount));

    const sendEi =
      validCount >= 15 ||
      (validCount >= 6 && validCount < 15 && manualMirrorUnlocked && useMirrorShieldEi);

    setLoading(true);
    setErrorMsg('');
    setSavedFeedback('');
    try {
      const nextEpoch = clickEpoch + 1;
      setClickEpoch(nextEpoch);

      const res = await fetch('/api/engine/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          modality: 'lotomania',
          bankrollMode,
          ticketCount: validCount,
          includeMirrorBet,
          useMirrorShieldEi: sendEi,
          diversifyBolao: bolaoUnlocked && diversifyBolao,
          variationSeed: nextEpoch,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Erro ao gerar jogos da Lotomania.');
      }
      setTargetContest(Number(data.targetContestNumber || 0));
      setStars(Number(data.stars || 3));
      setRegime(String(data.regime || 'TRANSIÇÃO-TÉRMICA'));
      setRecommendation(String(data.recommendation || 'JOGAR_AGORA'));
      setEstimatedCost(Number(data.estimatedCostBRL || 0));
      setEiNumbers(Array.isArray(data.eiNumbers) ? data.eiNumbers : []);
      setTickets(data.tickets || []);
      setDetailedTickets(data.detailedTickets || []);
      setTimeout(() => {
        resultsAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha na geração Lotomania.');
    } finally {
      setLoading(false);
    }
  }

  function handleCopyAll() {
    if (tickets.length === 0) return;
    const text = tickets
      .map((t, i) => `Jogo ${pad2(i + 1)}: ${t.map(pad2).join(' ')}`)
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2500);
  }

  function handleDownloadTxt() {
    if (tickets.length === 0) return;
    const content = tickets.map((t) => t.map(pad2).join(' ')).join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lotomania_conc_${targetContest}_${tickets.length}jogos.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleDownloadCsv() {
    if (tickets.length === 0) return;
    const header = 'Cartao;Dezenas\n';
    const rows = tickets.map((t, i) => `${i + 1};${t.map(pad2).join(' ')}`).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lotomania_conc_${targetContest}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

    function handleShareWhatsapp() {
    if (tickets.length === 0) return;
    const lines = tickets
      .map((t, i) => `*Cartão ${pad2(i + 1)}:* ${t.map(pad2).join(' ')}`)
      .join('\n');
    const rawMsg = `🟠 *LOTOMANIA ENGINE v1.8* • Concurso #${targetContest} (${tickets.length} cartões)\nCenário: ${regime}\n\n${lines}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(rawMsg).catch(() => {});
    }
    const encoded = encodeURIComponent(rawMsg);
    const waShareUrl =
      encoded.length <= 6500
        ? ['https://wa.me', '?text=', encoded].join('')
        : 'https://wa.me';
    window.open(waShareUrl, '_blank');
  }
  const scenarioInfo = getScenarioStyle(regime);
  const previewTotalCards = includeMirrorBet ? ticketCount * 2 : ticketCount;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div
        style={{
          padding: '0.95rem',
          borderRadius: '0.85rem',
          backgroundColor: '#fff7ed',
          border: '1.5px solid #fb923c',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
          <span
            style={{
              padding: '0.2rem 0.6rem',
              borderRadius: '999px',
              backgroundColor: '#7c2d12',
              color: '#fed7aa',
              fontSize: '0.68rem',
              fontWeight: 900,
            }}
          >
            LOTOMANIA ENGINE V1.8 • {'⭐'.repeat(Math.max(1, Math.min(5, stars)))}
          </span>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#c2410c' }}>
            {targetContest > 0 ? `Alvo #${targetContest} • ` : ''}50 dez. / cartão
          </span>
        </div>

        <div
          style={{
            padding: '0.55rem 0.7rem',
            borderRadius: '0.6rem',
            backgroundColor: scenarioInfo.bg,
            border: `1.5px solid ${scenarioInfo.border}`,
          }}
        >
          <span style={{ display: 'block', fontSize: '0.64rem', fontWeight: 800, color: '#7c2d12', letterSpacing: '0.04em' }}>
            CENÁRIO ATUANTE NO SISTEMA:
          </span>
          <strong style={{ display: 'block', fontSize: '1.05rem', color: scenarioInfo.color, fontWeight: 900, marginTop: '0.1rem' }}>
            {scenarioInfo.title}
          </strong>
          <span style={{ display: 'block', fontSize: '0.74rem', color: '#431407', marginTop: '0.2rem', lineHeight: 1.4 }}>
            {scenarioInfo.desc}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#9a3412' }}>
            ⚙️ Estratégia & Gestão de Banca:
          </label>
          <select
            value={bankrollMode}
            onChange={(e) =>
              setBankrollMode(
                e.target.value as 'DYNAMIC_124' | 'FIXED_10' | 'CONSERVATIVE_5STAR'
              )
            }
            style={{
              width: '100%',
              padding: '0.6rem 0.75rem',
              borderRadius: '0.6rem',
              border: '1.5px solid #ea580c',
              backgroundColor: '#ffffff',
              color: '#7c2d12',
              fontSize: '0.82rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <option value="DYNAMIC_124">⚡ Escalonamento Dinâmico 1-2-4</option>
            <option value="FIXED_10">🛡️ Conservador Fixo (Banca Protegida)</option>
            <option value="CONSERVATIVE_5STAR">🔥 Somente Cenário Forte (4★–5★)</option>
          </select>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1.25fr',
            gap: '0.55rem',
            alignItems: 'center',
            padding: '0.6rem 0.7rem',
            borderRadius: '0.65rem',
            backgroundColor: '#ffffff',
            border: '1.5px solid #fdba74',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <label style={{ fontSize: '0.7rem', fontWeight: 800, color: '#9a3412' }}>
              Bilhetes (Máx {safeMax}):
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={ticketCountText}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '');
                setTicketCountText(digits);
                if (digits !== '') {
                  setTicketCount(Math.max(1, Math.min(safeMax, Number(digits))));
                }
              }}
              onBlur={() => {
                const valid = Math.max(1, Math.min(safeMax, Number(ticketCountText) || 1));
                setTicketCount(valid);
                setTicketCountText(String(valid));
              }}
              style={{
                width: '100%',
                padding: '0.42rem',
                borderRadius: '0.45rem',
                border: '1.5px solid #ea580c',
                backgroundColor: '#fff7ed',
                color: '#7c2d12',
                textAlign: 'center',
                fontSize: '0.92rem',
                fontWeight: 900,
                boxSizing: 'border-box',
              }}
            />
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.45rem',
              padding: '0.5rem 0.6rem',
              borderRadius: '0.55rem',
              backgroundColor: includeMirrorBet ? '#dbeafe' : '#f8fafc',
              border: includeMirrorBet ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
              cursor: 'pointer',
              height: '100%',
              boxSizing: 'border-box',
            }}
          >
            <div>
              <strong style={{ display: 'block', fontSize: '0.76rem', color: includeMirrorBet ? '#1d4ed8' : '#334155', fontWeight: 900 }}>
                🪞 Aposta Espelho
              </strong>
              <span style={{ display: 'block', fontSize: '0.64rem', color: '#475569', lineHeight: 1.25 }}>
                {includeMirrorBet
                  ? `Ativo (${ticketCount} + ${ticketCount} = ${previewTotalCards} cartões)`
                  : 'Gera +1 cartão com as 50 dez. ausentes'}
              </span>
            </div>
            <input
              type="checkbox"
              checked={includeMirrorBet}
              onChange={(e) => setIncludeMirrorBet(e.target.checked)}
              style={{ width: '1.15rem', height: '1.15rem', accentColor: '#2563eb', flexShrink: 0 }}
            />
          </label>
        </div>

        {isEiOptionalRange && (
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.55rem 0.65rem',
              borderRadius: '0.55rem',
              backgroundColor: eiActiveForBatch ? '#e0f2fe' : '#ffffff',
              border: eiActiveForBatch ? '1.5px solid #0284c7' : '1px solid #fdba74',
              fontSize: '0.74rem',
              cursor: manualMirrorUnlocked ? 'pointer' : 'not-allowed',
            }}
          >
            <div>
              <strong style={{ color: '#0369a1', display: 'block' }}>
                {manualMirrorUnlocked
                  ? '🛡️ Ativar Escudo Espelho Invertido (ei) neste lote'
                  : '🔒 Escudo Espelho Invertido (ei) — Trimestral+'}
              </strong>
              <span style={{ color: '#431407', fontSize: '0.67rem' }}>
                Opcional de 6 a 14 bilhetes (blinda {Math.max(1, Math.floor(ticketCount * 0.25))} cartão(ões) finais contra zebras; automático em ≥ 15).
              </span>
            </div>
            <input
              type="checkbox"
              checked={manualMirrorUnlocked && useMirrorShieldEi}
              onChange={(e) => {
                if (!manualMirrorUnlocked) {
                  onOpenPlanModal();
                  return;
                }
                setUseMirrorShieldEi(e.target.checked);
              }}
              style={{ width: '1.15rem', height: '1.15rem', accentColor: '#0284c7', flexShrink: 0, marginLeft: '0.5rem' }}
            />
          </label>
        )}

        {isEiAutoRange && (
          <div
            style={{
              padding: '0.55rem 0.65rem',
              borderRadius: '0.55rem',
              backgroundColor: '#e0f2fe',
              border: '1px solid #38bdf8',
              fontSize: '0.72rem',
              color: '#0369a1',
              fontWeight: 800,
            }}
          >
            🛡️ Escudo Espelho Invertido (ei): ATIVO AUTOMÁTICO ({eiProtectedCount} cartões blindados)
          </div>
        )}

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.52rem 0.65rem',
            borderRadius: '0.55rem',
            backgroundColor: bolaoUnlocked && diversifyBolao ? '#fef3c7' : '#ffffff',
            border: bolaoUnlocked && diversifyBolao ? '1.5px solid #f59e0b' : '1px solid #fdba74',
            fontSize: '0.73rem',
            cursor: bolaoUnlocked ? 'pointer' : 'not-allowed',
          }}
        >
          <div>
            <strong style={{ color: '#9a3412', display: 'block' }}>
              {bolaoUnlocked ? '🤝 Diversificar Lote (Bolão)' : '🔒 Diversificar Lote (Bolão) — Trimestral+'}
            </strong>
            <span style={{ color: '#431407', fontSize: '0.66rem' }}>
              Abre a Malha Fina para 78 dezenas e reduz sobreposição para múltiplos grupos.
            </span>
          </div>
          <input
            type="checkbox"
            checked={bolaoUnlocked && diversifyBolao}
            onChange={(e) => {
              if (!bolaoUnlocked) {
                onOpenPlanModal();
                return;
              }
              setDiversifyBolao(e.target.checked);
            }}
            style={{ width: '1.15rem', height: '1.15rem', accentColor: '#ea580c', flexShrink: 0, marginLeft: '0.5rem' }}
          />
        </label>

        <button
          type="button"
          disabled={loading}
          onClick={handleGenerateLotomania}
          style={{
            width: '100%',
            padding: '0.85rem',
            borderRadius: '0.75rem',
            border: 'none',
            borderBottom: '4px solid #9a3412',
            background: 'linear-gradient(135deg, #ea580c 0%, #c2410c 100%)',
            color: '#ffffff',
            fontSize: '0.92rem',
            fontWeight: 900,
            cursor: loading ? 'not-allowed' : 'pointer',
          }}
        >
          {loading
            ? '⚙️ Gerando Bilhetes Lotomania...'
            : isProOrAdmin
            ? `🔥 Gerar ${previewTotalCards} Bilhete(s) Lotomania`
            : '🔒 Liberar Lotomania v1.8 (Plano Mensal+)'}
        </button>

        {errorMsg && (
          <div style={{ padding: '0.65rem', borderRadius: '0.5rem', backgroundColor: '#fee2e2', border: '1px solid #ef4444', color: '#b91c1c', fontSize: '0.78rem', fontWeight: 700 }}>
            ❌ {errorMsg}
          </div>
        )}
      </div>
      {tickets.length > 0 && (
     <div
       ref={resultsAnchorRef}
       style={{
         scrollMarginTop: '4.5rem',
         padding: '0.85rem',
            borderRadius: '0.85rem',
            backgroundColor: '#ffffff',
            border: '1.5px solid #fdba74',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
            <strong style={{ fontSize: '0.84rem', color: '#c2410c' }}>
              📥 Exportar / Marcar ({tickets.length} bilhetes • R$ {estimatedCost.toFixed(2).replace('.', ',')})
            </strong>
            <span
              style={{
                padding: '0.16rem 0.5rem',
                borderRadius: '999px',
                backgroundColor: recommendation === 'POUPAR_BANCA' ? '#fef3c7' : '#dcfce7',
                color: recommendation === 'POUPAR_BANCA' ? '#92400e' : '#15803d',
                fontSize: '0.68rem',
                fontWeight: 800,
              }}
            >
              {recommendation === 'POUPAR_BANCA' ? '⚠️ Cautela de Banca' : '✅ Cenário Favorável'}
            </span>
          </div>

          {eiNumbers.length > 0 && detailedTickets.some((c) => c.isEiShield) && (
            <div style={{ fontSize: '0.72rem', color: '#0369a1', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '0.45rem', padding: '0.35rem 0.55rem', fontWeight: 700 }}>
              🛡️ <strong>Termo (ei) ativo:</strong> {eiNumbers.map(pad2).join(' - ')}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
            <button
              type="button"
              onClick={() => setShowCaixaModal(true)}
              style={{
                padding: '0.6rem 0.65rem',
                borderRadius: '0.55rem',
                border: 'none',
                backgroundColor: '#0f172a',
                color: '#38bdf8',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🌐 Enviar Loterias Caixa
            </button>

            <button
              type="button"
              onClick={() => setShowFastVolante(true)}
              style={{
                padding: '0.6rem 0.65rem',
                borderRadius: '0.55rem',
                border: 'none',
                backgroundColor: '#c2410c',
                color: '#ffffff',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🎯 Volante Rápido
            </button>
          </div>

          {onSaveTicketsToLedger && (
            <button
              type="button"
              disabled={savingLedger}
              onClick={async () => {
                setSavingLedger(true);
                setSavedFeedback('');
                setErrorMsg('');
                try {
                  const msg = await onSaveTicketsToLedger(tickets, targetContest);
                  if (msg) setSavedFeedback(msg);
                } catch (err: unknown) {
                  setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar no Controle de Banca.');
                } finally {
                  setSavingLedger(false);
                }
              }}
              style={{
                width: '100%',
                padding: '0.65rem',
                borderRadius: '0.55rem',
                border: 'none',
                backgroundColor: '#16a34a',
                color: '#ffffff',
                fontSize: '0.82rem',
                fontWeight: 900,
                cursor: savingLedger ? 'not-allowed' : 'pointer',
              }}
            >
              {savingLedger ? 'Salvando...' : '💾 Salvar em Banca'}
            </button>
          )}

          {savedFeedback && (
            <div style={{ textAlign: 'center', fontSize: '0.8rem', color: '#15803d', fontWeight: 800, padding: '0.2rem 0' }}>
              {savedFeedback}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
            <button
              type="button"
              onClick={handleCopyAll}
              style={{ padding: '0.45rem 0.2rem', borderRadius: '0.45rem', border: '1px solid #fdba74', backgroundColor: '#fff7ed', color: '#9a3412', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
            >
              {copiedAll ? '✅ Copiado' : '📋 Copiar'}
            </button>
            <button
              type="button"
              onClick={handleShareWhatsapp}
              style={{ padding: '0.45rem 0.2rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
            >
              📲 WhatsApp
            </button>
            <button
              type="button"
              onClick={handleDownloadTxt}
              style={{ padding: '0.45rem 0.2rem', borderRadius: '0.45rem', border: '1px solid #fdba74', backgroundColor: '#fff7ed', color: '#9a3412', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
            >
              📄 .TXT
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              style={{ padding: '0.45rem 0.2rem', borderRadius: '0.45rem', border: '1px solid #fdba74', backgroundColor: '#fff7ed', color: '#9a3412', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
            >
              📊 .CSV
            </button>
          </div>
        </div>
      )}

      {detailedTickets.map((card) => (
        <div
          key={card.index}
          style={{
            padding: '0.85rem',
            borderRadius: '0.85rem',
            backgroundColor: card.isMirror ? '#eff6ff' : card.isEiShield ? '#f0f9ff' : '#fff7ed',
            border: card.isMirror
              ? '2px solid #2563eb'
              : card.isEiShield
              ? '2px solid #0284c7'
              : '1.5px solid #fb923c',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
            boxShadow: '0 2px 8px rgba(234, 88, 12, 0.08)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <strong
              style={{
                fontSize: '0.9rem',
                color: card.isMirror ? '#1d4ed8' : card.isEiShield ? '#0369a1' : '#c2410c',
                fontWeight: 900,
              }}
            >
              {card.isMirror
                ? `🪞 Cartão ${pad2(card.index)} • APOSTA ESPELHO`
                : card.isEiShield
                ? `🛡️ Cartão ${pad2(card.index)} • ESCUDO (ei)`
                : `🟠 Cartão ${pad2(card.index)}`}
            </strong>
            <span
              style={{
                padding: '0.18rem 0.55rem',
                borderRadius: '999px',
                backgroundColor: card.isMirror ? '#1d4ed8' : card.isEiShield ? '#0284c7' : '#ea580c',
                color: '#ffffff',
                fontSize: '0.66rem',
                fontWeight: 900,
                letterSpacing: '0.03em',
              }}
            >
              {card.tag}
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(10, 1fr)',
              gap: '0.26rem',
            }}
          >
            {card.numbers.map((num) => (
              <span
                key={num}
                style={{
                  padding: '0.26rem 0',
                  borderRadius: '0.35rem',
                  backgroundColor: '#ffffff',
                  border: card.isMirror
                    ? '1px solid #93c5fd'
                    : card.isEiShield
                    ? '1px solid #7dd3fc'
                    : '1px solid #fdba74',
                  color: card.isMirror ? '#1e3a8a' : card.isEiShield ? '#075985' : '#9a3412',
                  fontSize: '0.74rem',
                  fontWeight: 900,
                  fontFamily: 'monospace',
                  textAlign: 'center',
                }}
              >
                {pad2(num)}
              </span>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', color: '#7c2d12', fontWeight: 700, paddingTop: '0.25rem', borderTop: '1px solid #fed7aa' }}>
            <span>Soma: <strong>{card.sum}</strong></span>
            <span><strong>{card.evens}P</strong> / <strong>{50 - card.evens}I</strong></span>
            <span>50 dezenas</span>
          </div>
        </div>
      ))}

      {showFastVolante && (
        <FastVolanteModal
          isOpen={showFastVolante}
          onClose={() => setShowFastVolante(false)}
          modality="lotomania"
          contestNumber={targetContest}
          tickets={tickets}
          mirrorIndices={detailedTickets
            .map((c, idx) => (c.isMirror || c.isEiShield ? idx : -1))
            .filter((idx) => idx >= 0)}
        />
      )}

      {showCaixaModal && (
        <CaixaAutoFillModal
          isOpen={showCaixaModal}
          onClose={() => setShowCaixaModal(false)}
          modality="lotomania"
          tickets={tickets}
        />
      )}
    </div>
  );
}
