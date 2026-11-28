'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, MapPinOff, Navigation, WifiOff } from 'lucide-react';
import { MapaEnvioDynamic } from '@/components/mapa-envio-dynamic';
import { formatArsFromCents } from '@/lib/format';
import type { LatLng } from '@/lib/geo';
import { createClient } from '@/lib/supabase/client';
import {
  aceptarEnvioAction,
  actualizarDisponibilidadAction,
  obtenerOfertasCercanasAction,
  pasarOfertaAction,
  reportarUbicacionAction,
} from '@/modules/asignacion/actions';
import { formatearHoraSuspensionBsAs } from '@/modules/asignacion/errors';
import type {
  EnvioActivoMotociclista,
  EstadoMotociclista,
  OfertaCercana,
} from '@/modules/asignacion/types';

function formatearDistancia(metros: number): string {
  if (!Number.isFinite(metros) || metros < 0) return '0 m';
  if (metros < 1000) {
    return `${Math.round(metros)} m`;
  }
  return `${(metros / 1000).toFixed(1).replace('.', ',')} km`;
}

function obtenerPosicionActual(): Promise<{ lat: number; lng: number; rumbo: number | null }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('Sin geolocalización'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          rumbo:
            typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
              ? pos.coords.heading
              : null,
        });
      },
      (err) => reject(err),
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 5000,
      }
    );
  });
}

export function MotociclistaHomeClient({
  initialEstado,
  initialOfertas,
  initialEnvioActivo,
}: {
  initialEstado: EstadoMotociclista;
  initialOfertas: OfertaCercana[];
  initialEnvioActivo: EnvioActivoMotociclista | null;
}) {
  const router = useRouter();
  const [disponible, setDisponible] = useState(initialEstado.disponible);
  const [motoPos, setMotoPos] = useState<LatLng | null>(
    initialEstado.lat !== null && initialEstado.lng !== null
      ? { lat: initialEstado.lat, lng: initialEstado.lng }
      : null
  );
  const [ofertas, setOfertas] = useState<OfertaCercana[]>(initialOfertas);
  const envioActivo = initialEnvioActivo;
  const [ahoraMs] = useState(() => Date.now());
  const [sinUbicacion, setSinUbicacion] = useState(false);
  const [sinConexion, setSinConexion] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [avisoEstado, setAvisoEstado] = useState<string | null>(null);
  const [togglePending, setTogglePending] = useState(false);
  const [accionOfertaPending, setAccionOfertaPending] = useState(false);

  const motoPosRef = useRef<LatLng | null>(motoPos);
  useEffect(() => {
    motoPosRef.current = motoPos;
  }, [motoPos]);

  const suspendidoAdmin = initialEstado.suspendidoAdmin;
  const suspendidoTemporal =
    !suspendidoAdmin &&
    Boolean(
      initialEstado.suspendidoHasta &&
        new Date(initialEstado.suspendidoHasta).getTime() > ahoraMs
    );
  const estaSuspendido = suspendidoAdmin || suspendidoTemporal;
  const horaReconexion =
    suspendidoTemporal && initialEstado.suspendidoHasta
      ? formatearHoraSuspensionBsAs(initialEstado.suspendidoHasta)
      : '';
  const datosIncompletos = !initialEstado.datosPrivadosCompletos;

  const refrescarOfertas = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSinConexion(true);
      return;
    }

    try {
      const res = await obtenerOfertasCercanasAction();
      if (res.ok) {
        setSinConexion(false);
        setOfertas(res.data);
      } else if (res.error.code === 'RPC_ERROR') {
        setSinConexion(true);
      }
    } catch {
      setSinConexion(true);
    }
  }, []);

  const enviarHeartbeatUbicacion = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSinConexion(true);
      return;
    }

    let coords: { lat: number; lng: number; rumbo: number | null } | null = null;
    try {
      coords = await obtenerPosicionActual();
    } catch {
      if (motoPosRef.current) {
        coords = {
          lat: motoPosRef.current.lat,
          lng: motoPosRef.current.lng,
          rumbo: null,
        };
      }
    }

    if (!coords) {
      return;
    }

    try {
      const res = await reportarUbicacionAction({
        lat: coords.lat,
        lng: coords.lng,
        rumbo: coords.rumbo,
      });

      if (res.ok) {
        setSinConexion(false);
        setMotoPos({ lat: res.data.lat, lng: res.data.lng });
      } else if (res.error.code === 'RPC_ERROR') {
        setSinConexion(true);
      }
    } catch {
      setSinConexion(true);
    }
  }, []);

  // Conectividad online/offline
  useEffect(() => {
    const handleOffline = () => setSinConexion(true);
    const handleOnline = () => {
      setSinConexion(false);
      if (disponible || envioActivo) {
        void enviarHeartbeatUbicacion();
      }
      if (disponible && !envioActivo) {
        void refrescarOfertas();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [disponible, envioActivo, enviarHeartbeatUbicacion, refrescarOfertas]);

  // Heartbeat cada 12 s mientras está Disponible o con Envío activo
  useEffect(() => {
    if (!disponible && !envioActivo) {
      return;
    }

    const interval = window.setInterval(() => {
      void enviarHeartbeatUbicacion();
    }, 12000);

    return () => window.clearInterval(interval);
  }, [disponible, envioActivo, enviarHeartbeatUbicacion]);

  // Realtime sobre public.ofertas + refresco periódico 15 s + visibilitychange
  useEffect(() => {
    if (!disponible || envioActivo) {
      return;
    }

    const supabase = createClient();
    const channel = supabase
      .channel(`ofertas-moto-${initialEstado.perfilId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ofertas',
          filter: `motociclista_id=eq.${initialEstado.perfilId}`,
        },
        () => {
          void refrescarOfertas();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'ofertas',
          filter: `motociclista_id=eq.${initialEstado.perfilId}`,
        },
        (payload) => {
          const updated = payload.new as { estado?: string; envio_id?: string } | null;
          if (updated?.estado === 'tomada_por_otro') {
            setOfertas((prev) => {
              const estabaVisible = prev.some((o) => o.envioId === updated.envio_id);
              if (estabaVisible) {
                setAvisoEstado('Ya la tomó otro.');
              }
              return prev.filter((o) => o.envioId !== updated.envio_id);
            });
            void refrescarOfertas();
          } else if (updated?.estado === 'pendiente') {
            void refrescarOfertas();
          }
        }
      )
      .subscribe();

    const pollInterval = window.setInterval(() => {
      void refrescarOfertas();
    }, 15000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refrescarOfertas();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [disponible, envioActivo, initialEstado.perfilId, refrescarOfertas]);

  async function handleToggleDisponible() {
    if (togglePending || estaSuspendido || datosIncompletos) return;

    setAvisoEstado(null);

    if (disponible) {
      setTogglePending(true);
      try {
        const res = await actualizarDisponibilidadAction({ disponible: false });
        if (!res.ok) {
          setAvisoEstado(res.error.message);
          return;
        }
        setDisponible(false);
        setOfertas([]);
      } catch {
        setSinConexion(true);
      } finally {
        setTogglePending(false);
      }
      return;
    }

    // Solicitar geolocalización SOLO al tocar Disponible
    setTogglePending(true);
    try {
      const pos = await obtenerPosicionActual();
      setSinUbicacion(false);

      const res = await actualizarDisponibilidadAction({
        disponible: true,
        lat: pos.lat,
        lng: pos.lng,
        rumbo: pos.rumbo,
      });

      if (!res.ok) {
        setDisponible(false);
        setAvisoEstado(res.error.message);
        return;
      }

      setSinConexion(false);
      setDisponible(true);
      setMotoPos({
        lat: res.data.lat ?? pos.lat,
        lng: res.data.lng ?? pos.lng,
      });
      await refrescarOfertas();
    } catch {
      setDisponible(false);
      setSinUbicacion(true);
    } finally {
      setTogglePending(false);
    }
  }

  async function handleAceptarOferta(oferta: OfertaCercana) {
    if (accionOfertaPending) return;
    setAccionOfertaPending(true);
    setAvisoEstado(null);

    try {
      const res = await aceptarEnvioAction(oferta.envioId);
      if (!res.ok) {
        setAvisoEstado(res.error.message);
        setOfertas((prev) => prev.filter((item) => item.envioId !== oferta.envioId));
        await refrescarOfertas();
        return;
      }

      setOfertas([]);
      router.refresh();
    } catch {
      setSinConexion(true);
    } finally {
      setAccionOfertaPending(false);
    }
  }

  async function handlePasarOferta(oferta: OfertaCercana) {
    if (accionOfertaPending) return;
    setAccionOfertaPending(true);
    setAvisoEstado(null);

    try {
      const res = await pasarOfertaAction(oferta.envioId);
      if (!res.ok) {
        setAvisoEstado(res.error.message);
      }
      setOfertas((prev) => prev.filter((item) => item.envioId !== oferta.envioId));
      await refrescarOfertas();
    } catch {
      setSinConexion(true);
    } finally {
      setAccionOfertaPending(false);
    }
  }

  const ofertaActual = !envioActivo && disponible && ofertas.length > 0 ? ofertas[0] : null;

  // Vista puente de Envío aceptado (oculta pestañas inferiores y persiste tras recarga)
  if (envioActivo) {
    return (
      <div className="fixed inset-0 z-50 mx-auto flex w-full max-w-[480px] flex-col bg-surface-base">
        <style>{`nav[aria-label="Navegación principal"] { display: none !important; }`}</style>

        {sinConexion && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-center gap-2 bg-ink-primary px-4 py-2 text-xs font-semibold text-on-action-primary"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sin conexión. Reintentando…</span>
          </div>
        )}

        <div className="relative h-[220px] w-full shrink-0">
          <MapaEnvioDynamic
            origen={{ lat: envioActivo.origenLat, lng: envioActivo.origenLng }}
            destino={{ lat: envioActivo.destinoLat, lng: envioActivo.destinoLng }}
            moto={motoPos}
            rutaGeojson={envioActivo.rutaGeojson}
            className="h-full w-full"
            ariaLabel="Mapa del envío aceptado"
          />
        </div>

        <section className="relative z-10 -mt-5 flex flex-1 flex-col gap-4 overflow-y-auto rounded-t-[20px] border-t border-border-hairline bg-surface-base px-4 pt-3 pb-6 shadow-[0_-8px_24px_rgba(18,26,20,0.12)]">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-border-hairline" aria-hidden="true" />

          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-action-primary px-3 py-1 text-xs font-semibold text-on-action-primary">
              Aceptado
            </span>
            <Link
              href="/motociclista/cuenta"
              className="inline-flex min-h-[48px] items-center px-2 text-xs font-semibold text-ink-secondary underline-offset-4 hover:text-ink-primary hover:underline"
            >
              Cuenta / Salir
            </Link>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-ink-secondary">Tu ganancia</p>
              <p className="text-[32px] font-bold leading-[1.1] text-ink-primary">
                {formatArsFromCents(envioActivo.gananciaMotociclistaCentavos)}
              </p>
            </div>
            {envioActivo.recargoCentavos > 0 && (
              <span className="inline-flex items-center rounded-full bg-[#E8A317] px-3 py-1 text-xs font-bold text-[#121A14]">
                Plus +{formatArsFromCents(envioActivo.recargoCentavos)}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-sm">
            <div>
              <p className="text-xs text-ink-secondary">Origen</p>
              <p className="font-semibold text-ink-primary">{envioActivo.origenDireccion}</p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">Destino</p>
              <p className="font-semibold text-ink-primary">{envioActivo.destinoDireccion}</p>
            </div>
            <div className="border-t border-border-hairline pt-2">
              <p className="text-xs text-ink-secondary">Qué llevás</p>
              <p className="font-medium text-ink-primary">{envioActivo.descripcionPaquete}</p>
            </div>
          </div>

          <div className="rounded-[12px] border border-border-hairline bg-surface-base p-4 text-sm">
            <p className="font-semibold text-ink-primary">Dejá la app abierta mientras repartís.</p>
            <p className="mt-1 text-ink-secondary">
              El retiro del paquete y la entrega con PIN llegan en la próxima etapa.
            </p>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="-mx-4 -mt-5 relative flex h-[calc(100dvh-4.5rem)] flex-col overflow-hidden">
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

      <div className="relative flex-1">
        <MapaEnvioDynamic
          moto={motoPos}
          className="h-full w-full"
          ariaLabel="Mapa de disponibilidad en Puerto Iguazú"
        />
      </div>

      {/* Hoja inferior de disponibilidad */}
      <section
        aria-label="Estado de disponibilidad"
        className="relative z-10 -mt-5 flex flex-col gap-3 rounded-t-[20px] border-t border-border-hairline bg-surface-base px-4 pt-3 pb-4 shadow-[0_-8px_24px_rgba(18,26,20,0.12)]"
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-border-hairline" aria-hidden="true" />

        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
              Hola, {initialEstado.nombre}
            </h1>
            <p className="text-xs text-ink-secondary">
              {disponible ? 'Buscando ofertas cercanas' : 'Puerto Iguazú · Modo repartidor'}
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
              estaSuspendido
                ? 'bg-status-error/15 text-status-error'
                : disponible
                  ? 'bg-[#1E5631]/15 text-[#1E5631]'
                  : 'bg-surface-raised text-ink-secondary'
            }`}
          >
            {estaSuspendido
              ? 'Suspendido'
              : disponible
                ? 'Disponible'
                : sinUbicacion
                  ? 'Sin ubicación'
                  : 'No disponible'}
          </span>
        </div>

        {estaSuspendido && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-status-error/30 bg-status-error/10 p-3 text-sm text-ink-primary"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-status-error" aria-hidden="true" />
            <div>
              <p className="font-semibold text-status-error">
                {suspendidoAdmin ? 'Cuenta suspendida por administración' : 'Cuenta suspendida'}
              </p>
              <p className="mt-0.5 text-ink-primary">
                {suspendidoAdmin
                  ? 'Tu cuenta está suspendida por administración. Contactate con soporte para más información.'
                  : horaReconexion
                    ? `Podés volver a conectarte a las ${horaReconexion}.`
                    : 'Tu cuenta está suspendida temporalmente.'}
              </p>
            </div>
          </div>
        )}

        {datosIncompletos && !estaSuspendido && (
          <div
            role="alert"
            className="rounded-[12px] border border-border-hairline bg-surface-raised p-3 text-sm text-ink-primary"
          >
            Completá tus datos privados antes de conectarte.
          </div>
        )}

        {sinUbicacion && !estaSuspendido && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-status-error/30 bg-status-error/10 p-3 text-sm text-ink-primary"
          >
            <MapPinOff className="mt-0.5 h-5 w-5 shrink-0 text-status-error" aria-hidden="true" />
            <div>
              <p className="font-semibold text-status-error">Sin ubicación</p>
              <p className="mt-0.5 text-ink-primary">
                Necesitamos tu ubicación para mostrarte envíos cercanos. Habilitá el permiso de
                ubicación en tu navegador y volvé a intentarlo.
              </p>
            </div>
          </div>
        )}

        {avisoEstado && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-[12px] border border-border-hairline bg-surface-raised p-3 text-sm font-semibold text-ink-primary"
          >
            {avisoEstado}
          </div>
        )}

        <button
          type="button"
          role="switch"
          aria-checked={disponible}
          disabled={togglePending || estaSuspendido || datosIncompletos}
          onClick={() => void handleToggleDisponible()}
          className={`flex min-h-[56px] w-full items-center justify-between rounded-full px-5 py-3 text-base font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            disponible
              ? 'bg-[#1E5631] text-white'
              : 'bg-action-primary text-on-action-primary'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Navigation className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {togglePending
                ? 'Actualizando…'
                : disponible
                  ? 'Disponible'
                  : 'No disponible'}
            </span>
          </span>
          <span
            aria-hidden="true"
            className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${
              disponible ? 'justify-end bg-white/25' : 'justify-start bg-white/20'
            }`}
          >
            <span className="h-5 w-5 rounded-full bg-white shadow-sm" />
          </span>
        </button>
      </section>

      {/* Hoja de Oferta in-app */}
      {ofertaActual && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-oferta-motociclista"
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[480px] flex-col bg-surface-base"
        >
          <div className="relative h-[200px] w-full shrink-0">
            <MapaEnvioDynamic
              origen={{ lat: ofertaActual.origenLat, lng: ofertaActual.origenLng }}
              destino={{ lat: ofertaActual.destinoLat, lng: ofertaActual.destinoLng }}
              moto={motoPos}
              className="h-full w-full"
              ariaLabel="Mapa de la oferta cercana"
            />
          </div>

          <div className="relative z-10 -mt-5 flex flex-1 flex-col justify-between gap-4 overflow-y-auto rounded-t-[20px] border-t border-border-hairline bg-surface-base px-4 pt-3 pb-6 shadow-[0_-8px_24px_rgba(18,26,20,0.12)]">
            <div className="flex flex-col gap-4">
              <div className="mx-auto h-1.5 w-10 rounded-full bg-border-hairline" aria-hidden="true" />

              <div className="flex items-start justify-between gap-3">
                <div>
                  <p
                    id="titulo-oferta-motociclista"
                    className="text-xs font-semibold uppercase tracking-wide text-ink-secondary"
                  >
                    Nueva oferta
                  </p>
                  <p className="mt-1 text-[32px] font-bold leading-[1.1] text-ink-primary">
                    {formatArsFromCents(ofertaActual.gananciaMotociclistaCentavos)}
                  </p>
                </div>

                {ofertaActual.recargoCentavos > 0 && (
                  <span className="inline-flex items-center rounded-full bg-[#E8A317] px-3 py-1 text-xs font-bold text-[#121A14]">
                    Plus +{formatArsFromCents(ofertaActual.recargoCentavos)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-[12px] bg-surface-raised p-3">
                  <p className="text-xs text-ink-secondary">Al origen</p>
                  <p className="mt-0.5 text-[20px] font-bold text-ink-primary">
                    {formatearDistancia(ofertaActual.distanciaAlOrigenM)}
                  </p>
                </div>
                <div className="rounded-[12px] bg-surface-raised p-3">
                  <p className="text-xs text-ink-secondary">Del envío</p>
                  <p className="mt-0.5 text-[20px] font-bold text-ink-primary">
                    {formatearDistancia(ofertaActual.distanciaEnvioM)}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-sm">
                <div>
                  <p className="text-xs text-ink-secondary">Retiro (Origen)</p>
                  <p className="font-semibold text-ink-primary">{ofertaActual.origenDireccion}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-secondary">Entrega (Destino)</p>
                  <p className="font-semibold text-ink-primary">{ofertaActual.destinoDireccion}</p>
                </div>
                <div className="border-t border-border-hairline pt-2">
                  <p className="text-xs text-ink-secondary">Paquete</p>
                  <p className="font-medium text-ink-primary">{ofertaActual.descripcionPaquete}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <button
                type="button"
                disabled={accionOfertaPending}
                onClick={() => void handleAceptarOferta(ofertaActual)}
                className="flex min-h-[64px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-[20px] font-bold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {accionOfertaPending ? 'Aceptando…' : 'Aceptar'}
              </button>

              <button
                type="button"
                disabled={accionOfertaPending}
                onClick={() => void handlePasarOferta(ofertaActual)}
                className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-surface-raised px-4 text-base font-semibold text-ink-primary transition-colors hover:bg-border-hairline/40 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Pasar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
