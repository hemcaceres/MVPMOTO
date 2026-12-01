'use client';

import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';

export function ComprobanteActions({ envioId }: { envioId: string }) {
  return (
    <>
      <style>{`
        @media print {
          nav[aria-label="Navegación principal"] {
            display: none !important;
          }
          body {
            background: #ffffff !important;
            color: #121A14 !important;
          }
          main {
            padding-bottom: 0 !important;
          }
        }
      `}</style>
      <div className="flex flex-col gap-3 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
        >
          <Printer className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Descargar comprobante</span>
        </button>

        <div className="flex gap-2">
          <Link
            href={`/cliente/envios/${envioId}`}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-[12px] border border-border-hairline bg-surface-raised px-3 text-sm font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Ver envío</span>
          </Link>
          <Link
            href="/cliente/envios"
            className="flex min-h-[48px] flex-1 items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
          >
            Mis envíos
          </Link>
        </div>
      </div>
    </>
  );
}
