import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  Package,
  RefreshCcw,
  Settings,
  Wallet,
} from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { listarCiudadesAdmin, obtenerResumenOperativoAdmin } from '@/modules/admin/queries';
import { obtenerEstadoCuenta } from '@/modules/cuentas/queries';
import { MARCA } from '@/lib/marca';

export const dynamic = 'force-dynamic';

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ciudad?: string }>;
}) {
  const sp = await searchParams;
  const [estado, ciudadesRes] = await Promise.all([obtenerEstadoCuenta(), listarCiudadesAdmin()]);
  const ciudades = ciudadesRes.ok ? ciudadesRes.data : [];
  const ciudadFiltro = ciudades.find((c) => c.id === sp.ciudad) ?? null;
  const resumenRes = await obtenerResumenOperativoAdmin({ ciudadId: ciudadFiltro?.id ?? null });
  const qCiudad = ciudadFiltro ? `&ciudad=${ciudadFiltro.id}` : '';

  if (!estado.autenticado || !estado.perfil) return null;

  const resumen = resumenRes.ok ? resumenRes.data : null;

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-ink-primary">
            Resumen operativo
          </h1>
          <p className="mt-1 text-base text-ink-secondary">
            Estado en tiempo real de {MARCA}{' '}
            {ciudadFiltro ? `en ${ciudadFiltro.nombre}` : 'en todas las ciudades'}.
          </p>
        </div>

        <Link
          href={`/admin/envios?soloIncidencias=1${qCiudad}`}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-action-primary px-4 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Ver incidencias</span>
        </Link>
      </header>

      {ciudades.length > 1 && (
        <form method="get" action="/admin" className="flex flex-wrap items-end gap-2">
          <div className="flex min-w-[200px] flex-col gap-1">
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
          <button
            type="submit"
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-4 text-sm font-semibold text-ink-primary hover:bg-surface-raised"
          >
            Ver
          </button>
        </form>
      )}

      {!resumenRes.ok && <ErrorBanner message={resumenRes.error.message} />}

      {resumen && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-secondary">Envíos activos</p>
                <Package className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              </div>
              <p className="mt-2 text-[32px] font-bold leading-none text-ink-primary">
                {resumen.enviosActivos}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-ink-secondary">
                <div className="flex justify-between">
                  <dt>Pend. pago:</dt>
                  <dd className="font-semibold text-ink-primary">{resumen.enviosPendientePago}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Buscando:</dt>
                  <dd className="font-semibold text-ink-primary">{resumen.enviosBuscando}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Aceptados:</dt>
                  <dd className="font-semibold text-ink-primary">{resumen.enviosAceptado}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Retirados:</dt>
                  <dd className="font-semibold text-ink-primary">{resumen.enviosRetirado}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-secondary">No entregados</p>
                <AlertTriangle className="h-4 w-4 text-status-error" aria-hidden="true" />
              </div>
              <p
                className={`mt-2 text-[32px] font-bold leading-none ${
                  resumen.enviosNoEntregado > 0 ? 'text-status-error' : 'text-ink-primary'
                }`}
              >
                {resumen.enviosNoEntregado}
              </p>
              <p className="mt-2 text-xs text-ink-secondary">
                Envíos finalizados con entrega fallida.
              </p>
              <Link
                href={`/admin/envios?estado=no_entregado${qCiudad}`}
                className="mt-3 inline-flex min-h-[48px] items-center gap-1.5 text-sm font-semibold text-ink-primary underline-offset-4 hover:underline"
              >
                <span>Revisar no entregados</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  Motociclistas{ciudadFiltro ? ' (todas las ciudades)' : ''}
                </p>
                <Bike className="h-4 w-4 text-status-success" aria-hidden="true" />
              </div>
              <div className="mt-2 flex items-baseline gap-4">
                <div>
                  <p className="text-[32px] font-bold leading-none text-status-success">
                    {resumen.motociclistasDisponibles}
                  </p>
                  <p className="mt-1 text-xs text-ink-secondary">Disponibles</p>
                </div>
                <div className="border-l border-border-hairline pl-4">
                  <p
                    className={`text-[32px] font-bold leading-none ${
                      resumen.motociclistasSuspendidos > 0
                        ? 'text-status-error'
                        : 'text-ink-primary'
                    }`}
                  >
                    {resumen.motociclistasSuspendidos}
                  </p>
                  <p className="mt-1 text-xs text-ink-secondary">Suspendidos</p>
                </div>
              </div>
              <Link
                href="/admin/motociclistas?filtro=suspendidos"
                className="mt-3 inline-flex min-h-[48px] items-center gap-1.5 text-sm font-semibold text-ink-primary underline-offset-4 hover:underline"
              >
                <span>Ver suspendidos</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  Reembolsos y tareas fallidas
                </p>
                <RefreshCcw className="h-4 w-4 text-status-error" aria-hidden="true" />
              </div>
              <div className="mt-2 flex items-baseline gap-4">
                <div>
                  <p
                    className={`text-[32px] font-bold leading-none ${
                      resumen.reembolsosFallidos > 0 ? 'text-status-error' : 'text-ink-primary'
                    }`}
                  >
                    {resumen.reembolsosFallidos}
                  </p>
                  <p className="mt-1 text-xs text-ink-secondary">Reembolsos</p>
                </div>
                <div className="border-l border-border-hairline pl-4">
                  <p
                    className={`text-[32px] font-bold leading-none ${
                      resumen.tareasSalientesFallidas > 0
                        ? 'text-status-error'
                        : 'text-ink-primary'
                    }`}
                  >
                    {resumen.tareasSalientesFallidas}
                  </p>
                  <p className="mt-1 text-xs text-ink-secondary">Tareas</p>
                </div>
              </div>
              <Link
                href="/admin/liquidaciones?tab=reembolsos&estadoReembolso=fallido"
                className="mt-3 inline-flex min-h-[48px] items-center gap-1.5 text-sm font-semibold text-ink-primary underline-offset-4 hover:underline"
              >
                <span>Gestionar reembolsos</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <section aria-labelledby="accesos-directos-heading" className="flex flex-col gap-3">
            <h2 id="accesos-directos-heading" className="text-xl font-bold text-ink-primary">
              Accesos rápidos
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Link
                href={`/admin/envios?soloIncidencias=1${qCiudad}`}
                className="flex min-h-[48px] items-center justify-between rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-3 text-sm font-semibold text-ink-primary transition-colors hover:bg-surface-base"
              >
                <span className="flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-status-error" aria-hidden="true" />
                  Envíos con incidencias
                </span>
                <ArrowRight className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              </Link>

              <Link
                href="/admin/motociclistas?filtro=con_envio_activo"
                className="flex min-h-[48px] items-center justify-between rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-3 text-sm font-semibold text-ink-primary transition-colors hover:bg-surface-base"
              >
                <span className="flex items-center gap-2.5">
                  <Bike className="h-4 w-4 text-ink-primary" aria-hidden="true" />
                  Motos en reparto
                </span>
                <ArrowRight className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              </Link>

              <Link
                href="/admin/liquidaciones"
                className="flex min-h-[48px] items-center justify-between rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-3 text-sm font-semibold text-ink-primary transition-colors hover:bg-surface-base"
              >
                <span className="flex items-center gap-2.5">
                  <Wallet className="h-4 w-4 text-status-success" aria-hidden="true" />
                  Liquidaciones y ajustes
                </span>
                <ArrowRight className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              </Link>

              <Link
                href="/admin/configuracion"
                className="flex min-h-[48px] items-center justify-between rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-3 text-sm font-semibold text-ink-primary transition-colors hover:bg-surface-base"
              >
                <span className="flex items-center gap-2.5">
                  <Settings className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
                  Tarifas y zona de servicio
                </span>
                <ArrowRight className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
