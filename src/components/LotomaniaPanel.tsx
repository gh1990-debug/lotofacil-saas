'use client';

import { useState } from 'react';
import { FastVolanteModal } from './FastVolanteModal';
import { CaixaAutoFillModal } from './CaixaAutoFillModal';

interface LotomaniaDetailedTicket {
  index: number;
  numbers: number[];
  tag: string;
  isMirror: boolean;
  sum: number;
  evens: number;
}

interface LotomaniaPanelProps {
  userId: string;
  isProOrAdmin: boolean;
  onOpenPlanModal: () => void;
  onSaveTicketsToLedger?: (tickets: number[][], targetContest: number) => Promise<void>;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatRegimeLabel(rawRegime: string): {
  title: string;
  desc: string;
  bg: string;
  border: string;
  color: string;
} {
  const r = String(rawRegime || '').toUpperCase();
  if (r.includes('SUPERNOVA')) {
    return {
      title: '🔥 CENÁRIO: SUPERNOVA-JACKPOT (5★)',
      desc: 'Máxima convergência térmica detectada! Cenário ideal para ataque completo (12 a 16 cartões) + Espelho Vácuo.',
      bg: '#fff7ed',
      border: '#ea580c',
      color: '#9a3412',
    };
  }
  if (r.includes('CLUSTER')) {
    return {
      title: '⚡ CENÁRIO: CLUSTER-CONCENTRADO (4★)',
      desc: 'Forte agrupamento na Malha Fina 2×5. Cenário recomendado para entrada agressiva com Multi-Hipótese.',
      bg: '#fefce8',
      border: '#eab308',
      color: '#854d0e',
    };
  }
  if (r.includes('TRANSICAO')) {
    return {
      title: '⚖️ CENÁRIO: TRANSIÇÃO-TÉRMICA (3★)',
      desc: 'Ciclo em mudança de padrão. Entrada moderada recomendada com foco em equilíbrio par/ímpar.',
      bg: '#eff6ff',
      border: '#3b82f6',
      color: '#1e40af',
    };
  }
  return {
    title: '🛡️ CENÁRIO: ALTA-VOLATILIDADE / DEFESA (1–2★)',
    desc: 'Dispersão elevada no volante. No modo Dinâmico 1-2-4 o motor reduz a exposição para proteger sua banca.',
    bg: '#fef2f2',
    border: '#ef4444',
    color: '#991b1b',
  };
}

export function LotomaniaPanel({
  userId,
  isProOrAdmin,
  onOpenPlanModal,
  onSaveTicketsToLedger,
}: LotomaniaPanelProps) {
  const [bankrollMode, setBankrollMode] = useState<'DYNAMIC_124' | 'FLAT_CONSERVATIVE' | 'ALL_IN_SUPERNOVA'>('DYNAMIC_124');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [clickEpoch, setClickEpoch] = useState(0);

  const [targetContest, setTargetContest] = useState<number>(0);
  const [stars, setStars] = useState<number>(0);
  const [regime, setRegime] = useState<string>('');
  const [recommendation, setRecommendation] = useState<string>('');
  const [estimatedCost, setEstimatedCost] = useState<number>(0);
  const [tickets, setTickets] = useState<number[][]>([]);
  const [detailedTickets, setDetailedTickets] = useState<LotomaniaDetailedTicket[]>([]);

  const [copiedAll, setCopiedAll] = useState(false);
  const [showFastVolante, setShowFastVolante] = useState(false);
  const [showCaixaModal, setShowCaixaModal] = useState(false);
  const [savingLedger, setSavingLedger] = useState(false);

  async function handleGenerateLotomania() {
    if (!isProOrAdmin) {
      onOpenPlanModal();
      return;
    }
    setLoading(true);
    setErrorMsg('');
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
          variationSeed: nextEpoch,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Erro ao gerar jogos da Lotomania.');
      }
      setTargetContest(Number(data.targetContestNumber || 0));
      setStars(Number(data.stars || 3));
      setRegime(String(data.regime || 'CLUSTER-CONCENTRADO'));
      setRecommendation(String(data.recommendation || 'PLAY'));
      setEstimatedCost(Number(data.estimatedCostBRL || 0));
      setTickets(data.tickets || []);
      setDetailedTickets(data.detailedTickets || []);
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
      .slice(0, 12)
      .map((t, i) => `*Cartão ${pad2(i + 1)}:* ${t.map(pad2).join(' ')}`)
      .join('\n');
    const msg = encodeURIComponent(
      `🟠 *LOTOMANIA ENGINE v1.8* • Concurso #${targetContest}\n${regime}\n\n${lines}`
    );
    window.open(`https://wa.me{msg}`, '_blank');
  }

  const regimeBadge = regime ? formatRegimeLabel(regime) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* PAINEL DE CONTROLE LOTOMANIA */}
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
            LOTOMANIA ENGINE V1.8 JACKPOT
          </span>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#c2410c' }}>
            50 dezenas / cartão
          </span>
        </div>

        <strong style={{ fontSize: '1.05rem', color: '#ea580c' }}>
          Malha Fina 2×5 + Espelho Vácuo
        </strong>

        <p style={{ margin: 0, fontSize: '0.78rem', color: '#431407', lineHeight: 1.45 }}>
          Motor auditado com <strong>Multi-Hipótese</strong> (Inércia + Reversão),{' '}
          <strong>Overdrive C(44,40)</strong> e proteção de <strong>Espelho 0 Ponto</strong>.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#9a3412' }}>
            ⚙️ Gestão de Banca & Escalonamento:
          </label>
          <select
            value={bankrollMode}
            onChange={(e) =>
              setBankrollMode(
                e.target.value as 'DYNAMIC_124' | 'FLAT_CONSERVATIVE' | 'ALL_IN_SUPERNOVA'
              )
            }
            style={{
              width: '100%',
              padding: '0.65rem 0.75rem',
              borderRadius: '0.6rem',
              border: '1.5px solid #ea580c',
              backgroundColor: '#ffffff',
              color: '#7c2d12',
              fontSize: '0.82rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <option value="DYNAMIC_124">⚡ Escalonamento Dinâmico 1-2-4 (Recomendado)</option>
            <option value="FLAT_CONSERVATIVE">🛡️ Conservador Fixo (Banca Protegida)</option>
            <option value="ALL_IN_SUPERNOVA">🔥 Overdrive Supernova (Ataque Máximo)</option>
          </select>
        </div>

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
            ? '⚙️ Processando Malha Fina 2×5...'
            : isProOrAdmin
            ? '🔥 Gerar Jogos Lotomania v1.8'
            : '🔒 Liberar Lotomania v1.8 (Plano Mensal+)'}
        </button>

        {errorMsg && (
          <div style={{ padding: '0.65rem', borderRadius: '0.5rem', backgroundColor: '#fee2e2', border: '1px solid #ef4444', color: '#b91c1c', fontSize: '0.78rem', fontWeight: 700 }}>
            ❌ {errorMsg}
          </div>
        )}
      </div>

      {/* CARD DE CENÁRIO / REGIME DETECTADO (BEM VISÍVEL) */}
      {tickets.length > 0 && regimeBadge && (
        <div
          style={{
            padding: '0.9rem',
            borderRadius: '0.85rem',
            backgroundColor: regimeBadge.bg,
            border: `2px solid ${regimeBadge.border}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
            textAlign: 'center',
          }}
        >
          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#7c2d12', letterSpacing: '0.04em' }}>
            CONCURSO ALVO #{targetContest} • INVESTIMENTO ESTIMADO: R$ {estimatedCost.toFixed(2).replace('.', ',')}
          </span>

          <div
            style={{
              padding: '0.4rem 0.65rem',
              borderRadius: '0.5rem',
              backgroundColor: '#ffffff',
              border: `1.5px solid ${regimeBadge.border}`,
              color: regimeBadge.color,
              fontSize: '0.88rem',
              fontWeight: 900,
            }}
          >
            {regimeBadge.title}
          </div>

          <div style={{ fontSize: '1.15rem', letterSpacing: '0.15rem' }}>
            {'⭐'.repeat(Math.max(1, Math.min(5, stars)))}
          </div>

          <span style={{ fontSize: '0.76rem', color: '#431407', fontWeight: 600, lineHeight: 1.4 }}>
            {regimeBadge.desc}
          </span>

          <div
            style={{
              alignSelf: 'center',
              marginTop: '0.15rem',
              padding: '0.35rem 0.85rem',
              borderRadius: '0.5rem',
              backgroundColor: recommendation === 'SKIP' ? '#991b1b' : '#14532d',
              color: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 900,
            }}
          >
            {recommendation === 'SKIP'
              ? `⚠️ CAUTELA RECOMENDADA (${tickets.length} jogos de defesa)`
              : `✅ ENTRADA AUTORIZADA (${tickets.length} jogos)`}
          </div>
        </div>
      )}

      {/* BARRA DE EXPORTAÇÃO / MARCAÇÃO */}
      {tickets.length > 0 && (
        <div
          style={{
            padding: '0.85rem',
            borderRadius: '0.85rem',
            backgroundColor: '#ffffff',
            border: '1.5px solid #fdba74',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <strong style={{ fontSize: '0.84rem', color: '#c2410c' }}>
            📥 Exportar / Marcar ({tickets.length} bilhetes)
          </strong>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            <button
              type="button"
              onClick={() => setShowCaixaModal(true)}
              style={{
                flex: 1,
                minWidth: '130px',
                padding: '0.55rem 0.65rem',
                borderRadius: '0.5rem',
                border: 'none',
                backgroundColor: '#0f172a',
                color: '#38bdf8',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🚀 Enviar CAIXA
            </button>

            <button
              type="button"
              onClick={() => setShowFastVolante(true)}
              style={{
                flex: 1,
                minWidth: '130px',
                padding: '0.55rem 0.65rem',
                borderRadius: '0.5rem',
                border: 'none',
                backgroundColor: '#c2410c',
                color: '#ffffff',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🎯 Volante Rápido
            </button>

            {onSaveTicketsToLedger && (
              <button
                type="button"
                disabled={savingLedger}
                onClick={async () => {
                  setSavingLedger(true);
                  try {
                    await onSaveTicketsToLedger(tickets, targetContest);
                  } finally {
                    setSavingLedger(false);
                  }
                }}
                style={{
                  flex: 1,
                  minWidth: '130px',
                  padding: '0.55rem 0.65rem',
                  borderRadius: '0.5rem',
                  border: 'none',
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {savingLedger ? 'Salvando...' : '💾 Salvar no Caixa'}
              </button>
            )}
          </div>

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
      {/* CARTÕES GERADOS NA PALETA OFICIAL CLARA DA LOTOMANIA (ALTO CONTRASTE) */}
      {detailedTickets.map((card) => (
        <div
          key={card.index}
          style={{
            padding: '0.85rem',
            borderRadius: '0.85rem',
            backgroundColor: card.isMirror ? '#eff6ff' : '#fff7ed',
            border: card.isMirror ? '2px solid #3b82f6' : '1.5px solid #fb923c',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
            boxShadow: '0 2px 8px rgba(234, 88, 12, 0.08)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '0.9rem', color: card.isMirror ? '#1d4ed8' : '#c2410c', fontWeight: 900 }}>
              🟠 Cartão {pad2(card.index)} {card.isMirror ? '• 🪞 ESPELHO VÁCUO' : ''}
            </strong>
            <span
              style={{
                padding: '0.18rem 0.55rem',
                borderRadius: '999px',
                backgroundColor: card.isMirror ? '#1d4ed8' : '#ea580c',
                color: '#ffffff',
                fontSize: '0.66rem',
                fontWeight: 900,
                letterSpacing: '0.03em',
              }}
            >
              {card.tag}
            </span>
          </div>

          {/* GRADE DE 50 DEZENAS COM FUNDO BRANCO E NÚMEROS LARANJA ESCURO SUPER NÍTIDOS */}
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
                  border: card.isMirror ? '1px solid #93c5fd' : '1px solid #fdba74',
                  color: card.isMirror ? '#1e3a8a' : '#9a3412',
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

      {/* MODAIS DE VOLANTE RÁPIDO E EXTENSÃO CAIXA */}
   {showFastVolante && (
     <FastVolanteModal
       isOpen={showFastVolante}
       onClose={() => setShowFastVolante(false)}
       modality="lotomania"
       contestNumber={targetContest}
       tickets={tickets}
       mirrorIndices={detailedTickets
         .map((c, idx) => (c.isMirror ? idx : -1))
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
