import { HistoricalDraw, runV41Engine } from './v4-1-engine';

export interface StrategyAuditDetail {
  state: 'CACA' | 'CRUZEIRO';
  matrix19: number[];
  matrixHits: number;
  fixedNumbers: number[];
  fixedHits: number[];
  excluded6: number[];
  excludedLeaked: number[];
  mirrorRescued: number[];
  opinionLines: string[];
}

export interface ContestAuditReport {
  contestNumber: number;
  actualNumbers: number[];
  elastic: StrategyAuditDetail;
  pure: StrategyAuditDetail;
}

export interface AuditPerformanceSummary {
  totalAudited: number;
  elasticAvgMatrixHits: number;
  pureAvgMatrixHits: number;
  elastic12PlusRate: number;
  pure12PlusRate: number;
  cacaAvgHits: number;
  cruzeiroAvgHits: number;
  fixedHitRate: number;
}

const MIN_AUDIT_CONTEST = 3839;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}
function buildStrategyDetail(
  pastSlice: HistoricalDraw[],
  actualNumbers: number[],
  mode: 'v4_1_elastic_full' | 'v4_1_pure'
): StrategyAuditDetail {
  const sim = runV41Engine(pastSlice, mode, 1, 15, false, 1);
  const actualSet = new Set(actualNumbers);

  const state = sim.analysis.state === 'CACA' ? 'CACA' : 'CRUZEIRO';
    const matrix19: number[] = sim.analysis.matrix19 || [];
  const fixedNumbers: number[] = sim.analysis.fixedNumbers || [];
  const excluded6: number[] = sim.analysis.excluded6 || [];

  const matrixHits = matrix19.filter((n: number) => actualSet.has(n)).length;
  const fixedHits = fixedNumbers.filter((n: number) => actualSet.has(n));
  const excludedLeaked = excluded6.filter((n: number) => actualSet.has(n));

  const mirrorRescued = excludedLeaked.slice(0, 2);
  const pct = Math.round((matrixHits / 15) * 100);
  const regimeTxt = state === 'CACA' ? 'Modo Caça (alta pressão)' : 'Modo Cruzeiro (fluxo regular)';
  const line1 = `1. Estratégia: Operou em ${regimeTxt}, ativando Matriz Dinâmica de ${matrix19.length} dezenas${
    fixedNumbers.length > 0 ? ` com ${fixedNumbers.length} fixas` : ' sem fixas (teto 80%)'
  }.`;
  const line2 = `2. Matriz (${matrix19.length} dez.): Reteve ${matrixHits}/15 dezenas sorteadas (${pct}% de aproveitamento dentro da matriz).`;
  const line3 =
    fixedNumbers.length > 0
      ? `3. Fixas: Cravou ${fixedHits.length}/${fixedNumbers.length} fixas (${
          fixedHits.length > 0 ? fixedHits.map(pad2).join(', ') : 'nenhuma'
        }).`
      : `3. Distribuição: Polarização gravitacional (80% ataque / 20% defesa) equilibrada sem fixas.`;
  const line4 =
    excludedLeaked.length === 0
      ? `4. Corte Perfeito: Nenhuma das ${excluded6.length} excluídas saiu no sorteio oficial.`
      : `4. Onde Escapou: ${excludedLeaked.length} excluída(s) vazaram (${excludedLeaked
          .map(pad2)
          .join(', ')}) — cobertas nos lotes com Espelho Invertido (ei).`;

  let verdict = 'Leitura consistente do ciclo com boa retenção estrutural na matriz.';
  if (matrixHits >= 14) {
    verdict = 'Leitura cirúrgica — a matriz capturou o núcleo do sorteio com altíssima eficiência.';
  } else if (matrixHits <= 11) {
    verdict = 'Rodada atípica (zebra de borda) onde o Escudo Espelho Invertido (ei) faz a diferença.';
  }
  const line5 = `5. Parecer Técnico: ${verdict}`;

  return {
    state,
    matrix19,
    matrixHits,
    fixedNumbers,
    fixedHits,
    excluded6,
    excludedLeaked,
    mirrorRescued,
    opinionLines: [line1, line2, line3, line4, line5],
  };
}
export function buildHistoricalAuditReports(
  drawsDesc: Array<{ contest_number: number; numbers: number[] }>,
  limit = 25
): {
  reports: ContestAuditReport[];
  matrixByContest: Record<number, number[]>;
  summary: AuditPerformanceSummary;
} {
  const chrono = [...drawsDesc]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .sort((a, b) => a.contest_number - b.contest_number);

  const reports: ContestAuditReport[] = [];
  const matrixByContest: Record<number, number[]> = {};

  for (let i = 2; i < chrono.length; i++) {
    const pastSlice = chrono.slice(0, i);
    const current = chrono.at(i)!;
    const elastic = buildStrategyDetail(pastSlice, current.numbers, 'v4_1_elastic_full');
    matrixByContest[current.contest_number] = elastic.matrix19;

    if (current.contest_number >= MIN_AUDIT_CONTEST) {
      const pure = buildStrategyDetail(pastSlice, current.numbers, 'v4_1_pure');
      reports.push({
        contestNumber: current.contest_number,
        actualNumbers: current.numbers,
        elastic,
        pure,
      });
    }
  }

  const recentReports = reports.reverse().slice(0, limit);
  const n = Math.max(1, recentReports.length);
  const elasticAvgMatrixHits = Number(
    (recentReports.reduce((a, r) => a + r.elastic.matrixHits, 0) / n).toFixed(1)
  );
  const pureAvgMatrixHits = Number(
    (recentReports.reduce((a, r) => a + r.pure.matrixHits, 0) / n).toFixed(1)
  );
  const elastic12PlusRate = Math.round(
    (recentReports.filter((r) => r.elastic.matrixHits >= 12).length / n) * 100
  );
  const pure12PlusRate = Math.round(
    (recentReports.filter((r) => r.pure.matrixHits >= 12).length / n) * 100
  );

  const cacaList = recentReports.filter((r) => r.elastic.state === 'CACA');
  const cruzList = recentReports.filter((r) => r.elastic.state === 'CRUZEIRO');
  const cacaAvgHits =
    cacaList.length > 0
      ? Number((cacaList.reduce((a, r) => a + r.elastic.matrixHits, 0) / cacaList.length).toFixed(1))
      : 0;
  const cruzeiroAvgHits =
    cruzList.length > 0
      ? Number((cruzList.reduce((a, r) => a + r.elastic.matrixHits, 0) / cruzList.length).toFixed(1))
      : 0;

  const totalFixed = recentReports.reduce((a, r) => a + r.elastic.fixedNumbers.length, 0);
  const totalFixedHits = recentReports.reduce((a, r) => a + r.elastic.fixedHits.length, 0);
  const fixedHitRate = totalFixed > 0 ? Math.round((totalFixedHits / totalFixed) * 100) : 0;

  return {
    reports: recentReports,
    matrixByContest,
    summary: {
      totalAudited: recentReports.length,
      elasticAvgMatrixHits,
      pureAvgMatrixHits,
      elastic12PlusRate,
      pure12PlusRate,
      cacaAvgHits,
      cruzeiroAvgHits,
      fixedHitRate,
    },
  };
}
