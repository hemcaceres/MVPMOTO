import Link from 'next/link';
import { ArrowLeft, Phone } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr, sanitizeTelHref } from '@/lib/format';
import { obtenerDetalleMotociclistaAdmin } from '@/modules/admin/queries';
import { esFechaFutura, EstadoEnvioBadge } from '../../_components/admin-badges';
import { DniViewer } from './dni-viewer';
import { SuspensionMotociclistaForm } from './suspension-form';

export const dynamic = 'force-dynamic';

export default async function AdminMotociclistaDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const res = await obtenerDetalleMotociclistaAdmin(id);

  if (!res.ok) {
    return (
      <section className="flex flex-col gap-4">
        <Link
          href="/admin/motociclistas"
          className="inline-flex min-h-[48px] w-fit items-center gap-2 rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-sm font-semibold text-ink-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver a motociclistas</span>
        </Link>
        <ErrorBanner message={res.error.message} />
      </section>
    );
  }

  const moto = res.data;
  const telHref = sanitizeTelHref(moto.telefono);
  const tieneSuspensionTemporal = esFechaFutura(moto.suspendidoHasta);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/motociclistas"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-sm font-semibold text-ink-primary hover:bg-surface-base"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver a motociclistas</span>
        </Link>

        <div className="flex flex-wrap gap-2">
          {moto.suspendidoAdmin && (
            <span className="rounded-full bg-status-error px-3 py-1 text-xs font-semibold text-white">
              Suspendido por admin
            </span>
          )}
          {tieneSuspensionTemporal && moto.suspendidoHasta && (
            <span className="rounded-full bg-status-warning px-3 py-1 text-xs font-semibold text-on-status-warning">
              Suspensión temporal hasta {formatDateTimeAr(moto.suspendidoHasta)}
            </span>
          )}
          {!moto.suspendidoAdmin && !tieneSuspensionTemporal && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                moto.disponible
                  ? 'bg-status-success text-white'
                  : 'border border-border-hairline bg-surface-raised text-ink-secondary'
              }`}
            >
              {moto.disponible ? 'Disponible' : 'No disponible'}
            </span>
          )}
        </div>
      </div>

      <header>
        <h1 className="text-[28px] font-bold leading-tight text-ink-primary">{moto.nombre}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-4 text-sm text-ink-secondary">
          {telHref ? (
            <a
              href={telHref}
              className="inline-flex min-h-[48px] items-center gap-1.5 font-semibold text-brand-selva underline-offset-4 hover:underline"
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
              <span>{moto.telefono}</span>
            </a>
          ) : (
            <span>Sin teléfono registrado</span>
          )}
          <span>Cancelaciones recientes: {moto.cancelacionesRecientes}</span>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
            <h2 className="text-lg font-bold text-ink-primary">Documentación y cobros</h2>
            <p className="mt-1 text-xs text-ink-secondary">
              Datos privados en modo solo lectura. Toda consulta queda auditada.
            </p>
            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-[12px] border border-border-hairline bg-surface-base p-3">
                <dt className="text-xs font-semibold text-ink-secondary">DNI</dt>
                <dd className="mt-1 font-mono text-base font-bold text-ink-primary">
                  {moto.dniNumero ?? 'No cargado'}
                </dd>
              </div>
              <div className="rounded-[12px] border border-border-hairline bg-surface-base p-3">
                <dt className="text-xs font-semibold text-ink-secondary">CVU / CBU</dt>
                <dd className="mt-1 break-all font-mono text-sm font-bold text-ink-primary">
                  {moto.cvuCbu ?? 'No cargado'}
                </dd>
              </div>
              <div className="rounded-[12px] border border-border-hairline bg-surface-base p-3">
                <dt className="text-xs font-semibold text-ink-secondary">Saldo pendiente</dt>
                <dd className="mt-1 text-base font-bold text-status-success">
                  {formatArsFromCents(moto.saldoPendienteCentavos)}
                </dd>
              </div>
            </dl>

            <div className="mt-4">
              <DniViewer perfilId={moto.perfilId} tieneFoto={Boolean(moto.dniFotoPath)} />
            </div>
          </div>

          {moto.envioActivo && (
            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-ink-primary">Envío activo</h2>
                <EstadoEnvioBadge estado={moto.envioActivo.estado} />
              </div>
              <p className="mt-2 text-sm text-ink-primary">
                De: {moto.envioActivo.origenDireccion} → A: {moto.envioActivo.destinoDireccion}
              </p>
              <Link
                href={`/admin/envios/${moto.envioActivo.id}`}
                className="mt-3 inline-flex min-h-[48px] items-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-sm font-semibold text-ink-primary hover:bg-surface-raised"
              >
                Ver envío activo
              </Link>
            </div>
          )}

          <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
            <h2 className="text-lg font-bold text-ink-primary">
              Historial reciente ({moto.historialReciente.length})
            </h2>
            {moto.historialReciente.length === 0 ? (
              <p className="mt-2 text-sm text-ink-secondary">Sin viajes recientes.</p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {moto.historialReciente.map((h) => (
                  <li
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border-hairline bg-surface-base p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <EstadoEnvioBadge estado={h.estado} />
                        <span className="text-xs text-ink-secondary">
                          {formatDateTimeAr(h.creadoEn)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-ink-primary">
                        {h.origenDireccion} → {h.destinoDireccion}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-ink-primary">
                        {formatArsFromCents(h.gananciaMotociclistaCentavos)}
                      </span>
                      <Link
                        href={`/admin/envios/${h.id}`}
                        className="inline-flex min-h-[48px] items-center rounded-[12px] border border-border-hairline bg-surface-raised px-3 text-xs font-semibold text-ink-primary hover:bg-surface-base"
                      >
                        Ver
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <SuspensionMotociclistaForm
            perfilId={moto.perfilId}
            suspendidoAdmin={moto.suspendidoAdmin}
            tieneSuspensionTemporal={tieneSuspensionTemporal}
            envioActivo={
              moto.envioActivo
                ? { id: moto.envioActivo.id, estado: moto.envioActivo.estado }
                : null
            }
          />
        </div>
      </div>
    </section>
  );
}
