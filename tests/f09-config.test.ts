/**
 * F-09 · AC-001 y AC-002: candados fail-closed y URL pública sin variables de Vercel.
 * Ejecutar: npx tsx tests/f09-config.test.ts  (no requiere Supabase).
 */
import assert from 'node:assert/strict';
import { getMpMode, isMpStubAllowed, MpError } from '@/integrations/mercadopago';
import { getWebPushMode, WebPushError } from '@/integrations/webpush';
import {
  AppConfigError,
  getAppEnv,
  LOCAL_BASE_URL,
  resolveAppBaseUrl,
  resolveDispatchUrl,
} from '@/lib/config/app-env';

const VARS = [
  'APP_ENV',
  'NODE_ENV',
  'APP_BASE_URL',
  'DISPATCH_INTERNAL_URL',
  'NEXT_PUBLIC_SITE_URL',
  'VERCEL_URL',
  'VERCEL_ENV',
  'MP_MODE',
  'MP_ALLOW_STUB',
  'WEBPUSH_MODE',
  'WEBPUSH_ALLOW_STUB',
] as const;

const env = process.env as Record<string, string | undefined>;
const original = Object.fromEntries(VARS.map((k) => [k, env[k]]));

function setEnv(values: Partial<Record<(typeof VARS)[number], string>>) {
  for (const k of VARS) delete env[k];
  for (const [k, v] of Object.entries(values)) env[k] = v;
}

let casos = 0;
function caso(nombre: string, fn: () => void) {
  fn();
  casos += 1;
  console.log(`  ok  ${nombre}`);
}

const esMp = (code: string) => (e: unknown) => e instanceof MpError && e.code === code;
const esPush = (code: string) => (e: unknown) => e instanceof WebPushError && e.code === code;
const esConfig = (re: RegExp) => (e: unknown) => e instanceof AppConfigError && re.test(e.message);

try {
  console.log('AC-001 — candados fail-closed (APP_ENV)');

  // Matriz: APP_ENV × NODE_ENV con *_MODE=stub y *_ALLOW_STUB=true en ambas integraciones.
  const matriz: Array<{ appEnv?: string; nodeEnv?: string; bloqueado: boolean; invalido?: boolean }> = [
    { appEnv: 'production', nodeEnv: 'production', bloqueado: true },
    { appEnv: 'production', nodeEnv: 'development', bloqueado: true },
    { appEnv: undefined, nodeEnv: 'production', bloqueado: true },
    { appEnv: undefined, nodeEnv: 'development', bloqueado: false },
    { appEnv: undefined, nodeEnv: undefined, bloqueado: false },
    { appEnv: 'local', nodeEnv: 'production', bloqueado: false },
    { appEnv: 'local', nodeEnv: 'development', bloqueado: false },
    { appEnv: 'preview', nodeEnv: 'production', bloqueado: false },
    { appEnv: 'staging', nodeEnv: 'production', bloqueado: true, invalido: true },
    { appEnv: 'PRODUCTION', nodeEnv: 'development', bloqueado: true, invalido: true },
  ];

  for (const fila of matriz) {
    const nombre = `APP_ENV=${fila.appEnv ?? '(ausente)'} NODE_ENV=${fila.nodeEnv ?? '(ausente)'}`;
    caso(`${nombre} → ${fila.invalido ? 'error de configuración' : fila.bloqueado ? 'stub bloqueado' : 'stub permitido'}`, () => {
      const base: Record<string, string> = {
        MP_MODE: 'stub',
        MP_ALLOW_STUB: 'true',
        WEBPUSH_MODE: 'stub',
        WEBPUSH_ALLOW_STUB: 'true',
        // Variables de Vercel presentes no deben alterar el resultado.
        VERCEL_ENV: fila.bloqueado ? 'preview' : 'production',
      };
      if (fila.appEnv !== undefined) base.APP_ENV = fila.appEnv;
      if (fila.nodeEnv !== undefined) base.NODE_ENV = fila.nodeEnv;
      setEnv(base);

      if (fila.invalido) {
        assert.throws(() => getAppEnv(), esConfig(/APP_ENV/));
        assert.throws(() => getMpMode(), esMp('MP_CONFIG_INVALIDA'));
        assert.throws(() => getWebPushMode(), esPush('WEBPUSH_CONFIG_INVALIDA'));
        assert.equal(isMpStubAllowed(), false);
      } else if (fila.bloqueado) {
        assert.throws(() => getMpMode(), esMp('MP_STUB_BLOQUEADO_PRODUCCION'));
        assert.throws(() => getWebPushMode(), esPush('WEBPUSH_STUB_BLOQUEADO_PRODUCCION'));
        assert.equal(isMpStubAllowed(), false);
      } else {
        assert.equal(getMpMode(), 'stub');
        assert.equal(getWebPushMode(), 'stub');
        assert.equal(isMpStubAllowed(), true);
      }
    });
  }

  caso('APP_ENV=local sin *_ALLOW_STUB → stub bloqueado (candado doble intacto)', () => {
    setEnv({ APP_ENV: 'local', MP_MODE: 'stub', WEBPUSH_MODE: 'stub' });
    assert.throws(() => getMpMode(), esMp('MP_STUB_BLOQUEADO_PRODUCCION'));
    assert.throws(() => getWebPushMode(), esPush('WEBPUSH_STUB_BLOQUEADO_PRODUCCION'));
  });

  caso('APP_ENV=production con *_MODE=live → live permitido', () => {
    setEnv({ APP_ENV: 'production', MP_MODE: 'live', WEBPUSH_MODE: 'live' });
    assert.equal(getMpMode(), 'live');
    assert.equal(getWebPushMode(), 'live');
  });

  caso('APP_ENV inválido con *_MODE=live → error de configuración', () => {
    setEnv({ APP_ENV: 'prod', MP_MODE: 'live', WEBPUSH_MODE: 'live' });
    assert.throws(() => getMpMode(), esMp('MP_CONFIG_INVALIDA'));
    assert.throws(() => getWebPushMode(), esPush('WEBPUSH_CONFIG_INVALIDA'));
  });

  console.log('AC-002 — URL pública (APP_BASE_URL)');

  caso('production sin APP_BASE_URL → error explícito (despacho y pago)', () => {
    setEnv({ APP_ENV: 'production', VERCEL_URL: 'algo.vercel.app', NEXT_PUBLIC_SITE_URL: 'https://x.test' });
    assert.throws(() => resolveAppBaseUrl(), esConfig(/APP_BASE_URL es obligatoria/));
    assert.throws(() => resolveDispatchUrl(), esConfig(/APP_BASE_URL es obligatoria/));
  });

  caso('APP_ENV ausente + NODE_ENV=production sin APP_BASE_URL → error', () => {
    setEnv({ NODE_ENV: 'production' });
    assert.throws(() => resolveAppBaseUrl(), esConfig(/APP_BASE_URL es obligatoria/));
  });

  caso('production con http:// → error explícito', () => {
    setEnv({ APP_ENV: 'production', APP_BASE_URL: 'http://ejemplo.amplifyapp.com' });
    assert.throws(() => resolveAppBaseUrl(), esConfig(/https/));
    assert.throws(() => resolveDispatchUrl(), esConfig(/https/));
  });

  caso('APP_BASE_URL sin esquema → error', () => {
    setEnv({ APP_ENV: 'production', APP_BASE_URL: 'ejemplo.amplifyapp.com' });
    assert.throws(() => resolveAppBaseUrl(), esConfig(/URL absoluta/));
  });

  caso('preview sin APP_BASE_URL → error (sin caída a 127.0.0.1)', () => {
    setEnv({ APP_ENV: 'preview' });
    assert.throws(() => resolveAppBaseUrl(), esConfig(/APP_BASE_URL es obligatoria/));
  });

  caso('production con https://ejemplo.amplifyapp.com → URLs de despacho y retorno', () => {
    setEnv({ APP_ENV: 'production', APP_BASE_URL: 'https://ejemplo.amplifyapp.com/' });
    assert.equal(resolveAppBaseUrl(), 'https://ejemplo.amplifyapp.com');
    assert.equal(resolveDispatchUrl(), 'https://ejemplo.amplifyapp.com/api/tareas/despachar');
    // Mismo cálculo que modules/pagos/actions.ts para back_urls y notification_url.
    assert.equal(`${resolveAppBaseUrl()}/api/mercadopago`, 'https://ejemplo.amplifyapp.com/api/mercadopago');
  });

  caso('local sin variables → conserva http://127.0.0.1:3000', () => {
    setEnv({ APP_ENV: 'local' });
    assert.equal(resolveAppBaseUrl(), LOCAL_BASE_URL);
    assert.equal(resolveDispatchUrl(), 'http://127.0.0.1:3000/api/tareas/despachar');
    setEnv({});
    assert.equal(resolveAppBaseUrl(), LOCAL_BASE_URL);
  });

  caso('NEXT_PUBLIC_SITE_URL y VERCEL_URL ya no se usan', () => {
    setEnv({ APP_ENV: 'local', NEXT_PUBLIC_SITE_URL: 'https://x.test', VERCEL_URL: 'y.vercel.app' });
    assert.equal(resolveAppBaseUrl(), LOCAL_BASE_URL);
  });

  caso('DISPATCH_INTERNAL_URL tiene precedencia', () => {
    setEnv({
      APP_ENV: 'production',
      APP_BASE_URL: 'https://ejemplo.amplifyapp.com',
      DISPATCH_INTERNAL_URL: 'http://127.0.0.1:3000/',
    });
    assert.equal(resolveDispatchUrl(), 'http://127.0.0.1:3000/api/tareas/despachar');
    setEnv({ APP_ENV: 'production', DISPATCH_INTERNAL_URL: 'https://interno.test' });
    assert.equal(resolveDispatchUrl(), 'https://interno.test/api/tareas/despachar');
  });

  caso('DISPATCH_INTERNAL_URL http:// no loopback en production → error (VER-F09-04)', () => {
    setEnv({
      APP_ENV: 'production',
      APP_BASE_URL: 'https://ejemplo.amplifyapp.com',
      DISPATCH_INTERNAL_URL: 'http://interno.test',
    });
    assert.throws(() => resolveDispatchUrl(), esConfig(/DISPATCH_INTERNAL_URL debe usar https/));
    setEnv({ APP_ENV: 'production', DISPATCH_INTERNAL_URL: 'http://localhost:3000' });
    assert.equal(resolveDispatchUrl(), 'http://localhost:3000/api/tareas/despachar');
    setEnv({ APP_ENV: 'production', DISPATCH_INTERNAL_URL: 'http://[::1]:3000' });
    assert.equal(resolveDispatchUrl(), 'http://[::1]:3000/api/tareas/despachar');
  });

  caso('DISPATCH_INTERNAL_URL http:// fuera de production → permitido', () => {
    setEnv({ APP_ENV: 'preview', APP_BASE_URL: 'https://x.test', DISPATCH_INTERNAL_URL: 'http://interno.test' });
    assert.equal(resolveDispatchUrl(), 'http://interno.test/api/tareas/despachar');
  });

  console.log(`\nF-09 config: ${casos} casos OK`);
} finally {
  for (const k of VARS) {
    if (original[k] === undefined) delete env[k];
    else env[k] = original[k];
  }
}
