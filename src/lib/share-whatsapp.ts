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
      // Se o usuário fechou/cancelou o seletor nativo, não abre link duplicado
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
    }
  }

  const encoded = encodeURIComponent(fullMsg);
  const waUrl =
    encoded.length <= 6500
      ? `https://whatsapp.com{encoded}`
      : 'https://whatsapp.com';
  window.open(waUrl, '_blank');
}
