import Link from 'next/link';
import { CoatiIllustration } from '@/components/coati-illustration';

export default function MotociclistaGananciasPage() {
  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Ganancias</h1>
        <p className="text-sm text-ink-secondary">Tu resumen por día y por semana.</p>
      </header>

      <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
        <p className="text-sm text-ink-secondary">Pendiente de transferencia</p>
        <p className="mt-1 text-[32px] font-bold leading-none text-ink-primary">$0</p>
      </div>

      <div className="flex flex-col items-center rounded-[20px] border border-border-hairline bg-surface-raised px-4 py-8 text-center">
        <CoatiIllustration className="mb-4 h-28 w-36" label="Todavía no registraste viajes" />
        <p className="text-base font-semibold text-ink-primary">Todavía no hiciste viajes.</p>
        <Link
          href="/motociclista"
          className="mt-5 flex min-h-[56px] w-full items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-base font-semibold text-ink-primary"
        >
          Volver a Inicio
        </Link>
      </div>
    </section>
  );
}
