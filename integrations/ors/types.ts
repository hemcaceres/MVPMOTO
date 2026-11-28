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

export type ResultadoRuta = {
  distanciaM: number;
  duracionSeg: number;
  rutaGeojson: RutaGeoJson;
};

export class OrsError extends Error {
  readonly code: 'ORS_INDISPONIBLE' | 'ORS_SIN_RUTA';

  constructor(code: 'ORS_INDISPONIBLE' | 'ORS_SIN_RUTA', message: string) {
    super(message);
    this.name = 'OrsError';
    this.code = code;
  }
}
