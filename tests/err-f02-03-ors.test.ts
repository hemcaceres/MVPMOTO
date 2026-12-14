import assert from 'node:assert/strict';
import { autocompleteDireccionLive, calcularRutaLive } from '../integrations/ors/client';
import { OrsError } from '../integrations/ors/types';
import {
  buscarDireccionesCore,
  cotizarEnvioCore,
} from '../modules/envios/ors-actions-core';
import { MENSAJE_DESTINO_OTRA_CIUDAD, MENSAJE_FUERA_DE_ZONA } from '../modules/envios/errors';
import { ok } from '../lib/result';

const ORIGEN_VALIDO = {
  direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
  lat: -25.5991,
  lng: -54.5735,
};

const DESTINO_VALIDO = {
  direccion: 'Av. Tres Fronteras 550, Puerto Iguazú',
  lat: -25.5935,
  lng: -54.5855,
};

async function testBuscarDireccionesRequiereSesion() {
  let orsCalls = 0;

  const resSinSesion = await buscarDireccionesCore('Av. Victoria', {
    getUser: async () => ({ user: null, error: null }),
    getUserRole: async () => ({ rol: 'comercio', error: null }),
    autocompleteDireccion: async () => {
      orsCalls += 1;
      return [];
    },
  });

  assert.equal(resSinSesion.ok, false);
  if (!resSinSesion.ok) {
    assert.equal(resSinSesion.error.code, 'NO_AUTENTICADO');
  }
  assert.equal(orsCalls, 0, 'No debe llamar a ORS sin sesión autenticada');

  const resRolInvalido = await buscarDireccionesCore('Av. Victoria', {
    getUser: async () => ({ user: { id: 'moto-1' }, error: null }),
    getUserRole: async () => ({ rol: 'motociclista', error: null }),
    autocompleteDireccion: async () => {
      orsCalls += 1;
      return [];
    },
  });

  assert.equal(resRolInvalido.ok, false);
  if (!resRolInvalido.ok) {
    assert.equal(resRolInvalido.error.code, 'NO_AUTORIZADO');
  }
  assert.equal(orsCalls, 0, 'No debe llamar a ORS si el rol no es comercio/particular');

  const resConSesionComercio = await buscarDireccionesCore('Av. Victoria', {
    getUser: async () => ({ user: { id: 'user-1' }, error: null }),
    getUserRole: async () => ({ rol: 'comercio', error: null }),
    autocompleteDireccion: async (q) => {
      orsCalls += 1;
      return [{ id: '1', label: q, lat: ORIGEN_VALIDO.lat, lng: ORIGEN_VALIDO.lng }];
    },
  });

  assert.equal(resConSesionComercio.ok, true);
  assert.equal(orsCalls, 1, 'Debe llamar a ORS cuando hay sesión y rol comercio');

  const resConSesionParticular = await buscarDireccionesCore('Av. Brasil', {
    getUser: async () => ({ user: { id: 'user-2' }, error: null }),
    getUserRole: async () => ({ rol: 'particular', error: null }),
    autocompleteDireccion: async (q) => {
      orsCalls += 1;
      return [{ id: '2', label: q, lat: DESTINO_VALIDO.lat, lng: DESTINO_VALIDO.lng }];
    },
  });

  assert.equal(resConSesionParticular.ok, true);
  assert.equal(orsCalls, 2, 'Debe llamar a ORS cuando hay sesión y rol particular');
}

async function testCotizarEnvioValidaRolYZonaAntesDeOrs() {
  const inputBase = {
    origenDireccion: ORIGEN_VALIDO.direccion,
    origenLat: ORIGEN_VALIDO.lat,
    origenLng: ORIGEN_VALIDO.lng,
    destinoDireccion: DESTINO_VALIDO.direccion,
    destinoLat: DESTINO_VALIDO.lat,
    destinoLng: DESTINO_VALIDO.lng,
  };

  // 1. Rol no habilitado (motociclista) -> no llama a ORS
  let orsCalls = 0;
  const resRolInvalido = await cotizarEnvioCore(inputBase, {
    getUser: async () => ({ user: { id: 'moto-1' }, error: null }),
    getUserRole: async () => ({ rol: 'motociclista', error: null }),
    checkPointInZone: async () => ok({ enZona: true }),
    calcularRuta: async () => {
      orsCalls += 1;
      throw new Error('No debía invocar calcularRuta');
    },
    cotizarEnvioRpc: async () => ({ data: null, error: null }),
  });

  assert.equal(resRolInvalido.ok, false);
  if (!resRolInvalido.ok) {
    assert.equal(resRolInvalido.error.code, 'NO_AUTORIZADO');
  }
  assert.equal(orsCalls, 0, 'No debe llamar a ORS si el rol no es comercio/particular');

  // 2. Origen fuera de zona -> no llama a ORS
  orsCalls = 0;
  const resOrigenFuera = await cotizarEnvioCore(inputBase, {
    getUser: async () => ({ user: { id: 'comercio-1' }, error: null }),
    getUserRole: async () => ({ rol: 'comercio', error: null }),
    checkPointInZone: async (punto) =>
      ok({ enZona: punto.lat !== ORIGEN_VALIDO.lat }),
    calcularRuta: async () => {
      orsCalls += 1;
      throw new Error('No debía invocar calcularRuta');
    },
    cotizarEnvioRpc: async () => ({ data: null, error: null }),
  });

  assert.equal(resOrigenFuera.ok, false);
  if (!resOrigenFuera.ok) {
    assert.equal(resOrigenFuera.error.code, 'ORIGEN_FUERA_DE_ZONA');
    assert.equal(resOrigenFuera.error.message, MENSAJE_FUERA_DE_ZONA);
  }
  assert.equal(orsCalls, 0, 'No debe llamar a ORS si el origen está fuera de zona');

  // 3. Destino fuera de zona -> no llama a ORS
  orsCalls = 0;
  const resDestinoFuera = await cotizarEnvioCore(inputBase, {
    getUser: async () => ({ user: { id: 'particular-1' }, error: null }),
    getUserRole: async () => ({ rol: 'particular', error: null }),
    checkPointInZone: async (punto) =>
      ok({ enZona: punto.lat !== DESTINO_VALIDO.lat }),
    calcularRuta: async () => {
      orsCalls += 1;
      throw new Error('No debía invocar calcularRuta');
    },
    cotizarEnvioRpc: async () => ({ data: null, error: null }),
  });

  assert.equal(resDestinoFuera.ok, false);
  if (!resDestinoFuera.ok) {
    assert.equal(resDestinoFuera.error.code, 'DESTINO_FUERA_DE_ZONA');
    assert.equal(resDestinoFuera.error.message, MENSAJE_DESTINO_OTRA_CIUDAD);
  }
  assert.equal(orsCalls, 0, 'No debe llamar a ORS si el destino está fuera de zona');

  // 4. Caso válido -> llama a ORS y RPC
  orsCalls = 0;
  let rpcCalls = 0;
  const resValido = await cotizarEnvioCore(inputBase, {
    getUser: async () => ({ user: { id: 'comercio-1' }, error: null }),
    getUserRole: async () => ({ rol: 'comercio', error: null }),
    checkPointInZone: async () => ok({ enZona: true }),
    calcularRuta: async () => {
      orsCalls += 1;
      return {
        distanciaM: 1500,
        duracionSeg: 240,
        rutaGeojson: {
          type: 'LineString',
          coordinates: [
            [ORIGEN_VALIDO.lng, ORIGEN_VALIDO.lat],
            [DESTINO_VALIDO.lng, DESTINO_VALIDO.lat],
          ],
        },
      };
    },
    cotizarEnvioRpc: async () => {
      rpcCalls += 1;
      return {
        data: {
          ok: true,
          data: {
            cotizacion_id: 'cot-1',
            precio_base_centavos: 250000,
            recargo_centavos: 0,
            precio_centavos: 250000,
            comision_centavos: 37500,
            ganancia_motociclista_centavos: 212500,
            cargo_cancelacion_centavos: 100000,
            en_franja_critica: false,
            expira_en: '2026-11-30T20:00:00Z',
          },
        },
        error: null,
      };
    },
  });

  assert.equal(resValido.ok, true);
  assert.equal(orsCalls, 1, 'Debe llamar a ORS cuando rol y zona son válidos');
  assert.equal(rpcCalls, 1, 'Debe llamar a cotizar_envio RPC');
}

async function testFetchOrsTimeoutLanzaOrsIndisponible() {
  const originalFetch = globalThis.fetch;
  let receivedSignal: unknown;

  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    receivedSignal = init?.signal;
    return new Promise<Response>((_resolve, reject) => {
      if (!init?.signal) {
        return;
      }
      if (init.signal.aborted) {
        reject(init.signal.reason ?? new DOMException('Aborted', 'AbortError'));
        return;
      }
      init.signal.addEventListener(
        'abort',
        () => reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError')),
        { once: true }
      );
    });
  }) as typeof fetch;

  const failFast = (label: string) =>
    new Promise<never>((_resolve, reject) =>
      setTimeout(() => reject(new Error(`${label}: fetch colgado no disparó AbortSignal.timeout`)), 1000)
    );

  try {
    await assert.rejects(
      () =>
        Promise.race([
          autocompleteDireccionLive('Av. Victoria', 'test-key', { timeoutMs: 30 }),
          failFast('autocompleteDireccionLive'),
        ]),
      (err: unknown) => err instanceof OrsError && err.code === 'ORS_INDISPONIBLE'
    );
    assert.ok(receivedSignal instanceof AbortSignal, 'autocompleteDireccionLive debe pasar AbortSignal');

    receivedSignal = null;
    await assert.rejects(
      () =>
        Promise.race([
          calcularRutaLive(ORIGEN_VALIDO, DESTINO_VALIDO, 'test-key', { timeoutMs: 30 }),
          failFast('calcularRutaLive'),
        ]),
      (err: unknown) => err instanceof OrsError && err.code === 'ORS_INDISPONIBLE'
    );
    assert.ok(receivedSignal instanceof AbortSignal, 'calcularRutaLive debe pasar AbortSignal');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// F-12: el buscador no se limita a un radio fijo alrededor de Puerto Iguazú; el foco sólo prioriza.
async function testAutocompleteSinRadioFijoConFoco() {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return new Response(JSON.stringify({ features: [] }), { status: 200 });
  }) as typeof fetch;
  try {
    await autocompleteDireccionLive('Eldorado', 'test-key', { foco: { lat: -26.4, lng: -54.63 } });
    await autocompleteDireccionLive('Eldorado', 'test-key');
  } finally {
    globalThis.fetch = originalFetch;
  }
  const conFoco = new URL(urls[0]).searchParams;
  assert.equal(conFoco.get('boundary.country'), 'AR');
  assert.equal(conFoco.get('boundary.circle.radius'), null, 'sin radio fijo');
  assert.equal(conFoco.get('focus.point.lat'), '-26.4');
  assert.equal(conFoco.get('focus.point.lon'), '-54.63');
  const sinFoco = new URL(urls[1]).searchParams;
  assert.equal(sinFoco.get('focus.point.lat'), null);
  assert.equal(sinFoco.get('boundary.circle.lat'), null);
}

async function run() {
  await testAutocompleteSinRadioFijoConFoco();
  await testBuscarDireccionesRequiereSesion();
  await testCotizarEnvioValidaRolYZonaAntesDeOrs();
  await testFetchOrsTimeoutLanzaOrsIndisponible();
  console.log('OK: Todas las aserciones de ERR-F02-03 (auth, rol, zona ST_Covers y timeout ORS) pasaron.');
}

run().catch((err) => {
  console.error('Error en err-f02-03-ors.test.ts:', err);
  process.exit(1);
});
