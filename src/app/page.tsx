'use client';

import { useEffect, useState } from 'react';
import { TicketCard } from '@/components/TicketCard';
import { LedgerTab } from '@/components/LedgerTab';
import { DrawsTab } from '@/components/DrawsTab';

type GenerationMode = 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab';
type ActiveTab = 'gerador' | 'caixa' | 'sorteios';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export default function LotofacilApp() {
  const [tab, setTab] = useState<ActiveTab>('gerador');
  const [draws, setDraws] = useState<Array<{ contest_number: number; numbers: number[]; even_count: number; odd_count: number; frame_count: number; sum_total: number }>>([]);
  const [activeCycle, setActiveCycle] = useState<{ id: string; cycle_number: number; target_contests: number; contests_played: number; total_invested: number; total_won: number } | null>(null);
  const [recentTickets, setRecentTickets] = useState<Array<{ id: string; target_contest: number; numbers: number[]; is_checked: boolean; hits: number | null; prize_won: number }>>([]);

  const [mode, setMode] = useState<GenerationMode>('v4_1_elastic_full');
  const [ticketCount, setTicketCount] = useState(5);
  const [saveToLedger, setSaveToLedger] = useState(true);
  const [cycleGoalInput, setCycleGoalInput] = useState(24);
  const [updatingCycle, setUpdatingCycle] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [analysis, setAnalysis] = useState<{ state: string; targetContestNumber: number; excluded6: number[]; fixedNumbers: number[] } | null>(null);
  const [generatedTickets, setGeneratedTickets] = useState<number[][]>([]);
  const [copiedMsg, setCopiedMsg] = useState('');

  const [labMatrixSize, setLabMatrixSize] = useState(19);
  const [labFixedCount, setLabFixedCount] = useState(5);
  const [labDelta, setLabDelta] = useState(3);

  async function loadDashboard() {
    try {
      const res = await fetch('/api/dashboard', { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setDraws(data.draws || []);
        setActiveCycle(data.activeCycle || null);
        if (data.activeCycle?.target_contests) {
          setCycleGoalInput(Number(data.activeCycle.target_contests));
        }
        setRecentTickets(data.recentTickets || []);
      }
    } catch {
      // Silencioso
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleGenerate() {
    setGenerating(true);
    setGenError('');
    setCopiedMsg('');
    try {
      const payload: Record<string, unknown> = {
        mode,
        ticketCount,
        saveToLedger,
        cycleTargetContests: cycleGoalInput,
      };
      if (mode === 'custom_lab') {
        payload.customOptions = {
          matrixSize: labMatrixSize,
          fixedCount: labFixedCount,
          ticketCount,
          filters: {
            parity: true,
            frame: true,
            sum: true,
            consecutives: true,
            repeatedFromPrev: true,
            minDistanceDelta: labDelta,
          },
        };
      }
      const res = await fetch('/api/engine/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setAnalysis(data.analysis);
      setGeneratedTickets(data.tickets || []);
      await loadDashboard();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Erro ao gerar.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleCycleAction(action: 'close_cycle' | 'update_target') {
    if (!activeCycle) return;
    setUpdatingCycle(true);
    try {
      await fetch('/api/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          cycleId: activeCycle.id,
          targetContests: cycleGoalInput,
        }),
      });
      await loadDashboard();
    } finally {
      setUpdatingCycle(false);
    }
  }

  function copyAllTickets() {
    if (!generatedTickets.length || !analysis) return;
    const header = `🎯 LOTOFÁCIL #${analysis.targetContestNumber} (${analysis.state})\n`;
    const body = generatedTickets
      .map((t, i) => `Jogo ${pad2(i + 1)}: ${t.map(pad2).join(' ')}`)
      .join('\n');
    navigator.clipboard.writeText(header + body);
    setCopiedMsg('✅ Jogos copiados!');
    setTimeout(() => setCopiedMsg(''), 3000);
  }

  const latestDraw = draws.at(0);
  const presets = Array.of(6, 12, 24);
  const ticketPresets = Array.of(3, 5, 6, 10, 15);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#09090b', color: '#fafafa', fontFamily: 'sans-serif', paddingBottom: '5.5rem' }}>
      <header style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #27272a', backgroundColor: '#121215', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, zIndex: 10 }}>
        <div>
          <h1 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: '#4ade80' }}>LOTOFÁCIL ENGINE V4.1</h1>
          <span style={{ fontSize: '0.75rem', color: '#a1a1aa' }}>
            {latestDraw ? `Base: #${latestDraw.contest_number} • Alvo: #${latestDraw.contest_number + 1}` : 'Base vazia'}
          </span>
        </div>
        <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '0.25rem 0.6rem', borderRadius: '999px', backgroundColor: '#14532d', color: '#86efac' }}>ADM PRO</span>
      </header>

      <main style={{ padding: '1rem', maxWidth: '520px', margin: '0 auto' }}>
        {tab === 'gerador' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', backgroundColor: '#18181b', padding: '0.35rem', borderRadius: '0.75rem', border: '1px solid #27272a' }}>
              <button type="button" onClick={() => setMode('v4_1_elastic_full')} style={{ padding: '0.6rem 0.3rem', borderRadius: '0.5rem', border: 'none', fontSize: '0.75rem', fontWeight: 700, backgroundColor: mode === 'v4_1_elastic_full' ? '#16a34a' : 'transparent', color: mode === 'v4_1_elastic_full' ? '#fff' : '#a1a1aa' }}>V4.1 Elástico</button>
              <button type="button" onClick={() => setMode('v4_1_pure')} style={{ padding: '0.6rem 0.3rem', borderRadius: '0.5rem', border: 'none', fontSize: '0.75rem', fontWeight: 700, backgroundColor: mode === 'v4_1_pure' ? '#2563eb' : 'transparent', color: mode === 'v4_1_pure' ? '#fff' : '#a1a1aa' }}>V4.1 Puro</button>
              <button type="button" onClick={() => setMode('custom_lab')} style={{ padding: '0.6rem 0.3rem', borderRadius: '0.5rem', border: 'none', fontSize: '0.75rem', fontWeight: 700, backgroundColor: mode === 'custom_lab' ? '#9333ea' : 'transparent', color: mode === 'custom_lab' ? '#fff' : '#a1a1aa' }}>Laboratório</button>
            </div>

            {mode === 'custom_lab' && (
              <div style={{ padding: '0.85rem', borderRadius: '0.75rem', backgroundColor: '#18181b', border: '1px solid #27272a', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <strong>🧪 Parâmetros do Laboratório:</strong>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.45rem' }}>
                  <div>
                    <label style={{ fontSize: '0.68rem', color: '#a1a1aa' }}>Matriz (17-25)</label>
                    <input type="number" min={17} max={25} value={labMatrixSize} onChange={(e) => setLabMatrixSize(Number(e.target.value))} style={{ width: '100%', padding: '0.4rem', borderRadius: '0.4rem', backgroundColor: '#09090b', border: '1px solid #3f3f46', color: '#fff', boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.68rem', color: '#a1a1aa' }}>Fixas (0-10)</label>
                    <input type="number" min={0} max={10} value={labFixedCount} onChange={(e) => setLabFixedCount(Number(e.target.value))} style={{ width: '100%', padding: '0.4rem', borderRadius: '0.4rem', backgroundColor: '#09090b', border: '1px solid #3f3f46', color: '#fff', boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.68rem', color: '#a1a1aa' }}>Delta Δ</label>
                    <input type="number" min={0} max={5} value={labDelta} onChange={(e) => setLabDelta(Number(e.target.value))} style={{ width: '100%', padding: '0.4rem', borderRadius: '0.4rem', backgroundColor: '#09090b', border: '1px solid #3f3f46', color: '#fff', boxSizing: 'border-box' }} />
                  </div>
                </div>
              </div>
            )}

            <div style={{ padding: '0.8rem', borderRadius: '0.75rem', backgroundColor: '#18181b', border: '1px solid #27272a', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                <span>Quantidade de bilhetes:</span>
                <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                  {ticketPresets.map((q) => (
                    <button key={q} type="button" onClick={() => setTicketCount(q)} style={{ padding: '0.25rem 0.45rem', borderRadius: '0.35rem', border: '1px solid #3f3f46', backgroundColor: ticketCount === q ? '#16a34a' : '#09090b', color: '#fff', fontSize: '0.72rem' }}>{q}</button>
                  ))}
                  <input type="number" min={1} max={100} value={ticketCount} onChange={(e) => setTicketCount(Math.max(1, Number(e.target.value)))} style={{ width: '3rem', padding: '0.25rem', borderRadius: '0.35rem', border: '1px solid #3f3f46', backgroundColor: '#09090b', color: '#fff', textAlign: 'center', fontSize: '0.8rem' }} />
                </div>
              </div>
              <span style={{ fontSize: '0.68rem', color: '#71717a' }}>Tetos por plano: Semanal até 6 • Mensal até 15 • Anual até 30</span>
            </div>

                        <div style={{ padding: '0.8rem', borderRadius: '0.75rem', backgroundColor: '#18181b', border: '1px solid #27272a', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                <span>Registrar no Livro-Caixa (Amostragem)</span>
                <input type="checkbox" checked={saveToLedger} onChange={(e) => setSaveToLedger(e.target.checked)} style={{ width: '1.1rem', height: '1.1rem', accentColor: '#16a34a' }} />
              </label>
              {saveToLedger && !activeCycle && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '0.5rem', borderTop: '1px solid #27272a', fontSize: '0.78rem' }}>
                  <span style={{ color: '#a1a1aa' }}>Meta de concursos:</span>
                  <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                    {presets.map((p) => (
                      <button key={p} type="button" onClick={() => setCycleGoalInput(p)} style={{ padding: '0.25rem 0.45rem', borderRadius: '0.35rem', border: '1px solid #3f3f46', backgroundColor: cycleGoalInput === p ? '#16a34a' : '#09090b', color: '#fff', fontSize: '0.72rem' }}>{p}</button>
                    ))}
                    <input type="number" min={1} max={200} value={cycleGoalInput} onChange={(e) => setCycleGoalInput(Math.max(1, Number(e.target.value)))} style={{ width: '3rem', padding: '0.25rem', borderRadius: '0.35rem', border: '1px solid #3f3f46', backgroundColor: '#09090b', color: '#fff', textAlign: 'center', fontSize: '0.8rem' }} />
                  </div>
                </div>
              )}
            </div>

            <button type="button" onClick={handleGenerate} disabled={generating || draws.length === 0} style={{ width: '100%', padding: '1rem', borderRadius: '0.75rem', border: 'none', backgroundColor: generating || draws.length === 0 ? '#27272a' : '#16a34a', color: '#fff', fontSize: '1rem', fontWeight: 800 }}>
              {generating ? '⚙️ Calculando Entropia...' : draws.length === 0 ? '⚠️ Cadastre concursos primeiro' : `🚀 Gerar ${ticketCount} Jogo(s) #${latestDraw!.contest_number + 1}`}
            </button>

            {genError && <div style={{ padding: '0.8rem', borderRadius: '0.75rem', backgroundColor: '#450a0a', color: '#fca5a5', fontSize: '0.85rem' }}>❌ {genError}</div>}

            {analysis && (
              <div style={{ padding: '0.9rem', borderRadius: '0.75rem', backgroundColor: '#18181b', border: '1px solid #27272a', display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.8rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#a1a1aa' }}>Alvo #{analysis.targetContestNumber}</span>
                  <strong style={{ color: analysis.state === 'CACA' ? '#fdba74' : '#6ee7b7' }}>
                    {analysis.state === 'CACA' ? '🔥 MODO CAÇA' : analysis.state === 'CRUZEIRO' ? '🧭 MODO CRUZEIRO' : '🧪 LABORATÓRIO'}
                  </strong>
                </div>
                <div><strong style={{ color: '#f87171' }}>Excluídas: </strong>{analysis.excluded6.map(pad2).join(' - ')}</div>
                {analysis.fixedNumbers.length > 0 && <div><strong style={{ color: '#facc15' }}>Fixas: </strong>{analysis.fixedNumbers.map(pad2).join(' - ')}</div>}
              </div>
            )}

            {generatedTickets.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                <button type="button" onClick={copyAllTickets} style={{ width: '100%', padding: '0.75rem', borderRadius: '0.65rem', border: '1px solid #3f3f46', backgroundColor: '#27272a', color: '#fff', fontSize: '0.85rem', fontWeight: 700 }}>
                  📋 Copiar Todos os {generatedTickets.length} Jogos
                </button>
                {copiedMsg && <div style={{ textAlign: 'center', fontSize: '0.8rem', color: '#4ade80' }}>{copiedMsg}</div>}
                {generatedTickets.map((t, idx) => (
                  <TicketCard key={idx} index={idx} ticket={t} fixedNumbers={analysis?.fixedNumbers || []} />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'caixa' && (
          <LedgerTab
            activeCycle={activeCycle}
            recentTickets={recentTickets}
            cycleGoalInput={cycleGoalInput}
            setCycleGoalInput={setCycleGoalInput}
            updatingCycle={updatingCycle}
            onCycleAction={handleCycleAction}
          />
        )}

        {tab === 'sorteios' && <DrawsTab draws={draws} onRefresh={loadDashboard} />}
      </main>

      <nav style={{ position: 'fixed', bottom: 0, left: 0, right: 0, backgroundColor: '#121215', borderTop: '1px solid #27272a', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', padding: '0.55rem 0', zIndex: 20 }}>
        <button type="button" onClick={() => setTab('gerador')} style={{ background: 'none', border: 'none', color: tab === 'gerador' ? '#4ade80' : '#a1a1aa', fontSize: '0.8rem', fontWeight: 700 }}>🎯 Gerador</button>
        <button type="button" onClick={() => setTab('caixa')} style={{ background: 'none', border: 'none', color: tab === 'caixa' ? '#4ade80' : '#a1a1aa', fontSize: '0.8rem', fontWeight: 700 }}>💰 Livro-Caixa</button>
        <button type="button" onClick={() => setTab('sorteios')} style={{ background: 'none', border: 'none', color: tab === 'sorteios' ? '#4ade80' : '#a1a1aa', fontSize: '0.8rem', fontWeight: 700 }}>📊 Sorteios</button>
      </nav>
    </div>
  );
}
