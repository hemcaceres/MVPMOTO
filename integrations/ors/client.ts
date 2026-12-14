import { OrsError, type LatLng, type ResultadoRuta, type SugerenciaDireccion } from './types';

// HeiGIT reemplazó api.openrouteservice.org por api.heigit.org (misma clave y cuota):
// directions en /openrouteservice/v2 y geocodificación (Pelias) en /pelias/v1.
const ORS_DIRECTIONS_URL = 'https://api.heigit.org/openrouteservice/v2';
const ORS_GEOCODE_URL = 'https://api.heigit.org/pelias/v1';
const ORS_TIMEOUT_MS = 8000;

export type OrsClientOptions = {
  timeoutMs?: number;
  /** Punto para priorizar resultados cercanos (F-12: ciudad del pedido, sin radio fijo). */
  foco?: LatLng | null;
};

type GeocodeFeature = {
  properties?: {
    id?: string;
    label?: string;
    name?: string;
  };
  geometry?: {
    coordinates?: [number, number];
  };
};

type DirectionsFeature = {
  properties?: {
    summary?: {
      distance?: number;
      duration?: number;
    };
  };
  geometry?: {
    type?: string;
    coordinates?: [number, number][];
  };
};

export async function autocompleteDireccionLive(
  query: string,
  apiKey: string,
  options?: OrsClientOptions
): Promise<SugerenciaDireccion[]> {
  const params = new URLSearchParams({
    api_key: apiKey,
    text: query,
    'boundary.country': 'AR',
    size: '6',
  });
  // F-12: sin radio fijo alrededor de una ciudad; el foco sólo ordena por cercanía.
  const foco = options?.foco;
  if (foco && Number.isFinite(foco.lat) && Number.isFinite(foco.lng)) {
    params.set('focus.point.lat', String(foco.lat));
    params.set('focus.point.lon', String(foco.lng));
  }

  const timeoutMs = options?.timeoutMs ?? ORS_TIMEOUT_MS;
  let json: { features?: GeocodeFeature[] };
  try {
    const res = await fetch(`${ORS_GEOCODE_URL}/autocomplete?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      throw new OrsError(
        'ORS_INDISPONIBLE',
        'No pudimos buscar direcciones en este momento. Podés mover el pin en el mapa.'
      );
    }

    json = (await res.json()) as { features?: GeocodeFeature[] };
  } catch (error) {
    if (error instanceof OrsError) throw error;
    throw new OrsError(
      'ORS_INDISPONIBLE',
      'No pudimos buscar direcciones en este momento. Podés mover el pin en el mapa.'
    );
  }

  const features = json.features ?? [];

  return features
    .filter(
      (f): f is GeocodeFeature & { geometry: { coordinates: [number, number] } } =>
        Array.isArray(f.geometry?.coordinates) && f.geometry.coordinates.length >= 2
    )
    .map((f, index) => ({
      id: f.properties?.id ?? `ors-${index}`,
      label: f.properties?.label ?? f.properties?.name ?? query,
      lng: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
    }));
}

export async function calcularRutaLive(
  origen: LatLng,
  destino: LatLng,
  apiKey: string,
  options?: OrsClientOptions
): Promise<ResultadoRuta> {
  const timeoutMs = options?.timeoutMs ?? ORS_TIMEOUT_MS;
  let json: { features?: DirectionsFeature[] };
  try {
    const res = await fetch(`${ORS_DIRECTIONS_URL}/directions/driving-car/geojson`, {
      method: 'POST',
      headers: {
        Authorization: apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json, application/geo+json',
      },
      body: JSON.stringify({
        coordinates: [
          [origen.lng, origen.lat],
          [destino.lng, destino.lat],
        ],
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      throw new OrsError(
        'ORS_INDISPONIBLE',
        'No pudimos calcular la ruta en este momento. Intentá otra vez.'
      );
    }

    json = (await res.json()) as { features?: DirectionsFeature[] };
  } catch (error) {
    if (error instanceof OrsError) throw error;
    throw new OrsError(
      'ORS_INDISPONIBLE',
      'No pudimos calcular la ruta en este momento. Intentá otra vez.'
    );
  }

  const feature = json.features?.[0];
  const distance = feature?.properties?.summary?.distance;
  const duration = feature?.properties?.summary?.duration;
  const coords = feature?.geometry?.coordinates;

  if (
    typeof distance !== 'number' ||
    typeof duration !== 'number' ||
    !Array.isArray(coords) ||
    coords.length < 2
  ) {
    throw new OrsError(
      'ORS_SIN_RUTA',
      'No encontramos un recorrido entre esos puntos. Probá ajustando los pines.'
    );
  }

  return {
    distanciaM: Math.max(1, Math.round(distance)),
    duracionSeg: Math.max(0, Math.round(duration)),
    rutaGeojson: {
      type: 'LineString',
      coordinates: coords.map((c) => [c[0], c[1]]),
    },
  };
}
