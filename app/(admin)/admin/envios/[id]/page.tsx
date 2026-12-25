import Link from 'next/link';
import { ArrowLeft, Phone, ShieldAlert } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr, sanitizeTelHref } from '@/lib/format';
import { obtenerDetalleEnvioAdmin, obtenerDevolucionesMpPagosEnvio } from '@/modules/admin/queries';
import { EstadoEnvioBadge, EstadoReembolsoBadge } from '../../_components/admin-badges';
import { VolverAConsultarMpButton } from '../../_components/volver-a-consultar-mp';
import { ForzarEstadoForm } from './forzar-estado-form';

export const dynamic = 'force-dynamic';

export default async function AdminEnvioDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [res, devolucionesMp] = await Promise.all([
    obtenerDetalleEnvioAdmin(id),
    obtenerDevolucionesMpPagosEnvio(id),
  ]);

  if (!res.ok) {
    return (
      <section className="flex flex-col gap-4">
        <Link
          href="/admin/envios"
          className="inline-flex min-h-[48px] w-fit items-center gap-2 rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-sm font-semibold text-ink-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver a envíos</span>
        </Link>
        <ErrorBanner message={res.error.message} />
      </section>
    );
  }

  const { envio, pinEstado, eventos, ofertas, pagos, reembolsos, movimientos, tareasSalientes } =
    res.data;

  const clienteTelHref = sanitizeTelHref(envio.clienteTelefono);
  const destinatarioTelHref = sanitizeTelHref(envio.destinatarioTelefono);
  const motoTelHref = sanitizeTelHref(envio.motociclistaTelefono);

  const pagoPrincipal =
    pagos.find(
      (p) => p.estado === 'approved' && !p.esDuplicado && !p.esTardio && !p.esMontoDivergente
    ) ?? null;
  const tienePagoAprobado = Boolean(pagoPrincipal);
  const tieneReembolsoPrevio = pagoPrincipal
    ? reembolsos.some((r) => r.pagoId === pagoPrincipal.id)
    : false;

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/envios"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-sm font-semibold text-ink-primary hover:bg-surface-base"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver a envíos</span>
        </Link>

        <div className="flex items-center gap-2">
          <EstadoEnvioBadge estado={envio.estado} />
          {envio.enFranjaCritica && (
            <span className="rounded-full bg-status-warning px-2.5 py-0.5 text-xs font-semibold text-on-status-warning">
              Franja crítica
            </span>
          )}
        </div>
      </div>

      <header>
        <h1 className="text-[28px] font-bold leading-tight text-ink-primary">
          Envío <span className="font-mono text-2xl">{envio.id.slice(0, 8)}</span>
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          ID completo: <span className="font-mono">{envio.id}</span> · Creado el{' '}
          {formatDateTimeAr(envio.creadoEn)}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
            <h2 className="text-lg font-bold text-ink-primary">Recorrido y paquete</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-ink-secondary">Origen</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">{envio.origenDireccion}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-ink-secondary">Destino</dt>
                <dd className="mt-0.5 font-medium text-ink-primary">{envio.destinoDireccion}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-ink-secondary">Paquete</dt>
                <dd className="mt-0.5 text-ink-primary">{envio.descripcionPaquete}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-ink-secondary">Distancia y duración</dt>
                <dd className="mt-0.5 text-ink-primary">
                  {(envio.distanciaM / 1000).toFixed(2)} km · {Math.round(envio.duracionSeg / 60)}{' '}
                  min
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
            <h2 className="text-lg font-bold text-ink-primary">Contactos y teléfonos</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-[12px] border border-border-hairline bg-surface-base p-3">
                <p className="text-xs font-semibold text-ink-secondary">
                  Cliente ({envio.tipoCliente === 'comercio' ? 'Comercio' : 'Particular'})
                </p>
                <p className="mt-1 font-semibold text-ink-primary">
                  {envio.comercioNombre ?? envio.clienteNombre}
                </p>
                {clienteTelHref ? (
                  <a
                    href={clienteTelHref}
                    className="mt-2 inline-flex min-h-[48px] items-center gap-1.5 text-sm font-semibold text-brand-selva underline-offset-4 hover:underline"
                  >
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    <span>{envio.clienteTelefono}</span>
                  </a>
                ) : (
                  <p className="mt-2 text-xs text-ink-secondary">Sin teléfono registrado</p>
                )}
              </div>

              <div className="rounded-[12px] border border-border-hairline bg-surface-base p-3">
                <p className="text-xs font-semibold text-ink-secondary">Destinatario</p>
                <p className="mt-1 font-semibold text-ink-primary">{envio.destinatarioNombre}</p>
                {destinatarioTelHref ? (
                  <a
                    href={destinatarioTelHref}
                    className="mt-2 inline-flex min-h-[48px] items-center gap-1.5 text-sm font-semibold text-brand-selva underline-offset-4 hover:underline"
                  >
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    <span>{envio.destinatarioTelefono}</span>
                  </a>
                ) : (
                  <p className="mt-2 text-xs text-ink-secondary">Sin teléfono registrado</p>
                )}
              </div>

              <div className="rounded-[12px] border border-border-hairline bg-surface-base p-3">
                <p className="text-xs font-semibold text-ink-secondary">Motociclista</p>
                <p className="mt-1 font-semibold text-ink-primary">
                  {envio.motociclistaNombre ?? 'Sin asignar'}
                </p>
                {motoTelHref ? (
                  <a
                    href={motoTelHref}
                    className="mt-2 inline-flex min-h-[48px] items-center gap-1.5 text-sm font-semibold text-brand-selva underline-offset-4 hover:underline"
                  >
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    <span>{envio.motociclistaTelefono}</span>
                  </a>
                ) : (
                  <p className="mt-2 text-xs text-ink-secondary">
                    {envio.motociclistaId ? 'Sin teléfono' : 'Aún sin moto asignada'}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <h2 className="text-lg font-bold text-ink-primary">Desglose económico</h2>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Precio base</dt>
                  <dd className="font-medium text-ink-primary">
                    {formatArsFromCents(envio.precioBaseCentavos)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Recargo franja</dt>
                  <dd className="font-medium text-ink-primary">
                    {formatArsFromCents(envio.recargoCentavos)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-border-hairline pt-1.5 font-bold">
                  <dt className="text-ink-primary">Precio total</dt>
                  <dd className="text-ink-primary">{formatArsFromCents(envio.precioCentavos)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Comisión</dt>
                  <dd className="text-ink-primary">{formatArsFromCents(envio.comisionCentavos)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Ganancia motociclista</dt>
                  <dd className="font-semibold text-status-success">
                    {formatArsFromCents(envio.gananciaMotociclistaCentavos)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Cargo cancelación</dt>
                  <dd className="text-ink-primary">
                    {formatArsFromCents(envio.cargoCancelacionCentavos)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <h2 className="text-lg font-bold text-ink-primary">Estado del PIN</h2>
              <p className="mt-1 text-xs text-ink-secondary">
                Por seguridad, el secreto del PIN nunca se expone al panel.
              </p>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink-secondary">Intentos fallidos</dt>
                  <dd className="font-semibold text-ink-primary">
                    {pinEstado.intentosFallidos} / {pinEstado.maxIntentosPin}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-ink-secondary">Estado</dt>
                  <dd>
                    {pinEstado.pinBloqueado ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-status-error/15 px-2.5 py-0.5 text-xs font-semibold text-status-error">
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        PIN bloqueado
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-status-success/15 px-2.5 py-0.5 text-xs font-semibold text-status-success">
                        Activo
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
            <h2 className="text-lg font-bold text-ink-primary">Timeline de eventos</h2>
            {eventos.length === 0 ? (
              <p className="mt-2 text-sm text-ink-secondary">Sin eventos registrados.</p>
            ) : (
              <ol className="mt-3 space-y-2.5">
                {eventos.map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-[12px] border border-border-hairline bg-surface-base p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink-primary">
                        {ev.estadoAnterior ? `${ev.estadoAnterior} → ` : ''}
                        {ev.estadoNuevo}
                      </span>
                      <span className="text-xs text-ink-secondary">
                        {formatDateTimeAr(ev.creadoEn)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      Actor: {ev.actorRol ?? 'sistema'}
                      {ev.motivo ? ` · Motivo: ${ev.motivo}` : ''}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <ForzarEstadoForm
            envioId={envio.id}
            estadoActual={envio.estado}
            tipoCliente={envio.tipoCliente}
            precioCentavos={envio.precioCentavos}
            cargoCancelacionCentavos={envio.cargoCancelacionCentavos}
            tienePagoAprobado={tienePagoAprobado}
            tieneReembolsoPrevio={tieneReembolsoPrevio}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
          <h2 className="text-lg font-bold text-ink-primary">Ofertas ({ofertas.length})</h2>
          {ofertas.length === 0 ? (
            <p className="mt-2 text-sm text-ink-secondary">Sin ofertas generadas.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {ofertas.map((o) => (
                <li
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border-hairline bg-surface-base p-3"
                >
                  <div>
                    <p className="font-semibold text-ink-primary">{o.motociclistaNombre}</p>
                    <p className="text-xs text-ink-secondary">
                      Dist: {o.distanciaAlOrigenM} m · Radio: {o.radioAplicadoM} m
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="rounded-full border border-border-hairline bg-surface-raised px-2.5 py-0.5 text-xs font-semibold text-ink-primary">
                      {o.estado}
                    </span>
                    <p className="mt-1 text-xs text-ink-secondary">{formatDateTimeAr(o.creadoEn)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
          <h2 className="text-lg font-bold text-ink-primary">Pagos ({pagos.length})</h2>
          {pagos.length === 0 ? (
            <p className="mt-2 text-sm text-ink-secondary">Sin pagos registrados.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {pagos.map((pg) => (
                <li
                  key={pg.id}
                  className="rounded-[12px] border border-border-hairline bg-surface-base p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-ink-primary">
                      MP #{pg.mpPaymentId}
                    </span>
                    <span className="font-semibold text-ink-primary">
                      {formatArsFromCents(pg.montoCentavos)} ({pg.estado})
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-secondary">
                    {formatDateTimeAr(pg.creadoEn)}
                    {pg.estadoDetalle ? ` · ${pg.estadoDetalle}` : ''}
                    {pg.esTardio ? ' · Tardío' : ''}
                    {pg.esDuplicado ? ' · Duplicado' : ''}
                    {pg.esMontoDivergente ? ' · Monto divergente' : ''}
                  </p>
                  {devolucionesMp[pg.id]?.contracargoEn ? (
                    <p className="mt-1 text-xs font-semibold text-status-error">
                      Contracargo en Mercado Pago:{' '}
                      {formatArsFromCents(devolucionesMp[pg.id].montoDevueltoExternoCentavos)}
                    </p>
                  ) : (devolucionesMp[pg.id]?.montoDevueltoExternoCentavos ?? 0) > 0 ? (
                    <p className="mt-1 text-xs font-semibold text-status-error">
                      Devuelto por Mercado Pago:{' '}
                      {formatArsFromCents(devolucionesMp[pg.id].montoDevueltoExternoCentavos)}
                    </p>
                  ) : null}
                  {pg.estado === 'approved' && devolucionesMp[pg.id]?.mpOrderId ? (
                    <VolverAConsultarMpButton
                      mpOrderId={devolucionesMp[pg.id].mpOrderId as string}
                      envioId={envio.id}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
          <h2 className="text-lg font-bold text-ink-primary">Reembolsos ({reembolsos.length})</h2>
          {reembolsos.length === 0 ? (
            <p className="mt-2 text-sm text-ink-secondary">Sin reembolsos registrados.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {reembolsos.map((r) => (
                <li
                  key={r.id}
                  className="rounded-[12px] border border-border-hairline bg-surface-base p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-ink-primary">
                      {formatArsFromCents(r.montoCentavos)} · {r.motivo}
                    </span>
                    <EstadoReembolsoBadge estado={r.estado} />
                  </div>
                  <p className="mt-1 font-mono text-xs text-ink-secondary">
                    Idempotency: {r.idempotencyKey}
                  </p>
                  {r.errorDetalle && (
                    <p className="mt-1 text-xs font-medium text-status-error">{r.errorDetalle}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
          <h2 className="text-lg font-bold text-ink-primary">
            Movimientos ({movimientos.length}) y Tareas ({tareasSalientes.length})
          </h2>
          {movimientos.length === 0 && tareasSalientes.length === 0 ? (
            <p className="mt-2 text-sm text-ink-secondary">Sin movimientos ni tareas salientes.</p>
          ) : (
            <div className="mt-3 space-y-3 text-sm">
              {movimientos.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-[12px] border border-border-hairline bg-surface-base p-3"
                >
                  <div>
                    <p className="font-semibold text-ink-primary">
                      {m.tipo} ({m.sentido})
                    </p>
                    {m.nota && <p className="text-xs text-ink-secondary">{m.nota}</p>}
                  </div>
                  <span className="font-semibold text-ink-primary">
                    {formatArsFromCents(m.montoCentavos)}
                  </span>
                </div>
              ))}

              {tareasSalientes.map((ts) => (
                <div
                  key={ts.id}
                  className="rounded-[12px] border border-border-hairline bg-surface-base p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink-primary">
                      Tarea: {ts.tipo} ({ts.estado})
                    </span>
                    <span className="text-xs text-ink-secondary">
                      Intentos: {ts.intentos}/{ts.maxIntentos}
                    </span>
                  </div>
                  {ts.ultimoError && (
                    <p className="mt-1 text-xs font-medium text-status-error">{ts.ultimoError}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
