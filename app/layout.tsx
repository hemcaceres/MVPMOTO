import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'motoMandado — Envíos en moto en Puerto Iguazú',
  description: 'Pedí un envío en moto dentro de Puerto Iguazú y seguilo en vivo.',
  applicationName: 'motoMandado',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'motoMandado',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FFFFFF' },
    { media: '(prefers-color-scheme: dark)', color: '#0E1410' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es-AR">
      <body className="min-h-dvh bg-surface-base text-ink-primary antialiased">
        {children}
      </body>
    </html>
  );
}
