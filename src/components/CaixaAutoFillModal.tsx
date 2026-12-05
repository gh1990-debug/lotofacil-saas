'use client';

import React, { useState } from 'react';

export interface CaixaAutoFillModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickets: number[][];
  modality: 'lotofacil' | 'lotomania';
}

const EXT_MANIFEST = JSON.stringify(
  {
    manifest_version: 3,
    name: 'LOTO ENGINE — Importador Automático CAIXA',
    version: '1.0.0',
    description:
      'Preenche automaticamente bilhetes da Lotofácil e Lotomania no carrinho do Loterias Online CAIXA.',
    permissions: ['activeTab', 'scripting', 'clipboardRead'],
    host_permissions: ['https://www.loteriasonline.caixa.gov.br/silce-web/#/termos-de-uso*'],
    action: {
      default_popup: 'popup.html',
      default_title: 'LOTO ENGINE — Enviar para CAIXA',
    },
  },
  null,
  2
);

const EXT_POPUP_HTML = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <style>
    body { width: 340px; margin: 0; padding: 14px; font-family: Arial, sans-serif; background: #120d18; color: #f3e8ff; }
    h1 { margin: 0 0 4px; font-size: 15px; color: #e879f9; }
    p { margin: 0 0 10px; font-size: 11px; color: #cbd5e1; line-height: 1.4; }
    textarea { width: 100%; height: 120px; box-sizing: border-box; border-radius: 8px; border: 1px solid #4c1d95; background: #1d1129; color: #fff; padding: 8px; font-family: monospace; font-size: 12px; }
    .row { display: flex; gap: 6px; margin-top: 8px; }
    button { flex: 1; padding: 9px 10px; border: none; border-radius: 8px; font-weight: bold; font-size: 12px; cursor: pointer; }
    #btnPaste { background: #3b0764; color: #f0abfc; border: 1px solid #6b21a8; }
    #btnSend { background: #16a34a; color: #fff; }
    #btnSend:disabled { opacity: 0.5; cursor: not-allowed; }
    #status { margin-top: 10px; padding: 8px; border-radius: 6px; background: #1e1b2e; font-size: 11px; color: #86efac; min-height: 16px; }
  </style>
</head>
<body>
  <h1>🎯 LOTO ENGINE → CAIXA</h1>
  <p>1. Abra a <strong>Lotofácil</strong> ou <strong>Lotomania</strong> no site Loterias Online CAIXA.<br />
     2. Clique em <strong>Colar Jogos</strong> e depois em <strong>Enviar ao Carrinho</strong>.</p>
  <textarea id="ticketsInput" placeholder="Cole aqui os bilhetes copiados (1 jogo por linha)..."></textarea>
  <div class="row">
    <button id="btnPaste" type="button">📋 Colar Jogos</button>
    <button id="btnSend" type="button">🚀 Enviar ao Carrinho</button>
  </div>
  <div id="status">Aguardando jogos...</div>
  <script src="popup.js"></script>
</body>
</html>`;
const EXT_POPUP_JS = `const textarea = document.getElementById('ticketsInput');
const statusEl = document.getElementById('status');
const btnPaste = document.getElementById('btnPaste');
const btnSend = document.getElementById('btnSend');

function parseTickets(rawText) {
  const lines = rawText.split(/\\r?\\n/).map((l) => l.trim()).filter(Boolean);
  const tickets = [];
  for (const line of lines) {
    const nums = line.replace(/Jogo\\s*\\d+\\s*:/gi, '').match(/\\b\\d{1,2}\\b/g);
    if (!nums) continue;
    const parsed = [...new Set(nums.map((n) => Number(n)))].filter((n) => n >= 0 && n <= 99);
    if (parsed.length >= 15 && parsed.length <= 50) {
      tickets.push(parsed.map((n) => String(n).padStart(2, '0')));
    }
  }
  return tickets;
}

btnPaste.addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    textarea.value = text;
    const parsed = parseTickets(text);
    statusEl.style.color = '#86efac';
    statusEl.textContent = '✅ ' + parsed.length + ' bilhete(s) válido(s) identificado(s)!';
  } catch {
    statusEl.style.color = '#fbbf24';
    statusEl.textContent = '⚠️ Cole manualmente com Ctrl+V na caixa acima.';
  }
});

btnSend.addEventListener('click', async () => {
  const tickets = parseTickets(textarea.value);
  if (tickets.length === 0) {
    statusEl.style.color = '#f87171';
    statusEl.textContent = '❌ Nenhum bilhete válido encontrado.';
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url || !tab.url.includes('loteriasonline.caixa.gov.br')) {
    statusEl.style.color = '#f87171';
    statusEl.textContent = '❌ Abra primeiro a página da Lotofácil ou Lotomania na CAIXA.';
    return;
  }
  btnSend.disabled = true;
  statusEl.style.color = '#fde047';
  statusEl.textContent = '⏳ Preenchendo ' + tickets.length + ' jogo(s) no volante da CAIXA...';
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    const response = await chrome.tabs.sendMessage(tab.id, { action: 'FILL_CAIXA_TICKETS', tickets });
    if (response?.success) {
      statusEl.style.color = '#4ade80';
      statusEl.textContent = '🎉 Sucesso! ' + response.processed + ' jogo(s) adicionados ao carrinho!';
    } else {
      statusEl.style.color = '#f87171';
      statusEl.textContent = '⚠️ ' + (response?.error || 'Não foi possível localizar o volante.');
    }
  } catch (err) {
    statusEl.style.color = '#f87171';
    statusEl.textContent = '❌ Recarregue a página da CAIXA e tente novamente.';
  } finally {
    btnSend.disabled = false;
  }
});`;

const EXT_CONTENT_JS = `(function () {
  if (window.__lotoEngineInjected) return;
  window.__lotoEngineInjected = true;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function findNumberButton(numStr) {
    const byId = document.getElementById('n' + numStr) || document.getElementById('num_' + numStr);
    if (byId) return byId;
    const candidates = document.querySelectorAll('a[id^="n"], button[id^="n"], .escolhe-numero a, .volante a, .volante button');
    for (const el of candidates) {
      if ((el.textContent || '').trim() === numStr) return el;
    }
    return null;
  }
  function findActionButton(keywords) {
    const buttons = document.querySelectorAll('button, a');
    for (const btn of buttons) {
      const txt = (btn.textContent || '').trim().toLowerCase();
      if (keywords.some((kw) => txt.includes(kw))) return btn;
    }
    return null;
  }
  async function processTickets(tickets) {
    let processed = 0;
    for (const ticket of tickets) {
      const clearBtn = findActionButton(['limpar volante', 'limpar']);
      if (clearBtn) { clearBtn.click(); await sleep(220); }
      if (ticket.length > 15 && ticket.length <= 20) {
        const plusBtn = document.getElementById('aumentarDezena') || findActionButton(['+']);
        if (plusBtn) {
          for (let c = 0; c < ticket.length - 15; c++) { plusBtn.click(); await sleep(150); }
        }
      }
      let markedCount = 0;
      for (const numStr of ticket) {
        const numBtn = findNumberButton(numStr);
        if (numBtn) { numBtn.click(); markedCount++; await sleep(45); }
      }
      if (markedCount < ticket.length) {
        return { success: false, processed, error: 'Volante incompatível com a loteria aberta (' + markedCount + '/' + ticket.length + ').' };
      }
      await sleep(300);
      const addCartBtn = document.getElementById('colocarnocarrinho') || findActionButton(['colocar no carrinho', 'adicionar ao carrinho']);
      if (!addCartBtn) return { success: false, processed, error: 'Botão "Colocar no Carrinho" não encontrado.' };
      addCartBtn.click();
      processed++;
      await sleep(650);
    }
    return { success: true, processed };
  }
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.action === 'FILL_CAIXA_TICKETS') {
      processTickets(msg.tickets).then(sendResponse);
      return true;
    }
  });
})();`;

function createExtensionZipBlob(): Blob {
  const enc = new TextEncoder();
  const files = [
    { name: 'manifest.json', data: enc.encode(EXT_MANIFEST) },
    { name: 'popup.html', data: enc.encode(EXT_POPUP_HTML) },
    { name: 'popup.js', data: enc.encode(EXT_POPUP_JS) },
    { name: 'content.js', data: enc.encode(EXT_CONTENT_JS) },
  ];

  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[i] = c;
  }
  const crc32 = (buf: Uint8Array) => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };

  const parts: Uint8Array[] = [];
  const centralDir: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const crc = crc32(f.data);
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    parts.push(localHeader, f.data);

    const cdHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cdHeader.set(nameBytes, 46);
    centralDir.push(cdHeader);

    offset += localHeader.length + f.data.length;
  }

  const cdSize = centralDir.reduce((acc, b) => acc + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  return new Blob(
    [...parts, ...centralDir, eocd].map((u) => u.buffer as ArrayBuffer),
    { type: 'application/zip' }
  );
}
export function CaixaAutoFillModal({
  isOpen,
  onClose,
  tickets,
  modality,
}: CaixaAutoFillModalProps) {
  const [copiedGames, setCopiedGames] = useState(false);
  const [downloadedZip, setDownloadedZip] = useState(false);

  if (!isOpen) return null;

  const copyGames = async () => {
    const clean = tickets
      .map((t) => t.map((n) => String(n).padStart(2, '0')).join(' '))
      .join('\n');
    await navigator.clipboard.writeText(clean);
    setCopiedGames(true);
    setTimeout(() => setCopiedGames(false), 2500);
  };

  const downloadExtensionZip = () => {
    const blob = createExtensionZipBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'LotoEngine-Extensao-Caixa.zip';
    a.click();
    URL.revokeObjectURL(url);
    setDownloadedZip(true);
    setTimeout(() => setDownloadedZip(false), 3000);
  };

  const caixaUrl =
    modality === 'lotomania'
      ? 'https://caixa.gov.br'
      : 'https://caixa.gov.br';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        backgroundColor: 'rgba(5, 3, 10, 0.88)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '12px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '88vh',
          overflowY: 'auto',
          borderRadius: '16px',
          backgroundColor: '#120d18',
          border: '1px solid #6b21a8',
          padding: '16px',
          color: '#f3e8ff',
          boxShadow: '0 20px 50px rgba(0,0,0,0.85)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #3b1747',
            paddingBottom: '10px',
          }}
        >
          <div>
            <div style={{ fontSize: '15px', fontWeight: 800, color: '#f0abfc' }}>
              🚀 Enviar Jogos para Loterias CAIXA
            </div>
            <div style={{ fontSize: '11px', color: '#a1a1aa', marginTop: '2px' }}>
              Automação via Extensão Chrome ({tickets.length} bilhete{tickets.length > 1 ? 's' : ''})
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              backgroundColor: '#271738',
              color: '#e9d5ff',
              border: '1px solid #581c87',
              borderRadius: '8px',
              padding: '6px 12px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ✕ Fechar
          </button>
        </div>

        <div
          style={{
            marginTop: '12px',
            backgroundColor: '#1d1129',
            border: '1px solid #4c1d95',
            borderRadius: '12px',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            fontSize: '12px',
            lineHeight: 1.45,
          }}
        >
          <strong style={{ color: '#f0abfc' }}>💻 Instalação Rápida no Computador (só 1 vez):</strong>
          <button
            type="button"
            onClick={downloadExtensionZip}
            style={{
              width: '100%',
              padding: '10px',
              borderRadius: '8px',
              border: '1px solid #f59e0b',
              backgroundColor: '#78350f',
              color: '#fde68a',
              fontWeight: 800,
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            {downloadedZip
              ? '✅ Arquivo LotoEngine-Extensao-Caixa.zip Baixado!'
              : '⬇️ 1. Baixar Extensão Chrome (.ZIP)'}
          </button>
          <div style={{ color: '#e4e4e7' }}>
            <strong>2.</strong> Clique com o botão direito no arquivo baixado (<code style={{ color: '#fbbf24' }}>LotoEngine-Extensao-Caixa.zip</code>) e escolha <strong>Extrair Tudo</strong>. Depois abra <code style={{ color: '#fbbf24' }}>chrome://extensions</code> no Chrome, ative o <strong>Modo do Desenvolvedor</strong> (canto superior direito), clique em <strong>Carregar sem compactação</strong> e selecione a pasta extraída.
          </div>

          <div style={{ borderTop: '1px solid #3b1747', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <strong style={{ color: '#4ade80' }}>🎯 Enviar Seus Jogos Agora:</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <button
                type="button"
                onClick={copyGames}
                style={{
                  padding: '9px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#16a34a',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                {copiedGames ? '✅ Jogos Copiados!' : '📋 Copiar Jogos'}
              </button>
              <a
                href={caixaUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '9px',
                  borderRadius: '8px',
                  border: '1px solid #0284c7',
                  backgroundColor: '#0c4a6e',
                  color: '#bae6fd',
                  fontWeight: 800,
                  fontSize: '12px',
                  textDecoration: 'none',
                }}
              >
                🌐 Abrir CAIXA ↗
              </a>
            </div>
            <div>
              Na tela do volante da CAIXA, clique no ícone da extensão <strong>LOTO ENGINE</strong> no topo direito do Chrome e aperte <strong>Colar Jogos → Enviar ao Carrinho</strong>.
            </div>
          </div>
        </div>

        <div
          style={{
            marginTop: '10px',
            backgroundColor: '#1a1224',
            border: '1px solid #3b1747',
            borderRadius: '10px',
            padding: '10px',
            fontSize: '11px',
            color: '#cbd5e1',
            lineHeight: 1.4,
          }}
        >
          📱 <strong>Está no celular?</strong> Utilize o botão <strong style={{ color: '#fde68a' }}>🎯 Volante Rápido</strong> na barra anterior para visualizar a grade cartão por cartão e marcar no aplicativo Loterias Caixa sem se perder.
        </div>
      </div>
    </div>
  );
}
