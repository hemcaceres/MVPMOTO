'use client';

import { useNavegadorSinConexion } from '@/lib/conexion/use-navegador-sin-conexion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, MapPinOff, Navigation, WifiOff } from 'lucide-react';
import { MapaEnvioDynamic } from '@/components/mapa-envio-dynamic';
import type { CentroMapa } from '@/components/mapa-envio';
import { formatArsFromCents } from '@/lib/format';
import type { LatLng } from '@/lib/geo';
import { activarAvisosPush } from '@/lib/notificaciones/push-client';
import { alertarNuevaOferta, desbloquearAudio } from '@/lib/notificaciones/sonido';
import { createClient } from '@/lib/supabase/client';
import {
  aceptarEnvioAction,
  actualizarDisponibilidadAction,
  obtenerOfertasCercanasAction,
  pasarOfertaAction,
  reportarUbicacionAction,
  verificarCierreEnvioMotociclistaAction,
} from '@/modules/asignacion/actions';
import { formatearHoraSuspensionBsAs } from '@/modules/asignacion/errors';
import type {
  EnvioActivoMotociclista,
  EstadoMotociclista,
  OfertaCercana,
} from '@/modules/asignacion/types';
import {
  CierreEnvioClient,
  EnvioActivoClient,
  type CierreEnvioEstado,
} from './envio-activo-client';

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
  centroMapa = null,
}: {
  initialEstado: EstadoMotociclista;
  initialOfertas: OfertaCercana[];
  initialEnvioActivo: EnvioActivoMotociclista | null;
  centroMapa?: CentroMapa | null;
}) {
  const router = useRouter();
  const [disponible, setDisponible] = useState(initialEstado.disponible);
  const [motoPos, setMotoPos] = useState<LatLng | null>(
    initialEstado.lat !== null && initialEstado.lng !== null
      ? { lat: initialEstado.lat, lng: initialEstado.lng }
      : null
  );
  const [ofertas, setOfertas] = useState<OfertaCercana[]>(initialOfertas);
  const [envioActivo, setEnvioActivo] = useState<EnvioActivoMotociclista | null>(
    initialEnvioActivo
  );
  const [cierrePendiente, setCierrePendiente] = useState<CierreEnvioEstado | null>(null);
  const [ahoraMs, setAhoraMs] = useState(() => Date.now());
  const [suspendidoHastaState, setSuspendidoHastaState] = useState<string | null>(
    initialEstado.suspendidoHasta
  );
  const [sinUbicacion, setSinUbicacion] = useState(false);
  // F-14 (REV-F10-O06): `sinConexion` arranca en false igual en servidor y navegador
  // (evita el error de hidratación #418); el estado real del navegador se suma
  // con useNavegadorSinConexion después de hidratar.
  const [sinConexionRed, setSinConexion] = useState(false);
  const navegadorSinConexion = useNavegadorSinConexion();
  const sinConexion = sinConexionRed || navegadorSinConexion;
  const [avisoEstado, setAvisoEstado] = useState<string | null>(null);
  const [togglePending, setTogglePending] = useState(false);
  const [accionOfertaPending, setAccionOfertaPending] = useState(false);

  const motoPosRef = useRef<LatLng | null>(motoPos);
  useEffect(() => {
    motoPosRef.current = motoPos;
  }, [motoPos]);

  const [prevInitialDisponible, setPrevInitialDisponible] = useState(initialEstado.disponible);
  if (prevInitialDisponible !== initialEstado.disponible) {
    setPrevInitialDisponible(initialEstado.disponible);
    setDisponible(initialEstado.disponible);
  }

  const [prevInitialOfertas, setPrevInitialOfertas] = useState(initialOfertas);
  if (prevInitialOfertas !== initialOfertas) {
    setPrevInitialOfertas(initialOfertas);
    setOfertas(initialOfertas);
  }

  const [prevInitialEnvio, setPrevInitialEnvio] = useState(initialEnvioActivo);
  if (
    (prevInitialEnvio?.id ?? null) !== (initialEnvioActivo?.id ?? null) ||
    prevInitialEnvio?.estado !== initialEnvioActivo?.estado
  ) {
    setPrevInitialEnvio(initialEnvioActivo);
    setEnvioActivo(initialEnvioActivo);
  }

  const [prevInitialSuspendidoHasta, setPrevInitialSuspendidoHasta] = useState(
    initialEstado.suspendidoHasta
  );
  if (prevInitialSuspendidoHasta !== initialEstado.suspendidoHasta) {
    setPrevInitialSuspendidoHasta(initialEstado.suspendidoHasta);
    setSuspendidoHastaState(initialEstado.suspendidoHasta);
  }

  const suspendidoAdmin = initialEstado.suspendidoAdmin;
  const suspendidoTemporal =
    !suspendidoAdmin &&
    Boolean(
      suspendidoHastaState &&
        new Date(suspendidoHastaState).getTime() > ahoraMs
    );
  const estaSuspendido = suspendidoAdmin || suspendidoTemporal;
  const horaReconexion =
    suspendidoTemporal && suspendidoHastaState
      ? formatearHoraSuspensionBsAs(suspendidoHastaState)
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

  // Realtime sobre public.envios (id=eq.<envioActivo.id>) mientras está en aceptado + respaldo <= 15 s
  useEffect(() => {
    if (!envioActivo || envioActivo.estado !== 'aceptado') {
      return;
    }

    const envioId = envioActivo.id;
    const supabase = createClient();

    const manejarCancelacionCliente = (cargoCentavos: number | null | undefined) => {
      const cargo = typeof cargoCentavos === 'number' ? cargoCentavos : 0;
      setEnvioActivo(null);
      setAvisoEstado(
        cargo > 0
          ? `El cliente canceló el envío. Tenés un cargo de cancelación de ${formatArsFromCents(cargo)} a tu favor.`
          : 'El cliente canceló el envío.'
      );
      router.refresh();
    };

    const verificarEstadoEnvio = async () => {
      try {
        const res = await verificarCierreEnvioMotociclistaAction(envioId);
        if (res.ok && res.data.estado === 'cancelado') {
          manejarCancelacionCliente(res.data.cargoCancelacionCentavos);
        }
      } catch {
        // Ignorar errores transitorios en polling de respaldo
      }
    };

    const channel = supabase
      .channel(`moto-envio-activo-${envioId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'envios',
          filter: `id=eq.${envioId}`,
        },
        (payload) => {
          const updated = payload.new as {
            estado?: string;
            cargo_cancelacion_centavos?: number;
          } | null;
          if (updated?.estado === 'cancelado') {
            manejarCancelacionCliente(updated.cargo_cancelacion_centavos);
          }
        }
      )
      .subscribe();

    const pollInterval = window.setInterval(() => {
      void verificarEstadoEnvio();
    }, 3000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void verificarEstadoEnvio();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [envioActivo, router]);

  // Realtime sobre public.ofertas + refresco periódico 15 s + visibilitychange
  useEffect(() => {
    if (!disponible || envioActivo || cierrePendiente) {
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
  }, [disponible, envioActivo, cierrePendiente, initialEstado.perfilId, refrescarOfertas]);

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
    void desbloquearAudio();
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
      void activarAvisosPush({ solicitarPermiso: true }).catch(() => undefined);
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

  const ofertaActual =
    !envioActivo && !cierrePendiente && disponible && ofertas.length > 0 ? ofertas[0] : null;
  const ofertasAlertadasRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const ofertaId = ofertaActual?.ofertaId;
    if (!ofertaId) return;
    if (ofertasAlertadasRef.current.has(ofertaId)) return;
    ofertasAlertadasRef.current.add(ofertaId);
    alertarNuevaOferta();
  }, [ofertaActual?.ofertaId]);

  if (cierrePendiente) {
    return (
      <CierreEnvioClient
        cierre={cierrePendiente}
        motoPos={motoPos}
        onListo={() => {
          setCierrePendiente(null);
          setEnvioActivo(null);
          router.refresh();
        }}
      />
    );
  }

  if (envioActivo) {
    return (
      <EnvioActivoClient
        envio={envioActivo}
        motoPos={motoPos}
        sinConexion={sinConexion}
        onEstadoActualizado={(next) => {
          setEnvioActivo((prev) => (prev ? { ...prev, ...next } : prev));
        }}
        onCierre={(cierre) => {
          setCierrePendiente(cierre);
          setEnvioActivo(null);
        }}
        onCanceladoPorMoto={(resultado) => {
          setEnvioActivo(null);
          if (resultado.suspendido) {
            setDisponible(false);
            setOfertas([]);
            setSuspendidoHastaState(resultado.suspendidoHasta);
            setAhoraMs(Date.now());
            setAvisoEstado(null);
          } else {
            setAvisoEstado(
              'Cancelaste el envío. Volvió a estar disponible para otros motociclistas.'
            );
          }
          router.refresh();
        }}
      />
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
          ariaLabel="Mapa de disponibilidad"
          centro={centroMapa}
          usarUbicacionUsuario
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
              {disponible ? 'Buscando ofertas cercanas' : 'Modo repartidor'}
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
              estaSuspendido
                ? 'bg-status-error/15 text-status-error'
                : disponible
                  ? 'bg-status-success/15 text-status-success'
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
