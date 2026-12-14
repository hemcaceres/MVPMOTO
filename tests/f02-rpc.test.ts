import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { autocompleteDireccion, calcularRuta, OrsError } from '../integrations/ors';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

assert.ok(SUPABASE_URL, 'Falta NEXT_PUBLIC_SUPABASE_URL');
assert.ok(PUBLISHABLE_KEY, 'Falta NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
assert.ok(SERVICE_ROLE_KEY, 'Falta SUPABASE_SERVICE_ROLE_KEY');

const TEST_PASSWORD = 'TestPassword123!';

const ORIGEN_IGUAZU = {
  direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
  lat: -25.5991,
  lng: -54.5735,
};

const DESTINO_IGUAZU = {
  direccion: 'Av. Tres Fronteras 550, Puerto Iguazú',
  lat: -25.5935,
  lng: -54.5855,
};

const FUERA_ZONA_POSADAS = {
  direccion: 'Posadas, Misiones',
  lat: -27.3621,
  lng: -55.9009,
};

async function signInAs(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL!, PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: TEST_PASSWORD });
  assert.ifError(error);
  return client;
}

async function run() {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const comercio = await signInAs('comercio@motomandado.test');
  const particular = await signInAs('particular@motomandado.test');

  const {
    data: { user: comercioUser },
  } = await comercio.auth.getUser();
  const {
    data: { user: particularUser },
  } = await particular.auth.getUser();
  assert.ok(comercioUser, 'Se requiere usuario comercio');
  assert.ok(particularUser, 'Se requiere usuario particular');

  const createdEnvioIds: string[] = [];
  const createdCotizacionIds: string[] = [];

  try {
    console.log('1. Verificando AC-001: calcular_precio (4 escenarios) y franja crítica...');
    // Escenario 1: distancia corta (aplica precio_minimo = 250000), fuera de franja (miércoles 14:00 AR)
    const { data: p1, error: e1 } = await comercio.rpc('calcular_precio', {
      p_distancia_m: 1000,
      p_momento: '2026-11-25T14:00:00-03:00',
    });
    assert.ifError(e1);
    assert.equal(p1.precio_base_centavos, 250000);
    assert.equal(p1.recargo_centavos, 0);
    assert.equal(p1.precio_centavos, 250000);
    assert.equal(p1.comision_centavos, 37500);
    assert.equal(p1.ganancia_motociclista_centavos, 212500);
    assert.equal(p1.cargo_cancelacion_centavos, 100000);
    assert.equal(p1.en_franja_critica, false);
    assert.ok(p1.cargo_cancelacion_centavos <= p1.precio_base_centavos);

    // Escenario 2: distancia mayor (3500m -> 420000), fuera de franja
    const { data: p2, error: e2 } = await comercio.rpc('calcular_precio', {
      p_distancia_m: 3500,
      p_momento: '2026-11-25T14:00:00-03:00',
    });
    assert.ifError(e2);
    assert.equal(p2.precio_base_centavos, 420000);
    assert.equal(p2.recargo_centavos, 0);
    assert.equal(p2.precio_centavos, 420000);
    assert.equal(p2.comision_centavos, 63000);
    assert.equal(p2.ganancia_motociclista_centavos, 357000);
    assert.equal(p2.en_franja_critica, false);

    // Escenario 3: distancia corta, dentro de franja crítica (miércoles 21:00 AR)
    const { data: p3, error: e3 } = await comercio.rpc('calcular_precio', {
      p_distancia_m: 1000,
      p_momento: '2026-11-25T21:00:00-03:00',
    });
    assert.ifError(e3);
    assert.equal(p3.precio_base_centavos, 250000);
    assert.equal(p3.recargo_centavos, 80000);
    assert.equal(p3.precio_centavos, 330000);
    assert.equal(p3.comision_centavos, 37500);
    assert.equal(p3.ganancia_motociclista_centavos, 292500);
    assert.equal(p3.en_franja_critica, true);

    // Escenario 4: distancia mayor con redondeo ROUND() (2333m -> 279960, comision 41994), domingo 15:00 AR
    const { data: p4, error: e4 } = await comercio.rpc('calcular_precio', {
      p_distancia_m: 2333,
      p_momento: '2026-11-29T15:00:00-03:00',
    });
    assert.ifError(e4);
    assert.equal(p4.precio_base_centavos, 279960);
    assert.equal(p4.recargo_centavos, 80000);
    assert.equal(p4.precio_centavos, 359960);
    assert.equal(p4.comision_centavos, 41994);
    assert.equal(p4.ganancia_motociclista_centavos, 317966);
    assert.equal(p4.en_franja_critica, true);
    assert.ok(p4.cargo_cancelacion_centavos <= p4.precio_base_centavos);

    // Cruce de medianoche en esta_en_franja_critica (viernes 22:00 a sábado 02:00)
    const franjaMedianoche = [{ dias: [5], desde: '22:00', hasta: '02:00' }];
    const { data: fnMadrugada } = await comercio.rpc('esta_en_franja_critica', {
      p_franjas: franjaMedianoche,
      p_momento: '2026-11-28T01:30:00-03:00', // Sábado 01:30 AR
    });
    assert.equal(fnMadrugada, true, 'Debe detectar cruce de medianoche');

    console.log('2. Verificando AC-002: ST_Covers, fuera de zona, cota geométrica y stub ORS...');
    const { data: zDentro } = await comercio.rpc('punto_en_zona_servicio', {
      p_lat: ORIGEN_IGUAZU.lat,
      p_lng: ORIGEN_IGUAZU.lng,
    });
    assert.equal(zDentro.ok, true);
    assert.equal(zDentro.data.en_zona, true);

    const { data: zFuera } = await comercio.rpc('punto_en_zona_servicio', {
      p_lat: FUERA_ZONA_POSADAS.lat,
      p_lng: FUERA_ZONA_POSADAS.lng,
    });
    assert.equal(zFuera.ok, true);
    assert.equal(zFuera.data.en_zona, false);

    const rutaStub = await calcularRuta(ORIGEN_IGUAZU, DESTINO_IGUAZU);
    assert.ok(rutaStub.distanciaM > 0);
    assert.equal(rutaStub.rutaGeojson.type, 'LineString');

    const { data: cotOrigenFuera } = await adminService.rpc('cotizar_envio', {
      p_cliente_id: comercioUser.id,
      p_origen_direccion: FUERA_ZONA_POSADAS.direccion,
      p_origen_lat: FUERA_ZONA_POSADAS.lat,
      p_origen_lng: FUERA_ZONA_POSADAS.lng,
      p_destino_direccion: DESTINO_IGUAZU.direccion,
      p_destino_lat: DESTINO_IGUAZU.lat,
      p_destino_lng: DESTINO_IGUAZU.lng,
      p_distancia_m: rutaStub.distanciaM,
      p_duracion_seg: rutaStub.duracionSeg,
      p_ruta_geojson: rutaStub.rutaGeojson,
    });
    assert.equal(cotOrigenFuera.ok, false);
    assert.equal(cotOrigenFuera.error.code, 'ORIGEN_FUERA_DE_ZONA');

    const { data: cotDestinoFuera } = await adminService.rpc('cotizar_envio', {
      p_cliente_id: comercioUser.id,
      p_origen_direccion: ORIGEN_IGUAZU.direccion,
      p_origen_lat: ORIGEN_IGUAZU.lat,
      p_origen_lng: ORIGEN_IGUAZU.lng,
      p_destino_direccion: FUERA_ZONA_POSADAS.direccion,
      p_destino_lat: FUERA_ZONA_POSADAS.lat,
      p_destino_lng: FUERA_ZONA_POSADAS.lng,
      p_distancia_m: rutaStub.distanciaM,
      p_duracion_seg: rutaStub.duracionSeg,
      p_ruta_geojson: rutaStub.rutaGeojson,
    });
    assert.equal(cotDestinoFuera.ok, false);
    assert.equal(cotDestinoFuera.error.code, 'DESTINO_FUERA_DE_ZONA');

    const { data: cotDistManipulada } = await adminService.rpc('cotizar_envio', {
      p_cliente_id: comercioUser.id,
      p_origen_direccion: ORIGEN_IGUAZU.direccion,
      p_origen_lat: ORIGEN_IGUAZU.lat,
      p_origen_lng: ORIGEN_IGUAZU.lng,
      p_destino_direccion: DESTINO_IGUAZU.direccion,
      p_destino_lat: DESTINO_IGUAZU.lat,
      p_destino_lng: DESTINO_IGUAZU.lng,
      p_distancia_m: 10,
      p_duracion_seg: 30,
      p_ruta_geojson: rutaStub.rutaGeojson,
    });
    assert.equal(cotDistManipulada.ok, false);
    assert.equal(cotDistManipulada.error.code, 'DISTANCIA_INVALIDA');

    // ERR-F02-02: authenticated (comercio) no debe poder invocar cotizar_envio directamente
    const { error: authCotErr } = await comercio.rpc('cotizar_envio', {
      p_cliente_id: comercioUser.id,
      p_origen_direccion: ORIGEN_IGUAZU.direccion,
      p_origen_lat: ORIGEN_IGUAZU.lat,
      p_origen_lng: ORIGEN_IGUAZU.lng,
      p_destino_direccion: DESTINO_IGUAZU.direccion,
      p_destino_lat: DESTINO_IGUAZU.lat,
      p_destino_lng: DESTINO_IGUAZU.lng,
      p_distancia_m: rutaStub.distanciaM,
      p_duracion_seg: rutaStub.duracionSeg,
      p_ruta_geojson: rutaStub.rutaGeojson,
    });
    assert.ok(authCotErr, 'comercio (authenticated) no debe poder ejecutar cotizar_envio directamente');
    assert.ok(
      authCotErr.code === '42501' || /permission denied/i.test(authCotErr.message ?? ''),
      `Se esperaba 42501 / permission denied, recibido ${authCotErr.code}: ${authCotErr.message}`
    );

    assert.deepEqual(await autocompleteDireccion('Ig'), []);
    const sugIguazu = await autocompleteDireccion('Iguazu');
    assert.ok(sugIguazu.length >= 2);
    await assert.rejects(
      () => autocompleteDireccion('__SIMULAR_ERROR_ORS__'),
      (err: unknown) => err instanceof OrsError && err.code === 'ORS_INDISPONIBLE'
    );

    console.log('3. Verificando AC-004: creación de envío Comercio con PIN y 2 envíos activos...');
    const { data: cotOk1, error: cotErr1 } = await adminService.rpc('cotizar_envio', {
      p_cliente_id: comercioUser.id,
      p_origen_direccion: ORIGEN_IGUAZU.direccion,
      p_origen_lat: ORIGEN_IGUAZU.lat,
      p_origen_lng: ORIGEN_IGUAZU.lng,
      p_destino_direccion: DESTINO_IGUAZU.direccion,
      p_destino_lat: DESTINO_IGUAZU.lat,
      p_destino_lng: DESTINO_IGUAZU.lng,
      p_distancia_m: rutaStub.distanciaM,
      p_duracion_seg: rutaStub.duracionSeg,
      p_ruta_geojson: rutaStub.rutaGeojson,
    });
    assert.ifError(cotErr1);
    assert.equal(cotOk1.ok, true);
    createdCotizacionIds.push(cotOk1.data.cotizacion_id);

    const { data: env1, error: envErr1 } = await comercio.rpc('crear_envio', {
      p_cotizacion_id: cotOk1.data.cotizacion_id,
      p_descripcion_paquete: 'Caja medicamentos',
      p_destinatario_nombre: 'Juan Prueba',
      p_destinatario_telefono: '+5493757000010',
    });
    assert.ifError(envErr1);
    assert.equal(env1.ok, true);
    assert.equal(env1.data.estado, 'buscando');
    assert.match(env1.data.pin_visible, /^[0-9]{4}$/);
    createdEnvioIds.push(env1.data.envio_id);

    const { data: eventos1 } = await adminService
      .from('envio_eventos')
      .select('*')
      .eq('envio_id', env1.data.envio_id);
    assert.equal(eventos1?.length, 1);
    assert.equal(eventos1[0].estado_anterior, null);
    assert.equal(eventos1[0].estado_nuevo, 'buscando');

    const { data: pin1 } = await adminService
      .from('envio_pines')
      .select('*')
      .eq('envio_id', env1.data.envio_id)
      .single();
    assert.equal(pin1.pin_visible, env1.data.pin_visible);
    assert.equal(pin1.intentos_fallidos, 0);

    // Segundo envío simultáneo del mismo comercio
    const { data: cotOk2 } = await adminService.rpc('cotizar_envio', {
      p_cliente_id: comercioUser.id,
      p_origen_direccion: ORIGEN_IGUAZU.direccion,
      p_origen_lat: ORIGEN_IGUAZU.lat,
      p_origen_lng: ORIGEN_IGUAZU.lng,
      p_destino_direccion: DESTINO_IGUAZU.direccion,
      p_destino_lat: DESTINO_IGUAZU.lat,
      p_destino_lng: DESTINO_IGUAZU.lng,
      p_distancia_m: rutaStub.distanciaM,
      p_duracion_seg: rutaStub.duracionSeg,
      p_ruta_geojson: rutaStub.rutaGeojson,
    });
    assert.equal(cotOk2.ok, true);
    createdCotizacionIds.push(cotOk2.data.cotizacion_id);

    const { data: env2 } = await comercio.rpc('crear_envio', {
      p_cotizacion_id: cotOk2.data.cotizacion_id,
      p_descripcion_paquete: 'Sobre documentos',
      p_destinatario_nombre: 'Ana Prueba',
      p_destinatario_telefono: '+5493757000011',
    });
    assert.equal(env2.ok, true);
    createdEnvioIds.push(env2.data.envio_id);

    console.log('4. Verificando AC-005: PRECIO_CAMBIO y cotización vencida...');
    const { data: cotCambio } = await adminService.rpc('cotizar_envio', {
      p_cliente_id: comercioUser.id,
      p_origen_direccion: ORIGEN_IGUAZU.direccion,
      p_origen_lat: ORIGEN_IGUAZU.lat,
      p_origen_lng: ORIGEN_IGUAZU.lng,
      p_destino_direccion: DESTINO_IGUAZU.direccion,
      p_destino_lat: DESTINO_IGUAZU.lat,
      p_destino_lng: DESTINO_IGUAZU.lng,
      p_distancia_m: 3500,
      p_duracion_seg: 420,
      p_ruta_geojson: rutaStub.rutaGeojson,
    });
    assert.equal(cotCambio.ok, true);
    createdCotizacionIds.push(cotCambio.data.cotizacion_id);

    const { data: cfgOrig } = await adminService
      .from('ciudades')
      .select('tarifa_por_km_centavos')
      .eq('codigo', 'IGU')
      .single();
    assert.ok(cfgOrig);

    try {
      await adminService
        .from('ciudades')
        .update({ tarifa_por_km_centavos: cfgOrig.tarifa_por_km_centavos + 50000 })
        .eq('codigo', 'IGU');

      const { data: resCambio } = await comercio.rpc('crear_envio', {
        p_cotizacion_id: cotCambio.data.cotizacion_id,
        p_descripcion_paquete: 'Pedido test cambio',
        p_destinatario_nombre: 'Carlos Prueba',
        p_destinatario_telefono: '+5493757000012',
      });
      assert.equal(resCambio.ok, false);
      assert.equal(resCambio.error.code, 'PRECIO_CAMBIO');
    } finally {
      await adminService
        .from('ciudades')
        .update({ tarifa_por_km_centavos: cfgOrig.tarifa_por_km_centavos })
        .eq('codigo', 'IGU');
    }

    // Cotización vencida
    await adminService
      .from('cotizaciones')
      .update({ expira_en: new Date(Date.now() - 60_000).toISOString() })
      .eq('id', cotCambio.data.cotizacion_id);

    const { data: resVencida } = await comercio.rpc('crear_envio', {
      p_cotizacion_id: cotCambio.data.cotizacion_id,
      p_descripcion_paquete: 'Pedido vencido',
      p_destinatario_nombre: 'Carlos Prueba',
      p_destinatario_telefono: '+5493757000012',
    });
    assert.equal(resVencida.ok, false);
    assert.equal(resVencida.error.code, 'COTIZACION_VENCIDA');

    console.log('5. Verificando AC-006 (F-05): Particular cotiza y crear_envio nace en pendiente_pago...');
    const { data: cotPart } = await adminService.rpc('cotizar_envio', {
      p_cliente_id: particularUser.id,
      p_origen_direccion: ORIGEN_IGUAZU.direccion,
      p_origen_lat: ORIGEN_IGUAZU.lat,
      p_origen_lng: ORIGEN_IGUAZU.lng,
      p_destino_direccion: DESTINO_IGUAZU.direccion,
      p_destino_lat: DESTINO_IGUAZU.lat,
      p_destino_lng: DESTINO_IGUAZU.lng,
      p_distancia_m: rutaStub.distanciaM,
      p_duracion_seg: rutaStub.duracionSeg,
      p_ruta_geojson: rutaStub.rutaGeojson,
    });
    assert.equal(cotPart.ok, true);
    createdCotizacionIds.push(cotPart.data.cotizacion_id);

    const { data: resPart } = await particular.rpc('crear_envio', {
      p_cotizacion_id: cotPart.data.cotizacion_id,
      p_descripcion_paquete: 'Llaves',
      p_destinatario_nombre: 'Particular Prueba',
      p_destinatario_telefono: '+5493757000003',
    });
    assert.equal(resPart.ok, true);
    assert.equal(resPart.data.estado, 'pendiente_pago');
    assert.equal(resPart.data.pin_visible, null);
    createdEnvioIds.push(resPart.data.envio_id);

    console.log('OK: Todas las aserciones RPC de F-02 pasaron.');
  } finally {
    if (createdEnvioIds.length > 0) {
      const { data: conMovs, error: movsErr } = await adminService
        .from('movimientos')
        .select('envio_id')
        .in('envio_id', createdEnvioIds);
      assert.ifError(movsErr);
      const bloqueados = new Set((conMovs ?? []).map((m) => m.envio_id));
      const eliminables = createdEnvioIds.filter((id) => !bloqueados.has(id));
      if (eliminables.length > 0) {
        const { error: delErr } = await adminService.from('envios').delete().in('id', eliminables);
        assert.ifError(delErr);
      }
    }
    if (createdCotizacionIds.length > 0) {
      await adminService.from('cotizaciones').delete().in('id', createdCotizacionIds);
    }
  }
}

run().catch((err) => {
  console.error('FALLO en tests/f02-rpc.test.ts:', err);
  process.exit(1);
});
