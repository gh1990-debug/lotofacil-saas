import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

interface CaixaDrawPayload {
  numero: number;
  dataApuracao?: string;
  listaDezenas?: string[];
}

async function fetchCaixaLatest(modality: 'lotofacil' | 'lotomania'): Promise<CaixaDrawPayload | null> {
  const url = `https://caixa.gov.br{modality}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  return (await res.json()) as CaixaDrawPayload;
}

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = createAdminClient();
    const [lfData, lmData] = await Promise.all([
      fetchCaixaLatest('lotofacil').catch(() => null),
      fetchCaixaLatest('lotomania').catch(() => null),
    ]);

    const synced: Record<string, number | null> = { lotofacil: null, lotomania: null };

    if (lfData?.numero && Array.isArray(lfData.listaDezenas) && lfData.listaDezenas.length === 15) {
      const numbers = lfData.listaDezenas.map(Number).sort((a, b) => a - b);
      const { error } = await supabase.from('draws').upsert({
        contest_number: Number(lfData.numero),
        draw_date: lfData.dataApuracao || null,
        numbers,
      });
      if (!error) synced.lotofacil = Number(lfData.numero);
    }

    if (lmData?.numero && Array.isArray(lmData.listaDezenas) && lmData.listaDezenas.length === 20) {
      const numbers = lmData.listaDezenas.map(Number).sort((a, b) => a - b);
      const { error } = await supabase.from('draws_lotomania').upsert({
        contest_number: Number(lmData.numero),
        draw_date: lmData.dataApuracao || null,
        numbers,
      });
      if (!error) synced.lotomania = Number(lmData.numero);
    }

    return NextResponse.json({ success: true, synced });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao sincronizar Caixa.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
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
      .from('draws')
      .delete()
      .eq('contest_number', contestNumber);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao excluir concurso Lotofácil.';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
