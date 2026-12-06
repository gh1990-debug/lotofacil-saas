'use client';

import { useState } from 'react';
import { formatBRL, TICKET_SIZE_METRICS } from '@/lib/config/plans';
import { FastVolanteModal } from './FastVolanteModal';
import { CaixaAutoFillModal } from './CaixaAutoFillModal';

interface ExportBarProps {
  tickets: number[][];
  targetContest: number;
  modeLabel: string;
  stateLabel: string;
  fixedNumbers: number[];
  excludedNumbers: number[];
  lastDrawNumbers?: number[];
  savingSelected: boolean;
  onSaveSelected: () => Promise<void>;
  modality?: 'lotofacil' | 'lotomania';
  mirrorIndices?: number[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function ExportBar({
  tickets,
  targetContest,
  modeLabel,
  stateLabel,
  fixedNumbers,
  excludedNumbers,
  lastDrawNumbers = [],
  savingSelected,
  onSaveSelected,
  modality,
  mirrorIndices = [],
}: ExportBarProps) {
  const [statusToast, setStatusToast] = useState('');
  const [volanteOpen, setVolanteOpen] = useState(false);
  const [caixaOpen, setCaixaOpen] = useState(false);

  if (!tickets || tickets.length === 0) return null;

  const ticketSize = tickets.at(0)?.length || 15;
  const resolvedModality: 'lotofacil' | 'lotomania' =
    modality ?? (ticketSize >= 50 ? 'lotomania' : 'lotofacil');

  const unitPrice = resolvedModality === 'lotomania' ? 3.0 : 3.5;
  const combosCount =
    resolvedModality === 'lotomania'
      ? 1
      : (TICKET_SIZE_METRICS[ticketSize]?.combos ?? 1);
  const estimatedTotal = tickets.length * combosCount * unitPrice;

  function showToast(msg: string) {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(''), 3500);
  }

  function handleCopyClean() {
    const cleanText = tickets.map((t) => t.map(pad2).join(' ')).join('\n');
    navigator.clipboard.writeText(cleanText);
    showToast('✅ Dezenas copiadas (formato limpo linha por linha)!');
  }

  async function handleWhatsAppShare() {
    const engineTitle =
      resolvedModality === 'lotomania'
        ? 'LOTOMANIA ENGINE v1.8'
        : 'LOTO ENGINE v5.9-APEX';

    const header = [
      `🎯 *${engineTitle} — Concurso #${targetContest}*`,
      `⚙️ Estratégia: *${modeLabel}* (${stateLabel})`,
      `🎟️ Total: *${tickets.length} jogo(s)* de ${ticketSize} dez. (Est. ${formatBRL(estimatedTotal)})`,
      `────────────────────`,
    ].join('\n');

    const lines = tickets
      .map((t, i) => `*Jogo ${pad2(i + 1)}:* ${t.map(pad2).join(' - ')}`)
      .join('\n');

    const fullMsg = `${header}\n${lines}`;

    try {
      await navigator.clipboard.writeText(fullMsg);
    } catch {
      // Ignora se bloqueado
    }

        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${engineTitle} #${targetContest}`,
          text: fullMsg,
        });
        showToast('📲 Compartilhado com sucesso!');
        return;
      } catch {
        // Segue para o link WhatsApp
      }
    }

    const encoded = encodeURIComponent(fullMsg);
    const waBase = 'https://whatsapp.com';
    const waUrl = encoded.length <= 6500 ? `${waBase}?text=${encoded}` : waBase;
    window.open(waUrl, '_blank');
    showToast('📲 Abrindo WhatsApp (mensagem também copiada)...');
  }

  function handleDownloadTxt() {
    const engineTitle =
      resolvedModality === 'lotomania'
        ? 'LOTOMANIA ENGINE v1.8'
        : 'LOTO ENGINE v5.9-APEX';

    const header = [
      `${engineTitle} - CONCURSO #${targetContest}`,
      `ESTRATEGIA: ${modeLabel} | ESTADO: ${stateLabel}`,
      `TOTAL DE JOGOS: ${tickets.length} (${ticketSize} DEZENAS CADA)`,
      `FIXAS: ${fixedNumbers.length > 0 ? fixedNumbers.map(pad2).join(' ') : 'NENHUMA'}`,
      `EXCLUIDAS: ${excludedNumbers.map(pad2).join(' ')}`,
      `--------------------------------------------------`,
    ].join('\n');

    const pureLines = tickets.map((t) => t.map(pad2).join(' ')).join('\n');
    const content = `${header}\n${pureLines}\n`;

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LotoEngine_Concurso_${targetContest}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`📄 Arquivo LotoEngine_Concurso_${targetContest}.txt baixado!`);
  }

  function handleDownloadCsv() {
    const lastSet = new Set(lastDrawNumbers);
    const dezHeaders = Array.from({ length: ticketSize }, (_, i) => `Dezena_${pad2(i + 1)}`);
    const headers = ['Jogo', ...dezHeaders, 'Paridade', 'Soma', 'Repetidas_Ultimo'];

    const rows = tickets.map((t, idx) => {
      const odd = t.filter((n) => n % 2 !== 0).length;
      const even = t.length - odd;
      const sum = t.reduce((acc, n) => acc + n, 0);
      const rep = lastSet.size > 0 ? t.filter((n) => lastSet.has(n)).length : 0;
      return [
        `Jogo ${pad2(idx + 1)}`,
        ...t.map(pad2),
        `${odd}I/${even}P`,
        String(sum),
        lastSet.size > 0 ? String(rep) : '-',
      ].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LotoEngine_Concurso_${targetContest}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`📊 Planilha LotoEngine_Concurso_${targetContest}.csv baixada!`);
  }

  function handlePrintPdf() {
    const printWin = window.open('', '_blank', 'width=900,height=700');
    if (!printWin) {
      showToast('⚠️ Permita pop-ups no navegador para gerar o PDF imprimível.');
      return;
    }

    const totalNums = resolvedModality === 'lotomania' ? 100 : 25;
    const startNum = resolvedModality === 'lotomania' ? 0 : 1;
    const colsCount = resolvedModality === 'lotomania' ? 10 : 5;

    const cardsHtml = tickets
      .map((t, idx) => {
        const setT = new Set(t);
        const gridCells = Array.from({ length: totalNums }, (_, i) => i + startNum)
          .map((n) => {
            const marked = setT.has(n);
            return `<span class="cell ${marked ? 'marked' : ''}">${pad2(n)}</span>`;
          })
          .join('');

        return `
          <div class="volante">
            <div class="v-head">
              <strong>JOGO ${pad2(idx + 1)}</strong>
              <span>${t.map(pad2).join(' - ')}</span>
            </div>
            <div class="grid" style="grid-template-columns: repeat(${colsCount}, 1fr);">${gridCells}</div>
            <div class="v-foot">${
              resolvedModality === 'lotomania'
                ? 'Acertos: [ 15 ] [ 16 ] [ 17 ] [ 18 ] [ 19 ] [ 20 ] [ 00 ]'
                : 'Acertos: [ 11 ] [ 12 ] [ 13 ] [ 14 ] [ 15 ]'
            }</div>
          </div>
        `;
      })
      .join('');

    printWin.document.write(`
      <!doctype html>
      <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <title>LOTO ENGINE - Concurso #${targetContest}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #111; margin: 18px; }
          .header { border-bottom: 2px solid #6b21a8; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
          .header h1 { margin: 0; font-size: 18px; color: #6b21a8; }
          .meta { font-size: 12px; color: #333; margin-bottom: 14px; background: #f5f3ff; padding: 8px 12px; border-radius: 6px; }
          .list { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
          .volante { border: 1px solid #bbb; border-radius: 8px; padding: 8px 10px; page-break-inside: avoid; }
          .v-head { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 6px; border-bottom: 1px solid #eee; padding-bottom: 4px; gap: 6px; }
          .grid { display: grid; gap: 3px; text-align: center; }
          .cell { border: 1px solid #ccc; border-radius: 4px; padding: 2px 0; font-size: 10px; color: #777; }
          .cell.marked { background: #111; color: #fff; font-weight: bold; border-color: #111; }
          .v-foot { margin-top: 6px; font-size: 10px; color: #444; text-align: right; }
          @media print { body { margin: 10px; } }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>LOTO ENGINE — Folha de Conferência & Volantes</h1>
          <strong>Concurso Alvo: #${targetContest}</strong>
        </div>
        <div class="meta">
          <strong>Estratégia:</strong> ${modeLabel} (${stateLabel}) &nbsp;|&nbsp;
          <strong>Total:</strong> ${tickets.length} jogo(s) de ${ticketSize} dezenas &nbsp;|&nbsp;
          <strong>Fixas:</strong> ${fixedNumbers.length > 0 ? fixedNumbers.map(pad2).join(', ') : 'Nenhuma'}
        </div>
        <div class="list">${cardsHtml}</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `);
    printWin.document.close();
  }
    return (
    <div
      style={{
        padding: '0.85rem',
        borderRadius: '0.85rem',
        backgroundColor: '#120d18',
        border: '1.5px solid #930089',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
        <strong style={{ fontSize: '0.84rem', color: '#f0abfc' }}>
          📤 Exportar / Marcar ({tickets.length} bilhete{tickets.length > 1 ? 's' : ''} • {formatBRL(estimatedTotal)})
        </strong>
      </div>

      {/* MESMA GRADE LARGA E ALINHADA DA LOTOMANIA */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
        <button
          type="button"
          onClick={() => setCaixaOpen(true)}
          style={{
            padding: '0.6rem 0.65rem',
            borderRadius: '0.55rem',
            border: '1px solid #38bdf8',
            backgroundColor: '#0f172a',
            color: '#38bdf8',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          🌐 Enviar Loterias Caixa

        </button>

        <button
          type="button"
          onClick={() => setVolanteOpen(true)}
          style={{
            padding: '0.6rem 0.65rem',
            borderRadius: '0.55rem',
            border: '1px solid #f59e0b',
            backgroundColor: '#78350f',
            color: '#fde68a',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          🎯 Volante Rápido
        </button>
      </div>

      <button
        type="button"
        disabled={savingSelected}
        onClick={onSaveSelected}
        style={{
          width: '100%',
          padding: '0.65rem',
          borderRadius: '0.55rem',
          border: 'none',
          backgroundColor: '#16a34a',
          color: '#ffffff',
          fontSize: '0.82rem',
          fontWeight: 900,
          cursor: savingSelected ? 'not-allowed' : 'pointer',
        }}
      >
        {savingSelected ? 'Salvando...' : '💾 Salvar em Banca'}

      </button>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: '0.35rem',
        }}
      >
        <button
          type="button"
          onClick={handleCopyClean}
          style={{
            padding: '0.5rem 0.2rem',
            borderRadius: '0.45rem',
            border: '1px solid #3b1747',
            backgroundColor: '#1d1129',
            color: '#fff',
            fontSize: '0.68rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          📋 Copiar
        </button>
        <button
          type="button"
          onClick={handleWhatsAppShare}
          style={{
            padding: '0.5rem 0.2rem',
            borderRadius: '0.45rem',
            border: '1px solid #15803d',
            backgroundColor: '#14532d',
            color: '#86efac',
            fontSize: '0.68rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          📲 WhatsApp
        </button>
        <button
          type="button"
          onClick={handleDownloadTxt}
          style={{
            padding: '0.5rem 0.2rem',
            borderRadius: '0.45rem',
            border: '1px solid #3b1747',
            backgroundColor: '#1d1129',
            color: '#e879f9',
            fontSize: '0.68rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          📄 .TXT
        </button>
        <button
          type="button"
          onClick={handlePrintPdf}
          style={{
            padding: '0.5rem 0.2rem',
            borderRadius: '0.45rem',
            border: '1px solid #3b1747',
            backgroundColor: '#1d1129',
            color: '#fbbf24',
            fontSize: '0.68rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          🖨️ .PDF
        </button>
        <button
          type="button"
          onClick={handleDownloadCsv}
          style={{
            padding: '0.5rem 0.2rem',
            borderRadius: '0.45rem',
            border: '1px solid #3b1747',
            backgroundColor: '#1d1129',
            color: '#38bdf8',
            fontSize: '0.68rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          📊 .CSV
        </button>
      </div>

      {statusToast && (
        <div style={{ fontSize: '0.74rem', color: '#4ade80', textAlign: 'center', fontWeight: 700 }}>
          {statusToast}
        </div>
      )}

      <FastVolanteModal
        isOpen={volanteOpen}
        onClose={() => setVolanteOpen(false)}
        modality={resolvedModality}
        contestNumber={targetContest}
        tickets={tickets}
        fixedNumbers={fixedNumbers}
        mirrorIndices={mirrorIndices}
      />

      <CaixaAutoFillModal
        isOpen={caixaOpen}
        onClose={() => setCaixaOpen(false)}
        tickets={tickets}
        modality={resolvedModality}
      />
    </div>
  );
}

