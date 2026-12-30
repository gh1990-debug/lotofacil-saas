'use client';

import { useEffect, useRef, useState } from 'react';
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
import { LegalModal } from '@/components/LegalModal';
import { WhatsappGroupModal } from '@/components/WhatsappGroupModal';
import { LotomaniaPanel } from '@/components/LotomaniaPanel';
import {
  AuditPerformanceSummary,
  ContestAuditReport,
} from '@/lib/engine/audit-report';
import {
  LotomaniaAuditReport,
  LotomaniaAuditSummary,
} from '@/lib/lotomania-engine/audit-report-lm';

import { EntryAdvisory } from '@/lib/engine/engine-core';
import {
  APP_VERSION,
  getPlanById,
  SUPPORT_CONTACTS,
  TICKET_SIZE_METRICS,
} from '@/lib/config/plans';
import {
  
  buildGenerationAdvice,
  detectRegime5,
} from '@/lib/lotofacil-engine/core';
import { detectRegimeV67 } from '@/lib/lotofacil-engine/pool-v67';


type GenerationMode = 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab' | 'sniper_15';
type ActiveTab = 'gerador' | 'caixa' | 'sorteios';

interface ModeResult {
  analysis: {
    state: string;
    stateReason?: string;
    targetContestNumber: number;
    eiNumbers?: number[];
    excluded6: number[];
    matrix19?: number[];
    fixedNumbers: number[];
    leaders?: number[];
    satellites?: number[];
    convergenceIndex?: number;
    batchNumber?: number;
    diversifyBolao?: boolean;
    mirrorShieldActive?: boolean;
    mirrorCardIndices?: number[];
    bankrollSensor?: {
      signal: 'GREEN' | 'YELLOW' | 'BLUE';
      title: string;
      recommendation: string;
    };
    exhaustedBlocked?: number[];
    entryAdvisory?: EntryAdvisory;
    anomalySummary?: {
      exclusionPattern: string;
      ticketBlocks: string[];
    };
    lotQuality?: {
      score: number;
      warnings: string[];
    };
  };
  tickets: number[][];
  entryAdvisory?: EntryAdvisory;
}

const SESSION_STATE_KEY = 'loto_engine_v50_session_v1';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}
export default function LotoEngineApp() {
  const [authLoading, setAuthLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>('');

  const [tab, setTab] = useState<ActiveTab>('gerador');
  const [selectedModality, setSelectedModality] = useState<'lotofacil' | 'lotomania'>('lotofacil');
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
  const [lotomaniaDrawnMap, setLotomaniaDrawnMap] = useState<Record<number, number[]>>({});
  const [matrixByContest, setMatrixByContest] = useState<Record<number, number[]>>({});
  const [auditReports, setAuditReports] = useState<ContestAuditReport[]>([]);
  const [auditSummary, setAuditSummary] = useState<AuditPerformanceSummary | null>(null);
  const [lmAuditReports, setLmAuditReports] = useState<LotomaniaAuditReport[]>([]);
  const [lmAuditSummary, setLmAuditSummary] = useState<LotomaniaAuditSummary | null>(null);

  const [activeCycle, setActiveCycle] = useState<{ id: string; cycle_number: number; target_contests: number; contests_played: number; total_invested: number; total_won: number } | null>(null);
  const [activeCycleLf, setActiveCycleLf] = useState<{ id: string; cycle_number: number; target_contests: number; contests_played: number; total_invested: number; total_won: number } | null>(null);
  const [activeCycleLm, setActiveCycleLm] = useState<{ id: string; cycle_number: number; target_contests: number; contests_played: number; total_invested: number; total_won: number } | null>(null);
  const [closedCycles, setClosedCycles] = useState<Array<{ id: string; cycle_number: number; start_contest?: number | null; target_contests: number; contests_played: number; total_invested: number; total_won: number; created_at?: string }>>([]);
  const [recentTickets, setRecentTickets] = useState<Array<{ id: string; target_contest: number; mode?: string; numbers: number[]; fixed_numbers?: number[]; is_checked: boolean; hits: number | null; prize_won: number }>>([]);

  const [mode, setMode] = useState<GenerationMode>('v4_1_pure');
  const [ticketCount, setTicketCount] = useState(6);
  const [ticketCountText, setTicketCountText] = useState('6');
  const [ticketSize, setTicketSize] = useState(15);
  const [diversifyBolao, setDiversifyBolao] = useState(false);
  const [useMirrorShield, setUseMirrorShield] = useState(false);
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
  const [showIdeasBox, setShowIdeasBox] = useState(false);

  const [ideaText, setIdeaText] = useState('');
  const [showMirrorInfo, setShowMirrorInfo] = useState(false);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<'terms' | 'privacy' | 'responsible' | null>(null);
  const resultsAnchorRef = useRef<HTMLDivElement | null>(null);
  const [labMatrixSize, setLabMatrixSize] = useState(19);
  const [labMatrixText, setLabMatrixText] = useState('19');
  const [labFixedCount, setLabFixedCount] = useState(5);
  const [labFixedText, setLabFixedText] = useState('5');
  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [showQuickChecker, setShowQuickChecker] = useState(false);
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [backtestData, setBacktestData] = useState<{
    summary: {
      testedContests: number;
      avgMatrixHits: number;
      totalPrizeTickets: number;
      tickets14Or15: number;
      ticketsPerContest?: number;
      totalTicketsPlayed?: number;
      totalInvestedBRL?: number;
      totalPrizeBRL?: number;
      netBalanceBRL?: number;
    };
    rounds: Array<{
      contestNumber: number;
      state: string;
      matrixHits: number;
      bestTicketHits: number;
      tickets11: number;
      tickets12: number;
      tickets13: number;
      tickets14: number;
      tickets15: number;
      totalWinningTickets?: number;
      roundPrizeBRL?: number;
    }>;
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
        if (typeof parsed.useMirrorShield === 'boolean') setUseMirrorShield(parsed.useMirrorShield);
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
      const activeOnly: Partial<Record<GenerationMode, ModeResult>> = {};
      if (resultsByMode[mode]) activeOnly[mode] = resultsByMode[mode];
      sessionStorage.setItem(
        SESSION_STATE_KEY,
        JSON.stringify({
          tab,
          mode,
          ticketCount,
          ticketSize,
          diversifyBolao,
          useMirrorShield,
          batchCounter,
          resultsByMode: activeOnly,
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
    useMirrorShield,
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
        setLotomaniaDrawnMap(data.lotomaniaDrawnMap || {});
        setMatrixByContest(data.matrixByContest || {});
        setAuditReports(data.auditReports || []);
        setAuditSummary(data.auditSummary || null);
        setLmAuditReports(data.lmAuditReports || []);
        setLmAuditSummary(data.lmAuditSummary || null);

        setActiveCycle(data.activeCycle || null);
        setActiveCycleLf(data.activeCycleLf || null);
        setActiveCycleLm(data.activeCycleLm || null);
        setClosedCycles(data.closedCycles || []);

        if (data.activeCycle?.target_contests) {
          setCycleGoalInput(Number(data.activeCycle.target_contests));
        }
        setRecentTickets(data.recentTickets || []);
        const hasSavedMode = Boolean(sessionStorage.getItem(SESSION_STATE_KEY));
        if (!hasSavedMode) {
          const p = getPlanById(data.profile?.plan_tier || 'free');
          if (data.profile?.is_admin || p.allowElasticEngine) {
            setMode('v4_1_elastic_full');
          }
          if (!data.profile?.is_admin && p.maxTicketsPerClick > 0) {
            const safeDefault = Math.min(10, p.maxTicketsPerClick);
            setTicketCount(safeDefault);
            setTicketCountText(String(safeDefault));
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
    if (!isAdmin && isFreePlan) {
      setShowPlanModal(true);
      return;
    }

    const validTicketCount = Math.max(1, Math.min(maxPerClick, Number(ticketCountText) || ticketCount || 1));
    setTicketCount(validTicketCount);
    setTicketCountText(String(validTicketCount));

    const validMatrix = Math.max(17, Math.min(25, Number(labMatrixText) || labMatrixSize || 19));
    const validFixed = Math.max(0, Math.min(10, Number(labFixedText) || 0));
    setLabMatrixSize(validMatrix);
    setLabMatrixText(String(validMatrix));
    setLabFixedCount(validFixed);
    setLabFixedText(String(validFixed));

    const mirrorEnabledNow =
      validTicketCount >= 15 ||
      (validTicketCount >= 6 && validTicketCount <= 14 && elasticUnlocked && useMirrorShield);

    setGenerating(true);
    setGenError('');
    setSniperAlert('');
    setCopiedMsg('');
    try {
      const prevNonce = Number(localStorage.getItem('loto_click_nonce') || '0') + 1;
      localStorage.setItem('loto_click_nonce', String(prevNonce));
      const randCrypto =
        typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
          ? crypto.getRandomValues(new Uint32Array(1)).at(0) || 0
          : Math.floor(Math.random() * 1e9);

      const variationSeed = (Date.now() ^ randCrypto ^ (prevNonce * 2654435761)) >>> 0;
      const latestContest = draws.at(0)?.contest_number || 0;
      const batchKey = `${mode}_${latestContest}`;
      const nextBatchNum = (batchCounter[batchKey] || 0) + 1;

      const payload: Record<string, unknown> = {
        userId,
        mode,
        ticketCount: validTicketCount,
        ticketSize,
        diversifyBolao,
        useMirrorShield: mirrorEnabledNow,
        variationSeed,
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
          useMirrorShield: mirrorEnabledNow,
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
        [mode]: {
          analysis: data.analysis,
          tickets: data.tickets || [],
          entryAdvisory: data.entryAdvisory || data.analysis?.entryAdvisory,
        },
      }));
      setBatchCounter((prev) => ({
        ...prev,
        [batchKey]: nextBatchNum,
      }));
      setTimeout(() => {
        resultsAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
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
            const btMode =
        mode === 'sniper_15'
          ? 'sniper_15'
          : mode === 'v4_1_pure'
          ? 'v4_1_pure'
          : 'v4_1_elastic_full';
      const btCount = Math.max(1, Math.min(25, Number(ticketCount) || 10));


      const res = await fetch('/api/engine/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: btMode,
          ticketsPerContest: btCount,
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
    if (!canUseLedger) {
      setShowPlanModal(true);
      return;
    }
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
          strategyMode: `${mode}#${liveAdvice.badgeLabel}#Lote_${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`,
          ticketsText,
          matrixNumbers: currentResult.analysis.matrix19 || [],
          cycleTargetContests: cycleGoalInput,
        }),
      });

      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Erro ao salvar jogos.');
      const dupInfo =
        Number(data.duplicatesSkipped || 0) > 0
          ? ` • ${data.duplicatesSkipped} repetido(s) bloqueado(s)`
          : '';
      setCopiedMsg(`✅ ${data.savedCount} jogo(s) salvo(s) no Controle de Banca${dupInfo}!`);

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
      <div style={{ minHeight: '100vh', backgroundColor: '#07050a', color: '#e879f9', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'sans-serif' }}>
        {`Carregando LOTO ENGINE ${APP_VERSION}...`}
      </div>

    );
  }

  if (!userId) {
    return <AuthScreen />;
  }
  const isAdmin = Boolean(profile?.is_admin);
  const currentPlan = getPlanById(profile?.plan_tier || 'free');
  const isFreePlan = !isAdmin && currentPlan.id === 'free';
  const canUseLedger = isAdmin || currentPlan.allowLedgerAndCycle;
  const canDiversifyBolao = isAdmin || currentPlan.allowBolaoDiversify;
  const elasticUnlocked = isAdmin || currentPlan.allowElasticEngine;
  const sniperUnlocked = isAdmin || currentPlan.allowSniperEngine;
  const manualMirrorUnlocked = isAdmin || currentPlan.allowManualMirrorEi;
  const canAccessVipCommunity = isAdmin || Boolean(currentPlan?.allowVipCommunity);
  const maxPerClick = isAdmin ? 100 : Math.max(1, currentPlan.maxTicketsPerClick);
  const maxTicketSize = isAdmin ? 20 : currentPlan.maxTicketSize;

  if (!isAdmin && !isFreePlan && paywallEnabled && profile && profile.subscription_status !== 'active') {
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

  const currentResult = resultsByMode[mode];
  const latestDraw = draws.at(0);
  const nextContestNum = latestDraw ? latestDraw.contest_number + 1 : 1;
  const sizeMetric = TICKET_SIZE_METRICS[ticketSize] || { combos: 1, gainLabel: 'Base padrão (1x)', minPlanLabel: 'Todos', minRank: 1 };
  const sizeOptions = Array.of(15, 16, 17, 18, 19, 20);

  const liveRegimeInfo = detectRegime5(draws);
  const liveAdvice = buildGenerationAdvice(liveRegimeInfo);
  const liveSignalV67 = detectRegimeV67(draws);
  const sniperAllowedV67 = liveSignalV67.engine === 'SNIPER15';
  const upcomingEngineState: 'CACA' | 'CRUZEIRO' =
    liveSignalV67.signal === 'VERDE' || liveSignalV67.signal === 'AMARELO'
      ? 'CACA'
      : 'CRUZEIRO';

  const isChaosActiveForPure =
    liveSignalV67.signal === 'LARANJA' || liveSignalV67.signal === 'VERMELHO';

  const modeHumanLabel =
    mode === 'sniper_15'
      ? 'Sniper15 v6.7 (Âncora Suave + Ponte)'
      : mode === 'v4_1_elastic_full'
      ? 'Elástico v6.7 (Polarização + Ponte)'
      : mode === 'v4_1_pure'
      ? isChaosActiveForPure
        ? 'Puro v6.7 • Caos Controlado (4-6-5)'
        : 'Puro v6.7 (Grade 2×10)'
      : 'Laboratório Autoral';

  const isMirrorOptionalRange = ticketCount >= 6 && ticketCount < 15;
  const isMirrorAutoRange = ticketCount >= 15;
  const mirrorActiveForBatch =
    isMirrorAutoRange || (isMirrorOptionalRange && manualMirrorUnlocked && useMirrorShield);
  const mirrorRatioForPreview = mode === 'v4_1_elastic_full' ? 0.3 : 0.2;
  const mirrorProtectedCount = mirrorActiveForBatch
    ? Math.max(1, Math.floor(ticketCount * mirrorRatioForPreview))
    : 0;

  function handleSelectSniperTab() {
    setGenError('');
    if (!sniperUnlocked) {
      setSniperAlert('🔒 Modo Sniper15 exclusivo para assinantes do Trimestral Pro. Toque em Upgrade para liberar!');
      setShowPlanModal(true);
      return;
    }

    if (!sniperAllowedV67) {
      setSniperAlert(
        liveSignalV67.signal === 'AMARELO'
          ? '⚠️ Sinal Amarelo (Ressaca/Anomalia): Sniper15 pausado para proteger seu caixa. Use o Elástico v6.7!'
          : '⏳ Sniper15 bloqueado: aguarde Sinal Verde (Caça Plena ou Rebote de Fundo com líderes firmes).'
      );
      return;
    }

    setSniperAlert('');
    setMode('sniper_15');
    if (ticketCount > 10) {
      setTicketCount(10);
      setTicketCountText('10');
    }
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#07050a', color: '#fafafa', fontFamily: 'sans-serif', paddingBottom: '5.5rem' }}>
     <InstallAppBanner triggerKey={userId || 'guest'} />
<WhatsappGroupModal
  isOpen={waModalOpen}
  onClose={() => setWaModalOpen(false)}
  canAccessVipWhatsapp={canAccessVipCommunity}
  onOpenPlans={() => setShowPlanModal(true)}
/>


      <LegalModal
        isOpen={legalTab !== null}
        initialTab={legalTab || 'terms'}
        onClose={() => setLegalTab(null)}
      />

      <QuickCheckerModal
        isOpen={showQuickChecker}
        onClose={() => setShowQuickChecker(false)}
        tickets={currentResult?.tickets || []}
        targetContest={currentResult?.analysis.targetContestNumber || nextContestNum}
        maxTicketSize={maxTicketSize}
        drawnNumbersMap={drawnNumbersMap}
        onOpenPlans={() => setShowPlanModal(true)}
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

      <header style={{ padding: '0.85rem 1rem', borderBottom: '1px solid #3b1747', backgroundColor: '#120d18', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, zIndex: 10, gap: '0.35rem' }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'baseline', gap: '0.35rem' }}>
            <h1 style={{ fontSize: '1.05rem', fontWeight: 900, margin: 0, color: '#e879f9' }}>LOTO ENGINE</h1>
                <span style={{ fontSize: '0.58rem', color: '#c084fc', fontWeight: 700 }}>{APP_VERSION}</span>
          </div>
          <span style={{ display: 'block', fontSize: '0.7rem', color: '#a1a1aa' }}>
            {latestDraw ? `Base: #${latestDraw.contest_number} • Alvo: #${nextContestNum}` : 'Aguardando sorteios'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button
            type="button"
            onClick={() => { setShowSupport(!showSupport); setShowIdeasBox(false); }}
            style={{ background: 'none', border: '1px solid #3b1747', borderRadius: '0.4rem', padding: '0.24rem 0.45rem', color: '#581c87', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer' }}
          >
            💬 Suporte
          </button>
          <button
            type="button"
            onClick={() => { setShowIdeasBox(!showIdeasBox); setShowSupport(false); }}
            style={{ background: 'none', border: '1px solid #3b1747', borderRadius: '0.4rem', padding: '0.24rem 0.45rem', color: '#92400e', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer' }}
          >
            💡 Ideias
          </button>
          <button
            type="button"
            onClick={() => { setWaModalOpen(true); setShowSupport(false); setShowIdeasBox(false); }}
            style={{ backgroundColor: '#f0fdf4', border: '1px solid #16a34a', borderRadius: '0.4rem', padding: '0.24rem 0.48rem', color: '#15803d', fontSize: '0.68rem', fontWeight: 800, cursor: 'pointer' }}
          >
            🌐 Comunidade
          </button>

          <button type="button" onClick={() => setShowPlanModal(true)} style={{ border: '1px solid #e879f9', borderRadius: '999px', padding: '0.24rem 0.55rem', backgroundColor: isAdmin ? '#930089' : isFreePlan ? '#b45309' : '#1e1b4b', color: '#fff', fontSize: '0.66rem', fontWeight: 800, cursor: 'pointer' }}>
            {isAdmin ? '👑 ADM PRO' : isFreePlan ? '🆓 GRÁTIS • UPGRADE' : `⚙️ ${currentPlan.name.replace('Plano ', '').toUpperCase()}`}
          </button>
          <button type="button" onClick={handleLogout} style={{ background: 'none', border: '1px solid #3f3f46', borderRadius: '0.4rem', padding: '0.24rem 0.42rem', color: '#fca5a5', fontSize: '0.66rem', cursor: 'pointer' }}>
            Sair
          </button>
        </div>
      </header>
      <main style={{ padding: '1rem', maxWidth: '520px', margin: '0 auto' }}>
                    {showSupport && (
          <div
            onClick={() => setShowSupport(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              backgroundColor: 'rgba(5, 3, 10, 0.85)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '420px',
                padding: '1.15rem',
                borderRadius: '1rem',
                backgroundColor: '#120d18',
                border: '1.5px solid #930089',
                boxShadow: '0 20px 50px rgba(0,0,0,0.85)',
                fontSize: '0.82rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #3b1747', paddingBottom: '0.6rem' }}>
                <strong style={{ color: '#f0abfc', fontSize: '0.96rem' }}>💬 Suporte Oficial LOTO ENGINE</strong>
                <button
                  type="button"
                  onClick={() => setShowSupport(false)}
                  style={{ backgroundColor: '#271738', color: '#e9d5ff', border: '1px solid #581c87', borderRadius: '0.45rem', padding: '0.3rem 0.6rem', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  ✕ Fechar
                </button>
              </div>
              <span style={{ color: '#e4e4e7', lineHeight: 1.45 }}>
                Dúvidas sobre assinatura, planos ou conferência? Fale com nossa equipe pelo e-mail oficial:
              </span>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#09060d', padding: '0.6rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #3b1747' }}>
                <span style={{ color: '#e879f9', fontWeight: 700, fontSize: '0.78rem' }}>{SUPPORT_CONTACTS.supportEmail}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(SUPPORT_CONTACTS.supportEmail);
                    setCopiedMsg('✅ E-mail copiado!');
                    setTimeout(() => setCopiedMsg(''), 3000);
                  }}
                  style={{ padding: '0.32rem 0.65rem', borderRadius: '0.4rem', border: 'none', backgroundColor: '#930089', color: '#fff', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  Copiar
                </button>
              </div>
              <a
                href={`mailto:${SUPPORT_CONTACTS.supportEmail}?subject=Suporte%20LOTO%20ENGINE`}
                style={{
                  display: 'block',
                  textAlign: 'center',
                  padding: '0.65rem',
                  borderRadius: '0.55rem',
                  background: 'linear-gradient(90deg, #930089, #7e22ce)',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                ✉️ Abrir Aplicativo de E-mail
              </a>
            </div>
          </div>
        )}



            {showIdeasBox && (
          <div
            onClick={() => setShowIdeasBox(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              backgroundColor: 'rgba(5, 3, 10, 0.85)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '420px',
                padding: '1.15rem',
                borderRadius: '1rem',
                backgroundColor: '#120d18',
                border: '1.5px solid #f59e0b',
                boxShadow: '0 20px 50px rgba(0,0,0,0.85)',
                fontSize: '0.82rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #3b1747', paddingBottom: '0.6rem' }}>
                <strong style={{ color: '#fbbf24', fontSize: '0.96rem' }}>💡 Enviar Ideia, Dica ou Sugestão</strong>
                <button
                  type="button"
                  onClick={() => setShowIdeasBox(false)}
                  style={{ backgroundColor: '#271738', color: '#e9d5ff', border: '1px solid #581c87', borderRadius: '0.45rem', padding: '0.3rem 0.6rem', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  ✕ Fechar
                </button>
              </div>
              <span style={{ color: '#e4e4e7', lineHeight: 1.45 }}>
                Sua sugestão ajuda a evoluir o LOTO ENGINE. Escreva abaixo e envie direto para nossa equipe:
              </span>
              <textarea
                rows={4}
                value={ideaText}
                onChange={(e) => setIdeaText(e.target.value)}
                placeholder="Escreva sua sugestão, dúvida ou ideia de melhoria..."
                style={{
                  width: '100%',
                  padding: '0.65rem',
                  borderRadius: '0.55rem',
                  border: '1px solid #581c87',
                  backgroundColor: '#09060d',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  boxSizing: 'border-box',
                }}
              />
              <a
                href={`mailto:${SUPPORT_CONTACTS.supportEmail}?subject=${encodeURIComponent('Sugestão LOTO ENGINE')}&body=${encodeURIComponent(ideaText)}`}
                onClick={() => setShowIdeasBox(false)}
                style={{
                  display: 'block',
                  textAlign: 'center',
                  padding: '0.68rem',
                  borderRadius: '0.55rem',
                  background: 'linear-gradient(90deg, #930089, #7e22ce)',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                ✉️ Enviar para {SUPPORT_CONTACTS.supportEmail}
              </a>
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
            {/* SELETOR DE MODALIDADE (LOTOFÁCIL v5.9-APEX vs LOTOMANIA v1.8 JACKPOT) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.5rem',
                padding: '0.35rem',
                borderRadius: '0.85rem',
                backgroundColor: '#120d18',
                border: '1.5px solid #930089',
              }}
            >
              <button
                type="button"
                onClick={() => setSelectedModality('lotofacil')}
                style={{
                  padding: '0.65rem 0.5rem',
                  borderRadius: '0.65rem',
                  border: selectedModality === 'lotofacil' ? '2px solid #facc15' : '1px solid transparent',
                  background:
                    selectedModality === 'lotofacil'
                      ? 'linear-gradient(135deg, #6b21a8 0%, #930089 100%)'
                      : 'transparent',
                  color: selectedModality === 'lotofacil' ? '#ffffff' : '#6b21a8',
                  fontSize: '0.8rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
                 >
                {`🟣 LOTOFÁCIL (${APP_VERSION})`}
              </button>

              <button
                type="button"
                onClick={() => setSelectedModality('lotomania')}
                style={{
                  padding: '0.65rem 0.5rem',
                  borderRadius: '0.65rem',
                  border: selectedModality === 'lotomania' ? '2px solid #fde047' : '1px solid transparent',
                  background:
                    selectedModality === 'lotomania'
                      ? 'linear-gradient(135deg, #c2410c 0%, #ea580c 100%)'
                      : 'transparent',
                  color: selectedModality === 'lotomania' ? '#ffffff' : '#c2410c',
                  fontSize: '0.8rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                🟠 LOTOMANIA (v1.8)
              </button>
            </div>

            {selectedModality === 'lotomania' && userId && (
              <LotomaniaPanel
                userId={userId}
                isProOrAdmin={Boolean(isAdmin || currentPlan?.allowLotomaniaEngine)}
                supernovaUnlocked={sniperUnlocked}
                manualMirrorUnlocked={manualMirrorUnlocked}
                bolaoUnlocked={canDiversifyBolao}
                maxTicketsPerClick={maxPerClick}
                onOpenPlanModal={() => setShowPlanModal(true)}


                                onSaveTicketsToLedger={async (lmTickets, lmContest) => {
                  if (!canUseLedger) {
                    setShowPlanModal(true);
                    return '';
                  }
                  const ticketsText = lmTickets.map((t) => t.map(pad2).join(' ')).join('\n');
                  const tagTime = new Date().toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });
                                    const res = await fetch('/api/tickets/external', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      userId,
                      targetContest: lmContest,
                      strategyMode: `lotomania#${liveAdvice.badgeLabel}#Lote_${tagTime}`,
                      ticketsText,
                      matrixNumbers: [],
                      cycleTargetContests: cycleGoalInput,
                    }),
                  });

                  const data = await res.json();
                  if (!data.success) {
                    throw new Error(data.error || 'Erro ao salvar bilhetes da Lotomania no Livro-Caixa.');
                  }
                  await loadDashboard(userId);
                  const dupInfo =
                    Number(data.duplicatesSkipped || 0) > 0
                      ? ` • ${data.duplicatesSkipped} repetido(s) bloqueado(s)`
                      : '';
                                    return `✅ ${data.savedCount} jogo(s) salvo(s) no Controle de Banca${dupInfo}!`;
                }}

              />
            )}


            {selectedModality === 'lotofacil' && (
              <>

            {isFreePlan && (
              <div style={{ padding: '0.75rem 0.85rem', borderRadius: '0.75rem', backgroundColor: '#fefce8', border: '1.5px solid #facc15', fontSize: '0.76rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ color: '#854d0e', fontWeight: 700 }}>
                  🆓 <strong>Conta Gratuita:</strong> Conferidor Rápido, Análises e Backtest liberados. Assine para gerar bilhetes!
                </span>
                <button type="button" onClick={() => setShowPlanModal(true)} style={{ padding: '0.35rem 0.6rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#930089', color: '#fff', fontSize: '0.7rem', fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}>
                  Ver Planos
                </button>
              </div>
            )}

                  {draws.length >= 2 && (() => {
              const sig = liveSignalV67.signal;
              const primaryRec = liveSignalV67.legacyMode;
              const recLabel =
                primaryRec === 'sniper_15'
                  ? `Sniper15 ${APP_VERSION} (${liveSignalV67.recommendedTickets} bilhetes)`
                  : primaryRec === 'v4_1_elastic_full'
                  ? `Elástico ${APP_VERSION} (${liveSignalV67.recommendedTickets} bilhetes)`
                  : `Puro ${APP_VERSION} (Mín. ${liveSignalV67.optionalMinimal} bilhetes)`;

                 const signalTheme =
                sig === 'VERDE'
                  ? { bg: '#14532d', border: '#16a34a', text: '#15803d', icon: '🟢' }
                  : sig === 'AMARELO'
                  ? { bg: '#92400e', border: '#d97706', text: '#b45309', icon: '🟡' }
                  : sig === 'LARANJA'
                  ? { bg: '#9a3412', border: '#ea580c', text: '#c2410c', icon: '🟠' }
                  : { bg: '#991b1b', border: '#dc2626', text: '#b91c1c', icon: '🔴' };

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div
                    style={{
                      padding: '0.75rem 0.85rem',
                      borderRadius: '0.75rem',
                      backgroundColor: '#120d18',
                      border: `1.5px solid ${signalTheme.border}`,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.4rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <span style={{ display: 'block', fontSize: '0.68rem', color: signalTheme.text, fontWeight: 900 }}>
                        {`${signalTheme.icon} ${liveSignalV67.uxAlert.badge} (${APP_VERSION})`}
                      </span>
                               <strong style={{ fontSize: '0.9rem', color: '#581c87', fontWeight: 900 }}>
                        {liveSignalV67.uxAlert.headline}
                      </strong>

                    </div>

                    <span
                      style={{
                        padding: '0.22rem 0.55rem',
                        borderRadius: '999px',
                        backgroundColor: signalTheme.bg,
                        border: `1px solid ${signalTheme.border}`,
                        color: '#ffffff',
                        fontSize: '0.66rem',
                        fontWeight: 800,
                      }}
                    >
                      Rep: {liveSignalV67.lastRep} • Méd 2C: {liveSignalV67.avgRep2} • Top5: {liveSignalV67.f15Top5}
                    </span>
                  </div>

                  <div
                    style={{
                      padding: '0.75rem 0.85rem',
                      borderRadius: '0.75rem',
                      backgroundColor: '#faf5ff',
                      border: `1.5px solid ${signalTheme.border}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.42rem',
                    }}
                  >
                    <p style={{ margin: 0, fontSize: '0.75rem', color: '#27272a', fontWeight: 600, lineHeight: 1.45 }}>
                      {liveSignalV67.uxAlert.description}
                    </p>
                    <div style={{ fontSize: '0.74rem', color: '#581c87', fontWeight: 800 }}>
                      💰 {liveSignalV67.uxAlert.bankrollAdvice}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const targetQty =
                          liveSignalV67.recommendedTickets > 0
                            ? liveSignalV67.recommendedTickets
                            : liveSignalV67.optionalMinimal;
                        const safeQty = isAdmin ? targetQty : Math.min(maxPerClick, targetQty);
                        if (primaryRec === 'sniper_15') {
                          handleSelectSniperTab();
                        } else {
                          setMode(primaryRec);
                          setGenError('');
                          setSniperAlert('');
                        }
                        setTicketCount(safeQty);
                        setTicketCountText(String(safeQty));
                      }}
                      style={{
                        alignSelf: 'flex-start',
                        padding: '0.35rem 0.72rem',
                        borderRadius: '0.45rem',
                        border: 'none',
                        background: 'linear-gradient(90deg, #930089, #7e22ce)',
                        color: '#ffffff',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ⚡ Aplicar Configuração Recomendada: {recLabel}
                    </button>
                  </div>
                </div>
              );
            })()}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.28rem', backgroundColor: '#120d18', padding: '0.32rem', borderRadius: '0.75rem', border: '1px solid #3b1747' }}>
              <button type="button" onClick={() => { setMode('v4_1_elastic_full'); setGenError(''); setSniperAlert(''); }} style={{ padding: '0.48rem 0.2rem', borderRadius: '0.5rem', border: 'none', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer', backgroundColor: mode === 'v4_1_elastic_full' ? '#930089' : 'transparent', color: mode === 'v4_1_elastic_full' ? '#fff' : '#a1a1aa', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.12rem' }}>
                <span>{elasticUnlocked ? '⚡ Elástico' : '🔒 Elástico'}</span>
                <span style={{ fontSize: '0.56rem', padding: '0.05rem 0.32rem', borderRadius: '999px', backgroundColor: '#78350f', color: '#fde68a', fontWeight: 800 }}>Matador</span>
              </button>
              <button type="button" onClick={() => { setMode('v4_1_pure'); setGenError(''); setSniperAlert(''); }} style={{ padding: '0.48rem 0.2rem', borderRadius: '0.5rem', border: 'none', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer', backgroundColor: mode === 'v4_1_pure' ? '#7e22ce' : 'transparent', color: mode === 'v4_1_pure' ? '#fff' : '#a1a1aa', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.12rem' }}>
                <span>🎯 Puro</span>
                <span style={{ fontSize: '0.56rem', padding: '0.05rem 0.32rem', borderRadius: '999px', backgroundColor: '#14532d', color: '#86efac', fontWeight: 800 }}>Alta Recorrência</span>
              </button>
              <button type="button" onClick={() => { setMode('custom_lab'); setGenError(''); setSniperAlert(''); }} style={{ padding: '0.48rem 0.2rem', borderRadius: '0.5rem', border: 'none', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer', backgroundColor: mode === 'custom_lab' ? '#6b21a8' : 'transparent', color: mode === 'custom_lab' ? '#fff' : '#a1a1aa', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.12rem' }}>
                <span>🧪 Lab</span>
                <span style={{ fontSize: '0.56rem', color: '#c084fc', fontWeight: 700 }}>Autoral</span>
              </button>
              <button
                type="button"
                onClick={handleSelectSniperTab}
                style={{
                  padding: '0.48rem 0.2rem',
                  borderRadius: '0.5rem',
                  border: mode === 'sniper_15' ? '1px solid #facc15' : 'none',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  backgroundColor: mode === 'sniper_15' ? '#b45309' : 'transparent',
                  color: mode === 'sniper_15' ? '#fff' : !sniperUnlocked ? '#a1a1aa' : sniperAllowedV67 ? '#fbbf24' : '#71717a',                 cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.12rem',
                }}
              >
                <span>{!sniperUnlocked ? '🔒 Sniper15' : sniperAllowedV67 ? '🎯 Sniper15' : '⏳ Sniper15'}</span>
                <span style={{ fontSize: '0.56rem', padding: '0.05rem 0.32rem', borderRadius: '999px', backgroundColor: '#78350f', color: '#fde68a', fontWeight: 800 }}>Matador</span>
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
                    <strong style={{ color: '#fbbf24' }}>🎯 Sniper15 Supreme — Tridente 2+1/1 (Matador de Teto)</strong>
                    <span style={{ backgroundColor: '#dcfce7', color: '#15803d', padding: '0.15rem 0.45rem', borderRadius: '0.3rem', fontSize: '0.68rem', fontWeight: 800 }}>
                      Matriz {currentResult?.analysis.matrix19?.length || 18} • Grade 3×5
                    </span>
                  </div>
                  <span style={{ color: '#d4d4d8' }}>
                    Tridente elástico 2+1/1 com inclusão cruzada na Grade 3×5 Híbrida e expansão automática do pool (18 → 19 → 20 dez.) conforme o Livro-Caixa.
                  </span>
                </>
              )}
              {mode === 'v4_1_elastic_full' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: '#f0abfc' }}>⚡ Elástico Full — Matador de Piso Financeiro</strong>
                    <span style={{ backgroundColor: '#14532d', color: '#86efac', padding: '0.15rem 0.45rem', borderRadius: '0.3rem', fontSize: '0.68rem', fontWeight: 800 }}>+1.900% concentração</span>
                  </div>
                                   <span style={{ color: '#d4d4d8' }}>
                    Fixas dinâmicas por regime térmico (0 a 4 fixas com freio anti-exaustão), fechamento por complementos disjuntos e roteamento bifurcado na ressaca.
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <strong style={{ color: '#e879f9' }}>
                      {isChaosActiveForPure
                        ? '🌀 Puro v6.7 • Caos Controlado (Cota 4-6-5)'
                        : '🎯 Pure Supreme (Matriz 20 • Grade 2×10)'}
                    </strong>
                    <span
                      style={{
                        backgroundColor: isChaosActiveForPure ? '#7c2d12' : '#14532d',
                        color: isChaosActiveForPure ? '#fed7aa' : '#86efac',
                        padding: '0.15rem 0.45rem',
                        borderRadius: '0.3rem',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                      }}
                    >
                      {isChaosActiveForPure ? 'Fechamento de Ciclo • Overlap ≤10' : 'Alta Recorrência'}
                    </span>
                  </div>
                  <span style={{ color: '#d4d4d8' }}>
                    {isChaosActiveForPure
                      ? 'Modo anti-entropia ativado pelo Semáforo Laranja/Vermelho: combina 4 favoritas + 6 intermediárias + 5 de zona fria/atrasadas do ciclo com dispersão máxima entre bilhetes.'
                      : 'Elimina as 5 dezenas mortas e preserva 20 vivas (imunidade de líderes), distribuídas na Grade 2×10 com cota 3-3-3-3-3 e densidade uniforme.'}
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
                      <input type="text" inputMode="numeric" value={labMatrixText} onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); setLabMatrixText(d); if (d !== '') setLabMatrixSize(Math.min(25, Math.max(17, Number(d)))); }} onBlur={() => { const v = Math.min(25, Math.max(17, Number(labMatrixText) || 19)); setLabMatrixSize(v); setLabMatrixText(String(v)); }} style={{ width: '100%', padding: '0.45rem', borderRadius: '0.4rem', backgroundColor: '#ffffff', border: '1px solid #930089', color: '#581c87', boxSizing: 'border-box', fontWeight: 800 }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.7rem', color: '#a1a1aa' }}>Fixas (0 a 10)</label>
                      <input type="text" inputMode="numeric" value={labFixedText} onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); setLabFixedText(d); if (d !== '') setLabFixedCount(Math.min(10, Math.max(0, Number(d)))); }} onBlur={() => { const v = Math.min(10, Math.max(0, Number(labFixedText) || 0)); setLabFixedCount(v); setLabFixedText(String(v)); }} style={{ width: '100%', padding: '0.45rem', borderRadius: '0.4rem', backgroundColor: '#ffffff', border: '1px solid #930089', color: '#581c87', boxSizing: 'border-box', fontWeight: 800 }} />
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
                      <button key={sz} type="button" onClick={() => setTicketSize(sz)} style={{ padding: '0.28rem 0.45rem', borderRadius: '0.35rem', border: ticketSize === sz ? '1.5px solid #e879f9' : '1px solid #3b1747', backgroundColor: ticketSize === sz ? '#930089' : '#09060d', color: unlocked ? '#fff' : '#a1a1aa', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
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

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem', margin: '0.15rem 0' }}>
                         {draws.length > 0 && (
                <div style={{ textAlign: 'center', fontSize: '0.68rem', fontWeight: 900, letterSpacing: '0.04em', padding: '0.22rem 0.75rem', borderRadius: '999px', backgroundColor: upcomingEngineState === 'CACA' ? '#fef3c7' : '#e0f2fe', border: upcomingEngineState === 'CACA' ? '1px solid #f59e0b' : '1px solid #38bdf8', color: upcomingEngineState === 'CACA' ? '#92400e' : '#075985' }}>
                  {`🔥 ${liveAdvice.badgeLabel} • ALVO #${nextContestNum}`}
                </div>
              )}

              <button type="button" onClick={handleGenerate} disabled={generating || draws.length === 0} className={generating || draws.length === 0 ? undefined : upcomingEngineState === 'CACA' ? 'btn-aura-caca' : 'btn-aura-cruzeiro'} style={{ width: 'auto', minWidth: '235px', maxWidth: '92%', padding: '0.58rem 1.35rem', borderRadius: '999px', border: 'none', borderBottom: generating || draws.length === 0 ? '4px solid #27272a' : upcomingEngineState === 'CACA' ? '4px solid #78350f' : '4px solid #0c4a6e', background: generating || draws.length === 0 ? '#52525b' : undefined, color: '#ffffff', fontSize: '0.86rem', fontWeight: 900, letterSpacing: '0.02em', cursor: generating || draws.length === 0 ? 'not-allowed' : 'pointer' }}>
                          {generating ? `⚙️ Processando Motor ${APP_VERSION}...` : draws.length === 0 ? '⚠️ Aguardando sorteios' : isFreePlan ? '🔓 Liberar Geração (Ver Planos)' : `🚀 Gerar Bilhetes (${ticketCount}x • ${ticketSize} dez.)`}

              </button>
            </div>


            <div style={{ padding: '0.8rem', borderRadius: '0.75rem', backgroundColor: '#120d18', border: '1px solid #3b1747', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                <span>Cartões neste clique ({isFreePlan ? 'Assine' : `Máx: ${maxPerClick}`}):</span>
                <input type="text" inputMode="numeric" disabled={isFreePlan} value={ticketCountText} onChange={(e) => { const digits = e.target.value.replace(/\D/g, ''); setTicketCountText(digits); if (digits !== '') setTicketCount(Math.max(1, Math.min(maxPerClick, Number(digits)))); }} onBlur={() => { const valid = Math.max(1, Math.min(maxPerClick, Number(ticketCountText) || 1)); setTicketCount(valid); setTicketCountText(String(valid)); }} style={{ width: '3.8rem', padding: '0.32rem', borderRadius: '0.4rem', border: '1.5px solid #930089', backgroundColor: '#ffffff', color: '#581c87', textAlign: 'center', fontSize: '0.86rem', fontWeight: 800 }} />
              </div>

                         {isMirrorOptionalRange && (
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '0.5rem', borderTop: '1px solid #2e1538', fontSize: '0.78rem', cursor: manualMirrorUnlocked ? 'pointer' : 'not-allowed', opacity: manualMirrorUnlocked ? 1 : 0.72 }}>
                  <div>
                    <strong style={{ color: '#38bdf8', display: 'block' }}>{manualMirrorUnlocked ? '🪞 Manobra de Defesa: Escudo Espelho Invertido (ei)' : '🔒 Escudo Espelho Invertido (Trimestral+)'}</strong>
                    <span style={{ color: '#a1a1aa', fontSize: '0.68rem' }}>Injeta as 2 melhores dezenas da borda de exclusão na cauda contra zebras.</span>
                  </div>
                  <input type="checkbox" checked={manualMirrorUnlocked && useMirrorShield} onChange={(e) => { if (!manualMirrorUnlocked) { setShowPlanModal(true); return; } setUseMirrorShield(e.target.checked); }} style={{ width: '1.15rem', height: '1.15rem', accentColor: '#0284c7', flexShrink: 0, marginLeft: '0.5rem' }} />
                </label>
              )}



              {isMirrorAutoRange && (
                <div style={{ padding: '0.55rem 0.65rem', borderRadius: '0.5rem', backgroundColor: '#e0f2fe', border: '1px solid #38bdf8', fontSize: '0.72rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: '#0369a1' }}>🪞 Escudo Espelho Invertido (ei): ATIVO AUTOMÁTICO ({mirrorProtectedCount} cartões)</strong>
                    <button type="button" onClick={() => setShowMirrorInfo(!showMirrorInfo)} style={{ background: 'none', border: '1px solid #930089', borderRadius: '999px', padding: '0.1rem 0.45rem', color: '#6b21a8', fontSize: '0.66rem', fontWeight: 800, cursor: 'pointer' }}>{showMirrorInfo ? 'Fechar' : '? Como funciona'}</button>
                  </div>
                  {showMirrorInfo && <p style={{ margin: '0.4rem 0 0 0', color: '#27272a', lineHeight: 1.4 }}>A partir de <strong>15 cartões</strong>, o motor insere as 2 melhores dezenas da borda de exclusão nos cartões finais, blindando o lote contra zebras.</p>}
                </div>
              )}

              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '0.5rem', borderTop: '1px solid #2e1538', fontSize: '0.78rem', cursor: canDiversifyBolao ? 'pointer' : 'not-allowed', opacity: canDiversifyBolao ? 1 : 0.72 }}>
                <div>
                  <strong style={{ color: '#f0abfc', display: 'block' }}>{canDiversifyBolao ? '🛡️ Diversificar Lotes Múltiplos (Bolão)' : '🔒 Diversificar Lotes Múltiplos (Semestral+)'}</strong>
                  <span style={{ color: '#a1a1aa', fontSize: '0.68rem' }}>Mantém as térmicas principais e rotaciona fixas de borda a partir do 2º lote no mesmo concurso.</span>
                </div>
                <input type="checkbox" checked={canDiversifyBolao && diversifyBolao} onChange={(e) => { if (!canDiversifyBolao) { setShowPlanModal(true); return; } setDiversifyBolao(e.target.checked); }} style={{ width: '1.15rem', height: '1.15rem', accentColor: '#930089', flexShrink: 0, marginLeft: '0.5rem' }} />
              </label>
            </div>
            {canUseLedger && (
              <ExternalTicketBox
                key={mode}
                mode={mode}
                defaultContest={nextContestNum}
                maxTicketSize={maxTicketSize}
                cycleGoalInput={cycleGoalInput}
                onSaved={() => loadDashboard(userId)}
              />
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                <button type="button" disabled={backtestLoading || draws.length < 15} onClick={handleRunBacktest} style={{ padding: '0.6rem 0.4rem', borderRadius: '0.6rem', border: '1px solid #930089', backgroundColor: '#ffffff', color: '#6b21a8', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}>
                {backtestLoading ? '⏳ Simulando 50C...' : `🧪 Backtest50 (${mode === 'sniper_15' ? '🟢 Sniper15' : mode === 'v4_1_pure' ? '🟠🔴 Puro' : '🟡 Elástico'})`}
              </button>
              <button type="button" onClick={() => setShowQuickChecker(true)} style={{ padding: '0.6rem 0.4rem', borderRadius: '0.6rem', border: '1px solid #16a34a', backgroundColor: '#f0fdf4', color: '#15803d', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}>
                ✅ Conferir Bilhetes
              </button>
            </div>

                      {backtestData && (
              <div style={{ padding: '0.85rem', borderRadius: '0.75rem', backgroundColor: '#ffffff', border: '1.5px solid #930089', fontSize: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: '#6b21a8' }}>
                    📊 Backtest • {backtestData.summary.testedContests} Concursos ({backtestData.summary.ticketsPerContest || ticketCount} jogos/conc.)
                  </strong>
                  <button type="button" onClick={() => setBacktestData(null)} style={{ background: 'none', border: 'none', color: '#52525b', fontWeight: 700, cursor: 'pointer' }}>✕</button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', textAlign: 'center' }}>
                  <div style={{ padding: '0.4rem', borderRadius: '0.4rem', backgroundColor: '#faf5ff', border: '1px solid #d8b4fe' }}>
                    <span style={{ display: 'block', fontSize: '0.64rem', color: '#3f3f46' }}>Média Matriz</span>
                    <strong style={{ color: '#6b21a8' }}>{backtestData.summary.avgMatrixHits} pts</strong>
                  </div>
                  <div style={{ padding: '0.4rem', borderRadius: '0.4rem', backgroundColor: '#f0fdf4', border: '1px solid #86efac' }}>
                    <span style={{ display: 'block', fontSize: '0.64rem', color: '#166534' }}>Contemplados</span>
                    <strong style={{ color: '#15803d' }}>{backtestData.summary.totalPrizeTickets} / {backtestData.summary.totalTicketsPlayed || 0}</strong>
                  </div>
                  <div style={{ padding: '0.4rem', borderRadius: '0.4rem', backgroundColor: '#fefce8', border: '1px solid #facc15' }}>
                    <span style={{ display: 'block', fontSize: '0.64rem', color: '#854d0e' }}>Teto 14/15 pts</span>
                    <strong style={{ color: '#ca8a04' }}>{backtestData.summary.tickets14Or15}</strong>
                  </div>
                </div>

                {typeof backtestData.summary.totalPrizeBRL === 'number' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', textAlign: 'center' }}>
                    <div style={{ padding: '0.38rem', borderRadius: '0.4rem', backgroundColor: '#f4f4f5', border: '1px solid #d4d4d8' }}>
                      <span style={{ display: 'block', fontSize: '0.62rem', color: '#52525b' }}>Investido</span>
                      <strong style={{ color: '#18181b', fontSize: '0.72rem' }}>R$ {backtestData.summary.totalInvestedBRL?.toFixed(2).replace('.', ',')}</strong>
                    </div>
                    <div style={{ padding: '0.38rem', borderRadius: '0.4rem', backgroundColor: '#ecfdf5', border: '1px solid #6ee7b7' }}>
                      <span style={{ display: 'block', fontSize: '0.62rem', color: '#065f46' }}>Retorno Bruto</span>
                      <strong style={{ color: '#059669', fontSize: '0.72rem' }}>R$ {backtestData.summary.totalPrizeBRL.toFixed(2).replace('.', ',')}</strong>
                    </div>
                    <div style={{ padding: '0.38rem', borderRadius: '0.4rem', backgroundColor: (backtestData.summary.netBalanceBRL || 0) >= 0 ? '#dcfce7' : '#fef2f2', border: (backtestData.summary.netBalanceBRL || 0) >= 0 ? '1px solid #4ade80' : '1px solid #fca5a5' }}>
                      <span style={{ display: 'block', fontSize: '0.62rem', color: '#3f3f46' }}>Saldo Líquido</span>
                      <strong style={{ color: (backtestData.summary.netBalanceBRL || 0) >= 0 ? '#15803d' : '#b91c1c', fontSize: '0.72rem' }}>
                        {(backtestData.summary.netBalanceBRL || 0) >= 0 ? '+' : ''}R$ {(backtestData.summary.netBalanceBRL || 0).toFixed(2).replace('.', ',')}
                      </strong>
                    </div>
                  </div>
                )}

                <div style={{ maxHeight: '165px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                  {backtestData.rounds.map((r) => {
                    const winnersCount = r.totalWinningTickets ?? (r.tickets11 + r.tickets12 + r.tickets13 + r.tickets14 + r.tickets15);
                    const qtyRound = backtestData.summary.ticketsPerContest || ticketCount;
                    return (
                      <div key={r.contestNumber} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', padding: '0.35rem 0.5rem', borderRadius: '0.35rem', backgroundColor: '#faf5ff', border: '1px solid #f3e8ff', fontSize: '0.7rem', color: '#18181b' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span><strong>#{r.contestNumber}</strong> ({r.state})</span>
                          <span>Matriz: <strong>{r.matrixHits}/15</strong> • Melhor: <strong style={{ color: r.bestTicketHits >= 11 ? '#15803d' : '#3f3f46' }}>{r.bestTicketHits} pts</strong></span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.66rem', color: '#52525b' }}>
                          <span>
                            🎟️ Contemplados: <strong style={{ color: winnersCount > 0 ? '#15803d' : '#71717a' }}>{winnersCount}/{qtyRound}</strong>
                            {winnersCount > 0 && ` (${[
                              r.tickets11 > 0 ? `${r.tickets11}×11` : '',
                              r.tickets12 > 0 ? `${r.tickets12}×12` : '',
                              r.tickets13 > 0 ? `${r.tickets13}×13` : '',
                              r.tickets14 > 0 ? `${r.tickets14}×14` : '',
                              r.tickets15 > 0 ? `${r.tickets15}×15` : '',
                            ].filter(Boolean).join(', ')})`}
                          </span>
                          <strong style={{ color: (r.roundPrizeBRL || 0) > 0 ? '#059669' : '#71717a' }}>
                            R$ {(r.roundPrizeBRL || 0).toFixed(2).replace('.', ',')}
                          </strong>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {genError && <div style={{ padding: '0.8rem', borderRadius: '0.75rem', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c', fontSize: '0.85rem', fontWeight: 700 }}>❌ {genError}</div>}

            {currentResult && (
              <div ref={resultsAnchorRef} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', scrollMarginTop: '4.5rem' }}>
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

                  {currentResult.entryAdvisory && (
                    <div style={{ padding: '0.65rem', borderRadius: '0.55rem', backgroundColor: currentResult.entryAdvisory.statusLevel === 'MAX_ATTACK' || currentResult.entryAdvisory.statusLevel === 'GO' || currentResult.entryAdvisory.statusLevel === 'STRONG' ? '#f0fdf4' : currentResult.entryAdvisory.statusLevel === 'STOP' || currentResult.entryAdvisory.statusLevel === 'SHIELD' ? '#fef2f2' : '#fefce8', border: currentResult.entryAdvisory.statusLevel === 'MAX_ATTACK' || currentResult.entryAdvisory.statusLevel === 'GO' || currentResult.entryAdvisory.statusLevel === 'STRONG' ? '1.5px solid #16a34a' : currentResult.entryAdvisory.statusLevel === 'STOP' || currentResult.entryAdvisory.statusLevel === 'SHIELD' ? '1.5px solid #f87171' : '1.5px solid #facc15', display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.76rem', color: '#18181b' }}>{currentResult.entryAdvisory.headline}</strong>
                        <span style={{ fontSize: '0.66rem', fontWeight: 800, backgroundColor: '#ffffff', border: '1px solid #d8b4fe', color: '#6b21a8', padding: '0.12rem 0.45rem', borderRadius: '999px' }}>
                          Índice {currentResult.entryAdvisory.opportunityIndex}% • EV {currentResult.entryAdvisory.totalEvPercent}%
                        </span>
                      </div>
                      <span style={{ fontSize: '0.7rem', color: '#27272a', lineHeight: 1.4 }}>{currentResult.entryAdvisory.actionMessage}</span>
                    </div>
                  )}
                  {currentResult.analysis.matrix19 && currentResult.analysis.matrix19.length > 0 && (
                    <div><strong style={{ color: '#e879f9' }}>Matriz Ativa ({currentResult.analysis.matrix19.length} dez.): </strong>{currentResult.analysis.matrix19.map(pad2).join(' - ')}</div>
                  )}
                  {currentResult.analysis.eiNumbers && currentResult.analysis.eiNumbers.length > 0 && (
                    <div><strong style={{ color: '#38bdf8' }}>Termo ei ({currentResult.analysis.eiNumbers.length}): </strong>{currentResult.analysis.eiNumbers.map(pad2).join(' - ')}</div>
                  )}
                  {currentResult.analysis.fixedNumbers.length > 0 && (
                    <div><strong style={{ color: '#facc15' }}>Fixas Aplicadas ({currentResult.analysis.fixedNumbers.length}): </strong>{currentResult.analysis.fixedNumbers.map(pad2).join(' - ')}</div>
                  )}
                  {currentResult.analysis.exhaustedBlocked && currentResult.analysis.exhaustedBlocked.length > 0 && (
                    <div><strong style={{ color: '#b45309' }}>Freio Exaustão (vetadas das fixas): </strong>{currentResult.analysis.exhaustedBlocked.map(pad2).join(' - ')}</div>
                  )}
                  {currentResult.analysis.leaders && currentResult.analysis.leaders.length > 0 && (
                    <div><strong style={{ color: '#c084fc' }}>{currentResult.analysis.leaders.length} Líderes: </strong>{currentResult.analysis.leaders.map(pad2).join(' - ')}</div>
                  )}
                  {currentResult.analysis.satellites && currentResult.analysis.satellites.length > 0 && (
                    <div><strong style={{ color: '#94a3b8' }}>{currentResult.analysis.satellites.length} Satélites: </strong>{currentResult.analysis.satellites.map(pad2).join(' - ')}</div>
                  )}
                                   <div><strong style={{ color: '#f87171' }}>Excluídas ({currentResult.analysis.excluded6.length}): </strong>{currentResult.analysis.excluded6.map(pad2).join(' - ')}</div>
                           {currentResult.analysis.anomalySummary && (
                    <div style={{ paddingTop: '0.35rem', borderTop: '1px solid #3b1747', fontSize: '0.72rem', color: '#e9d5ff' }}>
                      <strong>{`🧬 Assinatura ${APP_VERSION}: `}</strong>
                      {currentResult.analysis.anomalySummary.exclusionPattern} •{' '}
                      {currentResult.analysis.anomalySummary.ticketBlocks.join(' | ')}
                    </div>
                  )}

                  {currentResult.analysis.lotQuality && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem', paddingTop: '0.4rem', borderTop: '1px solid #3b1747', fontSize: '0.72rem' }}>
                      <strong style={{ color: currentResult.analysis.lotQuality.score === 10.0 ? '#4ade80' : '#fbbf24' }}>
                        • 🏅 Auditoria Engine v6.0: {currentResult.analysis.lotQuality.score.toFixed(1)} / 10.0 • Malha 2×2 + Cruz Central + Áureo

                      </strong>

                      {currentResult.analysis.lotQuality.warnings.length > 0 && (
                        <span style={{ color: '#fca5a5', fontSize: '0.68rem' }}>
                          {currentResult.analysis.lotQuality.warnings.join(' • ')}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {currentResult.tickets.length > 0 && (() => {
                  const mirrorSet = new Set(currentResult.analysis.mirrorCardIndices || []);
                  return (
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
                      {copiedMsg && <div style={{ textAlign: 'center', fontSize: '0.8rem', color: '#4ade80', fontWeight: 700 }}>{copiedMsg}</div>}
                      {currentResult.tickets.map((t, idx) => (
                        <TicketCard key={`${idx}-${t.join('-')}`} index={idx} ticket={t} fixedNumbers={currentResult.analysis.fixedNumbers} isMirrorCard={mirrorSet.has(idx)} onRemove={() => handleRemoveGeneratedTicket(idx)} />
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
                  );
                })()}
              </div>
            )}
                       </>
            )}
          </div>
        )}


                {tab === 'caixa' && (
          <LedgerTab
            canUseLedger={canUseLedger}
            onOpenPlans={() => setShowPlanModal(true)}
            activeCycle={activeCycle}
            activeCycleLf={activeCycleLf}
            activeCycleLm={activeCycleLm}
            closedCycles={closedCycles}
            recentTickets={recentTickets}
            drawnNumbersMap={drawnNumbersMap}
            lotomaniaDrawnMap={lotomaniaDrawnMap}
            matrixByContest={matrixByContest}
            cycleGoalInput={cycleGoalInput}
            setCycleGoalInput={setCycleGoalInput}
            updatingCycle={updatingCycle}
            onCycleAction={(act, mod, cId, goalVal) =>
              handleDashboardAction({
                action: act,
                modality: mod,
                cycleId: cId,
                targetContests: goalVal ?? cycleGoalInput,
              })
            }
            onAdjustBankroll={(op, amount, mod, cId) =>
              handleDashboardAction({
                action: 'adjust_bankroll',
                operation: op,
                amount,
                modality: mod,
                cycleId: cId,
                targetContests: cycleGoalInput,
              })
            }
            onDeleteTicket={(tid) => handleDashboardAction({ action: 'delete_ticket', ticketId: tid })}

            onDeleteContestTickets={(cNum, cId) =>
              handleDashboardAction({ action: 'delete_contest_tickets', targetContest: cNum, cycleId: cId })
            }
            onDeleteClosedCycle={(cId) =>
              handleDashboardAction({ action: 'delete_closed_cycle', cycleId: cId })
            }
            onReopenClosedCycle={(cId) =>
              handleDashboardAction({ action: 'reopen_closed_cycle', cycleId: cId })
            }
          />


        )}


        {tab === 'sorteios' && (
          <DrawsTab
            isAdmin={isAdmin}
            draws={draws}
            auditReports={auditReports}
            auditSummary={auditSummary}
            lmAuditReports={lmAuditReports}
            lmAuditSummary={lmAuditSummary}
            onRefresh={() => loadDashboard(userId)}
          />
        )}


        <footer style={{ marginTop: '1.75rem', paddingTop: '0.9rem', borderTop: '1px solid #d8b4fe', textAlign: 'center', fontSize: '0.72rem', color: '#a1a1aa', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setLegalTab('terms')} style={{ background: 'none', border: 'none', color: '#e879f9', textDecoration: 'underline', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}>Termos de Uso</button>
            <span>•</span>
            <button type="button" onClick={() => setLegalTab('responsible')} style={{ background: 'none', border: 'none', color: '#fbbf24', textDecoration: 'underline', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}>🔞 Jogo Responsável (+18)</button>
            <span>•</span>
            <button type="button" onClick={() => setLegalTab('privacy')} style={{ background: 'none', border: 'none', color: '#e879f9', textDecoration: 'underline', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}>Privacidade</button>
          </div>
          <p style={{ margin: 0, fontSize: '0.66rem', color: '#71717a', lineHeight: 1.4 }}>
            Ferramenta independente de análise estatística e combinatória. Não possui vínculo com a Caixa Econômica Federal e não garante premiações futuras. Proibido para menores de 18 anos.
          </p>
        </footer>
      </main>

            <nav style={{ position: 'fixed', bottom: 0, left: 0, right: 0, backgroundColor: '#120d18', borderTop: '1px solid #3b1747', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', padding: '0.55rem 0', zIndex: 20 }}>
        <button type="button" onClick={() => setTab('gerador')} style={{ background: 'none', border: 'none', color: tab === 'gerador' ? '#e879f9' : '#a1a1aa', fontSize: '0.8rem', fontWeight: 700 }}>🎯 Gerador</button>
        <button type="button" onClick={() => setTab('caixa')} style={{ background: 'none', border: 'none', color: tab === 'caixa' ? '#e879f9' : '#a1a1aa', fontSize: '0.8rem', fontWeight: 700 }}>💰 Controle de Banca</button>
        <button type="button" onClick={() => setTab('sorteios')} style={{ background: 'none', border: 'none', color: tab === 'sorteios' ? '#e879f9' : '#a1a1aa', fontSize: '0.8rem', fontWeight: 700 }}>📊 Sorteios</button>
      </nav>

    </div>
  );
}
