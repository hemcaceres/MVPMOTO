import type { LatLng, ResultadoRuta, RutaGeoJson } from '@/integrations/ors';

export type { LatLng, ResultadoRuta, RutaGeoJson };

export type ServicioGoogleMaps = 'maps_js' | 'autocomplete' | 'place_details' | 'routes';

export type ProveedorGeo = 'google' | 'ors';

export type SugerenciaPlace = {
  id: string;
  placeId: string | null;
  label: string;
  textoPrincipal?: string;
  textoSecundario?: string;
  lat: number | null;
  lng: number | null;
  proveedor: ProveedorGeo;
};

export type DetalleLugar = {
  placeId: string;
  direccion: string;
  lat: number;
  lng: number;
  proveedor: ProveedorGeo;
};

export class GoogleMapsError extends Error {
  readonly code: 'GOOGLE_MAPS_INDISPONIBLE' | 'GOOGLE_MAPS_SIN_RUTA' | 'GOOGLE_MAPS_LUGAR_INVALIDO';
  readonly status?: number;

  constructor(
    code: 'GOOGLE_MAPS_INDISPONIBLE' | 'GOOGLE_MAPS_SIN_RUTA' | 'GOOGLE_MAPS_LUGAR_INVALIDO',
    message: string,
    status?: number
  ) {
    super(message);
    this.name = 'GoogleMapsError';
    this.code = code;
    this.status = status;
  }
}
