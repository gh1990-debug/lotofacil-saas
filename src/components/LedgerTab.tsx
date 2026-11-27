'use client';

import { formatBRL } from '@/lib/config/plans';

interface LedgerTabProps {
  activeCycle: {
    id: string;
    cycle_number: number;
    target_contests: number;
    contests_played: number;
    total_invested: number;
    total_won: number;
  } | null;
  recentTickets: Array<{
    id: string;
    target_contest: number;
    numbers: number[];
    is_checked: boolean;
    hits: number | null;
    prize_won: number;
  }>;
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
  const invested = Number(activeCycle?.total_invested || 0);
  const won = Number(activeCycle?.total_won || 0);
  const netProfit = won - invested;
  const contestsPlayed = Number(activeCycle?.contests_played || 0);
  const targetContests = Number(activeCycle?.target_contests || cycleGoalInput || 24);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
      {/* Meta de Concursos Sempre Visível e Editável */}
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
              padding: '0.55rem',
              borderRadius: '0.5rem',
              backgroundColor: '#09060d',
              border: '1px solid #2e1538',
            }}
          >
            <span style={{ display: 'block', fontSize: '0.68rem', color: '#a1a1aa' }}>
              Investido
            </span>
            <strong style={{ fontSize: '0.85rem', color: '#fca5a5' }}>
              {formatBRL(invested)}
            </strong>
          </div>

          <div
            style={{
              padding: '0.55rem',
              borderRadius: '0.5rem',
              backgroundColor: '#09060d',
              border: '1px solid #2e1538',
            }}
          >
            <span style={{ display: 'block', fontSize: '0.68rem', color: '#a1a1aa' }}>
              Prêmios
            </span>
            <strong style={{ fontSize: '0.85rem', color: '#86efac' }}>
              {formatBRL(won)}
            </strong>
          </div>

          <div
            style={{
              padding: '0.55rem',
              borderRadius: '0.5rem',
              backgroundColor: '#09060d',
              border: '1px solid #2e1538',
            }}
          >
            <span style={{ display: 'block', fontSize: '0.68rem', color: '#a1a1aa' }}>
              Saldo Líquido
            </span>
            <strong
              style={{
                fontSize: '0.85rem',
                color: netProfit >= 0 ? '#4ade80' : '#f87171',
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

      {/* Lista de Bilhetes Registrados no Livro-Caixa */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        <h3 style={{ fontSize: '0.92rem', margin: 0, color: '#e879f9' }}>
          📋 Meus Jogos Registrados ({recentTickets.length})
        </h3>

        {recentTickets.length === 0 ? (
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
            Nenhum bilhete salvo ainda. Gere seus jogos na aba <strong>Gerador</strong>, descarte os que não quiser e clique em <strong>Salvar Jogos Selecionados no Livro-Caixa</strong>.
          </div>
        ) : (
          recentTickets.map((t) => {
            const drawn = drawnNumbersMap[t.target_contest];
            const drawnSet = drawn ? new Set(drawn) : null;

            return (
              <div
                key={t.id}
                style={{
                  padding: '0.8rem',
                  borderRadius: '0.75rem',
                  backgroundColor: '#120d18',
                  border: '1px solid #3b1747',
                  fontSize: '0.78rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <strong style={{ color: '#f0abfc' }}>
                    Alvo #{t.target_contest} ({t.numbers.length} dez.)
                  </strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    {t.is_checked ? (
                      <span
                        style={{
                          padding: '0.15rem 0.45rem',
                          borderRadius: '0.3rem',
                          fontWeight: 800,
                          fontSize: '0.7rem',
                          backgroundColor: (t.hits || 0) >= 11 ? '#14532d' : '#27272a',
                          color: (t.hits || 0) >= 11 ? '#86efac' : '#d4d4d8',
                        }}
                      >
                        {t.hits} pts • {formatBRL(Number(t.prize_won || 0))}
                      </span>
                    ) : (
                      <span style={{ color: '#fbbf24', fontSize: '0.7rem' }}>
                        ⏳ Aguardando sorteio
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteTicket(t.id)}
                      style={{
                        background: 'none',
                        border: '1px solid #3f3f46',
                        borderRadius: '0.3rem',
                        padding: '0.15rem 0.4rem',
                        color: '#fca5a5',
                        fontSize: '0.68rem',
                        cursor: 'pointer',
                      }}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem' }}>
                  {t.numbers.map((num) => {
                    const hit = drawnSet?.has(num);
                    return (
                      <span
                        key={num}
                        style={{
                          padding: '0.18rem 0.42rem',
                          borderRadius: '0.35rem',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          backgroundColor: hit ? '#16a34a' : '#09060d',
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
            );
          })
        )}
      </div>
    </div>
  );
}
