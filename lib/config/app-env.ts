/**
 * Configuración de entorno independiente del proveedor de hosting (F-09, DEC-16).
 *
 * - `APP_ENV` (`local` | `preview` | `production`) reemplaza a la variable de entorno de Vercel.
 *   Si falta y `NODE_ENV=production`, se trata como `production` (fail-closed).
 * - `APP_BASE_URL` (origen público `https://…`) reemplaza a la URL de Vercel y a
 *   `NEXT_PUBLIC_SITE_URL`. Sólo `local` conserva la caída a `http://127.0.0.1:3000`.
 */

export type AppEnv = 'local' | 'preview' | 'production';

const APP_ENVS: readonly AppEnv[] = ['local', 'preview', 'production'];

export const LOCAL_BASE_URL = 'http://127.0.0.1:3000';

export class AppConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppConfigError';
  }
}

export function getAppEnv(): AppEnv {
  const raw = (process.env.APP_ENV ?? '').trim();
  if (!raw) {
    return process.env.NODE_ENV === 'production' ? 'production' : 'local';
  }
  if (!(APP_ENVS as readonly string[]).includes(raw)) {
    throw new AppConfigError('APP_ENV debe ser "local", "preview" o "production".');
  }
  return raw as AppEnv;
}

export function isProductionAppEnv(): boolean {
  return getAppEnv() === 'production';
}

function normalizarOrigen(valor: string, variable: string): URL {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    throw new AppConfigError(`${variable} debe ser una URL absoluta (http:// o https://).`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppConfigError(`${variable} debe usar http:// o https://.`);
  }
  return url;
}

/** Origen público de la app, sin barra final. */
export function resolveAppBaseUrl(): string {
  const appEnv = getAppEnv();
  const configured = (process.env.APP_BASE_URL ?? '').trim();

  if (!configured) {
    if (appEnv === 'local') return LOCAL_BASE_URL;
    throw new AppConfigError(`APP_BASE_URL es obligatoria cuando APP_ENV=${appEnv}.`);
  }

  const url = normalizarOrigen(configured, 'APP_BASE_URL');
  if (appEnv === 'production' && url.protocol !== 'https:') {
    throw new AppConfigError('APP_BASE_URL debe usar https:// cuando APP_ENV=production.');
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * URL de /api/tareas/despachar; `DISPATCH_INTERNAL_URL` tiene precedencia explícita.
 * En `production` el override debe usar https://, salvo loopback (la llamada no sale
 * del host), porque la petición lleva `x-dispatch-secret` (VER-F09-04).
 */
export function resolveDispatchUrl(): string {
  const override = (process.env.DISPATCH_INTERNAL_URL ?? '').trim();
  if (!override) return `${resolveAppBaseUrl()}/api/tareas/despachar`;

  const url = normalizarOrigen(override, 'DISPATCH_INTERNAL_URL');
  if (
    getAppEnv() === 'production' &&
    url.protocol !== 'https:' &&
    !LOOPBACK_HOSTS.has(url.hostname)
  ) {
    throw new AppConfigError(
      'DISPATCH_INTERNAL_URL debe usar https:// cuando APP_ENV=production (salvo loopback).',
    );
  }
  return `${url.origin}/api/tareas/despachar`;
}
