import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Lotofácil Engine V4.1',
  description: 'Engenharia Estatística e Combinatória aplicada à Lotofácil',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, backgroundColor: '#09090b', color: '#fafafa' }}>
        {children}
      </body>
    </html>
  );
}
