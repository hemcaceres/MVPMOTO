import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { calcularRuta } from '../integrations/ors';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadEnvLocal();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
  console.error('Faltan variables de entorno de Supabase.');
  process.exit(1);
}

const SEED_IDS = {
  moto1: '00000000-0000-4000-8000-000000000004',
  moto2: '00000000-0000-4000-8000-000000000005',
};

const ORIGEN = {
  direccion: 'Av. Victoria Aguirre 250, Puerto Iguazú',
  lat: -25.5991,
  lng: -54.5735,
};
const DESTINO = {
  direccion: 'Av. Córdoba 400, Puerto Iguazú',
  lat: -25.6052,
  lng: -54.5681,
};

async function signInAs(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL!, ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({
    email,
    password: 'TestPassword123!',
  });
  if (error) {
    throw new Error(`No se pudo iniciar sesión como ${email}: ${error.message}`);
  }
  return client;
}

function assertPermissionDenied(error: { code?: string; message?: string } | null, label: string) {
  assert.ok(error, `${label} debía fallar con error de permisos`);
  assert.ok(
    error.code === '42501' || /permission denied/i.test(error.message ?? ''),
    `${label}: se esperaba 42501/permission denied y llegó ${JSON.stringify(error)}`
  );
}

async function crearEnvioBuscando(
  adminService: SupabaseClient,
  comercio: SupabaseClient,
  descripcion: string,
  cotIds: string[],
  envIds: string[]
): Promise<string> {
  const {
    data: { user },
  } = await comercio.auth.getUser();
  assert.ok(user, 'Se requiere usuario comercio autenticado');

  const ruta = await calcularRuta(ORIGEN, DESTINO);

  const { data: cotRes, error: cotErr } = await adminService.rpc('cotizar_envio', {
    p_cliente_id: user.id,
    p_origen_direccion: ORIGEN.direccion,
    p_origen_lat: ORIGEN.lat,
    p_origen_lng: ORIGEN.lng,
    p_destino_direccion: DESTINO.direccion,
    p_destino_lat: DESTINO.lat,
    p_destino_lng: DESTINO.lng,
    p_distancia_m: ruta.distanciaM,
    p_duracion_seg: ruta.duracionSeg,
    p_ruta_geojson: ruta.rutaGeojson,
  });
  assert.ifError(cotErr);
  assert.equal(cotRes.ok, true, `cotizar_envio falló: ${JSON.stringify(cotRes)}`);
  cotIds.push(cotRes.data.cotizacion_id);

  const { data: envRes, error: envErr } = await comercio.rpc('crear_envio', {
    p_cotizacion_id: cotRes.data.cotizacion_id,
    p_descripcion_paquete: descripcion,
    p_destinatario_nombre: 'Destinatario F21',
    p_destinatario_telefono: '+5493757000088',
  });
  assert.ifError(envErr);
  assert.equal(envRes.ok, true, `crear_envio falló: ${JSON.stringify(envRes)}`);
  envIds.push(envRes.data.envio_id);
  return envRes.data.envio_id as string;
}

async function run() {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const anon = createClient(SUPABASE_URL!, ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const comercio = await signInAs('comercio@motomandado.test');
  const moto1 = await signInAs('moto1@motomandado.test');
  const moto2 = await signInAs('moto2@motomandado.test');

  const createdCotIds: string[] = [];
  const createdEnvIds: string[] = [];

  try {
    // Limpiar estado previo de moto1 y moto2 para que puedan recibir ofertas
    await adminService
      .from('envios')
      .update({ estado: 'cancelado', finalizado_en: new Date().toISOString() })
      .in('motociclista_id', [SEED_IDS.moto1, SEED_IDS.moto2])
      .in('estado', ['aceptado', 'retirado']);

    await adminService
      .from('motociclistas')
      .update({
        suspendido_admin: false,
        suspendido_hasta: null,
        ultima_suspension_fin: null,
        disponible: false,
      })
      .in('perfil_id', [SEED_IDS.moto1, SEED_IDS.moto2]);

    await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: ORIGEN.lat,
      p_lng: ORIGEN.lng,
    });
    await moto2.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: ORIGEN.lat,
      p_lng: ORIGEN.lng,
    });

    console.log('1. AC-002: oferta a ciegas por RPC, push y permisos directos...');
    const envioId = await crearEnvioBuscando(
      adminService,
      comercio,
      'Caja secreta F-21',
      createdCotIds,
      createdEnvIds
    );

    const { data: ofertas, error: ofErr } = await moto1.rpc('obtener_ofertas_cercanas');
    assert.ifError(ofErr);
    assert.ok(Array.isArray(ofertas));
    const oferta = ofertas.find((o: { envio_id: string }) => o.envio_id === envioId);
    assert.ok(oferta, 'moto1 debe ver la oferta recién creada');

    assert.deepEqual(
      Object.keys(oferta).sort(),
      ['envio_id', 'oferta_id', 'vence_en'],
      `obtener_ofertas_cercanas debe devolver exclusivamente oferta_id, envio_id, vence_en; llegó ${JSON.stringify(Object.keys(oferta))}`
    );
    assert.ok(typeof oferta.vence_en === 'string' && !Number.isNaN(Date.parse(oferta.vence_en)));

    // Confirmar vence_en = buscando_desde + expiracion_buscando_minutos
    const [{ data: cfg }, { data: envDb }] = await Promise.all([
      adminService.from('config').select('expiracion_buscando_minutos').eq('id', 1).single(),
      adminService.from('envios').select('buscando_desde').eq('id', envioId).single(),
    ]);
    const esperadoMs =
      Date.parse(envDb!.buscando_desde!) + (cfg?.expiracion_buscando_minutos ?? 10) * 60_000;
    assert.equal(Date.parse(oferta.vence_en), esperadoMs, 'vence_en debe coincidir con buscando_desde + expiración');

    // Push push_oferta no debe incluir distancia_al_origen_m ni datos del viaje
    const { data: tareasPush, error: tErr } = await adminService
      .from('tareas_salientes')
      .select('payload')
      .eq('envio_id', envioId)
      .eq('tipo', 'push_oferta');
    assert.ifError(tErr);
    assert.ok((tareasPush?.length ?? 0) >= 1, 'Debe haberse encolado push_oferta');
    for (const t of tareasPush ?? []) {
      const p = (t.payload ?? {}) as Record<string, unknown>;
      for (const prohibida of [
        'distancia_al_origen_m',
        'radio_aplicado_m',
        'origen_direccion',
        'destino_direccion',
        'ganancia_motociclista_centavos',
        'recargo_centavos',
        'en_franja_critica',
        'descripcion_paquete',
        'pin',
        'pin_visible',
        'destinatario_telefono',
      ]) {
        assert.equal(prohibida in p, false, `push_oferta no debe incluir ${prohibida}`);
      }
    }

    // Lectura directa bloqueada en ofertas (distancia_al_origen_m, radio_aplicado_m, *)
    for (const [label, client] of [
      ['moto1', moto1],
      ['anon', anon],
    ] as const) {
      const { error: distErr } = await client.from('ofertas').select('distancia_al_origen_m');
      assertPermissionDenied(distErr, `${label}.ofertas.select(distancia_al_origen_m)`);
      const { error: radioErr } = await client.from('ofertas').select('radio_aplicado_m');
      assertPermissionDenied(radioErr, `${label}.ofertas.select(radio_aplicado_m)`);
      const { error: allErr } = await client.from('ofertas').select('*');
      assertPermissionDenied(allErr, `${label}.ofertas.select(*)`);
    }

    // Columnas permitidas de ofertas siguen legibles por moto1
    const { data: ofPermitida, error: ofPermErr } = await moto1
      .from('ofertas')
      .select('id, envio_id, motociclista_id, estado, creado_en, actualizado_en')
      .eq('envio_id', envioId)
      .eq('motociclista_id', SEED_IDS.moto1);
    assert.ifError(ofPermErr);
    assert.equal(ofPermitida?.length, 1);

    // Antes de aceptar, moto1 no ve ninguna fila de envios en buscando
    const { data: envBuscandoMoto } = await moto1
      .from('envios')
      .select('id, estado')
      .eq('id', envioId);
    assert.equal(envBuscandoMoto?.length ?? 0, 0, 'moto1 no debe leer envios en buscando');

    // Lectura directa de ganancia_motociclista_centavos y en_franja_critica bloqueada incluso para moto1/anon
    for (const [label, client] of [
      ['moto1', moto1],
      ['anon', anon],
    ] as const) {
      const { error: ganErr } = await client.from('envios').select('ganancia_motociclista_centavos');
      assertPermissionDenied(ganErr, `${label}.envios.select(ganancia_motociclista_centavos)`);
      const { error: franjaErr } = await client.from('envios').select('en_franja_critica');
      assertPermissionDenied(franjaErr, `${label}.envios.select(en_franja_critica)`);
      const { error: envAllErr } = await client.from('envios').select('*');
      assertPermissionDenied(envAllErr, `${label}.envios.select(*)`);
    }

    console.log('2. AC-003: al aceptar ve el viaje pero NO ganancia ni Plus hasta entregar...');
    const { data: acpRes } = await moto1.rpc('aceptar_envio', { p_envio_id: envioId });
    assert.equal(acpRes.ok, true);

    const { data: activoAceptado, error: actErr } = await moto1.rpc(
      'obtener_envio_activo_motociclista'
    );
    assert.ifError(actErr);
    assert.equal(activoAceptado.id, envioId);
    assert.equal(activoAceptado.origen_direccion, ORIGEN.direccion);
    assert.equal(activoAceptado.destino_direccion, DESTINO.direccion);
    assert.equal(activoAceptado.descripcion_paquete, 'Caja secreta F-21');
    assert.equal('ganancia_motociclista_centavos' in activoAceptado, false);
    assert.equal('recargo_centavos' in activoAceptado, false);
    assert.equal('en_franja_critica' in activoAceptado, false);

    // En aceptado, SELECT directo de ganancia_motociclista_centavos y en_franja_critica sigue bloqueado
    const { error: ganAcpErr } = await moto1
      .from('envios')
      .select('ganancia_motociclista_centavos')
      .eq('id', envioId);
    assertPermissionDenied(ganAcpErr, 'moto1.envios.select(ganancia_motociclista_centavos) [aceptado]');
    const { error: franjaAcpErr } = await moto1
      .from('envios')
      .select('en_franja_critica')
      .eq('id', envioId);
    assertPermissionDenied(franjaAcpErr, 'moto1.envios.select(en_franja_critica) [aceptado]');

    console.log('3. AC-005: cancelar_envio_motociclista exige motivo obligatorio...');
    for (const motivoInvalido of [undefined, null, '', '   ']) {
      const { data: cancSinMotivo, error: cancErr } = await moto1.rpc(
        'cancelar_envio_motociclista',
        motivoInvalido === undefined
          ? { p_envio_id: envioId }
          : { p_envio_id: envioId, p_motivo: motivoInvalido }
      );
      assert.ifError(cancErr);
      assert.equal(cancSinMotivo.ok, false, `Debe rechazar motivo=${JSON.stringify(motivoInvalido)}`);
      assert.equal(cancSinMotivo.error.code, 'MOTIVO_REQUERIDO');
    }

    // REV-F21-R01: rechaza motivo > 220 caracteres (contando prefijo "Otro: ")
    const { data: cancLargo, error: cancLargoErr } = await moto1.rpc(
      'cancelar_envio_motociclista',
      { p_envio_id: envioId, p_motivo: `Otro: ${'a'.repeat(215)}` }
    );
    assert.ifError(cancLargoErr);
    assert.equal(cancLargo.ok, false, 'Debe rechazar motivo con largo > 220');
    assert.equal(cancLargo.error.code, 'MOTIVO_DEMASIADO_LARGO');

    // Confirmar que el envío sigue aceptado por moto1
    const { data: envSigueAcp } = await adminService
      .from('envios')
      .select('estado, motociclista_id')
      .eq('id', envioId)
      .single();
    assert.equal(envSigueAcp?.estado, 'aceptado');
    assert.equal(envSigueAcp?.motociclista_id, SEED_IDS.moto1);

    // Soltar con motivo válido
    const { data: cancOk, error: cancOkErr } = await moto1.rpc('cancelar_envio_motociclista', {
      p_envio_id: envioId,
      p_motivo: 'Se rompió la moto',
    });
    assert.ifError(cancOkErr);
    assert.equal(cancOk.ok, true);
    assert.equal(cancOk.data.estado, 'buscando');
    assert.equal(cancOk.data.cancelaciones_recientes, 1);

    // Se guarda el motivo en envio_eventos
    const { data: evCanc } = await adminService
      .from('envio_eventos')
      .select('motivo')
      .eq('envio_id', envioId)
      .eq('estado_anterior', 'aceptado')
      .eq('estado_nuevo', 'buscando')
      .eq('actor_id', SEED_IDS.moto1)
      .single();
    assert.equal(evCanc?.motivo, 'Se rompió la moto');

    // moto1 ya no ve el envío soltado en obtener_ofertas_cercanas
    const { data: ofPostSoltar } = await moto1.rpc('obtener_ofertas_cercanas');
    assert.ok(
      !ofPostSoltar.some((o: { envio_id: string }) => o.envio_id === envioId),
      'moto1 no debe volver a recibir oferta del envío que soltó'
    );

    console.log('4. AC-003/AC-004: moto2 acepta, retira (sin ganancia) y entrega con PIN (con ganancia)...');
    const { data: acp2 } = await moto2.rpc('aceptar_envio', { p_envio_id: envioId });
    assert.equal(acp2.ok, true);
    const { data: ret2 } = await moto2.rpc('retirar_envio', { p_envio_id: envioId });
    assert.equal(ret2.ok, true);

    const { data: activoRetirado } = await moto2.rpc('obtener_envio_activo_motociclista');
    assert.equal(activoRetirado.estado, 'retirado');
    assert.equal('ganancia_motociclista_centavos' in activoRetirado, false);
    assert.equal('recargo_centavos' in activoRetirado, false);
    assert.equal('en_franja_critica' in activoRetirado, false);

    const { data: pinRow } = await adminService
      .from('envio_pines')
      .select('pin_visible')
      .eq('envio_id', envioId)
      .single();
    assert.ok(pinRow?.pin_visible);

    const { data: ent2 } = await moto2.rpc('entregar_envio', {
      p_envio_id: envioId,
      p_pin: pinRow!.pin_visible,
    });
    assert.equal(ent2.ok, true);
    assert.ok(ent2.data.ganancia_motociclista_centavos > 0, 'entregar_envio debe devolver ganancia al cerrar');
    assert.equal('recargo_centavos' in ent2.data, true);
    assert.equal('en_franja_critica' in ent2.data, true);

    console.log('OK: Todas las aserciones backend de F-21 pasaron.');
  } finally {
    if (createdEnvIds.length > 0) {
      await adminService.from('tareas_salientes').delete().in('envio_id', createdEnvIds);
      await adminService.from('movimientos').delete().in('envio_id', createdEnvIds);
      await adminService.from('ofertas').delete().in('envio_id', createdEnvIds);
      await adminService.from('envio_eventos').delete().in('envio_id', createdEnvIds);
      await adminService.from('envio_pines').delete().in('envio_id', createdEnvIds);
      await adminService.from('envios').delete().in('id', createdEnvIds);
    }
    if (createdCotIds.length > 0) {
      await adminService.from('cotizaciones').delete().in('id', createdCotIds);
    }
  }
}

run().catch((err) => {
  console.error('FALLO F-21 backend:', err);
  process.exit(1);
});
