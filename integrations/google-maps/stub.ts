import { calcularRutaStub } from '@/integrations/ors/stub';
import {
  GoogleMapsError,
  type DetalleLugar,
  type LatLng,
  type ResultadoRuta,
  type SugerenciaPlace,
} from './types';

export const SIMULAR_ERROR_GOOGLE_TOKEN = '__SIMULAR_ERROR_GOOGLE__';

type StubLugar = {
  placeId: string;
  label: string;
  textoPrincipal: string;
  textoSecundario: string;
  lat: number;
  lng: number;
};

const STUB_LUGARES: StubLugar[] = [
  {
    placeId: 'stub-gmaps-iguazu-1',
    label: 'Av. Victoria Aguirre 100, Puerto Iguazú, Misiones',
    textoPrincipal: 'Av. Victoria Aguirre 100',
    textoSecundario: 'Puerto Iguazú, Misiones',
    lat: -25.5991,
    lng: -54.5735,
  },
  {
    placeId: 'stub-gmaps-iguazu-2',
    label: 'Av. Brasil 250, Puerto Iguazú, Misiones',
    textoPrincipal: 'Av. Brasil 250',
    textoSecundario: 'Puerto Iguazú, Misiones',
    lat: -25.5978,
    lng: -54.5752,
  },
  {
    placeId: 'stub-gmaps-iguazu-3',
    label: 'Av. Córdoba 410, Puerto Iguazú, Misiones',
    textoPrincipal: 'Av. Córdoba 410',
    textoSecundario: 'Puerto Iguazú, Misiones',
    lat: -25.6012,
    lng: -54.5718,
  },
  {
    placeId: 'stub-gmaps-iguazu-4',
    label: 'Av. Tres Fronteras 550, Puerto Iguazú, Misiones',
    textoPrincipal: 'Av. Tres Fronteras 550',
    textoSecundario: 'Puerto Iguazú, Misiones',
    lat: -25.5935,
    lng: -54.5855,
  },
  {
    placeId: 'stub-gmaps-posadas-1',
    label: 'Ruiz de Montoya 963, Posadas, Misiones',
    textoPrincipal: 'Ruiz de Montoya 963',
    textoSecundario: 'Posadas, Misiones',
    lat: -27.3671,
    lng: -55.8961,
  },
  {
    placeId: 'stub-gmaps-posadas-2',
    label: 'Avenida Lavalle 5200, Posadas, Misiones',
    textoPrincipal: 'Avenida Lavalle 5200',
    textoSecundario: 'Posadas, Misiones',
    lat: -27.3924,
    lng: -55.9102,
  },
];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export async function autocompleteGoogleStub(query: string): Promise<SugerenciaPlace[]> {
  if (query.includes(SIMULAR_ERROR_GOOGLE_TOKEN)) {
    throw new GoogleMapsError(
      'GOOGLE_MAPS_INDISPONIBLE',
      'Error simulado en Google Places Autocomplete.'
    );
  }

  const needle = normalizeText(query);
  if (needle.length < 3) return [];

  return STUB_LUGARES.filter((item) => normalizeText(item.label).includes(needle)).map((item) => ({
    id: item.placeId,
    placeId: item.placeId,
    label: item.label,
    textoPrincipal: item.textoPrincipal,
    textoSecundario: item.textoSecundario,
    lat: null,
    lng: null,
    proveedor: 'google' as const,
  }));
}

export async function placeDetailsGoogleStub(placeId: string): Promise<DetalleLugar> {
  if (placeId.includes(SIMULAR_ERROR_GOOGLE_TOKEN)) {
    throw new GoogleMapsError(
      'GOOGLE_MAPS_INDISPONIBLE',
      'Error simulado en Google Place Details.'
    );
  }

  const found = STUB_LUGARES.find((item) => item.placeId === placeId);
  if (!found) {
    throw new GoogleMapsError(
      'GOOGLE_MAPS_LUGAR_INVALIDO',
      'No encontramos el detalle de esa dirección.'
    );
  }

  return {
    placeId: found.placeId,
    direccion: found.label,
    lat: found.lat,
    lng: found.lng,
    proveedor: 'google',
  };
}

export async function calcularRutaGoogleStub(
  origen: LatLng,
  destino: LatLng
): Promise<ResultadoRuta> {
  return calcularRutaStub(origen, destino);
}
