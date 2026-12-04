'use client';

import React, { useState } from 'react';
import { ExportBar } from './ExportBar';

export interface LotomaniaPanelProps {
  userId: string;
  isProOrAdmin: boolean;
  onOpenPlanModal: () => void;
  onSaveTicketsToLedger?: (tickets: number[][], contestNumber: number) => Promise<void>;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function LotomaniaPanel({
  userId,
  isProOrAdmin,
  onOpenPlanModal,
  onSaveTicketsToLedger,
}: LotomaniaPanelProps) {
  const [bankrollMode, setBankrollMode] = useState<'DYNAMIC_124' | 'CONSERVATIVE_5STAR' | 'FIXED_10'>('DYNAMIC_124');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<{
    recommendation: 'JOGAR_AGORA' | 'POUPAR_BANCA';
    stars: number;
    regime: string;
    allocatedTicketsK: number;
    estimatedCostBRL: number;
    tickets: number[][];
    detailedTickets: {
      index: number;
      numbers: number[];
      tag: string;
      isMirror: boolean;
      sum: number;
      evens: number;
    }[];
  } | null>(null);

  const [targetContest, setTargetContest] = useState<number>(0);

  async function handleGenerateLotomania() {
    if (!isProOrAdmin) {
      onOpenPlanModal();
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/engine/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          modality: 'lotomania',
          bankrollMode,
          variationSeed: Date.now(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Não foi possível gerar os jogos da Lotomania.');
        setLoading(false);
        return;
      }

      setResult(data);
      if (data.tickets?.length > 0 && data.targetContestNumber) {
        setTargetContest(Number(data.targetContestNumber));
      } else {
        setTargetContest((prev) => prev || 3007);
      }
    } catch {
      setErrorMsg('Erro de conexão ao consultar o motor da Lotomania.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!result || result.tickets.length === 0 || !onSaveTicketsToLedger) return;
    setSaving(true);
    try {
      await onSaveTicketsToLedger(result.tickets, targetContest);
    } finally {
      setSaving(false);
    }
  }
  const mirrorIndices = result?.detailedTickets
    ? result.detailedTickets
        .map((t, idx) => (t.isMirror ? idx : -1))
        .filter((idx) => idx >= 0)
    : [];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
        gap: '16px',
        alignItems: 'start',
        width: '100%',
      }}
    >
      {/* COLUNA ESQUERDA: COMANDO TÉRMICO LOTOMANIA v1.8 */}
      <div
        style={{
          backgroundColor: '#120d18',
          border: '1px solid #9a3412',
          borderRadius: '16px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #431407',
            paddingBottom: '10px',
          }}
        >
          <div>
            <span
              style={{
                backgroundColor: '#7c2d12',
                color: '#fed7aa',
                fontSize: '10px',
                fontWeight: 800,
                padding: '3px 8px',
                borderRadius: '6px',
                textTransform: 'uppercase',
              }}
            >
              LOTOMANIA ENGINE v1.8 JACKPOT
            </span>
            <h2
              style={{
                margin: '6px 0 0',
                fontSize: '16px',
                fontWeight: 800,
                color: '#fdba74',
              }}
            >
              Malha Fina 2×5 + Espelho Vácuo
            </h2>
          </div>
          {!isProOrAdmin && (
            <button
              type="button"
              onClick={onOpenPlanModal}
              style={{
                backgroundColor: '#ea580c',
                color: '#fff',
                border: 'none',
                borderRadius: '8px',
                padding: '6px 10px',
                fontSize: '11px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🔒 Liberar Pro
            </button>
          )}
        </div>

        <div style={{ fontSize: '12px', color: '#d4d4d8', lineHeight: 1.45 }}>
          Motor auditado com <strong>Multi-Hipótese (Inércia + Reversão)</strong>,{' '}
          <strong>Overdrive C(44,40)</strong> e proteção de{' '}
          <strong>Espelho 0 Ponto</strong>.
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={{ fontSize: '11px', fontWeight: 700, color: '#fdba74' }}>
            ⚙️ Gestão de Banca & Escalonamento:
          </label>
          <select
            value={bankrollMode}
            onChange={(e) =>
              setBankrollMode(
                e.target.value as 'DYNAMIC_124' | 'CONSERVATIVE_5STAR' | 'FIXED_10'
              )
            }
            style={{
              width: '100%',
              padding: '10px',
              borderRadius: '10px',
              border: '1px solid #9a3412',
              backgroundColor: '#1f120d',
              color: '#fff',
              fontSize: '12px',
              fontWeight: 700,
            }}
          >
            <option value="DYNAMIC_124">
              ⚡ Escalonamento Dinâmico 1-2-4 (Recomendado — 10 a 16 cartões)
            </option>
            <option value="CONSERVATIVE_5STAR">
              🛡️ Conservador 5 Estrelas (Só entra em Supernova / Ressaca / Rebote)
            </option>
            <option value="FIXED_10">
              🎯 Lote Fixo Padrão (10 cartões de 50 dezenas)
            </option>
          </select>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGenerateLotomania}
          style={{
            width: '100%',
            padding: '12px',
            borderRadius: '12px',
            border: 'none',
            background: 'linear-gradient(90deg, #ea580c, #d97706)',
            color: '#fff',
            fontSize: '13px',
            fontWeight: 900,
            cursor: loading ? 'wait' : 'pointer',
            boxShadow: '0 6px 20px rgba(234, 88, 12, 0.35)',
          }}
        >
          {loading
            ? '⏳ Analisando Malha 10×10...'
            : isProOrAdmin
            ? '🔥 Gerar Jogos Lotomania v1.8'
            : '🔒 Assinar Semestral/Anual para Gerar'}
        </button>

        {errorMsg && (
          <div
            style={{
              padding: '10px',
              borderRadius: '8px',
              backgroundColor: '#450a0a',
              border: '1px solid #dc2626',
              color: '#fca5a5',
              fontSize: '12px',
            }}
          >
            ⚠️ {errorMsg}
          </div>
        )}
      </div>
      {/* COLUNA DIREITA: RADAR TÉRMICO E CARTÕES GERADOS */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        {!result ? (
          <div
            style={{
              backgroundColor: '#120d18',
              border: '1px dashed #7c2d12',
              borderRadius: '16px',
              padding: '24px 16px',
              textAlign: 'center',
              color: '#a1a1aa',
              fontSize: '12px',
              lineHeight: 1.5,
            }}
          >
            <div style={{ fontSize: '26px', marginBottom: '6px' }}>🟠</div>
            <strong style={{ color: '#fdba74', fontSize: '14px' }}>
              Pronto para Varredura da Lotomania
            </strong>
            <p style={{ margin: '6px 0 0' }}>
              Clique em <strong>Gerar Jogos Lotomania v1.8</strong> para calcular o regime térmico atual, o selo de estrelas (1 a 5) e os cartões de 50 dezenas.
            </p>
          </div>
        ) : (
          <>
            {/* Painel de Diagnóstico Térmico */}
            <div
              style={{
                backgroundColor: '#120d18',
                border: '1px solid #9a3412',
                borderRadius: '14px',
                padding: '14px',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <div>
                <div style={{ fontSize: '11px', color: '#fdba74', fontWeight: 700 }}>
                  REGIME DETECTADO • CONCURSO #{targetContest}
                </div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: '#fff', marginTop: '2px' }}>
                  {result.regime} ({'⭐'.repeat(result.stars)})
                </div>
              </div>
              <div
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  backgroundColor:
                    result.recommendation === 'JOGAR_AGORA' ? '#052e16' : '#451a03',
                  border:
                    result.recommendation === 'JOGAR_AGORA'
                      ? '1px solid #16a34a'
                      : '1px solid #d97706',
                  color:
                    result.recommendation === 'JOGAR_AGORA' ? '#4ade80' : '#fbbf24',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {result.recommendation === 'JOGAR_AGORA'
                  ? `✅ ENTRADA AUTORIZADA (${result.allocatedTicketsK} jogos)`
                  : '🛡️ POUPAR BANCA (Cruzeiro Neutro)'}
              </div>
            </div>

            {result.tickets.length > 0 && (
              <>
                <ExportBar
                  tickets={result.tickets}
                  targetContest={targetContest}
                  modeLabel={`Lotomania ${result.regime}`}
                  stateLabel={`${result.stars} Estrelas`}
                  fixedNumbers={[]}
                  excludedNumbers={[]}
                  savingSelected={saving}
                  onSaveSelected={handleSave}
                  modality="lotomania"
                  mirrorIndices={mirrorIndices}
                />

                {/* Grade Responsiva Espaçosa (2 colunas no PC, 1 no Celular) */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                    gap: '10px',
                  }}
                >
                  {result.detailedTickets.map((item) => (
                    <div
                      key={item.index}
                      style={{
                        backgroundColor: '#16101f',
                        border: item.isMirror
                          ? '1px solid #9333ea'
                          : '1px solid #431407',
                        borderRadius: '12px',
                        padding: '10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '11px',
                        }}
                      >
                        <strong style={{ color: '#fdba74' }}>
                          Cartão {pad2(item.index)}
                        </strong>
                        <span
                          style={{
                            padding: '2px 6px',
                            borderRadius: '4px',
                            backgroundColor: item.isMirror ? '#3b0764' : '#431407',
                            color: item.isMirror ? '#e9d5ff' : '#fed7aa',
                            fontSize: '10px',
                            fontWeight: 700,
                          }}
                        >
                          {item.tag}
                        </span>
                      </div>
                      <div
                        style={{
                          fontFamily: 'monospace',
                          fontSize: '11px',
                          lineHeight: 1.5,
                          color: '#e4e4e7',
                          wordBreak: 'break-word',
                        }}
                      >
                        {item.numbers.map(pad2).join(' ')}
                      </div>
                      <div style={{ fontSize: '10px', color: '#a1a1aa' }}>
                        Soma: {item.sum} • {item.evens}P / {50 - item.evens}I
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
