import type { RutaGeoJson } from '@/lib/geo';
import type { EstadoEnvio } from '@/modules/envios/types';

export type EstadoMotociclista = {
  perfilId: string;
  nombre: string;
  disponible: boolean;
  datosPrivadosCompletos: boolean;
  suspendidoAdmin: boolean;
  suspendidoHasta: string | null;
  lat: number | null;
  lng: number | null;
  ubicacionActualizadaEn: string | null;
  enZona: boolean | null;
  elegible: boolean;
};

export type DisponibilidadResultado = {
  disponible: boolean;
  datosPrivadosCompletos: boolean;
  suspendidoAdmin: boolean;
  suspendidoHasta: string | null;
  lat: number | null;
  lng: number | null;
  enZona: boolean | null;
  actualizadoEn: string | null;
};

export type OfertaCercana = {
  ofertaId: string;
  envioId: string;
  origenDireccion: string;
  origenLat: number;
  origenLng: number;
  destinoDireccion: string;
  destinoLat: number;
  destinoLng: number;
  distanciaAlOrigenM: number;
  distanciaEnvioM: number;
  duracionSeg: number;
  gananciaMotociclistaCentavos: number;
  recargoCentavos: number;
  enFranjaCritica: boolean;
  descripcionPaquete: string;
  buscandoDesde: string;
  radioVigenteM: number;
};

export type EnvioActivoMotociclista = {
  id: string;
  estado: EstadoEnvio;
  origenDireccion: string;
  origenLat: number;
  origenLng: number;
  destinoDireccion: string;
  destinoLat: number;
  destinoLng: number;
  distanciaM: number;
  duracionSeg: number;
  rutaGeojson: RutaGeoJson | null;
  descripcionPaquete: string;
  gananciaMotociclistaCentavos: number;
  recargoCentavos: number;
  enFranjaCritica: boolean;
  aceptadoEn: string | null;
  retiradoEn: string | null;
  clienteNombre: string;
  comercioNombre: string | null;
  clienteTelefono: string | null;
  destinatarioNombre: string;
  destinatarioTelefono: string | null;
  pinIntentosFallidos: number;
  pinMaxIntentos: number;
  pinIntentosRestantes: number;
  pinBloqueado: boolean;
};
