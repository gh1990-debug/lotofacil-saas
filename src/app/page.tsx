'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { AuthScreen } from '@/components/AuthScreen';
import { PlanModal } from '@/components/PlanModal';
import { TicketCard } from '@/components/TicketCard';
import { LedgerTab } from '@/components/LedgerTab';
import { DrawsTab } from '@/components/DrawsTab';
import { ExternalTicketBox } from '@/components/ExternalTicketBox';
import { AdminUsersPanel } from '@/components/AdminUsersPanel';
import { ExportBar } from '@/components/ExportBar';
import { InstallAppBanner } from '@/components/InstallAppBanner';
import { QuickCheckerModal } from '@/components/QuickCheckerModal';
import {
  getPlanById,
  SUPPORT_CONTACTS,
  TICKET_SIZE_METRICS,
} from '@/lib/config/plans';

type GenerationMode = 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab' | 'sniper_15';
type ActiveTab = 'gerador' | 'caixa' | 'sorteios';
interface ModeResult {
  analysis: {
    state: string;
    stateReason?: string;
    targetContestNumber: number;
    eiNumbers?: number[];
    excluded6: number[];
    fixedNumbers: number[];
    leaders?: number[];
    satellites?: number[];
    convergenceIndex?: number;
    batchNumber?: number;
    diversifyBolao?: boolean;
    bankrollSensor?: {
      signal: 'GREEN' | 'YELLOW' | 'BLUE';
      title: string;
      recommendation: string;
    };
    exhaustedBlocked?: number[];
    auditSummary?: {
      regime: string;
      matrizAtiva: number[];
      excluidas: number[];
      fixasAplicadas: number[];
      exauridasBloqueadas: number[];
      minDeltaEncontrado: number;
    };
  };
  tickets: number[][];
}

const SESSION_STATE_KEY = 'loto_engine_v45_session_v1';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}
export default function LotoEngineApp() {
  const [authLoading, setAuthLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>('');

  const [tab, setTab] = useState<ActiveTab>('gerador');
  const [profile, setProfile] = useState<{
    is_admin: boolean;
    plan_tier: string;
    scheduled_plan_tier: string | null;
    subscription_status: string;
    subscription_expires_at: string | null;
  } | null>(null);
  const [paywallEnabled, setPaywallEnabled] = useState(false);

  const [draws, setDraws] = useState<Array<{ contest_number: number; numbers: number[]; even_count: number; odd_count: number; frame_count: number; sum_total: number }>>([]);
  const [drawnNumbersMap, setDrawnNumbersMap] = useState<Record<number, number[]>>({});
  const [activeCycle, setActiveCycle] = useState<{ id: string; cycle_number: number; target_contests: number; contests_played: number; total_invested: number; total_won: number } | null>(null);
  const [recentTickets, setRecentTickets] = useState<Array<{ id: string; target_contest: number; numbers: number[]; is_checked: boolean; hits: number | null; prize_won: number }>>([]);

  const [mode, setMode] = useState<GenerationMode>('v4_1_pure');
  const [ticketCount, setTicketCount] = useState(10);
  const [ticketCountText, setTicketCountText] = useState('10');
  const [ticketSize, setTicketSize] = useState(15);
  const [diversifyBolao, setDiversifyBolao] = useState(false);
  const [batchCounter, setBatchCounter] = useState<Record<string, number>>({});
  const [cycleGoalInput, setCycleGoalInput] = useState(24);
  const [updatingCycle, setUpdatingCycle] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [savingSelected, setSavingSelected] = useState(false);
  const [genError, setGenError] = useState('');
  const [sniperAlert, setSniperAlert] = useState('');
  const [resultsByMode, setResultsByMode] = useState<Partial<Record<GenerationMode, ModeResult>>>({});
  const [copiedMsg, setCopiedMsg] = useState('');
  const [showSupport, setShowSupport] = useState(false);
  const [showPlanModal, setShowPlanModal] = useState(false);

  const [labMatrixSize, setLabMatrixSize] = useState(19);
  const [labMatrixText, setLabMatrixText] = useState('19');
  const [labFixedCount, setLabFixedCount] = useState(5);
  const [labFixedText, setLabFixedText] = useState('5');
  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [showQuickChecker, setShowQuickChecker] = useState(false);
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [backtestData, setBacktestData] = useState<{
    summary: { testedContests: number; avgMatrixHits: number; totalPrizeTickets: number; tickets14Or15: number };
    rounds: Array<{ contestNumber: number; state: string; matrixHits: number; bestTicketHits: number; tickets11: number; tickets12: number; tickets13: number; tickets14: number; tickets15: number }>;
  } | null>(null);

  useEffect(() => {
    try {
      const savedRaw = sessionStorage.getItem(SESSION_STATE_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw);
        if (parsed.tab) setTab(parsed.tab);
        if (parsed.mode) setMode(parsed.mode);
        if (typeof parsed.ticketCount === 'number') {
          setTicketCount(parsed.ticketCount);
          setTicketCountText(String(parsed.ticketCount));
        }
        if (typeof parsed.ticketSize === 'number') setTicketSize(parsed.ticketSize);
        if (typeof parsed.diversifyBolao === 'boolean') setDiversifyBolao(parsed.diversifyBolao);
        if (parsed.batchCounter) setBatchCounter(parsed.batchCounter);
        if (parsed.resultsByMode) setResultsByMode(parsed.resultsByMode);
        if (typeof parsed.labMatrixSize === 'number') {
          setLabMatrixSize(parsed.labMatrixSize);
          setLabMatrixText(String(parsed.labMatrixSize));
        }
        if (typeof parsed.labFixedCount === 'number') {
          setLabFixedCount(parsed.labFixedCount);
          setLabFixedText(String(parsed.labFixedCount));
        }
      }
    } catch {
      // Silencioso
    } finally {
      setSessionHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!sessionHydrated) return;
    try {
      sessionStorage.setItem(
        SESSION_STATE_KEY,
        JSON.stringify({
          tab,
          mode,
          ticketCount,
          ticketSize,
          diversifyBolao,
          batchCounter,
          resultsByMode,
          labMatrixSize,
          labFixedCount,
        })
      );
    } catch {
      // Silencioso
    }
  }, [
    sessionHydrated,
    tab,
    mode,
    ticketCount,
    ticketSize,
    diversifyBolao,
    batchCounter,
    resultsByMode,
    labMatrixSize,
    labFixedCount,
  ]);
  useEffect(() => {
    supabaseBrowser.auth.getSession().then(({ data }) => {
      const u = data.session?.user;
      setUserId(u?.id ?? null);
      setUserEmail(u?.email ?? '');
      setAuthLoading(false);
    });

    const { data: listener } = supabaseBrowser.auth.onAuthStateChange((_event, session) => {
      const u = session?.user;
      setUserId(u?.id ?? null);
      setUserEmail(u?.email ?? '');
      setAuthLoading(false);
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  async function loadDashboard(uid?: string) {
    const targetUid = uid || userId;
    if (!targetUid) return;
    try {
      const res = await fetch(`/api/dashboard?userId=${encodeURIComponent(targetUid)}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setProfile(data.profile || null);
        setPaywallEnabled(Boolean(data.settings?.paywall_enabled));
        setDraws(data.draws || []);
        setDrawnNumbersMap(data.drawnNumbersMap || {});
        setActiveCycle(data.activeCycle || null);
        if (data.activeCycle?.target_contests) {
          setCycleGoalInput(Number(data.activeCycle.target_contests));
        }
        setRecentTickets(data.recentTickets || []);
        const hasSavedMode = Boolean(sessionStorage.getItem(SESSION_STATE_KEY));
        if (!hasSavedMode) {
          const p = getPlanById(data.profile?.plan_tier || 'weekly');
          if (data.profile?.is_admin || p.allowElasticEngine) {
            setMode('v4_1_elastic_full');
          }
        }
      }
    } catch {
      // Silencioso
    }
  }

  useEffect(() => {
    if (userId) {
      loadDashboard(userId);
    }
  }, [userId]);
  async function handleGenerate() {
    if (!userId) return;
    const validTicketCount = Math.max(1, Math.min(maxPerClick, Number(ticketCountText) || ticketCount || 1));
    setTicketCount(validTicketCount);
    setTicketCountText(String(validTicketCount));

    const validMatrix = Math.max(17, Math.min(25, Number(labMatrixText) || labMatrixSize || 19));
    const validFixed = Math.max(0, Math.min(10, Number(labFixedText) || 0));
    setLabMatrixSize(validMatrix);
    setLabMatrixText(String(validMatrix));
    setLabFixedCount(validFixed);
    setLabFixedText(String(validFixed));

    setGenerating(true);
    setGenError('');
    setSniperAlert('');
    setCopiedMsg('');
    try {
      const latestContest = draws.at(0)?.contest_number || 0;
      const batchKey = `${mode}_${latestContest}`;
      const nextBatchNum = (batchCounter[batchKey] || 0) + 1;

      const payload: Record<string, unknown> = {
        userId,
        mode,
        ticketCount: validTicketCount,
        ticketSize,
        diversifyBolao,
        batchNumber: nextBatchNum,
        saveToLedger: false,
        cycleTargetContests: cycleGoalInput,
      };
      if (mode === 'custom_lab') {
        payload.customOptions = {
          matrixSize: validMatrix,
          fixedCount: validFixed,
          ticketCount: validTicketCount,
          ticketSize,
          diversifyBolao,
          batchNumber: nextBatchNum,
        };
      }
      const res = await fetch('/api/engine/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const rawText = await res.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('O servidor demorou para responder. Tente novamente em instantes.');
      }
      if (!data.success) throw new Error(data.error);
      setResultsByMode((prev) => ({
        ...prev,
        [mode]: { analysis: data.analysis, tickets: data.tickets || [] },
      }));
      setBatchCounter((prev) => ({
        ...prev,
        [batchKey]: nextBatchNum,
      }));
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Erro ao gerar.');
    } finally {
      setGenerating(false);
    }
  }
  async function handleRunBacktest() {
    setBacktestLoading(true);
    setGenError('');
    try {
      const res = await fetch('/api/engine/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: mode === 'v4_1_pure' ? 'v4_1_pure' : 'v4_1_elastic_full',
          ticketsPerContest: 10,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setBacktestData({ summary: data.summary, rounds: data.rounds });
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Erro no backtest.');
    } finally {
      setBacktestLoading(false);
    }
  }

  function handleRemoveGeneratedTicket(idxToRemove: number) {
    setResultsByMode((prev) => {
      const existing = prev[mode];
      if (!existing) return prev;
      return {
        ...prev,
        [mode]: {
          ...existing,
          tickets: existing.tickets.filter((_, idx) => idx !== idxToRemove),
        },
      };
    });
  }

  async function handleSaveSelectedToLedger() {
    if (!userId || !currentResult || currentResult.tickets.length === 0) return;
    setSavingSelected(true);
    setGenError('');
    setCopiedMsg('');
    try {
      const ticketsText = currentResult.tickets.map((t) => t.map(pad2).join(' ')).join('\n');
      const res = await fetch('/api/tickets/external', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          targetContest: currentResult.analysis.targetContestNumber,
          strategyMode: mode,
          ticketsText,
          cycleTargetContests: cycleGoalInput,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Erro ao salvar jogos.');
      setCopiedMsg(`✅ ${data.savedCount} jogo(s) salvo(s) no Livro-Caixa!`);
      await loadDashboard(userId);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Erro ao salvar jogos selecionados.');
    } finally {
      setSavingSelected(false);
    }
  }

  async function handleDashboardAction(extraPayload: Record<string, unknown>) {
    if (!userId) return;
    setUpdatingCycle(true);
    try {
      await fetch('/api/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, ...extraPayload }),
      });
      await loadDashboard(userId);
    } finally {
      setUpdatingCycle(false);
    }
  }

  async function handleLogout() {
    sessionStorage.removeItem(SESSION_STATE_KEY);
    await supabaseBrowser.auth.signOut();
    setUserId(null);
    setProfile(null);
    setResultsByMode({});
  }
  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', backgroundColor: '#f7f4fb', color: '#6b21a8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'sans-serif' }}>
        Carregando LOTO ENGINE...
      </div>
    );
  }

  if (!userId) {
    return <AuthScreen />;
  }

  const isAdmin = Boolean(profile?.is_admin);
  const currentPlan = getPlanById(profile?.plan_tier || 'weekly');

  if (!isAdmin && paywallEnabled && profile && profile.subscription_status !== 'active') {
    return (
      <PlanModal
        isOpen={true}
        onClose={() => {}}
        onLogout={handleLogout}
        lockedMode={true}
        userId={userId}
        userEmail={userEmail}
        currentPlanId={currentPlan.id}
        scheduledPlanId={profile?.scheduled_plan_tier || null}
        expiresAt={profile?.subscription_expires_at || null}
        paywallEnabled={paywallEnabled}
        onPlanUpdated={() => loadDashboard(userId)}
      />
    );
  }

  const elasticUnlocked = isAdmin || currentPlan.allowElasticEngine;
  const maxPerClick = isAdmin ? 100 : currentPlan.maxTicketsPerClick;
  const maxTicketSize = isAdmin ? 20 : currentPlan.maxTicketSize;

  const currentResult = resultsByMode[mode];
  const latestDraw = draws.at(0);
  const nextContestNum = latestDraw ? latestDraw.contest_number + 1 : 1;
  const defaultSizeMetric = TICKET_SIZE_METRICS;
  const sizeMetric = TICKET_SIZE_METRICS[ticketSize] || defaultSizeMetric;
  const sizeOptions = Array.of(15, 16, 17, 18, 19, 20);

  const upcomingEngineState: 'CACA' | 'CRUZEIRO' = (() => {
    if (draws.length < 2) return 'CRUZEIRO';
    const chrono = [...draws].sort((a, b) => a.contest_number - b.contest_number);
    let st: 'CACA' | 'CRUZEIRO' = 'CRUZEIRO';
    for (let i = 1; i < chrono.length; i++) {
      const prevSet = new Set(chrono.at(i - 1)!.numbers);
      const currNums = chrono.at(i)!.numbers;
      const rep = currNums.filter((n) => prevSet.has(n)).length;
      const absRet = 15 - rep;
      if (rep >= 10 || absRet <= 5) st = 'CACA';
      else if (absRet >= 8) st = 'CRUZEIRO';
    }
    return st;
  })();

  const modeHumanLabel =
    mode === 'sniper_15'
      ? 'Sniper15 (Tridente Caça)'
      : mode === 'v4_1_elastic_full'
      ? 'Motor 4.1 Elástico'
      : mode === 'v4_1_pure'
      ? 'Motor 4.1 Puro'
      : 'Laboratório Autoral';

  function handleSelectSniperTab() {
    setGenError('');
    if (!isAdmin) {
      setSniperAlert('🔒 Modo Sniper15 em testes exclusivos para administração.');
      return;
    }
    if (upcomingEngineState !== 'CACA') {
      setSniperAlert('⏳ Sniper15 bloqueado: aguarde a ativação do MODO CAÇA (compressão) para disparar.');
      return;
    }
    setSniperAlert('');
    setMode('sniper_15');
    if (ticketCount > 12) {
      setTicketCount(8);
      setTicketCountText('8');
    }
  }
  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#07050a', color: '#fafafa', fontFamily: 'sans-serif', paddingBottom: '5.5rem' }}>
      <InstallAppBanner />

      <QuickCheckerModal
        isOpen={showQuickChecker}
        onClose={() => setShowQuickChecker(false)}
        tickets={currentResult?.tickets || []}
        targetContest={currentResult?.analysis.targetContestNumber || nextContestNum}
      />

      <PlanModal
        isOpen={showPlanModal}
        onClose={() => setShowPlanModal(false)}
        userId={userId}
        userEmail={userEmail}
        currentPlanId={currentPlan.id}
        scheduledPlanId={profile?.scheduled_plan_tier || null}
        expiresAt={profile?.subscription_expires_at || null}
        paywallEnabled={paywallEnabled}
        onPlanUpdated={() => loadDashboard(userId)}
      />

      <header style={{ padding: '0.9rem 1.15rem', borderBottom: '1px solid #3b1747', backgroundColor: '#120d18', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, zIndex: 10 }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'baseline', gap: '0.35rem' }}>
            <h1 style={{ fontSize: '1.1rem', fontWeight: 900, margin: 0, color: '#e879f9' }}>LOTO ENGINE</h1>
            <span style={{ fontSize: '0.6rem', color: '#c084fc', fontWeight: 700 }}>v4.5 FINAL</span>
          </div>
          <span style={{ display: 'block', fontSize: '0.72rem', color: '#a1a1aa' }}>
            {latestDraw ? `Base: #${latestDraw.contest_number} • Alvo: #${nextContestNum}` : 'Aguardando sorteios'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <button type="button" onClick={() => setShowSupport(!showSupport)} style={{ background: 'none', border: '1px solid #3b1747', borderRadius: '0.4rem', padding: '0.25rem 0.5rem', color: '#d8b4fe', fontSize: '0.7rem', cursor: 'pointer' }}>
            💬 Suporte
          </button>
          <button type="button" onClick={() => setShowPlanModal(true)} style={{ border: '1px solid #e879f9', borderRadius: '999px', padding: '0.25rem 0.6rem', backgroundColor: isAdmin ? '#930089' : '#1e1b4b', color: '#fff', fontSize: '0.68rem', fontWeight: 800, cursor: 'pointer' }}>
            {isAdmin ? '👑 ADM PRO' : `⚙️ ${currentPlan.name.replace('Plano ', '').toUpperCase()}`}
          </button>
          <button type="button" onClick={handleLogout} style={{ background: 'none', border: '1px solid #3f3f46', borderRadius: '0.4rem', padding: '0.25rem 0.45rem', color: '#fca5a5', fontSize: '0.68rem', cursor: 'pointer' }}>
            Sair
          </button>
        </div>
      </header>
      <main style={{ padding: '1rem', maxWidth: '520px', margin: '0 auto' }}>
        {showSupport && (
          <div style={{ marginBottom: '0.9rem', padding: '0.85rem', borderRadius: '0.75rem', backgroundColor: '#1d1129', border: '1px solid #930089', fontSize: '0.8rem' }}>
            <strong style={{ color: '#f0abfc', display: 'block', marginBottom: '0.25rem' }}>💬 Suporte Oficial LOTO ENGINE</strong>
            <span style={{ color: '#e4e4e7', display: 'block', marginBottom: '0.5rem' }}>
              Dúvidas sobre sua assinatura ou conferência? Fale conosco:
            </span>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#09060d', padding: '0.5rem 0.65rem', borderRadius: '0.45rem' }}>
              <span style={{ color: '#e879f9', fontWeight: 700, fontSize: '0.78rem' }}>{SUPPORT_CONTACTS.supportEmail}</span>
              <button type="button" onClick={() => { navigator.clipboard.writeText(SUPPORT_CONTACTS.supportEmail); setCopiedMsg('✅ E-mail copiado!'); setTimeout(() => setCopiedMsg(''), 3000); }} style={{ padding: '0.25rem 0.5rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#930089', color: '#fff', fontSize: '0.7rem', cursor: 'pointer' }}>
                Copiar
              </button>
            </div>
          </div>
        )}

        {isAdmin && (
          <>
            <div style={{ marginBottom: '0.9rem', padding: '0.75rem 0.9rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #3b1747', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem' }}>
              <span>🔒 Cobrança de Assinatura (Paywall):</span>
              <button type="button" disabled={updatingCycle} onClick={() => handleDashboardAction({ action: 'toggle_paywall', paywallEnabled: !paywallEnabled })} style={{ padding: '0.3rem 0.65rem', borderRadius: '999px', border: 'none', fontWeight: 800, backgroundColor: paywallEnabled ? '#16a34a' : '#3f3f46', color: '#fff', cursor: 'pointer' }}>
                {paywallEnabled ? 'ATIVADO' : 'DESLIGADO (Livre)'}
              </button>
            </div>
            <AdminUsersPanel adminId={userId} />
          </>
        )}
        {tab === 'gerador' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.28rem', backgroundColor: '#120d18', padding: '0.32rem', borderRadius: '0.75rem', border: '1px solid #3b1747' }}>
              <button type="button" onClick={() => { setMode('v4_1_elastic_full'); setGenError(''); setSniperAlert(''); }} style={{ padding: '0.55rem 0.2rem', borderRadius: '0.5rem', border: 'none', fontSize: '0.7rem', fontWeight: 700, backgroundColor: mode === 'v4_1_elastic_full' ? '#930089' : 'transparent', color: mode === 'v4_1_elastic_full' ? '#fff' : '#a1a1aa' }}>
                {elasticUnlocked ? '⚡ Elástico' : '🔒 Elástico'}
              </button>
              <button type="button" onClick={() => { setMode('v4_1_pure'); setGenError(''); setSniperAlert(''); }} style={{ padding: '0.55rem 0.2rem', borderRadius: '0.5rem', border: 'none', fontSize: '0.7rem', fontWeight: 700, backgroundColor: mode === 'v4_1_pure' ? '#7e22ce' : 'transparent', color: mode === 'v4_1_pure' ? '#fff' : '#a1a1aa' }}>
                🎯 Puro
              </button>
              <button type="button" onClick={() => { setMode('custom_lab'); setGenError(''); setSniperAlert(''); }} style={{ padding: '0.55rem 0.2rem', borderRadius: '0.5rem', border: 'none', fontSize: '0.7rem', fontWeight: 700, backgroundColor: mode === 'custom_lab' ? '#6b21a8' : 'transparent', color: mode === 'custom_lab' ? '#fff' : '#a1a1aa' }}>
                🧪 Lab
              </button>
              <button
                type="button"
                onClick={handleSelectSniperTab}
                style={{
                  padding: '0.55rem 0.2rem',
                  borderRadius: '0.5rem',
                  border: mode === 'sniper_15' ? '1px solid #facc15' : 'none',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  backgroundColor: mode === 'sniper_15' ? '#b45309' : 'transparent',
                  color: mode === 'sniper_15' ? '#fff' : !isAdmin ? '#a1a1aa' : upcomingEngineState === 'CACA' ? '#b45309' : '#71717a',
                  cursor: 'pointer',
                }}
              >
                {!isAdmin
                  ? '🔒 Sniper15'
                  : upcomingEngineState === 'CACA'
                  ? '🎯 Sniper15'
                  : '⏳ Sniper15'}
              </button>
            </div>

            {sniperAlert && (
              <div style={{ padding: '0.65rem 0.8rem', borderRadius: '0.6rem', backgroundColor: '#fefce8', border: '1px solid #facc15', color: '#854d0e', fontSize: '0.76rem', fontWeight: 700 }}>
                {sniperAlert}
              </div>
            )}

            <div style={{ padding: '0.85rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #3b1747', fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {mode === 'sniper_15' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: '#b45309' }}>🎯 Sniper15 — Tridente de Compressão (ADM PRO)</strong>
                    <span style={{ backgroundColor: '#dcfce7', color: '#15803d', padding: '0.15rem 0.45rem', borderRadius: '0.3rem', fontSize: '0.68rem', fontWeight: 800 }}>Funil 3.500</span>
                  </div>
                  <span style={{ color: '#3f3f46' }}>
                    Matriz expandida de 20 dezenas + Núcleo Tridente (3 Fixas em 3 linhas diferentes) + seleção cirúrgica por cobertura de ternos inéditos (sugestão: 6 a 12 cartões).
                  </span>
                </>
              )}
              {mode === 'v4_1_elastic_full' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: '#f0abfc' }}>⚡ Perfil Ofensivo (Calibragem Soberana 2 / 4)</strong>
                    <span style={{ backgroundColor: '#14532d', color: '#86efac', padding: '0.15rem 0.45rem', borderRadius: '0.3rem', fontSize: '0.68rem', fontWeight: 800 }}>+1.900% concentração</span>
                  </div>
                  <span style={{ color: '#d4d4d8' }}>
                    Exatamente 4 Fixas no Modo Caça (máx 2/linha) ou 2 Fixas no Modo Cruzeiro (máx 1/linha) validadas pelo Ritmo de 8 Jogos + Freio de Exaustão.
                  </span>
                  {!elasticUnlocked && (
                    <button type="button" onClick={() => setShowPlanModal(true)} style={{ marginTop: '0.35rem', padding: '0.45rem', borderRadius: '0.45rem', border: '1px solid #e879f9', backgroundColor: '#1d1129', color: '#f0abfc', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}>
                      🔒 Exclusivo a partir do Plano Mensal — Toque para liberar agora
                    </button>
                  )}
                </>
              )}
              {mode === 'v4_1_pure' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: '#e879f9' }}>🎯 Perfil Recorrente (0 Fixas • Teto 80%)</strong>
                    <span style={{ backgroundColor: '#14532d', color: '#86efac', padding: '0.15rem 0.45rem', borderRadius: '0.3rem', fontSize: '0.68rem', fontWeight: 800 }}>+842% densidade</span>
                  </div>
                  <span style={{ color: '#d4d4d8' }}>
                    Zero fixas com distribuição bifásica (70% Ataque + 30% Defesa), teto anti-monopólio de 80% e cobertura gulosa Set-Cover.
                  </span>
                </>
              )}
              {mode === 'custom_lab' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: '#c084fc' }}>🧪 Estratégia Autoral Blindada</strong>
                    <span style={{ backgroundColor: '#14532d', color: '#86efac', padding: '0.15rem 0.45rem', borderRadius: '0.3rem', fontSize: '0.68rem', fontWeight: 800 }}>Até +1.900% filtragem</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginTop: '0.25rem' }}>
                    <div>
                      <label style={{ fontSize: '0.7rem', color: '#a1a1aa' }}>Matriz (17 a 25)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={labMatrixText}
                        onChange={(e) => {
                          const d = e.target.value.replace(/\D/g, '');
                          setLabMatrixText(d);
                          if (d !== '') setLabMatrixSize(Math.min(25, Math.max(17, Number(d))));
                        }}
                        onBlur={() => {
                          const v = Math.min(25, Math.max(17, Number(labMatrixText) || 19));
                          setLabMatrixSize(v);
                          setLabMatrixText(String(v));
                        }}
                        style={{ width: '100%', padding: '0.45rem', borderRadius: '0.4rem', backgroundColor: '#ffffff', border: '1px solid #930089', color: '#581c87', boxSizing: 'border-box', fontWeight: 800 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.7rem', color: '#a1a1aa' }}>Fixas (0 a 10)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={labFixedText}
                        onChange={(e) => {
                          const d = e.target.value.replace(/\D/g, '');
                          setLabFixedText(d);
                          if (d !== '') setLabFixedCount(Math.min(10, Math.max(0, Number(d))));
                        }}
                        onBlur={() => {
                          const v = Math.min(10, Math.max(0, Number(labFixedText) || 0));
                          setLabFixedCount(v);
                          setLabFixedText(String(v));
                        }}
                        style={{ width: '100%', padding: '0.45rem', borderRadius: '0.4rem', backgroundColor: '#ffffff', border: '1px solid #930089', color: '#581c87', boxSizing: 'border-box', fontWeight: 800 }}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

                        <div style={{ padding: '0.8rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #3b1747', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                <span>Dezenas por cartão:</span>
                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  {sizeOptions.map((sz) => {
                    const unlocked = isAdmin || sz <= maxTicketSize;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setTicketSize(sz)}
                        style={{
                          padding: '0.28rem 0.45rem',
                          borderRadius: '0.35rem',
                          border: ticketSize === sz ? '1.5px solid #e879f9' : '1px solid #3b1747',
                          backgroundColor: ticketSize === sz ? '#930089' : '#09060d',
                          color: unlocked ? '#fff' : '#a1a1aa',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {unlocked ? sz : `${sz}🔒`}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem' }}>
                <span style={{ color: '#86efac', fontWeight: 700 }}>🚀 {sizeMetric.gainLabel}</span>
                {!isAdmin && ticketSize > maxTicketSize && (
                  <button type="button" onClick={() => setShowPlanModal(true)} style={{ background: 'none', border: 'none', color: '#f0abfc', fontWeight: 700, fontSize: '0.7rem', cursor: 'pointer', textDecoration: 'underline' }}>
                    Liberar ({sizeMetric.minPlanLabel})
                  </button>
                )}
              </div>
            </div>

            <div style={{ padding: '0.8rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #3b1747', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                <span>Cartões neste clique (Máx: {maxPerClick}):</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={ticketCountText}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    setTicketCountText(digits);
                    if (digits !== '') {
                      setTicketCount(Math.max(1, Math.min(maxPerClick, Number(digits))));
                    }
                  }}
                  onBlur={() => {
                    const valid = Math.max(1, Math.min(maxPerClick, Number(ticketCountText) || 1));
                    setTicketCount(valid);
                    setTicketCountText(String(valid));
                  }}
                  style={{ width: '3.8rem', padding: '0.32rem', borderRadius: '0.4rem', border: '1.5px solid #930089', backgroundColor: '#ffffff', color: '#581c87', textAlign: 'center', fontSize: '0.86rem', fontWeight: 800 }}
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '0.5rem', borderTop: '1px solid #2e1538', fontSize: '0.78rem', cursor: 'pointer' }}>
                <div>
                  <strong style={{ color: '#f0abfc', display: 'block' }}>🛡️ Diversificar Lotes Múltiplos (Bolão)</strong>
                  <span style={{ color: '#a1a1aa', fontSize: '0.68rem' }}>
                    Mantém as 2 térmicas ei e rotaciona pelo menos 2 fixas a partir do 2º lote no mesmo concurso.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={diversifyBolao}
                  onChange={(e) => setDiversifyBolao(e.target.checked)}
                  style={{ width: '1.15rem', height: '1.15rem', accentColor: '#930089', flexShrink: 0, marginLeft: '0.5rem' }}
                />
              </label>
            </div>

            <ExternalTicketBox
              key={mode}
              mode={mode}
              defaultContest={nextContestNum}
              maxTicketSize={maxTicketSize}
              cycleGoalInput={cycleGoalInput}
              onSaved={() => loadDashboard(userId)}
            />

            {/* Faixa compacta de regime acima do botão + Botão 3D Compacto com Profundidade */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {draws.length > 0 && (
                <div
                  style={{
                    textAlign: 'center',
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    letterSpacing: '0.04em',
                    padding: '0.28rem 0.65rem',
                    borderRadius: '0.5rem',
                    backgroundColor: upcomingEngineState === 'CACA' ? '#fef3c7' : '#e0f2fe',
                    border: upcomingEngineState === 'CACA' ? '1px solid #f59e0b' : '1px solid #38bdf8',
                    color: upcomingEngineState === 'CACA' ? '#92400e' : '#075985',
                  }}
                >
                  {upcomingEngineState === 'CACA'
                    ? `🔥 MODO CAÇA ATIVO • PRÓXIMO ALVO #${nextContestNum}`
                    : `🌊 MODO CRUZEIRO ATIVO • PRÓXIMO ALVO #${nextContestNum}`}
                </div>
              )}

              <button
                type="button"
                onClick={handleGenerate}
                disabled={generating || draws.length === 0}
                className={
                  generating || draws.length === 0
                    ? undefined
                    : upcomingEngineState === 'CACA'
                    ? 'btn-aura-caca'
                    : 'btn-aura-cruzeiro'
                }
                style={{
                  width: '100%',
                  padding: '0.68rem 1rem',
                  borderRadius: '0.65rem',
                  border: 'none',
                  borderBottom:
                    generating || draws.length === 0
                      ? '4px solid #27272a'
                      : upcomingEngineState === 'CACA'
                      ? '4px solid #78350f'
                      : '4px solid #0c4a6e',
                  background: generating || draws.length === 0 ? '#52525b' : undefined,
                  color: '#ffffff',
                  fontSize: '0.94rem',
                  fontWeight: 900,
                  cursor: generating || draws.length === 0 ? 'not-allowed' : 'pointer',
                  boxShadow: '0 6px 14px rgba(0, 0, 0, 0.28)',
                }}
              >
                {generating
                  ? '⚙️ Processando Motor...'
                  : draws.length === 0
                  ? '⚠️ Aguardando sorteios'
                  : `🚀 Gerar Bilhetes (${ticketCount}x • ${ticketSize} dez.)`}
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
              <button
                type="button"
                disabled={backtestLoading || draws.length < 13}
                onClick={handleRunBacktest}
                style={{ padding: '0.6rem 0.4rem', borderRadius: '0.6rem', border: '1px solid #930089', backgroundColor: '#ffffff', color: '#6b21a8', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
              >
                {backtestLoading ? '⏳ Simulando...' : '🧪 Backtest Cego (10)'}
              </button>
              <button
                type="button"
                onClick={() => setShowQuickChecker(true)}
                style={{ padding: '0.6rem 0.4rem', borderRadius: '0.6rem', border: '1px solid #16a34a', backgroundColor: '#f0fdf4', color: '#15803d', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
              >
                ✅ Conferir & Ciclo 24
              </button>
            </div>

            {backtestData && (
              <div style={{ padding: '0.85rem', borderRadius: '0.75rem', backgroundColor: '#ffffff', border: '1.5px solid #930089', fontSize: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: '#6b21a8' }}>📊 Auditoria Cega ({backtestData.summary.testedContests} Concursos)</strong>
                  <button type="button" onClick={() => setBacktestData(null)} style={{ background: 'none', border: 'none', color: '#52525b', fontWeight: 700, cursor: 'pointer' }}>✕</button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', textAlign: 'center' }}>
                  <div style={{ padding: '0.4rem', borderRadius: '0.4rem', backgroundColor: '#faf5ff', border: '1px solid #d8b4fe' }}>
                    <span style={{ display: 'block', fontSize: '0.64rem', color: '#3f3f46' }}>Média Matriz 19</span>
                    <strong style={{ color: '#6b21a8' }}>{backtestData.summary.avgMatrixHits} pts</strong>
                  </div>
                  <div style={{ padding: '0.4rem', borderRadius: '0.4rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
                    <span style={{ display: 'block', fontSize: '0.64rem', color: '#166534' }}>Cartões 11+ pts</span>
                    <strong style={{ color: '#15803d' }}>{backtestData.summary.totalPrizeTickets}</strong>
                  </div>
                  <div style={{ padding: '0.4rem', borderRadius: '0.4rem', backgroundColor: '#fefce8', border: '1px solid #facc15' }}>
                    <span style={{ display: 'block', fontSize: '0.64rem', color: '#854d0e' }}>Teto 14/15 pts</span>
                    <strong style={{ color: '#ca8a04' }}>{backtestData.summary.tickets14Or15}</strong>
                  </div>
                </div>
                <div style={{ maxHeight: '140px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  {backtestData.rounds.map((r) => (
                    <div key={r.contestNumber} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0.5rem', borderRadius: '0.35rem', backgroundColor: '#faf5ff', fontSize: '0.7rem' }}>
                      <span><strong>#{r.contestNumber}</strong> ({r.state})</span>
                      <span>Matriz: <strong>{r.matrixHits}/15</strong> • Melhor: <strong style={{ color: r.bestTicketHits >= 11 ? '#15803d' : '#3f3f46' }}>{r.bestTicketHits} pts</strong></span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {genError && <div style={{ padding: '0.8rem', borderRadius: '0.75rem', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c', fontSize: '0.85rem', fontWeight: 700 }}>❌ {genError}</div>}

            {currentResult && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                <div style={{ padding: '0.95rem', borderRadius: '0.85rem', backgroundColor: '#120d18', border: '1.5px solid #930089', display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.78rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
                    <span style={{ fontSize: '0.74rem', color: '#d8b4fe', fontWeight: 700 }}>
                      🧠 Inteligência da Rodada • Alvo #{currentResult.analysis.targetContestNumber} (Lote #{currentResult.analysis.batchNumber || 1})
                    </span>
                    {typeof currentResult.analysis.convergenceIndex === 'number' && (
                      <span style={{ backgroundColor: '#14532d', color: '#86efac', padding: '0.18rem 0.5rem', borderRadius: '999px', fontSize: '0.7rem', fontWeight: 800 }}>
                        📈 Convergência: {currentResult.analysis.convergenceIndex}%
                      </span>
                    )}
                  </div>

                  {currentResult.analysis.bankrollSensor && (
                    <div
                      style={{
                        padding: '0.6rem',
                        borderRadius: '0.55rem',
                        backgroundColor:
                          currentResult.analysis.bankrollSensor.signal === 'GREEN'
                            ? '#f0fdf4'
                            : currentResult.analysis.bankrollSensor.signal === 'BLUE'
                            ? '#eff6ff'
                            : '#fefce8',
                        border:
                          currentResult.analysis.bankrollSensor.signal === 'GREEN'
                            ? '1px solid #86efac'
                            : currentResult.analysis.bankrollSensor.signal === 'BLUE'
                            ? '1px solid #93c5fd'
                            : '1px solid #facc15',
                      }}
                    >
                      <strong
                        style={{
                          display: 'block',
                          fontSize: '0.76rem',
                          color:
                            currentResult.analysis.bankrollSensor.signal === 'GREEN'
                              ? '#15803d'
                              : currentResult.analysis.bankrollSensor.signal === 'BLUE'
                              ? '#1d4ed8'
                              : '#854d0e',
                        }}
                      >
                        {currentResult.analysis.bankrollSensor.title}
                      </strong>
                      <span style={{ fontSize: '0.7rem', color: '#27272a' }}>
                        {currentResult.analysis.bankrollSensor.recommendation}
                      </span>
                    </div>
                  )}

                  {currentResult.analysis.eiNumbers && currentResult.analysis.eiNumbers.length > 0 && (
                    <div><strong style={{ color: '#38bdf8' }}>Termo ei (3): </strong>{currentResult.analysis.eiNumbers.map(pad2).join(' - ')}</div>
                  )}
                  {currentResult.analysis.fixedNumbers.length > 0 && (
                    <div><strong style={{ color: '#facc15' }}>Fixas Aplicadas ({currentResult.analysis.fixedNumbers.length}): </strong>{currentResult.analysis.fixedNumbers.map(pad2).join(' - ')}</div>
                  )}
                  {currentResult.analysis.exhaustedBlocked && currentResult.analysis.exhaustedBlocked.length > 0 && (
                    <div><strong style={{ color: '#b45309' }}>Freio Exaustão (vetadas das fixas): </strong>{currentResult.analysis.exhaustedBlocked.map(pad2).join(' - ')}</div>
                  )}
                  {currentResult.analysis.leaders && currentResult.analysis.leaders.length > 0 && (
                    <div><strong style={{ color: '#c084fc' }}>9 Líderes: </strong>{currentResult.analysis.leaders.map(pad2).join(' - ')}</div>
                  )}
                  {currentResult.analysis.satellites && currentResult.analysis.satellites.length > 0 && (
                    <div><strong style={{ color: '#94a3b8' }}>10 Satélites: </strong>{currentResult.analysis.satellites.map(pad2).join(' - ')}</div>
                  )}
                  <div><strong style={{ color: '#f87171' }}>Excluídas ({currentResult.analysis.excluded6.length}): </strong>{currentResult.analysis.excluded6.map(pad2).join(' - ')}</div>
                </div>
                {currentResult.tickets.length > 0 && (
                  <>
                    <ExportBar
                      tickets={currentResult.tickets}
                      targetContest={currentResult.analysis.targetContestNumber}
                      modeLabel={modeHumanLabel}
                      stateLabel={currentResult.analysis.state}
                      fixedNumbers={currentResult.analysis.fixedNumbers}
                      excludedNumbers={currentResult.analysis.excluded6}
                      lastDrawNumbers={latestDraw?.numbers || []}
                      savingSelected={savingSelected}
                      onSaveSelected={handleSaveSelectedToLedger}
                    />

                    {copiedMsg && <div style={{ textAlign: 'center', fontSize: '0.8rem', color: '#15803d', fontWeight: 700 }}>{copiedMsg}</div>}

                    {currentResult.tickets.map((t, idx) => (
                      <TicketCard
                        key={`${idx}-${t.join('-')}`}
                        index={idx}
                        ticket={t}
                        fixedNumbers={currentResult.analysis.fixedNumbers}
                        onRemove={() => handleRemoveGeneratedTicket(idx)}
                      />
                    ))}

                    <ExportBar
                      tickets={currentResult.tickets}
                      targetContest={currentResult.analysis.targetContestNumber}
                      modeLabel={modeHumanLabel}
                      stateLabel={currentResult.analysis.state}
                      fixedNumbers={currentResult.analysis.fixedNumbers}
                      excludedNumbers={currentResult.analysis.excluded6}
                      lastDrawNumbers={latestDraw?.numbers || []}
                      savingSelected={savingSelected}
                      onSaveSelected={handleSaveSelectedToLedger}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'caixa' && (
          <LedgerTab
            activeCycle={activeCycle}
            recentTickets={recentTickets}
            drawnNumbersMap={drawnNumbersMap}
            cycleGoalInput={cycleGoalInput}
            setCycleGoalInput={setCycleGoalInput}
            updatingCycle={updatingCycle}
            onCycleAction={(act) => handleDashboardAction({ action: act, cycleId: activeCycle?.id, targetContests: cycleGoalInput })}
            onDeleteTicket={(tid) => handleDashboardAction({ action: 'delete_ticket', ticketId: tid })}
          />
        )}

        {tab === 'sorteios' && (
          isAdmin ? (
            <DrawsTab draws={draws} onRefresh={() => loadDashboard(userId)} />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              <h2 style={{ fontSize: '1rem', margin: 0, color: '#e879f9' }}>📊 Últimos Resultados Oficiais</h2>
              {draws.map((d) => (
                <div key={d.contest_number} style={{ padding: '0.8rem', borderRadius: '0.65rem', backgroundColor: '#120d18', border: '1px solid #3b1747', fontSize: '0.8rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.3rem' }}>
                    <strong style={{ color: '#e879f9' }}>Concurso #{d.contest_number}</strong>
                    <span style={{ color: '#a1a1aa' }}>{d.odd_count}I/{d.even_count}P • Soma {d.sum_total}</span>
                  </div>
                  <div style={{ color: '#e4e4e7' }}>{d.numbers.map(pad2).join(' ')}</div>
                </div>
              ))}
            </div>
          )
        )}
      </main>

      <nav style={{ position: 'fixed', bottom: 0, left: 0, right: 0, backgroundColor: '#120d18', borderTop: '1px solid #3b1747', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', padding: '0.55rem 0', zIndex: 20 }}>
        <button type="button" onClick={() => setTab('gerador')} style={{ background: 'none', border: 'none', color: tab === 'gerador' ? '#e879f9' : '#a1a1aa', fontSize: '0.8rem', fontWeight: 700 }}>🎯 Gerador</button>
        <button type="button" onClick={() => setTab('caixa')} style={{ background: 'none', border: 'none', color: tab === 'caixa' ? '#e879f9' : '#a1a1aa', fontSize: '0.8rem', fontWeight: 700 }}>💰 Livro-Caixa</button>
        <button type="button" onClick={() => setTab('sorteios')} style={{ background: 'none', border: 'none', color: tab === 'sorteios' ? '#e879f9' : '#a1a1aa', fontSize: '0.8rem', fontWeight: 700 }}>📊 Sorteios</button>
      </nav>
    </div>
  );
}
