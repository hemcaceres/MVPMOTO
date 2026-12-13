import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CoatiLogo } from '@/components/coati-illustration';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import { obtenerComprobanteEnvio } from '@/modules/liquidacion/queries';
import type { EstadoEnvioLiquidacion } from '@/modules/liquidacion/types';
import { ComprobanteActions } from './comprobante-actions';
import { MARCA } from '@/lib/marca';

export const dynamic = 'force-dynamic';

const ESTADO_LABEL: Record<EstadoEnvioLiquidacion, string> = {
  pendiente_pago: 'Pendiente de pago',
  buscando: 'Buscando',
  aceptado: 'Aceptado',
  retirado: 'Retirado',
  entregado: 'Entregado',
  cancelado: 'Cancelado con cargo',
  no_entregado: 'No entregado',
};

export default async function ClienteEnvioComprobantePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const res = await obtenerComprobanteEnvio(id);

  if (!res.ok) {
    if (
      res.error.code === 'ENVIO_NO_ENCONTRADO' ||
      res.error.code === 'COMPROBANTE_NO_DISPONIBLE'
    ) {
      notFound();
    }

    return (
      <section className="flex flex-col gap-6">
        <ErrorBanner message={res.error.message} />
        <Link
          href="/cliente/envios"
          className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
        >
          Volver a Mis envíos
        </Link>
      </section>
    );
  }

  const c = res.data;
  const distanciaKm = (c.distanciaM / 1000).toFixed(1).replace('.', ',');
  const fechaOperacion = formatDateTimeAr(c.finalizadoEn ?? c.creadoEn);
  const fechaEmision = formatDateTimeAr(c.emitidoEn);

  return (
    <section className="flex flex-col gap-5 print:gap-4">
      <div
        role="note"
        className="rounded-[12px] border border-brand-ocre bg-status-warning/20 px-4 py-3 text-center"
      >
        <p className="text-sm font-bold text-ink-primary">
          {c.leyenda || 'Comprobante no fiscal — No válido como factura'}
        </p>
      </div>

      <article className="flex flex-col gap-5 rounded-[20px] border border-border-hairline bg-surface-base p-5 print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-3 border-b border-border-hairline pb-4">
          <div className="flex items-center gap-3">
            <CoatiLogo className="h-10 w-10 shrink-0" />
            <div>
              <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                {MARCA}
              </h1>
              <p className="text-xs text-ink-secondary">
                Comprobante N.º {c.numeroComprobante}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-border-hairline bg-surface-raised px-3 py-1 text-xs font-semibold text-ink-primary">
            {ESTADO_LABEL[c.estado]}
          </span>
        </header>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <p className="text-ink-secondary">Fecha de operación</p>
            <p className="font-semibold text-ink-primary">{fechaOperacion} hs</p>
          </div>
          <div>
            <p className="text-ink-secondary">Emitido</p>
            <p className="font-semibold text-ink-primary">{fechaEmision} hs</p>
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-[12px] bg-surface-raised p-3.5 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            Cliente
          </p>
          <p className="font-semibold text-ink-primary">{c.clienteNombre}</p>
          {c.comercio && (
            <div className="flex flex-col gap-0.5 border-t border-border-hairline pt-2 text-xs text-ink-secondary">
              <p className="font-semibold text-ink-primary">{c.comercio.nombreComercio}</p>
              <p>CUIT: {c.comercio.cuit}</p>
              <p>Condición IVA: {c.comercio.condicionIva}</p>
              <p>Domicilio: {c.comercio.direccion}</p>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2.5 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            Detalle del envío
          </p>
          <div>
            <p className="text-xs text-ink-secondary">Origen</p>
            <p className="font-medium text-ink-primary">{c.origenDireccion}</p>
          </div>
          <div>
            <p className="text-xs text-ink-secondary">Destino</p>
            <p className="font-medium text-ink-primary">{c.destinoDireccion}</p>
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-secondary">
            <span>Paquete: {c.descripcionPaquete}</span>
            <span>Recibe: {c.destinatarioNombre}</span>
            <span>Distancia: {distanciaKm} km</span>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-border-hairline pt-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            Importe imputado
          </p>

          {c.esCargoCancelacion ? (
            <div className="flex items-center justify-between text-ink-primary">
              <span>Cargo de cancelación (moto ya asignada)</span>
              <span className="font-semibold">
                {formatArsFromCents(c.cargoCancelacionCentavos)}
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-ink-primary">
                <span>Tarifa base del envío</span>
                <span className="font-semibold">
                  {formatArsFromCents(c.precioBaseCentavos)}
                </span>
              </div>
              {(c.recargoCentavos > 0 || c.enFranjaCritica) && (
                <div className="flex items-center justify-between text-ink-primary">
                  <span>Recargo franja crítica</span>
                  <span className="font-semibold">
                    {formatArsFromCents(c.recargoCentavos)}
                  </span>
                </div>
              )}
            </>
          )}

          <div className="mt-1 flex items-center justify-between border-t border-border-hairline pt-3">
            <span className="text-base font-bold text-ink-primary">Total</span>
            <span className="text-[28px] font-bold leading-none text-ink-primary">
              {formatArsFromCents(c.importeTotalCentavos)}
            </span>
          </div>
        </div>
      </article>

      <ComprobanteActions envioId={c.envioId} />
    </section>
  );
}
