import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { calcularRuta } from '../integrations/ors';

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
const SEED_IDS = {
  comercio: '00000000-0000-4000-8000-000000000002',
  moto1: '00000000-0000-4000-8000-000000000004',
  moto2: '00000000-0000-4000-8000-000000000005',
};

const ORIGEN = {
  direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
  lat: -25.5991,
  lng: -54.5735,
};

const DESTINO = {
  direccion: 'Av. Tres Fronteras 550, Puerto Iguazú',
  lat: -25.5935,
  lng: -54.5855,
};

// A ~1.0 km de ORIGEN (dentro de 2000 m)
const PUNTO_CERCA = { lat: -25.608, lng: -54.5735 };
// A ~2.6 km de ORIGEN (fuera de 2000 m, dentro de 3000 m)
const PUNTO_MEDIO = { lat: -25.6225, lng: -54.5735 };

async function signInAs(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL!, PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: TEST_PASSWORD });
  assert.ifError(error);
  return client;
}

async function crearEnvioBuscando(
  comercio: SupabaseClient,
  descripcion: string,
  createdCotIds: string[],
  createdEnvIds: string[]
): Promise<string> {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const {
    data: { user },
  } = await comercio.auth.getUser();
  assert.ok(user, 'Se requiere usuario comercio autenticado');

  const ruta = await calcularRuta(ORIGEN, DESTINO);
  const { data: cot, error: cotErr } = await adminService.rpc('cotizar_envio', {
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
  assert.equal(cot.ok, true);
  createdCotIds.push(cot.data.cotizacion_id);

  const { data: env, error: envErr } = await comercio.rpc('crear_envio', {
    p_cotizacion_id: cot.data.cotizacion_id,
    p_descripcion_paquete: descripcion,
    p_destinatario_nombre: 'Destinatario F03',
    p_destinatario_telefono: '+5493757000099',
  });
  assert.ifError(envErr);
  assert.equal(env.ok, true);
  createdEnvIds.push(env.data.envio_id);
  return env.data.envio_id as string;
}

async function crearMotoTemporal(adminService: SupabaseClient, tag: string) {
  const email = `temp-f03-${tag}-${Date.now()}@motomandado.test`;
  const { data: created, error: createErr } = await adminService.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  assert.ifError(createErr);
  const uid = created.user.id;
  const client = await signInAs(email);
  const { data: reg, error: regErr } = await client.rpc('registrar_motociclista', {
    p_nombre: `Moto Temp ${tag}`,
    p_telefono: '+5493757000088',
    p_dni_numero: '00000099',
    p_dni_foto_path: `${uid}/dni.png`,
    p_cvu_cbu: '0000000000000000000099',
  });
  assert.ifError(regErr);
  assert.equal(reg.ok, true);
  return { uid, client };
}

async function run() {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const comercio = await signInAs('comercio@motomandado.test');
  const moto1 = await signInAs('moto1@motomandado.test');
  const moto2 = await signInAs('moto2@motomandado.test');

  const createdCotIds: string[] = [];
  const createdEnvIds: string[] = [];
  const tempUserIds: string[] = [];

  try {
    console.log('1. Verificando elegibilidad (datos incompletos, suspendido_admin, suspendido_hasta, ubicación vencida)...');
    const envEleg = await crearEnvioBuscando(comercio, 'Paquete elegibilidad', createdCotIds, createdEnvIds);

    // 1a. datos_privados_completos = false
    const motoIncompleta = await crearMotoTemporal(adminService, 'incomp');
    tempUserIds.push(motoIncompleta.uid);
    await adminService
      .from('motociclistas')
      .update({ datos_privados_completos: false })
      .eq('perfil_id', motoIncompleta.uid);

    const { data: elegIncomp, error: elegIncompErr } = await adminService.rpc('motociclista_elegible', {
      p_motociclista_id: motoIncompleta.uid,
    });
    assert.ifError(elegIncompErr);
    assert.equal(elegIncomp, false);

    const { data: dispIncomp } = await motoIncompleta.client.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_CERCA.lat,
      p_lng: PUNTO_CERCA.lng,
    });
    assert.equal(dispIncomp.ok, false);
    assert.equal(dispIncomp.error.code, 'DATOS_PRIVADOS_INCOMPLETOS');

    const { data: acpIncomp } = await motoIncompleta.client.rpc('aceptar_envio', { p_envio_id: envEleg });
    assert.equal(acpIncomp.ok, false);

    // 1b. suspendido_admin = true
    await adminService
      .from('motociclistas')
      .update({ datos_privados_completos: true, suspendido_admin: true })
      .eq('perfil_id', motoIncompleta.uid);

    const { data: dispAdmin } = await motoIncompleta.client.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_CERCA.lat,
      p_lng: PUNTO_CERCA.lng,
    });
    assert.equal(dispAdmin.ok, false);
    assert.equal(dispAdmin.error.code, 'SUSPENDIDO_ADMIN');

    // 1c. suspendido_hasta futuro
    const futuro = new Date(Date.now() + 2 * 3600_000).toISOString();
    await adminService
      .from('motociclistas')
      .update({ suspendido_admin: false, suspendido_hasta: futuro })
      .eq('perfil_id', motoIncompleta.uid);

    const { data: dispTemp } = await motoIncompleta.client.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_CERCA.lat,
      p_lng: PUNTO_CERCA.lng,
    });
    assert.equal(dispTemp.ok, false);
    assert.equal(dispTemp.error.code, 'SUSPENDIDO_TEMPORAL');
    assert.ok(dispTemp.data?.suspendido_hasta, 'Debe devolver suspendido_hasta');

    // 1d. ubicación vencida (> 180s)
    await adminService
      .from('motociclistas')
      .update({ suspendido_hasta: null })
      .eq('perfil_id', motoIncompleta.uid);
    const { data: dispOk } = await motoIncompleta.client.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_CERCA.lat,
      p_lng: PUNTO_CERCA.lng,
    });
    assert.equal(dispOk.ok, true);

    const vencida = new Date(Date.now() - 240_000).toISOString();
    await adminService
      .from('ubicaciones')
      .update({ actualizado_en: vencida })
      .eq('motociclista_id', motoIncompleta.uid);

    const { data: elegVenc, error: elegVencErr } = await adminService.rpc('motociclista_elegible', {
      p_motociclista_id: motoIncompleta.uid,
    });
    assert.ifError(elegVencErr);
    assert.equal(elegVenc, false);

    const { data: ofVenc } = await motoIncompleta.client.rpc('obtener_ofertas_cercanas');
    assert.deepEqual(ofVenc, []);

    const { data: acpVenc } = await motoIncompleta.client.rpc('aceptar_envio', { p_envio_id: envEleg });
    assert.equal(acpVenc.ok, false);
    assert.equal(acpVenc.error.code, 'UBICACION_VENCIDA');

    console.log('2. Verificando radio dinámico (0 / 3 / 10 min) y exclusión DEC-09 #4...');
    const baseTime = new Date('2026-11-28T15:00:00Z');
    const { data: r0, error: r0Err } = await adminService.rpc('radio_busqueda_vigente_m', {
      p_buscando_desde: baseTime.toISOString(),
      p_momento: baseTime.toISOString(),
    });
    assert.ifError(r0Err);
    assert.equal(r0, 2000);

    const { data: r3, error: r3Err } = await adminService.rpc('radio_busqueda_vigente_m', {
      p_buscando_desde: baseTime.toISOString(),
      p_momento: new Date(baseTime.getTime() + 185_000).toISOString(),
    });
    assert.ifError(r3Err);
    assert.equal(r3, 3000);

    const { data: r6, error: r6Err } = await adminService.rpc('radio_busqueda_vigente_m', {
      p_buscando_desde: baseTime.toISOString(),
      p_momento: new Date(baseTime.getTime() + 365_000).toISOString(),
    });
    assert.ifError(r6Err);
    assert.equal(r6, 4000);

    // Conectar moto1 cerca (~1 km) y moto2 a ~2.6 km
    const { data: dM1 } = await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_CERCA.lat,
      p_lng: PUNTO_CERCA.lng,
    });
    assert.equal(dM1.ok, true);
    assert.equal(dM1.data.en_zona, true);

    const { data: dM2 } = await moto2.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_MEDIO.lat,
      p_lng: PUNTO_MEDIO.lng,
    });
    assert.equal(dM2.ok, true);

    // Moto C (DEC-09 #4): cerca pero con evento previo aceptado -> buscando sobre envEleg
    const motoC = await crearMotoTemporal(adminService, 'cancelo');
    tempUserIds.push(motoC.uid);
    await motoC.client.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_CERCA.lat,
      p_lng: PUNTO_CERCA.lng,
    });
    await adminService.from('envio_eventos').insert({
      envio_id: envEleg,
      estado_anterior: 'aceptado',
      estado_nuevo: 'buscando',
      actor_id: motoC.uid,
      actor_rol: 'motociclista',
      motivo: 'Cancelación previa prueba DEC-09 #4',
    });

    // Min 0: moto1 ve envEleg, moto2 NO, motoC NO
    const { data: ofM1Min0 } = await moto1.rpc('obtener_ofertas_cercanas');
    assert.ok(ofM1Min0.some((o: { envio_id: string }) => o.envio_id === envEleg), 'moto1 debe ver envEleg al min 0');

    const { data: ofM2Min0 } = await moto2.rpc('obtener_ofertas_cercanas');
    assert.ok(!ofM2Min0.some((o: { envio_id: string }) => o.envio_id === envEleg), 'moto2 no debe ver envEleg al min 0');

    const { data: ofMC } = await motoC.client.rpc('obtener_ofertas_cercanas');
    assert.ok(!ofMC.some((o: { envio_id: string }) => o.envio_id === envEleg), 'motoC excluida por DEC-09 #4');
    const { data: acpMC } = await motoC.client.rpc('aceptar_envio', { p_envio_id: envEleg });
    assert.equal(acpMC.ok, false);
    assert.equal(acpMC.error.code, 'MOTOCICLISTA_NO_ELEGIBLE');

    // Min 4: adelantar buscando_desde -> moto2 ahora sí recibe envEleg
    await adminService
      .from('envios')
      .update({ buscando_desde: new Date(Date.now() - 4 * 60_000).toISOString() })
      .eq('id', envEleg);

    const { data: ofM2Min4 } = await moto2.rpc('obtener_ofertas_cercanas');
    assert.ok(ofM2Min4.some((o: { envio_id: string }) => o.envio_id === envEleg), 'moto2 debe ver envEleg tras 3 min');

    // Min 11 (> 10 min): expira oferta y aceptar_envio rechaza con ENVIO_EXPIRADO
    await adminService
      .from('envios')
      .update({ buscando_desde: new Date(Date.now() - 11 * 60_000).toISOString() })
      .eq('id', envEleg);

    const { data: ofM1Exp } = await moto1.rpc('obtener_ofertas_cercanas');
    assert.ok(!ofM1Exp.some((o: { envio_id: string }) => o.envio_id === envEleg), 'No se ofrece envío expirado');

    const { data: acpExp } = await moto1.rpc('aceptar_envio', { p_envio_id: envEleg });
    assert.equal(acpExp.ok, false);
    assert.equal(acpExp.error.code, 'ENVIO_EXPIRADO');

    console.log('3. Verificando acción Pasar y no-leak DEC-07...');
    const envPasar = await crearEnvioBuscando(comercio, 'Paquete pasar', createdCotIds, createdEnvIds);
    const { data: ofPasar } = await moto1.rpc('obtener_ofertas_cercanas');
    const ofertaPasar = ofPasar.find((o: { envio_id: string }) => o.envio_id === envPasar);
    assert.ok(ofertaPasar, 'moto1 debe recibir oferta de envPasar');
    assert.equal('pin_visible' in ofertaPasar, false, 'DEC-07: no exponer pin_visible');
    assert.equal('destinatario_telefono' in ofertaPasar, false, 'DEC-07: no exponer teléfono');

    const { data: resPasar } = await moto1.rpc('pasar_oferta', { p_envio_id: envPasar });
    assert.equal(resPasar.ok, true);
    assert.equal(resPasar.data.estado, 'pasada');

    const { data: ofDespuesPasar } = await moto1.rpc('obtener_ofertas_cercanas');
    assert.ok(!ofDespuesPasar.some((o: { envio_id: string }) => o.envio_id === envPasar));

    const { data: envPasarDb } = await adminService
      .from('envios')
      .select('estado')
      .eq('id', envPasar)
      .single();
    assert.equal(envPasarDb?.estado, 'buscando');

    console.log('4. Verificando carrera concurrente Promise.all (2 motos sobre 1 envío) y reflejo en Cliente...');
    await moto2.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_CERCA.lat,
      p_lng: PUNTO_CERCA.lng,
    });
    const envCarrera1 = await crearEnvioBuscando(comercio, 'Paquete carrera 2x1', createdCotIds, createdEnvIds);

    // Antes de aceptar, motociclista_nombre es null para el cliente
    const { data: cliAntes } = await comercio.rpc('obtener_envio_cliente', { p_envio_id: envCarrera1 });
    assert.equal(cliAntes.estado, 'buscando');
    assert.equal(cliAntes.motociclista_nombre, null);

    // Sincronizar ofertas para ambos antes de la carrera
    await moto1.rpc('obtener_ofertas_cercanas');
    await moto2.rpc('obtener_ofertas_cercanas');

    const [res1, res2] = await Promise.all([
      moto1.rpc('aceptar_envio', { p_envio_id: envCarrera1 }),
      moto2.rpc('aceptar_envio', { p_envio_id: envCarrera1 }),
    ]);

    const resultados = [
      { nombre: 'Motociclista Prueba 1', client: moto1, id: SEED_IDS.moto1, res: res1.data },
      { nombre: 'Motociclista Prueba 2', client: moto2, id: SEED_IDS.moto2, res: res2.data },
    ];
    const ganadores = resultados.filter((r) => r.res?.ok === true);
    const perdedores = resultados.filter((r) => r.res?.ok === false);

    assert.equal(ganadores.length, 1, 'Debe haber exactamente 1 ganador');
    assert.equal(perdedores.length, 1, 'Debe haber exactamente 1 perdedor');
    assert.equal(perdedores[0].res.error.code, 'ENVIO_YA_TOMADO');

    const ganador = ganadores[0];
    const perdedor = perdedores[0];

    const { data: envGanado } = await adminService
      .from('envios')
      .select('estado, motociclista_id, aceptado_en')
      .eq('id', envCarrera1)
      .single();
    assert.equal(envGanado?.estado, 'aceptado');
    assert.equal(envGanado?.motociclista_id, ganador.id);
    assert.ok(envGanado?.aceptado_en);

    const { data: ofertasCarrera } = await adminService
      .from('ofertas')
      .select('motociclista_id, estado')
      .eq('envio_id', envCarrera1);
    assert.equal(
      ofertasCarrera?.find((o) => o.motociclista_id === ganador.id)?.estado,
      'aceptada'
    );
    assert.equal(
      ofertasCarrera?.find((o) => o.motociclista_id === perdedor.id)?.estado,
      'tomada_por_otro'
    );

    // Ganador mantiene disponible = true y ve el envío activo sin PIN
    const { data: estadoGanador } = await ganador.client.rpc('obtener_estado_motociclista');
    assert.equal(estadoGanador.disponible, true);
    assert.equal(estadoGanador.elegible, false);

    const { data: activoGanador } = await ganador.client.rpc('obtener_envio_activo_motociclista');
    assert.equal(activoGanador.id, envCarrera1);
    assert.equal('pin_visible' in activoGanador, false);
    assert.equal('destinatario_telefono' in activoGanador, false);

    // Cliente ve estado aceptado + motociclista_nombre
    const { data: cliDespues } = await comercio.rpc('obtener_envio_cliente', { p_envio_id: envCarrera1 });
    assert.equal(cliDespues.estado, 'aceptado');
    assert.equal(cliDespues.motociclista_nombre, ganador.nombre);
    assert.match(cliDespues.pin_visible, /^[0-9]{4}$/);

    console.log('5. Verificando carrera concurrente Promise.all (1 moto sobre 2 envíos)...');
    const envA = await crearEnvioBuscando(comercio, 'Paquete 1x2 A', createdCotIds, createdEnvIds);
    const envB = await crearEnvioBuscando(comercio, 'Paquete 1x2 B', createdCotIds, createdEnvIds);

    const [rA, rB] = await Promise.all([
      perdedor.client.rpc('aceptar_envio', { p_envio_id: envA }),
      perdedor.client.rpc('aceptar_envio', { p_envio_id: envB }),
    ]);

    const ok1x2 = [rA.data, rB.data].filter((r) => r?.ok === true);
    const err1x2 = [rA.data, rB.data].filter((r) => r?.ok === false);
    assert.equal(ok1x2.length, 1, '1 moto solo puede aceptar 1 envío');
    assert.equal(err1x2.length, 1);
    assert.equal(err1x2[0].error.code, 'YA_TIENE_ENVIO_ACTIVO');

    console.log('6. Verificando ERR-F03-01: obtener_ofertas_cercanas() valida elegibilidad antes de generar y acota a v_uid...');
    const particular = await signInAs('particular@motomandado.test');
    const motoNoEleg = await crearMotoTemporal(adminService, 'noeleg-f03-01');
    tempUserIds.push(motoNoEleg.uid);

    // Liberar envíos activos de moto1/moto2, desactivar motos temporales previas y ubicar a moto1/moto2 a ~2.6 km (PUNTO_MEDIO)
    await adminService
      .from('motociclistas')
      .update({ disponible: false })
      .in('perfil_id', tempUserIds);
    await adminService
      .from('envios')
      .update({ estado: 'cancelado' })
      .in('id', [envCarrera1, envA, envB]);

    const { data: dM1Med } = await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_MEDIO.lat,
      p_lng: PUNTO_MEDIO.lng,
    });
    assert.equal(dM1Med.ok, true);

    const { data: dM2Med } = await moto2.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_MEDIO.lat,
      p_lng: PUNTO_MEDIO.lng,
    });
    assert.equal(dM2Med.ok, true);

    // Crear envío al min 0 (radio 2000 m): moto1 y moto2 están a ~2.6 km, por lo que aún no tienen ofertas
    const envAislado = await crearEnvioBuscando(comercio, 'Paquete ERR-F03-01', createdCotIds, createdEnvIds);

    // Adelantar buscando_desde > 3 min (radio 3000 m): ambos son elegibles y están en radio, pero aún sin filas en ofertas
    await adminService
      .from('envios')
      .update({ buscando_desde: new Date(Date.now() - 4 * 60_000).toISOString() })
      .eq('id', envAislado);

    const { data: ofertasAntes, error: ofertasAntesErr } = await adminService
      .from('ofertas')
      .select('motociclista_id')
      .eq('envio_id', envAislado);
    assert.ifError(ofertasAntesErr);
    assert.equal(ofertasAntes?.length ?? 0, 0, 'Precondición: no debe haber ofertas generadas aún');

    // (a) comercio, particular y motociclista no elegible reciben [] y NO generan filas en public.ofertas
    for (const [label, client] of [
      ['comercio', comercio],
      ['particular', particular],
      ['moto_no_elegible', motoNoEleg.client],
    ] as const) {
      const { data: resNoEleg, error: errNoEleg } = await client.rpc('obtener_ofertas_cercanas');
      assert.ifError(errNoEleg);
      assert.deepEqual(resNoEleg, [], `${label} debe recibir []`);
    }

    const { data: ofertasTrasNoEleg, error: ofertasTrasNoElegErr } = await adminService
      .from('ofertas')
      .select('motociclista_id')
      .eq('envio_id', envAislado);
    assert.ifError(ofertasTrasNoElegErr);
    assert.equal(
      ofertasTrasNoEleg?.length ?? 0,
      0,
      'ERR-F03-01 (a): roles no autorizados o motociclistas no elegibles no deben generar ofertas para terceros'
    );

    // (b) moto1 (elegible) recibe su oferta acotada sin generar fila para moto2 (elegible que aún no consultó)
    const { data: ofM1Aislada, error: ofM1AisladaErr } = await moto1.rpc('obtener_ofertas_cercanas');
    assert.ifError(ofM1AisladaErr);
    assert.ok(
      ofM1Aislada.some((o: { envio_id: string }) => o.envio_id === envAislado),
      'ERR-F03-01 (b): moto1 elegible debe recibir envAislado'
    );

    const { data: ofertasTrasM1, error: ofertasTrasM1Err } = await adminService
      .from('ofertas')
      .select('motociclista_id')
      .eq('envio_id', envAislado);
    assert.ifError(ofertasTrasM1Err);
    assert.deepEqual(
      ofertasTrasM1?.map((o) => o.motociclista_id),
      [SEED_IDS.moto1],
      'ERR-F03-01 (b): obtener_ofertas_cercanas() de moto1 solo debe generar oferta para moto1 y no para moto2'
    );

    console.log('OK: Todas las aserciones RPC de F-03 pasaron.');
  } finally {
    if (createdEnvIds.length > 0) {
      const { data: conMovs, error: movsErr } = await adminService
        .from('movimientos')
        .select('envio_id')
        .in('envio_id', createdEnvIds);
      assert.ifError(movsErr);
      const bloqueados = new Set((conMovs ?? []).map((m) => m.envio_id));
      const eliminables = createdEnvIds.filter((id) => !bloqueados.has(id));
      if (eliminables.length > 0) {
        const { error: delErr } = await adminService.from('envios').delete().in('id', eliminables);
        assert.ifError(delErr);
      }
    }
    for (const id of createdCotIds) {
      await adminService.from('cotizaciones').delete().eq('id', id);
    }
    for (const uid of tempUserIds) {
      await adminService.auth.admin.deleteUser(uid);
    }
    // Restaurar estado seed de moto1 y moto2
    await adminService
      .from('motociclistas')
      .update({ disponible: true, suspendido_admin: false, suspendido_hasta: null })
      .eq('perfil_id', SEED_IDS.moto1);
    await adminService
      .from('motociclistas')
      .update({ disponible: false, suspendido_admin: false, suspendido_hasta: null })
      .eq('perfil_id', SEED_IDS.moto2);
  }
}

run().catch((err) => {
  console.error('FALLO en tests/f03-rpc.test.ts:', err);
  process.exit(1);
});
