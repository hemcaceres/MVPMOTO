import assert from 'node:assert/strict';
import {
  autocompleteGoogleLive,
  calcularRutaGoogleLive,
  decodeEncodedPolyline,
  placeDetailsGoogleLive,
} from '../integrations/google-maps/client';
import { SIMULAR_ERROR_GOOGLE_TOKEN } from '../integrations/google-maps/stub';
import {
  registrarUsoServicioGoogleMaps,
  validarSolicitudUsoMapsJs,
  type EstadoServicioGoogleMaps,
} from '../lib/google-maps/uso';
import { ok } from '../lib/result';
import {
  buscarDireccionesPlacesCore,
  cotizarEnvioCore,
  necesitaRefrescoCoords,
  obtenerDetalleLugarCore,
  resolverDestinoRecienteCore,
  TREINTA_DIAS_MS,
} from '../modules/envios/ors-actions-core';
import { enviarAvisoLimiteGoogleMaps } from '../modules/notificaciones/aviso-google-maps';

const ORIGEN_VALIDO = {
  direccion: 'Ruiz de Montoya 963, Posadas, Misiones',
  lat: -27.3671,
  lng: -55.8961,
  placeId: 'ChIJ-origen-123',
};

const DESTINO_VALIDO = {
  direccion: 'Avenida Lavalle 5200, Posadas, Misiones',
  lat: -27.3924,
  lng: -55.9102,
  placeId: 'ChIJ-destino-456',
};

function estadoActivo(servicio: EstadoServicioGoogleMaps['servicio'], usos = 10): EstadoServicioGoogleMaps {
  return {
    mes: '2026-12',
    servicio,
    usos,
    umbral: 9500,
    usarGoogleMaps: true,
    respaldoAlLimiteGratis: true,
    enRespaldo: false,
    debeUsarGoogle: true,
  };
}

function estadoEnRespaldo(servicio: EstadoServicioGoogleMaps['servicio']): EstadoServicioGoogleMaps {
  return {
    mes: '2026-12',
    servicio,
    usos: 9500,
    umbral: 9500,
    usarGoogleMaps: true,
    respaldoAlLimiteGratis: true,
    enRespaldo: true,
    debeUsarGoogle: false,
  };
}

async function testAdaptadoresGoogleConRespuestasSimuladas() {
  // 1. Autocomplete (New): valida payload con region AR, locationBias y sessionToken
  let capturedUrl = '';
  let capturedBody: Record<string, unknown> = {};
  let capturedHeaders: Record<string, string> = {};

  const suggestions = await autocompleteGoogleLive('Ruiz de Montoya 963', 'fake-server-key', {
    foco: { lat: -27.3621, lng: -55.9009 },
    sessionToken: 'sess-abc-123',
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedBody = JSON.parse(String(init?.body ?? '{}'));
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          suggestions: [
            {
              placePrediction: {
                placeId: 'place-963',
                text: { text: 'Ruiz de Montoya 963, Posadas, Misiones' },
                structuredFormat: {
                  mainText: { text: 'Ruiz de Montoya 963' },
                  secondaryText: { text: 'Posadas, Misiones' },
                },
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch,
  });

  assert.equal(capturedUrl, 'https://places.googleapis.com/v1/places:autocomplete');
  assert.equal(capturedHeaders['X-Goog-Api-Key'], 'fake-server-key');
  assert.deepEqual(capturedBody.includedRegionCodes, ['ar']);
  assert.equal(capturedBody.sessionToken, 'sess-abc-123');
  assert.ok(capturedBody.locationBias, 'Debe incluir locationBias cuando hay foco');
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].placeId, 'place-963');
  assert.equal(suggestions[0].lat, null);
  assert.equal(suggestions[0].proveedor, 'google');

  // 2. Place Details (Essentials): valida FieldMask y sessionToken
  let detailsUrl = '';
  let detailsMask = '';
  const detail = await placeDetailsGoogleLive('place-963', 'fake-server-key', {
    sessionToken: 'sess-abc-123',
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      detailsUrl = String(url);
      const h = (init?.headers ?? {}) as Record<string, string>;
      detailsMask = h['X-Goog-FieldMask'];
      return new Response(
        JSON.stringify({
          id: 'place-963',
          formattedAddress: 'Ruiz de Montoya 963, Posadas, Misiones',
          location: { latitude: -27.3671, longitude: -55.8961 },
        }),
        { status: 200 }
      );
    }) as typeof fetch,
  });

  assert.ok(detailsUrl.includes('/v1/places/place-963?sessionToken=sess-abc-123'));
  assert.equal(detailsMask, 'id,formattedAddress,location');
  assert.equal(detail.lat, -27.3671);
  assert.equal(detail.lng, -55.8961);
  assert.equal(detail.proveedor, 'google');

  // 3. Routes API (computeRoutes Essentials, DRIVE) + decodificación de polyline
  const encoded = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
  const decoded = decodeEncodedPolyline(encoded);
  assert.equal(decoded.length, 3);
  assert.ok(Math.abs(decoded[0][1] - 38.5) < 0.001);
  assert.ok(Math.abs(decoded[0][0] - -120.2) < 0.001);

  let routesMask = '';
  let routesBody: Record<string, unknown> = {};
  const ruta = await calcularRutaGoogleLive(
    { lat: -27.3671, lng: -55.8961 },
    { lat: -27.3924, lng: -55.9102 },
    'fake-server-key',
    {
      fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
        const h = (init?.headers ?? {}) as Record<string, string>;
        routesMask = h['X-Goog-FieldMask'];
        routesBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(
          JSON.stringify({
            routes: [
              {
                distanceMeters: 4120,
                duration: '540s',
                polyline: { encodedPolyline: encoded },
              },
            ],
          }),
          { status: 200 }
        );
      }) as typeof fetch,
    }
  );

  assert.equal(routesMask, 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline');
  assert.equal(routesBody.travelMode, 'DRIVE');
  assert.equal(ruta.distanciaM, 4120);
  assert.equal(ruta.duracionSeg, 540);
  assert.equal(ruta.rutaGeojson.type, 'LineString');
  assert.equal(ruta.rutaGeojson.coordinates.length, 3);
}

async function testFallbackAutomaticoAOrs() {
  // 1. Cuando Google está en respaldo (ej. llegó a 9500 o usar_google_maps=false), usa ORS sin llamar a Google
  let googleCalls = 0;
  let orsCalls = 0;
  const resRespaldo = await buscarDireccionesPlacesCore(
    'Av. Victoria',
    {
      getUser: async () => ({ user: { id: 'comercio-1' }, error: null }),
      getUserRole: async () => ({ rol: 'comercio', error: null }),
      consultarServicio: async () => estadoEnRespaldo('autocomplete'),
      autocompleteGoogle: async () => {
        googleCalls += 1;
        return [];
      },
      autocompleteDireccion: async (q) => {
        orsCalls += 1;
        return [{ id: 'ors-1', label: q, lat: -25.5991, lng: -54.5735 }];
      },
    },
    null,
    'sess-1'
  );

  assert.equal(resRespaldo.ok, true);
  assert.equal(googleCalls, 0, 'No debe llamar a Google cuando el servicio está en respaldo');
  assert.equal(orsCalls, 1, 'Debe usar ORS cuando está en respaldo');
  if (resRespaldo.ok) {
    assert.equal(resRespaldo.data[0].proveedor, 'ors');
    assert.equal(resRespaldo.data[0].placeId, null);
  }

  // 2. Cuando Google falla/rechaza, hace fallback automático a ORS y NO suma uso de Google
  let usoRegistrado = 0;
  const resFalla = await buscarDireccionesPlacesCore(
    `Av. Victoria ${SIMULAR_ERROR_GOOGLE_TOKEN}`,
    {
      getUser: async () => ({ user: { id: 'comercio-1' }, error: null }),
      getUserRole: async () => ({ rol: 'comercio', error: null }),
      consultarServicio: async () => estadoActivo('autocomplete'),
      registrarUso: async () => {
        usoRegistrado += 1;
      },
      autocompleteDireccion: async () => [
        { id: 'ors-2', label: 'Av. Victoria Aguirre 100', lat: -25.5991, lng: -54.5735 },
      ],
    },
    null,
    'sess-2'
  );

  assert.equal(resFalla.ok, true);
  assert.equal(usoRegistrado, 0, 'No debe incrementar el contador si Google falló');
  if (resFalla.ok) {
    assert.equal(resFalla.data[0].proveedor, 'ors');
  }

  // 3. Cotización pasa origenPlaceId y destinoPlaceId y cae a ORS si Google Routes falla
  let capturedCotRpc: Record<string, unknown> = {};
  const resCot = await cotizarEnvioCore(
    {
      origenDireccion: ORIGEN_VALIDO.direccion,
      origenLat: ORIGEN_VALIDO.lat,
      origenLng: ORIGEN_VALIDO.lng,
      origenPlaceId: ORIGEN_VALIDO.placeId,
      destinoDireccion: DESTINO_VALIDO.direccion,
      destinoLat: DESTINO_VALIDO.lat,
      destinoLng: DESTINO_VALIDO.lng,
      destinoPlaceId: DESTINO_VALIDO.placeId,
    },
    {
      getUser: async () => ({ user: { id: 'comercio-1' }, error: null }),
      getUserRole: async () => ({ rol: 'comercio', error: null }),
      checkPointInZone: async () => ok({ enZona: true, ciudadId: 'ciudad-1' }),
      consultarServicio: async () => estadoActivo('routes'),
      calcularRutaGoogle: async () => {
        throw new Error('Google Routes 429');
      },
      registrarUso: async () => {
        usoRegistrado += 1;
      },
      cotizarEnvioRpc: async (params) => {
        capturedCotRpc = params;
        return {
          data: {
            ok: true,
            data: {
              cotizacion_id: 'cot-1',
              origen_direccion: params.p_origen_direccion,
              origen_lat: params.p_origen_lat,
              origen_lng: params.p_origen_lng,
              origen_place_id: params.p_origen_place_id,
              destino_direccion: params.p_destino_direccion,
              destino_lat: params.p_destino_lat,
              destino_lng: params.p_destino_lng,
              destino_place_id: params.p_destino_place_id,
              distancia_m: params.p_distancia_m,
              duracion_seg: params.p_duracion_seg,
              ruta_geojson: params.p_ruta_geojson,
              precio_centavos: 250000,
            },
          },
          error: null,
        };
      },
    }
  );

  assert.equal(resCot.ok, true);
  assert.equal(usoRegistrado, 0, 'No suma routes si Google Routes falló y cayó a ORS');
  assert.equal(capturedCotRpc.p_origen_place_id, ORIGEN_VALIDO.placeId);
  assert.equal(capturedCotRpc.p_destino_place_id, DESTINO_VALIDO.placeId);
}

async function testContador9500YAvisosBrevoPush() {
  // Simular ambos modos: respaldoAlLimiteGratis = true y false
  for (const respaldoAlLimiteGratis of [true, false]) {
    let avisoLlamado = 0;
    let pushDisparado = 0;
    let mailSubject = '';
    let mailBodyText = '';
    let toEmails: string[] = [];

    const reg = await registrarUsoServicioGoogleMaps('autocomplete', 1, {
      registrarUsoRpc: async () => ({
        data: {
          ok: true,
          data: {
            mes: '2026-12',
            servicio: 'autocomplete',
            usos: 9500,
            umbral: 9500,
            alcanzo_limite: true,
            debe_avisar: true,
            usar_google_maps: true,
            respaldo_al_limite_gratis: respaldoAlLimiteGratis,
            en_respaldo: respaldoAlLimiteGratis,
          },
        },
        error: null,
      }),
      enviarAviso: async (input) => {
        avisoLlamado += 1;
        await enviarAvisoLimiteGoogleMaps(input, {
          brevoApiKey: 'brevo-test-key',
          getAdminEmails: async () => [
            { perfilId: 'admin-1', nombre: 'Admin Uno', email: 'admin1@motomandado.test' },
          ],
          dispararPush: () => {
            pushDisparado += 1;
          },
          fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
            const b = JSON.parse(String(init?.body ?? '{}')) as {
              subject?: string;
              textContent?: string;
              to?: Array<{ email: string }>;
            };
            mailSubject = b.subject ?? '';
            mailBodyText = b.textContent ?? '';
            toEmails = (b.to ?? []).map((t) => t.email);
            return new Response(JSON.stringify({ messageId: 'msg-1' }), { status: 201 });
          }) as typeof fetch,
        });
      },
    });

    assert.ok(reg);
    assert.equal(reg.usos, 9500);
    assert.equal(reg.enRespaldo, respaldoAlLimiteGratis);
    assert.equal(avisoLlamado, 1);
    assert.equal(pushDisparado, 1);
    assert.ok(mailSubject.includes('Google Maps'));
    assert.ok(mailBodyText.includes('9500 / 9500'));
    assert.deepEqual(toEmails, ['admin1@motomandado.test']);
  }
}

async function testRefresco30DiasYPlaceDetails() {
  const ahora = Date.UTC(2026, 11, 17, 12, 0, 0);
  const hace29Dias = new Date(ahora - 29 * 24 * 60 * 60 * 1000).toISOString();
  const hace31Dias = new Date(ahora - TREINTA_DIAS_MS - 60_000).toISOString();

  assert.equal(necesitaRefrescoCoords(hace29Dias, -25.6, -54.57, ahora), false);
  assert.equal(necesitaRefrescoCoords(hace31Dias, -25.6, -54.57, ahora), true);
  assert.equal(necesitaRefrescoCoords(hace29Dias, null, null, ahora), true);
  assert.equal(necesitaRefrescoCoords(null, -25.6, -54.57, ahora), true);

  let detailCalls = 0;
  let usoCalls = 0;
  const detRes = await obtenerDetalleLugarCore(
    { placeId: 'place-963', sessionToken: 'sess-xyz' },
    {
      getUser: async () => ({ user: { id: 'comercio-1' }, error: null }),
      getUserRole: async () => ({ rol: 'comercio', error: null }),
      consultarServicio: async () => estadoActivo('place_details'),
      registrarUso: async () => {
        usoCalls += 1;
      },
      placeDetailsGoogle: async (placeId) => {
        detailCalls += 1;
        return {
          placeId,
          direccion: ORIGEN_VALIDO.direccion,
          lat: ORIGEN_VALIDO.lat,
          lng: ORIGEN_VALIDO.lng,
          proveedor: 'google',
        };
      },
    }
  );

  assert.equal(detRes.ok, true);
  assert.equal(detailCalls, 1);
  assert.equal(usoCalls, 1);

  // En modo respaldo ORS, obtenerDetalleLugarCore devuelve GOOGLE_MAPS_DESACTIVADO sin llamar a Google
  let detailCallsRespaldo = 0;
  let usoCallsRespaldo = 0;
  const detRespaldo = await obtenerDetalleLugarCore(
    { placeId: 'place-963' },
    {
      getUser: async () => ({ user: { id: 'comercio-1' }, error: null }),
      getUserRole: async () => ({ rol: 'comercio', error: null }),
      consultarServicio: async () => estadoEnRespaldo('place_details'),
      registrarUso: async () => {
        usoCallsRespaldo += 1;
      },
      placeDetailsGoogle: async () => {
        detailCallsRespaldo += 1;
        throw new Error('No debe llamarse en respaldo');
      },
    }
  );
  assert.equal(detRespaldo.ok, false);
  if (!detRespaldo.ok) {
    assert.equal(detRespaldo.error.code, 'GOOGLE_MAPS_DESACTIVADO');
  }
  assert.equal(detailCallsRespaldo, 0);
  assert.equal(usoCallsRespaldo, 0);

  // resolverDestinoRecienteCore: refresca cuando >30 días o cuando coords son null
  let refrescoCalls = 0;
  const depsRefresco = {
    getUser: async () => ({ user: { id: 'cliente-1' }, error: null }),
    getUserRole: async () => ({ rol: 'particular' as const, error: null }),
    consultarServicio: async () => estadoActivo('place_details'),
    registrarUso: async () => undefined,
    placeDetailsGoogle: async (placeId: string) => {
      refrescoCalls += 1;
      return {
        placeId,
        direccion: 'Avenida Lavalle 5200, Posadas, Misiones',
        lat: -27.3924,
        lng: -55.9102,
        proveedor: 'google' as const,
      };
    },
  };

  const resVencido = await resolverDestinoRecienteCore(
    {
      direccion: 'Lavalle 5200',
      lat: -27.39,
      lng: -55.91,
      placeId: 'ChIJ-destino-456',
      creadoEn: hace31Dias,
      ahoraMs: ahora,
    },
    depsRefresco
  );
  assert.equal(resVencido.ok, true);
  if (resVencido.ok) {
    assert.equal(resVencido.data.refrescado, true);
    assert.equal(resVencido.data.lat, -27.3924);
  }
  assert.equal(refrescoCalls, 1);

  const resNullCoords = await resolverDestinoRecienteCore(
    {
      direccion: 'Lavalle 5200',
      lat: null,
      lng: null,
      placeId: 'ChIJ-destino-456',
      requiereRefresco: true,
      creadoEn: hace29Dias,
      ahoraMs: ahora,
    },
    depsRefresco
  );
  assert.equal(resNullCoords.ok, true);
  if (resNullCoords.ok) {
    assert.equal(resNullCoords.data.refrescado, true);
  }
  assert.equal(refrescoCalls, 2);

  const resVigente = await resolverDestinoRecienteCore(
    {
      direccion: 'Lavalle 5200',
      lat: -27.39,
      lng: -55.91,
      placeId: 'ChIJ-destino-456',
      requiereRefresco: false,
      creadoEn: hace29Dias,
      ahoraMs: ahora,
    },
    depsRefresco
  );
  assert.equal(resVigente.ok, true);
  if (resVigente.ok) {
    assert.equal(resVigente.data.refrescado, false);
    assert.equal(resVigente.data.lat, -27.39);
  }
  assert.equal(refrescoCalls, 2);

  const resSinCoordsNiPlace = await resolverDestinoRecienteCore(
    {
      direccion: 'Sin coords',
      lat: null,
      lng: null,
      placeId: null,
    },
    depsRefresco
  );
  assert.equal(resSinCoordsNiPlace.ok, false);
  if (!resSinCoordsNiPlace.ok) {
    assert.equal(resSinCoordsNiPlace.error.code, 'COORDENADAS_NO_DISPONIBLES');
  }
}

async function testValidacionYRegistroUsoMapsJs() {
  assert.deepEqual(validarSolicitudUsoMapsJs({}), { ok: true, servicio: 'maps_js' });
  assert.deepEqual(validarSolicitudUsoMapsJs({ servicio: 'maps_js' }), {
    ok: true,
    servicio: 'maps_js',
  });
  const invalido = validarSolicitudUsoMapsJs({ servicio: 'routes' });
  assert.equal(invalido.ok, false);
  if (!invalido.ok) {
    assert.equal(invalido.code, 'SERVICIO_NO_PERMITIDO');
  }

  let servicioRegistrado = '';
  let cantidadRegistrada = 0;
  const reg = await registrarUsoServicioGoogleMaps('maps_js', 1, {
    registrarUsoRpc: async (servicio, cantidad) => {
      servicioRegistrado = servicio;
      cantidadRegistrada = cantidad ?? 0;
      return {
        data: {
          ok: true,
          data: {
            mes: '2026-12',
            servicio: 'maps_js',
            usos: 1,
            umbral: 9500,
            alcanzo_limite: false,
            debe_avisar: false,
            usar_google_maps: true,
            respaldo_al_limite_gratis: true,
            en_respaldo: false,
          },
        },
        error: null,
      };
    },
  });
  assert.ok(reg);
  assert.equal(servicioRegistrado, 'maps_js');
  assert.equal(cantidadRegistrada, 1);
  assert.equal(reg.servicio, 'maps_js');
  assert.equal(reg.usos, 1);
}

async function main() {
  await testAdaptadoresGoogleConRespuestasSimuladas();
  await testFallbackAutomaticoAOrs();
  await testContador9500YAvisosBrevoPush();
  await testRefresco30DiasYPlaceDetails();
  await testValidacionYRegistroUsoMapsJs();
  console.log('OK: tests/f15-google-maps.test.ts');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
