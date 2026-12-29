import { createAdminClient } from '@/lib/supabase/admin';

type AdminSupabase = ReturnType<typeof createAdminClient>;

export interface CycleBankrollFields {
  opening_bankroll?: number | null;
  bankroll_adjustments?: number | null;
  total_invested?: number | null;
  total_won?: number | null;
}

export function computeCycleBankroll(cycle?: CycleBankrollFields | null): {
  openingBankroll: number;
  adjustments: number;
  netCycleProfit: number;
  currentBankroll: number;
} {
  const openingBankroll = Number(cycle?.opening_bankroll ?? 0);
  const adjustments = Number(cycle?.bankroll_adjustments ?? 0);
  const invested = Number(cycle?.total_invested ?? 0);
  const won = Number(cycle?.total_won ?? 0);
  const netCycleProfit = Number((won - invested).toFixed(2));
  const currentBankroll = Number(
    (openingBankroll + adjustments + netCycleProfit).toFixed(2)
  );

  return {
    openingBankroll,
    adjustments,
    netCycleProfit,
    currentBankroll,
  };
}

/**
 * Busca a Banca Final do último ciclo encerrado da modalidade para transferir (Rollover) ao novo ciclo.
 */
export async function getRolloverOpeningBankroll(
  supabase: AdminSupabase,
  userId: string,
  isLotomania: boolean
): Promise<number> {
  const { data: pastCycles } = await supabase
    .from('user_cycles')
    .select(
      'start_contest, cycle_number, opening_bankroll, bankroll_adjustments, total_invested, total_won'
    )
    .eq('user_id', userId)
    .neq('status', 'active')
    .order('cycle_number', { ascending: false })
    .limit(20);

  const lastSameMod = (pastCycles || []).find((c) =>
    isLotomania
      ? Number(c.start_contest) === -2
      : Number(c.start_contest ?? 0) !== -2
  );

  if (!lastSameMod) return 0;
  return computeCycleBankroll(lastSameMod).currentBankroll;
}

/**
 * Renumera todos os ciclos da modalidade em ordem cronológica (1, 2, 3, 4...) sem saltos.
 */
export async function resequenceModalityCycles(
  supabase: AdminSupabase,
  userId: string,
  isLotomania: boolean
): Promise<void> {
  const { data: cycles } = await supabase
    .from('user_cycles')
    .select('id, cycle_number, start_contest, status, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  const sameMod = (cycles || []).filter((c) =>
    isLotomania
      ? Number(c.start_contest) === -2
      : Number(c.start_contest ?? 0) !== -2
  );

  const completed = sameMod.filter((c) => c.status !== 'active');
  const active = sameMod.filter((c) => c.status === 'active');
  const ordered = [...completed, ...active];

  for (let i = 0; i < ordered.length; i++) {
    const expectedNum = i + 1;
    if (Number(ordered[i].cycle_number) !== expectedNum) {
      await supabase
        .from('user_cycles')
        .update({ cycle_number: expectedNum })
        .eq('id', ordered[i].id);
    }
  }
}

/**
 * Aplica Aporte (+) ou Saque (-) na banca do ciclo ativo (criando o ciclo se ainda não existir).
 */
export async function adjustCycleBankroll(
  supabase: AdminSupabase,
  params: {
    userId: string;
    modality: 'lotofacil' | 'lotomania';
    cycleId?: string | null;
    operation: 'deposit' | 'withdraw';
    amount: number;
    defaultGoal?: number;
  }
): Promise<void> {
  const cleanAmount = Number(Math.abs(Number(params.amount || 0)).toFixed(2));
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error('Informe um valor válido maior que R$ 0,00.');
  }

  const delta = params.operation === 'deposit' ? cleanAmount : -cleanAmount;
  const isLotomania = params.modality === 'lotomania';

  let targetCycleId = params.cycleId || null;

  if (!targetCycleId) {
    const { data: activeList } = await supabase
      .from('user_cycles')
      .select('id, start_contest')
      .eq('user_id', params.userId)
      .eq('status', 'active')
      .order('created_at', { ascending: false });

    const found = (activeList || []).find((c) =>
      isLotomania
        ? Number(c.start_contest) === -2
        : Number(c.start_contest ?? 0) !== -2
    );
    targetCycleId = found?.id || null;
  }

  if (targetCycleId) {
    const { data: existing } = await supabase
      .from('user_cycles')
      .select('id, bankroll_adjustments')
      .eq('id', targetCycleId)
      .eq('user_id', params.userId)
      .maybeSingle();

    if (!existing) throw new Error('Ciclo ativo não encontrado.');

    const nextAdj = Number(
      (Number(existing.bankroll_adjustments ?? 0) + delta).toFixed(2)
    );

    const { error } = await supabase
      .from('user_cycles')
      .update({ bankroll_adjustments: nextAdj })
      .eq('id', existing.id);

    if (error) throw new Error(error.message);
    return;
  }

  // Se ainda não existe ciclo ativo nesta modalidade, cria já com o aporte/saque e rollover
  const openingBankroll = await getRolloverOpeningBankroll(
    supabase,
    params.userId,
    isLotomania
  );

  const { data: allCycles } = await supabase
    .from('user_cycles')
    .select('cycle_number, start_contest')
    .eq('user_id', params.userId)
    .order('cycle_number', { ascending: false });

  const sameMod = (allCycles || []).filter((c) =>
    isLotomania
      ? Number(c.start_contest) === -2
      : Number(c.start_contest ?? 0) !== -2
  );
  const nextCycleNum = (sameMod.at(0)?.cycle_number || 0) + 1;

  const { error: insErr } = await supabase.from('user_cycles').insert({
    user_id: params.userId,
    cycle_number: nextCycleNum,
    start_contest: isLotomania ? -2 : 0,
    target_contests: Math.min(200, Math.max(1, Number(params.defaultGoal || 24))),
    contests_played: 0,
    total_invested: 0,
    total_won: 0,
    opening_bankroll: openingBankroll,
    bankroll_adjustments: delta,
    status: 'active',
  });

  if (insErr) throw new Error(insErr.message);
}
