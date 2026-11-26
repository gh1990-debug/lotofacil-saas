'use client';

import { useState } from 'react';

interface TicketItem {
  id: string;
  target_contest: number;
  mode?: string;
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
  drawnNumbersMap: Record<number, number[]>;
  cycleGoalInput: number;
  setCycleGoalInput: (val: number) => void;
  updatingCycle: boolean;
  onCycleAction: (action: 'close_cycle' | 'update_target') => void;
  onDeleteTicket: (ticketId: string) => void;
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

  const netProfit = activeCycle
    ? Number(activeCycle.total_won) - Number(activeCycle.total_invested)
    : 0;
  const activeGoal = activeCycle?.target_contests || cycleGoalInput;

  const groupedMap = new Map<number, TicketItem[]>();
  for (const t of recentTickets) {
    const list = groupedMap.get(t.target_contest) || [];
    list.push(t);
    groupedMap.set(t.target_contest, list);
  }
  const sortedContests = Array.from(groupedMap.keys()).sort((a, b) => b - a);

  function toggleContest(contestNum: number) {
    setExpandedContest((prev) => (prev === contestNum ? null : contestNum));
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ padding: '1rem', borderRadius: '0.75rem', backgroundColor: '#18181b', border: '1px solid #27272a', fontSize: '0.85rem' }}>
        <h2 style={{ fontSize: '1rem', margin: '0 0 0.75rem 0', color: '#4ade80' }}>💰 Performance Geral (Livro-Caixa)</h2>
        {activeCycle ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#a1a1aa' }}>Amostragem #{activeCycle.cycle_number}:</span>
              <strong>{activeCycle.contests_played} / {activeGoal} concursos</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#09090b', padding: '0.5rem', borderRadius: '0.5rem' }}>
              <span style={{ fontSize: '0.78rem', color: '#a1a1aa' }}>Alterar meta:</span>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <input type="number" min={1} max={200} value={cycleGoalInput} onChange={(e) => setCycleGoalInput(Math.max(1, Number(e.target.value)))} style={{ width: '3.2rem', padding: '0.25rem', borderRadius: '0.35rem', border: '1px solid #3f3f46', backgroundColor: '#18181b', color: '#fff', textAlign: 'center' }} />
                <button type="button" disabled={updatingCycle} onClick={() => onCycleAction('update_target')} style={{ padding: '0.3rem 0.6rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#2563eb', color: '#fff', fontSize: '0.75rem' }}>Salvar</button>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#a1a1aa' }}>Total Investido:</span><span>R$ {Number(activeCycle.total_invested).toFixed(2)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#a1a1aa' }}>Retorno em Prêmios:</span><span style={{ color: '#4ade80' }}>R$ {Number(activeCycle.total_won).toFixed(2)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.5rem', borderTop: '1px solid #27272a', fontWeight: 800 }}>
              <span>Saldo Líquido Total:</span>
              <span style={{ color: netProfit >= 0 ? '#4ade80' : '#f87171' }}>R$ {netProfit.toFixed(2)}</span>
            </div>
            <button type="button" disabled={updatingCycle} onClick={() => onCycleAction('close_cycle')} style={{ marginTop: '0.4rem', width: '100%', padding: '0.6rem', borderRadius: '0.5rem', border: '1px solid #3f3f46', backgroundColor: '#27272a', color: '#fca5a5', fontSize: '0.78rem' }}>
              🔄 Encerrar Amostragem e Zerar
            </button>
          </div>
        ) : (
          <p style={{ color: '#a1a1aa', margin: 0 }}>Nenhuma amostragem ativa.</p>
        )}
      </div>

      <h3 style={{ fontSize: '0.88rem', margin: '0.2rem 0', color: '#d4d4d8' }}>
        📂 Jogos Salvos por Concurso (Toque para abrir)
      </h3>

      {sortedContests.map((contestNum) => {
        const tickets = groupedMap.get(contestNum) || [];
        const isOpen = expandedContest === contestNum;
        const drawnList = drawnNumbersMap[contestNum] || [];
        const drawnSet = new Set(drawnList);
        const totalContestPrize = tickets.reduce((acc, item) => acc + Number(item.prize_won || 0), 0);
        const anyChecked = tickets.some((item) => item.is_checked);

        return (
          <div key={contestNum} style={{ borderRadius: '0.75rem', backgroundColor: '#18181b', border: isOpen ? '1px solid #4ade80' : '1px solid #27272a', overflow: 'hidden' }}>
            <button
              type="button"
              onClick={() => toggleContest(contestNum)}
              style={{ width: '100%', padding: '0.85rem 1rem', background: 'none', border: 'none', color: '#fafafa', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', textAlign: 'left' }}
            >
              <div>
                <strong style={{ fontSize: '0.9rem', color: '#4ade80' }}>Concurso #{contestNum}</strong>
                <span style={{ display: 'block', fontSize: '0.72rem', color: '#a1a1aa' }}>
                  {tickets.length} jogo(s) • {!anyChecked ? '⏳ Aguardando sorteio' : `Retorno: R$ ${totalContestPrize.toFixed(2)}`}
                </span>
              </div>
              <span style={{ fontSize: '0.85rem', color: '#a1a1aa' }}>{isOpen ? '▲ Fechar' : '▼ Abrir'}</span>
            </button>

            {isOpen && (
              <div style={{ padding: '0.75rem 1rem 1rem 1rem', borderTop: '1px solid #27272a', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {tickets.map((t, idx) => (
                  <div key={t.id} style={{ padding: '0.75rem', borderRadius: '0.6rem', backgroundColor: '#09090b', border: '1px solid #27272a', fontSize: '0.78rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                      <div>
                        <strong>Jogo #{pad2(idx + 1)}</strong>
                        <span style={{ marginLeft: '0.5rem', fontWeight: 700, color: !t.is_checked ? '#fbbf24' : (t.hits ?? 0) >= 11 ? '#4ade80' : '#a1a1aa' }}>
                          {!t.is_checked ? '⏳ Aguardando' : `${t.hits} acertos • R$ ${Number(t.prize_won).toFixed(2)}`}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={updatingCycle}
                        onClick={() => onDeleteTicket(t.id)}
                        style={{ background: 'none', border: '1px solid #3f3f46', borderRadius: '0.35rem', padding: '0.2rem 0.45rem', color: '#f87171', fontSize: '0.7rem', cursor: 'pointer' }}
                      >
                        🗑️ Excluir
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                      {t.numbers.map((num) => {
                        const hit = t.is_checked && drawnSet.has(num);
                        return (
                          <span
                            key={num}
                            style={{
                              padding: '0.2rem 0.4rem',
                              borderRadius: '0.3rem',
                              fontWeight: hit ? 800 : 500,
                              backgroundColor: hit ? '#16a34a' : '#18181b',
                              color: hit ? '#ffffff' : '#a1a1aa',
                              border: hit ? '1px solid #4ade80' : '1px solid #27272a',
                            }}
                          >
                            {pad2(num)}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {/* Linha de Conferência Rápida com as 15 Dezenas Sorteadas */}
                <div style={{ marginTop: '0.25rem', padding: '0.65rem 0.75rem', borderRadius: '0.6rem', backgroundColor: '#121215', border: '1px dashed #3f3f46', fontSize: '0.75rem' }}>
                  <strong style={{ display: 'block', color: '#a1a1aa', marginBottom: '0.3rem' }}>
                    🎯 Dezenas Sorteadas no Concurso #{contestNum}:
                  </strong>
                  {drawnList.length === 15 ? (
                    <span style={{ color: '#86efac', fontWeight: 700, letterSpacing: '0.04em' }}>
                      {drawnList.map(pad2).join(' - ')}
                    </span>
                  ) : (
                    <span style={{ color: '#fbbf24' }}>⏳ Resultado oficial ainda não cadastrado no sistema.</span>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
