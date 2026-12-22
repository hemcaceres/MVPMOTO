import type { Database } from '@/lib/database.types';
import type { LatLng, RutaGeoJson } from '@/lib/geo';

export type { LatLng, RutaGeoJson };

export type EstadoEnvio = Database['public']['Enums']['estado_envio'];
export type RolClienteEnvio = 'comercio' | 'particular';

export type SugerenciaDireccion = {
  id: string;
  label: string;
  lat: number;
  lng: number;
};

export type SugerenciaDireccionPlace = {
  id: string;
  placeId: string | null;
  label: string;
  textoPrincipal?: string;
  textoSecundario?: string;
  lat: number | null;
  lng: number | null;
  proveedor: 'google' | 'ors';
};

export type DetalleDireccionPlace = {
  placeId: string | null;
  direccion: string;
  lat: number;
  lng: number;
  proveedor: 'google' | 'ors';
};

export type CotizacionEnvio = {
  cotizacionId: string;
  origenDireccion: string;
  origenLat: number;
  origenLng: number;
  origenPlaceId?: string | null;
  destinoDireccion: string;
  destinoLat: number;
  destinoLng: number;
  destinoPlaceId?: string | null;
  distanciaM: number;
  duracionSeg: number;
  rutaGeojson: RutaGeoJson;
  precioBaseCentavos: number;
  recargoCentavos: number;
  precioCentavos: number;
  comisionCentavos: number;
  gananciaMotociclistaCentavos: number;
  cargoCancelacionCentavos: number;
  enFranjaCritica: boolean;
  expiraEn: string;
};

export type ModalidadPagoEnvio = 'cuenta_corriente' | 'mercado_pago';
export type MotivoPagoEnvio =
  | 'cuenta_pausada_manual'
  | 'cuenta_pausada_vencimiento'
  | 'tope_excedido'
  | null;

export type EnvioCreado = {
  envioId: string;
  estado: EstadoEnvio;
  modalidadPago?: ModalidadPagoEnvio;
  motivoPagoEnvio?: MotivoPagoEnvio;
  saldoDeudorCentavos?: number | null;
  topeCentavos?: number | null;
  pinVisible: string | null;
  precioCentavos: number;
  recargoCentavos: number;
  enFranjaCritica: boolean;
  buscandoDesde: string | null;
  creadoEn?: string;
};

export type EnvioClienteResumen = {
  id: string;
  tipoCliente: RolClienteEnvio;
  estado: EstadoEnvio;
  origenDireccion: string;
  origenLat?: number | null;
  origenLng?: number | null;
  destinoDireccion: string;
  destinoLat?: number | null;
  destinoLng?: number | null;
  distanciaM: number;
  duracionSeg: number;
  rutaGeojson?: RutaGeoJson | null;
  descripcionPaquete: string;
  destinatarioNombre: string;
  destinatarioTelefono: string | null;
  precioBaseCentavos: number;
  recargoCentavos: number;
  precioCentavos: number;
  cargoCancelacionCentavos: number;
  enFranjaCritica: boolean;
  mpPreferenceId?: string | null;
  buscandoDesde: string | null;
  aceptadoEn?: string | null;
  retiradoEn?: string | null;
  finalizadoEn?: string | null;
  creadoEn: string;
  pinVisible: string | null;
  pinBloqueado?: boolean;
  motociclistaNombre?: string | null;
  motociclistaId?: string | null;
  motociclistaTelefono?: string | null;
  motociclistaLat?: number | null;
  motociclistaLng?: number | null;
  motociclistaRumbo?: number | null;
  motociclistaActualizadoEn?: string | null;
  reembolsoEstado?: string | null;
  reembolsoMontoCentavos?: number | null;
  reembolsoMotivo?: string | null;
  ultimoPagoEstado?: string | null;
  cancelacionMotivo?: string | null;
  cancelacionEstadoAnterior?: EstadoEnvio | null;
};

export type SeguimientoVivoCliente = {
  envioId: string;
  estado: EstadoEnvio;
  motociclistaNombre: string | null;
  aceptadoEn: string | null;
  retiradoEn: string | null;
  finalizadoEn: string | null;
  cargoCancelacionCentavos: number;
  pinBloqueado: boolean;
  motociclistaId: string | null;
  motociclistaTelefono: string | null;
  motociclistaLat: number | null;
  motociclistaLng: number | null;
  motociclistaRumbo: number | null;
  motociclistaActualizadoEn: string | null;
  reembolsoEstado: string | null;
  reembolsoMontoCentavos: number | null;
  reembolsoMotivo: string | null;
  ultimoPagoEstado: string | null;
  cancelacionMotivo?: string | null;
  cancelacionEstadoAnterior?: EstadoEnvio | null;
};

export type RetiroEnvioResultado = {
  envioId: string;
  estado: EstadoEnvio;
  retiradoEn: string;
  destinatarioTelefono: string | null;
};

export type EntregaEnvioResultado = {
  envioId: string;
  estado: EstadoEnvio;
  finalizadoEn: string;
  gananciaMotociclistaCentavos: number;
  recargoCentavos: number;
  precioCentavos: number;
  enFranjaCritica: boolean;
  origenDireccion: string;
  destinoDireccion: string;
  descripcionPaquete: string;
};

export type PinErrorEstado = {
  intentosFallidos: number;
  intentosRestantes: number;
  maxIntentos: number;
  pinBloqueado: boolean;
};

export type NoEntregadoResultado = {
  envioId: string;
  estado: EstadoEnvio;
  finalizadoEn: string;
  origenDireccion: string;
  origenLat: number;
  origenLng: number;
  destinoDireccion: string;
  gananciaMotociclistaCentavos: number;
  recargoCentavos: number;
  enFranjaCritica: boolean;
};

export type DestinoReciente = {
  direccion: string;
  lat: number;
  lng: number;
  placeId?: string | null;
  requiereRefresco?: boolean;
  creadoEn?: string;
};

export type OrigenComercioInfo = {
  nombreComercio?: string;
  direccion: string;
  lat: number | null;
  lng: number | null;
  placeId?: string | null;
  coordsActualizadasAt?: string | null;
};
