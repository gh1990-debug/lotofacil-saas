'use client';

import { useEffect, useState } from 'react';
import { formatBRL, TICKET_SIZE_METRICS } from '@/lib/config/plans';
import { CaixaAutoFillModal } from '@/components/CaixaAutoFillModal';
import { FastVolanteModal } from '@/components/FastVolanteModal';
import { shareTicketsToWhatsApp } from '@/lib/share-whatsapp';

interface TicketItem {
  id: string;
  target_contest: number;
  mode?: string;
  numbers: number[];
  fixed_numbers?: number[];
  is_checked: boolean;
  hits: number | null;
  prize_won: number;
  created_at?: string;
}

export interface CycleSummary {
  id: string;
  cycle_number: number;
  start_contest?: number | null;
  target_contests: number;
  contests_played: number;
  total_invested: number;
  total_won: number;
  status?: string;
  created_at?: string;
}

interface LedgerTabProps {
  canUseLedger: boolean;
  onOpenPlans: () => void;
  activeCycle: CycleSummary | null;
  activeCycleLf?: CycleSummary | null;
  activeCycleLm?: CycleSummary | null;
  closedCycles?: CycleSummary[];
  recentTickets: TicketItem[];
  drawnNumbersMap: Record<number, number[]>;
  lotomaniaDrawnMap?: Record<number, number[]>;
  matrixByContest: Record<number, number[]>;
  cycleGoalInput: number;
  setCycleGoalInput: (val: number) => void;
  updatingCycle: boolean;
  onCycleAction: (
    action: 'update_goal' | 'close_cycle',
    modality?: 'lotofacil' | 'lotomania',
    cycleId?: string,
    targetContests?: number
  ) => Promise<void>;
  onDeleteTicket: (ticketId: string) => Promise<void>;
  onDeleteContestTickets: (contestNum: number, cycleId?: string) => Promise<void>;
  onDeleteClosedCycle?: (cycleId: string) => Promise<void>;
  onReopenClosedCycle?: (cycleId: string) => Promise<void>;
}



function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getModeDisplay(
  rawMode?: string,
  sampleTicketSize?: number
): { badge: string; scenarioTag: string; isLotomania: boolean; color: string; bg: string } {
  const full = String(rawMode || '');
  const parts = full.split('#');
  const baseMode = parts[0] || '';
  const middlePart = parts[1] || '';
  const scenarioTag =
    middlePart && !middlePart.startsWith('Lote_') ? middlePart : '';

  const isLotomania = baseMode.includes('lotomania') || (sampleTicketSize || 15) === 50;

  if (isLotomania) {
    return {
      badge: '🟠 Lotomania v1.8',
      scenarioTag,
      isLotomania: true,
      color: '#9a3412',
      bg: '#ffedd5',
    };
  }
  if (baseMode === 'sniper_15') {
    return {
      badge: '🎯 Sniper15',
      scenarioTag,
      isLotomania: false,
      color: '#92400e',
      bg: '#fef3c7',
    };
  }
  if (baseMode === 'v4_1_elastic_full') {
    return {
      badge: '⚡ Motor 4.1 Elástico',
      scenarioTag,
      isLotomania: false,
      color: '#6b21a8',
      bg: '#f3e8ff',
    };
  }
  if (baseMode === 'v4_1_pure') {
    return {
      badge: '🎯 Motor 4.1 Puro',
      scenarioTag,
      isLotomania: false,
      color: '#581c87',
      bg: '#ede9fe',
    };
  }
  if (baseMode === 'custom_lab') {
    return {
      badge: '🧪 Lab Autoral',
      scenarioTag,
      isLotomania: false,
      color: '#075985',
      bg: '#e0f2fe',
    };
  }
  return {
    badge: '🎟️ Lote Salvo',
    scenarioTag,
    isLotomania: false,
    color: '#3f3f46',
    bg: '#f4f4f5',
  };
}
export function LedgerTab({
  canUseLedger,
  onOpenPlans,
  activeCycle,
  activeCycleLf,
  activeCycleLm,
  closedCycles = [],
  recentTickets,
  drawnNumbersMap,
  lotomaniaDrawnMap = {},
  matrixByContest,
  cycleGoalInput,
  setCycleGoalInput,
  updatingCycle,
  onCycleAction,
  onDeleteTicket,
  onDeleteContestTickets,
  onDeleteClosedCycle,
  onReopenClosedCycle,
}: LedgerTabProps) {
  const [modalityFilter, setModalityFilter] = useState<'lotofacil' | 'lotomania'>('lotofacil');
  const [expandedContestKey, setExpandedContestKey] = useState<string | null>(null);
  const [expandedSubGroupKey, setExpandedSubGroupKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [confirmDeleteSubGroupKey, setConfirmDeleteSubGroupKey] = useState<string | null>(null);
  const [confirmDeleteCycleId, setConfirmDeleteCycleId] = useState<string | null>(null);
  const [goalText, setGoalText] = useState(String(cycleGoalInput));
  const [goalSavedFeedback, setGoalSavedFeedback] = useState(false);
  const [showSavesModal, setShowSavesModal] = useState(false);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [copiedContestKey, setCopiedContestKey] = useState<string | null>(null);
  const [caixaSendPayload, setCaixaSendPayload] = useState<{
    tickets: number[][];
    modality: 'lotofacil' | 'lotomania';
  } | null>(null);
  const [fastVolantePayload, setFastVolantePayload] = useState<{
    tickets: number[][];
    modality: 'lotofacil' | 'lotomania';
    contestNumber: number;
  } | null>(null);
  const LEDGER_PAGE_SIZE = 10;

  const isLmTab = modalityFilter === 'lotomania';
  const resolvedLfCycle = activeCycleLf !== undefined ? activeCycleLf : activeCycle;
  const resolvedLmCycle = activeCycleLm !== undefined ? activeCycleLm : null;
  const currentModalCycle = isLmTab ? resolvedLmCycle : resolvedLfCycle;

    useEffect(() => {
    const nextGoal = Number(currentModalCycle?.target_contests || 24);
    setGoalText(String(nextGoal));
  }, [modalityFilter, currentModalCycle?.id, currentModalCycle?.target_contests]);

  if (!canUseLedger) {
    return (
      <div
        style={{
          padding: '1.25rem',
          borderRadius: '0.9rem',
          backgroundColor: '#120d18',
          border: '1.5px solid #930089',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          textAlign: 'center',
        }}
      >
        <strong style={{ fontSize: '1.02rem', color: '#f0abfc' }}>
          🔒 Controle de Banca & Planejamento de Ciclo
        </strong>
        <p style={{ margin: 0, fontSize: '0.82rem', color: '#d4d4d8', lineHeight: 1.5 }}>
          O salvamento automático de jogos (Lotofácil & Lotomania), conferência histórica por concurso, matriz de acertos e gestão financeira de ciclo são recursos exclusivos a partir do <strong>Plano Mensal</strong>.
        </p>
        <button
          type="button"
          onClick={onOpenPlans}
          style={{
            width: '100%',
            padding: '0.82rem',
            borderRadius: '0.6rem',
            border: 'none',
            background: 'linear-gradient(90deg, #930089, #7e22ce)',
            color: '#fff',
            fontSize: '0.86rem',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          🚀 Liberar Controle de Banca (A partir do Plano Mensal)
        </button>
      </div>
    );
  }

  // Resumo Consolidado Geral (Lotofácil + Lotomania)
  const grandInvested =
    Number(resolvedLfCycle?.total_invested || 0) + Number(resolvedLmCycle?.total_invested || 0);
  const grandWon =
    Number(resolvedLfCycle?.total_won || 0) + Number(resolvedLmCycle?.total_won || 0);
  const grandNet = grandWon - grandInvested;

  // Dados Individuais do Ciclo da Modalidade Selecionada
  const invested = Number(currentModalCycle?.total_invested || 0);
  const won = Number(currentModalCycle?.total_won || 0);
  const netProfit = won - invested;
  const contestsPlayed = Number(currentModalCycle?.contests_played || 0);
  const targetContests = Number(currentModalCycle?.target_contests || Number(goalText) || cycleGoalInput || 24);

  const filteredClosedCycles = closedCycles.filter((c) =>
    isLmTab ? Number(c.start_contest) === -2 : Number(c.start_contest ?? 0) !== -2
  );

  const groupedMap = new Map<
    string,
    { groupKey: string; contestNum: number; isLotomania: boolean; latestCreatedAt: string; tickets: TicketItem[] }
  >();
  for (const t of recentTickets) {
    const isLm = String(t.mode || '').includes('lotomania') || t.numbers.length === 50;
    const gKey = `${t.target_contest}::${isLm ? 'LM' : 'LF'}`;
    const tDate = String(t.created_at || '');
    const existing = groupedMap.get(gKey);
    if (existing) {
      existing.tickets.push(t);
      if (tDate > existing.latestCreatedAt) existing.latestCreatedAt = tDate;
    } else {
      groupedMap.set(gKey, {
        groupKey: gKey,
        contestNum: t.target_contest,
        isLotomania: isLm,
        latestCreatedAt: tDate,
        tickets: [t],
      });
    }
  }

  const allContestGroups = Array.from(groupedMap.values()).sort((a, b) => {
    if (a.latestCreatedAt && b.latestCreatedAt && a.latestCreatedAt !== b.latestCreatedAt) {
      return b.latestCreatedAt.localeCompare(a.latestCreatedAt);
    }
    return b.contestNum - a.contestNum;
  });

  const lfContestGroups = allContestGroups.filter((g) => !g.isLotomania);
  const lmContestGroups = allContestGroups.filter((g) => g.isLotomania);
  const contestGroups =
    modalityFilter === 'lotomania' ? lmContestGroups : lfContestGroups;

  const totalLedgerPages = Math.max(1, Math.ceil(contestGroups.length / LEDGER_PAGE_SIZE));
  const safeLedgerPage = Math.min(ledgerPage, totalLedgerPages);
  const paginatedContestGroups = contestGroups.slice(
    (safeLedgerPage - 1) * LEDGER_PAGE_SIZE,
    safeLedgerPage * LEDGER_PAGE_SIZE
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* TARJA FIXA SUPERIOR: TOTAL GERAL DAS 2 BANCAS (LOTOFÁCIL + LOTOMANIA) */}
      <div
        style={{
          padding: '0.68rem 0.85rem',
          borderRadius: '0.8rem',
          backgroundColor: '#120d18',
          border: '1.5px solid #d8b4fe',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: '0.76rem', color: '#6b21a8', fontWeight: 900 }}>
            💼 Total Geral Consolidado (Lotofácil + Lotomania)
          </strong>
          <span style={{ fontSize: '0.66rem', color: '#52525b', fontWeight: 700 }}>
            Ciclos Ativos
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.4rem', textAlign: 'center' }}>
          <div style={{ padding: '0.38rem 0.25rem', borderRadius: '0.45rem', backgroundColor: '#fef2f2', border: '1px solid #fca5a5' }}>
            <span style={{ display: 'block', fontSize: '0.62rem', color: '#991b1b', fontWeight: 700 }}>Investido Total</span>
            <strong style={{ fontSize: '0.8rem', color: '#dc2626' }}>{formatBRL(grandInvested)}</strong>
          </div>
          <div style={{ padding: '0.38rem 0.25rem', borderRadius: '0.45rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
            <span style={{ display: 'block', fontSize: '0.62rem', color: '#166534', fontWeight: 700 }}>Prêmios Total</span>
            <strong style={{ fontSize: '0.8rem', color: '#16a34a' }}>{formatBRL(grandWon)}</strong>
          </div>
          <div
            style={{
              padding: '0.38rem 0.25rem',
              borderRadius: '0.45rem',
              backgroundColor: grandNet >= 0 ? '#fefce8' : '#fff1f2',
              border: grandNet >= 0 ? '1px solid #facc15' : '1px solid #fda4af',
            }}
          >
            <span style={{ display: 'block', fontSize: '0.62rem', color: grandNet >= 0 ? '#854d0e' : '#9f1239', fontWeight: 700 }}>
              Saldo Geral
            </span>
            <strong style={{ fontSize: '0.8rem', color: grandNet >= 0 ? '#ca8a04' : '#e11d48' }}>
              {grandNet >= 0 ? `+${formatBRL(grandNet)}` : formatBRL(grandNet)}
            </strong>
          </div>
        </div>
      </div>

      {/* SELETOR DE BANCA INDIVIDUAL: LOTOFÁCIL | LOTOMANIA */}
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
            setModalityFilter('lotofacil');
            setLedgerPage(1);
            setExpandedContestKey(null);
            setShowSavesModal(false);
          }}
          style={{
            padding: '0.62rem 0.45rem',
            borderRadius: '0.6rem',
            border: modalityFilter === 'lotofacil' ? '2px solid #facc15' : '1px solid #e9d5ff',
            background:
              modalityFilter === 'lotofacil'
                ? 'linear-gradient(135deg, #6b21a8 0%, #930089 100%)'
                : '#faf5ff',
            color: modalityFilter === 'lotofacil' ? '#ffffff' : '#6b21a8',
            fontSize: '0.78rem',
            fontWeight: 900,
            cursor: 'pointer',
          }}
        >
          🟣 LOTOFÁCIL ({lfContestGroups.length})
        </button>

        <button
          type="button"
          onClick={() => {
            setModalityFilter('lotomania');
            setLedgerPage(1);
            setExpandedContestKey(null);
            setShowSavesModal(false);
          }}
          style={{
            padding: '0.62rem 0.45rem',
            borderRadius: '0.6rem',
            border: modalityFilter === 'lotomania' ? '2px solid #fde047' : '1px solid #fed7aa',
            background:
              modalityFilter === 'lotomania'
                ? 'linear-gradient(135deg, #c2410c 0%, #ea580c 100%)'
                : '#fff7ed',
            color: modalityFilter === 'lotomania' ? '#ffffff' : '#c2410c',
            fontSize: '0.78rem',
            fontWeight: 900,
            cursor: 'pointer',
          }}
        >
          🟠 LOTOMANIA ({lmContestGroups.length})
        </button>
      </div>

      {/* PLANEJAMENTO DE CICLO INDIVIDUAL DA MODALIDADE SELECIONADA */}
      <div
        style={{
          padding: '0.95rem',
          borderRadius: '0.85rem',
          backgroundColor: '#120d18',
          border: isLmTab ? '1.5px solid #ea580c' : '1.5px solid #930089',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.9rem', color: isLmTab ? '#c2410c' : '#6b21a8' }}>
            {isLmTab
              ? `🟠 Ciclo Lotomania (${currentModalCycle ? `#${currentModalCycle.cycle_number}` : 'Novo'})`
              : `🟣 Ciclo Lotofácil (${currentModalCycle ? `#${currentModalCycle.cycle_number}` : 'Novo'})`}
          </strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <span style={{ fontSize: '0.75rem', color: '#3f3f46', fontWeight: 800 }}>
              {contestsPlayed} / {targetContests} concursos
            </span>
            <button
              type="button"
              onClick={() => setShowSavesModal(!showSavesModal)}
              style={{
                padding: '0.24rem 0.55rem',
                borderRadius: '999px',
                border: '1px solid #c084fc',
                backgroundColor: showSavesModal ? '#930089' : '#1e1b4b',
                color: '#ffffff',
                fontSize: '0.68rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              📁 Saves ({filteredClosedCycles.length})
            </button>
          </div>
        </div>
        {showSavesModal && (
          <div
            style={{
              padding: '0.75rem',
              borderRadius: '0.65rem',
              backgroundColor: '#09060d',
              border: '1.5px solid #c084fc',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '0.8rem', color: '#6b21a8' }}>
                📁 Saves {isLmTab ? 'Lotomania' : 'Lotofácil'} ({filteredClosedCycles.length})
              </strong>
              <button
                type="button"
                onClick={() => setShowSavesModal(false)}
                style={{ background: 'none', border: 'none', color: '#52525b', fontWeight: 800, cursor: 'pointer', fontSize: '0.78rem' }}
              >
                ✕
              </button>
            </div>
            {filteredClosedCycles.length === 0 ? (
              <span style={{ fontSize: '0.74rem', color: '#52525b' }}>
                Nenhum ciclo encerrado nesta modalidade ainda.
              </span>
            ) : (
              <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {filteredClosedCycles.map((c) => {
                  const cInv = Number(c.total_invested || 0);
                  const cWon = Number(c.total_won || 0);
                  const cNet = cWon - cInv;
                  return (
                    <div
                      key={c.id}
                      style={{
                        padding: '0.6rem',
                        borderRadius: '0.5rem',
                        backgroundColor: '#120d18',
                        border: '1px solid #3b1747',
                        fontSize: '0.72rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '0.45rem',
                      }}
                    >
                      <div>
                        <strong style={{ color: isLmTab ? '#c2410c' : '#6b21a8' }}>
                          🏁 Ciclo #{c.cycle_number}
                        </strong>{' '}
                        • Inv: {formatBRL(cInv)} | Prêm: {formatBRL(cWon)} | Saldo: {formatBRL(cNet)}
                      </div>
                      {(onReopenClosedCycle || onDeleteClosedCycle) && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                          {onReopenClosedCycle && confirmDeleteCycleId !== c.id && (
                            <button
                              type="button"
                              disabled={updatingCycle}
                              title="Restaurar este ciclo de volta para o ciclo atual"
                              onClick={async () => {
                                await onReopenClosedCycle(c.id);
                                setShowSavesModal(false);
                              }}
                              style={{
                                padding: '0.16rem 0.45rem',
                                borderRadius: '0.28rem',
                                border: '1px solid #86efac',
                                backgroundColor: '#f0fdf4',
                                color: '#15803d',
                                fontSize: '0.62rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                              }}
                            >
                              ↩️ Restaurar
                            </button>
                          )}
                          {onDeleteClosedCycle &&
                            (confirmDeleteCycleId === c.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={updatingCycle}
                                  onClick={async () => {
                                    await onDeleteClosedCycle(c.id);
                                    setConfirmDeleteCycleId(null);
                                  }}
                                  style={{
                                    padding: '0.16rem 0.38rem',
                                    borderRadius: '0.28rem',
                                    border: 'none',
                                    backgroundColor: '#dc2626',
                                    color: '#fff',
                                    fontSize: '0.62rem',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCycleId(null)}
                                  style={{
                                    padding: '0.16rem 0.32rem',
                                    borderRadius: '0.28rem',
                                    border: '1px solid #d4d4d8',
                                    backgroundColor: '#fff',
                                    color: '#52525b',
                                    fontSize: '0.62rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Não
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                title="Excluir relatório deste ciclo salvo"
                                onClick={() => setConfirmDeleteCycleId(c.id)}
                                style={{
                                  padding: '0.14rem 0.38rem',
                                  borderRadius: '0.28rem',
                                  border: '1px solid #fca5a5',
                                  backgroundColor: '#fef2f2',
                                  color: '#b91c1c',
                                  fontSize: '0.64rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                ✕
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                          {confirmDeleteCycleId === c.id ? (
                            <>
                              <button
                                type="button"
                                disabled={updatingCycle}
                                onClick={async () => {
                                  await onDeleteClosedCycle(c.id);
                                  setConfirmDeleteCycleId(null);
                                }}
                                style={{ padding: '0.16rem 0.38rem', borderRadius: '0.28rem', border: 'none', backgroundColor: '#dc2626', color: '#fff', fontSize: '0.62rem', fontWeight: 800, cursor: 'pointer' }}
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCycleId(null)}
                                style={{ padding: '0.16rem 0.32rem', borderRadius: '0.28rem', border: '1px solid #d4d4d8', backgroundColor: '#fff', color: '#52525b', fontSize: '0.62rem', fontWeight: 700, cursor: 'pointer' }}
                              >
                                Não
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              title="Excluir relatório deste ciclo salvo"
                              onClick={() => setConfirmDeleteCycleId(c.id)}
                              style={{ padding: '0.14rem 0.38rem', borderRadius: '0.28rem', border: '1px solid #fca5a5', backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: '0.64rem', fontWeight: 800, cursor: 'pointer' }}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

              </div>
            )}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            backgroundColor: '#09060d',
            padding: '0.6rem 0.75rem',
            borderRadius: '0.55rem',
            border: '1px solid #3b1747',
          }}
        >
          <label style={{ fontSize: '0.8rem', color: '#18181b', fontWeight: 700 }}>
            Meta {isLmTab ? 'Lotomania' : 'Lotofácil'}:
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <input
              type="text"
              inputMode="numeric"
              value={goalText}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '');
                setGoalText(digits);
                if (digits !== '') setCycleGoalInput(Math.min(200, Math.max(1, Number(digits))));
              }}
              onBlur={() => {
                const valid = Math.min(200, Math.max(1, Number(goalText) || 24));
                setCycleGoalInput(valid);
                setGoalText(String(valid));
              }}
              style={{
                width: '4rem',
                padding: '0.35rem',
                borderRadius: '0.4rem',
                border: '1px solid #930089',
                backgroundColor: '#ffffff',
                color: '#581c87',
                textAlign: 'center',
                fontSize: '0.85rem',
                fontWeight: 800,
              }}
            />
            <button
              type="button"
              disabled={updatingCycle}
              onClick={async () => {
                const valid = Math.min(200, Math.max(1, Number(goalText) || 24));
                setCycleGoalInput(valid);
                setGoalText(String(valid));
                await onCycleAction('update_goal', modalityFilter, currentModalCycle?.id, valid);
                setGoalSavedFeedback(true);
                setTimeout(() => setGoalSavedFeedback(false), 2500);
              }}
              style={{
                padding: '0.38rem 0.65rem',
                borderRadius: '0.4rem',
                border: 'none',
                backgroundColor: isLmTab ? '#ea580c' : '#930089',
                color: '#fff',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {updatingCycle ? '...' : 'Atualizar Alvo'}
            </button>
          </div>
        </div>

        {goalSavedFeedback && (
          <div style={{ textAlign: 'right', fontSize: '0.72rem', color: '#15803d', fontWeight: 800 }}>
            ✅ Alvo {isLmTab ? 'Lotomania' : 'Lotofácil'} atualizado para {targetContests} concursos!
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.45rem', textAlign: 'center' }}>
          <div style={{ padding: '0.55rem', borderRadius: '0.5rem', backgroundColor: '#fef2f2', border: '1px solid #fca5a5' }}>
            <span style={{ display: 'block', fontSize: '0.68rem', color: '#991b1b', fontWeight: 700 }}>
              Investido ({isLmTab ? 'LM' : 'LF'})
            </span>
            <strong style={{ fontSize: '0.86rem', color: '#dc2626' }}>{formatBRL(invested)}</strong>
          </div>
          <div style={{ padding: '0.55rem', borderRadius: '0.5rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
            <span style={{ display: 'block', fontSize: '0.68rem', color: '#166534', fontWeight: 700 }}>
              Prêmios ({isLmTab ? 'LM' : 'LF'})
            </span>
            <strong style={{ fontSize: '0.86rem', color: '#16a34a' }}>{formatBRL(won)}</strong>
          </div>
          <div
            style={{
              padding: '0.55rem',
              borderRadius: '0.5rem',
              backgroundColor: netProfit >= 0 ? '#fefce8' : '#fff1f2',
              border: netProfit >= 0 ? '1px solid #facc15' : '1px solid #fda4af',
            }}
          >
            <span style={{ display: 'block', fontSize: '0.68rem', color: netProfit >= 0 ? '#854d0e' : '#9f1239', fontWeight: 700 }}>
              Saldo ({isLmTab ? 'LM' : 'LF'})
            </span>
            <strong style={{ fontSize: '0.86rem', color: netProfit >= 0 ? '#ca8a04' : '#e11d48' }}>
              {formatBRL(netProfit)}
            </strong>
          </div>
        </div>

        {currentModalCycle && (
          <button
            type="button"
            disabled={updatingCycle}
            onClick={() => onCycleAction('close_cycle', modalityFilter, currentModalCycle.id)}
            style={{
              width: '100%',
              padding: '0.5rem',
              borderRadius: '0.45rem',
              border: '1px solid #52525b',
              backgroundColor: 'transparent',
              color: '#3f3f46',
              fontSize: '0.75rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            🏁 Encerrar Ciclo {isLmTab ? 'Lotomania' : 'Lotofácil'} e Salvar em Saves
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
          <h3 style={{ fontSize: '0.92rem', margin: 0, color: modalityFilter === 'lotomania' ? '#c2410c' : '#6b21a8', fontWeight: 900 }}>
            {modalityFilter === 'lotomania'
              ? `🟠 Concursos Lotomania (${contestGroups.length})`
              : `🟣 Concursos Lotofácil (${contestGroups.length})`}
          </h3>
          {totalLedgerPages > 1 && (
            <span style={{ fontSize: '0.7rem', color: '#52525b', fontWeight: 700 }}>
              Pág. {safeLedgerPage} de {totalLedgerPages}
            </span>
          )}
        </div>

        {contestGroups.length === 0 ? (
          <div style={{ padding: '1rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #3b1747', fontSize: '0.8rem', color: '#3f3f46', textAlign: 'center' }}>
            Nenhum bilhete salvo nesta modalidade ainda. Gere seus jogos na aba <strong>Gerador</strong> e clique em <strong>Salvar em Banca</strong>.
          </div>
        ) : (
          paginatedContestGroups.map(({ groupKey, contestNum, isLotomania, tickets: ticketsInContest }) => {
            const isOpen = expandedContestKey === groupKey;
            const drawn = isLotomania ? lotomaniaDrawnMap[contestNum] : drawnNumbersMap[contestNum];
            const drawnSet = drawn ? new Set(drawn) : null;
            const anyChecked = ticketsInContest.some((t) => t.is_checked);
            const totalPrizeContest = ticketsInContest.reduce(
              (acc, t) => acc + Number(t.prize_won || 0),
              0
            );
            const maxHits = ticketsInContest.reduce(
              (best, t) => Math.max(best, Number(t.hits || 0)),
              0
            );
            const totalInvestedContest = ticketsInContest.reduce((acc, t) => {
              if (isLotomania) return acc + 3.0;
              const combos = TICKET_SIZE_METRICS[t.numbers.length]?.combos ?? 1;
              return acc + combos * 3.5;
            }, 0);
            const netContest = totalPrizeContest - totalInvestedContest;
            const subGroupsMap = new Map<
              string,
              { idKey: string; modeKey: string; timeTag: string; matrix: number[]; tickets: TicketItem[] }
            >();
            for (const t of ticketsInContest) {
              const modeKey = t.mode || 'custom_lab';
              const savedMat =
                Array.isArray(t.fixed_numbers) && t.fixed_numbers.length >= 15
                  ? [...t.fixed_numbers].sort((a, b) => a - b)
                  : !isLotomania
                  ? matrixByContest[contestNum] || []
                  : [];
              const batchMinute = t.created_at ? String(t.created_at).slice(0, 16) : 'lote_unico';
              const timeTag = t.created_at
                ? new Date(t.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : '';
              const matSig = savedMat.length > 0 ? savedMat.join('-') : 'no_mat';
              const subKey = `${groupKey}::${modeKey}::${batchMinute}::${matSig}`;
                            const existing = subGroupsMap.get(subKey);
              if (existing) {
                existing.tickets.push(t);
                if (!isLotomania && existing.matrix.length > 0) {
                  const merged = new Set([...existing.matrix, ...t.numbers]);
                  existing.matrix = Array.from(merged).sort((a, b) => a - b);
                }
              } else {
                const initialMat =
                  !isLotomania && savedMat.length > 0
                    ? Array.from(new Set([...savedMat, ...t.numbers])).sort((a, b) => a - b)
                    : savedMat;
                subGroupsMap.set(subKey, {
                  idKey: subKey,
                  modeKey,
                  timeTag,
                  matrix: initialMat,
                  tickets: [t],
                });
              }
            }

            const subGroups = Array.from(subGroupsMap.values());
            const allSortedTickets = ticketsInContest.map((t) =>
              [...t.numbers].sort((a, b) => a - b)
            );

            return (
              <div
                key={groupKey}
                style={{
                  borderRadius: '0.75rem',
                  backgroundColor: '#120d18',
                  border: isOpen
                    ? isLotomania
                      ? '1.5px solid #ea580c'
                      : '1.5px solid #930089'
                    : '1px solid #d8b4fe',
                  overflow: 'hidden',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 0.85rem', gap: '0.4rem' }}>
                  <button
                    type="button"
                    onClick={() => setExpandedContestKey(isOpen ? null : groupKey)}
                    style={{
                      flex: 1,
                      background: 'none',
                      border: 'none',
                      color: '#fafafa',
                      cursor: 'pointer',
                      textAlign: 'left',
                      padding: 0,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          padding: '0.12rem 0.45rem',
                          borderRadius: '999px',
                          fontSize: '0.64rem',
                          fontWeight: 900,
                          backgroundColor: isLotomania ? '#ea580c' : '#930089',
                          color: '#ffffff',
                        }}
                      >
                        {isLotomania ? '🟠 LOTOMANIA' : '🟣 LOTOFÁCIL'}
                      </span>
                      <strong style={{ fontSize: '0.9rem', color: isLotomania ? '#c2410c' : '#6b21a8' }}>
                        Concurso #{contestNum} • {ticketsInContest.length} bilhete(s)
                      </strong>
                    </div>
                    <span style={{ display: 'block', marginTop: '0.2rem', fontSize: '0.72rem', fontWeight: 700, color: anyChecked ? '#15803d' : '#b45309' }}>
                      {anyChecked
                        ? `✅ Conferido • Melhor: ${maxHits} pts`
                        : '⏳ Aguardando resultado oficial'}
                    </span>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '0.35rem',
                        marginTop: '0.28rem',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                      }}
                    >
                      <span style={{ padding: '0.12rem 0.4rem', borderRadius: '0.3rem', backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#dc2626' }}>
                        Inv: {formatBRL(totalInvestedContest)}
                      </span>
                      <span style={{ padding: '0.12rem 0.4rem', borderRadius: '0.3rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac', color: '#16a34a' }}>
                        Prêm: {formatBRL(totalPrizeContest)}
                      </span>
                      <span
                        style={{
                          padding: '0.12rem 0.4rem',
                          borderRadius: '0.3rem',
                          backgroundColor: netContest >= 0 ? '#fefce8' : '#fff1f2',
                          border: netContest >= 0 ? '1px solid #facc15' : '1px solid #fda4af',
                          color: netContest >= 0 ? '#ca8a04' : '#e11d48',
                        }}
                      >
                        Total: {netContest >= 0 ? `+${formatBRL(netContest)}` : formatBRL(netContest)}
                      </span>
                    </div>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                    {confirmDeleteKey === groupKey ? (
                      <>
                        <button
                          type="button"
                          disabled={updatingCycle}
                          onClick={async () => {
                            await onDeleteContestTickets(contestNum, currentModalCycle?.id);
                            setConfirmDeleteKey(null);
                          }}
                          style={{ padding: '0.25rem 0.45rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#dc2626', color: '#fff', fontSize: '0.66rem', fontWeight: 800, cursor: 'pointer' }}
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(null)}
                          style={{ padding: '0.25rem 0.4rem', borderRadius: '0.35rem', border: '1px solid #d4d4d8', backgroundColor: '#fff', color: '#52525b', fontSize: '0.66rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Não
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(groupKey)}
                        style={{ padding: '0.25rem 0.45rem', borderRadius: '0.35rem', border: '1px solid #fca5a5', backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: '0.66rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        🗑️ Excluir
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedContestKey(isOpen ? null : groupKey)}
                      style={{ background: 'none', border: 'none', fontSize: '0.76rem', color: '#6b21a8', fontWeight: 800, cursor: 'pointer', padding: '0.2rem' }}
                    >
                      {isOpen ? '▲' : '▼'}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div style={{ padding: '0 0.85rem 0.85rem 0.85rem', borderTop: '1px solid #3b1747', display: 'flex', flexDirection: 'column', gap: '0.55rem', paddingTop: '0.75rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                      <button
                        type="button"
                        onClick={() =>
                          setCaixaSendPayload({
                            tickets: allSortedTickets,
                            modality: isLotomania ? 'lotomania' : 'lotofacil',
                          })
                        }
                        style={{
                          padding: '0.62rem 0.5rem',
                          borderRadius: '0.55rem',
                          border: '1px solid #0284c7',
                          backgroundColor: '#0f172a',
                          color: '#38bdf8',
                          fontSize: '0.74rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        🌐 Enviar Loterias Caixa ({ticketsInContest.length})
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setFastVolantePayload({
                            tickets: allSortedTickets,
                            modality: isLotomania ? 'lotomania' : 'lotofacil',
                            contestNumber: contestNum,
                          })
                        }
                        style={{
                          padding: '0.62rem 0.5rem',
                          borderRadius: '0.55rem',
                          border: 'none',
                          backgroundColor: isLotomania ? '#c2410c' : '#930089',
                          color: '#ffffff',
                          fontSize: '0.74rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        🎯 Volante Rápido ({ticketsInContest.length})
                      </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
                      <button
                        type="button"
                        onClick={() => {
                          const txt = allSortedTickets
                            .map((t, i) => `Jogo ${pad2(i + 1)}: ${t.map(pad2).join(' ')}`)
                            .join('\n');
                          navigator.clipboard.writeText(txt);
                          setCopiedContestKey(groupKey);
                          setTimeout(() => setCopiedContestKey(null), 2500);
                        }}
                        style={{
                          padding: '0.44rem 0.2rem',
                          borderRadius: '0.45rem',
                          border: isLotomania ? '1px solid #fdba74' : '1px solid #d8b4fe',
                          backgroundColor: isLotomania ? '#fff7ed' : '#faf5ff',
                          color: isLotomania ? '#9a3412' : '#6b21a8',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {copiedContestKey === groupKey ? '✅ Copiado' : '📋 Copiar'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const label = isLotomania ? 'LOTOMANIA' : 'LOTOFÁCIL';
                          const lines = allSortedTickets
                            .map((t, i) => `*Jogo ${pad2(i + 1)}:* ${t.map(pad2).join(' ')}`)
                            .join('\n');
                          const rawMsg = `🎯 *LOTO ENGINE • ${label} #${contestNum} (${allSortedTickets.length} jogos)*\n\n${lines}`;
                          shareTicketsToWhatsApp(rawMsg);
                        }}
                        style={{ padding: '0.44rem 0.2rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontSize: '0.7rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        📲 WhatsApp
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const prefix = isLotomania ? 'lotomania' : 'lotofacil';
                          const content = allSortedTickets.map((t) => t.map(pad2).join(' ')).join('\n');
                          const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${prefix}_conc_${contestNum}_${allSortedTickets.length}jogos.txt`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        style={{
                          padding: '0.44rem 0.2rem',
                          borderRadius: '0.45rem',
                          border: isLotomania ? '1px solid #fdba74' : '1px solid #d8b4fe',
                          backgroundColor: isLotomania ? '#fff7ed' : '#faf5ff',
                          color: isLotomania ? '#9a3412' : '#6b21a8',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        📄 .TXT
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const prefix = isLotomania ? 'lotomania' : 'lotofacil';
                          const header = 'Cartao;Dezenas\n';
                          const rows = allSortedTickets.map((t, i) => `${i + 1};${t.map(pad2).join(' ')}`).join('\n');
                          const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${prefix}_conc_${contestNum}.csv`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        style={{
                          padding: '0.44rem 0.2rem',
                          borderRadius: '0.45rem',
                          border: isLotomania ? '1px solid #fdba74' : '1px solid #d8b4fe',
                          backgroundColor: isLotomania ? '#fff7ed' : '#faf5ff',
                          color: isLotomania ? '#9a3412' : '#6b21a8',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        📊 .CSV
                      </button>
                    </div>

                    {drawn && (
                      <div style={{ padding: '0.55rem', borderRadius: '0.5rem', backgroundColor: '#dcfce7', border: '1px solid #16a34a', fontSize: '0.74rem', color: '#15803d' }}>
                        <strong>Resultado Oficial #{contestNum}: </strong>
                        {drawn.map(pad2).join(' ')}
                      </div>
                    )}

                    {subGroups.map((sg, sgIdx) => {
                      const isSubOpen = expandedSubGroupKey === sg.idKey;
                      const modeInfo = getModeDisplay(sg.modeKey, sg.tickets[0]?.numbers.length);
                      const targetMax = modeInfo.isLotomania ? 20 : 15;
                      const matHits =
                        drawnSet && sg.matrix.length > 0
                          ? sg.matrix.filter((n) => drawnSet.has(n)).length
                          : null;

                      const sgChecked = sg.tickets.some((t) => t.is_checked);
                      const minWinPts = modeInfo.isLotomania ? 15 : 11;
                      const sgWinningCount = sg.tickets.filter(
                        (t) =>
                          t.is_checked &&
                          (Number(t.hits || 0) >= minWinPts ||
                            (modeInfo.isLotomania && Number(t.hits || 0) === 0) ||
                            Number(t.prize_won || 0) > 0)
                      ).length;
                      const sgMaxHits = sg.tickets.reduce(
                        (best, t) => Math.max(best, Number(t.hits || 0)),
                        0
                      );
                      const sgPrize = sg.tickets.reduce(
                        (acc, t) => acc + Number(t.prize_won || 0),
                        0
                      );
                      return (
                        <div
                      
                          key={sg.idKey}
                          style={{
                            borderRadius: '0.6rem',
                            backgroundColor: '#09060d',
                            border: isSubOpen ? '1.5px solid #c084fc' : '1px solid #581c87',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              padding: '0.62rem 0.72rem',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.4rem',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setExpandedSubGroupKey(isSubOpen ? null : sg.idKey)}
                              style={{
                                flex: 1,
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                padding: 0,
                                textAlign: 'left',
                              }}
                            >
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.24rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                  <span
                                    style={{
                                      padding: '0.16rem 0.5rem',
                                      borderRadius: '999px',
                                      backgroundColor: modeInfo.bg,
                                      color: modeInfo.color,
                                      border: '1px solid #7e22ce',
                                      fontSize: '0.7rem',
                                      fontWeight: 800,
                                    }}
                                  >
                                    Grupo #{sgIdx + 1} • {modeInfo.badge} {sg.timeTag ? `(${sg.timeTag})` : ''} • {sg.tickets.length} jogo(s)
                                  </span>
                                  {modeInfo.scenarioTag && (
                                    <span
                                      style={{
                                        padding: '0.14rem 0.45rem',
                                        borderRadius: '999px',
                                        backgroundColor: '#fef3c7',
                                        border: '1px solid #f59e0b',
                                        color: '#92400e',
                                        fontSize: '0.64rem',
                                        fontWeight: 900,
                                      }}
                                    >
                                      🌡️ {modeInfo.scenarioTag}
                                    </span>
                                  )}
                                  {matHits !== null && (
                                    <span style={{ backgroundColor: '#dcfce7', border: '1px solid #86efac', color: '#15803d', padding: '0.12rem 0.45rem', borderRadius: '999px', fontSize: '0.65rem', fontWeight: 800 }}>
                                      Matriz: {matHits}/{targetMax}
                                    </span>
                                  )}
                                </div>

                                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: sgChecked ? '#15803d' : '#b45309' }}>
                                  {sgChecked
                                    ? `✅ ${sgWinningCount}/${sg.tickets.length} premiado(s) • Melhor: ${sgMaxHits} pts • Parcial: ${formatBRL(sgPrize)}`
                                    : `⏳ ${sg.tickets.length} bilhete(s) aguardando resultado`}
                                </span>
                              </div>
                            </button>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                              {confirmDeleteSubGroupKey === sg.idKey ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={updatingCycle}
                                    onClick={async () => {
                                      for (const item of sg.tickets) {
                                        await onDeleteTicket(item.id);
                                      }
                                      setConfirmDeleteSubGroupKey(null);
                                    }}
                                    style={{ padding: '0.2rem 0.42rem', borderRadius: '0.32rem', border: 'none', backgroundColor: '#dc2626', color: '#fff', fontSize: '0.64rem', fontWeight: 800, cursor: 'pointer' }}
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteSubGroupKey(null)}
                                    style={{ padding: '0.2rem 0.36rem', borderRadius: '0.32rem', border: '1px solid #d4d4d8', backgroundColor: '#fff', color: '#52525b', fontSize: '0.64rem', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    Não
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  title="Excluir todos os bilhetes deste bloco de motor"
                                  onClick={() => setConfirmDeleteSubGroupKey(sg.idKey)}
                                  style={{ padding: '0.18rem 0.42rem', borderRadius: '0.32rem', border: '1px solid #fca5a5', backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: '0.66rem', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  ✕
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setExpandedSubGroupKey(isSubOpen ? null : sg.idKey)}
                                style={{ background: 'none', border: 'none', fontSize: '0.74rem', color: '#6b21a8', fontWeight: 800, cursor: 'pointer', padding: '0.15rem' }}
                              >
                                {isSubOpen ? '▲' : '▼'}
                              </button>
                            </div>
                          </div>


                          {isSubOpen && (
                            <div style={{ padding: '0 0.72rem 0.72rem 0.72rem', borderTop: '1px solid #2e1538', display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.6rem' }}>
                              {sg.matrix.length > 0 && (
                                <div style={{ padding: '0.5rem', borderRadius: '0.5rem', backgroundColor: '#120d18', border: '1px solid #3b1747', fontSize: '0.72rem', display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                                  <strong style={{ color: '#6b21a8', fontSize: '0.7rem' }}>
                                    🧬 Matriz Exclusiva deste Grupo ({sg.matrix.length} dez.):
                                  </strong>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.22rem' }}>
                                    {sg.matrix.map((num) => {
                                      const hit = drawnSet?.has(num);
                                      return (
                                        <span
                                          key={num}
                                          style={{
                                            padding: '0.14rem 0.36rem',
                                            borderRadius: '0.28rem',
                                            fontSize: '0.68rem',
                                            fontWeight: 700,
                                            backgroundColor: hit ? '#16a34a' : '#ffffff',
                                            border: hit ? '1px solid #15803d' : '1px solid #d8b4fe',
                                            color: hit ? '#ffffff' : '#6b21a8',
                                          }}
                                        >
                                          {pad2(num)}
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {sg.tickets.map((t, idx) => {
                                const isWin =
                                  (t.hits || 0) >= minWinPts ||
                                  (modeInfo.isLotomania && t.is_checked && (t.hits || 0) === 0);
                                return (
                                  <div key={t.id} style={{ padding: '0.6rem', borderRadius: '0.5rem', backgroundColor: '#120d18', border: '1px solid #3b1747', fontSize: '0.76rem', display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <strong style={{ color: modeInfo.isLotomania ? '#c2410c' : '#6b21a8', fontSize: '0.8rem', fontWeight: 800 }}>
                                        🎟️ Cartão #{pad2(idx + 1)} ({t.numbers.length} dez.)
                                      </strong>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                        {t.is_checked ? (
                                          <span
                                            style={{
                                              padding: '0.2rem 0.5rem',
                                              borderRadius: '0.35rem',
                                              fontWeight: 800,
                                              fontSize: '0.72rem',
                                              backgroundColor: isWin ? '#dcfce7' : '#fee2e2',
                                              border: isWin ? '1px solid #16a34a' : '1px solid #fca5a5',
                                              color: isWin ? '#15803d' : '#b91c1c',
                                            }}
                                          >
                                            {t.hits ?? 0} pts • {formatBRL(Number(t.prize_won || 0))}
                                          </span>
                                        ) : (
                                          <span style={{ color: '#b45309', fontSize: '0.72rem', fontWeight: 700 }}>
                                            ⏳ Pendente
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => onDeleteTicket(t.id)}
                                          style={{ background: 'none', border: '1px solid #fca5a5', borderRadius: '0.3rem', padding: '0.12rem 0.4rem', color: '#b91c1c', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer' }}
                                        >
                                          ✕
                                        </button>
                                      </div>
                                    </div>

                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                                      {t.numbers.map((num) => {
                                        const hit = drawnSet?.has(num);
                                        return (
                                          <span
                                            key={num}
                                            style={{
                                              padding: '0.15rem 0.38rem',
                                              borderRadius: '0.3rem',
                                              fontSize: '0.72rem',
                                              fontWeight: 700,
                                              backgroundColor: hit ? '#16a34a' : '#ffffff',
                                              border: hit ? '1px solid #15803d' : '1px solid #d8b4fe',
                                              color: hit ? '#ffffff' : '#6b21a8',
                                            }}
                                          >
                                            {pad2(num)}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {totalLedgerPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.3rem', marginTop: '0.35rem', flexWrap: 'wrap' }}>
            {Array.from({ length: totalLedgerPages }, (_, idx) => idx + 1).map((pg) => (
              <button
                key={pg}
                type="button"
                onClick={() => setLedgerPage(pg)}
                style={{
                  minWidth: '1.65rem',
                  height: '1.65rem',
                  padding: '0 0.35rem',
                  borderRadius: '0.35rem',
                  border: safeLedgerPage === pg ? '1.5px solid #e879f9' : '1px solid #3b1747',
                  backgroundColor: safeLedgerPage === pg ? '#930089' : '#120d18',
                  color: safeLedgerPage === pg ? '#ffffff' : '#d8b4fe',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {pg}
              </button>
            ))}
          </div>
        )}
      </div>

      {caixaSendPayload && (
        <CaixaAutoFillModal
          isOpen={true}
          onClose={() => setCaixaSendPayload(null)}
          modality={caixaSendPayload.modality}
          tickets={caixaSendPayload.tickets}
        />
      )}

      {fastVolantePayload && (
        <FastVolanteModal
          isOpen={true}
          onClose={() => setFastVolantePayload(null)}
          modality={fastVolantePayload.modality}
          contestNumber={fastVolantePayload.contestNumber}
          tickets={fastVolantePayload.tickets}
        />
      )}
    </div>
  );
}
