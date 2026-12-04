const textarea = document.getElementById('ticketsInput');
const statusEl = document.getElementById('status');
const btnPaste = document.getElementById('btnPaste');
const btnSend = document.getElementById('btnSend');

function parseTickets(rawText) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const tickets = [];
  for (const line of lines) {
    // Ignora linhas de cabeçalho que não tenham pelo menos 15 dezenas
    const nums = line
      .replace(/Jogo\s*\d+\s*:/gi, '')
      .match(/\b\d{1,2}\b/g);
    if (!nums) continue;
    const parsed = [...new Set(nums.map((n) => Number(n)))].filter(
      (n) => n >= 0 && n <= 99
    );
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
    statusEl.textContent = `✅ ${parsed.length} bilhete(s) válido(s) identificado(s)!`;
  } catch {
    statusEl.style.color = '#fbbf24';
    statusEl.textContent = '⚠️ Cole manualmente com Ctrl+V na caixa acima.';
  }
});

btnSend.addEventListener('click', async () => {
  const tickets = parseTickets(textarea.value);
  if (tickets.length === 0) {
    statusEl.style.color = '#f87171';
    statusEl.textContent = '❌ Nenhum bilhete válido (15 a 50 dezenas) encontrado.';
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
  statusEl.textContent = `⏳ Preenchendo ${tickets.length} jogo(s) no volante da CAIXA...`;

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js'],
    });

    const response = await chrome.tabs.sendMessage(tab.id, {
      action: 'FILL_CAIXA_TICKETS',
      tickets,
    });

    if (response?.success) {
      statusEl.style.color = '#4ade80';
      statusEl.textContent = `🎉 Sucesso! ${response.processed} jogo(s) adicionados ao carrinho!`;
    } else {
      statusEl.style.color = '#f87171';
      statusEl.textContent = `⚠️ ${response?.error || 'Não foi possível localizar o volante na tela.'}`;
    }
  } catch (err) {
    statusEl.style.color = '#f87171';
    statusEl.textContent = `❌ Erro: ${err.message || 'Recarregue a página da CAIXA e tente novamente.'}`;
  } finally {
    btnSend.disabled = false;
  }
});
