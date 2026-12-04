import {
  classifyRegimeLM,
  computeMetricsLM,
  DrawLM,
  mulberry32,
  NumberMetricLM,
  RegimeConfigLM,
} from './core-lm';
import { auditTicketLM } from './auditor-lm';

export interface GenerateOptionsLM {
  k?: number;
  baseSeed?: number;
  userId?: string;
  clickEpoch?: number;
  blockedKeys?: Set<string>;
}

export interface EngineOutputLM {
  targetConcurso: number;
  config: RegimeConfigLM;
  mode: 'MULTI-HIPOTESE' | 'ALL-IN-SUPERNOVA' | 'POUPADO';
  tickets: number[][];
  tags: (
    | 'HIPOTESE-A-INERCIA'
    | 'HIPOTESE-B-REVERSAO'
    | 'OVERDRIVE-SUPERNOVA'
    | 'ESPELHO-VACUO'
  )[];
  mirrorIndices: number[];
  auditPassedCount: number;
}

function hashUserId(userId: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < userId.length; i++) {
    h ^= userId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function hasHarmonicPulse(num: number, drawsDesc: DrawLM[]): boolean {
  if (drawsDesc.length < 5) return false;
  return (
    drawsDesc[0].dezenas.includes(num) &&
    !drawsDesc[1].dezenas.includes(num) &&
    drawsDesc[2].dezenas.includes(num) &&
    !drawsDesc[3].dezenas.includes(num) &&
    drawsDesc[4].dezenas.includes(num)
  );
}

function buildOverdriveAnchors(
  metrics: NumberMetricLM[],
  drawsDesc: DrawLM[]
): number[] {
  const anchors: number[] = [];
  const usedRows = new Set<number>();

  const inertiaPool = metrics.filter(
    (m) => m.wasPresent && (m.streak <= 2 || hasHarmonicPulse(m.num, drawsDesc))
  );
  for (const m of inertiaPool) {
    if (anchors.length >= 6) break;
    if (!usedRows.has(m.row)) {
      anchors.push(m.num);
      usedRows.add(m.row);
    }
  }

  const reboundPool = metrics.filter(
    (m) =>
      !anchors.includes(m.num) &&
      !m.wasPresent &&
      (m.jejum === 1 || m.zeroRowColRebound)
  );
  for (const m of reboundPool) {
    if (anchors.length >= 10) break;
    anchors.push(m.num);
  }

  for (const m of metrics) {
    if (anchors.length >= 10) break;
    if (!anchors.includes(m.num)) anchors.push(m.num);
  }
  return anchors.slice(0, 10);
}

export function generateLotomaniaTickets(
  drawsDesc: DrawLM[],
  targetConcurso: number,
  options: GenerateOptionsLM = {}
): EngineOutputLM {
  const k = options.k ?? 10;
  const baseSeed = options.baseSeed ?? 20261208;
  const userHash = hashUserId(options.userId ?? 'default-user');
  const clickEpoch = options.clickEpoch ?? 0;
  const blockedKeys = options.blockedKeys ?? new Set<string>();

  const config = classifyRegimeLM(drawsDesc);
  const metrics = computeMetricsLM(drawsDesc, config);

  for (const m of metrics) {
    if (hasHarmonicPulse(m.num, drawsDesc)) m.score += 0.09;
  }
  metrics.sort((a, b) => b.score - a.score || a.num - b.num);

  const rowLast = Array(10).fill(0);
  const colLast = Array(10).fill(0);
  for (const n of drawsDesc[0].dezenas) {
    rowLast[Math.floor(n / 10)]++;
    colLast[n % 10]++;
  }
  const zeroLinesCount =
    rowLast.filter((c) => c === 0).length + colLast.filter((c) => c === 0).length;

  const isAllInSupernova = config.stars === 5 && zeroLinesCount >= 3;
  const mode: EngineOutputLM['mode'] =
    !config.shouldPlayConservative && config.regime.startsWith('CRUZEIRO')
      ? 'POUPADO'
      : isAllInSupernova
      ? 'ALL-IN-SUPERNOVA'
      : 'MULTI-HIPOTESE';

  const mirrorCount = Math.min(config.mirrorCount, Math.max(0, k - 2));
  const mainCount = k - mirrorCount;
  const overdriveCount = isAllInSupernova
    ? Math.max(1, Math.min(12, Math.round(mainCount * 0.75)))
    : Math.max(1, Math.round(mainCount * 0.2));
  const boxCount = mainCount - overdriveCount;
  const hypACount = Math.ceil(boxCount / 2);

  const tickets: number[][] = [];
  const tags: EngineOutputLM['tags'] = [];
  const mirrorIndices: number[] = [];
  let auditPassedCount = 0;

  const metricsA = [...metrics].sort((a, b) => {
    const boostA = a.wasPresent && a.streak <= 2 ? 0.14 : 0;
    const boostB = b.wasPresent && b.streak <= 2 ? 0.14 : 0;
    return b.score + boostB - (a.score + boostA);
  });

  const metricsB = [...metrics].sort((a, b) => {
    const boostA =
      !a.wasPresent && (a.jejum === 1 || a.zeroRowColRebound)
        ? 0.18
        : a.wasPresent
        ? -0.1
        : 0;
    const boostB =
      !b.wasPresent && (b.jejum === 1 || b.zeroRowColRebound)
        ? 0.18
        : b.wasPresent
        ? -0.1
        : 0;
    return b.score + boostB - (a.score + boostA);
  });

  for (let i = 0; i < boxCount; i++) {
    const isHypA = i < hypACount;
    const poolSource = (isHypA ? metricsA : metricsB).slice(0, 62);
    const rng = mulberry32(
      (baseSeed + targetConcurso * 131 + userHash + clickEpoch * 9973 + i * 733) >>> 0
    );

    let chosen: number[] | null = null;
    for (let attempt = 0; attempt < 700; attempt++) {
      const minHamming = attempt < 350 ? 12 : attempt < 550 ? 9 : 6;
      const picked = new Set<number>();

      const usedRows = new Set<number>();
      for (const m of poolSource) {
        if (picked.size >= 4) break;
        if (!usedRows.has(m.row)) {
          picked.add(m.num);
          usedRows.add(m.row);
        }
      }

      const pool = poolSource.filter((m) => !picked.has(m.num));
      while (picked.size < 50 && pool.length > 0) {
        const idx = Math.floor(Math.pow(rng(), 1.35) * pool.length);
        picked.add(pool[idx].num);
        pool.splice(idx, 1);
      }

      const candidate = [...picked].sort((a, b) => a - b);
      const key = candidate.join('-');
      if (blockedKeys.has(key)) continue;

      if (auditTicketLM(candidate, tickets, false, minHamming).valid) {
        chosen = candidate;
        auditPassedCount++;
        break;
      }
      if (attempt === 699) chosen = candidate;
    }

    if (chosen) {
      tickets.push(chosen);
      tags.push(isHypA ? 'HIPOTESE-A-INERCIA' : 'HIPOTESE-B-REVERSAO');
      blockedKeys.add(chosen.join('-'));
    }
  }

  const odAnchors = buildOverdriveAnchors(metrics, drawsDesc);
  const odAnchorSet = new Set(odAnchors);
  const odVars = metrics.filter((m) => !odAnchorSet.has(m.num)).slice(0, 44);
  const usedDiscardIndices = new Set<number>();

  for (let odIdx = 0; odIdx < overdriveCount; odIdx++) {
    const rng = mulberry32(
      (baseSeed + targetConcurso * 197 + userHash + clickEpoch * 9973 + odIdx * 1217) >>> 0
    );
    const discardThisTicket = new Set<number>();
    const startOffset = (odIdx * 4) % odVars.length;
    for (let step = 0; step < odVars.length && discardThisTicket.size < 4; step++) {
      const candidateIdx = (startOffset + step) % odVars.length;
      if (!usedDiscardIndices.has(candidateIdx) || usedDiscardIndices.size >= 40) {
        discardThisTicket.add(odVars[candidateIdx].num);
        usedDiscardIndices.add(candidateIdx);
      }
    }

    const picked = new Set<number>(odAnchors);
    for (const v of odVars) {
      if (picked.size >= 50) break;
      if (!discardThisTicket.has(v.num)) picked.add(v.num);
    }

    let candidate = [...picked].sort((a, b) => a - b);
    let guard = 0;
    while (blockedKeys.has(candidate.join('-')) && guard < 100) {
      const swapOut = odVars[Math.floor(rng() * 40)].num;
      const swapIn = odVars[40 + Math.floor(rng() * 4)].num;
      const nextSet = new Set(candidate);
      if (nextSet.has(swapOut) && !nextSet.has(swapIn)) {
        nextSet.delete(swapOut);
        nextSet.add(swapIn);
        candidate = [...nextSet].sort((a, b) => a - b);
      }
      guard++;
    }

    tickets.push(candidate);
    tags.push('OVERDRIVE-SUPERNOVA');
    blockedKeys.add(candidate.join('-'));
    auditPassedCount++;
  }

  const forbiddenInMirror = new Set<number>(
    metrics
      .filter(
        (m) =>
          m.zeroRowColRebound ||
          (!m.wasPresent && m.jejum === 1) ||
          m.isLeaderNeighbor
      )
      .slice(0, 28)
      .map((m) => m.num)
  );

  for (let mIdx = 0; mIdx < mirrorCount; mIdx++) {
    const refTicket = new Set(
      tickets[mIdx === 0 ? 0 : Math.min(hypACount, tickets.length - 1)]
    );
    const mirrorPool: number[] = [];

    for (let n = 0; n < 100; n++) {
      if (!refTicket.has(n) && !forbiddenInMirror.has(n)) mirrorPool.push(n);
    }
    const coldFallback = [...metrics].reverse();
    for (const m of coldFallback) {
      if (mirrorPool.length >= 50) break;
      if (!mirrorPool.includes(m.num) && !forbiddenInMirror.has(m.num)) {
        mirrorPool.push(m.num);
      }
    }
    for (const m of coldFallback) {
      if (mirrorPool.length >= 50) break;
      if (!mirrorPool.includes(m.num)) mirrorPool.push(m.num);
    }

    const mirrorTicket = mirrorPool.slice(0, 50).sort((a, b) => a - b);
    tickets.push(mirrorTicket);
    tags.push('ESPELHO-VACUO');
    mirrorIndices.push(tickets.length - 1);
    blockedKeys.add(mirrorTicket.join('-'));
    auditPassedCount++;
  }

  return {
    targetConcurso,
    config,
    mode,
    tickets,
    tags,
    mirrorIndices,
    auditPassedCount,
  };
}
