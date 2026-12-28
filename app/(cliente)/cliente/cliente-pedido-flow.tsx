'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, MapPin, Navigation } from 'lucide-react';
import { CoatiIllustration, CoatiLogo } from '@/components/coati-illustration';
import { BadgeCalificacion } from '@/components/calificaciones/badge-calificacion';
import { MapaEnvioDynamic } from '@/components/mapa-envio-dynamic';
import type { ResumenCalificacionMotociclista } from '@/modules/calificaciones/types';
import { formatArsFromCents } from '@/lib/format';
import {
  buscarDireccionesPlacesAction,
  cotizarEnvioAction,
  crearEnvioAction,
  guardarOrigenComercioAction,
  obtenerDetalleLugarAction,
  refrescarOrigenComercioSiVencidoAction,
  resolverDestinoRecienteAction,
  validarPuntoZonaAction,
} from '@/modules/envios/actions';
import { crearCobroPagoEnvioAction } from '@/modules/pagos/actions';
import { MENSAJE_DESTINO_OTRA_CIUDAD } from '@/modules/envios/errors';
import { mensajeFueraDeZona } from '@/modules/ciudades/format';
import type { CiudadActiva } from '@/modules/ciudades/types';
import type { ResumenCuentaCorrienteComercio } from '@/modules/cuenta-corriente/types';
import type {
  CotizacionEnvio,
  DestinoReciente,
  EnvioClienteResumen,
  EstadoEnvio,
  LatLng,
  OrigenComercioInfo,
  RolClienteEnvio,
  SugerenciaDireccionPlace,
} from '@/modules/envios/types';
import { MARCA } from '@/lib/marca';

function generarSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const TREINTA_DIAS_MS = 30 * 24 * 60 * 60 * 1000;

function esDestinoRecienteVencido(creadoEn?: string): boolean {
  const creadoEnMs = creadoEn ? Date.parse(creadoEn) : Number.NaN;
  return !Number.isFinite(creadoEnMs) || Date.now() - creadoEnMs > TREINTA_DIAS_MS;
}

type Paso = 'inicio' | 'nuevo' | 'confirmar';

const CHIPS_PAQUETE = ['Remedio', 'Flores', 'Repuesto', 'Comida', 'Otro'] as const;

const ESTADO_LABEL: Record<EstadoEnvio, string> = {
  pendiente_pago: 'Pendiente de pago',
  buscando: 'Buscando',
  aceptado: 'Aceptado',
  retirado: 'Retirado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  no_entregado: 'No entregado',
};

type Props = {
  rol: RolClienteEnvio;
  perfilNombre: string;
  perfilTelefono: string;
  comercio: OrigenComercioInfo | null;
  destinosRecientes: DestinoReciente[];
  enviosActivos: EnvioClienteResumen[];
  ciudades: CiudadActiva[];
  cuentaCorriente?: ResumenCuentaCorrienteComercio | null;
  resumenesMotociclistas?: Record<string, ResumenCalificacionMotociclista>;
};

export function ClientePedidoFlow({
  rol,
  perfilNombre,
  perfilTelefono,
  comercio,
  destinosRecientes,
  enviosActivos,
  ciudades,
  cuentaCorriente = null,
  resumenesMotociclistas = {},
}: Props) {
  // Centro del mapa sin puntos: la primera ciudad activa (o la ubicación del usuario si ya dio permiso).
  const primeraCiudad = ciudades[0] ?? null;
  const centroMapa = primeraCiudad
    ? { lat: primeraCiudad.centroLat, lng: primeraCiudad.centroLng, zoom: primeraCiudad.zoom }
    : null;
  const textoFueraDeZona = mensajeFueraDeZona(ciudades);
  const router = useRouter();
  const [paso, setPaso] = useState<Paso>('inicio');

  const comercioTieneCoords = Boolean(
    comercio && comercio.lat !== null && comercio.lng !== null
  );

  // Origen
  const [origenDireccion, setOrigenDireccion] = useState<string>(
    rol === 'comercio' && comercio ? comercio.direccion : ''
  );
  const [origenPunto, setOrigenPunto] = useState<LatLng | null>(
    rol === 'comercio' && comercio && comercio.lat !== null && comercio.lng !== null
      ? { lat: comercio.lat, lng: comercio.lng }
      : null
  );
  const [editandoOrigen, setEditandoOrigen] = useState<boolean>(
    rol === 'particular' || !comercioTieneCoords
  );
  const [modoOrigenComercio, setModoOrigenComercio] = useState<'fijo' | 'eventual'>(
    comercioTieneCoords ? 'eventual' : 'fijo'
  );
  const [origenEnZona, setOrigenEnZona] = useState<boolean>(true);
  const [origenCiudadId, setOrigenCiudadId] = useState<string | null>(null);
  const [origenQuery, setOrigenQuery] = useState<string>(
    rol === 'comercio' && comercio ? comercio.direccion : ''
  );
  const [origenPlaceId, setOrigenPlaceId] = useState<string | null>(
    rol === 'comercio' && comercio ? (comercio.placeId ?? null) : null
  );
  const [origenSugerencias, setOrigenSugerencias] = useState<SugerenciaDireccionPlace[]>([]);
  const [origenBusquedaError, setOrigenBusquedaError] = useState<string | null>(null);
  const [mostrarSugerenciasOrigen, setMostrarSugerenciasOrigen] = useState(false);

  // Destino
  const [destinoDireccion, setDestinoDireccion] = useState<string>('');
  const [destinoPunto, setDestinoPunto] = useState<LatLng | null>(null);
  const [destinoPlaceId, setDestinoPlaceId] = useState<string | null>(null);
  const [destinoEnZona, setDestinoEnZona] = useState<boolean>(true);
  const [destinoOtraCiudad, setDestinoOtraCiudad] = useState<boolean>(false);
  const [destinoSugerencias, setDestinoSugerencias] = useState<SugerenciaDireccionPlace[]>([]);
  const [destinoBusquedaError, setDestinoBusquedaError] = useState<string | null>(null);
  const [mostrarSugerenciasDestino, setMostrarSugerenciasDestino] = useState(false);

  // Paquete y Destinatario
  const [chipSeleccionado, setChipSeleccionado] = useState<string>('');
  const [descripcionPaquete, setDescripcionPaquete] = useState<string>('');
  const [destinatarioNombre, setDestinatarioNombre] = useState<string>('');
  const [destinatarioTelefono, setDestinatarioTelefono] = useState<string>('');

  // Cotización y confirmación
  const [cotizacion, setCotizacion] = useState<CotizacionEnvio | null>(null);
  const [cargando, setCargando] = useState<boolean>(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [avisoPrecioCambio, setAvisoPrecioCambio] = useState<string | null>(null);

  const origenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const destinoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origenSessionTokenRef = useRef<string | null>(null);
  const destinoSessionTokenRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (origenTimerRef.current) clearTimeout(origenTimerRef.current);
      if (destinoTimerRef.current) clearTimeout(destinoTimerRef.current);
    };
  }, []);

  // Refrescar origen fijo de comercio si sus coordenadas vencieron (>30 días) o fueron purgadas
  useEffect(() => {
    if (rol !== 'comercio' || !comercio) return;
    if (!comercio.placeId) return;
    const ms30Dias = 30 * 24 * 60 * 60 * 1000;
    const coordsVencidas =
      !comercio.coordsActualizadasAt ||
      Number.isNaN(Date.parse(comercio.coordsActualizadasAt)) ||
      Date.now() - Date.parse(comercio.coordsActualizadasAt) > ms30Dias;
    if (!coordsVencidas && comercio.lat !== null && comercio.lng !== null) return;
    let cancelado = false;
    refrescarOrigenComercioSiVencidoAction().then((res) => {
      if (cancelado || !res.ok || !res.data) return;
      if (res.data.lat !== null && res.data.lng !== null) {
        setOrigenDireccion(res.data.direccion);
        setOrigenQuery(res.data.direccion);
        setOrigenPunto({ lat: res.data.lat, lng: res.data.lng });
        setOrigenPlaceId(res.data.placeId ?? null);
        setEditandoOrigen(false);
      }
    });
    return () => {
      cancelado = true;
    };
  }, [rol, comercio]);

  async function validarPunto(punto: LatLng, tipo: 'origen' | 'destino') {
    const res = await validarPuntoZonaAction(punto);
    if (!res.ok) {
      if (tipo === 'origen') {
        setOrigenEnZona(false);
        setErrorGeneral(res.error.message);
      } else {
        setDestinoEnZona(false);
        setErrorGeneral(res.error.message);
      }
      return;
    }

    if (tipo === 'origen') {
      setOrigenEnZona(res.data.enZona);
      setOrigenCiudadId(res.data.ciudadId ?? null);
    } else {
      setDestinoEnZona(res.data.enZona);
      setDestinoOtraCiudad(
        res.data.enZona &&
          Boolean(origenCiudadId) &&
          Boolean(res.data.ciudadId) &&
          res.data.ciudadId !== origenCiudadId
      );
    }
    if (res.data.enZona) {
      setErrorGeneral(null);
    }
  }

  function handleOrigenInputChange(val: string) {
    setOrigenQuery(val);
    setOrigenDireccion(val);
    setOrigenPlaceId(null);
    setOrigenBusquedaError(null);
    setMostrarSugerenciasOrigen(true);

    if (origenTimerRef.current) clearTimeout(origenTimerRef.current);

    if (val.trim().length === 0) {
      origenSessionTokenRef.current = null;
      setOrigenSugerencias([]);
      return;
    }

    if (!origenSessionTokenRef.current) {
      origenSessionTokenRef.current = generarSessionToken();
    }

    if (val.trim().length < 3) {
      setOrigenSugerencias([]);
      return;
    }

    const token = origenSessionTokenRef.current;
    origenTimerRef.current = setTimeout(async () => {
      const res = await buscarDireccionesPlacesAction(val, origenPunto ?? centroMapa, token);
      if (!res.ok) {
        setOrigenSugerencias([]);
        setOrigenBusquedaError(res.error.message);
        return;
      }
      setOrigenSugerencias(res.data);
    }, 250);
  }

  async function seleccionarOrigen(sug: SugerenciaDireccionPlace) {
    let punto: LatLng | null =
      sug.lat !== null && sug.lng !== null ? { lat: sug.lat, lng: sug.lng } : null;
    let direccionFinal = sug.label;
    let placeIdFinal: string | null = sug.placeId ?? null;
    const token = origenSessionTokenRef.current;
    origenSessionTokenRef.current = null;

    if (sug.placeId && (sug.proveedor === 'google' || punto === null)) {
      const det = await obtenerDetalleLugarAction({
        placeId: sug.placeId,
        sessionToken: token,
      });
      if (!det.ok) {
        setOrigenBusquedaError(det.error.message);
        return;
      }
      punto = { lat: det.data.lat, lng: det.data.lng };
      direccionFinal = det.data.direccion;
      placeIdFinal = det.data.placeId;
    }

    if (!punto) {
      setOrigenBusquedaError('No pudimos obtener las coordenadas de esa dirección.');
      return;
    }

    setOrigenDireccion(direccionFinal);
    setOrigenQuery(direccionFinal);
    setOrigenPunto(punto);
    setOrigenPlaceId(placeIdFinal);
    setOrigenSugerencias([]);
    setMostrarSugerenciasOrigen(false);
    setOrigenBusquedaError(null);
    await validarPunto(punto, 'origen');
  }

  async function handleOrigenDragEnd(punto: LatLng) {
    setOrigenPunto(punto);
    setOrigenPlaceId(null);
    if (!origenDireccion.trim()) {
      const fallbackLabel = 'Origen ajustado en el mapa';
      setOrigenDireccion(fallbackLabel);
      setOrigenQuery(fallbackLabel);
    }
    await validarPunto(punto, 'origen');
  }

  function handleDestinoInputChange(val: string) {
    setDestinoDireccion(val);
    setDestinoPlaceId(null);
    setDestinoBusquedaError(null);
    setMostrarSugerenciasDestino(true);

    if (destinoTimerRef.current) clearTimeout(destinoTimerRef.current);

    if (val.trim().length === 0) {
      destinoSessionTokenRef.current = null;
      setDestinoSugerencias([]);
      return;
    }

    if (!destinoSessionTokenRef.current) {
      destinoSessionTokenRef.current = generarSessionToken();
    }

    if (val.trim().length < 3) {
      setDestinoSugerencias([]);
      return;
    }

    const token = destinoSessionTokenRef.current;
    destinoTimerRef.current = setTimeout(async () => {
      const res = await buscarDireccionesPlacesAction(val, origenPunto ?? centroMapa, token);
      if (!res.ok) {
        setDestinoSugerencias([]);
        setDestinoBusquedaError(res.error.message);
        return;
      }
      setDestinoSugerencias(res.data);
    }, 250);
  }

  async function seleccionarDestinoSugerencia(sug: SugerenciaDireccionPlace) {
    let punto: LatLng | null =
      sug.lat !== null && sug.lng !== null ? { lat: sug.lat, lng: sug.lng } : null;
    let direccionFinal = sug.label;
    let placeIdFinal: string | null = sug.placeId ?? null;
    const token = destinoSessionTokenRef.current;
    destinoSessionTokenRef.current = null;

    if (sug.placeId && (sug.proveedor === 'google' || punto === null)) {
      const det = await obtenerDetalleLugarAction({
        placeId: sug.placeId,
        sessionToken: token,
      });
      if (!det.ok) {
        setDestinoBusquedaError(det.error.message);
        return;
      }
      punto = { lat: det.data.lat, lng: det.data.lng };
      direccionFinal = det.data.direccion;
      placeIdFinal = det.data.placeId;
    }

    if (!punto) {
      setDestinoBusquedaError('No pudimos obtener las coordenadas de esa dirección.');
      return;
    }

    setDestinoDireccion(direccionFinal);
    setDestinoPunto(punto);
    setDestinoPlaceId(placeIdFinal);
    setDestinoSugerencias([]);
    setMostrarSugerenciasDestino(false);
    setDestinoBusquedaError(null);
    await validarPunto(punto, 'destino');
  }

  async function seleccionarDestinoReciente(rec: DestinoReciente) {
    destinoSessionTokenRef.current = null;
    setDestinoBusquedaError(null);

    let punto: LatLng | null =
      rec.lat !== null && rec.lng !== null ? { lat: rec.lat, lng: rec.lng } : null;
    let direccionFinal = rec.direccion;
    let placeIdFinal: string | null = rec.placeId ?? null;

    const vencidoPorEdad =
      Boolean(rec.placeId) && esDestinoRecienteVencido(rec.creadoEn);

    if (rec.requiereRefresco || punto === null || vencidoPorEdad) {
      const res = await resolverDestinoRecienteAction({
        direccion: rec.direccion,
        lat: rec.lat,
        lng: rec.lng,
        placeId: rec.placeId,
        requiereRefresco: rec.requiereRefresco,
        creadoEn: rec.creadoEn,
      });
      if (!res.ok) {
        setDestinoBusquedaError(res.error.message);
        return;
      }
      punto = { lat: res.data.lat, lng: res.data.lng };
      direccionFinal = res.data.direccion;
      placeIdFinal = res.data.placeId ?? placeIdFinal;
    }

    setDestinoDireccion(direccionFinal);
    setDestinoPunto(punto);
    setDestinoPlaceId(placeIdFinal);
    setDestinoSugerencias([]);
    setMostrarSugerenciasDestino(false);
    await validarPunto(punto, 'destino');
  }

  async function handleDestinoDragEnd(punto: LatLng) {
    setDestinoPunto(punto);
    setDestinoPlaceId(null);
    if (!destinoDireccion.trim()) {
      setDestinoDireccion('Destino ajustado en el mapa');
    }
    await validarPunto(punto, 'destino');
  }

  function handleChipClick(chip: string) {
    setChipSeleccionado(chip);
    if (chip === 'Otro') {
      if (CHIPS_PAQUETE.includes(descripcionPaquete as (typeof CHIPS_PAQUETE)[number])) {
        setDescripcionPaquete('');
      }
      return;
    }
    setDescripcionPaquete(chip);
  }

  function handleSoyYo() {
    setDestinatarioNombre(perfilNombre);
    setDestinatarioTelefono(perfilTelefono);
  }

  const puedeCotizar = Boolean(
    origenDireccion.trim() &&
      origenPunto &&
      origenEnZona &&
      destinoDireccion.trim() &&
      destinoPunto &&
      destinoEnZona &&
      !destinoOtraCiudad &&
      descripcionPaquete.trim() &&
      destinatarioNombre.trim() &&
      destinatarioTelefono.trim() &&
      !cargando
  );

  async function handleVerPrecio() {
    if (!origenPunto || !destinoPunto) return;

    setCargando(true);
    setErrorGeneral(null);
    setAvisoPrecioCambio(null);

    try {
      const debeGuardarOrigenFijo =
        rol === 'comercio' &&
        (editandoOrigen || !comercioTieneCoords) &&
        modoOrigenComercio === 'fijo';

      if (debeGuardarOrigenFijo) {
        const resGuardar = await guardarOrigenComercioAction({
          direccion: origenDireccion,
          lat: origenPunto.lat,
          lng: origenPunto.lng,
          placeId: origenPlaceId,
        });
        if (!resGuardar.ok) {
          setErrorGeneral(resGuardar.error.message);
          return;
        }
      }

      const resCot = await cotizarEnvioAction({
        origenDireccion,
        origenLat: origenPunto.lat,
        origenLng: origenPunto.lng,
        origenPlaceId,
        destinoDireccion,
        destinoLat: destinoPunto.lat,
        destinoLng: destinoPunto.lng,
        destinoPlaceId,
      });

      if (!resCot.ok) {
        setErrorGeneral(resCot.error.message);
        return;
      }

      setCotizacion(resCot.data);
      setPaso('confirmar');
    } finally {
      setCargando(false);
    }
  }

  async function handlePedirMoto() {
    if (!cotizacion) return;

    setCargando(true);
    setErrorGeneral(null);
    setAvisoPrecioCambio(null);

    try {
      const res = await crearEnvioAction({
        cotizacionId: cotizacion.cotizacionId,
        descripcionPaquete,
        destinatarioNombre,
        destinatarioTelefono,
      });

      if (!res.ok) {
        if (res.error.code === 'PRECIO_CAMBIO' || res.error.code === 'COTIZACION_VENCIDA') {
          const recot = await cotizarEnvioAction({
            origenDireccion: cotizacion.origenDireccion,
            origenLat: cotizacion.origenLat,
            origenLng: cotizacion.origenLng,
            origenPlaceId,
            destinoDireccion: cotizacion.destinoDireccion,
            destinoLat: cotizacion.destinoLat,
            destinoLng: cotizacion.destinoLng,
            destinoPlaceId,
          });

          if (recot.ok) {
            setCotizacion(recot.data);
            setAvisoPrecioCambio(res.error.message);
          } else {
            setErrorGeneral(recot.error.message);
          }
          return;
        }

        setErrorGeneral(res.error.message);
        return;
      }

      if (res.data.estado === 'pendiente_pago') {
        const pref = await crearCobroPagoEnvioAction(res.data.envioId);
        if (!pref.ok) {
          router.push(`/cliente/envios/${res.data.envioId}`);
          return;
        }
        if (pref.data.checkoutUrl.startsWith('http://') || pref.data.checkoutUrl.startsWith('https://')) {
          window.location.assign(pref.data.checkoutUrl);
        } else {
          router.push(pref.data.checkoutUrl);
        }
        return;
      }

      router.push(`/cliente/envios/${res.data.envioId}`);
    } finally {
      setCargando(false);
    }
  }

  const mapaAlturaClass = paso === 'inicio' ? 'h-[42dvh] min-h-[260px]' : 'h-[240px]';
  const rutaVisible = paso === 'confirmar' ? (cotizacion?.rutaGeojson ?? null) : null;
  const ccMotivoPagoConfirmar =
    rol === 'comercio' && cuentaCorriente && cotizacion
      ? cuentaCorriente.estado === 'pausada_manual'
        ? 'cuenta_pausada_manual'
        : cuentaCorriente.estado === 'pausada_vencimiento'
          ? 'cuenta_pausada_vencimiento'
          : cuentaCorriente.saldoDeudorCentavos -
                cuentaCorriente.saldoAFavorCentavos +
                cotizacion.precioCentavos >
              cuentaCorriente.topeCentavos
            ? 'tope_excedido'
            : null
      : null;
  const origenVisible =
    paso === 'confirmar' && cotizacion
      ? { lat: cotizacion.origenLat, lng: cotizacion.origenLng }
      : origenPunto;
  const destinoVisible =
    paso === 'confirmar' && cotizacion
      ? { lat: cotizacion.destinoLat, lng: cotizacion.destinoLng }
      : paso === 'nuevo'
        ? destinoPunto
        : null;

  return (
    <div className="-mx-4 -mt-5 flex min-h-[calc(100dvh-4.5rem)] flex-col">
      <div className={`relative w-full shrink-0 ${mapaAlturaClass}`}>
        <MapaEnvioDynamic
          origen={origenVisible}
          destino={destinoVisible}
          rutaGeojson={rutaVisible}
          origenArrastrable={paso === 'nuevo' && (editandoOrigen || rol === 'particular')}
          destinoArrastrable={paso === 'nuevo' && Boolean(destinoPunto)}
          onOrigenDragEnd={handleOrigenDragEnd}
          onDestinoDragEnd={handleDestinoDragEnd}
          className="h-full w-full"
          ariaLabel="Mapa de envíos"
          centro={centroMapa}
          usarUbicacionUsuario
        />
      </div>

      <section
        aria-label={
          paso === 'inicio'
            ? 'Inicio de pedidos'
            : paso === 'nuevo'
              ? 'Nuevo envío'
              : 'Confirmar envío'
        }
        className="relative z-10 -mt-5 flex flex-1 flex-col gap-4 rounded-t-[20px] border-t border-border-hairline bg-surface-base px-4 pt-3 pb-6 shadow-[0_-8px_24px_rgba(18,26,20,0.12)]"
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-border-hairline" aria-hidden="true" />

        {paso === 'inicio' && (
          <div className="flex flex-1 flex-col justify-between gap-5">
            <header className="flex items-center gap-3">
              <CoatiLogo className="h-10 w-10 shrink-0" />
              <div className="min-w-0">
                <h1 className="truncate text-[20px] font-bold leading-tight text-ink-primary">
                  {comercio?.nombreComercio ?? `Hola, ${perfilNombre}`}
                </h1>
                <p className="truncate text-xs text-ink-secondary">
                  {comercio?.direccion ?? 'Envíos y mandados en moto'}
                </p>
              </div>
            </header>

            {rol === 'comercio' && cuentaCorriente && (
              <Link
                href="/cliente/gasto"
                className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-raised p-3.5 transition-colors hover:border-ink-secondary"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Cuenta corriente
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      cuentaCorriente.estado === 'habilitada'
                        ? cuentaCorriente.porcentajeUsado >= cuentaCorriente.umbralAvisoPct
                          ? 'bg-status-warning text-on-status-warning'
                          : 'bg-status-success text-on-action-primary'
                        : 'bg-status-error/15 text-status-error'
                    }`}
                  >
                    {cuentaCorriente.estado === 'habilitada'
                      ? 'Habilitada'
                      : cuentaCorriente.estado === 'pausada_vencimiento'
                        ? 'Pausada por vencimiento'
                        : 'Pausada'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-base font-bold text-ink-primary">
                    {formatArsFromCents(cuentaCorriente.saldoDeudorCentavos)}
                  </span>
                  <span className="text-xs text-ink-secondary">
                    de {formatArsFromCents(cuentaCorriente.topeCentavos)} ·{' '}
                    Disponible {formatArsFromCents(cuentaCorriente.disponibleCentavos)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-base">
                  <div
                    className={`h-full transition-all ${
                      cuentaCorriente.porcentajeUsado >= 100
                        ? 'bg-status-error'
                        : cuentaCorriente.porcentajeUsado >= cuentaCorriente.umbralAvisoPct
                          ? 'bg-status-warning'
                          : 'bg-status-success'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, cuentaCorriente.porcentajeUsado))}%` }}
                  />
                </div>
                {cuentaCorriente.saldoEnCursoCentavos > 0 && (
                  <p className="text-[11px] text-ink-secondary">
                    Incluye {formatArsFromCents(cuentaCorriente.saldoEnCursoCentavos)} en envíos en curso.
                  </p>
                )}
                {cuentaCorriente.saldoAFavorCentavos > 0 && (
                  <p className="text-[11px] font-medium text-status-success">
                    Saldo a favor: {formatArsFromCents(cuentaCorriente.saldoAFavorCentavos)}
                  </p>
                )}
              </Link>
            )}

            {enviosActivos.length === 0 ? (
              <div className="flex flex-col items-center rounded-[12px] bg-surface-raised px-4 py-6 text-center">
                <CoatiIllustration
                  className="mb-3 h-24 w-32"
                  label={`Coatí de ${MARCA} listo para llevar tu primer envío`}
                />
                <h2 className="text-[20px] font-bold text-ink-primary">
                  ¿A dónde lo llevamos?
                </h2>
                <p className="mt-1.5 max-w-[280px] text-sm text-ink-secondary">
                  Pedí tu primer envío en menos de un minuto.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-[20px] font-bold text-ink-primary">
                    ¿A dónde lo llevamos?
                  </h2>
                  <Link
                    href="/cliente/envios"
                    className="text-sm font-semibold text-ink-secondary underline-offset-2 hover:text-ink-primary hover:underline"
                  >
                    Ver todos ({enviosActivos.length})
                  </Link>
                </div>

                <ul className="flex flex-col gap-2">
                  {enviosActivos.slice(0, 3).map((envio) => {
                    const resumenMoto = envio.motociclistaId
                      ? resumenesMotociclistas[envio.motociclistaId]
                      : null;

                    return (
                    <li key={envio.id}>
                      <Link
                        href={`/cliente/envios/${envio.id}`}
                        className="flex min-h-[56px] items-center justify-between gap-3 rounded-[12px] border border-border-hairline bg-surface-raised px-3 py-2.5 transition-colors hover:border-ink-secondary"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-ink-primary">
                            {envio.destinoDireccion}
                          </p>
                          <p className="truncate text-xs text-ink-secondary">
                            {envio.descripcionPaquete} · Para {envio.destinatarioNombre}
                          </p>
                          {resumenMoto && (
                            <div className="mt-1">
                              <BadgeCalificacion resumen={resumenMoto} />
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className="rounded-full bg-surface-base px-2.5 py-0.5 text-xs font-semibold text-ink-primary border border-border-hairline">
                            {ESTADO_LABEL[envio.estado]}
                          </span>
                          {envio.pinVisible && (
                            <span className="font-mono text-xs font-bold text-ink-secondary">
                              PIN {envio.pinVisible}
                            </span>
                          )}
                        </div>
                      </Link>
                    </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setErrorGeneral(null);
                setPaso('nuevo');
              }}
              className="flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
            >
              Pedir moto
            </button>
          </div>
        )}

        {paso === 'nuevo' && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPaso('inicio')}
                aria-label="Volver al inicio"
                className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-[12px] bg-surface-raised text-ink-primary"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <h1 className="text-[20px] font-bold text-ink-primary">Nuevo envío</h1>
            </div>

            {/* Origen */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="input-origen"
                  className="text-sm font-semibold text-ink-primary"
                >
                  Origen
                </label>
                {rol === 'comercio' && comercioTieneCoords && !editandoOrigen && (
                  <button
                    type="button"
                    onClick={() => setEditandoOrigen(true)}
                    className="min-h-[48px] px-2 text-sm font-semibold text-brand-selva underline-offset-2 hover:underline"
                  >
                    Cambiar origen
                  </button>
                )}
              </div>

              {rol === 'comercio' && comercioTieneCoords && !editandoOrigen ? (
                <div className="flex items-center gap-2.5 rounded-[12px] border border-border-hairline bg-surface-raised px-3 py-3">
                  <MapPin className="h-5 w-5 shrink-0 text-brand-selva" aria-hidden="true" />
                  <span className="text-sm font-medium text-ink-primary">
                    {origenDireccion}
                  </span>
                </div>
              ) : (
                <div className="relative flex flex-col gap-2">
                  <input
                    id="input-origen"
                    type="text"
                    value={origenQuery}
                    onChange={(e) => handleOrigenInputChange(e.target.value)}
                    onFocus={() => setMostrarSugerenciasOrigen(true)}
                    placeholder="¿Desde dónde sale?"
                    className="h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary placeholder:text-ink-secondary focus:border-ink-primary focus:outline-none"
                  />

                  {origenBusquedaError && (
                    <p className="flex items-center gap-1.5 text-sm text-status-error" role="alert">
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{origenBusquedaError}</span>
                    </p>
                  )}

                  {mostrarSugerenciasOrigen && origenSugerencias.length > 0 && (
                    <div className="overflow-hidden rounded-[12px] border border-border-hairline bg-surface-base">
                      <ul
                        role="listbox"
                        aria-label="Sugerencias de origen"
                        className="flex flex-col divide-y divide-border-hairline"
                      >
                        {origenSugerencias.map((sug) => (
                          <li key={sug.id}>
                            <button
                              type="button"
                              onClick={() => seleccionarOrigen(sug)}
                              className="flex min-h-[48px] w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-ink-primary hover:bg-surface-raised"
                            >
                              <MapPin className="h-4 w-4 shrink-0 text-brand-selva" aria-hidden="true" />
                              <span>{sug.label}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      {origenSugerencias.some((s) => s.proveedor === 'google') && (
                        <p className="border-t border-border-hairline bg-surface-raised px-3 py-1.5 text-right text-[11px] font-medium text-ink-secondary">
                          Google Maps
                        </p>
                      )}
                    </div>
                  )}

                  {!origenEnZona && (
                    <p className="flex items-center gap-1.5 text-sm font-medium text-status-error" role="alert">
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{textoFueraDeZona}</span>
                    </p>
                  )}

                  {rol === 'comercio' && (
                    <div
                      role="radiogroup"
                      aria-label="¿Este punto es tu origen fijo o es eventual?"
                      className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-raised p-3"
                    >
                      <p className="text-sm font-semibold text-ink-primary">
                        ¿Este punto es tu origen fijo o es eventual?
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={modoOrigenComercio === 'fijo'}
                          onClick={() => setModoOrigenComercio('fijo')}
                          className={`min-h-[48px] rounded-[12px] border px-3 text-sm font-semibold transition-colors ${
                            modoOrigenComercio === 'fijo'
                              ? 'border-action-primary bg-action-primary text-on-action-primary'
                              : 'border-border-hairline bg-surface-base text-ink-primary'
                          }`}
                        >
                          Usar como origen fijo
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={modoOrigenComercio === 'eventual'}
                          onClick={() => setModoOrigenComercio('eventual')}
                          className={`min-h-[48px] rounded-[12px] border px-3 text-sm font-semibold transition-colors ${
                            modoOrigenComercio === 'eventual'
                              ? 'border-action-primary bg-action-primary text-on-action-primary'
                              : 'border-border-hairline bg-surface-base text-ink-primary'
                          }`}
                        >
                          Solo para este envío
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Destino */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="input-destino"
                className="text-sm font-semibold text-ink-primary"
              >
                ¿A dónde lo llevamos?
              </label>
              <input
                id="input-destino"
                type="text"
                value={destinoDireccion}
                onChange={(e) => handleDestinoInputChange(e.target.value)}
                onFocus={() => setMostrarSugerenciasDestino(true)}
                placeholder="Escribí la dirección de entrega"
                className="h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary placeholder:text-ink-secondary focus:border-ink-primary focus:outline-none"
              />

              {destinoBusquedaError && (
                <p className="flex items-center gap-1.5 text-sm text-status-error" role="alert">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{destinoBusquedaError}</span>
                </p>
              )}

              {mostrarSugerenciasDestino &&
                destinoDireccion.trim().length < 3 &&
                destinosRecientes.length > 0 && (
                  <div className="flex flex-col gap-1 rounded-[12px] border border-border-hairline bg-surface-base p-1.5">
                    <p className="px-2 pt-1 text-xs font-semibold text-ink-secondary">
                      Destinos recientes
                    </p>
                    <ul className="flex flex-col divide-y divide-border-hairline">
                      {destinosRecientes.map((rec, idx) => (
                        <li key={`${rec.direccion}-${idx}`}>
                          <button
                            type="button"
                            onClick={() => void seleccionarDestinoReciente(rec)}
                            className="flex min-h-[48px] w-full items-center gap-2.5 px-2 py-2 text-left text-sm text-ink-primary hover:bg-surface-raised"
                          >
                            <Navigation className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
                            <span>{rec.direccion}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              {mostrarSugerenciasDestino && destinoSugerencias.length > 0 && (
                <div className="overflow-hidden rounded-[12px] border border-border-hairline bg-surface-base">
                  <ul
                    role="listbox"
                    aria-label="Sugerencias de destino"
                    className="flex flex-col divide-y divide-border-hairline"
                  >
                    {destinoSugerencias.map((sug) => (
                      <li key={sug.id}>
                        <button
                          type="button"
                          onClick={() => void seleccionarDestinoSugerencia(sug)}
                          className="flex min-h-[48px] w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-ink-primary hover:bg-surface-raised"
                        >
                          <MapPin className="h-4 w-4 shrink-0 text-ink-primary" aria-hidden="true" />
                          <span>{sug.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {destinoSugerencias.some((s) => s.proveedor === 'google') && (
                    <p className="border-t border-border-hairline bg-surface-raised px-3 py-1.5 text-right text-[11px] font-medium text-ink-secondary">
                      Google Maps
                    </p>
                  )}
                </div>
              )}

              {destinoPunto && (
                <p className="text-xs text-ink-secondary">
                  Podés arrastrar el pin oscuro en el mapa para ajustar el punto exacto.
                </p>
              )}

              {!destinoEnZona && (
                <p className="flex items-center gap-1.5 text-sm font-medium text-status-error" role="alert">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{origenCiudadId ? MENSAJE_DESTINO_OTRA_CIUDAD : textoFueraDeZona}</span>
                </p>
              )}

              {destinoEnZona && destinoOtraCiudad && (
                <p className="flex items-center gap-1.5 text-sm font-medium text-status-error" role="alert">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{MENSAJE_DESTINO_OTRA_CIUDAD}</span>
                </p>
              )}
            </div>

            {/* ¿Qué es? */}
            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-ink-primary">¿Qué es?</span>
              <div className="flex flex-wrap gap-2">
                {CHIPS_PAQUETE.map((chip) => {
                  const activo = chipSeleccionado === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleChipClick(chip)}
                      aria-pressed={activo}
                      className={`min-h-[48px] rounded-full border px-4 text-sm font-semibold transition-colors ${
                        activo
                          ? 'border-action-primary bg-action-primary text-on-action-primary'
                          : 'border-border-hairline bg-surface-raised text-ink-primary'
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
              <input
                id="input-descripcion"
                type="text"
                aria-label="Descripción del paquete"
                value={descripcionPaquete}
                onChange={(e) => setDescripcionPaquete(e.target.value)}
                placeholder="Ej. Caja de remedios"
                className="h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary placeholder:text-ink-secondary focus:border-ink-primary focus:outline-none"
              />
            </div>

            {/* Destinatario */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-ink-primary">
                  ¿Quién recibe?
                </span>
                {rol === 'particular' && (
                  <button
                    type="button"
                    onClick={handleSoyYo}
                    className="min-h-[48px] rounded-[12px] bg-surface-raised px-3 text-sm font-semibold text-ink-primary border border-border-hairline"
                  >
                    Soy yo
                  </button>
                )}
              </div>
              <input
                id="input-destinatario-nombre"
                type="text"
                aria-label="Nombre de quien recibe"
                value={destinatarioNombre}
                onChange={(e) => setDestinatarioNombre(e.target.value)}
                placeholder="Nombre de quien recibe"
                className="h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary placeholder:text-ink-secondary focus:border-ink-primary focus:outline-none"
              />
              <input
                id="input-destinatario-telefono"
                type="tel"
                aria-label="Teléfono de quien recibe"
                value={destinatarioTelefono}
                onChange={(e) => setDestinatarioTelefono(e.target.value)}
                placeholder="Teléfono (ej. 3757401122)"
                className="h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary placeholder:text-ink-secondary focus:border-ink-primary focus:outline-none"
              />
            </div>

            {errorGeneral && (
              <p
                className="flex items-center gap-2 rounded-[12px] border border-status-error/30 bg-status-error/10 p-3 text-sm font-medium text-status-error"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorGeneral}</span>
              </p>
            )}

            <button
              type="button"
              disabled={!puedeCotizar}
              onClick={handleVerPrecio}
              className="flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {cargando ? 'Calculando precio…' : 'Ver precio'}
            </button>
          </div>
        )}

        {paso === 'confirmar' && cotizacion && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setAvisoPrecioCambio(null);
                  setErrorGeneral(null);
                  setPaso('nuevo');
                }}
                aria-label="Volver a editar envío"
                className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-[12px] bg-surface-raised text-ink-primary"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <h1 className="text-[20px] font-bold text-ink-primary">Confirmar envío</h1>
            </div>

            <div className="flex flex-col gap-1 rounded-[12px] bg-surface-raised p-3 text-sm">
              <p className="font-semibold text-ink-primary">{cotizacion.origenDireccion}</p>
              <p className="text-ink-secondary">→ {cotizacion.destinoDireccion}</p>
              <p className="mt-1 text-xs text-ink-secondary">
                {(cotizacion.distanciaM / 1000).toFixed(1)} km · {descripcionPaquete} · Para{' '}
                {destinatarioNombre}
              </p>
            </div>

            {avisoPrecioCambio && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-[12px] border border-brand-ocre bg-brand-ocre/20 p-3 text-sm font-semibold text-ink-primary"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{avisoPrecioCambio}</span>
              </div>
            )}

            <div className="flex flex-col gap-2.5 rounded-[12px] border border-border-hairline p-4">
              {cotizacion.enFranjaCritica && (
                <div className="flex items-center">
                  <span className="inline-flex items-center rounded-full bg-brand-ocre px-3 py-1 text-xs font-semibold text-on-status-warning">
                    Recargo +{formatArsFromCents(cotizacion.recargoCentavos)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-secondary">Precio base</span>
                <span className="font-semibold text-ink-primary">
                  {formatArsFromCents(cotizacion.precioBaseCentavos)}
                </span>
              </div>

              {cotizacion.enFranjaCritica && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-ink-secondary">Recargo</span>
                  <span className="font-semibold text-ink-primary">
                    {formatArsFromCents(cotizacion.recargoCentavos)}
                  </span>
                </div>
              )}

              <div className="mt-1 flex items-baseline justify-between border-t border-border-hairline pt-2.5">
                <span className="text-base font-semibold text-ink-primary">Total</span>
                <span className="text-[32px] font-bold leading-[1.1] text-ink-primary">
                  {formatArsFromCents(cotizacion.precioCentavos)}
                </span>
              </div>
            </div>

            {errorGeneral && (
              <p
                className="flex items-center gap-2 rounded-[12px] border border-status-error/30 bg-status-error/10 p-3 text-sm font-medium text-status-error"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorGeneral}</span>
              </p>
            )}

            {rol === 'comercio' && !ccMotivoPagoConfirmar ? (
              <div className="flex flex-col gap-2">
                <p className="text-center text-xs text-ink-secondary">
                  Se suma a tu cuenta corriente.
                  {cuentaCorriente
                    ? ` Disponible después de este envío: ${formatArsFromCents(
                        Math.max(
                          0,
                          cuentaCorriente.topeCentavos -
                            Math.max(
                              0,
                              cuentaCorriente.saldoDeudorCentavos -
                                cuentaCorriente.saldoAFavorCentavos +
                                cotizacion.precioCentavos
                            )
                        )
                      )}.`
                    : ''}
                </p>
                <button
                  type="button"
                  disabled={cargando}
                  onClick={handlePedirMoto}
                  className="flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {cargando ? 'Pidiendo moto…' : 'Pedir moto'}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {rol === 'comercio' && ccMotivoPagoConfirmar && cuentaCorriente && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-[12px] border border-brand-ocre bg-brand-ocre/20 p-3 text-sm text-ink-primary"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col gap-0.5">
                      <p className="font-semibold">
                        {ccMotivoPagoConfirmar === 'tope_excedido'
                          ? 'Llegaste al tope de tu cuenta corriente'
                          : ccMotivoPagoConfirmar === 'cuenta_pausada_vencimiento'
                            ? 'Tu cuenta corriente está pausada por vencimiento'
                            : 'Tu cuenta corriente está pausada'}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Saldo deudor: {formatArsFromCents(cuentaCorriente.saldoDeudorCentavos)} sobre{' '}
                        {formatArsFromCents(cuentaCorriente.topeCentavos)}. Pagás este envío con
                        Mercado Pago y no suma a tu cuenta corriente.
                      </p>
                    </div>
                  </div>
                )}
                <p className="text-center text-xs text-ink-secondary">
                  Pagás con Mercado Pago antes de buscar moto.
                </p>
                <button
                  type="button"
                  disabled={cargando}
                  onClick={handlePedirMoto}
                  className="flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {cargando ? 'Iniciando pago…' : 'Pagar y pedir moto'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
