import type { Metadata, Viewport } from 'next';
import './globals.css';
import { MARCA, MARCA_DESCRIPCION, MARCA_TITULO } from '@/lib/marca';

export const metadata: Metadata = {
  title: MARCA_TITULO,
  description: MARCA_DESCRIPCION,
  applicationName: MARCA,
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: MARCA,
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
