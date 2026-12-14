import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents } from '@/lib/format';
import { listarCiudadesAdmin } from '@/modules/admin/queries';
import { NuevaCiudadForm } from './nueva-ciudad-form';

export const dynamic = 'force-dynamic';

export default async function AdminCiudadesPage() {
  const res = await listarCiudadesAdmin();

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-bold leading-tight text-ink-primary">Ciudades</h1>
        <p className="mt-1 text-base text-ink-secondary">
          Dónde se pueden pedir envíos. Cada ciudad tiene su zona y sus tarifas; sólo las activas
          reciben pedidos.
        </p>
      </header>

      {!res.ok ? (
        <ErrorBanner message={res.error.message} />
      ) : (
        <>
          <ul className="flex flex-col gap-3" aria-label="Lista de ciudades">
            {res.data.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/admin/ciudades/${c.id}`}
                  className="flex min-h-[64px] items-center justify-between gap-3 rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-3 hover:bg-surface-base"
                >
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-ink-primary">
                      {c.nombre} <span className="font-normal text-ink-secondary">· {c.codigo}</span>
                    </p>
                    <p className="truncate text-sm text-ink-secondary">
                      {c.provincia} · {formatArsFromCents(c.tarifaPorKmCentavos)} por km · mínimo{' '}
                      {formatArsFromCents(c.precioMinimoCentavos)}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        c.activa
                          ? 'bg-status-success/10 text-status-success'
                          : 'bg-surface-base text-ink-secondary'
                      }`}
                    >
                      {c.activa ? 'Activa' : 'Pausada'}
                    </span>
                    <ChevronRight className="h-5 w-5 text-ink-secondary" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <NuevaCiudadForm
            ciudades={res.data.map((c) => ({ id: c.id, nombre: c.nombre, codigo: c.codigo }))}
          />
        </>
      )}
    </section>
  );
}
