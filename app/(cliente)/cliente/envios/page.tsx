import Link from 'next/link';
import { FileText, MapPin, Navigation } from 'lucide-react';
import { CoatiIllustration } from '@/components/coati-illustration';
import { ErrorBanner } from '@/components/error-banner';
import { EnvioCalificacionAcciones } from '@/components/calificaciones/envio-calificacion-acciones';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import { obtenerCalificacionesCliente } from '@/modules/calificaciones/queries';
import {
  puedeCalificarEnvio,
  type CalificacionClienteItem,
} from '@/modules/calificaciones/types';
import { obtenerHistorialCliente } from '@/modules/liquidacion/queries';
import type { EstadoEnvioLiquidacion } from '@/modules/liquidacion/types';

export const dynamic = 'force-dynamic';

const ESTADO_BADGE: Record<
  EstadoEnvioLiquidacion,
  { label: string; className: string }
> = {
  pendiente_pago: {
    label: 'Pendiente de pago',
    className: 'border border-border-hairline bg-surface-base text-ink-secondary',
  },
  buscando: {
    label: 'Buscando',
    className: 'border border-border-hairline bg-surface-base text-ink-primary',
  },
  aceptado: {
    label: 'Aceptado',
    className: 'bg-action-primary text-on-action-primary',
  },
  retirado: {
    label: 'Retirado',
    className: 'bg-action-primary text-on-action-primary',
  },
  entregado: {
    label: 'Entregado',
    className: 'bg-status-success text-on-action-primary',
  },
  cancelado: {
    label: 'Cancelado',
    className: 'border border-border-hairline bg-surface-base text-ink-secondary',
  },
  no_entregado: {
    label: 'No entregado',
    className: 'border border-border-hairline bg-surface-base text-ink-secondary',
  },
};

export default async function ClienteEnviosPage() {
  const res = await obtenerHistorialCliente(50, 0);

  if (!res.ok) {
    return (
      <section className="flex flex-col gap-6">
        <header>
          <h1 className="text-[20px] font-bold text-ink-primary">Mis envíos</h1>
          <p className="text-sm text-ink-secondary">Historial y seguimiento de tus pedidos.</p>
        </header>
        <ErrorBanner message={res.error.message} />
        <Link
          href="/cliente"
          className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
        >
          Volver a Inicio
        </Link>
      </section>
    );
  }

  const envios = res.data.items;
  const envioIds = envios.map((e) => e.id);
  const calificaciones =
    envioIds.length > 0 ? await obtenerCalificacionesCliente(envioIds) : [];
  const calificacionesPorEnvio = new Map<string, CalificacionClienteItem>(
    calificaciones.map((c) => [c.envio_id, c])
  );

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Mis envíos</h1>
        <p className="text-sm text-ink-secondary">
          Tus envíos activos y finalizados confirmados.
        </p>
      </header>

      {envios.length === 0 ? (
        <div className="flex flex-col items-center rounded-[20px] border border-border-hairline bg-surface-raised px-4 py-8 text-center">
          <CoatiIllustration className="mb-4 h-28 w-36" label="Todavía no tenés envíos" />
          <p className="text-base font-semibold text-ink-primary">Todavía no hiciste envíos.</p>
          <p className="mt-1 text-sm text-ink-secondary">
            Cuando pidas una moto, vas a poder seguirla y ver tus comprobantes acá.
          </p>
          <Link
            href="/cliente"
            className="mt-5 flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
          >
            Pedir moto
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-3">
            {envios.map((envio) => {
              const badge = ESTADO_BADGE[envio.estado];
              const fechaMostrar = formatDateTimeAr(envio.finalizadoEn ?? envio.creadoEn);
              const esCanceladoConCargo =
                envio.estado === 'cancelado' && envio.importeCentavos > 0;
              const esCanceladoSinCargo =
                envio.estado === 'cancelado' && envio.importeCentavos === 0;

              return (
                <li
                  key={envio.id}
                  className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      {envio.enFranjaCritica && envio.recargoCentavos > 0 && (
                        <span className="rounded-full bg-status-warning px-2.5 py-0.5 text-xs font-semibold text-on-status-warning">
                          Recargo +{formatArsFromCents(envio.recargoCentavos)}
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-base font-bold text-ink-primary">
                        {esCanceladoSinCargo
                          ? 'Sin cargo'
                          : formatArsFromCents(envio.importeCentavos)}
                      </span>
                      {esCanceladoConCargo && (
                        <p className="text-[11px] text-ink-secondary">Cargo de cancelación</p>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-ink-secondary">{fechaMostrar} hs</p>

                  <div className="flex flex-col gap-1.5 text-sm">
                    <div className="flex items-start gap-2">
                      <MapPin
                        className="mt-0.5 h-4 w-4 shrink-0 text-brand-selva"
                        aria-hidden="true"
                      />
                      <span className="text-ink-secondary">
                        <strong className="font-semibold text-ink-primary">Origen:</strong>{' '}
                        {envio.origenDireccion}
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Navigation
                        className="mt-0.5 h-4 w-4 shrink-0 text-brand-tierra"
                        aria-hidden="true"
                      />
                      <span className="text-ink-secondary">
                        <strong className="font-semibold text-ink-primary">Destino:</strong>{' '}
                        {envio.destinoDireccion}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-ink-secondary">
                    {envio.descripcionPaquete} · Para {envio.destinatarioNombre}
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link
                      href={`/cliente/envios/${envio.id}`}
                      className="flex min-h-[48px] flex-1 items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
                    >
                      Ver detalle
                    </Link>
                    {envio.tieneComprobante && (
                      <Link
                        href={`/cliente/envios/${envio.id}/comprobante`}
                        className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-action-primary px-3 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90"
                      >
                        <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Comprobante</span>
                      </Link>
                    )}
                  </div>

                  <EnvioCalificacionAcciones
                    envioId={envio.id}
                    puedeCalificar={puedeCalificarEnvio({
                      estado: envio.estado,
                      finalizado_en: envio.finalizadoEn,
                    })}
                    calificacionInicial={calificacionesPorEnvio.get(envio.id) ?? null}
                  />
                </li>
              );
            })}
          </ul>

          <Link
            href="/cliente"
            className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
          >
            Pedir moto
          </Link>
        </div>
      )}
    </section>
  );
}
