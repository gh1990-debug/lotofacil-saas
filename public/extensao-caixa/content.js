(function () {
  if (window.__lotoEngineInjected) return;
  window.__lotoEngineInjected = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function findNumberButton(numStr) {
    // Seletores compatíveis com o volante do portal Loterias Online CAIXA
    const byId =
      document.getElementById(`n${numStr}`) ||
      document.getElementById(`num_${numStr}`);
    if (byId) return byId;

    const candidates = document.querySelectorAll(
      'a[id^="n"], button[id^="n"], .escolhe-numero a, .volante a, .volante button'
    );
    for (const el of candidates) {
      const txt = (el.textContent || '').trim();
      if (txt === numStr) return el;
    }
    return null;
  }

  function findActionButton(keywords) {
    const buttons = document.querySelectorAll('button, a');
    for (const btn of buttons) {
      const txt = (btn.textContent || '').trim().toLowerCase();
      if (keywords.some((kw) => txt.includes(kw))) {
        return btn;
      }
    }
    return null;
  }

  async function processTickets(tickets) {
    let processed = 0;

    for (const ticket of tickets) {
      // 1. Limpa volante antes de marcar o próximo jogo
      const clearBtn = findActionButton(['limpar volante', 'limpar']);
      if (clearBtn) {
        clearBtn.click();
        await sleep(220);
      }

      // 2. Ajusta quantidade de dezenas se for Lotofácil > 15
      if (ticket.length > 15 && ticket.length <= 20) {
        const plusBtn =
          document.getElementById('aumentarDezena') ||
          findActionButton(['+']);
        const clicksNeeded = ticket.length - 15;
        if (plusBtn) {
          for (let c = 0; c < clicksNeeded; c++) {
            plusBtn.click();
            await sleep(150);
          }
        }
      }

      // 3. Marca cada dezena do bilhete
      let markedCount = 0;
      for (const numStr of ticket) {
        const numBtn = findNumberButton(numStr);
        if (numBtn) {
          numBtn.click();
          markedCount++;
          await sleep(45);
        }
      }

      if (markedCount < ticket.length) {
        return {
          success: false,
          processed,
          error: `Volante não encontrado ou jogo incompatível com a tela aberta (${markedCount}/${ticket.length}).`,
        };
      }

      await sleep(300);

      // 4. Adiciona ao carrinho
      const addCartBtn =
        document.getElementById('colocarnocarrinho') ||
        findActionButton(['colocar no carrinho', 'adicionar ao carrinho']);

      if (!addCartBtn) {
        return {
          success: false,
          processed,
          error: 'Botão "Colocar no Carrinho" não encontrado na tela.',
        };
      }

      addCartBtn.click();
      processed++;
      await sleep(650);
    }

    return { success: true, processed };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.action === 'FILL_CAIXA_TICKETS') {
      processTickets(msg.tickets).then(sendResponse);
      return true; // Mantém canal assíncrono aberto
    }
  });
})();
