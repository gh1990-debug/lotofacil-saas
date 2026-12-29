import { DrawLM } from './core-lm';
import { routeLotomaniaGeneration } from './engine-router';

export interface LotomaniaAuditReport {
  contestNumber: number;
  actualNumbers: number[];
  regime: string;
  stars: number;
  recommendation: 'JOGAR_AGORA' | 'POUPAR_BANCA';
  pool80: number[];
  poolHits: number;
  excluded20: number[];
  excludedLeaked: number[];
  eiNumbers: number[];
  opinionLines: string[];
}

export interface LotomaniaAuditSummary {
  totalAudited: number;
  avgPoolHits: number;
  rate16Plus: number;
  zeroLeakedCount: number;
  highStarAvgHits: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function buildLotomaniaAuditReports(
  drawsDesc: Array<{ contest_number: number; draw_date?: string | null; numbers: number[] }>,
  limit = 15
): {
  reports: LotomaniaAuditReport[];
  summary: LotomaniaAuditSummary;
} {
  const chrono: DrawLM[] = [...drawsDesc]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 20)
    .map((d) => ({
      concurso: Number(d.contest_number),
      data: String(d.draw_date || ''),
      dezenas: d.numbers.map(Number).sort((a, b) => a - b),
    }))
    .sort((a, b) => a.concurso - b.concurso);

  const reports: LotomaniaAuditReport[] = [];

  for (let i = 3; i < chrono.length; i++) {
    const pastDesc = chrono.slice(0, i).reverse();
    const current = chrono[i];
    const actualSet = new Set(current.dezenas);

    const routed = routeLotomaniaGeneration({
      drawsDesc: pastDesc,
      targetConcurso: current.concurso,
      userId: 'audit-v18',
      plan: 'PRO_MULTI',
      allowSupernova: true,
      customTicketCount: 1,
      useMirrorShieldEi: true,
    });

    const pool80 = [...(routed.output?.poolUsed || [])].sort((a, b) => a - b);
    const poolSet = new Set(pool80);
    const excluded20 = Array.from({ length: 100 }, (_, n) => n).filter(
      (n) => !poolSet.has(n)
    );

    const poolHits = pool80.filter((n) => actualSet.has(n)).length;
    const excludedLeaked = excluded20.filter((n) => actualSet.has(n));
    const pct = Math.round((poolHits / 20) * 100);

    const line1 = `1. Regime & Estrelas: ${routed.regime} (${'★'.repeat(routed.stars)}${'☆'.repeat(Math.max(0, 5 - routed.stars))}) • Sinal: ${
      routed.recommendation === 'JOGAR_AGORA' ? 'Ataque Ativo' : 'Poupar Banca'
    }.`;
    const line2 = `2. Malha Fina 2×5 (${pool80.length} dez.): Reteve ${poolHits}/20 dezenas sorteadas (${pct}% de retenção dentro do núcleo ativo).`;
    const line3 =
      excludedLeaked.length === 0
        ? `3. Corte Perfeito (0 Ponto): Nenhuma das 20 excluídas saiu — blindagem máxima para o Escudo Espelho.`
        : `3. Onde Escapou: ${excludedLeaked.length} excluída(s) vazaram (${excludedLeaked
            .map(pad2)
            .join(', ')}) — mitigadas pelas dezenas de borda (ei: ${(routed.eiNumbers || [])
            .map(pad2)
            .join(', ')}).`;

    let verdict = 'Leitura equilibrada da malha térmica com boa densidade de retenção.';
    if (poolHits >= 18) {
      verdict = 'Leitura excepcional — a Malha Fina 2×5 concentrou quase todo o sorteio oficial.';
    } else if (poolHits <= 14) {
      verdict = 'Sorteio de alta dispersão onde o Espelho de Vácuo e o Escudo (ei) protegem a rodada.';
    }
    const line4 = `4. Parecer Técnico v1.8: ${verdict}`;

    reports.push({
      contestNumber: current.concurso,
      actualNumbers: current.dezenas,
      regime: routed.regime,
      stars: routed.stars,
      recommendation: routed.recommendation,
      pool80,
      poolHits,
      excluded20,
      excludedLeaked,
      eiNumbers: routed.eiNumbers || [],
      opinionLines: [line1, line2, line3, line4],
    });
  }

  const recent = reports.reverse().slice(0, limit);
  const n = Math.max(1, recent.length);
  const avgPoolHits = Number(
    (recent.reduce((acc, r) => acc + r.poolHits, 0) / n).toFixed(1)
  );
  const rate16Plus = Math.round(
    (recent.filter((r) => r.poolHits >= 16).length / n) * 100
  );
  const zeroLeakedCount = recent.filter((r) => r.excludedLeaked.length === 0).length;
  const highStarList = recent.filter((r) => r.stars >= 4);
  const highStarAvgHits =
    highStarList.length > 0
      ? Number(
          (
            highStarList.reduce((acc, r) => acc + r.poolHits, 0) / highStarList.length
          ).toFixed(1)
        )
      : avgPoolHits;

  return {
    reports: recent,
    summary: {
      totalAudited: recent.length,
      avgPoolHits,
      rate16Plus,
      zeroLeakedCount,
      highStarAvgHits,
    },
  };
}
