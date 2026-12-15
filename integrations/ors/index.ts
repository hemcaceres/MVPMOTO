import { autocompleteDireccionLive, calcularRutaLive } from './client';
import { buscarDireccionConAlturaGeoref } from './georef';
import { autocompleteDireccionStub, calcularRutaStub, SIMULAR_ERROR_ORS_TOKEN } from './stub';
import { OrsError, type LatLng, type ResultadoRuta, type SugerenciaDireccion } from './types';

export { OrsError };
export type { LatLng, ResultadoRuta, SugerenciaDireccion, RutaGeoJson } from './types';

function getOrsConfig(): { mode: 'stub' | 'live'; apiKey: string } {
  const apiKey = (process.env.ORS_API_KEY ?? '').trim();
  const mode = process.env.ORS_MODE === 'live' && apiKey.length > 0 ? 'live' : 'stub';
  return { mode, apiKey };
}

export async function autocompleteDireccion(
  query: string,
  foco?: LatLng | null
): Promise<SugerenciaDireccion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) {
    return [];
  }

  if (trimmed.includes(SIMULAR_ERROR_ORS_TOKEN)) {
    throw new OrsError(
      'ORS_INDISPONIBLE',
      'No pudimos buscar direcciones en este momento. Podés mover el pin en el mapa.'
    );
  }

  const { mode, apiKey } = getOrsConfig();
  if (mode === 'live') {
    // ERR-F02-05: con altura, Georef primero (ubica el número); ORS sigue para lugares y calles.
    const [conAltura, ors] = await Promise.all([
      buscarDireccionConAlturaGeoref(trimmed, foco).catch(() => []),
      autocompleteDireccionLive(trimmed, apiKey, { foco }).catch((error: unknown) => error),
    ]);
    if (ors instanceof Error || !Array.isArray(ors)) {
      if (conAltura.length > 0) return conAltura;
      throw ors;
    }
    return [...conAltura, ...ors].slice(0, 8);
  }

  return autocompleteDireccionStub(trimmed);
}

export async function calcularRuta(origen: LatLng, destino: LatLng): Promise<ResultadoRuta> {
  const { mode, apiKey } = getOrsConfig();
  if (mode === 'live') {
    return calcularRutaLive(origen, destino, apiKey);
  }

  return calcularRutaStub(origen, destino);
}
