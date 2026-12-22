import type { Database } from '@/lib/database.types';

export type EstadoEnvioAdmin = Database['public']['Enums']['estado_envio'];
export type RolUsuarioAdmin = Database['public']['Enums']['rol_usuario'];
export type FiltroMotociclistasAdmin = 'todos' | 'disponibles' | 'suspendidos' | 'con_envio_activo';
export type EstadoLiquidacionComercioAdmin = 'pendiente' | 'facturado' | 'pagado';
export type SentidoMovimientoAdmin = 'debe' | 'haber';

export type ResumenOperativoAdmin = {
  enviosActivos: number;
  enviosPendientePago: number;
  enviosBuscando: number;
  enviosAceptado: number;
  enviosRetirado: number;
  enviosNoEntregado: number;
  motociclistasDisponibles: number;
  motociclistasSuspendidos: number;
  reembolsosFallidos: number;
  tareasSalientesFallidas: number;
};

export type EnvioListadoAdminItem = {
  id: string;
  estado: EstadoEnvioAdmin;
  tipoCliente: 'comercio' | 'particular';
  clienteId: string;
  clienteNombre: string;
  comercioNombre: string | null;
  motociclistaId: string | null;
  motociclistaNombre: string | null;
  origenDireccion: string;
  destinoDireccion: string;
  destinatarioNombre: string;
  descripcionPaquete: string;
  precioCentavos: number;
  cargoCancelacionCentavos: number;
  enFranjaCritica: boolean;
  pinBloqueado: boolean;
  tieneReembolsoFallido: boolean;
  tieneTareaFallida: boolean;
  buscandoDesde: string | null;
  aceptadoEn: string | null;
  retiradoEn: string | null;
  finalizadoEn: string | null;
  creadoEn: string;
  ciudadCodigo: string | null;
  ciudadNombre: string | null;
};

export type ListadoEnviosAdminData = {
  total: number;
  limite: number;
  offset: number;
  items: EnvioListadoAdminItem[];
};

export type DetalleEnvioAdmin = {
  envio: {
    id: string;
    estado: EstadoEnvioAdmin;
    tipoCliente: 'comercio' | 'particular';
    clienteId: string;
    clienteNombre: string;
    clienteTelefono: string | null;
    comercioNombre: string | null;
    motociclistaId: string | null;
    motociclistaNombre: string | null;
    motociclistaTelefono: string | null;
    origenDireccion: string;
    destinoDireccion: string;
    distanciaM: number;
    duracionSeg: number;
    descripcionPaquete: string;
    destinatarioNombre: string;
    destinatarioTelefono: string;
    precioBaseCentavos: number;
    recargoCentavos: number;
    precioCentavos: number;
    comisionCentavos: number;
    gananciaMotociclistaCentavos: number;
    cargoCancelacionCentavos: number;
    enFranjaCritica: boolean;
    buscandoDesde: string | null;
    aceptadoEn: string | null;
    retiradoEn: string | null;
    finalizadoEn: string | null;
    creadoEn: string;
  };
  pinEstado: {
    intentosFallidos: number;
    maxIntentosPin: number;
    pinBloqueado: boolean;
  };
  eventos: Array<{
    id: string;
    estadoAnterior: EstadoEnvioAdmin | null;
    estadoNuevo: EstadoEnvioAdmin;
    actorId: string | null;
    actorRol: RolUsuarioAdmin | null;
    motivo: string | null;
    creadoEn: string;
  }>;
  ofertas: Array<{
    id: string;
    motociclistaId: string;
    motociclistaNombre: string;
    estado: string;
    distanciaAlOrigenM: number;
    radioAplicadoM: number;
    creadoEn: string;
  }>;
  pagos: Array<{
    id: string;
    mpPaymentId: string;
    mpPreferenceId: string | null;
    estado: string;
    estadoDetalle: string | null;
    montoCentavos: number;
    moneda: string;
    esTardio: boolean;
    esDuplicado: boolean;
    esMontoDivergente: boolean;
    creadoEn: string;
  }>;
  reembolsos: Array<{
    id: string;
    pagoId: string;
    motivo: string;
    montoCentavos: number;
    estado: string;
    idempotencyKey: string;
    mpRefundId: string | null;
    errorDetalle: string | null;
    intentos: number;
    creadoEn: string;
    actualizadoEn: string;
  }>;
  movimientos: Array<{
    id: string;
    perfilId: string | null;
    tipo: string;
    sentido: SentidoMovimientoAdmin;
    montoCentavos: number;
    nota: string | null;
    creadoEn: string;
  }>;
  tareasSalientes: Array<{
    id: string;
    tipo: string;
    estado: string;
    intentos: number;
    maxIntentos: number;
    ultimoError: string | null;
    disponibleEn: string;
    procesadaEn: string | null;
    creadoEn: string;
  }>;
};

export type ForzarEstadoAdminResult = {
  envioId: string;
  estadoAnterior: EstadoEnvioAdmin;
  estadoNuevo: EstadoEnvioAdmin;
  liquidado: boolean;
  reembolsoId: string | null;
  montoReembolsoCentavos: number | null;
};

export type MotociclistaListadoAdminItem = {
  perfilId: string;
  nombre: string;
  disponible: boolean;
  datosPrivadosCompletos: boolean;
  suspendidoAdmin: boolean;
  suspendidoHasta: string | null;
  ultimaSuspensionFin: string | null;
  dniEnmascarado: string | null;
  envioActivoId: string | null;
  envioActivoEstado: EstadoEnvioAdmin | null;
  cancelacionesRecientes: number;
  creadoEn: string;
};

export type ListadoMotociclistasAdminData = {
  total: number;
  limite: number;
  offset: number;
  items: MotociclistaListadoAdminItem[];
};

export type MotociclistaDetalleAdmin = {
  perfilId: string;
  nombre: string;
  telefono: string | null;
  disponible: boolean;
  datosPrivadosCompletos: boolean;
  suspendidoAdmin: boolean;
  suspendidoHasta: string | null;
  ultimaSuspensionFin: string | null;
  dniNumero: string | null;
  dniFotoPath: string | null;
  cvuCbu: string | null;
  envioActivo: {
    id: string;
    estado: EstadoEnvioAdmin;
    origenDireccion: string;
    destinoDireccion: string;
  } | null;
  cancelacionesRecientes: number;
  saldoPendienteCentavos: number;
  historialReciente: Array<{
    id: string;
    estado: EstadoEnvioAdmin;
    origenDireccion: string;
    destinoDireccion: string;
    gananciaMotociclistaCentavos: number;
    creadoEn: string;
    finalizadoEn: string | null;
  }>;
};

export type SuspensionMotociclistaResult = {
  perfilId: string;
  suspendidoAdmin: boolean;
  suspendidoHasta: string | null;
  ultimaSuspensionFin: string | null;
  disponible: boolean;
  tieneEnvioActivo: boolean;
  envioActivoId: string | null;
};

export type LiquidacionMotociclistaItem = {
  perfilId: string;
  nombre: string;
  netoCentavos: number;
  cantidadViajes: number;
  cantidadMovimientos: number;
  liquidacionId: string | null;
  transferido: boolean;
  transferidoEn: string | null;
  referencia: string | null;
  nota: string | null;
};

export type ListadoLiquidacionesMotociclistasData = {
  periodoDesde: string;
  periodoHasta: string;
  items: LiquidacionMotociclistaItem[];
};

export type CuentaCorrienteComercioItem = {
  perfilId: string;
  nombreComercio: string;
  cuit: string;
  contactoNombre: string;
  netoCentavos: number;
  cantidadEnvios: number;
  cantidadMovimientos: number;
  liquidacionId: string | null;
  estado: EstadoLiquidacionComercioAdmin;
  facturadoEn: string | null;
  pagadoEn: string | null;
  referencia: string | null;
  nota: string | null;
};

export type ListadoCuentasCorrientesData = {
  mesInicio: string;
  mesFin: string;
  esCerrado: boolean;
  items: CuentaCorrienteComercioItem[];
};

export type MovimientoAdminItem = {
  id: string;
  envioId: string | null;
  perfilId: string | null;
  perfilNombre: string | null;
  perfilRol: RolUsuarioAdmin | null;
  tipo: string;
  sentido: SentidoMovimientoAdmin;
  montoCentavos: number;
  nota: string | null;
  creadoEn: string;
};

export type ListadoMovimientosAdminData = {
  total: number;
  limite: number;
  offset: number;
  items: MovimientoAdminItem[];
};

export type ReembolsoAdminItem = {
  id: string;
  envioId: string;
  pagoId: string;
  clienteNombre: string;
  motivo: string;
  montoCentavos: number;
  estado: string;
  idempotencyKey: string;
  mpRefundId: string | null;
  errorDetalle: string | null;
  intentos: number;
  creadoEn: string;
  actualizadoEn: string;
};

export type ListadoReembolsosAdminData = {
  total: number;
  limite: number;
  offset: number;
  items: ReembolsoAdminItem[];
};

export type FranjaCriticaConfig = {
  dias: number[];
  desde: string;
  hasta: string;
};

export type PolygonGeoJson = {
  type: 'Polygon';
  coordinates: number[][][];
};

export type ServicioGoogleMapsAdmin = 'maps_js' | 'autocomplete' | 'place_details' | 'routes';

export type UsoServicioGoogleMapsItem = {
  servicio: ServicioGoogleMapsAdmin;
  usos: number;
  umbral: number;
  avisoEnviadoAt: string | null;
  enRespaldo: boolean;
};

export type UsoGoogleMapsAdminData = {
  mes: string;
  usarGoogleMaps: boolean;
  respaldoAlLimiteGratis: boolean;
  servicios: UsoServicioGoogleMapsItem[];
};

export type ConfigAdminData = {
  radioInicialM: number;
  radioPasoM: number;
  radioPasoMinutos: number;
  expiracionBuscandoMinutos: number;
  expiracionPendientePagoMinutos: number;
  suspensionUmbralCancelaciones: number;
  suspensionVentanaDias: number;
  suspensionDuracionHoras: number;
  maxIntentosPin: number;
  ubicacionFrescuraSeg: number;
  usarGoogleMaps: boolean;
  respaldoAlLimiteGratis: boolean;
  costoMpPorcentaje: number;
  ccTopeGeneralCentavos: number;
  ccDiaVencimiento: number;
  ccUmbralAvisoPct: number;
  actualizadoEn: string;
};

export type TarifasCiudad = {
  tarifaPorKmCentavos: number;
  precioMinimoCentavos: number;
  porcentajeComision: number;
  recargoFranjaCentavos: number;
  cargoCancelacionCentavos: number;
  franjasCriticas: FranjaCriticaConfig[];
};

export type CiudadAdmin = TarifasCiudad & {
  id: string;
  codigo: string;
  nombre: string;
  provincia: string;
  activa: boolean;
  centroLat: number;
  centroLng: number;
  zoom: number;
  zonaServicioGeojson: PolygonGeoJson;
  zonaAreaKm2: number;
  actualizadoEn: string;
};

export type CuentaAjusteAdmin = {
  perfilId: string;
  nombre: string;
  rol: 'comercio' | 'motociclista';
  nombreComercio: string | null;
  cuit: string | null;
};
