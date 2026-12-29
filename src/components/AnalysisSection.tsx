'use client';

import { useState } from 'react';
import { ContestAuditReport } from '@/lib/engine/audit-report';
import {
  LotomaniaAuditReport,
  LotomaniaAuditSummary,
} from '@/lib/lotomania-engine/audit-report-lm';

interface AnalysisSectionProps {
  auditReports: ContestAuditReport[];
  lmAuditReports?: LotomaniaAuditReport[];
  lmAuditSummary?: LotomaniaAuditSummary | null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getSignalBadgeStyle(signal: 'VERDE' | 'AMARELO' | 'LARANJA' | 'VERMELHO') {
  if (signal === 'VERDE') {
    return {
      icon: '🟢',
      label: 'SINAL VERDE',
      bg: '#dcfce7',
      border: '#16a34a',
      color: '#15803d',
    };
  }
  if (signal === 'AMARELO') {
    return {
      icon: '🟡',
      label: 'SINAL AMARELO',
      bg: '#fef3c7',
      border: '#d97706',
      color: '#92400e',
    };
  }
  if (signal === 'LARANJA') {
    return {
      icon: '🟠',
      label: 'SINAL LARANJA',
      bg: '#ffedd5',
      border: '#ea580c',
      color: '#9a3412',
    };
  }
  return {
    icon: '🔴',
    label: 'SINAL VERMELHO',
    bg: '#fee2e2',
    border: '#dc2626',
    color: '#991b1b',
  };
}

export function AnalysisSection({
  auditReports,
  lmAuditReports = [],
  lmAuditSummary = null,
}: AnalysisSectionProps) {
  const [modality, setModality] = useState<'lotofacil' | 'lotomania'>('lotofacil');
  const [engineTab, setEngineTab] = useState<'sniper15' | 'elastic' | 'pure'>('sniper15');
  const [expandedContest, setExpandedContest] = useState<number | null>(null);
  const [copiedContest, setCopiedContest] = useState<number | null>(null);

  function handleCopyDraw(contestNum: number, nums: number[]) {
    navigator.clipboard.writeText(nums.map(pad2).join(' '));
    setCopiedContest(contestNum);
    setTimeout(() => setCopiedContest(null), 2500);
  }

  // Filtragem estrita por cenário forte da v6.7
  const filteredLfReports = auditReports.filter((rep) => {
    if (engineTab === 'sniper15') return rep.officialSignal === 'VERDE';
    if (engineTab === 'elastic') return rep.officialSignal === 'AMARELO';
    return rep.officialSignal === 'LARANJA' || rep.officialSignal === 'VERMELHO';
  });

  const countVerde = auditReports.filter((r) => r.officialSignal === 'VERDE').length;
  const countAmarelo = auditReports.filter((r) => r.officialSignal === 'AMARELO').length;
  const countLaranjaVermelho = auditReports.filter(
    (r) => r.officialSignal === 'LARANJA' || r.officialSignal === 'VERMELHO'
  ).length;

  const nFiltered = Math.max(1, filteredLfReports.length);
  const activeDetails = filteredLfReports.map((r) =>
    engineTab === 'sniper15'
      ? r.sniper15
      : engineTab === 'elastic'
      ? r.elastic
      : r.pure
  );

  const avgHits =
    filteredLfReports.length > 0
      ? Number(
          (
            activeDetails.reduce((acc, d) => acc + d.matrixHits, 0) / nFiltered
          ).toFixed(1)
        )
      : 0;

  const rate12Plus =
    filteredLfReports.length > 0
      ? Math.round(
          (activeDetails.filter((d) => d.matrixHits >= 12).length / nFiltered) * 100
        )
      : 0;

  const rate13Plus =
    filteredLfReports.length > 0
      ? Math.round(
          (activeDetails.filter((d) => d.matrixHits >= 13).length / nFiltered) * 100
        )
      : 0;

  const totalFixed = activeDetails.reduce((acc, d) => acc + d.fixedNumbers.length, 0);
  const totalFixedHits = activeDetails.reduce((acc, d) => acc + d.fixedHits.length, 0);
  const fixedRate = totalFixed > 0 ? Math.round((totalFixedHits / totalFixed) * 100) : null;

  const scenarioLabel =
    engineTab === 'sniper15'
      ? '🟢 Cenário Forte: Sinal Verde'
      : engineTab === 'elastic'
      ? '🟡 Cenário Forte: Sinal Amarelo'
      : '🟠🔴 Cenário: Sinal Laranja & Vermelho';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* SELETOR SUPERIOR: LOTOFÁCIL (v6.7 SaaS) | LOTOMANIA (v1.8) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.5rem',
          padding: '0.35rem',
          borderRadius: '0.85rem',
          backgroundColor: '#ffffff',
          border: '1.5px solid #d8b4fe',
        }}
      >
        <button
          type="button"
          onClick={() => {
            setModality('lotofacil');
            setExpandedContest(null);
          }}
          style={{
            padding: '0.62rem 0.45rem',
            borderRadius: '0.6rem',
            border: modality === 'lotofacil' ? '2px solid #facc15' : '1px solid #e9d5ff',
            background:
              modality === 'lotofacil'
                ? 'linear-gradient(135deg, #6b21a8 0%, #930089 100%)'
                : '#faf5ff',
            color: modality === 'lotofacil' ? '#ffffff' : '#6b21a8',
            fontSize: '0.76rem',
            fontWeight: 900,
            cursor: 'pointer',
          }}
        >
          🟣 LOTOFÁCIL (v6.7 SaaS)
        </button>

        <button
          type="button"
          onClick={() => {
            setModality('lotomania');
            setExpandedContest(null);
          }}
          style={{
            padding: '0.62rem 0.45rem',
            borderRadius: '0.6rem',
            border: modality === 'lotomania' ? '2px solid #fde047' : '1px solid #fed7aa',
            background:
              modality === 'lotomania'
                ? 'linear-gradient(135deg, #c2410c 0%, #ea580c 100%)'
                : '#fff7ed',
            color: modality === 'lotomania' ? '#ffffff' : '#c2410c',
            fontSize: '0.76rem',
            fontWeight: 900,
            cursor: 'pointer',
          }}
        >
          🟠 LOTOMANIA (v1.8)
        </button>
      </div>

      {modality === 'lotofacil' ? (
        <>
          {/* SELETOR DOS 3 MOTORES OFICIAIS v6.7 */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: '0.32rem',
              backgroundColor: '#faf5ff',
              padding: '0.3rem',
              borderRadius: '0.65rem',
              border: '1px solid #d8b4fe',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setEngineTab('sniper15');
                setExpandedContest(null);
              }}
              style={{
                padding: '0.48rem 0.25rem',
                borderRadius: '0.45rem',
                border: 'none',
                fontSize: '0.7rem',
                fontWeight: 800,
                cursor: 'pointer',
                backgroundColor: engineTab === 'sniper15' ? '#15803d' : 'transparent',
                color: engineTab === 'sniper15' ? '#ffffff' : '#166534',
              }}
            >
              🎯 Sniper15 v6.7 ({countVerde})
            </button>

            <button
              type="button"
              onClick={() => {
                setEngineTab('elastic');
                setExpandedContest(null);
              }}
              style={{
                padding: '0.48rem 0.25rem',
                borderRadius: '0.45rem',
                border: 'none',
                fontSize: '0.7rem',
                fontWeight: 800,
                cursor: 'pointer',
                backgroundColor: engineTab === 'elastic' ? '#b45309' : 'transparent',
                color: engineTab === 'elastic' ? '#ffffff' : '#92400e',
              }}
            >
              ⚡ Elástico v6.7 ({countAmarelo})
            </button>

            <button
              type="button"
              onClick={() => {
                setEngineTab('pure');
                setExpandedContest(null);
              }}
              style={{
                padding: '0.48rem 0.25rem',
                borderRadius: '0.45rem',
                border: 'none',
                fontSize: '0.7rem',
                fontWeight: 800,
                cursor: 'pointer',
                backgroundColor: engineTab === 'pure' ? '#930089' : 'transparent',
                color: engineTab === 'pure' ? '#ffffff' : '#581c87',
              }}
            >
              🎯 Puro v6.7 ({countLaranjaVermelho})
            </button>
          </div>
          {/* CARD SUPERIOR: PERFORMANCE AUDITADA ESTRITA NO CENÁRIO FORTE */}
          <div
            style={{
              padding: '0.9rem',
              borderRadius: '0.85rem',
              backgroundColor: '#120d18',
              border: '1.5px solid #930089',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
              <strong style={{ fontSize: '0.86rem', color: '#f0abfc' }}>
                🏆 Performance Auditada ({filteredLfReports.length} Concursos)
              </strong>
              <span
                style={{
                  backgroundColor: '#dcfce7',
                  border: '1px solid #86efac',
                  color: '#15803d',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '999px',
                  fontSize: '0.64rem',
                  fontWeight: 800,
                }}
              >
                {scenarioLabel}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', textAlign: 'center' }}>
              <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#faf5ff', border: '1px solid #d8b4fe' }}>
                <span style={{ display: 'block', fontSize: '0.66rem', color: '#581c87', fontWeight: 700 }}>
                  {engineTab === 'pure' ? 'Média no Volante (Caos 4-6-5)' : 'Média Matriz Ativa'}
                </span>
                <strong style={{ fontSize: '0.9rem', color: '#6b21a8' }}>
                  {avgHits} / 15 pts
                </strong>
              </div>

              <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
                <span style={{ display: 'block', fontSize: '0.66rem', color: '#166534', fontWeight: 700 }}>
                  Retenção 12+ pts
                </span>
                <strong style={{ fontSize: '0.9rem', color: '#15803d' }}>
                  {rate12Plus}% dos sorteios
                </strong>
              </div>

              <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#fefce8', border: '1px solid #facc15' }}>
                <span style={{ display: 'block', fontSize: '0.66rem', color: '#854d0e', fontWeight: 700 }}>
                  Conversão 13+ pts
                </span>
                <strong style={{ fontSize: '0.9rem', color: '#b45309' }}>
                  {rate13Plus}% dos sorteios
                </strong>
              </div>

              <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#eff6ff', border: '1px solid #93c5fd' }}>
                <span style={{ display: 'block', fontSize: '0.66rem', color: '#1e40af', fontWeight: 700 }}>
                  {fixedRate !== null ? 'Acerto das Fixas / Âncora' : 'Modo Operacional'}
                </span>
                <strong style={{ fontSize: '0.86rem', color: '#0369a1' }}>
                  {fixedRate !== null ? `${fixedRate}% cravadas` : 'Caos Controlado 4-6-5'}
                </strong>
              </div>
            </div>
          </div>

          {filteredLfReports.length === 0 ? (
            <div style={{ padding: '1rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #3b1747', fontSize: '0.8rem', color: '#d4d4d8', textAlign: 'center' }}>
              Nenhum concurso recente dentro deste cenário do Semáforo na janela auditada.
            </div>
          ) : (
            filteredLfReports.map((rep) => {
              const detail =
                engineTab === 'sniper15'
                  ? rep.sniper15
                  : engineTab === 'elastic'
                  ? rep.elastic
                  : rep.pure;
              const isOpen = expandedContest === rep.contestNumber;
              const actualSet = new Set(rep.actualNumbers);
              const sigStyle = getSignalBadgeStyle(rep.officialSignal);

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
                      setExpandedContest(isOpen ? null : rep.contestNumber)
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
                      gap: '0.4rem',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.9rem', color: '#f0abfc' }}>
                          Concurso #{rep.contestNumber}
                        </strong>
                        <span
                          style={{
                            padding: '0.12rem 0.45rem',
                            borderRadius: '999px',
                            backgroundColor: sigStyle.bg,
                            border: `1px solid ${sigStyle.border}`,
                            color: sigStyle.color,
                            fontSize: '0.62rem',
                            fontWeight: 900,
                          }}
                        >
                          {sigStyle.icon} {sigStyle.label} • {rep.officialRegime}
                        </span>
                      </div>
                      <span
                        style={{
                          display: 'block',
                          marginTop: '0.22rem',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          color: detail.matrixHits >= 12 ? '#4ade80' : '#fbbf24',
                        }}
                      >
                        {detail.isChaosMode
                          ? `🌀 Caos Controlado (4-6-5) • Volante 25 dez. (${detail.matrixHits}/15)`
                          : `🧬 Matriz ${detail.matrix19.length}: ${detail.matrixHits}/15 acertos${
                              detail.fixedNumbers.length > 0
                                ? ` • 📌 Fixas: ${detail.fixedHits.length}/${detail.fixedNumbers.length}`
                                : ''
                            }`}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.76rem', color: '#e879f9', fontWeight: 800, flexShrink: 0 }}>
                      {isOpen ? '▲ Fechar' : '▼ Auditar'}
                    </span>
                  </button>

                  {isOpen && (
                    <div
                      style={{
                        padding: '0 0.9rem 0.9rem 0.9rem',
                        borderTop: '1px solid #3b1747',
                        paddingTop: '0.75rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.65rem',
                        fontSize: '0.76rem',
                      }}
                    >
                      <div
                        style={{
                          padding: '0.65rem',
                          borderRadius: '0.6rem',
                          backgroundColor: '#faf5ff',
                          border: '1px solid #c084fc',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.28rem',
                          lineHeight: 1.45,
                        }}
                      >
                        <strong style={{ color: '#6b21a8', fontSize: '0.8rem' }}>
                          🧠 Parecer Analítico do Motor:
                        </strong>
                        {detail.opinionLines.map((line, idxL) => (
                          <span key={idxL} style={{ color: '#18181b' }}>
                            {line}
                          </span>
                        ))}
                      </div>

                      <div
                        style={{
                          padding: '0.55rem',
                          borderRadius: '0.5rem',
                          backgroundColor: '#dcfce7',
                          border: '1px solid #16a34a',
                          color: '#15803d',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                          <strong>🎯 Resultado Oficial #{rep.contestNumber}:</strong>
                          <button
                            type="button"
                            onClick={() => handleCopyDraw(rep.contestNumber, rep.actualNumbers)}
                            style={{
                              padding: '0.15rem 0.45rem',
                              borderRadius: '0.3rem',
                              border: '1px solid #15803d',
                              backgroundColor: '#fff',
                              color: '#15803d',
                              fontSize: '0.66rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            {copiedContest === rep.contestNumber ? '✅ Copiado' : '📋 Copiar'}
                          </button>
                        </div>
                        <strong>{rep.actualNumbers.map(pad2).join(' ')}</strong>
                      </div>

                      <div>
                        <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#f0abfc' }}>
                          {detail.isChaosMode
                            ? '🌀 Ranking Térmico Completo (25 dez. • Cota 4-6-5):'
                            : `🧬 Matriz Selecionada (${detail.matrix19.length} dez. • ${detail.matrixHits} acertos):`}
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
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#fbbf24' }}>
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

                      {detail.excluded6.length > 0 && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#fca5a5' }}>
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
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          {lmAuditSummary && lmAuditSummary.totalAudited > 0 && (
            <div
              style={{
                padding: '0.9rem',
                borderRadius: '0.85rem',
                backgroundColor: '#120d18',
                border: '1.5px solid #ea580c',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.86rem', color: '#fb923c' }}>
                  🟠 Performance Lotomania v1.8 ({lmAuditSummary.totalAudited} Concursos)
                </strong>
                <span
                  style={{
                    backgroundColor: '#ffedd5',
                    border: '1px solid #fdba74',
                    color: '#9a3412',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '999px',
                    fontSize: '0.64rem',
                    fontWeight: 800,
                  }}
                >
                  Malha Fina 2×5
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', textAlign: 'center' }}>
                <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#fff7ed', border: '1px solid #fdba74' }}>
                  <span style={{ display: 'block', fontSize: '0.66rem', color: '#9a3412', fontWeight: 700 }}>
                    Média na Malha (80 dez.)
                  </span>
                  <strong style={{ fontSize: '0.9rem', color: '#c2410c' }}>
                    {lmAuditSummary.avgPoolHits} / 20 pts
                  </strong>
                </div>

                <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
                  <span style={{ display: 'block', fontSize: '0.66rem', color: '#166534', fontWeight: 700 }}>
                    Retenção 16+ pts
                  </span>
                  <strong style={{ fontSize: '0.9rem', color: '#15803d' }}>
                    {lmAuditSummary.rate16Plus}% dos sorteios
                  </strong>
                </div>

                <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#fefce8', border: '1px solid #facc15' }}>
                  <span style={{ display: 'block', fontSize: '0.66rem', color: '#854d0e', fontWeight: 700 }}>
                    Rodadas 4★ / 5★
                  </span>
                  <strong style={{ fontSize: '0.9rem', color: '#b45309' }}>
                    Média {lmAuditSummary.highStarAvgHits} / 20 pts
                  </strong>
                </div>

                <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#eff6ff', border: '1px solid #93c5fd' }}>
                  <span style={{ display: 'block', fontSize: '0.66rem', color: '#1e40af', fontWeight: 700 }}>
                    Escudo 0 Ponto Limpo
                  </span>
                  <strong style={{ fontSize: '0.9rem', color: '#0369a1' }}>
                    {lmAuditSummary.zeroLeakedCount} sorteio(s)
                  </strong>
                </div>
              </div>
            </div>
          )}

          {lmAuditReports.length === 0 ? (
            <div style={{ padding: '1rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #ea580c', fontSize: '0.8rem', color: '#fed7aa', textAlign: 'center' }}>
              Aguardando mínimo de 4 concursos da Lotomania na base para gerar auditoria histórica.
            </div>
          ) : (
            lmAuditReports.map((rep) => {
              const isOpen = expandedContest === rep.contestNumber;
              const actualSet = new Set(rep.actualNumbers);
              const starsVisual = `${'★'.repeat(rep.stars)}${'☆'.repeat(Math.max(0, 5 - rep.stars))}`;

              return (
                <div
                  key={rep.contestNumber}
                  style={{
                    borderRadius: '0.8rem',
                    backgroundColor: '#120d18',
                    border: isOpen ? '1.5px solid #ea580c' : '1px solid #fb923c',
                    overflow: 'hidden',
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedContest(isOpen ? null : rep.contestNumber)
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
                      gap: '0.4rem',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.9rem', color: '#fb923c' }}>
                          Concurso #{rep.contestNumber}
                        </strong>
                        <span
                          style={{
                            padding: '0.12rem 0.45rem',
                            borderRadius: '999px',
                            backgroundColor: '#ffedd5',
                            border: '1px solid #ea580c',
                            color: '#9a3412',
                            fontSize: '0.62rem',
                            fontWeight: 900,
                          }}
                        >
                          {starsVisual} • {rep.regime}
                        </span>
                      </div>
                      <span
                        style={{
                          display: 'block',
                          marginTop: '0.22rem',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          color: rep.poolHits >= 16 ? '#4ade80' : '#fbbf24',
                        }}
                      >
                        🕸️ Malha 2×5 ({rep.pool80.length} dez.): {rep.poolHits}/20 acertos • ✂️ Excluídas fora:{' '}
                        {20 - rep.excludedLeaked.length}/20
                      </span>
                    </div>
                    <span style={{ fontSize: '0.76rem', color: '#fb923c', fontWeight: 800, flexShrink: 0 }}>
                      {isOpen ? '▲ Fechar' : '▼ Auditar'}
                    </span>
                  </button>

                  {isOpen && (
                    <div
                      style={{
                        padding: '0 0.9rem 0.9rem 0.9rem',
                        borderTop: '1px solid #7c2d12',
                        paddingTop: '0.75rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.65rem',
                        fontSize: '0.76rem',
                      }}
                    >
                      <div
                        style={{
                          padding: '0.65rem',
                          borderRadius: '0.6rem',
                          backgroundColor: '#fff7ed',
                          border: '1px solid #fb923c',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.28rem',
                          lineHeight: 1.45,
                        }}
                      >
                        <strong style={{ color: '#c2410c', fontSize: '0.8rem' }}>
                          🧠 Parecer Analítico Lotomania v1.8:
                        </strong>
                        {rep.opinionLines.map((line, idxL) => (
                          <span key={idxL} style={{ color: '#18181b' }}>
                            {line}
                          </span>
                        ))}
                      </div>

                      <div
                        style={{
                          padding: '0.55rem',
                          borderRadius: '0.5rem',
                          backgroundColor: '#dcfce7',
                          border: '1px solid #16a34a',
                          color: '#15803d',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                          <strong>🎯 Resultado Oficial #{rep.contestNumber} (20 dez.):</strong>
                          <button
                            type="button"
                            onClick={() => handleCopyDraw(rep.contestNumber, rep.actualNumbers)}
                            style={{
                              padding: '0.15rem 0.45rem',
                              borderRadius: '0.3rem',
                              border: '1px solid #15803d',
                              backgroundColor: '#fff',
                              color: '#15803d',
                              fontSize: '0.66rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            {copiedContest === rep.contestNumber ? '✅ Copiado' : '📋 Copiar'}
                          </button>
                        </div>
                        <strong>{rep.actualNumbers.map(pad2).join(' ')}</strong>
                      </div>

                      <div>
                        <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#fca5a5' }}>
                          ✂️ Auditoria das 20 Excluídas — Escudo Espelho 0 Ponto (Verde = não saiu | Vermelho = vazou):
                        </strong>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                          {rep.excluded20.map((n) => {
                            const leaked = actualSet.has(n);
                            return (
                              <span
                                key={n}
                                style={{
                                  padding: '0.16rem 0.42rem',
                                  borderRadius: '0.32rem',
                                  fontWeight: 800,
                                  fontSize: '0.7rem',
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
      )}
    </div>
  );
}
