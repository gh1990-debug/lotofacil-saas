'use client';

interface TicketItem {
  id: string;
  target_contest: number;
  numbers: number[];
  is_checked: boolean;
  hits: number | null;
  prize_won: number;
}

interface CycleItem {
  id: string;
  cycle_number: number;
  target_contests: number;
  contests_played: number;
  total_invested: number;
  total_won: number;
}

interface LedgerTabProps {
  activeCycle: CycleItem | null;
  recentTickets: TicketItem[];
  cycleGoalInput: number;
  setCycleGoalInput: (val: number) => void;
  updatingCycle: boolean;
  onCycleAction: (action: 'close_cycle' | 'update_target') => void;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function LedgerTab({
  activeCycle,
  recentTickets,
  cycleGoalInput,
  setCycleGoalInput,
  updatingCycle,
  onCycleAction,
}: LedgerTabProps) {
  const netProfit = activeCycle
    ? Number(activeCycle.total_won) - Number(activeCycle.total_invested)
    : 0;
  const activeGoal = activeCycle?.target_contests || cycleGoalInput;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div
        style={{
          padding: '1rem',
          borderRadius: '0.75rem',
          backgroundColor: '#18181b',
          border: '1px solid #27272a',
          fontSize: '0.85rem',
        }}
      >
        <h2 style={{ fontSize: '1rem', margin: '0 0 0.75rem 0', color: '#4ade80' }}>
          💰 Amostragem Ativa
        </h2>
        {activeCycle ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#a1a1aa' }}>Progresso:</span>
              <strong>
                {activeCycle.contests_played} / {activeGoal} concursos
              </strong>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#09090b',
                padding: '0.5rem',
                borderRadius: '0.5rem',
              }}
            >
              <span style={{ fontSize: '0.78rem', color: '#a1a1aa' }}>Alterar meta:</span>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={cycleGoalInput}
                  onChange={(e) => setCycleGoalInput(Math.max(1, Number(e.target.value)))}
                  style={{
                    width: '3.2rem',
                    padding: '0.25rem',
                    borderRadius: '0.35rem',
                    border: '1px solid #3f3f46',
                    backgroundColor: '#18181b',
                    color: '#fff',
                    textAlign: 'center',
                  }}
                />
                <button
                  type="button"
                  disabled={updatingCycle}
                  onClick={() => onCycleAction('update_target')}
                  style={{
                    padding: '0.3rem 0.6rem',
                    borderRadius: '0.35rem',
                    border: 'none',
                    backgroundColor: '#2563eb',
                    color: '#fff',
                    fontSize: '0.75rem',
                  }}
                >
                  Salvar
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#a1a1aa' }}>Investido:</span>
              <span>R$ {Number(activeCycle.total_invested).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#a1a1aa' }}>Prêmios:</span>
              <span style={{ color: '#4ade80' }}>
                R$ {Number(activeCycle.total_won).toFixed(2)}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                paddingTop: '0.5rem',
                borderTop: '1px solid #27272a',
                fontWeight: 800,
              }}
            >
              <span>Saldo:</span>
              <span style={{ color: netProfit >= 0 ? '#4ade80' : '#f87171' }}>
                R$ {netProfit.toFixed(2)}
              </span>
            </div>
            <button
              type="button"
              disabled={updatingCycle}
              onClick={() => onCycleAction('close_cycle')}
              style={{
                marginTop: '0.4rem',
                width: '100%',
                padding: '0.6rem',
                borderRadius: '0.5rem',
                border: '1px solid #3f3f46',
                backgroundColor: '#27272a',
                color: '#fca5a5',
                fontSize: '0.78rem',
              }}
            >
              🔄 Encerrar Amostragem e Zerar
            </button>
          </div>
        ) : (
          <p style={{ color: '#a1a1aa', margin: 0 }}>Nenhuma amostragem ativa.</p>
        )}
      </div>

      {recentTickets.map((t) => (
        <div
          key={t.id}
          style={{
            padding: '0.8rem',
            borderRadius: '0.75rem',
            backgroundColor: '#18181b',
            border: '1px solid #27272a',
            fontSize: '0.8rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.3rem' }}>
            <strong>Concurso #{t.target_contest}</strong>
            <span
              style={{
                color: !t.is_checked
                  ? '#fbbf24'
                  : (t.hits ?? 0) >= 11
                  ? '#4ade80'
                  : '#a1a1aa',
              }}
            >
              {!t.is_checked
                ? '⏳ Aguardando'
                : `${t.hits} acertos • R$ ${Number(t.prize_won).toFixed(2)}`}
            </span>
          </div>
          <div style={{ color: '#d4d4d8' }}>{t.numbers.map(pad2).join(' ')}</div>
        </div>
      ))}
    </div>
  );
}
