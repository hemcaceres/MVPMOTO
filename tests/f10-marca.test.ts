/**
 * F-10 · AC-001, AC-002 y AC-006: marca «motoEnvios» y redirección de la dirección vieja.
 * Ejecutar: npx tsx tests/f10-marca.test.ts  (no requiere Supabase).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import manifest from '@/app/manifest';
import { resolverRedireccionCanonica } from '@/lib/config/redireccion';
import { MARCA, MARCA_DESCRIPCION, MARCA_TITULO } from '@/lib/marca';

let casos = 0;
function caso(nombre: string, fn: () => void) {
  try {
    fn();
    casos += 1;
  } catch (err) {
    console.error(`FALLÓ: ${nombre}`);
    throw err;
  }
}

const env = process.env as Record<string, string | undefined>;
const VARS = ['APP_ENV', 'NODE_ENV', 'APP_BASE_URL', 'APP_HOSTS_ANTERIORES'] as const;
const original = Object.fromEntries(VARS.map((v) => [v, env[v]]));
function conEnv(valores: Partial<Record<(typeof VARS)[number], string>>, fn: () => void) {
  for (const v of VARS) delete env[v];
  Object.assign(env, valores);
  try {
    fn();
  } finally {
    for (const v of VARS) {
      if (original[v] === undefined) delete env[v];
      else env[v] = original[v];
    }
  }
}

// --- Marca (AC-001, AC-002) ---
caso('nombre exacto (DEC-18)', () => {
  assert.equal(MARCA, 'motoEnvios');
  assert.equal(MARCA_TITULO, 'motoEnvios — Envíos y mandados en moto');
});
caso('título y descripción sin ciudad', () => {
  assert.doesNotMatch(MARCA_TITULO, /iguaz/i);
  assert.doesNotMatch(MARCA_DESCRIPCION, /iguaz/i);
});
caso('manifest de la PWA', () => {
  const m = manifest();
  assert.equal(m.name, 'motoEnvios');
  assert.equal(m.short_name, 'motoEnvios');
  assert.ok((m.short_name ?? '').length <= 12);
  assert.doesNotMatch(m.description ?? '', /iguaz/i);
});
caso('service worker usa la misma marca', () => {
  const sw = readFileSync('public/sw.js', 'utf8');
  assert.match(sw, new RegExp(`const DEFAULT_TITLE = '${MARCA}';`));
});
caso('sin «motoMandado» visible en código de producto', () => {
  let salida = '';
  try {
    salida = execFileSync(
      'grep',
      [
        '-rniIE',
        'moto ?mandado',
        'app',
        'components',
        'modules',
        'integrations',
        'lib',
        'public',
        'supabase/templates',
        'supabase/config.jsonc',
        'proxy.ts',
        'README.md',
      ],
      { encoding: 'utf8' },
    );
  } catch (err) {
    // grep sale con 1 cuando no hay coincidencias.
    if ((err as { status?: number }).status !== 1) throw err;
  }
  // Identificadores internos excluidos por la spec (no los ve una persona).
  const permitidos = /motomandado\.test|motomandado-(map|zone|aviso)|MOTOMANDADO_PUSH/i;
  const restantes = salida
    .split('\n')
    .filter(Boolean)
    .filter((l) => !permitidos.test(l));
  assert.deepEqual(restantes, []);
});

// --- Redirección (AC-006) ---
const VIEJO = 'main.d1abc.amplifyapp.com';
const prod = {
  APP_ENV: 'production',
  APP_BASE_URL: 'https://app.motoenvios.com.ar',
  APP_HOSTS_ANTERIORES: VIEJO,
};

caso('host viejo → 308 al dominio nuevo con path y query', () =>
  conEnv(prod, () => {
    assert.equal(
      resolverRedireccionCanonica(VIEJO, '/ingresar', '?x=1'),
      'https://app.motoenvios.com.ar/ingresar?x=1',
    );
  }));
caso('host viejo con mayúsculas y puerto 443', () =>
  conEnv(prod, () => {
    assert.equal(
      resolverRedireccionCanonica(`MAIN.D1ABC.amplifyapp.com:443`, '/', ''),
      'https://app.motoenvios.com.ar/',
    );
  }));
caso('x-forwarded-host con varios valores usa el primero', () =>
  conEnv(prod, () => {
    assert.equal(
      resolverRedireccionCanonica(`${VIEJO}, interno.local`, '/cliente', ''),
      'https://app.motoenvios.com.ar/cliente',
    );
  }));
caso('dominio nuevo no redirige', () =>
  conEnv(prod, () => {
    assert.equal(resolverRedireccionCanonica('app.motoenvios.com.ar', '/ingresar', ''), null);
  }));
caso('host desconocido no redirige (sin bucles)', () =>
  conEnv(prod, () => {
    assert.equal(resolverRedireccionCanonica('interno.aws', '/ingresar', ''), null);
  }));
caso('rutas /api no redirigen', () =>
  conEnv(prod, () => {
    for (const p of ['/api', '/api/mercadopago', '/api/tareas/despachar', '/api/health/dispatch']) {
      assert.equal(resolverRedireccionCanonica(VIEJO, p, ''), null, p);
    }
  }));
caso('/apix no es /api', () =>
  conEnv(prod, () => {
    assert.equal(
      resolverRedireccionCanonica(VIEJO, '/apix', ''),
      'https://app.motoenvios.com.ar/apix',
    );
  }));
caso('APP_ENV=local no redirige', () =>
  conEnv({ ...prod, APP_ENV: 'local' }, () => {
    assert.equal(resolverRedireccionCanonica(VIEJO, '/ingresar', ''), null);
  }));
caso('sin APP_HOSTS_ANTERIORES no redirige', () =>
  conEnv({ APP_ENV: 'production', APP_BASE_URL: 'https://app.motoenvios.com.ar' }, () => {
    assert.equal(resolverRedireccionCanonica(VIEJO, '/ingresar', ''), null);
  }));
caso('host viejo igual a APP_BASE_URL no redirige (rollback seguro)', () =>
  conEnv({ ...prod, APP_BASE_URL: `https://${VIEJO}` }, () => {
    assert.equal(resolverRedireccionCanonica(VIEJO, '/ingresar', ''), null);
  }));
caso('sin host no redirige', () =>
  conEnv(prod, () => {
    assert.equal(resolverRedireccionCanonica(null, '/ingresar', ''), null);
  }));

console.log(`F-10 marca y redirección: ${casos} casos OK`);
