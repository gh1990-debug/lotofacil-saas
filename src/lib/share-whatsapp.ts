export async function shareTicketsToWhatsApp(fullMsg: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText(fullMsg).catch(() => {});
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'Bilhetes LOTO ENGINE',
        text: fullMsg,
      });
      return;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
    }
  }

  const encoded = encodeURIComponent(fullMsg);
  const waBase = ['https://', 'https://whatsapp.com', '/send'].join('');
  const waUrl = encoded.length <= 6500 ? `${waBase}?text=${encoded}` : waBase;
  window.open(waUrl, '_blank');
}
