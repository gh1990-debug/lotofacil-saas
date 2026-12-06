'use client';

import { useEffect, useState } from 'react';

interface CaixaAutoFillModalProps {
  isOpen: boolean;
  onClose: () => void;
  modality: 'lotofacil' | 'lotomania';
  tickets: number[][];
}

const CAIXA_TARGET_URL = 'https://www.loteriasonline.caixa.gov.br/silce-web/#/home';
const LEMUR_INTENT_URL =
  'intent://www.loteriasonline.caixa.gov.br/silce-web/#/home#Intent;scheme=https;package=com.lemurbrowser.exts;S.browser_fallback_url=https%3A%2F%https://google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.lemurbrowser.exts;end';

function buildNativeZipBlob(files: Array<{ name: string; content: string }>): Blob {
  const encoder = new TextEncoder();
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[i] = c;
  }
  const crc32 = (buf: Uint8Array) => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

    const parts: BlobPart[] = [...localParts, ...centralParts, eocd].map(
    (u) => u.buffer as ArrayBuffer
  );
  return new Blob(parts, { type: 'application/zip' });

}

function buildManifestJson(): string {
  return JSON.stringify(
    {
      manifest_version: 3,
      name: 'LOTO ENGINE - Preenchedor Loterias CAIXA',
      version: '1.2.0',
      description: 'Preenche automaticamente os volantes gerados no LOTO ENGINE no portal oficial da CAIXA.',
      permissions: ['activeTab', 'scripting'],
      host_permissions: ['*://www.loteriasonline.caixa.gov.br/*', '*://loteriasonline.caixa.gov.br/*'],
      action: {
        default_popup: 'popup.html',
        default_title: 'LOTO ENGINE -> CAIXA',
      },
    },
    null,
    2
  );
}

function buildPopupHtml(): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <style>
    body { width: 320px; font-family: Arial, sans-serif; background: #120d18; color: #f3e8ff; margin: 0; padding: 14px; }
    h3 { margin: 0 0 8px 0; color: #f0abfc; font-size: 15px; }
    p { font-size: 12px; color: #d4d4d8; margin: 0 0 10px 0; line-height: 1.4; }
    textarea { width: 100%; height: 95px; background: #09060d; color: #fff; border: 1px solid #930089; border-radius: 6px; padding: 8px; box-sizing: border-box; font-size: 11px; font-family: monospace; }
    button { width: 100%; margin-top: 8px; padding: 10px; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 13px; }
    .btn-paste { background: #271738; color: #e879f9; border: 1px solid #930089; }
    .btn-run { background: linear-gradient(90deg, #930089, #7e22ce); color: #fff; }
    #status { margin-top: 8px; font-size: 11px; color: #4ade80; min-height: 16px; }
  </style>
</head>
<body>
  <h3>🚀 LOTO ENGINE -> CAIXA</h3>
  <p>1. Abra a tela do volante da Lotofácil ou Lotomania na CAIXA.<br/>2. Cole os jogos copiados e clique em Enviar:</p>
  <textarea id="gamesBox" placeholder="Cole aqui os jogos copiados do LOTO ENGINE..."></textarea>
  <button class="btn-paste" id="pasteBtn">📋 Colar da Área de Transferência</button>
  <button class="btn-run" id="runBtn">⚡ Enviar Jogos ao Carrinho CAIXA</button>
  <div id="status"></div>
  <script src="popup.js"></script>
</body>
</html>`;
}
function buildPopupJs(): string {
  return `document.getElementById('pasteBtn').addEventListener('click', async () => {
  try {
    const txt = await navigator.clipboard.readText();
    document.getElementById('gamesBox').value = txt;
    document.getElementById('status').textContent = '✅ Jogos colados!';
  } catch (e) {
    document.getElementById('status').textContent = '⚠️ Cole manualmente na caixa acima (Ctrl+V ou segure e Colar).';
  }
});

document.getElementById('runBtn').addEventListener('click', async () => {
  const raw = document.getElementById('gamesBox').value.trim();
  const status = document.getElementById('status');
  if (!raw) {
    status.textContent = '❌ Cole os jogos primeiro.';
    return;
  }
  const lines = raw.split(/\\n+/).map(l => {
    const clean = l.replace(/^Jogo\\s*\\d+\\s*:/i, '').trim();
    const nums = clean.match(/\\d{1,2}/g);
    return nums ? nums.map(n => n.padStart(2, '0')) : [];
  }).filter(arr => arr.length >= 15);

  if (lines.length === 0) {
    status.textContent = '❌ Nenhum jogo válido encontrado.';
    return;
  }

  status.textContent = '⏳ Preenchendo ' + lines.length + ' volante(s)...';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [lines],
    func: async (games) => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const norm = (t) => (t || '').replace(/\\s+/g, ' ').trim().toLowerCase();

      function findNumberBtn(numStr) {
        const candidates = Array.from(document.querySelectorAll('a, button, li, span, div'));
        for (const el of candidates) {
          if (el.children.length > 0) continue;
          const txt = norm(el.textContent);
          if (txt === numStr || txt === String(Number(numStr))) {
            const rect = el.getBoundingClientRect();
            if (rect.width > 14 && rect.height > 14 && rect.width < 90) {
              return el;
            }
          }
        }
        return null;
      }

      function findAddCartBtn() {
        const btns = Array.from(document.querySelectorAll('button, a'));
        return btns.find(b => norm(b.textContent).includes('colocar no carrinho'));
      }

      for (let g = 0; g < games.length; g++) {
        const card = games[g];
        for (const n of card) {
          const btn = findNumberBtn(n);
          if (btn) {
            btn.click();
            await wait(45);
          }
        }
        await wait(180);
        const addBtn = findAddCartBtn();
        if (addBtn) {
          addBtn.click();
          await wait(650);
        }
      }
      alert('✅ LOTO ENGINE: ' + games.length + ' volante(s) enviado(s) ao carrinho da CAIXA!');
    }
  });
  status.textContent = '✅ Concluído! Confira o carrinho na CAIXA.';
});`;
}

export function CaixaAutoFillModal({
  isOpen,
  onClose,
  modality,
  tickets,
}: CaixaAutoFillModalProps) {
  const [platform, setPlatform] = useState<'mobile' | 'desktop'>('mobile');
  const [copied, setCopied] = useState(false);
  const [zipLoading, setZipLoading] = useState(false);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent.toLowerCase();
      const isMobile = /android|iphone|ipad|ipod|mobile/.test(ua);
      setPlatform(isMobile ? 'mobile' : 'desktop');
    }
  }, []);

  if (!isOpen) return null;

  const formattedGamesText = tickets
    .map((t, idx) => `Jogo ${String(idx + 1).padStart(2, '0')}: ${t.map((n) => String(n).padStart(2, '0')).join(' ')}`)
    .join('\n');

  async function handleCopyGames() {
    try {
      await navigator.clipboard.writeText(formattedGamesText);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = formattedGamesText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  }

  function handleDownloadZip() {
    setZipLoading(true);
    try {
      const blob = buildNativeZipBlob([
        { name: 'manifest.json', content: buildManifestJson() },
        { name: 'popup.html', content: buildPopupHtml() },
        { name: 'popup.js', content: buildPopupJs() },
      ]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'LotoEngine-Extensao-Caixa.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setZipLoading(false);
    }
  }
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
          maxWidth: '470px',
          maxHeight: '92vh',
          overflowY: 'auto',
          borderRadius: '14px',
          backgroundColor: '#120d18',
          border: '1.5px solid #930089',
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
            marginBottom: '12px',
          }}
        >
          <div>
            <strong style={{ fontSize: '15px', color: '#f0abfc', display: 'block' }}>
              🌐 Enviar Loterias Caixa ({tickets.length} {tickets.length === 1 ? 'jogo' : 'jogos'})
            </strong>
            <span style={{ fontSize: '11px', color: '#cbd5e1' }}>
              {modality === 'lotomania' ? '🟠 Lotomania (50 dezenas)' : '🟣 Lotofácil'} • Site Oficial Loterias Online
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              backgroundColor: '#271738',
              color: '#e9d5ff',
              border: '1px solid #581c87',
              borderRadius: '8px',
              padding: '5px 10px',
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
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            backgroundColor: '#09060d',
            padding: '4px',
            borderRadius: '10px',
            border: '1px solid #3b1747',
            marginBottom: '12px',
          }}
        >
          <button
            type="button"
            onClick={() => setPlatform('mobile')}
            style={{
              padding: '8px 6px',
              borderRadius: '7px',
              border: 'none',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
              backgroundColor: platform === 'mobile' ? '#930089' : 'transparent',
              color: platform === 'mobile' ? '#ffffff' : '#d8b4fe',
            }}
          >
            📱 Celular (Android / iOS)
          </button>
          <button
            type="button"
            onClick={() => setPlatform('desktop')}
            style={{
              padding: '8px 6px',
              borderRadius: '7px',
              border: 'none',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
              backgroundColor: platform === 'desktop' ? '#930089' : 'transparent',
              color: platform === 'desktop' ? '#ffffff' : '#d8b4fe',
            }}
          >
            💻 PC (Chrome / Edge)
          </button>
        </div>

        {platform === 'mobile' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px', lineHeight: 1.5 }}>
            <div style={{ backgroundColor: '#1d1129', border: '1px solid #581c87', borderRadius: '10px', padding: '10px' }}>
              <strong style={{ color: '#f0abfc', display: 'block', marginBottom: '6px' }}>
                🤖 Android via Lemur Browser (100% Automático):
              </strong>
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={zipLoading}
                style={{
                  width: '100%',
                  padding: '9px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#7c2d12',
                  color: '#fed7aa',
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                  marginBottom: '6px',
                }}
              >
                {zipLoading ? '⏳ Gerando Extensão...' : '⬇️ 1. Baixar Extensão (.ZIP)'}
              </button>
              <div style={{ fontSize: '11.5px', color: '#1e1b2e', fontWeight: 600 }}>
                2. Instale o app gratuito <strong>Lemur Browser</strong> na Play Store (só na 1ª vez).<br />
                3. Abra o Lemur Browser → toque no menu <strong>Extensões (🧩)</strong> → ative o <strong>Modo Desenvolvedor</strong> → toque em <strong>+ (from .zip/.crx)</strong> e selecione o arquivo <code>LotoEngine-Extensao-Caixa.zip</code>.
              </div>
            </div>

            <div style={{ backgroundColor: '#09060d', border: '1px solid #3b1747', borderRadius: '10px', padding: '10px' }}>
              <strong style={{ color: '#e879f9', display: 'block', marginBottom: '6px' }}>
                🎯 Enviar Seus Jogos Agora no Lemur:
              </strong>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
                <button
                  type="button"
                  onClick={handleCopyGames}
                  style={{
                    padding: '9px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: copied ? '#15803d' : '#16a34a',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  {copied ? '✅ Copiado!' : '📋 Copiar Jogos'}
                </button>
                <a
                  href={LEMUR_INTENT_URL}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '9px',
                    borderRadius: '8px',
                    backgroundColor: '#0369a1',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '12px',
                    textDecoration: 'none',
                    textAlign: 'center',
                  }}
                >
                  🚀 Abrir no Lemur ↗
                </a>
              </div>
              <div style={{ fontSize: '11.5px', color: '#1e1b2e', fontWeight: 600, lineHeight: 1.45 }}>
                O botão acima abre <strong>diretamente no Lemur Browser</strong> (mesmo que outro navegador seja seu padrão). Na tela do volante, toque em <strong>Extensões → LOTO ENGINE → Colar Jogos → Enviar ao Carrinho</strong>.
              </div>
            </div>

            <div
              style={{
                marginTop: '4px',
                backgroundColor: '#faf5ff',
                border: '1px solid #d8b4fe',
                borderRadius: '8px',
                padding: '9px',
                fontSize: '11.5px',
                color: '#1e1b2e',
                fontWeight: 600,
                lineHeight: 1.45,
              }}
            >
              🍎 <strong>Está no iPhone / iPad (iOS)?</strong> A Apple não permite extensões em navegadores iOS. Use o botão <strong style={{ color: '#930089' }}>🎯 Volante Rápido</strong> na barra anterior para visualizar a grade cartão por cartão e marcar rápido no app Loterias Caixa.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px', lineHeight: 1.5 }}>
            <div style={{ backgroundColor: '#1d1129', border: '1px solid #581c87', borderRadius: '10px', padding: '10px' }}>
              <strong style={{ color: '#f0abfc', display: 'block', marginBottom: '6px' }}>
                💻 Instalação Rápida no Chrome ou Edge (só 1 vez):
              </strong>
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={zipLoading}
                style={{
                  width: '100%',
                  padding: '9px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#7c2d12',
                  color: '#fed7aa',
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                  marginBottom: '6px',
                }}
              >
                {zipLoading ? '⏳ Gerando Extensão...' : '⬇️ 1. Baixar Extensão LOTO ENGINE (.ZIP)'}
              </button>
              <div style={{ fontSize: '11.5px', color: '#1e1b2e', fontWeight: 600 }}>
                2. Extraia o arquivo <code>LotoEngine-Extensao-Caixa.zip</code> em uma pasta no seu PC.<br />
                3. Abra <code>chrome://extensions</code> (ou <code>edge://extensions</code>), ative o <strong>Modo do desenvolvedor</strong> no canto superior direito, clique em <strong>Carregar sem compactação</strong> e selecione a pasta extraída.
              </div>
            </div>

            <div style={{ backgroundColor: '#09060d', border: '1px solid #3b1747', borderRadius: '10px', padding: '10px' }}>
              <strong style={{ color: '#e879f9', display: 'block', marginBottom: '6px' }}>
                ⚡ Enviar Jogos Agora no PC:
              </strong>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
                <button
                  type="button"
                  onClick={handleCopyGames}
                  style={{
                    padding: '9px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: copied ? '#15803d' : '#16a34a',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  {copied ? '✅ Jogos Copiados!' : '📋 2. Copiar Jogos'}
                </button>
                <a
                  href={CAIXA_TARGET_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '9px',
                    borderRadius: '8px',
                    backgroundColor: '#0369a1',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '12px',
                    textDecoration: 'none',
                    textAlign: 'center',
                  }}
                >
                  🌐 3. Abrir Site CAIXA ↗
                </a>
              </div>
              <div style={{ fontSize: '11.5px', color: '#1e1b2e', fontWeight: 600, lineHeight: 1.45 }}>
                Na página da CAIXA, entre na tela da {modality === 'lotomania' ? 'Lotomania' : 'Lotofácil'}, clique no ícone da extensão <strong>LOTO ENGINE</strong> na barra superior do navegador → <strong>Colar</strong> → <strong>Enviar Jogos ao Carrinho</strong>.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
