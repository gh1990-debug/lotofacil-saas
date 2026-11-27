'use client';

import { useState } from 'react';
import { formatBRL } from '@/lib/config/plans';

interface TicketItem {
  id: string;
  target_contest: number;
  numbers: number[];
  is_checked: boolean;
  hits: number | null;
  prize_won: number;
}

interface LedgerTabProps {
  activeCycle: {
    id: string;
    cycle_number: number;
    target_contests: number;
    contests_played: number;
    total_invested: number;
    total_won: number;
  } | null;
  recentTickets: TicketItem[];
  drawnNumbersMap: Record<number, number[]>;
  cycleGoalInput: number;
  setCycleGoalInput: (val: number) => void;
  updatingCycle: boolean;
  onCycleAction: (action: 'update_goal' | 'close_cycle') => Promise<void>;
  onDeleteTicket: (ticketId: string) => Promise<void>;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function LedgerTab({
  activeCycle,
  recentTickets,
  drawnNumbersMap,
  cycleGoalInput,
  setCycleGoalInput,
  updatingCycle,
  onCycleAction,
  onDeleteTicket,
}: LedgerTabProps) {
  const [expandedContest, setExpandedContest] = useState<number | null>(null);

  const invested = Number(activeCycle?.total_invested || 0);
  const won = Number(activeCycle?.total_won || 0);
  const netProfit = won - invested;
  const contestsPlayed = Number(activeCycle?.contests_played || 0);
  const targetContests = Number(activeCycle?.target_contests || cycleGoalInput || 24);

  // Agrupa os bilhetes por concurso (do mais recente para o mais antigo)
  const groupedMap = new Map<number, TicketItem[]>();
  for (const t of recentTickets) {
    const list = groupedMap.get(t.target_contest) || [];
    list.push(t);
    groupedMap.set(t.target_contest, list);
  }
  const contestGroups = Array.from(groupedMap.entries()).sort(([contestA], [contestB]) => contestB - contestA);


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
      {/* Planejamento de Ciclo Sempre Visível e Editável */}
      <div
        style={{
          padding: '0.95rem',
          borderRadius: '0.85rem',
          backgroundColor: '#120d18',
          border: '1.5px solid #930089',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <strong style={{ fontSize: '0.92rem', color: '#f0abfc' }}>
            🎯 Planejamento de Ciclo ({activeCycle ? `Ciclo #${activeCycle.cycle_number}` : 'Novo Ciclo'})
          </strong>
          <span style={{ fontSize: '0.75rem', color: '#a1a1aa' }}>
            {contestsPlayed} / {targetContests} concursos
          </span>
        </div>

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
          <label style={{ fontSize: '0.8rem', color: '#e4e4e7' }}>
            Meta de concursos a analisar:
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <input
              type="number"
              min={1}
              max={200}
              value={cycleGoalInput}
              onChange={(e) => setCycleGoalInput(Math.max(1, Number(e.target.value)))}
              style={{
                width: '4rem',
                padding: '0.35rem',
                borderRadius: '0.4rem',
                border: '1px solid #930089',
                backgroundColor: '#120d18',
                color: '#fff',
                textAlign: 'center',
                fontSize: '0.85rem',
                fontWeight: 800,
              }}
            />
            {activeCycle && (
              <button
                type="button"
                disabled={updatingCycle}
                onClick={() => onCycleAction('update_goal')}
                style={{
                  padding: '0.38rem 0.65rem',
                  borderRadius: '0.4rem',
                  border: 'none',
                  backgroundColor: '#930089',
                  color: '#fff',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {updatingCycle ? '...' : 'Salvar'}
              </button>
            )}
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '0.45rem',
            textAlign: 'center',
          }}
        >
                  <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '0.45rem',
            textAlign: 'center',
          }}
        >
          {/* Investido -> Vermelho */}
          <div style={{ padding: '0.55rem', borderRadius: '0.5rem', backgroundColor: '#fef2f2', border: '1px solid #fca5a5' }}>
            <span style={{ display: 'block', fontSize: '0.68rem', color: '#991b1b', fontWeight: 700 }}>Investido</span>
            <strong style={{ fontSize: '0.86rem', color: '#dc2626' }}>{formatBRL(invested)}</strong>
          </div>

          {/* Prêmios -> Verde */}
          <div style={{ padding: '0.55rem', borderRadius: '0.5rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
            <span style={{ display: 'block', fontSize: '0.68rem', color: '#166534', fontWeight: 700 }}>Prêmios</span>
            <strong style={{ fontSize: '0.86rem', color: '#16a34a' }}>{formatBRL(won)}</strong>
          </div>

          {/* Saldo Líquido -> Dourado se positivo / Vermelho claro se negativo */}
          <div
            style={{
              padding: '0.55rem',
              borderRadius: '0.5rem',
              backgroundColor: netProfit >= 0 ? '#fefce8' : '#fff1f2',
              border: netProfit >= 0 ? '1px solid #facc15' : '1px solid #fda4af',
            }}
          >
            <span
              style={{
                display: 'block',
                fontSize: '0.68rem',
                color: netProfit >= 0 ? '#854d0e' : '#9f1239',
                fontWeight: 700,
              }}
            >
              Saldo Líquido
            </span>
            <strong
              style={{
                fontSize: '0.86rem',
                color: netProfit >= 0 ? '#ca8a04' : '#e11d48',
              }}
            >
              {formatBRL(netProfit)}
            </strong>
          </div>
        </div>


        {activeCycle && (
          <button
            type="button"
            disabled={updatingCycle}
            onClick={() => onCycleAction('close_cycle')}
            style={{
              width: '100%',
              padding: '0.5rem',
              borderRadius: '0.45rem',
              border: '1px solid #52525b',
              backgroundColor: 'transparent',
              color: '#d4d4d8',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            🏁 Encerrar Ciclo Atual e Iniciar Novo
          </button>
        )}
      </div>

            {/* Agrupamento Clicável por Concurso */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        <h3 style={{ fontSize: '0.92rem', margin: 0, color: '#e879f9' }}>
          🗂️ Jogos Agrupados por Concurso ({contestGroups.length})
        </h3>

        {contestGroups.length === 0 ? (
          <div
            style={{
              padding: '1rem',
              borderRadius: '0.75rem',
              backgroundColor: '#120d18',
              border: '1px solid #3b1747',
              fontSize: '0.8rem',
              color: '#a1a1aa',
              textAlign: 'center',
            }}
          >
            Nenhum bilhete salvo ainda. Gere seus jogos na aba <strong>Gerador</strong>, descarte os que não quiser e clique em <strong>Salvar no Caixa</strong>.
          </div>
        ) : (
          contestGroups.map(([contestNum, ticketsInContest]) => {
            const isOpen = expandedContest === contestNum;
            const drawn = drawnNumbersMap[contestNum];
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

            return (
              <div
                key={contestNum}
                style={{
                  borderRadius: '0.75rem',
                  backgroundColor: '#120d18',
                  border: isOpen ? '1.5px solid #e879f9' : '1px solid #3b1747',
                  overflow: 'hidden',
                }}
              >
                {/* Cabeçalho Clicável do Concurso */}
                <button
                  type="button"
                  onClick={() => setExpandedContest(isOpen ? null : contestNum)}
                  style={{
                    width: '100%',
                    padding: '0.85rem',
                    background: 'none',
                    border: 'none',
                    color: '#fff',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '0.92rem', color: '#f0abfc', display: 'block' }}>
                      Concurso #{contestNum} • {ticketsInContest.length} bilhete(s)
                    </strong>
                    <span style={{ fontSize: '0.74rem', color: anyChecked ? '#86efac' : '#fbbf24' }}>
                      {anyChecked
                        ? `✅ Conferido • Melhor: ${maxHits} pts • Prêmio: ${formatBRL(totalPrizeContest)}`
                        : '⏳ Aguardando resultado oficial'}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.78rem', color: '#d8b4fe', fontWeight: 700 }}>
                    {isOpen ? '▲ Fechar' : '▼ Abrir'}
                  </span>
                </button>

                {/* Detalhes dos Bilhetes ao Clicar */}
                {isOpen && (
                  <div
                    style={{
                      padding: '0 0.85rem 0.85rem 0.85rem',
                      borderTop: '1px solid #2e1538',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.55rem',
                      paddingTop: '0.7rem',
                    }}
                  >
                    {drawn && (
                      <div
                        style={{
                          padding: '0.55rem',
                          borderRadius: '0.5rem',
                          backgroundColor: '#09060d',
                          border: '1px solid #16a34a',
                          fontSize: '0.74rem',
                          color: '#86efac',
                        }}
                      >
                        <strong>Resultado Oficial #{contestNum}: </strong>
                        {drawn.map(pad2).join(' ')}
                      </div>
                    )}

                    {ticketsInContest.map((t, idx) => (
                      <div
                        key={t.id}
                        style={{
                          padding: '0.65rem',
                          borderRadius: '0.55rem',
                          backgroundColor: '#09060d',
                          border: '1px solid #2e1538',
                          fontSize: '0.76rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.4rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong style={{ color: '#e4e4e7' }}>
                            Cartão #{pad2(idx + 1)} ({t.numbers.length} dez.)
                          </strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                                        {t.is_checked ? (
                              <span
                                style={{
                                  padding: '0.2rem 0.5rem',
                                  borderRadius: '0.35rem',
                                  fontWeight: 800,
                                  fontSize: '0.72rem',
                                  backgroundColor: (t.hits || 0) >= 11 ? '#dcfce7' : '#fee2e2',
                                  border: (t.hits || 0) >= 11 ? '1px solid #16a34a' : '1px solid #fca5a5',
                                  color: (t.hits || 0) >= 11 ? '#15803d' : '#b91c1c',
                                }}
                              >
                                {t.hits ?? 0} pts • {formatBRL(Number(t.prize_won || 0))}
                              </span>

                            ) : (
                              <span style={{ color: '#a1a1aa', fontSize: '0.7rem' }}>Pendente</span>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteTicket(t.id)}
                              title="Excluir este bilhete"
                              style={{
                                background: 'none',
                                border: '1px solid #3f3f46',
                                borderRadius: '0.3rem',
                                padding: '0.12rem 0.4rem',
                                color: '#fca5a5',
                                fontSize: '0.68rem',
                                cursor: 'pointer',
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.26rem' }}>
                          {t.numbers.map((num) => {
                            const hit = drawnSet?.has(num);
                            return (
                              <span
                                key={num}
                                style={{
                                  padding: '0.16rem 0.4rem',
                                  borderRadius: '0.32rem',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  backgroundColor: hit ? '#16a34a' : '#120d18',
                                  border: hit ? '1px solid #86efac' : '1px solid #2e1538',
                                  color: '#fff',
                                }}
                              >
                                {pad2(num)}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
