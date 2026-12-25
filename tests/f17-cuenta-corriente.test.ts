import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  construirStubPaymentId,
  firmarWebhookMp,
  getMpWebhookSecret,
} from '../integrations/mercadopago';
import { procesarWebhookMercadoPago } from '../modules/pagos/webhook';
import { despacharOutbox } from '../modules/despacho';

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
process.env.APP_ENV = process.env.APP_ENV || 'local';
process.env.MP_MODE = process.env.MP_MODE || 'stub';
process.env.MP_ALLOW_STUB = process.env.MP_ALLOW_STUB || 'true';
process.env.MP_WEBHOOK_SECRET = process.env.MP_WEBHOOK_SECRET || 'ci-mp-webhook-secret';
process.env.WEBPUSH_MODE = process.env.WEBPUSH_MODE || 'stub';
process.env.WEBPUSH_ALLOW_STUB = process.env.WEBPUSH_ALLOW_STUB || 'true';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const pubKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
assert.ok(url && pubKey && svcKey, 'Faltan variables de Supabase en .env.local');

const adminSvc = createClient(url, svcKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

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
const RUTA = {
  type: 'LineString',
  coordinates: [
    [ORIGEN.lng, ORIGEN.lat],
    [DESTINO.lng, DESTINO.lat],
  ],
};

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

async function cotizarEnvioSintetico(clienteId: string, distanciaM = 2000) {
  const { data, error } = await adminSvc.rpc('cotizar_envio', {
    p_cliente_id: clienteId,
    p_origen_direccion: ORIGEN.direccion,
    p_origen_lat: ORIGEN.lat,
    p_origen_lng: ORIGEN.lng,
    p_destino_direccion: DESTINO.direccion,
    p_destino_lat: DESTINO.lat,
    p_destino_lng: DESTINO.lng,
    p_distancia_m: distanciaM,
    p_duracion_seg: 480,
    p_ruta_geojson: RUTA,
  });
  assert.ifError(error);
  assert.equal(data.ok, true, `cotizar_envio falló: ${JSON.stringify(data)}`);
  return data.data as { cotizacion_id: string; precio_centavos: number };
}

async function simularWebhookOrder(envioRef: string, estado: 'approved' | 'rejected', montoCentavos: number) {
  const mpPaymentId = construirStubPaymentId({
    envioId: envioRef,
    estado,
    montoCentavos,
    nonce: crypto.randomUUID(),
  });
  const xRequestId = crypto.randomUUID();
  const firma = firmarWebhookMp({
    dataId: mpPaymentId,
    xRequestId,
    secret: getMpWebhookSecret(),
  });
  const res = await procesarWebhookMercadoPago({
    xSignature: firma.xSignature,
    xRequestId: firma.xRequestId,
    rawBody: JSON.stringify({
      type: 'order',
      action: 'order.processed',
      data: { id: mpPaymentId },
    }),
  });
  return { res, mpPaymentId };
}

async function run() {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const password = 'TestPassword123!';

  const anon = createClient(url, pubKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const adminUser = await mkUser(`f17-admin-${suffix}@motoenvios.test`, password);
  await adminSvc.from('perfiles').insert({ id: adminUser.id, rol: 'admin', nombre: 'Admin F17' });

  const com1 = await mkUser(`f17-com1-${suffix}@motoenvios.test`, password);
  const com2 = await mkUser(`f17-com2-${suffix}@motoenvios.test`, password);
  const moto = await mkUser(`f17-moto-${suffix}@motoenvios.test`, password);

  const { error: rc1 } = await com1.client.rpc('registrar_comercio', {
    p_nombre: 'Comercio Uno F17',
    p_telefono: '+5493757001001',
    p_nombre_comercio: 'Farmacia Uno F17',
    p_direccion: ORIGEN.direccion,
    p_cuit: '20111222334',
    p_condicion_iva: 'Monotributo',
  });
  assert.ifError(rc1);

  const { error: rc2 } = await com2.client.rpc('registrar_comercio', {
    p_nombre: 'Comercio Dos F17',
    p_telefono: '+5493757001002',
    p_nombre_comercio: 'Librería Dos F17',
    p_direccion: ORIGEN.direccion,
    p_cuit: '20111222335',
    p_condicion_iva: 'Responsable Inscripto',
  });
  assert.ifError(rc2);

  const { error: rm } = await moto.client.rpc('registrar_motociclista', {
    p_nombre: 'Moto F17',
    p_telefono: '+5493757001003',
    p_dni_numero: '33444555',
    p_dni_foto_path: `${moto.id}/dni.png`,
    p_cvu_cbu: '0000003100000000000017',
  });
  assert.ifError(rm);

  // Obtener precio unitario de un envío sintético (depende de la franja actual)
  const cotBase = await cotizarEnvioSintetico(com1.id);
  const precioEnvio = cotBase.precio_centavos;
  assert.ok(precioEnvio > 0);

  // ---------------------------------------------------------------------------
  // AC-006 + P-03: Comercio nuevo arranca pausado y no puede auto-habilitarse
  // ---------------------------------------------------------------------------
  console.log('1. P-03 / AC-006: default pausada_manual, trigger anti-mutación y permisos...');
  const { data: com1Row } = await adminSvc
    .from('comercios')
    .select('cuenta_corriente_estado, tope_cuenta_corriente_centavos')
    .eq('perfil_id', com1.id)
    .single();
  assert.equal(com1Row?.cuenta_corriente_estado, 'pausada_manual');
  assert.equal(com1Row?.tope_cuenta_corriente_centavos, null);

  // Comercio no puede cambiar su propio estado ni tope por PostgREST
  const { error: selfStateErr } = await com1.client
    .from('comercios')
    .update({ cuenta_corriente_estado: 'habilitada' })
    .eq('perfil_id', com1.id);
  assert.ok(selfStateErr, 'El comercio no debe poder auto-habilitarse');
  assert.equal(selfStateErr.code, '42501');

  const { error: selfTopeErr } = await com1.client
    .from('comercios')
    .update({ tope_cuenta_corriente_centavos: 99999999 })
    .eq('perfil_id', com1.id);
  assert.ok(selfTopeErr, 'El comercio no debe poder modificar su tope');
  assert.equal(selfTopeErr.code, '42501');

  // Anon bloqueado en todas las RPCs nuevas
  for (const [fn, args] of [
    ['obtener_resumen_cuenta_corriente_comercio', {}],
    ['crear_intento_pago_cuenta_corriente', { p_monto_centavos: 1000 }],
    ['admin_listar_estado_cuentas_comercios', { p_filtro: 'todos' }],
    ['admin_actualizar_tope_comercio', { p_perfil_id: com1.id, p_tope_centavos: 100000 }],
    ['admin_actualizar_estado_cuenta_corriente', { p_perfil_id: com1.id, p_estado: 'habilitada', p_motivo: 'x' }],
    ['admin_actualizar_config_cuenta_corriente', { p_tope_general_centavos: 5000000, p_dia_vencimiento: 10, p_umbral_aviso_pct: 80 }],
    ['procesar_pago_cuenta_corriente_mp', { p_pago_cc_id: crypto.randomUUID(), p_mp_payment_id: 'x', p_mp_order_id: 'x', p_estado: 'approved', p_estado_detalle: '', p_monto_centavos: 100 }],
    ['procesar_vencimientos_cuenta_corriente', {}],
    ['encolar_resumen_semanal_comercios', {}],
    ['encolar_cierre_mensual_comercios', {}],
    ['ejecutar_tareas_cuenta_corriente', {}],
  ] as const) {
    const { error } = await anon.rpc(fn, args);
    assert.ok(error, `anon no debería poder llamar ${fn}`);
  }

  // Comercio no puede ejecutar RPCs de admin
  const { data: comListAdmin } = await com1.client.rpc('admin_listar_estado_cuentas_comercios', {
    p_filtro: 'todos',
  });
  assert.equal(comListAdmin.ok, false);
  assert.equal(comListAdmin.error.code, 'NO_AUTORIZADO');

  const { data: comSetTope } = await com1.client.rpc('admin_actualizar_tope_comercio', {
    p_perfil_id: com1.id,
    p_tope_centavos: 99999999,
  });
  assert.equal(comSetTope.ok, false);
  assert.equal(comSetTope.error.code, 'NO_AUTORIZADO');

  // ---------------------------------------------------------------------------
  // AC-002: Comercio pausado paga con MP, sin cargo en CC, y se reactiva
  // ---------------------------------------------------------------------------
  console.log('2. AC-002: cuenta pausada -> pendiente_pago -> webhook MP -> sin cargo CC...');
  const { data: envPausadoRes, error: envPausadoErr } = await com1.client.rpc('crear_envio', {
    p_cotizacion_id: cotBase.cotizacion_id,
    p_descripcion_paquete: 'Caja pausada F17',
    p_destinatario_nombre: 'Recibe F17',
    p_destinatario_telefono: '3757409999',
  });
  assert.ifError(envPausadoErr);
  assert.equal(envPausadoRes.ok, true);
  assert.equal(envPausadoRes.data.estado, 'pendiente_pago');
  assert.equal(envPausadoRes.data.modalidad_pago, 'mercado_pago');
  assert.equal(envPausadoRes.data.motivo_pago_envio, 'cuenta_pausada_manual');
  const envioMpId = envPausadoRes.data.envio_id as string;

  // Webhook MP aprobado confirma el envío
  const whEnv = await simularWebhookOrder(envioMpId, 'approved', precioEnvio);
  assert.equal(whEnv.res.status, 200);
  assert.equal(whEnv.res.data?.estadoEnvio, 'buscando');

  // Liquidar ese envío (simulando entrega) no debe generar cargo_cuenta_corriente
  await adminSvc
    .from('envios')
    .update({ estado: 'entregado', motociclista_id: moto.id, finalizado_en: new Date().toISOString() })
    .eq('id', envioMpId);
  const { data: liqMpRes } = await adminSvc.rpc('liquidar_envio', { p_envio_id: envioMpId });
  assert.equal(liqMpRes.ok, true);

  const { data: movsMp } = await adminSvc
    .from('movimientos')
    .select('tipo, monto_centavos')
    .eq('envio_id', envioMpId);
  assert.equal(
    (movsMp ?? []).some((m) => m.tipo === 'cargo_cuenta_corriente'),
    false,
    'Un envío pagado con MP por un comercio no debe sumar a su cuenta corriente'
  );
  assert.equal(
    (movsMp ?? []).some((m) => m.tipo === 'ganancia_motociclista'),
    true,
    'El envío pagado con MP sí debe liquidar ganancia del motociclista'
  );

  // AC-002: cancelar un envío MP de Comercio en buscando debe encolar reembolso
  const cotCancelMp = await cotizarEnvioSintetico(com1.id);
  const { data: envCancelMpRes } = await com1.client.rpc('crear_envio', {
    p_cotizacion_id: cotCancelMp.cotizacion_id,
    p_descripcion_paquete: 'Caja MP cancelable F17',
    p_destinatario_nombre: 'Recibe Cancel F17',
    p_destinatario_telefono: '3757409998',
  });
  assert.equal(envCancelMpRes.ok, true);
  assert.equal(envCancelMpRes.data.modalidad_pago, 'mercado_pago');
  const envioCancelMpId = envCancelMpRes.data.envio_id as string;
  const whCancelMp = await simularWebhookOrder(envioCancelMpId, 'approved', cotCancelMp.precio_centavos);
  assert.equal(whCancelMp.res.status, 200);
  const { data: cancelMpRes } = await com1.client.rpc('cancelar_envio_cliente', {
    p_envio_id: envioCancelMpId,
  });
  assert.equal(cancelMpRes.ok, true);
  assert.equal(cancelMpRes.data.reembolso_encolado, true);
  const { data: remCancelMp } = await adminSvc
    .from('reembolsos')
    .select('motivo, estado, monto_centavos')
    .eq('envio_id', envioCancelMpId);
  assert.equal(remCancelMp?.length, 1);
  assert.equal(remCancelMp?.[0]?.motivo, 'cancelacion_buscando');
  assert.equal(Number(remCancelMp?.[0]?.monto_centavos), cotCancelMp.precio_centavos);

  // Admin habilita CC de com1 -> auditoría y aviso outbox
  const { data: habRes } = await adminUser.client.rpc('admin_actualizar_estado_cuenta_corriente', {
    p_perfil_id: com1.id,
    p_estado: 'habilitada',
    p_motivo: 'Aprobación de prueba F17',
  });
  assert.equal(habRes.ok, true);
  assert.equal(habRes.data.estado, 'habilitada');

  const { data: audHab } = await adminSvc
    .from('admin_auditoria')
    .select('accion, entidad_id, motivo')
    .eq('entidad_id', com1.id)
    .eq('accion', 'habilitar_cuenta_corriente')
    .limit(1);
  assert.equal(audHab?.length, 1);

  const { data: avisoHab } = await adminSvc
    .from('tareas_salientes')
    .select('id, tipo, payload')
    .eq('destinatario_id', com1.id)
    .eq('tipo', 'aviso_cuenta_corriente')
    .filter('payload->>evento', 'eq', 'cc_habilitada_admin');
  assert.ok((avisoHab?.length ?? 0) >= 1, 'Debe encolarse aviso al habilitar cuenta corriente');

  // ---------------------------------------------------------------------------
  // AC-001: Tope exacto con envíos en curso + pedidos simultáneos + alertas 80/100
  // ---------------------------------------------------------------------------
  console.log('3. AC-001 / AC-004: saldo en curso, tope exacto, pedidos concurrentes y alertas...');
  // Fijar tope = 1000000 centavos ($10.000), simular $7.000 terminado + $2.000 en curso = $9.000
  const topePrueba = 1_000_000;
  const { data: topeRes } = await adminUser.client.rpc('admin_actualizar_tope_comercio', {
    p_perfil_id: com1.id,
    p_tope_centavos: topePrueba,
    p_motivo: 'Prueba tope F17',
  });
  assert.equal(topeRes.ok, true);
  assert.equal(topeRes.data.tope_centavos, topePrueba);

  // Insertar 1 envío entregado en el mes actual por $7.000 y 1 envío en curso por $2.000
  const { data: env7000, error: e7000Err } = await adminSvc
    .from('envios')
    .insert({
      ciudad_id: (await adminSvc.from('ciudades').select('id').eq('codigo', 'IGU').single()).data!.id,
      cliente_id: com1.id,
      motociclista_id: moto.id,
      tipo_cliente: 'comercio',
      modalidad_pago: 'cuenta_corriente',
      estado: 'entregado',
      origen_direccion: ORIGEN.direccion,
      destino_direccion: DESTINO.direccion,
      distancia_m: 1500,
      duracion_seg: 300,
      descripcion_paquete: 'Histórico 7000',
      destinatario_nombre: 'D1',
      destinatario_telefono: '3757400001',
      precio_base_centavos: 700000,
      recargo_centavos: 0,
      precio_centavos: 700000,
      comision_centavos: 105000,
      ganancia_motociclista_centavos: 595000,
      cargo_cancelacion_centavos: 100000,
      en_franja_critica: false,
      buscando_desde: new Date().toISOString(),
      finalizado_en: new Date().toISOString(),
    })
    .select('id')
    .single();
  assert.ifError(e7000Err);
  await adminSvc.rpc('liquidar_envio', { p_envio_id: env7000!.id });

  const { error: e2000Err } = await adminSvc.from('envios').insert({
    ciudad_id: (await adminSvc.from('ciudades').select('id').eq('codigo', 'IGU').single()).data!.id,
    cliente_id: com1.id,
    tipo_cliente: 'comercio',
    modalidad_pago: 'cuenta_corriente',
    estado: 'buscando',
    origen_direccion: ORIGEN.direccion,
    destino_direccion: DESTINO.direccion,
    distancia_m: 1000,
    duracion_seg: 200,
    descripcion_paquete: 'En curso 2000',
    destinatario_nombre: 'D2',
    destinatario_telefono: '3757400002',
    precio_base_centavos: 200000,
    recargo_centavos: 0,
    precio_centavos: 200000,
    comision_centavos: 30000,
    ganancia_motociclista_centavos: 170000,
    cargo_cancelacion_centavos: 100000,
    en_franja_critica: false,
    buscando_desde: new Date().toISOString(),
  });
  assert.ifError(e2000Err);

  const { data: resResumen } = await com1.client.rpc('obtener_resumen_cuenta_corriente_comercio');
  assert.equal(resResumen.ok, true);
  assert.equal(resResumen.data.saldo_movimientos_centavos, 700000);
  assert.equal(resResumen.data.saldo_en_curso_centavos, 200000);
  assert.equal(resResumen.data.saldo_deudor_centavos, 900000);
  assert.equal(resResumen.data.disponible_centavos, 100000);

  // Pedidos simultáneos: con tope = 900000 + precioEnvio + 10000 (solo entra 1 envio!)
  const topeUnEnvio = 900000 + precioEnvio + 10000;
  await adminUser.client.rpc('admin_actualizar_tope_comercio', {
    p_perfil_id: com1.id,
    p_tope_centavos: topeUnEnvio,
    p_motivo: 'Tope para carrera concurrente',
  });

  const cotA = await cotizarEnvioSintetico(com1.id);
  const cotB = await cotizarEnvioSintetico(com1.id);

  const [resA, resB] = await Promise.all([
    com1.client.rpc('crear_envio', {
      p_cotizacion_id: cotA.cotizacion_id,
      p_descripcion_paquete: 'Concurrente A',
      p_destinatario_nombre: 'DA',
      p_destinatario_telefono: '3757400011',
    }),
    com1.client.rpc('crear_envio', {
      p_cotizacion_id: cotB.cotizacion_id,
      p_descripcion_paquete: 'Concurrente B',
      p_destinatario_nombre: 'DB',
      p_destinatario_telefono: '3757400012',
    }),
  ]);

  assert.equal(resA.data.ok, true);
  assert.equal(resB.data.ok, true);
  const estados = [resA.data.data.estado, resB.data.data.estado].sort();
  assert.deepEqual(
    estados,
    ['buscando', 'pendiente_pago'],
    'En dos pedidos simultáneos que juntos superan el tope, exactamente uno entra en CC y el otro pide pago'
  );

  // Verificar que la alerta de tope 100% se envió al comercio y al admin UNA sola vez
  const { data: alertas100 } = await adminSvc
    .from('tareas_salientes')
    .select('id, destinatario_id, payload')
    .eq('tipo', 'aviso_cuenta_corriente')
    .eq('destinatario_id', com1.id)
    .filter('payload->>evento', 'eq', 'cc_tope_alcanzado');
  assert.equal(alertas100?.length, 1, 'Alerta 100% debe encolarse una sola vez por cruce');

  const { data: alertas100Admin } = await adminSvc
    .from('tareas_salientes')
    .select('id, destinatario_id, payload')
    .eq('tipo', 'aviso_cuenta_corriente')
    .eq('destinatario_id', adminUser.id)
    .filter('payload->>evento', 'eq', 'cc_tope_alcanzado_admin');
  assert.equal(alertas100Admin?.length, 1, 'Admin debe recibir aviso al llegar un comercio al tope');

  // ---------------------------------------------------------------------------
  // AC-003 + AC-005: Mes cerrado, vencimiento, pausa automática, pago rechazado/parcial/total
  // ---------------------------------------------------------------------------
  console.log('4. AC-003 / AC-005: vencimiento, pausa automática, pago MP parcial y total...');
  // Preparar com2 con un mes cerrado de $5.000 (2 meses atrás para estar vencido hoy sin depender del día)
  const { error: habCom2Err } = await adminUser.client.rpc(
    'admin_actualizar_estado_cuenta_corriente',
    {
      p_perfil_id: com2.id,
      p_estado: 'habilitada',
      p_motivo: 'Fixture AC-003/005',
    }
  );
  assert.ifError(habCom2Err);

  const hoy = new Date();
  const dosMesesAtras = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 2, 15, 15, 0, 0));
  const mesCerradoStr = `${dosMesesAtras.getUTCFullYear()}-${String(dosMesesAtras.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const { data: envCerrado, error: ecErr } = await adminSvc
    .from('envios')
    .insert({
      ciudad_id: (await adminSvc.from('ciudades').select('id').eq('codigo', 'IGU').single()).data!.id,
      cliente_id: com2.id,
      motociclista_id: moto.id,
      tipo_cliente: 'comercio',
      modalidad_pago: 'cuenta_corriente',
      estado: 'entregado',
      origen_direccion: ORIGEN.direccion,
      destino_direccion: DESTINO.direccion,
      distancia_m: 1500,
      duracion_seg: 300,
      descripcion_paquete: 'Cerrado 5000',
      destinatario_nombre: 'D5',
      destinatario_telefono: '3757400055',
      precio_base_centavos: 500000,
      recargo_centavos: 0,
      precio_centavos: 500000,
      comision_centavos: 75000,
      ganancia_motociclista_centavos: 425000,
      cargo_cancelacion_centavos: 100000,
      en_franja_critica: false,
      buscando_desde: dosMesesAtras.toISOString(),
      finalizado_en: dosMesesAtras.toISOString(),
    })
    .select('id')
    .single();
  assert.ifError(ecErr);
  await adminSvc.rpc('liquidar_envio', { p_envio_id: envCerrado!.id });

  // Ejecutar vencimientos con fecha simulada: día 9 NO pausa, día 10 SÍ pausa (P-04 / AC-005)
  const fechaDia9 = new Date(Date.UTC(dosMesesAtras.getUTCFullYear(), dosMesesAtras.getUTCMonth() + 1, 9, 15, 0, 0));
  await adminSvc.rpc('procesar_vencimientos_cuenta_corriente', {
    p_ahora: fechaDia9.toISOString(),
  });
  const { data: com2Dia9 } = await adminSvc
    .from('comercios')
    .select('cuenta_corriente_estado')
    .eq('perfil_id', com2.id)
    .single();
  assert.equal(com2Dia9?.cuenta_corriente_estado, 'habilitada', 'En el día 9 no debe pausarse');

  const fechaDia10 = new Date(Date.UTC(dosMesesAtras.getUTCFullYear(), dosMesesAtras.getUTCMonth() + 1, 10, 15, 0, 0));
  const { data: vencRes } = await adminSvc.rpc('procesar_vencimientos_cuenta_corriente', {
    p_ahora: fechaDia10.toISOString(),
  });
  assert.ok(vencRes.pausadas >= 1);

  const { data: com2Venc } = await adminSvc
    .from('comercios')
    .select('cuenta_corriente_estado')
    .eq('perfil_id', com2.id)
    .single();
  assert.equal(com2Venc?.cuenta_corriente_estado, 'pausada_vencimiento');

  // Aviso de vencimiento encolado al comercio y al admin
  const { data: avVencCom } = await adminSvc
    .from('tareas_salientes')
    .select('id')
    .eq('destinatario_id', com2.id)
    .filter('payload->>evento', 'eq', 'cc_vencida');
  assert.equal(avVencCom?.length, 1);

  const { data: avVencAdm } = await adminSvc
    .from('tareas_salientes')
    .select('id, clave_idempotencia')
    .eq('destinatario_id', adminUser.id)
    .filter('payload->>evento', 'eq', 'cc_vencida_admin')
    .like('clave_idempotencia', `cc_vencida_admin:${com2.id}:${adminUser.id}:%`);
  assert.equal(avVencAdm?.length, 1);

  // AC-003: rechazar montos inválidos (0 y > saldo)
  const { data: intCero } = await com2.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 0,
  });
  assert.equal(intCero.ok, false);
  assert.equal(intCero.error.code, 'MONTO_INVALIDO');

  const { data: intExceso } = await com2.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 500001,
  });
  assert.equal(intExceso.ok, false);
  assert.equal(intExceso.error.code, 'MONTO_EXCEDE_SALDO');

  // Aislamiento: com1 no puede ver pagos_cuenta_corriente de com2
  const { data: intRech } = await com2.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 200000,
  });
  assert.equal(intRech.ok, true);
  const pagoRechId = intRech.data.pago_cc_id as string;

  const { data: com1VePagoCom2 } = await com1.client
    .from('pagos_cuenta_corriente')
    .select('id')
    .eq('id', pagoRechId);
  assert.equal(com1VePagoCom2?.length ?? 0, 0, 'Un comercio no debe ver pagos de otro');

  // Pago rechazado no cambia saldo ni estado
  const whRech = await simularWebhookOrder(`cc_${pagoRechId}`, 'rejected', 200000);
  assert.equal(whRech.res.status, 200);
  assert.equal(whRech.res.data?.resultado, 'pago_no_aprobado');
  const { data: resTrasRech } = await com2.client.rpc('obtener_resumen_cuenta_corriente_comercio');
  assert.equal(resTrasRech.data.saldo_deudor_centavos, 500000);
  assert.equal(resTrasRech.data.estado, 'pausada_vencimiento');

  // Pago parcial de $2.000
  const { data: intParc } = await com2.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 200000,
  });
  const pagoParcId = intParc.data.pago_cc_id as string;
  const whParc = await simularWebhookOrder(`cc_${pagoParcId}`, 'approved', 200000);
  assert.equal(whParc.res.status, 200);
  assert.equal(whParc.res.data?.resultado, 'acreditado');

  // Idempotencia: reenviar mismo pago no vuelve a acreditar
  const firmaDup = firmarWebhookMp({
    dataId: whParc.mpPaymentId,
    xRequestId: crypto.randomUUID(),
    secret: getMpWebhookSecret(),
  });
  const whDup = await procesarWebhookMercadoPago({
    xSignature: firmaDup.xSignature,
    xRequestId: firmaDup.xRequestId,
    rawBody: JSON.stringify({
      type: 'order',
      action: 'order.processed',
      data: { id: whParc.mpPaymentId },
    }),
  });
  assert.equal(whDup.status, 200);
  assert.equal(whDup.data?.idempotente, true);

  const { data: gastoParcial } = await com2.client.rpc('obtener_gasto_mensual_comercio');
  assert.equal(gastoParcial.data.cuenta_corriente.saldo_deudor_centavos, 300000);
  assert.equal(gastoParcial.data.cuenta_corriente.estado, 'pausada_vencimiento');
  const mesCerradoParc = (gastoParcial.data.meses as Array<Record<string, unknown>>).find(
    (m) => m.mes_inicio === mesCerradoStr
  );
  assert.equal(mesCerradoParc?.pendiente_centavos, 300000);
  assert.equal(mesCerradoParc?.pagado_centavos, 200000);
  assert.notEqual(mesCerradoParc?.estado, 'pagado');

  // Pago restante de $3.000 -> mes pasa a pagado y la cuenta se reactiva sola
  const { data: intResto } = await com2.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 300000,
  });
  const pagoRestoId = intResto.data.pago_cc_id as string;
  const whResto = await simularWebhookOrder(`cc_${pagoRestoId}`, 'approved', 300000);
  assert.equal(whResto.res.status, 200);
  assert.equal(whResto.res.data?.resultado, 'acreditado');

  const { data: gastoFinal } = await com2.client.rpc('obtener_gasto_mensual_comercio');
  assert.equal(gastoFinal.data.cuenta_corriente.saldo_deudor_centavos, 0);
  assert.equal(gastoFinal.data.cuenta_corriente.estado, 'habilitada');
  const mesCerradoFinal = (gastoFinal.data.meses as Array<Record<string, unknown>>).find(
    (m) => m.mes_inicio === mesCerradoStr
  );
  assert.equal(mesCerradoFinal?.estado, 'pagado');
  assert.equal(mesCerradoFinal?.pendiente_centavos, 0);

  // AC-004 (80% una vez por cruce + reset al bajar) y AC-006 (filtro 'alerta')
  console.log('5. AC-004 (80% único + reset) y AC-006 (filtro alerta)...');
  const com3 = await mkUser(`f17-com3-${suffix}@motoenvios.test`, password);
  const { error: rc3 } = await com3.client.rpc('registrar_comercio', {
    p_nombre: 'Comercio Tres F17',
    p_telefono: '+5493757001004',
    p_nombre_comercio: 'Almacén Tres F17',
    p_direccion: ORIGEN.direccion,
    p_cuit: '20111222336',
    p_condicion_iva: 'Monotributo',
  });
  assert.ifError(rc3);
  await adminUser.client.rpc('admin_actualizar_estado_cuenta_corriente', {
    p_perfil_id: com3.id,
    p_estado: 'habilitada',
    p_motivo: 'Fixture alerta 80%',
  });
  const tope3 = precioEnvio * 10;
  await adminUser.client.rpc('admin_actualizar_tope_comercio', {
    p_perfil_id: com3.id,
    p_tope_centavos: tope3,
    p_motivo: 'Tope 10x para prueba 80%',
  });
  // Saldo inicial 70% (sin alerta)
  const { data: env70 } = await adminSvc
    .from('envios')
    .insert({
      ciudad_id: (await adminSvc.from('ciudades').select('id').eq('codigo', 'IGU').single()).data!.id,
      cliente_id: com3.id,
      motociclista_id: moto.id,
      tipo_cliente: 'comercio',
      modalidad_pago: 'cuenta_corriente',
      estado: 'entregado',
      origen_direccion: ORIGEN.direccion,
      destino_direccion: DESTINO.direccion,
      distancia_m: 1500,
      duracion_seg: 300,
      descripcion_paquete: 'Base 70%',
      destinatario_nombre: 'D70',
      destinatario_telefono: '3757400070',
      precio_base_centavos: precioEnvio * 7,
      recargo_centavos: 0,
      precio_centavos: precioEnvio * 7,
      comision_centavos: Math.round(precioEnvio * 7 * 0.15),
      ganancia_motociclista_centavos: precioEnvio * 7 - Math.round(precioEnvio * 7 * 0.15),
      cargo_cancelacion_centavos: 100000,
      en_franja_critica: false,
      buscando_desde: new Date().toISOString(),
      finalizado_en: new Date().toISOString(),
    })
    .select('id')
    .single();
  await adminSvc.rpc('liquidar_envio', { p_envio_id: env70!.id });

  // Pedido #1 -> 80%: dispara alerta 80% una sola vez
  const cot80a = await cotizarEnvioSintetico(com3.id);
  const { data: env80a } = await com3.client.rpc('crear_envio', {
    p_cotizacion_id: cot80a.cotizacion_id,
    p_descripcion_paquete: 'Cruza 80%',
    p_destinatario_nombre: 'D80A',
    p_destinatario_telefono: '3757400080',
  });
  assert.equal(env80a.data.estado, 'buscando');

  // Pedido #2 -> 90%: NO debe duplicar alerta 80%
  const cot80b = await cotizarEnvioSintetico(com3.id);
  const { data: env80b } = await com3.client.rpc('crear_envio', {
    p_cotizacion_id: cot80b.cotizacion_id,
    p_descripcion_paquete: 'Sigue en 90%',
    p_destinatario_nombre: 'D80B',
    p_destinatario_telefono: '3757400081',
  });
  assert.equal(env80b.data.estado, 'buscando');

  const { data: alertas80 } = await adminSvc
    .from('tareas_salientes')
    .select('id')
    .eq('destinatario_id', com3.id)
    .filter('payload->>evento', 'eq', 'cc_umbral_80');
  assert.equal(alertas80?.length, 1, 'Alerta 80% debe encolarse una sola vez por cruce');

  // Filtro 'alerta' incluye com1 (>=100%) y com3 (90%) y excluye com2 (0%, al día)
  const { data: listaAlerta } = await adminUser.client.rpc('admin_listar_estado_cuentas_comercios', {
    p_filtro: 'alerta',
  });
  assert.equal(listaAlerta.ok, true);
  const idsAlerta = (listaAlerta.data.items as Array<{ perfil_id: string }>).map((i) => i.perfil_id);
  assert.ok(idsAlerta.includes(com1.id), 'com1 en tope debe aparecer en filtro alerta');
  assert.ok(idsAlerta.includes(com3.id), 'com3 en 90% debe aparecer en filtro alerta');
  assert.ok(!idsAlerta.includes(com2.id), 'com2 al día con 0% no debe aparecer en filtro alerta');

  // Al pagar por debajo del 80%, el flag cc_alerta_80_enviada se resetea
  const { data: intReset } = await com3.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: precioEnvio * 2,
  });
  assert.equal(intReset.ok, true);
  await simularWebhookOrder(`cc_${intReset.data.pago_cc_id}`, 'approved', precioEnvio * 2);
  const { data: com3PostPago } = await adminSvc
    .from('comercios')
    .select('cc_alerta_80_enviada')
    .eq('perfil_id', com3.id)
    .single();
  assert.equal(com3PostPago?.cc_alerta_80_enviada, false, 'Flag 80% debe resetearse al bajar del umbral');

  // ---------------------------------------------------------------------------
  // REV-F17-02: pago manual fuera de orden FIFO rechazado (MES_ANTERIOR_IMPAGO)
  // ---------------------------------------------------------------------------
  console.log('6. REV-F17-02: bloqueo de pago manual fuera de orden FIFO...');
  const com4 = await mkUser(`f17-com4-${suffix}@motoenvios.test`, password);
  await com4.client.rpc('registrar_comercio', {
    p_nombre: 'Comercio Cuatro F17',
    p_telefono: '+5493757001005',
    p_nombre_comercio: 'Kiosco Cuatro F17',
    p_direccion: ORIGEN.direccion,
    p_cuit: '20111222337',
    p_condicion_iva: 'Monotributo',
  });
  const iguId = (await adminSvc.from('ciudades').select('id').eq('codigo', 'IGU').single()).data!.id;
  const mes1Date = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 2, 15, 15, 0, 0));
  const mes2Date = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 1, 15, 15, 0, 0));
  const mes1Str = `${mes1Date.getUTCFullYear()}-${String(mes1Date.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const mes2Str = `${mes2Date.getUTCFullYear()}-${String(mes2Date.getUTCMonth() + 1).padStart(2, '0')}-01`;

  for (const [dt, monto, desc] of [
    [mes1Date, 500000, 'Mes1 5000'],
    [mes2Date, 300000, 'Mes2 3000'],
  ] as const) {
    const { data: eRow, error: eErr } = await adminSvc
      .from('envios')
      .insert({
        ciudad_id: iguId,
        cliente_id: com4.id,
        motociclista_id: moto.id,
        tipo_cliente: 'comercio',
        modalidad_pago: 'cuenta_corriente',
        estado: 'entregado',
        origen_direccion: ORIGEN.direccion,
        destino_direccion: DESTINO.direccion,
        distancia_m: 1500,
        duracion_seg: 300,
        descripcion_paquete: desc,
        destinatario_nombre: 'D',
        destinatario_telefono: '3757400099',
        precio_base_centavos: monto,
        recargo_centavos: 0,
        precio_centavos: monto,
        comision_centavos: Math.round(monto * 0.15),
        ganancia_motociclista_centavos: monto - Math.round(monto * 0.15),
        cargo_cancelacion_centavos: 100000,
        en_franja_critica: false,
        buscando_desde: dt.toISOString(),
        finalizado_en: dt.toISOString(),
      })
      .select('id')
      .single();
    assert.ifError(eErr);
    await adminSvc.rpc('liquidar_envio', { p_envio_id: eRow!.id });
  }

  await adminUser.client.rpc('admin_actualizar_liquidacion_comercio', {
    p_perfil_id: com4.id,
    p_mes_inicio: mes1Str,
    p_accion: 'facturar',
    p_referencia: 'FAC-M1',
  });
  await adminUser.client.rpc('admin_actualizar_liquidacion_comercio', {
    p_perfil_id: com4.id,
    p_mes_inicio: mes2Str,
    p_accion: 'facturar',
    p_referencia: 'FAC-M2',
  });

  const { data: payOutOfOrder } = await adminUser.client.rpc('admin_actualizar_liquidacion_comercio', {
    p_perfil_id: com4.id,
    p_mes_inicio: mes2Str,
    p_accion: 'pagar',
    p_referencia: 'PAG-M2-BAD',
  });
  assert.equal(payOutOfOrder.ok, false);
  assert.equal(payOutOfOrder.error.code, 'MES_ANTERIOR_IMPAGO');

  const { data: payOldest } = await adminUser.client.rpc('admin_actualizar_liquidacion_comercio', {
    p_perfil_id: com4.id,
    p_mes_inicio: mes1Str,
    p_accion: 'pagar',
    p_referencia: 'PAG-M1-OK',
  });
  assert.equal(payOldest.ok, true);
  assert.equal(payOldest.data.estado, 'pagado');

  const { data: gastoCom4 } = await com4.client.rpc('obtener_gasto_mensual_comercio');
  const m1Com4 = (gastoCom4.data.meses as Array<Record<string, unknown>>).find((m) => m.mes_inicio === mes1Str);
  const m2Com4 = (gastoCom4.data.meses as Array<Record<string, unknown>>).find((m) => m.mes_inicio === mes2Str);
  assert.equal(m1Com4?.estado, 'pagado');
  assert.equal(m1Com4?.pendiente_centavos, 0);
  assert.equal(m2Com4?.estado, 'facturado');
  assert.equal(m2Com4?.pendiente_centavos, 300000);

  // ---------------------------------------------------------------------------
  // AC-004: Resumen semanal, cierre de mes y despacho outbox
  // ---------------------------------------------------------------------------
  console.log('7. AC-004: resumen semanal, cierre mensual y despacharOutbox...');
  const { data: semRes } = await adminSvc.rpc('encolar_resumen_semanal_comercios', {
    p_ahora: new Date().toISOString(),
  });
  assert.ok(semRes.encolados >= 1, 'Debe encolarse resumen semanal para com1 con saldo > 0');
  // Idempotente en la misma semana
  const { data: semRes2 } = await adminSvc.rpc('encolar_resumen_semanal_comercios', {
    p_ahora: new Date().toISOString(),
  });
  assert.equal(semRes2.encolados, 0, 'Resumen semanal no debe duplicarse en la misma semana');

  const cierreFecha = new Date(Date.UTC(dosMesesAtras.getUTCFullYear(), dosMesesAtras.getUTCMonth() + 1, 1, 12, 0, 0));
  const { data: cierreRes } = await adminSvc.rpc('encolar_cierre_mensual_comercios', {
    p_ahora: cierreFecha.toISOString(),
  });
  assert.ok(typeof cierreRes.encolados === 'number');

  // Despachar tareas de aviso_cuenta_corriente en modo stub
  const despacho = await despacharOutbox({ limite: 50 });
  assert.ok(despacho.completadas >= 1, 'El despachador debe completar las tareas aviso_cuenta_corriente');

  // ---------------------------------------------------------------------------
  // REV-F17-04, REV-F17-05, REV-F17-07
  // ---------------------------------------------------------------------------
  console.log('8. REV-F17-04 / REV-F17-05 / REV-F17-07: conciliación F-16, doble intento, saldo a favor, formato ARS y retry email sin reenviar push...');

  // REV-F17-04: envío MP de comercio conciliado como 'cobrado' (no 'cc_pendiente')
  const { data: saldosF16 } = await adminUser.client.rpc('admin_saldos_motociclistas');
  assert.equal(saldosF16.ok, true, `admin_saldos_motociclistas falló: ${JSON.stringify(saldosF16)}`);
  const { data: detalleF16 } = await adminUser.client.rpc('admin_detalle_saldo_motociclista', {
    p_perfil_id: moto.id,
  });
  assert.equal(detalleF16.ok, true, `admin_detalle_saldo_motociclista falló: ${JSON.stringify(detalleF16)}`);
  const asientosF16 = (detalleF16.data.asientos as Array<{ envio_id: string | null; conciliacion_estado: string | null }>);
  const asientoMpComercio = asientosF16.find((a) => a.envio_id === envioMpId);
  const asientoCcComercio = asientosF16.find((a) => a.envio_id === env7000!.id);
  assert.equal(
    asientoMpComercio?.conciliacion_estado,
    'cobrado',
    'Un envío de comercio pagado con Mercado Pago debe conciliarse como cobrado y no cc_pendiente'
  );
  assert.equal(
    asientoCcComercio?.conciliacion_estado,
    'cc_pendiente',
    'Un envío de comercio en cuenta corriente debe seguir conciliándose como cc_pendiente'
  );

  // REV-F17-05a: doble intento concurrente de pago CC bloqueado por PAGO_PENDIENTE_EN_CURSO
  const [dup1, dup2] = await Promise.all([
    com4.client.rpc('crear_intento_pago_cuenta_corriente', { p_monto_centavos: 300000 }),
    com4.client.rpc('crear_intento_pago_cuenta_corriente', { p_monto_centavos: 300000 }),
  ]);
  const dupResults = [dup1.data, dup2.data] as Array<{
    ok: boolean;
    error?: { code: string; message: string };
  }>;
  const dupOks = dupResults.filter((r) => r.ok === true);
  const dupErrs = dupResults.filter((r) => r.ok === false);
  assert.equal(dupOks.length, 1, 'Solo un intento pendiente simultáneo debe crearse');
  assert.equal(dupErrs.length, 1, 'El segundo intento simultáneo debe rechazarse');
  assert.equal(dupErrs[0].error?.code, 'PAGO_PENDIENTE_EN_CURSO');
  assert.ok(
    dupErrs[0].error?.message.includes('$ 3.000'),
    `Mensaje esperado con '$ 3.000', recibido: ${dupErrs[0].error?.message}`
  );

  // REV-F17-05b: saldo_a_favor_centavos visible tras pagar un envío en curso luego cancelado
  const com5 = await mkUser(`f17-com5-${suffix}@motoenvios.test`, password);
  const { error: rc5 } = await com5.client.rpc('registrar_comercio', {
    p_nombre: 'Comercio Cinco F17',
    p_telefono: '+5493757001006',
    p_nombre_comercio: 'Bazar Cinco F17',
    p_direccion: ORIGEN.direccion,
    p_cuit: '20111222338',
    p_condicion_iva: 'Monotributo',
  });
  assert.ifError(rc5);
  await adminUser.client.rpc('admin_actualizar_estado_cuenta_corriente', {
    p_perfil_id: com5.id,
    p_estado: 'habilitada',
    p_motivo: 'Fixture saldo a favor REV-F17-05',
  });
  const { data: envFavor, error: efErr } = await adminSvc
    .from('envios')
    .insert({
      ciudad_id: iguId,
      cliente_id: com5.id,
      tipo_cliente: 'comercio',
      modalidad_pago: 'cuenta_corriente',
      estado: 'buscando',
      origen_direccion: ORIGEN.direccion,
      destino_direccion: DESTINO.direccion,
      distancia_m: 1000,
      duracion_seg: 200,
      descripcion_paquete: 'En curso 2000 saldo a favor',
      destinatario_nombre: 'DF',
      destinatario_telefono: '3757400050',
      precio_base_centavos: 200000,
      recargo_centavos: 0,
      precio_centavos: 200000,
      comision_centavos: 30000,
      ganancia_motociclista_centavos: 170000,
      cargo_cancelacion_centavos: 100000,
      en_franja_critica: false,
      buscando_desde: new Date().toISOString(),
    })
    .select('id')
    .single();
  assert.ifError(efErr);

  // F-18 (REV-F17-O03): «Pagar mi cuenta» ya no acepta pagar envíos en curso.
  const { data: intFavor } = await com5.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 200000,
  });
  assert.equal(intFavor.ok, false, 'Un envío en curso no se puede pagar con «Pagar mi cuenta» (F-18)');
  assert.equal(intFavor.error.code, 'SIN_SALDO_DEUDOR');

  const { data: cancelFavor } = await com5.client.rpc('cancelar_envio_cliente', {
    p_envio_id: envFavor!.id,
  });
  assert.equal(cancelFavor.ok, true);

  // El saldo a favor sigue visible cuando existe (por ejemplo, por un ajuste del Admin).
  const { error: ajFavorErr } = await adminSvc.from('movimientos').insert({
    envio_id: null,
    perfil_id: com5.id,
    tipo: 'ajuste',
    sentido: 'haber',
    monto_centavos: 200000,
    nota: 'Fixture saldo a favor REV-F17-05',
  });
  assert.ifError(ajFavorErr);

  const { data: resFavor } = await com5.client.rpc('obtener_resumen_cuenta_corriente_comercio');
  assert.equal(resFavor.ok, true);
  assert.equal(resFavor.data.saldo_deudor_centavos, 0);
  assert.equal(resFavor.data.saldo_a_favor_centavos, 200000);

  const { data: listaAdminFavor } = await adminUser.client.rpc('admin_listar_estado_cuentas_comercios', {
    p_filtro: 'todos',
  });
  const itemCom5 = (listaAdminFavor.data.items as Array<{
    perfil_id: string;
    saldo_deudor_centavos: number;
    saldo_a_favor_centavos: number;
  }>).find((i) => i.perfil_id === com5.id);
  assert.equal(itemCom5?.saldo_deudor_centavos, 0);
  assert.equal(itemCom5?.saldo_a_favor_centavos, 200000);

  // REV-F17-07a: formato ARS argentino en textos de avisos SQL (sin $5000.00)
  const { data: avisosFmt } = await adminSvc
    .from('tareas_salientes')
    .select('payload')
    .eq('tipo', 'aviso_cuenta_corriente')
    .in('payload->>evento', ['cc_tope_alcanzado', 'cc_vencida', 'cc_resumen_semanal']);
  assert.ok((avisosFmt?.length ?? 0) >= 3, 'Debe haber avisos de tope, vencida y resumen semanal');
  for (const row of avisosFmt ?? []) {
    const cuerpo = String((row.payload as Record<string, unknown>)?.cuerpo ?? '');
    assert.ok(
      /\$\s\d{1,3}(\.\d{3})*/.test(cuerpo),
      `El cuerpo no usa formato argentino '$ ': ${cuerpo}`
    );
    assert.equal(
      /\$\d+\.\d{2}/.test(cuerpo),
      false,
      `El cuerpo todavía usa formato inglés '$1234.56': ${cuerpo}`
    );
  }
  const avisoVencCom2 = (avisosFmt ?? []).find(
    (row) => (row.payload as Record<string, unknown>)?.evento === 'cc_vencida'
      && String((row.payload as Record<string, unknown>)?.cuerpo ?? '').includes('$ 5.000')
  );
  assert.ok(avisoVencCom2, 'El aviso cc_vencida de $5.000 debe mostrar "$ 5.000"');

  // REV-F17-07b: retry por fallo transitorio de email NO reenvía Web Push ya entregado
  // Fijar disponible_en antiguo y limite: 1 para aislar tareaRetry en DB compartida tras f02..f16
  const subEndpoint = `https://push.f17.test/${suffix}`;
  const { data: subRow, error: subInsErr } = await adminSvc
    .from('suscripciones_push')
    .insert({
      perfil_id: com4.id,
      endpoint: subEndpoint,
      p256dh: 'dummy-p256dh-f17',
      auth: 'dummy-auth-f17',
      activa: true,
      ultimo_envio_en: null,
    })
    .select('id')
    .single();
  assert.ifError(subInsErr);

  const claveRetry = `cc_retry_test:${com4.id}:${suffix}`;
  const { data: tareaRetry, error: tareaInsErr } = await adminSvc
    .from('tareas_salientes')
    .insert({
      tipo: 'aviso_cuenta_corriente',
      destinatario_id: com4.id,
      payload: {
        evento: 'cc_retry_test',
        canal: 'push_y_email',
        titulo: 'Aviso retry F17',
        cuerpo: 'Prueba de retry sin reenvío de push.',
        url: '/cliente/gasto',
        email_asunto: 'Aviso retry F17 — motoEnvios',
      },
      clave_idempotencia: claveRetry,
      max_intentos: 5,
      disponible_en: '2000-01-01T00:00:00.000Z',
    })
    .select('id')
    .single();
  assert.ifError(tareaInsErr);

  const origFetch = globalThis.fetch;
  const origBrevoKey = process.env.BREVO_API_KEY;
  let brevoCalls = 0;
  process.env.BREVO_API_KEY = 'test-f17-retry';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const reqUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (reqUrl.includes('api.brevo.com')) {
      brevoCalls += 1;
      if (brevoCalls === 1) {
        return new Response(JSON.stringify({ message: 'temporary' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ messageId: 'ok-f17' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return origFetch(input, init);
  }) as typeof fetch;

  try {
    // Intento 1: push OK, Brevo 503 -> tarea queda pendiente con push_enviado: true
    await despacharOutbox({ limite: 1 });
    const { data: subAfter1 } = await adminSvc
      .from('suscripciones_push')
      .select('ultimo_envio_en')
      .eq('id', subRow!.id)
      .single();
    assert.ok(subAfter1?.ultimo_envio_en, 'El primer intento debe enviar el Web Push');

    const { data: tareaAfter1 } = await adminSvc
      .from('tareas_salientes')
      .select('estado, payload')
      .eq('id', tareaRetry!.id)
      .single();
    assert.equal(tareaAfter1?.estado, 'pendiente');
    assert.equal((tareaAfter1?.payload as Record<string, unknown>)?.push_enviado, true);

    // Preparar intento 2: limpiar ultimo_envio_en y hacer la tarea elegible ya
    await adminSvc
      .from('suscripciones_push')
      .update({ ultimo_envio_en: null })
      .eq('id', subRow!.id);
    await adminSvc
      .from('tareas_salientes')
      .update({ disponible_en: '2000-01-01T00:00:00.000Z' })
      .eq('id', tareaRetry!.id);

    // Intento 2: Brevo 200 -> tarea hecha y push NO reenviado
    await despacharOutbox({ limite: 1 });
    const { data: subAfter2 } = await adminSvc
      .from('suscripciones_push')
      .select('ultimo_envio_en')
      .eq('id', subRow!.id)
      .single();
    assert.equal(
      subAfter2?.ultimo_envio_en,
      null,
      'El reintento por fallo transitorio de email NO debe reenviar el Web Push ya entregado'
    );

    const { data: tareaAfter2 } = await adminSvc
      .from('tareas_salientes')
      .select('estado')
      .eq('id', tareaRetry!.id)
      .single();
    assert.equal(tareaAfter2?.estado, 'hecha');
    assert.equal(brevoCalls, 2);
  } finally {
    globalThis.fetch = origFetch;
    if (origBrevoKey === undefined) {
      delete process.env.BREVO_API_KEY;
    } else {
      process.env.BREVO_API_KEY = origBrevoKey;
    }
  }

  // ---------------------------------------------------------------------------
  // REV-F17-P83-02, P83-03, P83-04, P83-05
  // ---------------------------------------------------------------------------
  console.log('9. REV-F17-P83-02..05: comprobante/historial MP, reembolso admin, histéresis 100% y aviso divergente...');

  // P83-02: comprobante e historial de envío de Comercio pagado con Mercado Pago
  const { data: compMp, error: compMpErr } = await com1.client.rpc('obtener_comprobante_envio', {
    p_envio_id: envioMpId,
  });
  assert.ifError(compMpErr);
  assert.equal(compMp.ok, true, `Comprobante MP de comercio falló: ${JSON.stringify(compMp)}`);
  assert.equal(compMp.data.importe_total_centavos, precioEnvio);
  assert.equal(compMp.data.comercio?.nombre_comercio, 'Farmacia Uno F17');
  assert.ok(
    String(compMp.data.numero_comprobante ?? '').startsWith('ME-IGU-'),
    `Prefijo inesperado en numero_comprobante: ${compMp.data.numero_comprobante}`
  );

  const { data: histCom1, error: histErr } = await com1.client.rpc('obtener_historial_cliente', {
    p_limite: 50,
    p_offset: 0,
  });
  assert.ifError(histErr);
  assert.equal(histCom1.ok, true);
  const histMpItem = (histCom1.data.items as Array<{
    id: string;
    tiene_comprobante: boolean;
    importe_centavos: number;
  }>).find((item) => item.id === envioMpId);
  assert.ok(histMpItem, 'envioMpId debe aparecer en el historial de com1');
  assert.equal(histMpItem.tiene_comprobante, true);
  assert.equal(histMpItem.importe_centavos, precioEnvio);

  // P83-03: forzar_estado_admin reembolsa envío de Comercio pagado con Mercado Pago
  const cotAdminRem = await cotizarEnvioSintetico(com4.id);
  const { data: envAdminRemRes, error: envAdminRemErr } = await com4.client.rpc('crear_envio', {
    p_cotizacion_id: cotAdminRem.cotizacion_id,
    p_descripcion_paquete: 'Caja MP reembolso admin P83-03',
    p_destinatario_nombre: 'Recibe P83-03',
    p_destinatario_telefono: '3757409988',
  });
  assert.ifError(envAdminRemErr);
  assert.equal(envAdminRemRes.ok, true);
  assert.equal(envAdminRemRes.data.modalidad_pago, 'mercado_pago');
  const envAdminRemId = envAdminRemRes.data.envio_id as string;
  const whAdminRem = await simularWebhookOrder(envAdminRemId, 'approved', cotAdminRem.precio_centavos);
  assert.equal(whAdminRem.res.status, 200);

  const { data: forzarRemRes, error: forzarRemErr } = await adminUser.client.rpc('forzar_estado_admin', {
    p_envio_id: envAdminRemId,
    p_estado_destino: 'cancelado',
    p_motivo: 'Prueba reembolso comercio MP P83-03',
    p_liquidar: false,
    p_reembolsar: true,
  });
  assert.ifError(forzarRemErr);
  assert.equal(forzarRemRes.ok, true, `forzar_estado_admin falló: ${JSON.stringify(forzarRemRes)}`);
  assert.ok(forzarRemRes.data.reembolso_id, 'Debe crear reembolso_id');
  const { data: remAdminRow } = await adminSvc
    .from('reembolsos')
    .select('motivo, monto_centavos')
    .eq('id', forzarRemRes.data.reembolso_id)
    .single();
  assert.equal(remAdminRow?.motivo, 'admin');
  assert.equal(Number(remAdminRow?.monto_centavos), cotAdminRem.precio_centavos);

  // P83-04: histéresis en alerta 100% (no repetir entre rechazos cuando el saldo sigue < tope)
  const { data: ev1, error: ev1Err } = await adminSvc.rpc('_evaluar_alertas_tope_comercio', {
    p_perfil_id: com2.id,
    p_forzar_tope: true,
  });
  assert.ifError(ev1Err);
  assert.equal(ev1.alerta_100, true);

  const { data: ev2, error: ev2Err } = await adminSvc.rpc('_evaluar_alertas_tope_comercio', {
    p_perfil_id: com2.id,
    p_forzar_tope: false,
  });
  assert.ifError(ev2Err);
  assert.equal(ev2.alerta_100, false);

  const { data: ev3, error: ev3Err } = await adminSvc.rpc('_evaluar_alertas_tope_comercio', {
    p_perfil_id: com2.id,
    p_forzar_tope: true,
  });
  assert.ifError(ev3Err);
  assert.equal(ev3.alerta_100, false, 'No debe repetir alerta 100% sin reset explícito bajo 80%');

  const { data: alertasTopeCom2 } = await adminSvc
    .from('tareas_salientes')
    .select('id')
    .eq('destinatario_id', com2.id)
    .filter('payload->>evento', 'eq', 'cc_tope_alcanzado');
  assert.equal(alertasTopeCom2?.length, 1, 'Debe haber exactamente 1 aviso cc_tope_alcanzado para com2');

  const { error: evResetErr } = await adminSvc.rpc('_evaluar_alertas_tope_comercio', {
    p_perfil_id: com2.id,
    p_forzar_tope: false,
    p_permitir_reset: true,
  });
  assert.ifError(evResetErr);
  const { data: com2ResetRow } = await adminSvc
    .from('comercios')
    .select('cc_alerta_100_enviada')
    .eq('perfil_id', com2.id)
    .single();
  assert.equal(com2ResetRow?.cc_alerta_100_enviada, false, 'Debe resetearse al bajar del 80% con p_permitir_reset=true');

  // P83-05: aviso a cada Admin cuando un pago aprobado llega con monto/moneda divergente
  const { data: intDiv } = await com4.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 100000,
  });
  const pagoDivId = (intDiv.ok ? intDiv.data.pago_cc_id : null) as string | null;
  // Si com4 ya tiene un intento pendiente por 300000 en curso (de §8), usar un comercio limpio o insertar intento directo
  const pagoDivTargetId = pagoDivId ?? (
    await adminSvc
      .from('pagos_cuenta_corriente')
      .insert({ perfil_id: com4.id, monto_centavos: 100000, moneda: 'ARS', estado: 'pendiente' })
      .select('id')
      .single()
  ).data!.id;

  const { data: divRes, error: divErr } = await adminSvc.rpc('procesar_pago_cuenta_corriente_mp', {
    p_pago_cc_id: pagoDivTargetId,
    p_mp_payment_id: `stub-div-${suffix}`,
    p_mp_order_id: `order-div-${suffix}`,
    p_estado: 'approved',
    p_estado_detalle: 'accredited',
    p_monto_centavos: 99900,
    p_moneda: 'ARS',
  });
  assert.ifError(divErr);
  assert.equal(divRes.ok, true);
  assert.equal(divRes.data.resultado, 'monto_divergente');

  const { data: avisoDivAdmin } = await adminSvc
    .from('tareas_salientes')
    .select('id, payload')
    .eq('destinatario_id', adminUser.id)
    .eq('clave_idempotencia', `cc_pago_divergente_admin:${pagoDivTargetId}:${adminUser.id}`);
  assert.equal(avisoDivAdmin?.length, 1, 'Debe encolar aviso cc_pago_divergente_admin para el Admin');
  const cuerpoDiv = String((avisoDivAdmin?.[0]?.payload as Record<string, unknown>)?.cuerpo ?? '');
  assert.ok(cuerpoDiv.includes('$ 999'), `Cuerpo debe formatear monto recibido: ${cuerpoDiv}`);
  assert.ok(cuerpoDiv.includes('$ 1.000'), `Cuerpo debe formatear monto esperado: ${cuerpoDiv}`);

  console.log('OK: todas las comprobaciones F-17 pasaron.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
