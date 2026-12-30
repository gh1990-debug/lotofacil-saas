import {
  buildMasterPoolV67,
  EngineV67Type,
  SignalColorV67,
} from '@/lib/lotofacil-engine/pool-v67';
import { HistoricalDraw } from '@/lib/lotofacil-engine/types';

export interface StrategyAuditDetail {
  engine: EngineV67Type;
  signal: SignalColorV67;
  regime: string;
  isChaosMode: boolean;
  matrix19: number[];
  matrixHits: number;
  fixedNumbers: number[];
  fixedHits: number[];
  excluded6: number[];
  excludedLeaked: number[];
  opinionLines: string[];
}

export interface ContestAuditReport {
  contestNumber: number;
  actualNumbers: number[];
  officialSignal: SignalColorV67;
  officialRegime: string;
  sniper15: StrategyAuditDetail;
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

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildStrategyDetailV67(
  contestNumber: number,
  pastSliceDesc: HistoricalDraw[],
  actualNumbers: number[],
  engine: EngineV67Type
): StrategyAuditDetail {
  const poolRes = buildMasterPoolV67(contestNumber, pastSliceDesc, engine, 10);
  const actualSet = new Set(actualNumbers);

  const signal = poolRes.meta.signal;
  const regime = poolRes.meta.regime;

  const matrix19 = poolRes.matrixActive;
  const fixedNumbers = poolRes.fixedNumbers;
  const excluded6 = poolRes.excludedNumbers;

  const matrixHits = matrix19.filter((n) => actualSet.has(n)).length;
  const fixedHits = fixedNumbers.filter((n) => actualSet.has(n));
  const excludedLeaked = excluded6.filter((n) => actualSet.has(n));
  const pct = Math.round((matrixHits / 15) * 100);

  const signalBadge =
    signal === 'VERDE'
      ? '🟢 Sinal Verde'
      : signal === 'AMARELO'
      ? '🟡 Sinal Amarelo'
      : signal === 'LARANJA'
      ? '🟠 Sinal Laranja'
      : '🔴 Sinal Vermelho';

  const engineName =
    engine === 'SNIPER15'
      ? 'Sniper15 v6.0 Áureo (Matriz 18 + Tridente Espacial + Malha 2×2)'
      : engine === 'ELASTICO'
      ? 'Elástico v6.0 Áureo (Matriz 19 + 3 Fixas + Núcleo Top-12 / Cauda)'
      : 'Pure v6.0 Áureo (Matriz 20 + Grade 2×10 Assimétrica 3-3-3-3-3)';

  const line1 = `1. Estratégia: Operou sob ${signalBadge} (${regime}) com ${engineName}.`;
  const line2 = `2. Matriz (${matrix19.length} dez.): Reteve ${matrixHits}/15 dezenas sorteadas (${pct}% de aproveitamento dentro da matriz ativa).`;
  const line3 =
    fixedNumbers.length > 0
      ? `3. Tridente / Fixas: Cravou ${fixedHits.length}/${fixedNumbers.length} âncora(s) (${
          fixedHits.length > 0 ? fixedHits.map(pad2).join(', ') : 'nenhuma'
        }).`
      : `3. Distribuição Grade 2×10: Operação sem fixas obrigatórias, aplicando concentração assimétrica Top-10 e cota 3-3-3-3-3.`;
  const line4 =
    excludedLeaked.length === 0
      ? `4. Corte Perfeito: Nenhuma das ${excluded6.length} excluídas saiu no sorteio oficial.`
      : `4. Onde Escapou: ${excludedLeaked.length} excluída(s) vazaram (${excludedLeaked
          .map(pad2)
          .join(', ')}) — cobertas nas rotas com Escudo Espelho (ei).`;

  let verdict = 'Leitura consistente do ciclo com boa retenção estrutural.';
  if (matrixHits >= 14) {
    verdict = 'Leitura cirúrgica — a matriz capturou o núcleo do sorteio com altíssima eficiência.';
  } else if (engine === 'SNIPER15' && fixedHits.length >= 3) {
    verdict = 'Tridente Espacial cravado — cenário ideal para efeito cascata nas faixas de 13 e 14 pontos.';
  } else if (engine === 'PURO' && (signal === 'LARANJA' || signal === 'VERMELHO')) {
    verdict =
      signal === 'LARANJA'
        ? 'Mercado lateral absorvido com sucesso pela Grade 2×10 (3 bilhetes) preservando o caixa.'
        : 'Cenário de alta entropia identificado corretamente pelo Semáforo Vermelho para preservação de capital.';
  } else if (matrixHits <= 11) {
    verdict = 'Rodada atípica (zebra de borda) onde a proteção de cauda faz a diferença.';
  }
  const line5 = `5. Parecer Técnico v6.0 Áureo: ${verdict}`;

  return {
    engine,
    signal,
    regime,
    isChaosMode: false,
    matrix19,
    matrixHits,
    fixedNumbers,
    fixedHits,
    excluded6,
    excludedLeaked,
    opinionLines: [line1, line2, line3, line4, line5],
  };
}

export function buildHistoricalAuditReports(
  drawsDesc: Array<{ contest_number: number; draw_date?: string; numbers: number[] }>,
  limit = 25
): {
  reports: ContestAuditReport[];
  matrixByContest: Record<number, number[]>;
  summary: AuditPerformanceSummary;
} {
  const chrono: HistoricalDraw[] = [...drawsDesc]
    .filter((d) => Array.isArray(d.numbers) && d.numbers.length === 15)
    .map((d) => ({
      contest_number: Number(d.contest_number),
      draw_date: String(d.draw_date || ''),
      numbers: d.numbers.map(Number).sort((a, b) => a - b),
    }))
    .sort((a, b) => a.contest_number - b.contest_number);

  const reports: ContestAuditReport[] = [];
  const matrixByContest: Record<number, number[]> = {};

  for (let i = 3; i < chrono.length; i++) {
    const pastSliceDesc = chrono.slice(0, i).reverse();
    const current = chrono[i];

    const sniper15 = buildStrategyDetailV67(
      current.contest_number,
      pastSliceDesc,
      current.numbers,
      'SNIPER15'
    );
    const elastic = buildStrategyDetailV67(
      current.contest_number,
      pastSliceDesc,
      current.numbers,
      'ELASTICO'
    );
    const pure = buildStrategyDetailV67(
      current.contest_number,
      pastSliceDesc,
      current.numbers,
      'PURO'
    );

    const officialSignal = elastic.signal;
    const officialRegime = elastic.regime;

    matrixByContest[current.contest_number] =
      officialSignal === 'VERDE'
        ? sniper15.matrix19
        : officialSignal === 'AMARELO'
        ? elastic.matrix19
        : pure.matrix19;

    reports.push({
      contestNumber: current.contest_number,
      actualNumbers: current.numbers,
      officialSignal,
      officialRegime,
      sniper15,
      elastic,
      pure,
    });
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

  const greenList = recentReports.filter((r) => r.officialSignal === 'VERDE');
  const yellowList = recentReports.filter((r) => r.officialSignal === 'AMARELO');
  const cacaAvgHits =
    greenList.length > 0
      ? Number(
          (
            greenList.reduce((a, r) => a + r.sniper15.matrixHits, 0) / greenList.length
          ).toFixed(1)
        )
      : 0;
  const cruzeiroAvgHits =
    yellowList.length > 0
      ? Number(
          (
            yellowList.reduce((a, r) => a + r.elastic.matrixHits, 0) / yellowList.length
          ).toFixed(1)
        )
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
