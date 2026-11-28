import type { Database } from '@/lib/database.types';

export type EstadoEnvio = Database['public']['Enums']['estado_envio'];
export type RolClienteEnvio = 'comercio' | 'particular';

export type LatLng = {
  lat: number;
  lng: number;
};

export type SugerenciaDireccion = {
  id: string;
  label: string;
  lat: number;
  lng: number;
};

export type RutaGeoJson = {
  type: 'LineString';
  coordinates: [number, number][];
};

export type CotizacionEnvio = {
  cotizacionId: string;
  origenDireccion: string;
  origenLat: number;
  origenLng: number;
  destinoDireccion: string;
  destinoLat: number;
  destinoLng: number;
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

export type EnvioCreado = {
  envioId: string;
  estado: EstadoEnvio;
  pinVisible: string;
  precioCentavos: number;
  recargoCentavos: number;
  enFranjaCritica: boolean;
  buscandoDesde: string;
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
  destinatarioTelefono: string;
  precioBaseCentavos: number;
  recargoCentavos: number;
  precioCentavos: number;
  enFranjaCritica: boolean;
  buscandoDesde: string | null;
  creadoEn: string;
  pinVisible: string | null;
};

export type DestinoReciente = {
  direccion: string;
  lat: number;
  lng: number;
  creadoEn?: string;
};

export type OrigenComercioInfo = {
  nombreComercio?: string;
  direccion: string;
  lat: number | null;
  lng: number | null;
};
