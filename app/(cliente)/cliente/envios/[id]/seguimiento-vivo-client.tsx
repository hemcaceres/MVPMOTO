'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Phone, WifiOff } from 'lucide-react';
import { CoatiIllustration } from '@/components/coati-illustration';
import { MapaEnvioDynamic } from '@/components/mapa-envio-dynamic';
import { formatArsFromCents, formatTimeAr, sanitizeTelHref } from '@/lib/format';
import { createClient } from '@/lib/supabase/client';
import { obtenerSeguimientoVivoClienteAction } from '@/modules/envios/actions';
import type { EnvioClienteResumen, EstadoEnvio, LatLng } from '@/modules/envios/types';
import { TiempoTranscurrido } from './tiempo-transcurrido';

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
    className: 'bg-[#1E5631] text-white',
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

export function SeguimientoVivoClient({
  initialEnvio,
}: {
  initialEnvio: EnvioClienteResumen;
}) {
  const [estado, setEstado] = useState<EstadoEnvio>(initialEnvio.estado);
  const [motociclistaNombre, setMotociclistaNombre] = useState<string | null>(
    initialEnvio.motociclistaNombre ?? null
  );
  const [motociclistaId, setMotociclistaId] = useState<string | null>(
    initialEnvio.motociclistaId ?? null
  );
  const [motociclistaTelefono, setMotociclistaTelefono] = useState<string | null>(
    initialEnvio.motociclistaTelefono ?? null
  );
  const [motoPos, setMotoPos] = useState<LatLng | null>(() => {
    if (
      (initialEnvio.estado === 'aceptado' || initialEnvio.estado === 'retirado') &&
      typeof initialEnvio.motociclistaLat === 'number' &&
      typeof initialEnvio.motociclistaLng === 'number'
    ) {
      return { lat: initialEnvio.motociclistaLat, lng: initialEnvio.motociclistaLng };
    }
    return null;
  });
  const [finalizadoEn, setFinalizadoEn] = useState<string | null>(
    initialEnvio.finalizadoEn ?? null
  );
  const [sinConexion, setSinConexion] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const esSeguimientoActivo =
    estado === 'pendiente_pago' ||
    estado === 'buscando' ||
    estado === 'aceptado' ||
    estado === 'retirado';
  const esEnCursoConMoto = estado === 'aceptado' || estado === 'retirado';

  const refrescarSeguimiento = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSinConexion(true);
      return;
    }

    try {
      const res = await obtenerSeguimientoVivoClienteAction(initialEnvio.id);
      if (!res.ok) {
        if (res.error.code === 'RPC_ERROR') {
          setSinConexion(true);
        }
        return;
      }

      setSinConexion(false);
      const seg = res.data;
      setEstado(seg.estado);
      setMotociclistaNombre(seg.motociclistaNombre);
      setMotociclistaId(seg.motociclistaId);
      setMotociclistaTelefono(seg.motociclistaTelefono);
      setFinalizadoEn(seg.finalizadoEn);

      if (
        (seg.estado === 'aceptado' || seg.estado === 'retirado') &&
        typeof seg.motociclistaLat === 'number' &&
        typeof seg.motociclistaLng === 'number'
      ) {
        setMotoPos({ lat: seg.motociclistaLat, lng: seg.motociclistaLng });
      } else if (
        seg.estado === 'entregado' ||
        seg.estado === 'no_entregado' ||
        seg.estado === 'cancelado'
      ) {
        setMotoPos(null);
      }
    } catch {
      setSinConexion(true);
    }
  }, [initialEnvio.id]);

  // Conectividad online/offline
  useEffect(() => {
    const handleOffline = () => setSinConexion(true);
    const handleOnline = () => {
      setSinConexion(false);
      if (esSeguimientoActivo) {
        void refrescarSeguimiento();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [esSeguimientoActivo, refrescarSeguimiento]);

  // Realtime sobre public.envios + respaldo <= 15 s + visibilitychange
  useEffect(() => {
    if (!esSeguimientoActivo) {
      return;
    }

    const supabase = createClient();
    const enviosChannel = supabase
      .channel(`cliente-envio-${initialEnvio.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'envios',
          filter: `id=eq.${initialEnvio.id}`,
        },
        (payload) => {
          const updated = payload.new as {
            estado?: EstadoEnvio;
            finalizado_en?: string | null;
          } | null;
          if (updated?.estado) {
            setEstado(updated.estado);
            if (
              updated.estado === 'entregado' ||
              updated.estado === 'no_entregado' ||
              updated.estado === 'cancelado'
            ) {
              setMotoPos(null);
            }
          }
          if (typeof updated?.finalizado_en === 'string') {
            setFinalizadoEn(updated.finalizado_en);
          }
          void refrescarSeguimiento();
        }
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setSinConexion(true);
        } else if (status === 'SUBSCRIBED') {
          setSinConexion(false);
        }
      });

    const pollInterval = window.setInterval(() => {
      void refrescarSeguimiento();
    }, 12000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refrescarSeguimiento();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleVisibility);
      void supabase.removeChannel(enviosChannel);
    };
  }, [esSeguimientoActivo, initialEnvio.id, refrescarSeguimiento]);

  // Realtime sobre public.ubicaciones únicamente cuando está aceptado o retirado
  useEffect(() => {
    if (!esEnCursoConMoto || !motociclistaId) {
      return;
    }

    const supabase = createClient();
    const ubicacionChannel = supabase
      .channel(`cliente-ubicacion-${initialEnvio.id}-${motociclistaId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ubicaciones',
          filter: `motociclista_id=eq.${motociclistaId}`,
        },
        (payload) => {
          const row = payload.new as { lat?: number; lng?: number } | null;
          if (
            row &&
            typeof row.lat === 'number' &&
            Number.isFinite(row.lat) &&
            typeof row.lng === 'number' &&
            Number.isFinite(row.lng)
          ) {
            setMotoPos({ lat: row.lat, lng: row.lng });
          } else {
            void refrescarSeguimiento();
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(ubicacionChannel);
    };
  }, [esEnCursoConMoto, initialEnvio.id, motociclistaId, refrescarSeguimiento]);

  const badge = ESTADO_BADGE[estado];
  const origen =
    typeof initialEnvio.origenLat === 'number' && typeof initialEnvio.origenLng === 'number'
      ? { lat: initialEnvio.origenLat, lng: initialEnvio.origenLng }
      : null;
  const destino =
    typeof initialEnvio.destinoLat === 'number' && typeof initialEnvio.destinoLng === 'number'
      ? { lat: initialEnvio.destinoLat, lng: initialEnvio.destinoLng }
      : null;

  const nombreMoto = motociclistaNombre?.trim() || 'El motociclista';
  const telHref = esEnCursoConMoto ? sanitizeTelHref(motociclistaTelefono) : null;
  const mostrarPin = Boolean(initialEnvio.pinVisible && esSeguimientoActivo);
  const horaFinal = finalizadoEn ? formatTimeAr(finalizadoEn) : formatTimeAr(new Date());

  return (
    <div className="-mx-4 -mt-5 flex min-h-[calc(100dvh-4.5rem)] flex-col">
      {sinConexion && (
        <div
          role="status"
          aria-live="polite"
          className="relative z-20 flex items-center justify-center gap-2 bg-ink-primary px-4 py-2 text-xs font-semibold text-on-action-primary"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sin conexión. Reintentando…</span>
        </div>
      )}

      <div className="relative h-[240px] w-full shrink-0">
        <MapaEnvioDynamic
          origen={origen}
          destino={destino}
          moto={esEnCursoConMoto ? motoPos : null}
          rutaGeojson={initialEnvio.rutaGeojson ?? null}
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
            className="flex min-h-[48px] items-center gap-1.5 rounded-[12px] bg-surface-raised px-3 text-sm font-semibold text-ink-primary"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Mis envíos</span>
          </Link>

          <div className="flex items-center gap-2">
            <TiempoTranscurrido
              desdeIso={initialEnvio.buscandoDesde ?? initialEnvio.creadoEn}
              hastaIso={!esSeguimientoActivo ? (finalizadoEn ?? new Date().toISOString()) : null}
            />
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}>
              {badge.label}
            </span>
          </div>
        </div>

        <div aria-live="polite" className="flex flex-col gap-4">
          {estado === 'buscando' && (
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

          {estado === 'aceptado' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3 rounded-[12px] bg-surface-raised p-3">
                <CoatiIllustration
                  className="h-16 w-20 shrink-0"
                  label="Motociclista en camino al origen"
                />
                <div>
                  <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                    {motociclistaNombre
                      ? `${motociclistaNombre} va para el origen`
                      : 'Motociclista asignado'}
                  </h1>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {motociclistaNombre
                      ? `${motociclistaNombre} aceptó tu envío y está yendo a retirarlo.`
                      : 'Un motociclista aceptó tu envío y está yendo a retirarlo.'}
                  </p>
                </div>
              </div>

              {telHref ? (
                <a
                  href={telHref}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-base font-semibold text-ink-primary transition-colors hover:bg-border-hairline/40"
                >
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Llamar a {nombreMoto}</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-sm font-semibold text-ink-disabled"
                >
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Sin teléfono cargado</span>
                </button>
              )}
            </div>
          )}

          {estado === 'retirado' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3 rounded-[12px] bg-surface-raised p-3">
                <CoatiIllustration
                  className="h-16 w-20 shrink-0"
                  label="Motociclista en camino al destino"
                />
                <div>
                  <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                    {motociclistaNombre
                      ? `${motociclistaNombre} va para el destino`
                      : 'En camino al destino'}
                  </h1>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {motociclistaNombre
                      ? `${motociclistaNombre} ya retiró el paquete y está yendo a entregarlo.`
                      : 'El motociclista ya retiró el paquete y está yendo a entregarlo.'}
                  </p>
                </div>
              </div>

              {telHref ? (
                <a
                  href={telHref}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-base font-semibold text-ink-primary transition-colors hover:bg-border-hairline/40"
                >
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Llamar a {nombreMoto}</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-sm font-semibold text-ink-disabled"
                >
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Sin teléfono cargado</span>
                </button>
              )}
            </div>
          )}

          {estado === 'entregado' && (
            <div className="flex flex-col items-center gap-3 rounded-[12px] bg-surface-raised p-4 text-center">
              <CoatiIllustration
                variant="celebrando"
                className="h-24 w-28"
                label="Coatí festejando entrega completada"
              />
              <div>
                <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                  Entregado a las {horaFinal}
                </h1>
                <p className="mt-1 text-sm text-ink-secondary">
                  Tu paquete ya fue entregado en destino.
                </p>
              </div>
              <Link
                href="/cliente"
                className="mt-1 flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
              >
                Listo
              </Link>
            </div>
          )}

          {estado === 'no_entregado' && (
            <div className="flex flex-col gap-3 rounded-[12px] bg-surface-raised p-4">
              <div>
                <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                  No se pudo entregar. {nombreMoto} vuelve con el paquete.
                </h1>
                <p className="mt-1 text-sm text-ink-secondary">
                  El motociclista está regresando al origen para devolverte el paquete.
                </p>
              </div>
              <Link
                href="/cliente"
                className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
              >
                Listo
              </Link>
            </div>
          )}
        </div>

        {mostrarPin && initialEnvio.pinVisible && (
          <div className="flex flex-col items-center rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-4 text-center">
            <p className="text-sm font-semibold text-ink-primary">
              Dale este PIN a quien recibe:
            </p>
            <p
              className="mt-2 font-mono text-[40px] font-bold leading-none tracking-[0.3em] text-ink-primary"
              aria-label={`PIN de entrega: ${initialEnvio.pinVisible.split('').join(' ')}`}
            >
              {initialEnvio.pinVisible}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2 rounded-[12px] border border-border-hairline p-4 text-sm">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-ink-secondary">Origen</span>
            <span className="font-semibold text-ink-primary">{initialEnvio.origenDireccion}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-ink-secondary">Destino</span>
            <span className="font-semibold text-ink-primary">{initialEnvio.destinoDireccion}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-border-hairline pt-2 text-xs text-ink-secondary">
            <span>
              {initialEnvio.descripcionPaquete} · Para {initialEnvio.destinatarioNombre} (
              {initialEnvio.destinatarioTelefono})
            </span>
            <span>{(initialEnvio.distanciaM / 1000).toFixed(1)} km</span>
          </div>
          <div className="flex items-baseline justify-between border-t border-border-hairline pt-2">
            <span className="font-semibold text-ink-secondary">Total</span>
            <span className="text-[20px] font-bold text-ink-primary">
              {formatArsFromCents(initialEnvio.precioCentavos)}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
