import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LOTO ENGINE v4.1 — Inteligência Estatística & Combinatória',
  description:
    'Plataforma de análise estatística, desdobramento combinatório de alta performance e Livro-Caixa.',
  manifest: '/manifest.webmanifest',
    icons: {
    icon: '/icon.png?v=3',
    apple: '/icon.png?v=3',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'LOTO ENGINE',
  },
};

export const viewport: Viewport = {
  themeColor: '#930089',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
