import { OrsError, type LatLng, type ResultadoRuta, type SugerenciaDireccion } from './types';

export const SIMULAR_ERROR_ORS_TOKEN = '__SIMULAR_ERROR_ORS__';

const STUB_DIRECCIONES: SugerenciaDireccion[] = [
  {
    id: 'stub-iguazu-1',
    label: 'Av. Victoria Aguirre 100, Puerto Iguazú',
    lat: -25.5991,
    lng: -54.5735,
  },
  {
    id: 'stub-iguazu-2',
    label: 'Av. Brasil 250, Puerto Iguazú',
    lat: -25.5978,
    lng: -54.5752,
  },
  {
    id: 'stub-iguazu-3',
    label: 'Av. Córdoba 410, Puerto Iguazú',
    lat: -25.6012,
    lng: -54.5718,
  },
  {
    id: 'stub-iguazu-4',
    label: 'Av. Tres Fronteras 550, Puerto Iguazú',
    lat: -25.5935,
    lng: -54.5855,
  },
  {
    id: 'stub-iguazu-5',
    label: 'Av. Misiones 320, Puerto Iguazú',
    lat: -25.603,
    lng: -54.5705,
  },
  {
    id: 'stub-iguazu-6',
    label: 'Calle Jangaderos 180, Puerto Iguazú',
    lat: -25.596,
    lng: -54.578,
  },
  {
    id: 'stub-iguazu-7',
    label: 'Av. República Argentina 700, Puerto Iguazú',
    lat: -25.612,
    lng: -54.565,
  },
  {
    id: 'stub-iguazu-8',
    label: 'Ruta Nacional 12 Km 4, Puerto Iguazú',
    lat: -25.622,
    lng: -54.558,
  },
  // Fuera de la zona de servicio de Puerto Iguazú
  {
    id: 'stub-fuera-1',
    label: 'Posadas, Misiones',
    lat: -27.3621,
    lng: -55.9009,
  },
  {
    id: 'stub-fuera-2',
    label: 'Aeropuerto Cataratas, Puerto Iguazú',
    lat: -25.7373,
    lng: -54.4734,
  },
];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export async function autocompleteDireccionStub(query: string): Promise<SugerenciaDireccion[]> {
  if (query.includes(SIMULAR_ERROR_ORS_TOKEN)) {
    throw new OrsError(
      'ORS_INDISPONIBLE',
      'No pudimos buscar direcciones en este momento. Podés mover el pin en el mapa.'
    );
  }

  const needle = normalizeText(query);
  if (needle.length < 3) return [];

  return STUB_DIRECCIONES.filter((item) => normalizeText(item.label).includes(needle));
}

export async function calcularRutaStub(origen: LatLng, destino: LatLng): Promise<ResultadoRuta> {
  const directa = haversineMeters(origen, destino);
  const distanciaM = Math.max(50, Math.round(directa * 1.25));
  const duracionSeg = Math.max(30, Math.round(distanciaM / 8.33));

  const midLat = (origen.lat + destino.lat) / 2;
  const midLng = (origen.lng + destino.lng) / 2;

  return {
    distanciaM,
    duracionSeg,
    rutaGeojson: {
      type: 'LineString',
      coordinates: [
        [origen.lng, origen.lat],
        [midLng, midLat],
        [destino.lng, destino.lat],
      ],
    },
  };
}
