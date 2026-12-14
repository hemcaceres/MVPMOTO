import Link from 'next/link';
import { AlertTriangle, Search } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import { listarCiudadesAdmin, listarEnviosAdmin } from '@/modules/admin/queries';
import type { EstadoEnvioAdmin } from '@/modules/admin/types';
import { EstadoEnvioBadge } from '../_components/admin-badges';

export const dynamic = 'force-dynamic';

const ESTADOS_VALIDOS: EstadoEnvioAdmin[] = [
  'pendiente_pago',
  'buscando',
  'aceptado',
  'retirado',
  'entregado',
  'no_entregado',
  'cancelado',
];

const ESTADO_LABELS: Record<EstadoEnvioAdmin, string> = {
  pendiente_pago: 'Pendiente de pago',
  buscando: 'Buscando',
  aceptado: 'Aceptado',
  retirado: 'Retirado',
  entregado: 'Entregado',
  no_entregado: 'No entregado',
  cancelado: 'Cancelado',
};

export default async function AdminEnviosPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; soloIncidencias?: string; q?: string; ciudad?: string }>;
}) {
  const sp = await searchParams;
  const estadoFiltro = ESTADOS_VALIDOS.includes(sp.estado as EstadoEnvioAdmin)
    ? (sp.estado as EstadoEnvioAdmin)
    : null;
  const soloIncidencias = sp.soloIncidencias === '1' || sp.soloIncidencias === 'true';
  const busqueda = sp.q?.trim() ?? '';

  const ciudadesRes = await listarCiudadesAdmin();
  const ciudades = ciudadesRes.ok ? ciudadesRes.data : [];
  const ciudadFiltro = ciudades.find((c) => c.id === sp.ciudad) ?? null;

  const res = await listarEnviosAdmin({
    estado: estadoFiltro,
    busqueda: busqueda || null,
    soloIncidencias,
    limite: 50,
    offset: 0,
    ciudadId: ciudadFiltro?.id ?? null,
  });

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-ink-primary">Envíos</h1>
          <p className="mt-1 text-base text-ink-secondary">
            Monitoreo operativo, incidencias y trazabilidad de cada envío.
          </p>
        </div>
        {res.ok && (
          <p className="rounded-full border border-border-hairline bg-surface-raised px-3 py-1 text-xs font-semibold text-ink-secondary">
            {res.data.total} {res.data.total === 1 ? 'resultado' : 'resultados'}
          </p>
        )}
      </header>

      <form
        method="get"
        action="/admin/envios"
        className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4 md:flex-row md:flex-wrap md:items-end"
      >
        <div className="flex min-w-[200px] flex-1 flex-col gap-1">
          <label htmlFor="filtro-busqueda" className="text-xs font-semibold text-ink-secondary">
            Buscar por ID, cliente, destinatario o dirección
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              aria-hidden="true"
            />
            <input
              id="filtro-busqueda"
              name="q"
              type="search"
              defaultValue={busqueda}
              placeholder="Ej: Graciela, Av. Victoria Aguirre, UUID…"
              className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-base pr-3 pl-9 text-sm text-ink-primary placeholder:text-ink-disabled"
            />
          </div>
        </div>

        {ciudades.length > 1 && (
          <div className="flex min-w-[180px] flex-col gap-1">
            <label htmlFor="filtro-ciudad" className="text-xs font-semibold text-ink-secondary">
              Ciudad
            </label>
            <select
              id="filtro-ciudad"
              name="ciudad"
              defaultValue={ciudadFiltro?.id ?? ''}
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
            >
              <option value="">Todas las ciudades</option>
              {ciudades.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} ({c.codigo})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex min-w-[180px] flex-col gap-1">
          <label htmlFor="filtro-estado" className="text-xs font-semibold text-ink-secondary">
            Estado
          </label>
          <select
            id="filtro-estado"
            name="estado"
            defaultValue={estadoFiltro ?? ''}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          >
            <option value="">Todos los estados</option>
            {ESTADOS_VALIDOS.map((est) => (
              <option key={est} value={est}>
                {ESTADO_LABELS[est]}
              </option>
            ))}
          </select>
        </div>

        <label className="flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-[12px] border border-border-hairline bg-surface-base px-3.5 text-sm font-semibold text-ink-primary">
          <input
            type="checkbox"
            name="soloIncidencias"
            value="1"
            defaultChecked={soloIncidencias}
            className="h-5 w-5 accent-action-primary"
          />
          <span>Solo incidencias</span>
        </label>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="min-h-[48px] rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90"
          >
            Filtrar
          </button>
          {(estadoFiltro || soloIncidencias || busqueda || ciudadFiltro) && (
            <Link
              href="/admin/envios"
              className="inline-flex min-h-[48px] items-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-sm font-semibold text-ink-primary hover:bg-surface-raised"
            >
              Limpiar
            </Link>
          )}
        </div>
      </form>

      {!res.ok && <ErrorBanner message={res.error.message} />}

      {res.ok && res.data.items.length === 0 && (
        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-6 text-center">
          <p className="text-base font-semibold text-ink-primary">
            No encontramos envíos con esos filtros.
          </p>
          <p className="mt-1 text-sm text-ink-secondary">
            Probá quitando filtros o buscando otro término.
          </p>
        </div>
      )}

      {res.ok && res.data.items.length > 0 && (
        <div className="overflow-x-auto rounded-[12px] border border-border-hairline bg-surface-base">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border-hairline bg-surface-raised text-xs font-semibold text-ink-secondary">
                <th className="px-4 py-3">Envío / Fecha</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Cliente / Moto</th>
                <th className="px-4 py-3">Recorrido</th>
                <th className="px-4 py-3 text-right">Precio</th>
                <th className="px-4 py-3 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {res.data.items.map((item) => {
                const tieneIncidencia =
                  item.estado === 'no_entregado' ||
                  item.pinBloqueado ||
                  item.tieneReembolsoFallido ||
                  item.tieneTareaFallida;

                return (
                  <tr key={item.id} className="hover:bg-surface-raised/60">
                    <td className="px-4 py-3 align-top">
                      <p className="font-mono text-xs font-semibold text-ink-primary">
                        {item.id.slice(0, 8)}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-secondary">
                        {formatDateTimeAr(item.creadoEn)}
                      </p>
                      {item.ciudadCodigo && (
                        <p className="mt-0.5 text-xs font-semibold text-ink-secondary" title={item.ciudadNombre ?? undefined}>
                          {item.ciudadCodigo}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-col items-start gap-1.5">
                        <EstadoEnvioBadge estado={item.estado} />
                        {tieneIncidencia && (
                          <div className="flex flex-wrap gap-1">
                            {item.pinBloqueado && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-status-error/15 px-2 py-0.5 text-[11px] font-semibold text-status-error">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                PIN bloqueado
                              </span>
                            )}
                            {item.tieneReembolsoFallido && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-status-error/15 px-2 py-0.5 text-[11px] font-semibold text-status-error">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                Reembolso fallido
                              </span>
                            )}
                            {item.tieneTareaFallida && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-status-warning/30 px-2 py-0.5 text-[11px] font-semibold text-on-status-warning">
                                Tarea fallida
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-ink-primary">
                        {item.comercioNombre ?? item.clienteNombre}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {item.tipoCliente === 'comercio' ? 'Comercio' : 'Particular'} · Moto:{' '}
                        {item.motociclistaNombre ?? 'Sin asignar'}
                      </p>
                    </td>

                    <td className="max-w-[260px] px-4 py-3 align-top">
                      <p className="truncate text-ink-primary" title={item.origenDireccion}>
                        De: {item.origenDireccion}
                      </p>
                      <p
                        className="mt-0.5 truncate text-xs text-ink-secondary"
                        title={item.destinoDireccion}
                      >
                        A: {item.destinoDireccion} ({item.destinatarioNombre})
                      </p>
                    </td>

                    <td className="px-4 py-3 text-right align-top font-semibold text-ink-primary">
                      {formatArsFromCents(item.precioCentavos)}
                      {item.enFranjaCritica && (
                        <span className="mt-1 block text-[11px] font-semibold text-on-status-warning">
                          Franja crítica
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right align-top">
                      <Link
                        href={`/admin/envios/${item.id}`}
                        className="inline-flex min-h-[48px] items-center rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-xs font-semibold text-ink-primary hover:bg-surface-base"
                      >
                        Ver detalle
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
