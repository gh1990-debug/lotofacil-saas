'use client';

import React, { useState } from 'react';

export interface CaixaAutoFillModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickets: number[][];
  modality: 'lotofacil' | 'lotomania';
}

const BOOKMARKLET_CODE = `javascript:(function(){if(document.getElementById('le-box'))return;var d=document.createElement('div');d.id='le-box';d.style='position:fixed;bottom:10px;left:10px;right:10px;z-index:999999;background:#120d18;color:#fff;padding:12px;border-radius:12px;border:2px solid #a855f7;font-family:sans-serif;box-shadow:0 10px 25px rgba(0,0,0,.8)';d.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><strong style="color:#e879f9;font-size:13px">🎯 LOTO ENGINE → CAIXA</strong><button id="le-x" style="background:#334155;color:#fff;border:none;border-radius:6px;padding:3px 8px">X</button></div><textarea id="le-txt" placeholder="Cole aqui os jogos copiados..." style="width:100%;height:70px;background:#1e1b2e;color:#fff;border:1px solid #6b21a8;border-radius:8px;padding:6px;font-size:12px;box-sizing:border-box"></textarea><button id="le-go" style="width:100%;margin-top:6px;padding:10px;background:#16a34a;color:#fff;border:none;border-radius:8px;font-weight:bold;font-size:13px">🚀 Preencher e Colocar no Carrinho</button><div id="le-st" style="font-size:11px;color:#86efac;margin-top:5px">Abra a Lotofácil ou Lotomania antes de iniciar.</div>';document.body.appendChild(d);document.getElementById('le-x').onclick=function(){d.remove()};var sl=function(ms){return new Promise(function(r){setTimeout(r,ms)})};document.getElementById('le-go').onclick=async function(){var raw=document.getElementById('le-txt').value;var st=document.getElementById('le-st');var lines=raw.split(/\\r?\\n/).map(function(l){return l.trim()}).filter(Boolean);var list=[];for(var i=0;i<lines.length;i++){var m=lines[i].replace(/Jogo\\s*\\d+\\s*:/gi,'').match(/\\b\\d{1,2}\\b/g);if(!m)continue;var u=Array.from(new Set(m.map(Number))).filter(function(n){return n>=0&&n<=99});if(u.length>=15&&u.length<=50)list.push(u.map(function(n){return String(n).padStart(2,'0')}))}if(!list.length){st.textContent='❌ Nenhum jogo válido encontrado.';return}var ok=0;for(var j=0;j<list.length;j++){st.textContent='⏳ Marcando jogo '+(j+1)+' de '+list.length+'...';var btns=Array.from(document.querySelectorAll('a,button'));var clr=btns.find(function(b){return(b.textContent||'').toLowerCase().includes('limpar')});if(clr){clr.click();await sl(250)}var t=list[j];if(t.length>15&&t.length<=20){var plus=document.getElementById('aumentarDezena')||btns.find(function(b){return(b.textContent||'').trim()==='+'});if(plus){for(var c=0;c<t.length-15;c++){plus.click();await sl(150)}}}for(var k=0;k<t.length;k++){var nb=document.getElementById('n'+t[k])||document.getElementById('num_'+t[k])||btns.find(function(b){return(b.textContent||'').trim()===t[k]});if(nb){nb.click();await sl(45)}}await sl(300);var add=document.getElementById('colocarnocarrinho')||btns.find(function(b){return(b.textContent||'').toLowerCase().includes('colocar no carrinho')});if(!add){st.textContent='❌ Botão Colocar no Carrinho não encontrado.';return}add.click();ok++;await sl(700)}st.textContent='🎉 Concluído! '+ok+' jogo(s) no carrinho!'}})();`;

export function CaixaAutoFillModal({
  isOpen,
  onClose,
  tickets,
  modality,
}: CaixaAutoFillModalProps) {
  const [tab, setTab] = useState<'mobile' | 'pc'>('mobile');
  const [copiedGames, setCopiedGames] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  if (!isOpen) return null;

  const copyGames = async () => {
    const clean = tickets
      .map((t) => t.map((n) => String(n).padStart(2, '0')).join(' '))
      .join('\n');
    await navigator.clipboard.writeText(clean);
    setCopiedGames(true);
    setTimeout(() => setCopiedGames(false), 2500);
  };

  const copyBookmarklet = async () => {
    await navigator.clipboard.writeText(BOOKMARKLET_CODE);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2500);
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
              Preenchimento automático ({tickets.length} bilhete{tickets.length > 1 ? 's' : ''})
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
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            backgroundColor: '#1d1129',
            padding: '4px',
            borderRadius: '10px',
            marginTop: '12px',
          }}
        >
          <button
            type="button"
            onClick={() => setTab('mobile')}
            style={{
              padding: '8px',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: tab === 'mobile' ? '#9333ea' : 'transparent',
              color: tab === 'mobile' ? '#fff' : '#a1a1aa',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            📱 Celular (Android/iOS)
          </button>
          <button
            type="button"
            onClick={() => setTab('pc')}
            style={{
              padding: '8px',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: tab === 'pc' ? '#9333ea' : 'transparent',
              color: tab === 'pc' ? '#fff' : '#a1a1aa',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            💻 Computador (Chrome)
          </button>
        </div>

        {tab === 'mobile' ? (
          <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
            <div
              style={{
                backgroundColor: '#1d1129',
                border: '1px solid #4c1d95',
                borderRadius: '12px',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <strong style={{ color: '#fbbf24' }}>⚡ Passo 0 — Salvar Atalho nos Favoritos (só 1 vez):</strong>
              <button
                type="button"
                onClick={copyBookmarklet}
                style={{
                  width: '100%',
                  padding: '9px',
                  borderRadius: '8px',
                  border: '1px solid #f59e0b',
                  backgroundColor: '#78350f',
                  color: '#fde68a',
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                {copiedScript ? '✅ Código Copiado!' : '✨ Copiar Código do Atalho Mágico'}
              </button>
              <span style={{ color: '#d4d4d8', lineHeight: 1.4 }}>
                Salve qualquer página nos <strong>Favoritos</strong> do navegador, toque em <strong>Editar Favorito</strong>, mude o nome para <strong>LotoCaixa</strong> e cole o código acima no campo <strong>URL</strong> (não cole direto na barra de busca).
              </span>
            </div>

            <div
              style={{
                backgroundColor: '#052e16',
                border: '1px solid #15803d',
                borderRadius: '12px',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <strong style={{ color: '#4ade80' }}>🎯 Enviar Jogos Agora (3 Etapas):</strong>
              <button
                type="button"
                onClick={copyGames}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#16a34a',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                {copiedGames ? '✅ Jogos Copiados!' : `📋 1. Copiar ${tickets.length} Jogo(s)`}
              </button>
                        <a
                href={caixaUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'block',
                  textAlign: 'center',
                  padding: '10px',
                  borderRadius: '8px',
                  border: '1px solid #0284c7',
                  backgroundColor: '#0c4a6e',
                  color: '#bae6fd',
                  fontWeight: 800,
                  fontSize: '12px',
                  textDecoration: 'none',
                }}
              >
                🌐 2. Abrir Loterias Online CAIXA ↗
              </a>
              <span style={{ color: '#dcfce7', lineHeight: 1.4 }}>
                <strong>3.</strong> Na tela da Lotofácil/Lotomania da CAIXA, toque na barra de endereço, digite <strong>LotoCaixa</strong>, toque na estrela ★ do favorito salvo e aperte <strong>Colar → Preencher</strong>!
              </span>
            </div>
          </div>
        ) : (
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
            <strong style={{ color: '#f0abfc' }}>💻 Passo a Passo no Computador (3 Etapas):</strong>
            <div>
              <strong>Etapa 1:</strong> Abra <code style={{ color: '#fbbf24' }}>chrome://extensions</code> no Google Chrome, ligue o <strong>Modo do Desenvolvedor</strong> e carregue a pasta <code style={{ color: '#4ade80' }}>extensao-caixa</code>.
            </div>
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
                {copiedGames ? '✅ Copiados!' : '📋 Copiar Jogos'}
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
              <strong>Etapa 3:</strong> Na tela do volante da CAIXA, clique no ícone da extensão <strong>LOTO ENGINE</strong> no topo direito do Chrome e aperte <strong>Colar Jogos → Enviar ao Carrinho</strong>.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
