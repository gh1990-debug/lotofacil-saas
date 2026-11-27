import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'LOTO ENGINE v4.1 — Inteligência Combinatória',
    short_name: 'LOTO ENGINE',
    description:
      'Plataforma de análise estatística, desdobramento combinatório e gestão de banca.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f7f4fb',
    theme_color: '#930089',
    orientation: 'portrait',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}
