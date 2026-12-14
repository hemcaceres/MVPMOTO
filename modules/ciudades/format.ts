import type { CiudadActiva } from './types';

export function parsearCiudadesActivas(data: unknown): CiudadActiva[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
    .map((c) => ({
      id: String(c.id ?? ''),
      codigo: String(c.codigo ?? ''),
      nombre: String(c.nombre ?? ''),
      provincia: String(c.provincia ?? ''),
      centroLat: Number(c.centro_lat),
      centroLng: Number(c.centro_lng),
      zoom: Number(c.zoom ?? 14),
    }))
    .filter((c) => c.id && Number.isFinite(c.centroLat) && Number.isFinite(c.centroLng));
}

/** «Puerto Iguazú (Misiones)», «Puerto Iguazú (Misiones) y Posadas (Misiones)». */
export function listaCiudadesTexto(ciudades: CiudadActiva[]): string {
  const nombres = ciudades.map((c) => `${c.nombre} (${c.provincia})`);
  if (nombres.length <= 1) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

export function mensajeFueraDeZona(ciudades: CiudadActiva[]): string {
  if (ciudades.length === 0) return 'Todavía no llegamos a tu zona.';
  return `Todavía no llegamos a tu zona. Hoy estamos en ${listaCiudadesTexto(ciudades)}.`;
}
