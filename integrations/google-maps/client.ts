import {
  GoogleMapsError,
  type DetalleLugar,
  type LatLng,
  type ResultadoRuta,
  type SugerenciaPlace,
} from './types';

const PLACES_AUTOCOMPLETE_URL = 'https://places.googleapis.com/v1/places:autocomplete';
const PLACES_DETAILS_BASE_URL = 'https://places.googleapis.com/v1/places';
const ROUTES_COMPUTE_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const GOOGLE_TIMEOUT_MS = 8000;

export type GoogleClientOptions = {
  timeoutMs?: number;
  foco?: LatLng | null;
  sessionToken?: string | null;
  fetchImpl?: typeof fetch;
};

type AutocompleteApiResponse = {
  suggestions?: Array<{
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: {
        mainText?: { text?: string };
        secondaryText?: { text?: string };
      };
    };
  }>;
};

type PlaceDetailsApiResponse = {
  id?: string;
  formattedAddress?: string;
  location?: {
    latitude?: number;
    longitude?: number;
  };
};

type ComputeRoutesApiResponse = {
  routes?: Array<{
    distanceMeters?: number;
    duration?: string;
    polyline?: {
      encodedPolyline?: string;
    };
  }>;
};

/** Decodifica una polyline estándar (precisión 1e-5) a coordenadas GeoJSON [lng, lat]. */
export function decodeEncodedPolyline(encoded: string): [number, number][] {
  const coordinates: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) break;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    coordinates.push([lng / 1e5, lat / 1e5]);
  }

  return coordinates;
}

export async function autocompleteGoogleLive(
  query: string,
  apiKey: string,
  options?: GoogleClientOptions
): Promise<SugerenciaPlace[]> {
  const timeoutMs = options?.timeoutMs ?? GOOGLE_TIMEOUT_MS;
  const fetchFn = options?.fetchImpl ?? fetch;

  const body: Record<string, unknown> = {
    input: query,
    includedRegionCodes: ['ar'],
    languageCode: 'es',
    regionCode: 'AR',
  };

  if (options?.sessionToken && options.sessionToken.trim()) {
    body.sessionToken = options.sessionToken.trim();
  }

  const foco = options?.foco;
  if (foco && Number.isFinite(foco.lat) && Number.isFinite(foco.lng)) {
    body.locationBias = {
      circle: {
        center: { latitude: foco.lat, longitude: foco.lng },
        radius: 25000.0,
      },
    };
  }

  let json: AutocompleteApiResponse;
  try {
    const res = await fetchFn(PLACES_AUTOCOMPLETE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      throw new GoogleMapsError(
        'GOOGLE_MAPS_INDISPONIBLE',
        `Google Places Autocomplete respondió HTTP ${res.status}.`,
        res.status
      );
    }

    json = (await res.json()) as AutocompleteApiResponse;
  } catch (error) {
    if (error instanceof GoogleMapsError) throw error;
    throw new GoogleMapsError(
      'GOOGLE_MAPS_INDISPONIBLE',
      'No pudimos consultar Google Places Autocomplete.'
    );
  }

  const suggestions = json.suggestions ?? [];
  return suggestions
    .map((s) => s.placePrediction)
    .filter((p): p is NonNullable<typeof p> => Boolean(p && p.placeId && p.text?.text))
    .slice(0, 6)
    .map((p) => ({
      id: p.placeId!,
      placeId: p.placeId!,
      label: p.text!.text!,
      textoPrincipal: p.structuredFormat?.mainText?.text,
      textoSecundario: p.structuredFormat?.secondaryText?.text,
      lat: null,
      lng: null,
      proveedor: 'google' as const,
    }));
}

export async function placeDetailsGoogleLive(
  placeId: string,
  apiKey: string,
  options?: GoogleClientOptions
): Promise<DetalleLugar> {
  const timeoutMs = options?.timeoutMs ?? GOOGLE_TIMEOUT_MS;
  const fetchFn = options?.fetchImpl ?? fetch;

  const params = new URLSearchParams();
  if (options?.sessionToken && options.sessionToken.trim()) {
    params.set('sessionToken', options.sessionToken.trim());
  }
  const qs = params.toString();
  const url = `${PLACES_DETAILS_BASE_URL}/${encodeURIComponent(placeId)}${qs ? `?${qs}` : ''}`;

  let json: PlaceDetailsApiResponse;
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'id,formattedAddress,location',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      throw new GoogleMapsError(
        'GOOGLE_MAPS_INDISPONIBLE',
        `Google Place Details respondió HTTP ${res.status}.`,
        res.status
      );
    }

    json = (await res.json()) as PlaceDetailsApiResponse;
  } catch (error) {
    if (error instanceof GoogleMapsError) throw error;
    throw new GoogleMapsError(
      'GOOGLE_MAPS_INDISPONIBLE',
      'No pudimos obtener el detalle del lugar en Google Maps.'
    );
  }

  const lat = json.location?.latitude;
  const lng = json.location?.longitude;
  const direccion = json.formattedAddress?.trim();

  if (typeof lat !== 'number' || typeof lng !== 'number' || !direccion) {
    throw new GoogleMapsError(
      'GOOGLE_MAPS_LUGAR_INVALIDO',
      'Google Maps no devolvió coordenadas válidas para ese lugar.'
    );
  }

  return {
    placeId: json.id?.trim() || placeId,
    direccion,
    lat,
    lng,
    proveedor: 'google',
  };
}

export async function calcularRutaGoogleLive(
  origen: LatLng,
  destino: LatLng,
  apiKey: string,
  options?: GoogleClientOptions
): Promise<ResultadoRuta> {
  const timeoutMs = options?.timeoutMs ?? GOOGLE_TIMEOUT_MS;
  const fetchFn = options?.fetchImpl ?? fetch;

  let json: ComputeRoutesApiResponse;
  try {
    const res = await fetchFn(ROUTES_COMPUTE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
      },
      body: JSON.stringify({
        origin: {
          location: { latLng: { latitude: origen.lat, longitude: origen.lng } },
        },
        destination: {
          location: { latLng: { latitude: destino.lat, longitude: destino.lng } },
        },
        travelMode: 'DRIVE',
        languageCode: 'es',
        units: 'METRIC',
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      throw new GoogleMapsError(
        'GOOGLE_MAPS_INDISPONIBLE',
        `Google Routes respondió HTTP ${res.status}.`,
        res.status
      );
    }

    json = (await res.json()) as ComputeRoutesApiResponse;
  } catch (error) {
    if (error instanceof GoogleMapsError) throw error;
    throw new GoogleMapsError(
      'GOOGLE_MAPS_INDISPONIBLE',
      'No pudimos calcular la ruta con Google Routes.'
    );
  }

  const route = json.routes?.[0];
  const distanceMeters = route?.distanceMeters;
  const durationRaw = route?.duration;
  const encoded = route?.polyline?.encodedPolyline;

  const durationMatch = typeof durationRaw === 'string' ? durationRaw.match(/^(\d+(?:\.\d+)?)s$/) : null;
  const durationSec = durationMatch ? Math.round(Number(durationMatch[1])) : 0;

  if (typeof distanceMeters !== 'number' || !encoded) {
    throw new GoogleMapsError(
      'GOOGLE_MAPS_SIN_RUTA',
      'Google Routes no encontró un recorrido entre esos puntos.'
    );
  }

  const coordinates = decodeEncodedPolyline(encoded);
  if (coordinates.length < 2) {
    throw new GoogleMapsError(
      'GOOGLE_MAPS_SIN_RUTA',
      'Google Routes devolvió una ruta inválida.'
    );
  }

  return {
    distanciaM: Math.max(1, Math.round(distanceMeters)),
    duracionSeg: Math.max(0, durationSec),
    rutaGeojson: {
      type: 'LineString',
      coordinates,
    },
  };
}
