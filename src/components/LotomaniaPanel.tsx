'use client';

import { useEffect, useRef, useState } from 'react';
import { FastVolanteModal } from './FastVolanteModal';
import { CaixaAutoFillModal } from './CaixaAutoFillModal';
import { shareTicketsToWhatsApp } from '@/lib/share-whatsapp';

type EngineModeLM = 'DYNAMIC_124' | 'FIXED_10' | 'CONSERVATIVE_5STAR';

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
  supernovaUnlocked?: boolean;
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
      desc: 'Máxima convergência térmica detectada! Cenário ideal para ataque completo com Supernova e Aposta Espelho.',
      bg: '#fff7ed',
      border: '#ea580c',
      color: '#9a3412',
    };
  }
  if (r.includes('CLUSTER')) {
    return {
      title: '⚡ CLUSTER-CONCENTRADO',
      desc: 'Forte agrupamento na Malha Fina 2×5. Cenário favorável para entrada estruturada.',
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
    desc: 'Dispersão elevada no volante. Recomendado usar o motor Protegido ou defesa com Aposta Espelho.',
    bg: '#fef2f2',
    border: '#ef4444',
    color: '#991b1b',
  };
}

function getEngineHumanName(mode: EngineModeLM): string {
  if (mode === 'CONSERVATIVE_5STAR') return 'Supernova';
  if (mode === 'FIXED_10') return 'Protegido';
  return 'Dinâmico';
}

export function LotomaniaPanel({
  userId,
  isProOrAdmin,
  supernovaUnlocked = false,
  manualMirrorUnlocked = false,
  bolaoUnlocked = false,
  maxTicketsPerClick = 25,
  onOpenPlanModal,
  onSaveTicketsToLedger,
}: LotomaniaPanelProps) {
  const [bankrollMode, setBankrollMode] = useState<EngineModeLM>('DYNAMIC_124');
  const [ticketCount, setTicketCount] = useState<number>(6);
  const [ticketCountText, setTicketCountText] = useState<string>('6');
  const [includeMirrorBet, setIncludeMirrorBet] = useState<boolean>(false);
  const [useMirrorShieldEi, setUseMirrorShieldEi] = useState<boolean>(false);
  const [diversifyBolao, setDiversifyBolao] = useState<boolean>(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [supernovaAlert, setSupernovaAlert] = useState('');
  const [clickEpoch, setClickEpoch] = useState(0);

  const [targetContest, setTargetContest] = useState<number>(0);
  const [stars, setStars] = useState<number>(3);
  const [regime, setRegime] = useState<string>('TRANSIÇÃO-TÉRMICA');
  const [recommendedEngine, setRecommendedEngine] = useState<EngineModeLM>('DYNAMIC_124');
  const [recommendedTickets, setRecommendedTickets] = useState<number>(6);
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
          if (d.recommendedEngine) {
            setRecommendedEngine(d.recommendedEngine as EngineModeLM);
          }
          if (d.recommendedTickets) {
            setRecommendedTickets(Number(d.recommendedTickets));
          }
          if (d.targetContestNumber) setTargetContest(Number(d.targetContestNumber));
        }
      })
      .catch(() => {});
  }, []);

  function handleSelectSupernovaTab() {
    setErrorMsg('');
    if (!supernovaUnlocked) {
      setSupernovaAlert(
        '🔒 Motor Supernova exclusivo para assinantes do Trimestral Pro. Toque em Upgrade para liberar!'
      );
      onOpenPlanModal();
      return;
    }
    setSupernovaAlert('');
    setBankrollMode('CONSERVATIVE_5STAR');
  }

  async function handleGenerateLotomania() {
    if (!isProOrAdmin) {
      onOpenPlanModal();
      return;
    }
    if (bankrollMode === 'CONSERVATIVE_5STAR' && !supernovaUnlocked) {
      handleSelectSupernovaTab();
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
    setSupernovaAlert('');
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
      if (data.recommendedEngine) setRecommendedEngine(data.recommendedEngine as EngineModeLM);
      if (data.recommendedTickets) setRecommendedTickets(Number(data.recommendedTickets));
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
    const rawMsg = `🟠 *LOTOMANIA ENGINE v1.8* • Concurso #${targetContest} (${tickets.length} cartões)\nCenário: ${regime} • Motor: ${getEngineHumanName(bankrollMode)}\n\n${lines}`;
    shareTicketsToWhatsApp(rawMsg);
  }

  const scenarioInfo = getScenarioStyle(regime);
  const previewTotalCards = includeMirrorBet ? ticketCount * 2 : ticketCount;

  // Se o cenário recomenda Supernova mas o usuário não tem Trimestral Pro, recomenda Dinâmico como plano B seguro
  const effectiveRecommendedEngine: EngineModeLM =
    recommendedEngine === 'CONSERVATIVE_5STAR' && !supernovaUnlocked
      ? 'DYNAMIC_124'
      : recommendedEngine;
    const effectiveRecLabel = `${getEngineHumanName(effectiveRecommendedEngine)} (${Math.min(safeMax, recommendedTickets)} bilhetes)`;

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

        {/* CARD DO CENÁRIO ATUANTE + BOTÃO DE RECOMENDAÇÃO AUTOMÁTICA */}
        <div
          style={{
            padding: '0.62rem 0.72rem',
            borderRadius: '0.6rem',
            backgroundColor: scenarioInfo.bg,
            border: `1.5px solid ${scenarioInfo.border}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.38rem',
          }}
        >
          <span style={{ display: 'block', fontSize: '0.64rem', fontWeight: 800, color: '#7c2d12', letterSpacing: '0.04em' }}>
            CENÁRIO ATUANTE NO SISTEMA:
          </span>
          <strong style={{ display: 'block', fontSize: '1.02rem', color: scenarioInfo.color, fontWeight: 900 }}>
            {scenarioInfo.title}
          </strong>
          <span style={{ display: 'block', fontSize: '0.74rem', color: '#431407', lineHeight: 1.4 }}>
            {scenarioInfo.desc}
          </span>

          <button
            type="button"
            onClick={() => {
              const safeQty = Math.min(safeMax, Math.max(1, recommendedTickets));
              setBankrollMode(effectiveRecommendedEngine);
              setTicketCount(safeQty);
              setTicketCountText(String(safeQty));
              setSupernovaAlert('');
              setErrorMsg('');
            }}
            style={{
              alignSelf: 'flex-start',
              marginTop: '0.15rem',
              padding: '0.36rem 0.72rem',
              borderRadius: '0.45rem',
              border: 'none',
              background: 'linear-gradient(90deg, #ea580c, #c2410c)',
              color: '#ffffff',
              fontSize: '0.7rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ⚡ Aplicar Motor Recomendado: {effectiveRecLabel}
          </button>
        </div>

        {/* 3 ABAS DE MOTORES: DINÂMICO | PROTEGIDO | SUPERNOVA */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '0.32rem',
            backgroundColor: '#ffedd5',
            padding: '0.32rem',
            borderRadius: '0.75rem',
            border: '1px solid #fdba74',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setBankrollMode('DYNAMIC_124');
              setSupernovaAlert('');
              setErrorMsg('');
            }}
            style={{
              padding: '0.5rem 0.25rem',
              borderRadius: '0.52rem',
              border: 'none',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
              backgroundColor: bankrollMode === 'DYNAMIC_124' ? '#ea580c' : 'transparent',
              color: bankrollMode === 'DYNAMIC_124' ? '#ffffff' : '#7c2d12',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.14rem',
            }}
          >
            <span>⚡ Dinâmico</span>
            <span
              style={{
                fontSize: '0.56rem',
                padding: '0.06rem 0.35rem',
                borderRadius: '999px',
                backgroundColor: '#14532d',
                color: '#86efac',
                fontWeight: 800,
              }}
            >
              Equilibrado
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBankrollMode('FIXED_10');
              setSupernovaAlert('');
              setErrorMsg('');
            }}
            style={{
              padding: '0.5rem 0.25rem',
              borderRadius: '0.52rem',
              border: 'none',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
              backgroundColor: bankrollMode === 'FIXED_10' ? '#c2410c' : 'transparent',
              color: bankrollMode === 'FIXED_10' ? '#ffffff' : '#7c2d12',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.14rem',
            }}
          >
            <span>🛡️ Protegido</span>
            <span
              style={{
                fontSize: '0.56rem',
                padding: '0.06rem 0.35rem',
                borderRadius: '999px',
                backgroundColor: '#1e3a8a',
                color: '#bfdbfe',
                fontWeight: 800,
              }}
            >
              Defesa
            </span>
          </button>

          <button
            type="button"
            onClick={handleSelectSupernovaTab}
            style={{
              padding: '0.5rem 0.25rem',
              borderRadius: '0.52rem',
              border: bankrollMode === 'CONSERVATIVE_5STAR' ? '1.5px solid #facc15' : 'none',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
              backgroundColor: bankrollMode === 'CONSERVATIVE_5STAR' ? '#7c2d12' : 'transparent',
              color:
                bankrollMode === 'CONSERVATIVE_5STAR'
                  ? '#ffffff'
                  : supernovaUnlocked
                  ? '#9a3412'
                  : '#71717a',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.14rem',
            }}
          >
            <span>{supernovaUnlocked ? '🔥 Supernova' : '🔒 Supernova'}</span>
            <span
              style={{
                fontSize: '0.56rem',
                padding: '0.06rem 0.35rem',
                borderRadius: '999px',
                backgroundColor: '#78350f',
                color: '#fde68a',
                fontWeight: 800,
              }}
            >
              Matador
            </span>
          </button>
        </div>

        {supernovaAlert && (
          <div style={{ padding: '0.62rem 0.78rem', borderRadius: '0.58rem', backgroundColor: '#fefce8', border: '1px solid #facc15', color: '#854d0e', fontSize: '0.75rem', fontWeight: 700 }}>
            {supernovaAlert}
          </div>
        )}

        {/* DESCRIÇÃO DO MOTOR ATIVO SELECIONADO */}
        <div
          style={{
            padding: '0.72rem 0.8rem',
            borderRadius: '0.65rem',
            backgroundColor: '#ffffff',
            border: '1px solid #fdba74',
            fontSize: '0.76rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.28rem',
          }}
        >
          {bankrollMode === 'DYNAMIC_124' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: '#c2410c' }}>⚡ Motor Dinâmico — Malha Fina 2×5</strong>
                <span style={{ backgroundColor: '#dcfce7', color: '#15803d', padding: '0.12rem 0.42rem', borderRadius: '0.3rem', fontSize: '0.65rem', fontWeight: 800 }}>
                  Inércia + Reversão
                </span>
              </div>
              <span style={{ color: '#431407', lineHeight: 1.4 }}>
                Alterna automaticamente cartões de continuidade térmica e reversão de linhas/colunas zeradas. Ideal para cenários de Transição e Cluster.
              </span>
            </>
          )}

          {bankrollMode === 'FIXED_10' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: '#1d4ed8' }}>🛡️ Motor Protegido — Dispersão Controlada</strong>
                <span style={{ backgroundColor: '#dbeafe', color: '#1e40af', padding: '0.12rem 0.42rem', borderRadius: '0.3rem', fontSize: '0.65rem', fontWeight: 800 }}>
                  Banca Blindada
                </span>
              </div>
              <span style={{ color: '#431407', lineHeight: 1.4 }}>
                Amplia a malha para 74 dezenas e reduz âncoras fixas para evitar concentração excessiva em dias de Alta Volatilidade.
              </span>
            </>
          )}

          {bankrollMode === 'CONSERVATIVE_5STAR' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: '#9a3412' }}>🔥 Overdrive Supernova — Matador de Teto</strong>
                <span style={{ backgroundColor: '#ffedd5', color: '#9a3412', padding: '0.12rem 0.42rem', borderRadius: '0.3rem', fontSize: '0.65rem', fontWeight: 800 }}>
                  Trimestral Pro • 4★–5★
                </span>
              </div>
              <span style={{ color: '#431407', lineHeight: 1.4 }}>
                Concentração máxima nas líderes imunes e zonas de rebote de linhas/colunas zeradas para buscar faixas altas (18, 19, 20 ou 0 pontos).
              </span>
            </>
          )}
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
            ? `🔥 Gerar ${previewTotalCards} Bilhete(s) • ${getEngineHumanName(bankrollMode)}`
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
