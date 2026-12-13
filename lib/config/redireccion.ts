/**
 * Redirección de la dirección vieja de la app hacia su dominio propio (F-10, AC-006).
 *
 * - Sólo redirige los hosts listados en `APP_HOSTS_ANTERIORES` (separados por coma),
 *   por ejemplo el dominio por defecto de Amplify. Así no hay hosts fijos en el código
 *   y no hay riesgo de bucle si el hosting entrega un host interno inesperado.
 * - Destino: el mismo path y query sobre `APP_BASE_URL`, con `308`.
 * - Nunca redirige en `APP_ENV=local` ni rutas `/api/*` (webhook de Mercado Pago,
 *   despacho y salud siguen respondiendo en la dirección vieja durante la transición).
 */
import { getAppEnv, resolveAppBaseUrl } from './app-env';

function hostsAnteriores(): Set<string> {
  return new Set(
    (process.env.APP_HOSTS_ANTERIORES ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** Normaliza el host pedido: minúsculas y sin puerto por defecto. */
function normalizarHost(host: string): string {
  return host.trim().toLowerCase().replace(/:(443|80)$/, '');
}

/**
 * Devuelve la URL de destino si la petición debe redirigirse, o `null` si no.
 * `host` es el host público pedido (`x-forwarded-host` o `host`).
 */
export function resolverRedireccionCanonica(
  host: string | null | undefined,
  pathname: string,
  search: string,
): string | null {
  if (!host) return null;
  if (getAppEnv() === 'local') return null;
  if (pathname === '/api' || pathname.startsWith('/api/')) return null;

  const anteriores = hostsAnteriores();
  if (anteriores.size === 0) return null;

  const pedido = normalizarHost(host.split(',')[0] ?? '');
  if (!anteriores.has(pedido)) return null;

  const base = resolveAppBaseUrl();
  if (new URL(base).host.toLowerCase() === pedido) return null;

  return `${base}${pathname}${search}`;
}
