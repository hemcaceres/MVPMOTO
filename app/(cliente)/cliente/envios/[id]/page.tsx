import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { CoatiIllustration } from '@/components/coati-illustration';
import { MapaEnvioDynamic } from '@/components/mapa-envio-dynamic';
import { formatArsFromCents } from '@/lib/format';
import { obtenerEnvioClientePorId } from '@/modules/envios/queries';
import type { EstadoEnvio } from '@/modules/envios/types';
import { TiempoTranscurrido } from './tiempo-transcurrido';

export const dynamic = 'force-dynamic';

const ESTADO_BADGE: Record<EstadoEnvio, { label: string; className: string }> = {
  pendiente_pago: {
    label: 'Pendiente de pago',
    className: 'bg-surface-raised text-ink-secondary border border-border-hairline',
  },
  buscando: {
    label: 'Buscando',
    className: 'bg-surface-raised text-ink-primary border border-border-hairline',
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
    className: 'bg-brand-selva text-white',
  },
  cancelado: {
    label: 'Cancelado',
    className: 'bg-surface-raised text-ink-secondary border border-border-hairline',
  },
  no_entregado: {
    label: 'No entregado',
    className: 'bg-surface-raised text-ink-secondary border border-border-hairline',
  },
};

export default async function ClienteEnvioSeguimientoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const envio = await obtenerEnvioClientePorId(id);

  if (!envio) {
    notFound();
  }

  const badge = ESTADO_BADGE[envio.estado];
  const origen =
    typeof envio.origenLat === 'number' && typeof envio.origenLng === 'number'
      ? { lat: envio.origenLat, lng: envio.origenLng }
      : null;
  const destino =
    typeof envio.destinoLat === 'number' && typeof envio.destinoLng === 'number'
      ? { lat: envio.destinoLat, lng: envio.destinoLng }
      : null;

  return (
    <div className="-mx-4 -mt-5 flex min-h-[calc(100dvh-4.5rem)] flex-col">
      <div className="relative h-[240px] w-full shrink-0">
        <MapaEnvioDynamic
          origen={origen}
          destino={destino}
          rutaGeojson={envio.rutaGeojson ?? null}
          className="h-full w-full"
          ariaLabel="Mapa del envío"
        />
      </div>

      <section className="relative z-10 -mt-5 flex flex-1 flex-col gap-4 rounded-t-[20px] border-t border-border-hairline bg-surface-base px-4 pt-3 pb-6 shadow-[0_-8px_24px_rgba(18,26,20,0.12)]">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-border-hairline" aria-hidden="true" />

        <div className="flex items-center justify-between gap-2">
          <Link
            href="/cliente/envios"
            aria-label="Volver a Mis envíos"
            className="flex h-[48px] items-center gap-1.5 rounded-[12px] bg-surface-raised px-3 text-sm font-semibold text-ink-primary"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Mis envíos</span>
          </Link>

          <div className="flex items-center gap-2">
            <TiempoTranscurrido desdeIso={envio.buscandoDesde ?? envio.creadoEn} />
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}>
              {badge.label}
            </span>
          </div>
        </div>

        {envio.estado === 'buscando' && (
          <div className="flex items-center gap-3 rounded-[12px] bg-surface-raised p-3">
            <CoatiIllustration
              className="h-16 w-20 shrink-0"
              label="Coatí buscando moto cerca"
            />
            <div>
              <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                Buscando moto cerca…
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Te avisamos ni bien un motociclista tome tu pedido.
              </p>
            </div>
          </div>
        )}

        {envio.estado === 'aceptado' && (
          <div className="flex items-center gap-3 rounded-[12px] bg-surface-raised p-3">
            <CoatiIllustration
              className="h-16 w-20 shrink-0"
              label="Motociclista en camino al origen"
            />
            <div>
              <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                {envio.motociclistaNombre
                  ? `${envio.motociclistaNombre} va para el origen`
                  : 'Motociclista asignado'}
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                {envio.motociclistaNombre
                  ? `${envio.motociclistaNombre} aceptó tu envío y está yendo a retirarlo.`
                  : 'Un motociclista aceptó tu envío y está yendo a retirarlo.'}
              </p>
            </div>
          </div>
        )}

        {envio.pinVisible && (
          <div className="flex flex-col items-center rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-4 text-center">
            <p className="text-sm font-semibold text-ink-primary">
              Dale este PIN a quien recibe:
            </p>
            <p
              className="mt-2 font-mono text-[40px] font-bold leading-none tracking-[0.3em] text-ink-primary"
              aria-label={`PIN de entrega: ${envio.pinVisible.split('').join(' ')}`}
            >
              {envio.pinVisible}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2 rounded-[12px] border border-border-hairline p-4 text-sm">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-ink-secondary">Origen</span>
            <span className="font-semibold text-ink-primary">{envio.origenDireccion}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-ink-secondary">Destino</span>
            <span className="font-semibold text-ink-primary">{envio.destinoDireccion}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-border-hairline pt-2 text-xs text-ink-secondary">
            <span>
              {envio.descripcionPaquete} · Para {envio.destinatarioNombre} (
              {envio.destinatarioTelefono})
            </span>
            <span>{(envio.distanciaM / 1000).toFixed(1)} km</span>
          </div>
          <div className="flex items-baseline justify-between border-t border-border-hairline pt-2">
            <span className="font-semibold text-ink-secondary">Total</span>
            <span className="text-[20px] font-bold text-ink-primary">
              {formatArsFromCents(envio.precioCentavos)}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
