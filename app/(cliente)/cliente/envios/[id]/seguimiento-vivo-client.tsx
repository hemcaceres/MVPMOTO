'use client';

import { useNavegadorSinConexion } from '@/lib/conexion/use-navegador-sin-conexion';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, Bell, Phone, WifiOff } from 'lucide-react';
import { CoatiIllustration } from '@/components/coati-illustration';
import { BadgeCalificacion } from '@/components/calificaciones/badge-calificacion';
import { CalificarEnvioCard } from '@/components/calificaciones/calificar-envio-card';
import { MapaEnvioDynamic } from '@/components/mapa-envio-dynamic';
import {
  puedeCalificarEnvio,
  type CalificacionClienteItem,
  type ResumenCalificacionMotociclista,
} from '@/modules/calificaciones/types';
import { formatArsFromCents, formatTimeAr, sanitizeTelHref } from '@/lib/format';
import {
  activarAvisosPush,
  obtenerPermisoNotificaciones,
  obtenerSuscripcionActual,
  soportaWebPush,
} from '@/lib/notificaciones/push-client';
import { desbloquearAudio, reproducirTonoSuaveCliente } from '@/lib/notificaciones/sonido';
import { createClient } from '@/lib/supabase/client';
import {
  obtenerEnvioClienteAction,
  obtenerSeguimientoVivoClienteAction,
} from '@/modules/envios/actions';
import {
  cancelarEnvioClienteAction,
  conciliarPagoEnvioAction,
  crearCobroPagoEnvioAction,
} from '@/modules/pagos/actions';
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
    className: 'bg-status-success text-on-action-primary',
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
  devolucionMp = null,
  initialCalificacion = null,
  initialResumenMotociclista = null,
}: {
  initialEnvio: EnvioClienteResumen;
  /** F-19: devolución o contracargo hecho por fuera de la app. */
  devolucionMp?: { montoDevueltoCentavos: number; contracargo: boolean } | null;
  initialCalificacion?: CalificacionClienteItem | null;
  initialResumenMotociclista?: ResumenCalificacionMotociclista | null;
}) {
  const router = useRouter();
  const [calificacion, setCalificacion] = useState<CalificacionClienteItem | null>(
    initialCalificacion
  );
  const [calificarOculto, setCalificarOculto] = useState(false);
  const [estado, setEstado] = useState<EstadoEnvio>(initialEnvio.estado);
  const [pinVisible, setPinVisible] = useState<string | null>(initialEnvio.pinVisible ?? null);
  const [buscandoDesde, setBuscandoDesde] = useState<string | null>(
    initialEnvio.buscandoDesde ?? null
  );
  const [cargoCancelacionCentavos, setCargoCancelacionCentavos] = useState<number>(
    initialEnvio.cargoCancelacionCentavos ?? 0
  );
  const [reembolsoEstado, setReembolsoEstado] = useState<string | null>(
    initialEnvio.reembolsoEstado ?? null
  );
  const [reembolsoMontoCentavos, setReembolsoMontoCentavos] = useState<number | null>(
    initialEnvio.reembolsoMontoCentavos ?? null
  );
  const [reembolsoMotivo, setReembolsoMotivo] = useState<string | null>(
    initialEnvio.reembolsoMotivo ?? null
  );
  const [ultimoPagoEstado, setUltimoPagoEstado] = useState<string | null>(
    initialEnvio.ultimoPagoEstado ?? null
  );
  const [cancelacionMotivo, setCancelacionMotivo] = useState<string | null>(
    initialEnvio.cancelacionMotivo ?? null
  );
  const [cancelacionEstadoAnterior, setCancelacionEstadoAnterior] = useState<EstadoEnvio | null>(
    initialEnvio.cancelacionEstadoAnterior ?? null
  );
  const [motociclistaNombre, setMotociclistaNombre] = useState<string | null>(
    initialEnvio.motociclistaNombre ?? null
  );
  const [motociclistaId, setMotociclistaId] = useState<string | null>(
    initialEnvio.motociclistaId ?? null
  );
  const [motociclistaTelefono, setMotociclistaTelefono] = useState<string | null>(
    initialEnvio.motociclistaTelefono ?? null
  );
  const [resumenMotociclista, setResumenMotociclista] =
    useState<ResumenCalificacionMotociclista | null>(initialResumenMotociclista);
  const resumenMotoIdRef = useRef<string | null>(
    initialResumenMotociclista?.motociclista_id ?? null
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
  // F-14 (REV-F10-O06): `sinConexion` arranca en false igual en servidor y navegador
  // (evita el error de hidratación #418); el estado real del navegador se suma
  // con useNavegadorSinConexion después de hidratar.
  const [sinConexionRed, setSinConexion] = useState(false);
  const navegadorSinConexion = useNavegadorSinConexion();
  const sinConexion = sinConexionRed || navegadorSinConexion;
  const [reintentarPending, setReintentarPending] = useState(false);
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  const [cancelarConCargo, setCancelarConCargo] = useState(false);
  const [cancelarPending, setCancelarPending] = useState(false);
  const [accionError, setAccionError] = useState<string | null>(null);
  const [mostrarTarjetaAvisos, setMostrarTarjetaAvisos] = useState(false);
  const [tienePushActivo, setTienePushActivo] = useState(false);
  const [activandoAvisos, setActivandoAvisos] = useState(false);
  const [avisoPushFeedback, setAvisoPushFeedback] = useState<string | null>(null);
  const prevEstadoRef = useRef<EstadoEnvio>(initialEnvio.estado);
  const ultimoEstadoSonidoRef = useRef<EstadoEnvio>(initialEnvio.estado);

  const esSeguimientoActivo =
    estado === 'pendiente_pago' ||
    estado === 'buscando' ||
    estado === 'aceptado' ||
    estado === 'retirado';
  const esEnCursoConMoto = estado === 'aceptado' || estado === 'retirado';
  const puedeCancelar =
    estado === 'pendiente_pago' || estado === 'buscando' || estado === 'aceptado';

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
      setCargoCancelacionCentavos(seg.cargoCancelacionCentavos);
      setReembolsoEstado(seg.reembolsoEstado);
      setReembolsoMontoCentavos(seg.reembolsoMontoCentavos);
      setReembolsoMotivo(seg.reembolsoMotivo);
      setUltimoPagoEstado(seg.ultimoPagoEstado);
      setCancelacionMotivo(seg.cancelacionMotivo ?? null);
      setCancelacionEstadoAnterior(seg.cancelacionEstadoAnterior ?? null);

      const estadoPrevio = prevEstadoRef.current;
      prevEstadoRef.current = seg.estado;

      if (
        (seg.estado === 'buscando' || seg.estado === 'aceptado' || seg.estado === 'retirado') &&
        (!pinVisible || (seg.estado === 'buscando' && estadoPrevio !== 'buscando'))
      ) {
        const fullRes = await obtenerEnvioClienteAction(initialEnvio.id);
        if (fullRes.ok) {
          setPinVisible(fullRes.data.pinVisible);
          setBuscandoDesde(fullRes.data.buscandoDesde);
        }
      }

      if (
        seg.estado === 'retirado' ||
        seg.estado === 'entregado' ||
        seg.estado === 'no_entregado' ||
        seg.estado === 'cancelado'
      ) {
        setConfirmarCancelar(false);
        setCancelarConCargo(false);
      }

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
  }, [initialEnvio.id, pinVisible]);

  // Verificar estado de Web Push sin pedir permiso al abrir
  useEffect(() => {
    let cancelado = false;
    async function verificarPush() {
      if (!soportaWebPush()) {
        if (!cancelado) {
          setTienePushActivo(false);
          setMostrarTarjetaAvisos(false);
        }
        return;
      }

      const permiso = obtenerPermisoNotificaciones();
      const sub = await obtenerSuscripcionActual();
      if (cancelado) return;
      const activo = permiso === 'granted' && Boolean(sub);
      setTienePushActivo(activo);
      setMostrarTarjetaAvisos(permiso === 'default' && !sub);
    }

    void verificarPush();
    return () => {
      cancelado = true;
    };
  }, []);

  // Tono suave in-app ante cambio de estado cuando no hay push activo (FR-17)
  useEffect(() => {
    if (estado !== ultimoEstadoSonidoRef.current) {
      ultimoEstadoSonidoRef.current = estado;
      if (!tienePushActivo) {
        reproducirTonoSuaveCliente();
      }
    }
  }, [estado, tienePushActivo]);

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

  // F-13: si el aviso de Mercado Pago no llega, consultar la Order al volver del checkout
  // También al abrir un Envío cancelado: cubre el pago tardío (el Envío venció mientras se pagaba).
  const esPendientePago = estado === 'pendiente_pago';
  const esCancelado = estado === 'cancelado';
  useEffect(() => {
    if (esCancelado) {
      // ERR-F13-01: después de conciliar, volver a leer el reembolso para no mostrar
      // «No se cobró nada» cuando el pago entró tarde y se devuelve.
      void conciliarPagoEnvioAction(initialEnvio.id)
        .then(() => refrescarSeguimiento())
        .catch(() => undefined);
      return;
    }
    if (!esPendientePago) {
      return;
    }
    let cancelado = false;
    let intentos = 0;
    const MAX_INTENTOS = 6;
    async function conciliar() {
      intentos += 1;
      try {
        const res = await conciliarPagoEnvioAction(initialEnvio.id);
        if (!cancelado && res.ok && res.data.estado !== 'pendiente_pago') {
          void refrescarSeguimiento();
        }
      } catch {
        // Sin conexión o error transitorio: se reintenta en el próximo ciclo.
      }
    }
    void conciliar();
    const timer = window.setInterval(() => {
      if (intentos >= MAX_INTENTOS) {
        window.clearInterval(timer);
        return;
      }
      void conciliar();
    }, 10_000);
    return () => {
      cancelado = true;
      window.clearInterval(timer);
    };
  }, [esCancelado, esPendientePago, initialEnvio.id, refrescarSeguimiento]);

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
            buscando_desde?: string | null;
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
          if (typeof updated?.buscando_desde === 'string') {
            setBuscandoDesde(updated.buscando_desde);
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

  // F-20 (REV-F20-01): actualizar resumen de calificación cuando motociclistaId cambia en vivo (Realtime / reasignación)
  useEffect(() => {
    let cancelado = false;
    if (!motociclistaId) {
      resumenMotoIdRef.current = null;
      queueMicrotask(() => {
        if (!cancelado) setResumenMotociclista(null);
      });
      return () => {
        cancelado = true;
      };
    }
    if (resumenMotoIdRef.current === motociclistaId) {
      return;
    }

    const supabase = createClient();
    void supabase
      .rpc('obtener_resumen_calificacion_motociclista', {
        p_motociclista_id: motociclistaId,
      })
      .then(({ data, error }) => {
        if (cancelado || error) return;
        const payload = data as {
          ok?: unknown;
          data?: ResumenCalificacionMotociclista;
        } | null;
        if (payload?.ok === true && payload.data) {
          resumenMotoIdRef.current = motociclistaId;
          setResumenMotociclista(payload.data);
        }
      });

    return () => {
      cancelado = true;
    };
  }, [motociclistaId]);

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
  const mostrarPin = Boolean(
    pinVisible && (estado === 'buscando' || estado === 'aceptado' || estado === 'retirado')
  );
  const horaFinal = finalizadoEn ? formatTimeAr(finalizadoEn) : formatTimeAr(new Date());

  const esExpiradoBuscando =
    estado === 'cancelado' &&
    (reembolsoMotivo === 'expiracion' ||
      cancelacionMotivo === 'Expiración automática sin motociclista');
  const esExpiradoPendientePago =
    estado === 'cancelado' && cancelacionMotivo === 'Expiración automática de pago pendiente';
  // ERR-F13-01 (REV-F13-O01): el pago entró después de que venció el tiempo (o de que el
  // Cliente canceló) y se devuelve completo. No decir «No se cobró nada».
  const esPagoTardio =
    estado === 'cancelado' && !esExpiradoBuscando && reembolsoMotivo === 'pago_tardio';
  // F-19: Mercado Pago devolvió el pago (o hubo contracargo) antes de que lo tomara una moto.
  const esCanceladoPorDevolucionMp =
    estado === 'cancelado' &&
    typeof cancelacionMotivo === 'string' &&
    cancelacionMotivo.startsWith('Cancelado automáticamente: ') &&
    cancelacionMotivo.includes('Mercado Pago');
  const esCanceladoConCargo =
    estado === 'cancelado' &&
    !esExpiradoBuscando &&
    !esExpiradoPendientePago &&
    !esPagoTardio &&
    !esCanceladoPorDevolucionMp &&
    (reembolsoMotivo === 'cancelacion_aceptado' ||
      cancelacionEstadoAnterior === 'aceptado' ||
      Boolean(motociclistaNombre));

  async function handleActivarAvisos() {
    if (activandoAvisos) return;
    setActivandoAvisos(true);
    setAvisoPushFeedback(null);
    void desbloquearAudio();

    try {
      const res = await activarAvisosPush({ solicitarPermiso: true });
      if (res.ok) {
        setTienePushActivo(true);
        setMostrarTarjetaAvisos(false);
      } else {
        setAvisoPushFeedback(res.mensaje);
        if (res.motivo === 'permiso_denegado') {
          setMostrarTarjetaAvisos(false);
        }
      }
    } finally {
      setActivandoAvisos(false);
    }
  }

  async function handleReintentarPago() {
    if (reintentarPending) return;
    setReintentarPending(true);
    setAccionError(null);
    try {
      const res = await crearCobroPagoEnvioAction(initialEnvio.id);
      if (!res.ok) {
        setAccionError(res.error.message);
        await refrescarSeguimiento();
        return;
      }
      if (res.data.checkoutUrl.startsWith('http://') || res.data.checkoutUrl.startsWith('https://')) {
        window.location.assign(res.data.checkoutUrl);
      } else {
        router.push(res.data.checkoutUrl);
      }
    } catch {
      setAccionError('Sin conexión. Intentá otra vez.');
    } finally {
      setReintentarPending(false);
    }
  }

  function handleIniciarCancelar() {
    setAccionError(null);
    setCancelarConCargo(estado === 'aceptado');
    setConfirmarCancelar(true);
  }

  async function handleConfirmarCancelar() {
    if (cancelarPending) return;
    setCancelarPending(true);
    setAccionError(null);
    try {
      const res = await cancelarEnvioClienteAction({
        envioId: initialEnvio.id,
        aceptarCargo: cancelarConCargo,
      });

      if (!res.ok) {
        if (res.error.code === 'REQUIERE_CONFIRMACION_CARGO') {
          if (typeof res.cargoCancelacionCentavos === 'number') {
            setCargoCancelacionCentavos(res.cargoCancelacionCentavos);
          }
          setCancelarConCargo(true);
          setConfirmarCancelar(true);
          await refrescarSeguimiento();
          return;
        }
        setAccionError(res.error.message);
        await refrescarSeguimiento();
        return;
      }

      setConfirmarCancelar(false);
      setCancelarConCargo(false);
      await refrescarSeguimiento();
    } catch {
      setAccionError('Sin conexión. Intentá otra vez.');
    } finally {
      setCancelarPending(false);
    }
  }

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
              desdeIso={buscandoDesde ?? initialEnvio.creadoEn}
              hastaIso={
                estado === 'pendiente_pago'
                  ? initialEnvio.creadoEn
                  : !esSeguimientoActivo
                    ? (finalizadoEn ?? initialEnvio.creadoEn)
                    : null
              }
            />
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}>
              {badge.label}
            </span>
          </div>
        </div>

        <div aria-live="polite" className="flex flex-col gap-4">
          {devolucionMp && estado !== 'cancelado' && (
            <p
              role="status"
              className="rounded-[12px] border border-status-warning/40 bg-status-warning/10 px-3.5 py-3 text-sm text-ink-primary"
            >
              {devolucionMp.contracargo
                ? 'El pago de este envío fue desconocido con la tarjeta (contracargo).'
                : `Mercado Pago te devolvió ${formatArsFromCents(devolucionMp.montoDevueltoCentavos)} de este envío.`}
            </p>
          )}
          {estado === 'pendiente_pago' && (
            <div className="flex flex-col gap-3 rounded-[12px] bg-surface-raised p-4">
              <div className="flex items-center gap-3">
                <CoatiIllustration
                  className="h-16 w-20 shrink-0"
                  label="Coatí confirmando pago"
                />
                <div>
                  <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                    Estamos confirmando tu pago…
                  </h1>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {ultimoPagoEstado === 'rejected'
                      ? 'El último intento fue rechazado. Podés reintentar el pago o cancelar.'
                      : 'Aguardá unos segundos o reintentá si volviste sin completar el pago.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={reintentarPending || cancelarPending}
                onClick={() => void handleReintentarPago()}
                className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {reintentarPending ? 'Abriendo pago…' : 'Reintentar pago'}
              </button>
            </div>
          )}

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
                  {resumenMotociclista &&
                    resumenMotociclista.motociclista_id === motociclistaId && (
                      <div className="mt-1">
                        <BadgeCalificacion resumen={resumenMotociclista} />
                      </div>
                    )}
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
                  {resumenMotociclista &&
                    resumenMotociclista.motociclista_id === motociclistaId && (
                      <div className="mt-1">
                        <BadgeCalificacion resumen={resumenMotociclista} />
                      </div>
                    )}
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
              {puedeCalificarEnvio({ estado, finalizado_en: finalizadoEn }) &&
                !calificarOculto && (
                  <div className="w-full">
                    <CalificarEnvioCard
                      envioId={initialEnvio.id}
                      motociclistaNombre={motociclistaNombre}
                      calificacionInicial={calificacion}
                      onGuardado={(nueva) => {
                        setCalificacion(nueva);
                      }}
                      onCerrar={() => setCalificarOculto(true)}
                      textoCerrar="Más tarde"
                    />
                  </div>
                )}
              <div className="mt-1 flex w-full flex-col gap-2">
                <Link
                  href={`/cliente/envios/${initialEnvio.id}/comprobante`}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-base font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
                >
                  Ver comprobante
                </Link>
                <Link
                  href="/cliente"
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
                >
                  Listo
                </Link>
              </div>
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
              <div className="flex flex-col gap-2">
                <Link
                  href={`/cliente/envios/${initialEnvio.id}/comprobante`}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-base font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
                >
                  Ver comprobante
                </Link>
                <Link
                  href="/cliente"
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
                >
                  Listo
                </Link>
              </div>
            </div>
          )}
          {estado === 'cancelado' && (
            <div className="flex flex-col gap-3 rounded-[12px] bg-surface-raised p-4">
              <div>
                <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                  {esExpiradoBuscando
                    ? initialEnvio.tipoCliente === 'particular' || Boolean(reembolsoEstado)
                      ? reembolsoEstado === 'aprobado'
                        ? 'No encontramos moto. Te devolvimos la plata.'
                        : reembolsoEstado === 'fallido' || reembolsoEstado === 'rechazado'
                          ? 'No encontramos moto. Tuvimos una demora con la devolución; nuestro equipo la está revisando.'
                          : 'No encontramos moto. Te vamos a devolver la plata.'
                      : 'No encontramos moto. No se cobró nada.'
                    : esPagoTardio
                      ? reembolsoEstado === 'aprobado'
                        ? 'Tu pago llegó cuando el envío ya estaba cancelado. Te devolvimos la plata.'
                        : reembolsoEstado === 'fallido' || reembolsoEstado === 'rechazado'
                          ? 'Tu pago llegó cuando el envío ya estaba cancelado. Tuvimos una demora con la devolución; nuestro equipo la está revisando.'
                          : 'Tu pago llegó cuando el envío ya estaba cancelado. Te vamos a devolver la plata.'
                    : esCanceladoPorDevolucionMp
                      ? devolucionMp?.contracargo
                        ? 'Cancelamos el envío: el pago fue desconocido con la tarjeta.'
                        : 'Cancelamos el envío: Mercado Pago te devolvió el pago.'
                    : esExpiradoPendientePago
                      ? 'El tiempo para pagar venció. No se cobró nada.'
                      : esCanceladoConCargo
                        ? 'Cancelaste el envío'
                        : 'Cancelaste el envío sin cargo'}
                </h1>
                {!esExpiradoBuscando && !esExpiradoPendientePago && !esPagoTardio && !esCanceladoPorDevolucionMp && (
                  <p className="mt-1 text-sm text-ink-secondary">
                    {esCanceladoConCargo
                      ? `Se aplicó un cargo de cancelación de ${formatArsFromCents(cargoCancelacionCentavos)}.${
                          (initialEnvio.tipoCliente === 'particular' || Boolean(reembolsoEstado)) &&
                          (reembolsoEstado === 'fallido' || reembolsoEstado === 'rechazado')
                            ? ' Tuvimos una demora con la devolución; nuestro equipo la está revisando.'
                            : (initialEnvio.tipoCliente === 'particular' || Boolean(reembolsoEstado)) &&
                                typeof reembolsoMontoCentavos === 'number' &&
                                reembolsoMontoCentavos > 0
                              ? reembolsoEstado === 'aprobado'
                                ? ` Te devolvimos ${formatArsFromCents(reembolsoMontoCentavos)}.`
                                : ` Te devolvemos ${formatArsFromCents(reembolsoMontoCentavos)}.`
                              : ''
                        }`
                      : (initialEnvio.tipoCliente === 'particular' || Boolean(reembolsoEstado)) &&
                          reembolsoMotivo === 'cancelacion_buscando'
                        ? reembolsoEstado === 'aprobado'
                          ? 'Te devolvimos la plata.'
                          : reembolsoEstado === 'fallido' || reembolsoEstado === 'rechazado'
                            ? 'Tuvimos una demora con la devolución; nuestro equipo la está revisando.'
                            : 'Te vamos a devolver la plata.'
                        : 'No se cobró nada.'}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-2">
                {esCanceladoConCargo && cargoCancelacionCentavos > 0 && (
                  <Link
                    href={`/cliente/envios/${initialEnvio.id}/comprobante`}
                    className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-base font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
                  >
                    Ver comprobante
                  </Link>
                )}
                <Link
                  href="/cliente"
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
                >
                  Volver a pedir
                </Link>
              </div>
            </div>
          )}

          {mostrarTarjetaAvisos &&
            (estado === 'pendiente_pago' || estado === 'buscando' || estado === 'aceptado') && (
              <div className="flex flex-col gap-2.5 rounded-[12px] border border-border-hairline bg-surface-raised p-3.5">
                <div className="flex items-start gap-2.5">
                  <Bell className="mt-0.5 h-5 w-5 shrink-0 text-ink-primary" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-ink-primary">
                      ¿Querés recibir avisos de tu envío?
                    </p>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      Te avisamos en tu celular si toma la moto, retira o entrega el paquete.
                    </p>
                  </div>
                </div>
                {avisoPushFeedback && (
                  <p role="status" className="text-xs font-medium text-ink-secondary">
                    {avisoPushFeedback}
                  </p>
                )}
                <button
                  type="button"
                  disabled={activandoAvisos}
                  onClick={() => void handleActivarAvisos()}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {activandoAvisos ? 'Activando avisos…' : 'Activar avisos'}
                </button>
              </div>
            )}

          {accionError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-status-error/30 bg-status-error/10 p-3 text-sm font-medium text-status-error"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{accionError}</span>
            </div>
          )}

          {puedeCancelar && (
            !confirmarCancelar ? (
              <button
                type="button"
                disabled={cancelarPending || reintentarPending}
                onClick={handleIniciarCancelar}
                className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-status-error/30 bg-surface-raised px-4 text-base font-semibold text-status-error transition-colors hover:bg-status-error/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancelar
              </button>
            ) : (
              <div className="flex flex-col gap-2.5 rounded-[12px] border border-status-error/30 bg-surface-raised p-3">
                <p className="text-center text-sm font-semibold text-ink-primary">
                  {cancelarConCargo
                    ? `Si cancelás ahora, se aplica un cargo de cancelación de ${formatArsFromCents(cargoCancelacionCentavos)}.`
                    : '¿Confirmás cancelar el envío? Es gratis.'}
                </p>
                <button
                  type="button"
                  disabled={cancelarPending}
                  onClick={() => void handleConfirmarCancelar()}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-status-error px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {cancelarPending
                    ? 'Cancelando…'
                    : cancelarConCargo
                      ? 'Confirmar y aceptar cargo'
                      : 'Confirmar cancelación'}
                </button>
                <button
                  type="button"
                  disabled={cancelarPending}
                  onClick={() => {
                    setConfirmarCancelar(false);
                    setCancelarConCargo(false);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-surface-base px-4 text-base font-semibold text-ink-primary"
                >
                  Volver
                </button>
              </div>
            )
          )}
        </div>

        {mostrarPin && pinVisible && (
          <div className="flex flex-col items-center rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-4 text-center">
            <p className="text-sm font-semibold text-ink-primary">
              Dale este PIN a quien recibe:
            </p>
            <p
              className="mt-2 font-mono text-[40px] font-bold leading-none tracking-[0.3em] text-ink-primary"
              aria-label={`PIN de entrega: ${pinVisible.split('').join(' ')}`}
            >
              {pinVisible}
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
