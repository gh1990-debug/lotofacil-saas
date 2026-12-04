import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const pageSize = 10;
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const supabase = createAdminClient();
    const { data, count, error } = await supabase
      .from('draws_lotomania')
      .select('contest_number, draw_date, numbers', { count: 'exact' })
      .order('contest_number', { ascending: false })
      .range(from, to);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    const totalItems = count || 0;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

    return NextResponse.json({
      success: true,
      draws: data || [],
      page,
      totalItems,
      totalPages,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao buscar sorteios Lotomania.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const supabase = createAdminClient();
    const incoming = Array.isArray(body.draws) ? body.draws : [];

    const records = incoming
      .map((d: { contest_number?: number; draw_date?: string; numbers?: number[] }) => ({
        contest_number: Number(d.contest_number),
        draw_date: d.draw_date || new Date().toISOString().slice(0, 10),
        numbers: [...new Set((d.numbers || []).map(Number).filter((n) => n >= 0 && n <= 99))].sort(
          (a, b) => a - b
        ),
      }))
      .filter((r: { contest_number: number; numbers: number[] }) => r.contest_number > 0 && r.numbers.length === 20);

    if (records.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Nenhum concurso válido com 20 dezenas (00..99).' },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from('draws_lotomania')
      .upsert(records, { onConflict: 'contest_number' });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      syncedContests: records.map((r: { contest_number: number }) => r.contest_number),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao gravar Lotomania.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const contestNumber = Number(searchParams.get('contest') || 0);
    if (!contestNumber) {
      return NextResponse.json({ success: false, error: 'Concurso inválido.' }, { status: 400 });
    }
    const supabase = createAdminClient();
    const { error } = await supabase
      .from('draws_lotomania')
      .delete()
      .eq('contest_number', contestNumber);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao excluir concurso Lotomania.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
