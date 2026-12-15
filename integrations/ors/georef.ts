import type { LatLng, SugerenciaDireccion } from './types';

// ERR-F02-05: OpenStreetMap casi no tiene números de casa cargados en Misiones, así que
// Pelias (ORS) sólo sugiere la calle. Georef (API pública del Estado argentino, gratuita y
// sin clave) ubica la altura interpolando sobre las cuadras del nomenclador de calles.
// Se consulta sólo cuando el texto trae una altura y nunca rompe la búsqueda si falla.
export const GEOREF_URL = 'https://apis.datos.gob.ar/georef/api';
const GEOREF_TIMEOUT_MS = 5000;
const GEOREF_MAX = 4;

/** «Ruiz de Montoya 963», «Av. Lavalle 5200», «Calle 69 1234»: calle con letras y una altura. */
const ALTURA_RE = /[a-záéíóúüñ.]\s+(?:al\s+)?\d{1,5}\b/i;

export function textoTieneAltura(query: string): boolean {
  return ALTURA_RE.test(query);
}

type Nombre = { id?: string; nombre?: string } | null | undefined;

type GeorefDireccion = {
  altura?: { valor?: number | string | null } | null;
  calle?: Nombre;
  departamento?: Nombre;
  localidad_censal?: Nombre;
  provincia?: Nombre;
  nomenclatura?: string;
  ubicacion?: { lat?: number | null; lon?: number | null } | null;
};

type GeorefUbicacion = {
  ubicacion?: {
    provincia?: Nombre;
    departamento?: Nombre;
  } | null;
};

export type GeorefFetch = (url: string, init: RequestInit) => Promise<Response>;

/** «RUIZ DE MONTOYA» → «Ruiz de Montoya»; respeta nombres que ya vienen con mayúsculas mixtas. */
export function formatearNombre(nombre: string): string {
  const limpio = nombre.trim();
  if (limpio !== limpio.toUpperCase()) return limpio;
  const menores = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e']);
  return limpio
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => (i > 0 && menores.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ');
}

async function getJson<T>(url: string, fetcher: GeorefFetch, timeoutMs: number): Promise<T | null> {
  try {
    const res = await fetcher(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// Cache chico en memoria: el foco es la ciudad del pedido, así que se repite mucho.
const regionCache = new Map<string, { provincia: string; departamento: string | null }>();

async function resolverRegion(
  foco: LatLng,
  fetcher: GeorefFetch,
  timeoutMs: number
): Promise<{ provincia: string; departamento: string | null } | null> {
  const key = `${foco.lat.toFixed(2)},${foco.lng.toFixed(2)}`;
  const cached = regionCache.get(key);
  if (cached) return cached;

  const params = new URLSearchParams({ lat: String(foco.lat), lon: String(foco.lng) });
  const json = await getJson<GeorefUbicacion>(`${GEOREF_URL}/ubicacion?${params}`, fetcher, timeoutMs);
  const provincia = json?.ubicacion?.provincia?.id;
  if (!provincia) return null;
  const region = { provincia, departamento: json?.ubicacion?.departamento?.id ?? null };
  if (regionCache.size > 200) regionCache.clear();
  regionCache.set(key, region);
  return region;
}

/**
 * Busca la dirección con altura en Georef, acotada al departamento del foco (la ciudad del
 * pedido). Sin foco, o si Georef no responde, devuelve [] para que siga sólo ORS.
 */
export async function buscarDireccionConAlturaGeoref(
  query: string,
  foco: LatLng | null | undefined,
  options?: { fetcher?: GeorefFetch; timeoutMs?: number }
): Promise<SugerenciaDireccion[]> {
  if (!textoTieneAltura(query)) return [];
  if (!foco || !Number.isFinite(foco.lat) || !Number.isFinite(foco.lng)) return [];

  const fetcher = options?.fetcher ?? ((url, init) => fetch(url, init));
  const timeoutMs = options?.timeoutMs ?? GEOREF_TIMEOUT_MS;

  const region = await resolverRegion(foco, fetcher, timeoutMs);
  if (!region) return [];

  // Si el usuario escribió «calle 123, ciudad», Georef sólo necesita la calle y la altura.
  const direccion = query.split(',')[0].trim();
  const params = new URLSearchParams({
    direccion,
    provincia: region.provincia,
    max: String(GEOREF_MAX),
    aplanar: 'false',
  });
  if (region.departamento) params.set('departamento', region.departamento);

  const json = await getJson<{ direcciones?: GeorefDireccion[] }>(
    `${GEOREF_URL}/direcciones?${params}`,
    fetcher,
    timeoutMs
  );

  const vistos = new Set<string>();
  const sugerencias: SugerenciaDireccion[] = [];
  for (const d of json?.direcciones ?? []) {
    const lat = d.ubicacion?.lat;
    const lon = d.ubicacion?.lon;
    const altura = d.altura?.valor;
    const calle = d.calle?.nombre;
    if (typeof lat !== 'number' || typeof lon !== 'number' || altura == null || !calle) continue;

    const lugar = d.localidad_censal?.nombre ?? d.departamento?.nombre;
    const partes = [`${formatearNombre(calle)} ${altura}`];
    if (lugar) partes.push(formatearNombre(lugar));
    if (d.provincia?.nombre) partes.push(d.provincia.nombre);
    const label = partes.join(', ');
    if (vistos.has(label)) continue;
    vistos.add(label);

    sugerencias.push({ id: `georef-${d.calle?.id ?? calle}-${altura}`, label, lat, lng: lon });
  }
  return sugerencias;
}

/** Sólo para pruebas. */
export function limpiarCacheGeoref(): void {
  regionCache.clear();
}
