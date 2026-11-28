import Link from 'next/link';
import { CoatiIllustration } from '@/components/coati-illustration';

export default function ClienteEnviosPage() {
  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Mis envíos</h1>
        <p className="text-sm text-ink-secondary">Tu historial y comprobantes de entrega.</p>
      </header>

      <div className="flex flex-col items-center rounded-[20px] border border-border-hairline bg-surface-raised px-4 py-8 text-center">
        <CoatiIllustration className="mb-4 h-28 w-36" label="Todavía no tenés envíos" />
        <p className="text-base font-semibold text-ink-primary">Todavía no hiciste envíos.</p>
        <p className="mt-1 text-sm text-ink-secondary">
          Cuando pidas una moto, vas a poder seguirla desde acá.
        </p>
        <Link
          href="/cliente"
          className="mt-5 flex h-[48px] w-full items-center justify-center rounded-[12px] bg-surface-base px-4 text-base font-semibold text-ink-primary border border-border-hairline"
        >
          Ir a Inicio
        </Link>
      </div>
    </section>
  );
}
