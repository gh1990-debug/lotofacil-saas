'use client';

import { useEffect, useState } from 'react';

type GenerationMode = 'v4_1_elastic_full' | 'v4_1_pure' | 'custom_lab';
type ActiveTab = 'gerador' | 'caixa' | 'sorteios';

interface DrawItem {
  contest_number: number;
  draw_date: string;
  numbers: number[];
  even_count: number;
  odd_count: number;
  frame_count: number;
  sum_total: number;
  repeated_from_prev: number | null;
}

interface TicketItem {
  id: string;
  target_contest: number;
  mode: string;
  engine_state: string;
  numbers: number[];
  fixed_numbers: number[];
  is_checked: boolean;
  hits: number | null;
  prize_won: number;
}

interface CycleItem {
  id: string;
  cycle_number: number;
  start_contest: number;
  target_contests: number;
  contests_played: number;
  total_invested: number;
  total_won: number;
  status: string;
}

interface GenerationAnalysis {
  state: 'CACA' | 'CRUZEIRO' | 'CUSTOM';
  lastContestNumber: number;
  targetContestNumber: number;
  lastRepeatedCount: number;
  lastReturningAbsentCount: number;
  matrix19: number[];
  excluded6: number[];
  fixedNumbers: number[];
  variableNumbers: number[];
}

interface DrawRow {
  id: number;
  contest: string;
  numbersText: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseSmartNumbers(raw: string): number[] {
  const cleaned = raw.trim();
  if (!cleaned) return [];

  let tokens: string[] = [];
  if (/[\s,;.\-/|]+/.test(cleaned)) {
    tokens = cleaned.split(/[\s,;.\-/|]+/).filter(Boolean);
  } else {
    const digitsOnly = cleaned.replace(/\D/g, '');
    tokens = digitsOnly.match(/.{1,2}/g) || [];
  }

  const valid = tokens
    .map((t) => parseInt(t, 10))
    .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 25);

  return Array.from(new Set(valid));
}

export default function LotofacilApp() {
  const [tab, setTab] = useState<ActiveTab>('gerador');

  const [draws, setDraws] = useState<DrawItem[]>([]);
  const [activeCycle, setActiveCycle] = useState<CycleItem | null>(null);
  const [recentTickets, setRecentTickets] = useState<TicketItem[]>([]);
  const [loadingDashboard, setLoadingDashboard] = useState(true);

  const [mode, setMode] = useState<GenerationMode>('v4_1_elastic_full');
  const [saveToLedger, setSaveToLedger] = useState<boolean>(true);
  const [cycleGoalInput, setCycleGoalInput] = useState<number>(24);
  const [updatingCycle, setUpdatingCycle] = useState<boolean>(false);

  const [generating, setGenerating] = useState<boolean>(false);
  const [genError, setGenError] = useState<string>('');
  const [analysis, setAnalysis] = useState<GenerationAnalysis | null>(null);
  const [generatedTickets, setGeneratedTickets] = useState<number[][]>([]);
  const [copiedMsg, setCopiedMsg] = useState<string>('');

  const [labMatrixSize, setLabMatrixSize] = useState<number>(19);
  const [labFixedCount, setLabFixedCount] = useState<number>(5);
  const [labTicketCount, setLabTicketCount] = useState<number>(6);
  const [labParity, setLabParity] = useState<boolean>(true);
  const [labFrame, setLabFrame] = useState<boolean>(true);
  const [labSum, setLabSum] = useState<boolean>(true);
  const [labConsecutives, setLabConsecutives] = useState<boolean>(true);
  const [labRepeated, setLabRepeated] = useState<boolean>(true);
  const [labDelta, setLabDelta] = useState<number>(3);

  const [importStatus, setImportStatus] = useState<string>('Pronto para gravar no Supabase.');
  const [importing, setImporting] = useState<boolean>(false);
  const [rows, setRows] = useState<DrawRow[]>([
    { id: 1, contest: '', numbersText: '' },
  ]);

  async function loadDashboard() {
    setLoadingDashboard(true);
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
    } finally {
      setLoadingDashboard(false);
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
        saveToLedger,
        cycleTargetContests: cycleGoalInput,
      };

      if (mode === 'custom_lab') {
        payload.customOptions = {
          matrixSize: labMatrixSize,
          fixedCount: labFixedCount,
          ticketCount: labTicketCount,
          filters: {
            parity: labParity,
            frame: labFrame,
            sum: labSum,
            consecutives: labConsecutives,
            repeatedFromPrev: labRepeated,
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
      setGenError(err instanceof Error ? err.message : 'Erro ao gerar bilhetes.');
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
    const header = `🎯 LOTOFÁCIL CONCURSO #${analysis.targetContestNumber} (${analysis.state})\n`;
    const body = generatedTickets
      .map((t, i) => `Jogo ${pad2(i + 1)}: ${t.map(pad2).join(' ')}`)
      .join('\n');
    navigator.clipboard.writeText(header + body);
    setCopiedMsg('✅ Jogos copiados para a área de transferência!');
    setTimeout(() => setCopiedMsg(''), 3500);
  }

  function addRow() {
    const lastRow = rows.at(-1);
    const nextContestNum =
      lastRow && lastRow.contest.trim() !== '' && !Number.isNaN(Number(lastRow.contest))
        ? String(Number(lastRow.contest) + 1)
        : '';

    setRows((prev) => [
      ...prev,
      { id: Date.now(), contest: nextContestNum, numbersText: '' },
    ]);
  }

  function removeRow(id: number) {
    if (rows.length === 1) return;
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  function updateRow(id: number, field: 'contest' | 'numbersText', value: string) {
    let finalValue = value;
    if (field === 'numbersText') {
      const onlyDigits = value.replace(/\D/g, '');
      if (!/[\s,;.\-/|]/.test(value.trim()) && onlyDigits.length === 30) {
        const pairs = onlyDigits.match(/.{1,2}/g);
        if (pairs) finalValue = pairs.join(' ');
      }
    }
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: finalValue } : r))
    );
  }

  async function saveAllDraws(e: React.FormEvent) {
    e.preventDefault();
    setImporting(true);
    setImportStatus('Validando e enviando concursos para o Supabase...');

    try {
      const drawsPayload = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows.at(i)!;
        const contestNum = Number(row.contest);
        const uniqueNums = parseSmartNumbers(row.numbersText);

        if (!contestNum || contestNum <= 0) {
          throw new Error(`Bloco #${i + 1}: Informe o número do concurso.`);
        }
        if (uniqueNums.length !== 15) {
          throw new Error(
            `Concurso #${contestNum}: Você informou ${uniqueNums.length} dezenas válidas (precisa de exatamente 15).`
          );
        }

        drawsPayload.push({
          contest_number: contestNum,
          draw_date: new Date().toISOString().slice(0, 10),
          numbers: uniqueNums,
          prize_14_value: 0,
          prize_15_value: 0,
        });
      }

      const res = await fetch('/api/cron/sync-caixa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draws: drawsPayload }),
      });

      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      setImportStatus(
        `✅ Sucesso! ${data.synced_contests.length} concurso(s) gravado(s) (até o #${data.latest_contest})!`
      );
      setRows([{ id: Date.now(), contest: '', numbersText: '' }]);
      await loadDashboard();
    } catch (err) {
      setImportStatus(`❌ ${err instanceof Error ? err.message : 'Erro ao salvar'}`);
    } finally {
      setImporting(false);
    }
  }

  const latestDraw = draws.at(0);
  const netProfit = activeCycle
    ? Number(activeCycle.total_won) - Number(activeCycle.total_invested)
    : 0;
  const activeGoal = activeCycle?.target_contests || cycleGoalInput;

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#09090b',
        color: '#fafafa',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        paddingBottom: '5.5rem',
      }}
    >
      <header
        style={{
          padding: '1rem 1.25rem',
          borderBottom: '1px solid #27272a',
          backgroundColor: '#121215',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          position: 'sticky',
          top: 0,
          zIndex: 10,
        }}
      >
        <div>
