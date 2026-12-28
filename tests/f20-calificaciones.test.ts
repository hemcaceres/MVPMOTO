import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  formatearResumenCalificacion,
  puedeCalificarEnvio,
} from '../modules/calificaciones/types';
import { validarCalificacionInput } from '../modules/calificaciones/validation';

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
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const pubKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
assert.ok(url && pubKey && svcKey, 'Faltan variables de Supabase en .env.local');

const adminSvc = createClient(url, svcKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const anonClient = createClient(url, pubKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function signInAs(email: string, password: string): Promise<SupabaseClient> {
  const c = createClient(url, pubKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await c.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return c;
}

async function mkUser(email: string, password: string) {
  const { data, error } = await adminSvc.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.ifError(error);
  return { id: data.user!.id, client: await signInAs(email, password) };
}

async function crearEnvio(opts: {
  ciudadId: string;
  clienteId: string;
  tipoCliente: 'particular' | 'comercio';
  motociclistaId: string | null;
  estado: string;
  finalizadoEn?: string | null;
}) {
  const { data, error } = await adminSvc
    .from('envios')
    .insert({
      ciudad_id: opts.ciudadId,
      cliente_id: opts.clienteId,
      tipo_cliente: opts.tipoCliente,
      modalidad_pago: opts.tipoCliente === 'comercio' ? 'cuenta_corriente' : 'mercado_pago',
      motociclista_id: opts.motociclistaId,
      estado: opts.estado,
      origen_direccion: 'Av. Victoria Aguirre 100',
      origen_punto: 'POINT(-54.5735 -25.5991)',
      destino_direccion: 'Av. Tres Fronteras 550',
      destino_punto: 'POINT(-54.5810 -25.6020)',
      distancia_m: 1200,
      duracion_seg: 240,
      ruta_geojson: { type: 'LineString', coordinates: [[-54.5735, -25.5991], [-54.5810, -25.6020]] },
      descripcion_paquete: 'Paquete F-20',
      destinatario_nombre: 'Destinatario F20',
      destinatario_telefono: '3757400200',
      precio_base_centavos: 300000,
      recargo_centavos: 0,
      precio_centavos: 300000,
      comision_centavos: 45000,
      ganancia_motociclista_centavos: 255000,
      cargo_cancelacion_centavos: 100000,
      en_franja_critica: false,
      buscando_desde: new Date().toISOString(),
      finalizado_en: opts.finalizadoEn ?? (opts.estado === 'entregado' ? new Date().toISOString() : null),
    })
    .select('id')
    .single();
  assert.ifError(error);
  return data!.id as string;
}

async function run() {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const password = 'TestPassword123!';
  const createdUserIds: string[] = [];
  const createdEnvioIds: string[] = [];
  let city2Id: string | null = null;

  const trackUser = async (email: string) => {
    const u = await mkUser(email, password);
    createdUserIds.push(u.id);
    return u;
  };
  const trackEnvio = async (opts: Parameters<typeof crearEnvio>[0]) => {
    const id = await crearEnvio(opts);
    createdEnvioIds.push(id);
    return id;
  };

  try {

  console.log('0. Helpers puros y validación...');
  assert.equal(formatearResumenCalificacion({ cantidad: 4, promedio: null, es_nuevo: true }), 'Nuevo');
  assert.equal(formatearResumenCalificacion({ cantidad: 6, promedio: 4.3, es_nuevo: false }), '4,3 ★ · 6');
  assert.equal(
    puedeCalificarEnvio({ estado: 'entregado', finalizado_en: new Date().toISOString() }),
    true
  );
  assert.equal(
    puedeCalificarEnvio({
      estado: 'entregado',
      finalizado_en: new Date(Date.now() - 8 * 86400 * 1000).toISOString(),
    }),
    false
  );
  assert.equal(
    puedeCalificarEnvio({ estado: 'cancelado', finalizado_en: new Date().toISOString() }),
    false
  );
  assert.equal(
    validarCalificacionInput({ envioId: 'abc', estrellas: 5, motivos: ['llego_tarde'] }).ok,
    true
  );
  const val5 = validarCalificacionInput({ envioId: 'abc', estrellas: 5, motivos: ['llego_tarde'] });
  assert.ok(val5.ok && val5.data.motivos.length === 0, 'motivos se limpian si estrellas >= 4');
  assert.equal(
    validarCalificacionInput({ envioId: 'abc', estrellas: 0 }).ok,
    false
  );
  assert.equal(
    validarCalificacionInput({ envioId: 'abc', estrellas: 3, comentario: 'a'.repeat(201) }).ok,
    false
  );

  // Setup usuarios
  const admin = await trackUser(`f20-admin-${suffix}@motoenvios.test`);
  await adminSvc.from('perfiles').insert({ id: admin.id, rol: 'admin', nombre: 'Admin F20' });

  const cli1 = await trackUser(`f20-cli1-${suffix}@motoenvios.test`);
  await adminSvc.from('perfiles').insert({ id: cli1.id, rol: 'particular', nombre: 'Cliente Uno', telefono: '3757400001' });

  const cli2 = await trackUser(`f20-cli2-${suffix}@motoenvios.test`);
  await adminSvc.from('perfiles').insert({ id: cli2.id, rol: 'particular', nombre: 'Cliente Dos', telefono: '3757400002' });

  const com1 = await trackUser(`f20-com1-${suffix}@motoenvios.test`);
  await adminSvc.from('perfiles').insert({ id: com1.id, rol: 'comercio', nombre: 'Dueño Comercio', telefono: '3757400003' });
  await adminSvc.from('comercios').insert({
    perfil_id: com1.id,
    nombre_comercio: 'Panadería F20',
    direccion: 'Av. Brasil 100',
    cuit: '20123456789',
    condicion_iva: 'Monotributo',
  });

  const crearMoto = async (emailPrefix: string, nombre: string) => {
    const u = await trackUser(`${emailPrefix}-${suffix}@motoenvios.test`);
    const { error: pErr } = await adminSvc
      .from('perfiles')
      .insert({ id: u.id, rol: 'motociclista', nombre, telefono: '3757400099' });
    assert.ifError(pErr);
    const { error: mErr } = await adminSvc.from('motociclistas').insert({
      perfil_id: u.id,
      disponible: true,
      datos_privados_completos: true,
    });
    assert.ifError(mErr);
    return u;
  };

  const motoA = await crearMoto('f20-motoa', 'Carlos Pérez');
  const motoB = await crearMoto('f20-motob', 'Ana Gómez');
  const motoC = await crearMoto('f20-motoc', 'Luis Díaz');
  const motoD = await crearMoto('f20-motod', 'Marta Silva');

  // Ciudades (usar Iguazú existente + una segunda ciudad sintética para test)
  const { data: igu } = await adminSvc.from('ciudades').select('id, zona_servicio').eq('codigo', 'IGU').single();
  assert.ok(igu);
  const iguId = igu!.id as string;

  const letras = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const randCode =
    'Z' +
    letras[Math.floor(Math.random() * 26)] +
    letras[Math.floor(Math.random() * 26)];
  const { data: city2, error: city2Err } = await adminSvc
    .from('ciudades')
    .insert({
      codigo: randCode,
      nombre: `Ciudad Test ${suffix}`,
      provincia: 'Misiones',
      zona_servicio: igu!.zona_servicio,
      centro_lat: -27.3621,
      centro_lng: -55.9008,
      activa: true,
      tarifa_por_km_centavos: 100000,
      precio_minimo_centavos: 200000,
      porcentaje_comision: 15,
      recargo_franja_centavos: 50000,
      cargo_cancelacion_centavos: 100000,
    })
    .select('id')
    .single();
  assert.ifError(city2Err);
  city2Id = city2!.id as string;

  console.log('1. AC-001: puntuar envío entregado y reemplazar...');
  const e1 = await trackEnvio({
    ciudadId: iguId,
    clienteId: cli1.id,
    tipoCliente: 'particular',
    motociclistaId: motoA.id,
    estado: 'entregado',
  });
  const { data: r1, error: r1Err } = await cli1.client.rpc('calificar_envio', {
    p_envio_id: e1,
    p_estrellas: 3,
    p_comentario: 'Tardó un poco',
    p_motivos: ['llego_tarde'],
  });
  assert.ifError(r1Err);
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.deepEqual(r1.data.motivos, ['llego_tarde']);

  const { data: r1b, error: r1bErr } = await cli1.client.rpc('calificar_envio', {
    p_envio_id: e1,
    p_estrellas: 4,
    p_comentario: 'Muy bien en general',
    p_motivos: ['llego_tarde'],
  });
  assert.ifError(r1bErr);
  assert.equal(r1b.ok, true);
  assert.equal(r1b.data.id, r1.data.id, 'upsert mantiene una sola calificación por envío');
  assert.equal(r1b.data.estrellas, 4);
  assert.deepEqual(r1b.data.motivos, [], 'estrellas >= 4 limpia motivos');

  console.log('2. AC-002: quién no puede puntuar...');
  const eCancel = await trackEnvio({
    ciudadId: iguId,
    clienteId: cli1.id,
    tipoCliente: 'particular',
    motociclistaId: motoA.id,
    estado: 'cancelado',
  });
  const { data: rCancel } = await cli1.client.rpc('calificar_envio', {
    p_envio_id: eCancel,
    p_estrellas: 5,
  });
  assert.equal(rCancel.ok, false);
  assert.equal(rCancel.error.code, 'ENVIO_NO_ENTREGADO');

  const eViejo = await trackEnvio({
    ciudadId: iguId,
    clienteId: cli1.id,
    tipoCliente: 'particular',
    motociclistaId: motoA.id,
    estado: 'entregado',
    finalizadoEn: new Date(Date.now() - 8 * 86400 * 1000).toISOString(),
  });
  const { data: rViejo } = await cli1.client.rpc('calificar_envio', {
    p_envio_id: eViejo,
    p_estrellas: 5,
  });
  assert.equal(rViejo.ok, false);
  assert.equal(rViejo.error.code, 'PLAZO_VENCIDO');

  const { data: rAjeno } = await cli2.client.rpc('calificar_envio', {
    p_envio_id: e1,
    p_estrellas: 1,
  });
  assert.equal(rAjeno.ok, false);
  assert.equal(rAjeno.error.code, 'NO_AUTORIZADO');

  const { data: rMoto } = await motoA.client.rpc('calificar_envio', {
    p_envio_id: e1,
    p_estrellas: 5,
  });
  assert.equal(rMoto.ok, false);
  assert.equal(rMoto.error.code, 'NO_AUTORIZADO');

  // Anon no puede ejecutar RPCs
  const { error: anonErr } = await anonClient.rpc('obtener_ranking_motociclistas');
  assert.ok(anonErr, 'anon no debe poder consultar el ranking');

  console.log('3. AC-003: promedio y «Nuevo»...');
  // motoB: 4 puntuaciones -> Nuevo
  for (const estrellas of [5, 5, 4, 4]) {
    const eid = await trackEnvio({
      ciudadId: iguId,
      clienteId: cli1.id,
      tipoCliente: 'particular',
      motociclistaId: motoB.id,
      estado: 'entregado',
    });
    const { data } = await cli1.client.rpc('calificar_envio', { p_envio_id: eid, p_estrellas: estrellas });
    assert.equal(data.ok, true);
  }
  const { data: sumB } = await com1.client.rpc('obtener_resumen_calificacion_motociclista', {
    p_motociclista_id: motoB.id,
  });
  assert.equal(sumB.ok, true);
  assert.equal(sumB.data.es_nuevo, true);
  assert.equal(sumB.data.promedio, null);
  assert.equal(sumB.data.cantidad, 4);
  assert.equal(formatearResumenCalificacion(sumB.data), 'Nuevo');

  // motoC: 6 puntuaciones (5,5,4,4,5,3) -> 4,3 ★ · 6
  const notasC = [5, 5, 4, 4, 5, 3];
  const califIdsC: string[] = [];
  for (let i = 0; i < notasC.length; i += 1) {
    const eid = await trackEnvio({
      ciudadId: iguId,
      clienteId: cli2.id,
      tipoCliente: 'particular',
      motociclistaId: motoC.id,
      estado: 'entregado',
    });
    const { data } = await cli2.client.rpc('calificar_envio', {
      p_envio_id: eid,
      p_estrellas: notasC[i],
      p_comentario: i === 0 ? 'Excelente entrega' : i === 5 ? 'Comentario ofensivo' : undefined,
      p_motivos: notasC[i] <= 3 ? ['otro'] : [],
    });
    assert.equal(data.ok, true);
    califIdsC.push(data.data.id);
  }
  const { data: sumC } = await cli1.client.rpc('obtener_resumen_calificacion_motociclista', {
    p_motociclista_id: motoC.id,
  });
  assert.equal(sumC.ok, true);
  assert.equal(sumC.data.es_nuevo, false);
  assert.equal(sumC.data.promedio, 4.3);
  assert.equal(sumC.data.cantidad, 6);
  assert.equal(formatearResumenCalificacion(sumC.data), '4,3 ★ · 6');

  // motoD en city2 con 3 puntuaciones -> Nuevo
  for (const estrellas of [5, 4, 5]) {
    const eid = await trackEnvio({
      ciudadId: city2Id,
      clienteId: com1.id,
      tipoCliente: 'comercio',
      motociclistaId: motoD.id,
      estado: 'entregado',
    });
    const { data } = await com1.client.rpc('calificar_envio', { p_envio_id: eid, p_estrellas: estrellas });
    assert.equal(data.ok, true);
  }

  console.log('4. AC-004: ranking transparente y privacidad RLS...');
  const { data: rankCli } = await cli1.client.rpc('obtener_ranking_motociclistas');
  const { data: rankCom } = await com1.client.rpc('obtener_ranking_motociclistas');
  const { data: rankMoto } = await motoC.client.rpc('obtener_ranking_motociclistas');
  assert.equal(rankCli.ok, true);
  assert.deepEqual(rankCli.data, rankCom.data, 'Particular y Comercio ven el mismo ranking');
  assert.deepEqual(rankCli.data, rankMoto.data, 'Motociclista ve el mismo ranking');

  const rawJson = JSON.stringify(rankCli.data);
  assert.ok(!rawJson.includes('cliente_id'), 'ranking público no expone cliente_id');
  assert.ok(!rawJson.includes('envio_id'), 'ranking público no expone envio_id');
  assert.ok(!rawJson.includes('Cliente Dos'), 'ranking público no expone nombre del cliente');
  assert.ok(!rawJson.includes('@motoenvios.test'), 'ranking público no expone email');

  // RLS directo en public.calificaciones
  const { data: rlsCli1 } = await cli1.client.from('calificaciones').select('id, cliente_id');
  assert.ok((rlsCli1 ?? []).every((row) => row.cliente_id === cli1.id), 'cli1 solo ve las suyas');
  const { data: rlsMoto } = await motoC.client.from('calificaciones').select('id');
  assert.equal((rlsMoto ?? []).length, 0, 'motociclista no ve filas directas de calificaciones');
  const { error: directInsertErr } = await cli1.client.from('calificaciones').insert({
    envio_id: eCancel,
    cliente_id: cli1.id,
    motociclista_id: motoA.id,
    estrellas: 5,
  });
  assert.ok(directInsertErr, 'no se permite insert directo');

  // Mi ranking motociclista
  const { data: miRankC } = await motoC.client.rpc('obtener_mi_calificacion_motociclista');
  assert.equal(miRankC.ok, true);
  assert.equal(miRankC.data.promedio, 4.3);
  assert.equal(miRankC.data.puesto, 1);

  console.log('5. AC-005: Admin ve detalle y oculta comentario ofensivo...');
  const { data: rankAdm } = await admin.client.rpc('obtener_ranking_admin', { p_ciudad_id: iguId });
  assert.equal(rankAdm.ok, true);
  const itemC = rankAdm.data[0].rankeados.find((x: { motociclista_id: string }) => x.motociclista_id === motoC.id);
  assert.ok(itemC, 'motoC en rankeados admin');
  assert.ok(itemC.calificaciones.some((c: { cliente_id: string; envio_id: string }) => c.cliente_id === cli2.id && !!c.envio_id));

  const ofensivoId = califIdsC[5];
  const { data: hideRes } = await admin.client.rpc('ocultar_comentario_calificacion', {
    p_calificacion_id: ofensivoId,
    p_oculto: true,
  });
  assert.equal(hideRes.ok, true);
  assert.equal(hideRes.data.comentario_oculto, true);

  const { data: rankAfterHide } = await cli1.client.rpc('obtener_ranking_motociclistas', { p_ciudad_id: iguId });
  assert.ok(!JSON.stringify(rankAfterHide.data).includes('Comentario ofensivo'), 'comentario oculto no se ve');
  const itemCAfter = rankAfterHide.data[0].rankeados.find((x: { motociclista_id: string }) => x.motociclista_id === motoC.id);
  assert.equal(itemCAfter.promedio, 4.3, 'puntaje se mantiene');
  assert.equal(itemCAfter.cantidad, 6, 'cantidad se mantiene');

  console.log('6. AC-006 y AC-007: avisos al Admin y advertencias con reloj simulado...');
  const motoLow = await crearMoto('f20-motolow', 'Pedro Bajo');
  // 6 puntuaciones -> promedio 3.2 (2, 3, 4, 3, 4, 3 -> 19/6 = 3.17), dos con 'llego_tarde'
  const notasLow = [2, 3, 4, 3, 4, 3];
  for (let i = 0; i < notasLow.length; i += 1) {
    const eid = await trackEnvio({
      ciudadId: iguId,
      clienteId: cli1.id,
      tipoCliente: 'particular',
      motociclistaId: motoLow.id,
      estado: 'entregado',
    });
    const { data } = await cli1.client.rpc('calificar_envio', {
      p_envio_id: eid,
      p_estrellas: notasLow[i],
      p_motivos: i < 2 ? ['llego_tarde'] : [],
    });
    assert.equal(data.ok, true);
  }

  // Aviso al admin por 2 estrellas (1 vez)
  const { data: tareasAdmin2 } = await adminSvc
    .from('tareas_salientes')
    .select('clave_idempotencia, payload')
    .eq('destinatario_id', admin.id)
    .like('clave_idempotencia', 'calif_baja:%');
  assert.ok((tareasAdmin2 ?? []).length >= 1, 'admin recibió aviso por 2 estrellas');

  // Primera advertencia al motociclista
  const { data: advs1 } = await adminSvc
    .from('calificacion_advertencias')
    .select('id, nivel, mensaje, resuelta_en')
    .eq('motociclista_id', motoLow.id);
  assert.equal(advs1?.length, 1, 'una sola primera advertencia');
  assert.equal(advs1![0].nivel, 'primera');
  assert.ok(advs1![0].mensaje.toLowerCase().includes('llegadas tarde'), advs1![0].mensaje);

  // Nunca suspendió solo
  const { data: motoLowRow } = await adminSvc
    .from('motociclistas')
    .select('suspendido_admin, suspendido_hasta')
    .eq('perfil_id', motoLow.id)
    .single();
  assert.equal(motoLowRow!.suspendido_admin, false);
  assert.equal(motoLowRow!.suspendido_hasta, null);

  // Re-evaluar antes de 14 días no duplica ni manda segunda
  const { data: evalEarly } = await adminSvc.rpc('_evaluar_calificaciones_bajas', {
    p_motociclista_id: motoLow.id,
    p_ahora: new Date(Date.now() + 10 * 86400 * 1000).toISOString(),
  });
  assert.equal(evalEarly.data.primeras, 0);
  assert.equal(evalEarly.data.segundas, 0);

  // Simular +15 días -> segunda advertencia
  const { data: eval15 } = await adminSvc.rpc('_evaluar_calificaciones_bajas', {
    p_motociclista_id: motoLow.id,
    p_ahora: new Date(Date.now() + 15 * 86400 * 1000).toISOString(),
  });
  assert.equal(eval15.data.segundas, 1);

  const { data: advs2 } = await adminSvc
    .from('calificacion_advertencias')
    .select('nivel, mensaje')
    .eq('motociclista_id', motoLow.id)
    .order('enviada_en', { ascending: true });
  assert.equal(advs2?.length, 2);
  assert.equal(advs2![1].nivel, 'segunda');
  assert.ok(advs2![1].mensaje.toLowerCase().includes('baja'), advs2![1].mensaje);

  // Re-evaluar +16 días no duplica segunda
  const { data: eval16 } = await adminSvc.rpc('_evaluar_calificaciones_bajas', {
    p_motociclista_id: motoLow.id,
    p_ahora: new Date(Date.now() + 16 * 86400 * 1000).toISOString(),
  });
  assert.equal(eval16.data.segundas, 0);

  // Advertencia manual del Admin
  const { data: advMan } = await admin.client.rpc('enviar_advertencia_calificacion_admin', {
    p_motociclista_id: motoLow.id,
    p_mensaje: 'Revisá los horarios de entrega.',
  });
  assert.equal(advMan.ok, true);
  assert.equal(advMan.data.nivel, 'manual');

  // Caso mejora antes de los 14 días -> no envía segunda advertencia
  const motoMejora = await crearMoto('f20-motomejora', 'Sofía Mejora');
  for (const estrellas of [2, 3, 3, 3, 3]) {
    const eid = await trackEnvio({
      ciudadId: iguId,
      clienteId: cli1.id,
      tipoCliente: 'particular',
      motociclistaId: motoMejora.id,
      estado: 'entregado',
    });
    await cli1.client.rpc('calificar_envio', { p_envio_id: eid, p_estrellas: estrellas, p_motivos: ['llego_tarde'] });
  }
  const { data: advsMejora1 } = await adminSvc
    .from('calificacion_advertencias')
    .select('id, resuelta_en')
    .eq('motociclista_id', motoMejora.id);
  assert.equal(advsMejora1?.length, 1);
  assert.equal(advsMejora1![0].resuelta_en, null);

  // Agrega 5 calificaciones de 5 estrellas -> sube promedio >= 3.5 -> se resuelve
  for (let i = 0; i < 5; i += 1) {
    const eid = await trackEnvio({
      ciudadId: iguId,
      clienteId: cli1.id,
      tipoCliente: 'particular',
      motociclistaId: motoMejora.id,
      estado: 'entregado',
    });
    await cli1.client.rpc('calificar_envio', { p_envio_id: eid, p_estrellas: 5 });
  }
  const { data: advsMejoraAfter } = await adminSvc
    .from('calificacion_advertencias')
    .select('nivel, resuelta_en')
    .eq('motociclista_id', motoMejora.id);
  assert.equal(advsMejoraAfter?.length, 1);
  assert.ok(advsMejoraAfter![0].resuelta_en, 'advertencia marcada resuelta al mejorar');

  const { data: evalMejora15 } = await adminSvc.rpc('_evaluar_calificaciones_bajas', {
    p_motociclista_id: motoMejora.id,
    p_ahora: new Date(Date.now() + 15 * 86400 * 1000).toISOString(),
  });
  assert.equal(evalMejora15.data.segundas, 0, 'no envía segunda si mejoró antes de 14d');

  console.log('OK: todas las comprobaciones F-20 pasaron.');
  } finally {
    if (createdUserIds.length > 0) {
      await adminSvc.from('calificacion_advertencias').delete().in('motociclista_id', createdUserIds);
    }
    if (createdEnvioIds.length > 0) {
      await adminSvc.from('calificaciones').delete().in('envio_id', createdEnvioIds);
    }
    if (createdUserIds.length > 0) {
      await adminSvc.from('tareas_salientes').delete().in('destinatario_id', createdUserIds);
    }
    if (createdEnvioIds.length > 0) {
      await adminSvc.from('envios').delete().in('id', createdEnvioIds);
    }
    if (city2Id) {
      await adminSvc.from('ciudades').delete().eq('id', city2Id);
    }
    if (createdUserIds.length > 0) {
      await adminSvc.from('motociclistas').delete().in('perfil_id', createdUserIds);
      await adminSvc.from('comercios').delete().in('perfil_id', createdUserIds);
      await adminSvc.from('perfiles').delete().in('id', createdUserIds);
      for (const uid of createdUserIds) {
        await adminSvc.auth.admin.deleteUser(uid);
      }
    }
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
