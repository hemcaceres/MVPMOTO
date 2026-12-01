import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { POST as dispatchPost } from '@/app/api/tareas/despachar/route';
import { construirStubPaymentId } from '@/integrations/mercadopago';
import {
  getWebPushMode,
  STUB_WEBPUSH_HOST,
  validarEndpointWebPushLive,
  WebPushError,
} from '@/integrations/webpush';
import type { Database } from '@/lib/database.types';
import { despacharOutbox } from '@/modules/despacho';

const SUPABASE_DB_CONTAINER =
  process.env.SUPABASE_DB_CONTAINER?.trim() || 'supabase_db_MVPMOTO';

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
const DISPATCH_SECRET = process.env.DISPATCH_SECRET;

assert.ok(SUPABASE_URL, 'Falta NEXT_PUBLIC_SUPABASE_URL');
assert.ok(PUBLISHABLE_KEY, 'Falta NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
assert.ok(SERVICE_ROLE_KEY, 'Falta SUPABASE_SERVICE_ROLE_KEY');
assert.ok(DISPATCH_SECRET, 'Falta DISPATCH_SECRET');

const SEED_IDS = {
  comercio: '00000000-0000-4000-8000-000000000002',
  particular: '00000000-0000-4000-8000-000000000003',
  moto1: '00000000-0000-4000-8000-000000000004',
  moto2: '00000000-0000-4000-8000-000000000005',
};

const TEST_PASSWORD = 'TestPassword123!';
const IGU_ORIG = { lat: -25.5991, lng: -54.5735, dir: 'Plaza San Martín 100, Puerto Iguazú' };
const IGU_DEST = { lat: -25.6052, lng: -54.5681, dir: 'Av. Victoria Aguirre 500, Puerto Iguazú' };

function psql(sql: string): string {
  return execFileSync(
    'docker',
    ['exec', SUPABASE_DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-t', '-A', '-c', sql],
    { encoding: 'utf8' }
  ).trim();
}

async function signInAs(email: string): Promise<SupabaseClient<Database>> {
  const client = createClient<Database>(SUPABASE_URL!, PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: TEST_PASSWORD });
  assert.ifError(error);
  return client;
}

async function waitForServer(url: string, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 401 || res.status === 405) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`El servidor Next.js no respondió en ${url}`);
}

async function crearEnvioComercio(
  comercio: SupabaseClient<Database>,
  adminService: SupabaseClient<Database>,
  tel = '+5493757444555'
): Promise<{ envioId: string; pin: string }> {
  const { data: cotRes, error: cotErr } = await adminService.rpc('cotizar_envio', {
    p_origen_direccion: IGU_ORIG.dir,
    p_origen_lat: IGU_ORIG.lat,
    p_origen_lng: IGU_ORIG.lng,
    p_destino_direccion: IGU_DEST.dir,
    p_destino_lat: IGU_DEST.lat,
    p_destino_lng: IGU_DEST.lng,
    p_distancia_m: 1500,
    p_duracion_seg: 240,
    p_ruta_geojson: {
      type: 'LineString',
      coordinates: [
        [IGU_ORIG.lng, IGU_ORIG.lat],
        [IGU_DEST.lng, IGU_DEST.lat],
      ],
    },
    p_cliente_id: SEED_IDS.comercio,
  });
  assert.ifError(cotErr);
  const cotData = (cotRes as { data: { cotizacion_id: string } }).data;

  const { data: envRes, error: envErr } = await comercio.rpc('crear_envio', {
    p_cotizacion_id: cotData.cotizacion_id,
    p_descripcion_paquete: 'Caja F-06',
    p_destinatario_nombre: 'Lucía Test',
    p_destinatario_telefono: tel,
  });
  assert.ifError(envErr);
  const d = (envRes as { data: { envio_id: string; pin_visible: string } }).data;
  return { envioId: d.envio_id, pin: d.pin_visible };
}

async function crearEnvioParticular(
  particular: SupabaseClient<Database>,
  adminService: SupabaseClient<Database>
): Promise<{ envioId: string; precioCentavos: number }> {
  const { data: cotRes, error: cotErr } = await adminService.rpc('cotizar_envio', {
    p_origen_direccion: IGU_ORIG.dir,
    p_origen_lat: IGU_ORIG.lat,
    p_origen_lng: IGU_ORIG.lng,
    p_destino_direccion: IGU_DEST.dir,
    p_destino_lat: IGU_DEST.lat,
    p_destino_lng: IGU_DEST.lng,
    p_distancia_m: 1500,
    p_duracion_seg: 240,
    p_ruta_geojson: {
      type: 'LineString',
      coordinates: [
        [IGU_ORIG.lng, IGU_ORIG.lat],
        [IGU_DEST.lng, IGU_DEST.lat],
      ],
    },
    p_cliente_id: SEED_IDS.particular,
  });
  assert.ifError(cotErr);
  const cotData = (cotRes as { data: { cotizacion_id: string; precio_centavos: number } }).data;

  const { data: envRes, error: envErr } = await particular.rpc('crear_envio', {
    p_cotizacion_id: cotData.cotizacion_id,
    p_descripcion_paquete: 'Sobre Particular F-06',
    p_destinatario_nombre: 'Marcos Test',
    p_destinatario_telefono: '+5493757666777',
  });
  assert.ifError(envErr);
  const d = (envRes as { data: { envio_id: string; precio_centavos: number } }).data;
  return { envioId: d.envio_id, precioCentavos: d.precio_centavos };
}

async function run() {
  const adminService = createClient<Database>(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const comercio = await signInAs('comercio@motomandado.test');
  const particular = await signInAs('particular@motomandado.test');
  const moto1 = await signInAs('moto1@motomandado.test');
  const moto2 = await signInAs('moto2@motomandado.test');

  console.log('1. Validando fail-closed de WEBPUSH_MODE y allowlist anti-SSRF...');
  const origMode = process.env.WEBPUSH_MODE;
  const origAllow = process.env.WEBPUSH_ALLOW_STUB;
  const origVercel = process.env.VERCEL_ENV;
  try {
    delete process.env.WEBPUSH_MODE;
    assert.throws(() => getWebPushMode(), (e: unknown) => e instanceof WebPushError && e.code === 'WEBPUSH_CONFIG_INVALIDA');

    process.env.WEBPUSH_MODE = 'stub';
    delete process.env.WEBPUSH_ALLOW_STUB;
    assert.throws(() => getWebPushMode(), (e: unknown) => e instanceof WebPushError && e.code === 'WEBPUSH_STUB_BLOQUEADO_PRODUCCION');

    process.env.WEBPUSH_ALLOW_STUB = 'true';
    process.env.VERCEL_ENV = 'production';
    assert.throws(() => getWebPushMode(), (e: unknown) => e instanceof WebPushError && e.code === 'WEBPUSH_STUB_BLOQUEADO_PRODUCCION');
  } finally {
    process.env.WEBPUSH_MODE = origMode;
    process.env.WEBPUSH_ALLOW_STUB = origAllow;
    if (origVercel === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = origVercel;
  }

  // Allowlist live
  validarEndpointWebPushLive('https://fcm.googleapis.com/fcm/send/abc');
  validarEndpointWebPushLive('https://updates.push.services.mozilla.com/wpush/v2/abc');
  validarEndpointWebPushLive('https://web.push.apple.com/Q/abc');
  for (const bad of [
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://localhost/push',
    'https://127.0.0.1/push',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.1/push',
    'https://evil.com/push',
  ]) {
    assert.throws(() => validarEndpointWebPushLive(bad), (e: unknown) => e instanceof WebPushError);
  }

  console.log('2. Validando RPCs de suscripciones_push (anti-SSRF, reasignación, estado, baja)...');
  const sharedEndpoint = `https://${STUB_WEBPUSH_HOST}/ok/device-shared-1`;
  const { data: badSub } = await moto1.rpc('registrar_suscripcion_push', {
    p_endpoint: 'https://169.254.169.254/ssrf',
    p_p256dh: 'p256',
    p_auth: 'auth',
  });
  assert.equal((badSub as { ok: boolean }).ok, false, 'Debe rechazar IP metadata en registrar_suscripcion_push');

  const { data: badUserinfoSub } = await moto1.rpc('registrar_suscripcion_push', {
    p_endpoint: 'https://user:pass@127.0.0.1/push',
    p_p256dh: 'p256',
    p_auth: 'auth',
  });
  assert.equal((badUserinfoSub as { ok: boolean }).ok, false, 'Debe rechazar userinfo (@) en registrar_suscripcion_push');

  const { data: reg1 } = await moto1.rpc('registrar_suscripcion_push', {
    p_endpoint: sharedEndpoint,
    p_p256dh: 'key-m1',
    p_auth: 'auth-m1',
    p_user_agent: 'Playwright-Test',
  });
  assert.equal((reg1 as { ok: boolean }).ok, true);

  // Reasignación del mismo endpoint a moto2
  const { data: reg2 } = await moto2.rpc('registrar_suscripcion_push', {
    p_endpoint: sharedEndpoint,
    p_p256dh: 'key-m2',
    p_auth: 'auth-m2',
  });
  assert.equal((reg2 as { ok: boolean }).ok, true);

  const { data: est1 } = await moto1.rpc('obtener_estado_push_usuario');
  assert.equal((est1 as { data: { activa: boolean } }).data.activa, false, 'moto1 ya no posee el endpoint compartido');
  const { data: est2 } = await moto2.rpc('obtener_estado_push_usuario');
  assert.equal((est2 as { data: { activa: boolean; cantidad_dispositivos: number } }).data.cantidad_dispositivos, 1);

  await moto2.rpc('eliminar_suscripcion_push', { p_endpoint: sharedEndpoint });

  console.log('3. Validando fail-closed de POST /api/tareas/despachar...');
  const prevSecret = process.env.DISPATCH_SECRET;
  delete process.env.DISPATCH_SECRET;
  const res500 = await dispatchPost(new Request('http://127.0.0.1:3000/api/tareas/despachar', { method: 'POST' }));
  assert.equal(res500.status, 500, 'Sin DISPATCH_SECRET debe responder 500');
  process.env.DISPATCH_SECRET = prevSecret;

  const res401 = await dispatchPost(
    new Request('http://127.0.0.1:3000/api/tareas/despachar', {
      method: 'POST',
      headers: { 'x-dispatch-secret': 'wrong-secret' },
    })
  );
  assert.equal(res401.status, 401, 'Secreto inválido debe responder 401');

  console.log('4. Validando AC-001 (encolado transaccional, idempotencia, cero PIN/teléfonos, cero push en app abierta)...');
  await adminService.from('tareas_salientes').delete().neq('id', '00000000-0000-0000-0000-000000000000');

  // Asegurar moto1 disponible y en zona
  await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
    p_disponible: true,
    p_lat: IGU_ORIG.lat,
    p_lng: IGU_ORIG.lng,
    p_rumbo: 90,
  });

  const envCom = await crearEnvioComercio(comercio, adminService, '+5493757999888');
  const { data: tareasPostCrear } = await adminService
    .from('tareas_salientes')
    .select('*')
    .eq('envio_id', envCom.envioId);
  assert.ok((tareasPostCrear?.length ?? 0) >= 1, 'Debe encolar push_oferta al crear envío comercio');

  // Re-ejecutar generar_ofertas y obtener_ofertas_cercanas -> 0 duplicados / 0 push nuevos
  const countAntes = tareasPostCrear!.length;
  await adminService.rpc('generar_ofertas', { p_envio_id: envCom.envioId });
  await moto1.rpc('obtener_ofertas_cercanas');
  const { data: tareasPostRefresco } = await adminService
    .from('tareas_salientes')
    .select('*')
    .eq('envio_id', envCom.envioId);
  assert.equal(tareasPostRefresco?.length, countAntes, 'generar_ofertas repetido y obtener_ofertas_cercanas no deben duplicar push_oferta');

  // Recorrido aceptar -> retirar -> PIN_BLOQUEADO -> no_entregar
  await moto1.rpc('aceptar_envio', { p_envio_id: envCom.envioId });
  await moto1.rpc('retirar_envio', { p_envio_id: envCom.envioId });
  for (let i = 0; i < 5; i++) {
    await moto1.rpc('entregar_envio', { p_envio_id: envCom.envioId, p_pin: '9999' });
  }
  await moto1.rpc('no_entregar_envio', { p_envio_id: envCom.envioId, p_motivo: 'Ausente F-06' });

  const { data: tareasCom } = await adminService
    .from('tareas_salientes')
    .select('*')
    .eq('envio_id', envCom.envioId);
  const eventosCom = new Set((tareasCom ?? []).map((t) => (t.payload as { evento?: string }).evento));
  assert.ok(eventosCom.has('nueva_oferta'));
  assert.ok(eventosCom.has('envio_aceptado'));
  assert.ok(eventosCom.has('envio_retirado'));
  assert.ok(eventosCom.has('pin_bloqueado'));
  assert.ok(eventosCom.has('envio_no_entregado'));

  // Verificar cero PIN / teléfonos en cualquier payload
  for (const t of tareasCom ?? []) {
    const serialized = JSON.stringify(t.payload);
    assert.equal(serialized.includes(envCom.pin), false, 'El payload jamás debe incluir el PIN');
    assert.equal(serialized.includes('5493757999888'), false, 'El payload jamás debe incluir teléfonos');
  }

  // Expiración de pendiente_pago -> 0 tareas salientes
  const envPend = await crearEnvioParticular(particular, adminService);
  psql(`update public.envios set creado_en = now() - interval '60 minutes' where id = '${envPend.envioId}';`);
  await adminService.rpc('expirar_envios');
  const { data: tareasPend } = await adminService
    .from('tareas_salientes')
    .select('id')
    .eq('envio_id', envPend.envioId);
  assert.equal(tareasPend?.length ?? 0, 0, 'Expirar pendiente_pago no debe encolar push ni reembolso');

  // VER-F06-02: Comercio cancela en aceptado con cargo_cancelacion = 0 (sin reembolso) -> encola push_motociclista y dispara despacho
  const envComCancel = await crearEnvioComercio(comercio, adminService, '+5493757111222');
  psql(`update public.envios set cargo_cancelacion_centavos = 0 where id = '${envComCancel.envioId}';`);
  await moto1.rpc('aceptar_envio', { p_envio_id: envComCancel.envioId });
  const { data: cancelComRes, error: cancelComErr } = await comercio.rpc('cancelar_envio_cliente', {
    p_envio_id: envComCancel.envioId,
    p_aceptar_cargo: true,
    p_motivo: 'Cancelación comercio sin cargo VER-F06-02',
  });
  assert.ifError(cancelComErr);
  assert.equal((cancelComRes as { ok: boolean }).ok, true, 'cancelar_envio_cliente debe responder ok: true');
  const cancelComData = (cancelComRes as { data: { cargo_aplicado_centavos: number; reembolso_encolado: boolean } }).data;
  assert.equal(cancelComData.cargo_aplicado_centavos, 0);
  assert.equal(cancelComData.reembolso_encolado, false);

  const { data: pushMotoCancel } = await adminService
    .from('tareas_salientes')
    .select('id, tipo, payload')
    .eq('envio_id', envComCancel.envioId)
    .eq('tipo', 'push_motociclista');
  assert.equal(pushMotoCancel?.length, 1, 'Cancelar comercio en aceptado sin cargo debe encolar push_motociclista');

  const pagosActionsSrc = fs.readFileSync(path.resolve(process.cwd(), 'modules/pagos/actions.ts'), 'utf8');
  assert.ok(
    /revalidatePath\('\/motociclista'\);\s*dispararDespachoInmediato\('cancelar_envio_cliente'\);/.test(pagosActionsSrc),
    'cancelarEnvioClienteAction debe disparar despacho inmediato sin condicionarlo a reembolso o cargo > 0'
  );

  console.log('5. Validando AC-002 (lease 120 s vigente vs vencido, concurrencia SKIP LOCKED, backoff y limpieza 404/410)...');
  await adminService.from('tareas_salientes').delete().neq('id', '00000000-0000-0000-0000-000000000000');

  // Registrar suscripción 410 (para limpieza) + 429 (para backoff) + ok
  await moto1.rpc('registrar_suscripcion_push', {
    p_endpoint: `https://${STUB_WEBPUSH_HOST}/410/moto1-old`,
    p_p256dh: 'p1',
    p_auth: 'a1',
  });
  await particular.rpc('registrar_suscripcion_push', {
    p_endpoint: `https://${STUB_WEBPUSH_HOST}/429/part-rate`,
    p_p256dh: 'p2',
    p_auth: 'a2',
  });

  // Insertar tarea con lease vigente (bloqueada_hasta > now) y tarea zombi (bloqueada_hasta <= now)
  const { data: tVigente } = await adminService
    .from('tareas_salientes')
    .insert({
      tipo: 'push_cliente',
      destinatario_id: SEED_IDS.comercio,
      clave_idempotencia: 'test-lease-vigente',
      estado: 'procesando',
      bloqueada_hasta: new Date(Date.now() + 90_000).toISOString(),
      payload: { evento: 'test', titulo: 'T', cuerpo: 'C', url: '/cliente' },
    })
    .select('id')
    .single();

  const { data: tZombi } = await adminService
    .from('tareas_salientes')
    .insert({
      tipo: 'push_cliente',
      destinatario_id: SEED_IDS.moto1,
      clave_idempotencia: 'test-lease-zombi',
      estado: 'procesando',
      bloqueada_hasta: new Date(Date.now() - 5_000).toISOString(),
      payload: { evento: 'test', titulo: 'Z', cuerpo: 'C', url: '/motociclista' },
    })
    .select('id')
    .single();

  const { data: t429 } = await adminService
    .from('tareas_salientes')
    .insert({
      tipo: 'push_cliente',
      destinatario_id: SEED_IDS.particular,
      clave_idempotencia: 'test-backoff-429',
      estado: 'pendiente',
      payload: { evento: 'test', titulo: 'R', cuerpo: 'C', url: '/cliente' },
    })
    .select('id')
    .single();

  const [r1, r2] = await Promise.all([despacharOutbox(), despacharOutbox()]);
  assert.equal(r1.tomadas + r2.tomadas, 2, 'Solo zombi + t429 deben tomarse; lease vigente no debe retomarse');

  const { data: checkVig } = await adminService.from('tareas_salientes').select('estado').eq('id', tVigente!.id).single();
  assert.equal(checkVig?.estado, 'procesando', 'Lease vigente de 120s debe respetarse');

  const { data: checkZombi } = await adminService.from('tareas_salientes').select('estado').eq('id', tZombi!.id).single();
  assert.equal(checkZombi?.estado, 'hecha', 'Zombi vencido debe recuperarse y completarse tras limpiar 410');

  const { data: sub410 } = await adminService
    .from('suscripciones_push')
    .select('id')
    .eq('endpoint', `https://${STUB_WEBPUSH_HOST}/410/moto1-old`);
  assert.equal(sub410?.length ?? 0, 0, 'Suscripción 410 debe eliminarse');

  const { data: check429 } = await adminService
    .from('tareas_salientes')
    .select('estado, intentos, disponible_en')
    .eq('id', t429!.id)
    .single();
  assert.equal(check429?.estado, 'pendiente');
  assert.equal(check429?.intentos, 1);
  assert.ok(new Date(check429!.disponible_en).getTime() > Date.now(), 'Backoff exponencial debe posponer disponible_en');

  await particular.rpc('eliminar_suscripcion_push', {
    p_endpoint: `https://${STUB_WEBPUSH_HOST}/429/part-rate`,
  });

  console.log('6. Validando AC-003 (reembolso idempotente, fallo de reconciliación DB, rechazo/fallo MP stub)...');
  await adminService.from('tareas_salientes').delete().neq('id', '00000000-0000-0000-0000-000000000000');

  // Caso A: Particular paga, expira -> MP aprueba pero falla la reconciliación DB -> reintento reconcilia sin duplicar
  const envReemb = await crearEnvioParticular(particular, adminService);
  const payIdA = construirStubPaymentId({
    envioId: envReemb.envioId,
    estado: 'approved',
    montoCentavos: envReemb.precioCentavos,
    nonce: 'f06a',
  });
  await adminService.rpc('procesar_pago_mercadopago', {
    p_envio_id: envReemb.envioId,
    p_mp_payment_id: payIdA,
    p_mp_preference_id: `stub_pref_${envReemb.envioId}`,
    p_estado: 'approved',
    p_estado_detalle: 'accredited',
    p_monto_centavos: envReemb.precioCentavos,
  });

  // Expirar búsqueda
  psql(`update public.envios set buscando_desde = now() - interval '20 minutes' where id = '${envReemb.envioId}';`);
  await adminService.rpc('expirar_envios');

  // Despachar con fallo simulado antes de reconciliar
  await assert.rejects(
    () =>
      despacharOutbox({
        onBeforeReconciliarReembolso: () => {
          throw new Error('DB_RECONCILIATION_SIMULATED_FAILURE');
        },
      }),
    /DB_RECONCILIATION_SIMULATED_FAILURE/
  );

  const { data: remA1 } = await adminService
    .from('reembolsos')
    .select('id, estado, idempotency_key')
    .eq('envio_id', envReemb.envioId)
    .single();
  assert.equal(remA1?.estado, 'pendiente', 'Debe seguir pendiente tras fallo antes de reconciliar');

  // Vencer lease de la tarea para reintentar
  psql(`update public.tareas_salientes set bloqueada_hasta = now() - interval '1 second' where reembolso_id = '${remA1!.id}';`);
  await despacharOutbox();

  const { data: remA2 } = await adminService
    .from('reembolsos')
    .select('estado, mp_refund_id')
    .eq('id', remA1!.id)
    .single();
  assert.equal(remA2?.estado, 'aprobado');
  assert.ok(remA2?.mp_refund_id?.includes(remA1!.idempotency_key.slice(-8)));

  // Verificar que encoló push_cliente de reembolso aprobado
  const { data: pushReemb } = await adminService
    .from('tareas_salientes')
    .select('id, tipo, payload')
    .eq('reembolso_id', remA1!.id)
    .eq('tipo', 'push_cliente');
  assert.equal(pushReemb?.length, 1);

  // Caso B: Fallo definitivo (__refund_fail__) -> reembolsos.estado = 'fallido'
  const envFail = await crearEnvioParticular(particular, adminService);
  const payFail = `stub_pay__${envFail.envioId}__approved__${envFail.precioCentavos}__refund_fail__1`;
  await adminService.rpc('procesar_pago_mercadopago', {
    p_envio_id: envFail.envioId,
    p_mp_payment_id: payFail,
    p_mp_preference_id: `stub_pref_${envFail.envioId}`,
    p_estado: 'approved',
    p_estado_detalle: 'accredited',
    p_monto_centavos: envFail.precioCentavos,
  });
  await particular.rpc('cancelar_envio_cliente', { p_envio_id: envFail.envioId });
  await despacharOutbox();

  const { data: remFail } = await adminService
    .from('reembolsos')
    .select('estado, error_detalle')
    .eq('envio_id', envFail.envioId)
    .single();
  assert.equal(remFail?.estado, 'fallido');
  assert.ok(remFail?.error_detalle);

  // VER-F06-05: Estados no-aprobados de MP (__refund_in_process__, __refund_empty_status__, __refund_cancelled__)
  const helperReembolso = async (suffix: string) => {
    const env = await crearEnvioParticular(particular, adminService);
    const payId = `stub_pay__${env.envioId}__approved__${env.precioCentavos}__${suffix}__1`;
    await adminService.rpc('procesar_pago_mercadopago', {
      p_envio_id: env.envioId,
      p_mp_payment_id: payId,
      p_mp_preference_id: `stub_pref_${env.envioId}`,
      p_estado: 'approved',
      p_estado_detalle: 'accredited',
      p_monto_centavos: env.precioCentavos,
    });
    await particular.rpc('cancelar_envio_cliente', { p_envio_id: env.envioId });
    return env.envioId;
  };

  const envInProcess = await helperReembolso('refund_in_process');
  const envEmptyStatus = await helperReembolso('refund_empty_status');
  const envCancelled = await helperReembolso('refund_cancelled');

  // Limpiar tareas push encoladas por pago/oferta para aislar la aserción a las 3 tareas de reembolso
  await adminService.from('tareas_salientes').delete().neq('tipo', 'reembolso');

  const resEstados = await despacharOutbox();
  assert.equal(resEstados.completadas, 0, 'Ningún estado no-approved debe completarse como aprobado');
  assert.equal(resEstados.reintentadas, 2, 'in_process y status vacío deben reintentarse');
  assert.equal(resEstados.fallidas, 1, 'cancelled debe quedar como falla terminal (rechazado)');

  const { data: remInProcess } = await adminService
    .from('reembolsos')
    .select('id, estado')
    .eq('envio_id', envInProcess)
    .single();
  assert.equal(remInProcess?.estado, 'pendiente', 'in_process debe seguir pendiente');
  const { data: tareaInProcess } = await adminService
    .from('tareas_salientes')
    .select('estado, intentos')
    .eq('reembolso_id', remInProcess!.id)
    .single();
  assert.equal(tareaInProcess?.estado, 'pendiente');
  assert.equal(tareaInProcess?.intentos, 1);

  const { data: remEmpty } = await adminService
    .from('reembolsos')
    .select('id, estado')
    .eq('envio_id', envEmptyStatus)
    .single();
  assert.equal(remEmpty?.estado, 'pendiente', 'status vacío debe seguir pendiente');
  const { data: tareaEmpty } = await adminService
    .from('tareas_salientes')
    .select('estado, intentos')
    .eq('reembolso_id', remEmpty!.id)
    .single();
  assert.equal(tareaEmpty?.estado, 'pendiente');
  assert.equal(tareaEmpty?.intentos, 1);

  const { data: remCancelled } = await adminService
    .from('reembolsos')
    .select('id, estado')
    .eq('envio_id', envCancelled)
    .single();
  assert.equal(remCancelled?.estado, 'rechazado', 'cancelled debe quedar rechazado');
  const { data: tareaCancelled } = await adminService
    .from('tareas_salientes')
    .select('estado')
    .eq('reembolso_id', remCancelled!.id)
    .single();
  assert.equal(tareaCancelled?.estado, 'fallida');

  // VER-F06-06: reconciliar_reembolso_despacho no debe pisar un reembolso ya 'aprobado'
  const { data: tareaDup } = await adminService
    .from('tareas_salientes')
    .insert({
      tipo: 'reembolso',
      reembolso_id: remA1!.id,
      clave_idempotencia: `test-ya-aprobado-${Date.now()}`,
      estado: 'procesando',
      payload: {},
    })
    .select('id')
    .single();

  const { data: recYaAprobado, error: recYaErr } = await adminService.rpc('reconciliar_reembolso_despacho', {
    p_reembolso_id: remA1!.id,
    p_tarea_id: tareaDup!.id,
    p_estado: 'fallido',
    p_error_detalle: 'Intento tardío no debe pisar aprobado',
    p_reintentable: false,
  });
  assert.ifError(recYaErr);
  assert.equal((recYaAprobado as { ok: boolean; error: string }).ok, false);
  assert.equal((recYaAprobado as { error: string }).error, 'REEMBOLSO_YA_APROBADO');

  const { data: remA3 } = await adminService
    .from('reembolsos')
    .select('estado')
    .eq('id', remA1!.id)
    .single();
  assert.equal(remA3?.estado, 'aprobado', 'El reembolso ya aprobado no debe ser pisado');

  const { data: tareaDupPost } = await adminService
    .from('tareas_salientes')
    .select('estado')
    .eq('id', tareaDup!.id)
    .single();
  assert.equal(tareaDupPost?.estado, 'hecha', 'La tarea duplicada debe cerrarse como hecha');

  console.log('7. Validando AC-004 (pg_cron generar_ofertas_cada_minuto -> pg_net -> /api/tareas/despachar)...');
  const cronCmd = psql("select command from cron.job where jobname = 'generar_ofertas_cada_minuto';");
  assert.ok(cronCmd.includes('disparar_despachador_outbox()'), 'cron.job debe incluir disparar_despachador_outbox()');

  await adminService.from('tareas_salientes').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  const cronKey = `cron-e2e-${Date.now()}`;
  const { data: cronTarea } = await adminService
    .from('tareas_salientes')
    .insert({
      tipo: 'push_cliente',
      destinatario_id: SEED_IDS.comercio,
      clave_idempotencia: cronKey,
      payload: { evento: 'cron_test', titulo: 'Cron', cuerpo: 'Ok', url: '/cliente' },
    })
    .select('id')
    .single();

  // VER-F06-07: configurar_despacho_interno exige https:// salvo hosts locales permitidos
  const { error: badHttpUrlErr } = await adminService.rpc('configurar_despacho_interno', {
    p_dispatch_url: 'http://ejemplo.com/api/tareas/despachar',
    p_dispatch_secret: DISPATCH_SECRET!,
  });
  assert.ok(badHttpUrlErr, 'configurar_despacho_interno debe rechazar http:// en host no local');

  const { error: badLanUrlErr } = await adminService.rpc('configurar_despacho_interno', {
    p_dispatch_url: 'http://10.0.0.5:3000/api/tareas/despachar',
    p_dispatch_secret: DISPATCH_SECRET!,
  });
  assert.ok(badLanUrlErr, 'configurar_despacho_interno debe rechazar http:// en IP LAN');

  const { error: okHttpsErr } = await adminService.rpc('configurar_despacho_interno', {
    p_dispatch_url: 'https://app.ejemplo.com/api/tareas/despachar',
    p_dispatch_secret: DISPATCH_SECRET!,
  });
  assert.ifError(okHttpsErr);

  await adminService.rpc('configurar_despacho_interno', {
    p_dispatch_url: 'http://host.docker.internal:3000/api/tareas/despachar',
    p_dispatch_secret: DISPATCH_SECRET!,
  });

  const server = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['next', 'start', '-H', '0.0.0.0', '-p', '3000'],
    { stdio: 'ignore', shell: process.platform === 'win32', detached: process.platform !== 'win32' }
  );

  try {
    await waitForServer('http://127.0.0.1:3000/');
    console.log('Esperando ejecución real de pg_cron -> pg_net -> /api/tareas/despachar (hasta 70s)...');
    let dispatchedByCron = false;
    const deadline = Date.now() + 70_000;
    while (Date.now() < deadline) {
      const { data: tCheck } = await adminService
        .from('tareas_salientes')
        .select('estado')
        .eq('id', cronTarea!.id)
        .single();
      if (tCheck?.estado === 'hecha') {
        dispatchedByCron = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    assert.ok(dispatchedByCron, 'pg_cron + pg_net debe despachar la tarea pendiente vía /api/tareas/despachar');
  } finally {
    if (process.platform === 'win32' && server.pid) {
      execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else if (server.pid) {
      process.kill(-server.pid, 'SIGTERM');
    }
  }

  console.log('OK: Todas las aserciones de tests/f06-outbox.test.ts pasaron.');
}

run().catch((err) => {
  console.error('FALLO en tests/f06-outbox.test.ts:', err);
  process.exit(1);
});
