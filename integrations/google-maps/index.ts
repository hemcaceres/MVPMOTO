import {
  autocompleteGoogleLive,
  calcularRutaGoogleLive,
  placeDetailsGoogleLive,
  type GoogleClientOptions,
} from './client';
import {
  autocompleteGoogleStub,
  calcularRutaGoogleStub,
  placeDetailsGoogleStub,
  SIMULAR_ERROR_GOOGLE_TOKEN,
} from './stub';
import {
  GoogleMapsError,
  type DetalleLugar,
  type LatLng,
  type ResultadoRuta,
  type SugerenciaPlace,
} from './types';

export { GoogleMapsError, SIMULAR_ERROR_GOOGLE_TOKEN };
export type {
  DetalleLugar,
  LatLng,
  ProveedorGeo,
  ResultadoRuta,
  RutaGeoJson,
  ServicioGoogleMaps,
  SugerenciaPlace,
} from './types';

export function getGoogleMapsServerConfig(): { mode: 'stub' | 'live'; apiKey: string } {
  const apiKey = (process.env.GOOGLE_MAPS_SERVER_KEY ?? '').trim();
  const mode = process.env.GOOGLE_MAPS_MODE === 'live' && apiKey.length > 0 ? 'live' : 'stub';
  return { mode, apiKey };
}

export async function autocompleteGoogle(
  query: string,
  options?: GoogleClientOptions
): Promise<SugerenciaPlace[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) {
    return [];
  }

  if (trimmed.includes(SIMULAR_ERROR_GOOGLE_TOKEN)) {
    throw new GoogleMapsError(
      'GOOGLE_MAPS_INDISPONIBLE',
      'Error simulado en Google Places Autocomplete.'
    );
  }

  const { mode, apiKey } = getGoogleMapsServerConfig();
  if (mode === 'live') {
    return autocompleteGoogleLive(trimmed, apiKey, options);
  }

  return autocompleteGoogleStub(trimmed);
}

export async function placeDetailsGoogle(
  placeId: string,
  options?: GoogleClientOptions
): Promise<DetalleLugar> {
  const trimmed = placeId.trim();
  if (!trimmed) {
    throw new GoogleMapsError('GOOGLE_MAPS_LUGAR_INVALIDO', 'Falta el identificador del lugar.');
  }

  if (trimmed.includes(SIMULAR_ERROR_GOOGLE_TOKEN)) {
    throw new GoogleMapsError(
      'GOOGLE_MAPS_INDISPONIBLE',
      'Error simulado en Google Place Details.'
    );
  }

  const { mode, apiKey } = getGoogleMapsServerConfig();
  if (mode === 'live') {
    return placeDetailsGoogleLive(trimmed, apiKey, options);
  }

  return placeDetailsGoogleStub(trimmed);
}

export async function calcularRutaGoogle(
  origen: LatLng,
  destino: LatLng,
  options?: GoogleClientOptions
): Promise<ResultadoRuta> {
  const { mode, apiKey } = getGoogleMapsServerConfig();
  if (mode === 'live') {
    return calcularRutaGoogleLive(origen, destino, apiKey, options);
  }

  return calcularRutaGoogleStub(origen, destino);
}
