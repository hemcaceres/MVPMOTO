import Link from 'next/link';
import { Bike, Search } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatDateTimeAr } from '@/lib/format';
import { listarMotociclistasAdmin } from '@/modules/admin/queries';
import type { FiltroMotociclistasAdmin } from '@/modules/admin/types';
import { esFechaFutura, EstadoEnvioBadge } from '../_components/admin-badges';

export const dynamic = 'force-dynamic';

const FILTROS: Array<{ value: FiltroMotociclistasAdmin; label: string }> = [
  { value: 'todos', label: 'Todos' },
  { value: 'disponibles', label: 'Disponibles' },
  { value: 'suspendidos', label: 'Suspendidos' },
  { value: 'con_envio_activo', label: 'Con envío activo' },
];

export default async function AdminMotociclistasPage({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const filtro: FiltroMotociclistasAdmin = FILTROS.some((f) => f.value === sp.filtro)
    ? (sp.filtro as FiltroMotociclistasAdmin)
    : 'todos';
  const busqueda = sp.q?.trim() ?? '';

  const res = await listarMotociclistasAdmin({
    filtro,
    busqueda: busqueda || null,
    limite: 50,
    offset: 0,
  });

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-ink-primary">Motociclistas</h1>
          <p className="mt-1 text-base text-ink-secondary">
            Revisión de documentación, disponibilidad y suspensiones.
          </p>
        </div>
        {res.ok && (
          <p className="rounded-full border border-border-hairline bg-surface-raised px-3 py-1 text-xs font-semibold text-ink-secondary">
            {res.data.total} {res.data.total === 1 ? 'motociclista' : 'motociclistas'}
          </p>
        )}
      </header>

      <form
        method="get"
        action="/admin/motociclistas"
        className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
      >
        <div className="flex flex-wrap gap-2">
          {FILTROS.map((f) => {
            const active = filtro === f.value;
            return (
              <Link
                key={f.value}
                href={`/admin/motociclistas?filtro=${f.value}${busqueda ? `&q=${encodeURIComponent(busqueda)}` : ''}`}
                className={`inline-flex min-h-[48px] items-center rounded-[12px] px-4 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-action-primary text-on-action-primary'
                    : 'border border-border-hairline bg-surface-base text-ink-primary hover:bg-surface-raised'
                }`}
              >
                {f.label}
              </Link>
            );
          })}
        </div>

        <input type="hidden" name="filtro" value={filtro} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              aria-hidden="true"
            />
            <input
              name="q"
              type="search"
              defaultValue={busqueda}
              aria-label="Buscar motociclista por nombre"
              placeholder="Buscar por nombre…"
              className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-base pr-3 pl-9 text-sm text-ink-primary placeholder:text-ink-disabled"
            />
          </div>
          <button
            type="submit"
            className="min-h-[48px] rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90"
          >
            Buscar
          </button>
        </div>
      </form>

      {!res.ok && <ErrorBanner message={res.error.message} />}

      {res.ok && res.data.items.length === 0 && (
        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-6 text-center">
          <p className="text-base font-semibold text-ink-primary">
            No encontramos motociclistas con ese filtro.
          </p>
        </div>
      )}

      {res.ok && res.data.items.length > 0 && (
        <div className="overflow-x-auto rounded-[12px] border border-border-hairline bg-surface-base">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border-hairline bg-surface-raised text-xs font-semibold text-ink-secondary">
                <th className="px-4 py-3">Nombre</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">DNI / Alta</th>
                <th className="px-4 py-3">Envío activo</th>
                <th className="px-4 py-3 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {res.data.items.map((moto) => {
                const suspendidoTemporal = esFechaFutura(moto.suspendidoHasta);

                return (
                  <tr key={moto.perfilId} className="hover:bg-surface-raised/60">
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-ink-primary">{moto.nombre}</p>
                      <p className="mt-0.5 text-xs text-ink-secondary">
                        Cancelaciones recientes: {moto.cancelacionesRecientes}
                      </p>
                    </td>

                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-wrap gap-1.5">
                        {moto.suspendidoAdmin ? (
                          <span className="rounded-full bg-status-error px-2.5 py-0.5 text-xs font-semibold text-white">
                            Suspendido por admin
                          </span>
                        ) : suspendidoTemporal && moto.suspendidoHasta ? (
                          <span className="rounded-full bg-status-warning px-2.5 py-0.5 text-xs font-semibold text-on-status-warning">
                            Suspensión 24 h ({formatDateTimeAr(moto.suspendidoHasta)})
                          </span>
                        ) : moto.disponible ? (
                          <span className="rounded-full bg-status-success px-2.5 py-0.5 text-xs font-semibold text-white">
                            Disponible
                          </span>
                        ) : (
                          <span className="rounded-full border border-border-hairline bg-surface-raised px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
                            No disponible
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top text-xs text-ink-secondary">
                      <p>DNI: {moto.dniEnmascarado ?? 'Sin cargar'}</p>
                      <p className="mt-0.5">
                        Legajo: {moto.datosPrivadosCompletos ? 'Completo' : 'Incompleto'}
                      </p>
                    </td>

                    <td className="px-4 py-3 align-top">
                      {moto.envioActivoId && moto.envioActivoEstado ? (
                        <div className="flex flex-col items-start gap-1">
                          <span className="inline-flex items-center gap-1 rounded-full bg-action-primary px-2.5 py-0.5 text-xs font-semibold text-on-action-primary">
                            <Bike className="h-3.5 w-3.5" aria-hidden="true" />
                            Envío activo
                          </span>
                          <EstadoEnvioBadge estado={moto.envioActivoEstado} />
                        </div>
                      ) : (
                        <span className="text-xs text-ink-secondary">Sin envío activo</span>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right align-top">
                      <Link
                        href={`/admin/motociclistas/${moto.perfilId}`}
                        className="inline-flex min-h-[48px] items-center rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-xs font-semibold text-ink-primary hover:bg-surface-base"
                      >
                        Revisar
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
