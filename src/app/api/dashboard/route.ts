import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  try {
    const supabase = createAdminClient();

    const { data: draws, error: drawsError } = await supabase
      .from('draws')
      .select(
        'contest_number, draw_date, numbers, even_count, odd_count, frame_count, sum_total, repeated_from_prev'
      )
      .order('contest_number', { ascending: false })
      .limit(15);

    if (drawsError) throw new Error(drawsError.message);

    const { data: activeCycle } = await supabase
      .from('user_cycles')
      .select('*')
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: recentTickets } = await supabase
      .from('generated_tickets')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(25);

    return NextResponse.json({
      success: true,
      draws: draws || [],
      activeCycle: activeCycle || null,
      recentTickets: recentTickets || [],
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao carregar dados do painel.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const supabase = createAdminClient();

    if (body.action === 'close_cycle' && body.cycleId) {
      const { error } = await supabase
        .from('user_cycles')
        .update({ status: 'completed' })
        .eq('id', body.cycleId);
      if (error) throw new Error(error.message);
    }

    if (body.action === 'update_target' && body.cycleId && body.targetContests) {
      const { error } = await supabase
        .from('user_cycles')
        .update({ target_contests: Math.max(1, Number(body.targetContests)) })
        .eq('id', body.cycleId);
      if (error) throw new Error(error.message);
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao atualizar ciclo.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
