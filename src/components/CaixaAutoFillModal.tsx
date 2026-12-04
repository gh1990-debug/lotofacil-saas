'use client';

import React, { useState } from 'react';

export interface CaixaAutoFillModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickets: number[][];
  modality: 'lotofacil' | 'lotomania';
}

// Código compacto do Bookmarklet (Atalho Mágico Mobile Android/iPhone)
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-purple-700/60 bg-[#120d18] p-4 text-slate-100 shadow-2xl">
        {/* Topo */}
        <div className="flex items-center justify-between border-b border-purple-900/50 pb-3">
          <div>
            <h2 className="text-base font-extrabold text-fuchsia-300">
              🚀 Enviar Jogos para Loterias CAIXA
            </h2>
            <p className="text-xs text-slate-400">
              Preenchimento automático ({tickets.length} bilhete{tickets.length > 1 ? 's' : ''})
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-bold text-slate-300 hover:bg-slate-700"
          >
            Fechar
          </button>
        </div>

        {/* Seletor de Dispositivo */}
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#1d1129] p-1">
          <button
            type="button"
            onClick={() => setTab('mobile')}
            className={`rounded-lg py-2 text-xs font-extrabold transition ${
              tab === 'mobile'
                ? 'bg-fuchsia-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            📱 Celular (Android / iPhone)
          </button>
          <button
            type="button"
            onClick={() => setTab('pc')}
            className={`rounded-lg py-2 text-xs font-extrabold transition ${
              tab === 'pc'
                ? 'bg-fuchsia-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            💻 Computador (Chrome)
          </button>
        </div>

        {/* Conteúdo da Aba Celular (Bookmarklet) */}
        {tab === 'mobile' && (
          <div className="mt-3 space-y-3 text-xs">
            <div className="rounded-xl border border-purple-800/60 bg-[#1d1129] p-3 space-y-2">
              <p className="font-bold text-amber-300">
                ⚡ Configuração Única (só faz 1 vez na vida):
              </p>
              <p className="text-slate-300">
                1. Toque no botão abaixo para copiar o <strong>Atalho Mágico</strong>.
              </p>
              <button
                type="button"
                onClick={copyBookmarklet}
                className="w-full rounded-lg border border-amber-500/50 bg-amber-500/20 py-2 font-extrabold text-amber-200 hover:bg-amber-500/30"
              >
                {copiedScript
                  ? '✅ Atalho Mágico Copiado!'
                  : '✨ 1. Copiar Código do Atalho Mágico'}
              </button>
              <p className="text-slate-300">
                2. Salve esta página nos <strong>Favoritos</strong> do seu navegador (Chrome/Safari), edite o favorito, mude o nome para <strong>LotoCaixa</strong> e cole o código no campo <strong>URL / Endereço</strong>.
              </p>
            </div>

            <div className="rounded-xl border border-emerald-800/60 bg-emerald-950/30 p-3 space-y-2">
              <p className="font-bold text-emerald-300">
                🎯 Como Enviar Seus Jogos Agora (3 Passos):
              </p>
              <div className="space-y-1.5 text-slate-200">
                <p>
                  <strong>Passo 1:</strong> Copie seus {tickets.length} jogo(s) gerados:
                </p>
                <button
                  type="button"
                  onClick={copyGames}
                  className="w-full rounded-lg bg-emerald-600 py-2 font-extrabold text-white hover:bg-emerald-500"
                >
                  {copiedGames
                    ? '✅ Jogos Copiados!'
                    : `📋 Copiar ${tickets.length} Jogo(s)`}
                </button>
                <p>
                  <strong>Passo 2:</strong> Abra o portal oficial da CAIXA na loteria escolhida e faça login:
                </p>
                <a
                  href={caixaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full rounded-lg border border-sky-500/50 bg-sky-600/20 py-2 text-center font-extrabold text-sky-300 hover:bg-sky-600/30"
                >
                  🌐 Abrir Loterias Online CAIXA ↗
                </a>
                <p>
                  <strong>Passo 3:</strong> Lá dentro, toque na barra de endereço do navegador, digite <strong>LotoCaixa</strong>, toque no favorito salvo e aperte <strong>Colar → Preencher</strong>!
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Conteúdo da Aba Computador (Extensão Chrome) */}
        {tab === 'pc' && (
          <div className="mt-3 space-y-3 text-xs">
            <div className="rounded-xl border border-purple-800/60 bg-[#1d1129] p-3 space-y-2 text-slate-200">
              <p className="font-bold text-fuchsia-300">
                💻 Passo a Passo no Computador (3 Etapas):
              </p>
              <p>
                <strong>Etapa 1 (Instalar Extensão):</strong> Abra{' '}
                <code className="rounded bg-black/50 px-1.5 py-0.5 text-amber-300">
                  chrome://extensions
                </code>{' '}
                no Google Chrome, ative o <strong>Modo do Desenvolvedor</strong> e carregue a pasta{' '}
                <code className="rounded bg-black/50 px-1.5 py-0.5 text-emerald-300">
                  extensao-caixa
                </code>.
              </p>
                          <p>
                <strong>Etapa 2 (Copiar Jogos):</strong> Clique abaixo para copiar os {tickets.length} cartões e abra o portal da CAIXA:
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={copyGames}
                  className="rounded-lg bg-emerald-600 py-2 font-extrabold text-white hover:bg-emerald-500"
                >
                  {copiedGames ? '✅ Copiados!' : '📋 Copiar Jogos'}
                </button>
                <a
                  href={caixaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-sky-500/50 bg-sky-600/20 py-2 text-center font-extrabold text-sky-300 hover:bg-sky-600/30"
                >
                  🌐 Abrir CAIXA ↗
                </a>
              </div>
              <p className="pt-1">
                <strong>Etapa 3 (Enviar ao Carrinho):</strong> Na tela do volante da CAIXA, clique no ícone da extensão <strong>LOTO ENGINE</strong> no topo do Chrome e aperte <strong>Colar Jogos → Enviar ao Carrinho</strong>.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

