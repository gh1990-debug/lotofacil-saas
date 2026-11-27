import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlanById, PlanTier } from '@/lib/config/plans';

async function verifyAdmin(supabase: ReturnType<typeof createAdminClient>, adminId: string) {
  if (!adminId) return false;
  const { data } = await supabase
    .from('profiles')
    .select('is_admin')
    .eq('id', adminId)
    .maybeSingle();
  return Boolean(data?.is_admin);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const adminId = searchParams.get('adminId') || '';
    const supabase = createAdminClient();

    if (!(await verifyAdmin(supabase, adminId))) {
      return NextResponse.json({ success: false, error: 'Acesso negado.' }, { status: 403 });
    }

    const [{ data: profiles }, { data: authData }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, is_admin, plan_tier, subscription_status, subscription_expires_at, created_at')
        .order('created_at', { ascending: false }),
      supabase.auth.admin.listUsers({ page: 1, perPage: 500 }),
    ]);

    const emailMap = new Map<string, string>();
    for (const u of authData?.users || []) {
      if (u.id && u.email) emailMap.set(u.id, u.email);
    }

    const users = (profiles || []).map((p) => ({
      id: p.id,
      email: emailMap.get(p.id) || 'Sem e-mail',
      is_admin: Boolean(p.is_admin),
      plan_tier: p.plan_tier || 'weekly',
      subscription_status: p.subscription_status || 'pending',
      subscription_expires_at: p.subscription_expires_at || null,
      created_at: p.created_at,
    }));

    return NextResponse.json({ success: true, users });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao listar usuários.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const adminId: string = body.adminId;
    const targetUserId: string = body.targetUserId;
    const planTier: PlanTier = body.planTier || 'monthly';
    const addDays: number = Number(body.addDays || 0);
    const revoke: boolean = Boolean(body.revoke);

    const supabase = createAdminClient();
    if (!(await verifyAdmin(supabase, adminId))) {
      return NextResponse.json({ success: false, error: 'Acesso negado.' }, { status: 403 });
    }

    if (!targetUserId) {
      return NextResponse.json({ success: false, error: 'Usuário alvo ausente.' }, { status: 400 });
    }

    if (revoke) {
      const { error } = await supabase
        .from('profiles')
        .update({
          subscription_status: 'inactive',
          subscription_expires_at: null,
        })
        .eq('id', targetUserId);

      if (error) throw new Error(error.message);
      return NextResponse.json({ success: true });
    }

    const plan = getPlanById(planTier);
    const { data: currentProfile } = await supabase
      .from('profiles')
      .select('subscription_expires_at, subscription_status')
      .eq('id', targetUserId)
      .maybeSingle();

    const now = Date.now();
    const currentExp =
      currentProfile?.subscription_status === 'active' && currentProfile?.subscription_expires_at
        ? new Date(currentProfile.subscription_expires_at).getTime()
        : now;
    const baseTime = Math.max(now, currentExp);
    const daysToGrant = addDays > 0 ? addDays : plan.durationDays;
    const newExpiresAt = new Date(baseTime + daysToGrant * 24 * 60 * 60 * 1000).toISOString();

    const { error } = await supabase
      .from('profiles')
      .update({
        plan_tier: plan.id,
        subscription_status: 'active',
        subscription_expires_at: newExpiresAt,
      })
      .eq('id', targetUserId);

    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao atualizar assinatura.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
