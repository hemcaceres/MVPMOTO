// ERR-F02-05: el buscador no encontraba direcciones con altura («Ruiz de Montoya 963»).
// Prueba sin red: Georef se simula con respuestas sintéticas con la forma de la API pública.
import assert from 'node:assert/strict';
import {
  buscarDireccionConAlturaGeoref,
  formatearNombre,
  limpiarCacheGeoref,
  textoTieneAltura,
  type GeorefFetch,
} from '../integrations/ors/georef';

const FOCO_IGUAZU = { lat: -25.5991, lng: -54.5735 };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function fakeGeoref(direcciones: unknown[], llamadas: string[]): GeorefFetch {
  return async (url) => {
    llamadas.push(url);
    if (url.includes('/ubicacion?')) {
      return jsonResponse({
        ubicacion: {
          provincia: { id: '54', nombre: 'Misiones' },
          departamento: { id: '54028', nombre: 'Iguazú' },
        },
      });
    }
    return jsonResponse({ direcciones, cantidad: direcciones.length });
  };
}

async function main() {
  // Detección de altura.
  assert.equal(textoTieneAltura('Ruiz de Montoya 963'), true);
  assert.equal(textoTieneAltura('Avenida General Juan Lavalle 5200'), true);
  assert.equal(textoTieneAltura('Av. Lavalle al 5200'), true);
  assert.equal(textoTieneAltura('Ruiz de Montoya'), false);
  assert.equal(textoTieneAltura('Hito Tres Fronteras'), false);

  assert.equal(formatearNombre('RUIZ DE MONTOYA'), 'Ruiz de Montoya');
  assert.equal(formatearNombre('Puerto Iguazú'), 'Puerto Iguazú');

  // Caso del reporte: devuelve la altura con coordenadas, acotado al departamento del foco.
  limpiarCacheGeoref();
  const llamadas: string[] = [];
  const res = await buscarDireccionConAlturaGeoref('Ruiz de Montoya 963', FOCO_IGUAZU, {
    fetcher: fakeGeoref(
      [
        {
          altura: { valor: 963 },
          calle: { id: '5402801000123', nombre: 'RUIZ DE MONTOYA' },
          departamento: { id: '54028', nombre: 'Iguazú' },
          localidad_censal: { id: '54028030', nombre: 'Puerto Iguazú' },
          provincia: { id: '54', nombre: 'Misiones' },
          ubicacion: { lat: -25.6001, lon: -54.5702 },
        },
        // Sin ubicación (altura fuera de rango): se descarta.
        {
          altura: { valor: 963 },
          calle: { id: 'x', nombre: 'RUIZ DE MONTOYA' },
          provincia: { id: '54', nombre: 'Misiones' },
          ubicacion: { lat: null, lon: null },
        },
      ],
      llamadas
    ),
  });
  assert.equal(res.length, 1);
  assert.equal(res[0].label, 'Ruiz de Montoya 963, Puerto Iguazú, Misiones');
  assert.equal(res[0].lat, -25.6001);
  assert.equal(res[0].lng, -54.5702);
  const urlDirecciones = llamadas.find((u) => u.includes('/direcciones?'))!;
  assert.match(urlDirecciones, /provincia=54/);
  assert.match(urlDirecciones, /departamento=54028/);
  assert.match(urlDirecciones, /direccion=Ruiz\+de\+Montoya\+963/);

  // La región del foco queda en cache: la segunda búsqueda no repite /ubicacion.
  const llamadas2: string[] = [];
  await buscarDireccionConAlturaGeoref('Ruiz de Montoya 900', FOCO_IGUAZU, {
    fetcher: fakeGeoref([], llamadas2),
  });
  assert.equal(llamadas2.filter((u) => u.includes('/ubicacion?')).length, 0);

  // Sin altura o sin foco no consulta Georef.
  const llamadas3: string[] = [];
  assert.deepEqual(
    await buscarDireccionConAlturaGeoref('Ruiz de Montoya', FOCO_IGUAZU, {
      fetcher: fakeGeoref([], llamadas3),
    }),
    []
  );
  assert.deepEqual(
    await buscarDireccionConAlturaGeoref('Ruiz de Montoya 963', null, {
      fetcher: fakeGeoref([], llamadas3),
    }),
    []
  );
  assert.equal(llamadas3.length, 0);

  // Georef caído: no rompe, devuelve [] (sigue ORS).
  limpiarCacheGeoref();
  assert.deepEqual(
    await buscarDireccionConAlturaGeoref('Ruiz de Montoya 963', FOCO_IGUAZU, {
      fetcher: async () => {
        throw new Error('red caída');
      },
    }),
    []
  );
  assert.deepEqual(
    await buscarDireccionConAlturaGeoref('Ruiz de Montoya 963', FOCO_IGUAZU, {
      fetcher: async () => jsonResponse({ error: 'x' }, 500),
    }),
    []
  );

  console.log('OK: Todas las aserciones de ERR-F02-05 (Georef con altura) pasaron.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
