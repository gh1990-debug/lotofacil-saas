import { getCell2x2LM, isBorderLM } from './core-lm';

export function auditTicketLM(
  ticket: number[],
  existingTickets: number[][],
  isMirror = false,
  minHamming = 12
): { valid: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const sorted = [...new Set(ticket)].sort((a, b) => a - b);

  if (sorted.length !== 50) reasons.push(`Tamanho != 50 (${sorted.length})`);
  const evens = sorted.filter((n) => n % 2 === 0).length;
  if (evens < 21 || evens > 29) reasons.push(`Paridade fora (21..29): ${evens}`);

  const sum = sorted.reduce((a, b) => a + b, 0);
  if (sum < 2220 || sum > 2730) reasons.push(`Soma fora (2220..2730): ${sum}`);

  const border = sorted.filter(isBorderLM).length;
  if (border < 15 || border > 21) reasons.push(`Moldura fora (15..21): ${border}`);

  let maxRun = 1,
    cur = 1;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1] + 1) {
      cur++;
      if (cur > maxRun) maxRun = cur;
    } else cur = 1;
  }
  if (maxRun < 3 || maxRun > 7) reasons.push(`maxRun fora (3..7): ${maxRun}`);

  const endings = Array(10).fill(0);
  for (const n of sorted) endings[n % 10]++;
  if (endings.some((c) => c < 2 || c > 7)) {
    reasons.push('Concentração excessiva em final 0..9');
  }

  const cells = Array(25).fill(0);
  for (const n of sorted) cells[getCell2x2LM(n)]++;
  if (cells.some((c) => c >= 4) || cells.filter((c) => c === 3).length > 4) {
    reasons.push('Aglomeração 2D em micro-célula 2x2');
  }

  if (!isMirror) {
    const rows = Array(10).fill(0);
    const cols = Array(10).fill(0);
    for (const n of sorted) {
      rows[Math.floor(n / 10)]++;
      cols[n % 10]++;
    }
    if (rows.some((c) => c === 0 || c > 8) || cols.some((c) => c === 0 || c > 8)) {
      reasons.push('Linha/Coluna zerada ou >8');
    }
  }

  for (const prev of existingTickets) {
    const setP = new Set(prev);
    const common = sorted.filter((x) => setP.has(x)).length;
    if (50 - common < minHamming) {
      reasons.push(`Hamming < ${minHamming}`);
      break;
    }
  }

  return { valid: reasons.length === 0, reasons };
}
