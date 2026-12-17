import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

assert.ok(ANON_KEY, 'Falta NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env.local');
assert.ok(SERVICE_KEY, 'Falta SUPABASE_SERVICE_ROLE_KEY en .env.local');

const SEED_IDS = {
  admin: '00000000-0000-0000-0000-000000000001',
  comercio: '00000000-0000-0000-0000-000000000002',
};

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function signIn(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({
    email,
    password: 'PasswordLocal123!',
  });
  assert.ifError(error);
  return client;
}

async function main() {
  const adminUser = await signIn('admin@motomandado.test');
  const comercioUser = await signIn('comercio@motomandado.test');

  // 1. Verificar config inicial (usar_google_maps=false, respaldo_al_limite_gratis=true)
  const { data: cfgRes, error: cfgErr } = await adminUser.rpc('admin_obtener_config');
  assert.ifError(cfgErr);
  assert.equal(cfgRes.ok, true);
  assert.equal(cfgRes.data.usar_google_maps, false);
  assert.equal(cfgRes.data.respaldo_al_limite_gratis, true);

  // 2. Activar usar_google_maps desde Admin
  const { data: updRes, error: updErr } = await adminUser.rpc('admin_actualizar_google_maps_config', {
    p_usar_google_maps: true,
    p_respaldo_al_limite_gratis: true,
  });
  assert.ifError(updErr);
  assert.equal(updRes.ok, true);
  assert.equal(updRes.data.usar_google_maps, true);

  // Comercio no puede actualizar config de Google Maps
  const { data: denyRes } = await comercioUser.rpc('admin_actualizar_google_maps_config', {
    p_usar_google_maps: false,
    p_respaldo_al_limite_gratis: false,
  });
  assert.equal(denyRes.ok, false);
  assert.equal(denyRes.error.code, 'NO_AUTORIZADO');

  // 3. Contador mensual atómico hasta 9500 y push_admin encolado una sola vez
  const mesTest = '2026-01';
  await admin.from('google_maps_uso_mensual').delete().eq('mes', mesTest);

  const { data: reg1, error: reg1Err } = await admin.rpc('registrar_uso_google_maps', {
    p_servicio: 'autocomplete',
    p_cantidad: 9499,
    p_mes: mesTest,
  });
  assert.ifError(reg1Err);
  assert.equal(reg1.ok, true);
  assert.equal(reg1.data.usos, 9499);
  assert.equal(reg1.data.debe_avisar, false);
  assert.equal(reg1.data.en_respaldo, false);

  const { data: reg2, error: reg2Err } = await admin.rpc('registrar_uso_google_maps', {
    p_servicio: 'autocomplete',
    p_cantidad: 1,
    p_mes: mesTest,
  });
  assert.ifError(reg2Err);
  assert.equal(reg2.ok, true);
  assert.equal(reg2.data.usos, 9500);
  assert.equal(reg2.data.debe_avisar, true, 'Debe avisar al llegar a 9500');
  assert.equal(reg2.data.en_respaldo, true, 'Debe pasar a respaldo al llegar a 9500');

  const { data: reg3, error: reg3Err } = await admin.rpc('registrar_uso_google_maps', {
    p_servicio: 'autocomplete',
    p_cantidad: 1,
    p_mes: mesTest,
  });
  assert.ifError(reg3Err);
  assert.equal(reg3.data.usos, 9501);
  assert.equal(reg3.data.debe_avisar, false, 'Solo debe avisar una vez por servicio y mes');

  // Verificar outbox push_admin
  const { data: pushRows } = await admin
    .from('tareas_salientes')
    .select('id, tipo, destinatario_id, clave_idempotencia, payload')
    .eq('tipo', 'push_admin')
    .like('clave_idempotencia', `push_admin:gmaps_limite:${mesTest}:autocomplete:%`);
  assert.ok(pushRows && pushRows.length >= 1, 'Debe haber encolado push_admin en tareas_salientes');

  // 4. Cotización y envío con place_id + borrado a los 30 días (AC-005)
  const { data: cotRes, error: cotErr } = await admin.rpc('cotizar_envio', {
    p_cliente_id: SEED_IDS.comercio,
    p_origen_direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
    p_origen_lat: -25.5991,
    p_origen_lng: -54.5735,
    p_destino_direccion: 'Av. Brasil 250, Puerto Iguazú',
    p_destino_lat: -25.5978,
    p_destino_lng: -54.5752,
    p_distancia_m: 800,
    p_duracion_seg: 120,
    p_ruta_geojson: {
      type: 'LineString',
      coordinates: [
        [-54.5735, -25.5991],
        [-54.5752, -25.5978],
      ],
    },
    p_origen_place_id: 'ChIJ-orig-f15',
    p_destino_place_id: 'ChIJ-dest-f15',
  });
  assert.ifError(cotErr);
  assert.equal(cotRes.ok, true);
  assert.equal(cotRes.data.origen_place_id, 'ChIJ-orig-f15');
  assert.equal(cotRes.data.destino_place_id, 'ChIJ-dest-f15');

  const { data: env31Res, error: env31Err } = await comercioUser.rpc('crear_envio', {
    p_cotizacion_id: cotRes.data.cotizacion_id,
    p_descripcion_paquete: 'Caja 31 días',
    p_destinatario_nombre: 'Juan Test',
    p_destinatario_telefono: '+5493757000001',
  });
  assert.ifError(env31Err);
  assert.equal(env31Res.ok, true);
  const envio31Id = env31Res.data.envio_id as string;

  // Segunda cotización (29 días) y tercera cotización (vencida hace 31 días)
  const { data: cot29Res } = await admin.rpc('cotizar_envio', {
    p_cliente_id: SEED_IDS.comercio,
    p_origen_direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
    p_origen_lat: -25.5991,
    p_origen_lng: -54.5735,
    p_destino_direccion: 'Av. Córdoba 410, Puerto Iguazú',
    p_destino_lat: -25.6012,
    p_destino_lng: -54.5718,
    p_distancia_m: 900,
    p_duracion_seg: 140,
    p_ruta_geojson: {
      type: 'LineString',
      coordinates: [
        [-54.5735, -25.5991],
        [-54.5718, -25.6012],
      ],
    },
    p_origen_place_id: 'ChIJ-orig-29',
    p_destino_place_id: 'ChIJ-dest-29',
  });
  const { data: env29Res } = await comercioUser.rpc('crear_envio', {
    p_cotizacion_id: cot29Res.data.cotizacion_id,
    p_descripcion_paquete: 'Caja 29 días',
    p_destinatario_nombre: 'Ana Test',
    p_destinatario_telefono: '+5493757000002',
  });
  const envio29Id = env29Res.data.envio_id as string;

  const { data: cotVencidaRes } = await admin.rpc('cotizar_envio', {
    p_cliente_id: SEED_IDS.comercio,
    p_origen_direccion: 'Av. Victoria Aguirre 100',
    p_origen_lat: -25.5991,
    p_origen_lng: -54.5735,
    p_destino_direccion: 'Av. Misiones 320',
    p_destino_lat: -25.603,
    p_destino_lng: -54.5705,
    p_distancia_m: 700,
    p_duracion_seg: 100,
    p_ruta_geojson: {
      type: 'LineString',
      coordinates: [
        [-54.5735, -25.5991],
        [-54.5705, -25.603],
      ],
    },
  });
  const cotVencidaId = cotVencidaRes.data.cotizacion_id as string;

  const hace31 = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
  const hace29 = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString();

  await admin
    .from('envios')
    .update({ estado: 'entregado', finalizado_en: hace31 })
    .eq('id', envio31Id);
  await admin
    .from('envios')
    .update({ estado: 'entregado', finalizado_en: hace29 })
    .eq('id', envio29Id);
  await admin.from('cotizaciones').update({ expira_en: hace31 }).eq('id', cotVencidaId);

  const { data: cleanRes, error: cleanErr } = await admin.rpc('limpiar_coordenadas_antiguas', {
    p_dias: 30,
  });
  assert.ifError(cleanErr);
  assert.equal(cleanRes.ok, true);
  assert.ok(cleanRes.data.envios_limpiados >= 1);
  assert.ok(cleanRes.data.cotizaciones_limpiadas >= 1);

  const { data: e31After } = await admin
    .from('envios')
    .select('origen_punto, destino_punto, ruta_geojson, origen_direccion, destino_direccion, precio_centavos, origen_place_id, destino_place_id')
    .eq('id', envio31Id)
    .single();
  assert.equal(e31After?.origen_punto, null, 'Envío >30d debe borrar origen_punto');
  assert.equal(e31After?.destino_punto, null, 'Envío >30d debe borrar destino_punto');
  assert.equal(e31After?.ruta_geojson, null, 'Envío >30d debe borrar ruta_geojson');
  assert.equal(e31After?.origen_place_id, 'ChIJ-orig-f15', 'Debe conservar origen_place_id');
  assert.equal(e31After?.destino_place_id, 'ChIJ-dest-f15', 'Debe conservar destino_place_id');
  assert.ok((e31After?.precio_centavos ?? 0) > 0, 'Debe conservar precio');

  const { data: e29After } = await admin
    .from('envios')
    .select('origen_punto, destino_punto, ruta_geojson')
    .eq('id', envio29Id)
    .single();
  assert.notEqual(e29After?.origen_punto, null, 'Envío 29d NO debe borrar coordenadas');
  assert.notEqual(e29After?.ruta_geojson, null, 'Envío 29d NO debe borrar ruta');

  const { data: cotAfter } = await admin
    .from('cotizaciones')
    .select('origen_punto, destino_punto, ruta_geojson')
    .eq('id', cotVencidaId)
    .single();
  assert.equal(cotAfter?.origen_punto, null, 'Cotización vencida >30d debe borrar coordenadas');

  // Verificar que obtener_envio_cliente no falla con coordenadas null
  const { data: envCliAfter, error: envCliErr } = await comercioUser.rpc('obtener_envio_cliente', {
    p_envio_id: envio31Id,
  });
  assert.ifError(envCliErr);
  assert.equal(envCliAfter.id, envio31Id);
  assert.equal(envCliAfter.origen_lat, null);
  assert.equal(envCliAfter.ruta_geojson, null);

  // Restaurar config default
  await adminUser.rpc('admin_actualizar_google_maps_config', {
    p_usar_google_maps: false,
    p_respaldo_al_limite_gratis: true,
  });

  console.log('OK: tests/f15-db.test.ts');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
