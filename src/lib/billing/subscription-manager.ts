import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, PLAN_RANK, PlanTier } from '@/lib/config/plans';

export async function applyPlanPurchase(
  userId: string,
  targetPlanId: PlanTier,
  preapprovalId?: string | null
) {
  const supabase = createAdminClient();
  const targetPlan = getPlanById(targetPlanId);

  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('plan_tier, subscription_status, subscription_expires_at, scheduled_plan_tier')
    .eq('id', userId)
    .single();

  if (profErr || !profile) {
    throw new Error('Perfil do usuário não encontrado.');
  }

  const now = new Date();
  const currentExpires = profile.subscription_expires_at
    ? new Date(profile.subscription_expires_at)
    : null;
  const hasActiveTime = Boolean(currentExpires && currentExpires.getTime() > now.getTime());

  const currentPlanId = (profile.plan_tier || 'weekly') as PlanTier;
  const currentRank = PLAN_RANK[currentPlanId] || 1;
  const targetRank = PLAN_RANK[targetPlan.id] || 1;

  // Base de cálculo: soma a partir do vencimento atual se ainda houver dias válidos
  const baseDate = hasActiveTime ? currentExpires! : now;
  const newExpires = new Date(
    baseDate.getTime() + targetPlan.durationDays * 24 * 60 * 60 * 1000
  );

  // Regra 3: Downgrade com tempo ativo -> protege direitos atuais até vencer e agenda troca
  if (hasActiveTime && targetRank < currentRank) {
    const { error: updErr } = await supabase
      .from('profiles')
      .update({
        scheduled_plan_tier: targetPlan.id,
        subscription_expires_at: newExpires.toISOString(),
        subscription_status: 'active',
        ...(preapprovalId ? { mp_preapproval_id: preapprovalId } : {}),
      })
      .eq('id', userId);

    if (updErr) throw new Error(updErr.message);
    return {
      mode: 'downgrade_scheduled',
      message: `Downgrade agendado! Você mantém todos os recursos do plano atual até o fim do período e migra automaticamente para ${targetPlan.name} (+${targetPlan.durationDays} dias somados).`,
    };
  }

  // Regra 1 (Renovação) e Regra 2 (Upgrade imediato)
  const { error: updErr } = await supabase
    .from('profiles')
    .update({
      plan_tier: targetPlan.id,
      scheduled_plan_tier: null,
      subscription_status: 'active',
      subscription_expires_at: newExpires.toISOString(),
      ...(preapprovalId ? { mp_preapproval_id: preapprovalId } : {}),
    })
    .eq('id', userId);

  if (updErr) throw new Error(updErr.message);

  return {
    mode: targetRank > currentRank ? 'upgrade_immediate' : 'renewed',
    message:
      targetRank > currentRank
        ? `Upgrade realizado! ${targetPlan.name} liberado imediatamente (+${targetPlan.durationDays} dias somados).`
        : `Renovação concluída! +${targetPlan.durationDays} dias somados ao seu ${targetPlan.name}.`,
  };
}
