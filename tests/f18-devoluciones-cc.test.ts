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

const ORIGEN = { direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú' };
const DESTINO = { direccion: 'Av. Tres Fronteras 550, Puerto Iguazú' };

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

/** Aviso firmado de una Order en stub; `devueltoCentavos` va en la sexta parte del id (F-18). */
async function webhookOrder(
  ref: string,
  estado: 'approved' | 'partially_refunded' | 'refunded' | 'charged_back',
  montoCentavos: number,
  devueltoCentavos?: number
) {
  let mpPaymentId = construirStubPaymentId({
    envioId: ref,
    estado,
    montoCentavos,
    nonce: crypto.randomUUID(),
  });
  if (devueltoCentavos !== undefined) mpPaymentId += `__${devueltoCentavos}`;
  const firma = firmarWebhookMp({
    dataId: mpPaymentId,
    xRequestId: crypto.randomUUID(),
    secret: getMpWebhookSecret(),
  });
  return procesarWebhookMercadoPago({
    xSignature: firma.xSignature,
    xRequestId: firma.xRequestId,
    rawBody: JSON.stringify({ type: 'order', action: 'order.updated', data: { id: mpPaymentId } }),
  });
}

/** Primer día (hora Buenos Aires) de hace `meses` meses, para un cargo ya vencido. */
function inicioMesAtras(meses: number): string {
  const ahora = new Date();
  const d = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - meses, 15, 15, 0, 0));
  return d.toISOString();
}

async function devoluciones(perfilId: string) {
  const { data, error } = await adminSvc
    .from('movimientos')
    .select('monto_centavos, nota, sentido')
    .eq('perfil_id', perfilId)
    .eq('tipo', 'devolucion_pago_cuenta_corriente')
    .order('creado_en', { ascending: true });
  assert.ifError(error);
  return data ?? [];
}

async function resumen(client: SupabaseClient) {
  const { data, error } = await client.rpc('obtener_resumen_cuenta_corriente_comercio');
  assert.ifError(error);
  assert.equal(data.ok, true, `resumen falló: ${JSON.stringify(data)}`);
  return data.data as Record<string, unknown>;
}

async function run() {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const password = 'TestPassword123!';

  const adminUser = await mkUser(`f18-admin-${suffix}@motoenvios.test`, password);
  await adminSvc.from('perfiles').insert({ id: adminUser.id, rol: 'admin', nombre: 'Admin F18' });

  const com = await mkUser(`f18-com-${suffix}@motoenvios.test`, password);
  const { error: rc } = await com.client.rpc('registrar_comercio', {
    p_nombre: 'Comercio F18',
    p_telefono: '+5493757001801',
    p_nombre_comercio: 'Kiosco F18',
    p_direccion: ORIGEN.direccion,
    p_cuit: '20111222801',
    p_condicion_iva: 'Monotributo',
  });
  assert.ifError(rc);
  const { data: hab } = await adminUser.client.rpc('admin_actualizar_estado_cuenta_corriente', {
    p_perfil_id: com.id,
    p_estado: 'habilitada',
    p_motivo: 'Fixture F-18',
  });
  assert.equal(hab.ok, true, `habilitar falló: ${JSON.stringify(hab)}`);

  const iguId = (await adminSvc.from('ciudades').select('id').eq('codigo', 'IGU').single()).data!.id;

  // Deuda de un mes ya vencido ($5.000) y un envío en curso ($2.000)
  const { error: cargoErr } = await adminSvc.from('movimientos').insert({
    envio_id: null,
    perfil_id: com.id,
    tipo: 'ajuste',
    sentido: 'debe',
    monto_centavos: 500000,
    nota: 'Fixture F-18: mes vencido',
    creado_en: inicioMesAtras(2),
  });
  assert.ifError(cargoErr);
  const { error: enCursoErr } = await adminSvc.from('envios').insert({
    ciudad_id: iguId,
    cliente_id: com.id,
    tipo_cliente: 'comercio',
    modalidad_pago: 'cuenta_corriente',
    estado: 'buscando',
    origen_direccion: ORIGEN.direccion,
    destino_direccion: DESTINO.direccion,
    distancia_m: 1000,
    duracion_seg: 200,
    descripcion_paquete: 'En curso F-18',
    destinatario_nombre: 'D18',
    destinatario_telefono: '3757400180',
    precio_base_centavos: 200000,
    recargo_centavos: 0,
    precio_centavos: 200000,
    comision_centavos: 30000,
    ganancia_motociclista_centavos: 170000,
    cargo_cancelacion_centavos: 100000,
    en_franja_critica: false,
    buscando_desde: new Date().toISOString(),
  });
  assert.ifError(enCursoErr);

  console.log('1. AC-004: «Pagar mi cuenta» sólo sobre lo terminado...');
  const r0 = await resumen(com.client);
  assert.equal(r0.saldo_deudor_centavos, 700000, 'el tope cuenta lo terminado y lo en curso');
  assert.equal(r0.saldo_movimientos_centavos, 500000);
  const { data: exceso } = await com.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 500001,
  });
  assert.equal(exceso.ok, false);
  assert.equal(exceso.error.code, 'MONTO_EXCEDE_SALDO');
  assert.ok(String(exceso.error.message).includes('$ 5.000'), exceso.error.message);

  const { data: intento } = await com.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 500000,
  });
  assert.equal(intento.ok, true, `intento falló: ${JSON.stringify(intento)}`);
  assert.equal(intento.data.saldo_pagable_centavos, 500000);
  const ref = `cc_${intento.data.pago_cc_id}`;

  const wAprob = await webhookOrder(ref, 'approved', 500000);
  assert.equal(wAprob.status, 200);
  assert.equal(wAprob.data?.resultado, 'acreditado');
  const r1 = await resumen(com.client);
  assert.equal(r1.saldo_movimientos_centavos, 0);
  assert.equal(r1.saldo_deudor_centavos, 200000);
  assert.equal(r1.tiene_vencido, false);

  console.log('2. AC-002: devoluciones parciales sucesivas y avisos repetidos...');
  for (let i = 0; i < 2; i++) {
    const w = await webhookOrder(ref, 'partially_refunded', 500000, 200000);
    assert.equal(w.status, 200);
    assert.equal(w.data?.resultado, i === 0 ? 'devuelto' : 'duplicado_idempotente');
  }
  let devs = await devoluciones(com.id);
  assert.equal(devs.length, 1, 'el aviso repetido no duplica la devolución');
  assert.equal(devs[0].monto_centavos, 200000);
  assert.equal(devs[0].sentido, 'debe');

  console.log('3. AC-001: deuda, mes no pagado y pausa por vencimiento...');
  const r2 = await resumen(com.client);
  assert.equal(r2.saldo_movimientos_centavos, 200000);
  assert.equal(r2.saldo_deudor_centavos, 400000);
  assert.equal(r2.tiene_vencido, true);
  assert.equal(r2.estado, 'pausada_vencimiento', 'con saldo vencido la cuenta se pausa en el momento');
  assert.equal(r2.devuelto_centavos, 200000);
  assert.ok(r2.ultima_devolucion_en);
  const { data: liqs } = await adminSvc
    .from('liquidaciones')
    .select('pagado_en, imputado_en_movimientos')
    .eq('perfil_id', com.id)
    .eq('tipo', 'comercio');
  assert.ok((liqs ?? []).length >= 1);
  assert.ok((liqs ?? []).every((l) => l.pagado_en === null), 'el mes vuelve a no pagado');

  const w3 = await webhookOrder(ref, 'partially_refunded', 500000, 300000);
  assert.equal(w3.data?.resultado, 'devuelto');
  devs = await devoluciones(com.id);
  assert.deepEqual(devs.map((d) => d.monto_centavos), [200000, 100000]);

  console.log('4. AC-003: contracargo por el resto y sin descontar dos veces...');
  const w4 = await webhookOrder(ref, 'charged_back', 500000);
  assert.equal(w4.status, 200);
  assert.equal(w4.data?.resultado, 'contracargo');
  const w5 = await webhookOrder(ref, 'charged_back', 500000);
  assert.equal(w5.data?.resultado, 'devolucion_ya_registrada');
  devs = await devoluciones(com.id);
  assert.deepEqual(devs.map((d) => d.monto_centavos), [200000, 100000, 200000]);
  assert.ok(String(devs[2].nota).startsWith('Contracargo'), devs[2].nota);
  const r3 = await resumen(com.client);
  assert.equal(r3.saldo_movimientos_centavos, 500000, 'nunca más de lo pagado');
  assert.equal(r3.devuelto_centavos, 500000);
  const { data: pagoCc } = await adminSvc
    .from('pagos_cuenta_corriente')
    .select('estado, monto_devuelto_centavos, contracargo_en')
    .eq('id', intento.data.pago_cc_id)
    .single();
  assert.equal(pagoCc!.monto_devuelto_centavos, 500000);
  assert.ok(pagoCc!.contracargo_en);

  console.log('5. Avisos al Comercio y al Admin, una sola vez por cambio...');
  const { data: avisos } = await adminSvc
    .from('tareas_salientes')
    .select('destinatario_id, payload')
    .eq('tipo', 'aviso_cuenta_corriente')
    .in('payload->>evento', ['cc_devolucion', 'cc_contracargo', 'cc_devolucion_admin', 'cc_contracargo_admin']);
  const deCom = (avisos ?? []).filter((a) => a.destinatario_id === com.id);
  const deAdmin = (avisos ?? []).filter((a) => a.destinatario_id === adminUser.id);
  assert.equal(deCom.length, 3, `avisos al Comercio: ${JSON.stringify(deCom)}`);
  assert.equal(deAdmin.length, 3, `avisos al Admin: ${JSON.stringify(deAdmin)}`);
  for (const a of deCom) {
    const cuerpo = String((a.payload as Record<string, unknown>).cuerpo ?? '');
    assert.ok(/ahora debés \$ \d/.test(cuerpo), cuerpo);
  }

  console.log('6. Devolución total sin detalle de montos...');
  const { data: hab2 } = await adminUser.client.rpc('admin_actualizar_estado_cuenta_corriente', {
    p_perfil_id: com.id,
    p_estado: 'habilitada',
    p_motivo: 'Fixture F-18 (reactivar)',
  });
  assert.equal(hab2.ok, true);
  const { data: int2 } = await com.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 100000,
  });
  assert.equal(int2.ok, true, `intento 2 falló: ${JSON.stringify(int2)}`);
  const ref2 = `cc_${int2.data.pago_cc_id}`;
  assert.equal((await webhookOrder(ref2, 'approved', 100000)).data?.resultado, 'acreditado');
  const wTot = await webhookOrder(ref2, 'refunded', 100000);
  assert.equal(wTot.data?.resultado, 'devuelto');
  devs = await devoluciones(com.id);
  assert.equal(devs[devs.length - 1].monto_centavos, 100000);
  const r4 = await resumen(com.client);
  assert.equal(r4.saldo_movimientos_centavos, 500000);

  console.log('7. REV-F18-O01: primer aviso que ya trae una devolución parcial...');
  const { data: hab3 } = await adminUser.client.rpc('admin_actualizar_estado_cuenta_corriente', {
    p_perfil_id: com.id,
    p_estado: 'habilitada',
    p_motivo: 'Fixture F-18 (reactivar 2)',
  });
  assert.equal(hab3.ok, true);
  const { data: int3 } = await com.client.rpc('crear_intento_pago_cuenta_corriente', {
    p_monto_centavos: 100000,
  });
  assert.equal(int3.ok, true, `intento 3 falló: ${JSON.stringify(int3)}`);
  const ref3 = `cc_${int3.data.pago_cc_id}`;
  const wPrimero = await webhookOrder(ref3, 'partially_refunded', 100000, 40000);
  assert.equal(wPrimero.status, 200);
  assert.equal(wPrimero.data?.resultado, 'devuelto', JSON.stringify(wPrimero));
  devs = await devoluciones(com.id);
  assert.equal(devs[devs.length - 1].monto_centavos, 40000);
  const r5 = await resumen(com.client);
  assert.equal(r5.saldo_movimientos_centavos, 440000, 'acredita 1000 y descuenta 400 en el mismo aviso');

  console.log('OK: todas las comprobaciones F-18 pasaron.');
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
