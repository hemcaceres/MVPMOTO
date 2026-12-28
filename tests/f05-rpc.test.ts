import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  construirStubPaymentId,
  ejecutarReembolsoMp,
  firmarWebhookMp,
  getMpMode,
  isMpStubAllowed,
} from '../integrations/mercadopago';
import { calcularRuta } from '../integrations/ors';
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
const MP_WEBHOOK_SECRET = process.env.MP_WEBHOOK_SECRET;

assert.ok(SUPABASE_URL, 'Falta NEXT_PUBLIC_SUPABASE_URL');
assert.ok(PUBLISHABLE_KEY, 'Falta NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
assert.ok(SERVICE_ROLE_KEY, 'Falta SUPABASE_SERVICE_ROLE_KEY');
assert.ok(MP_WEBHOOK_SECRET, 'Falta MP_WEBHOOK_SECRET');

const TEST_PASSWORD = 'TestPassword123!';
const SEED_IDS = {
  comercio: '00000000-0000-4000-8000-000000000002',
  particular: '00000000-0000-4000-8000-000000000003',
  moto1: '00000000-0000-4000-8000-000000000004',
  moto2: '00000000-0000-4000-8000-000000000005',
};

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

async function signInAs(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL!, PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: TEST_PASSWORD });
  assert.ifError(error);
  return client;
}

async function crearCotizacionYEnvio(
  cliente: SupabaseClient,
  rutaStub: Awaited<ReturnType<typeof calcularRuta>>,
  destinoDir: string,
  createdCotizacionIds: string[],
  createdEnvioIds: string[]
) {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const {
    data: { user },
  } = await cliente.auth.getUser();
  assert.ok(user, 'Se requiere usuario cliente autenticado');

  const { data: cot, error: cotErr } = await adminService.rpc('cotizar_envio', {
    p_cliente_id: user.id,
    p_origen_direccion: ORIGEN_IGUAZU.direccion,
    p_origen_lat: ORIGEN_IGUAZU.lat,
    p_origen_lng: ORIGEN_IGUAZU.lng,
    p_destino_direccion: destinoDir,
    p_destino_lat: DESTINO_IGUAZU.lat,
    p_destino_lng: DESTINO_IGUAZU.lng,
    p_distancia_m: rutaStub.distanciaM,
    p_duracion_seg: rutaStub.duracionSeg,
    p_ruta_geojson: rutaStub.rutaGeojson,
  });
  assert.ifError(cotErr);
  assert.equal(cot.ok, true);
  createdCotizacionIds.push(cot.data.cotizacion_id);

  const { data: env, error: envErr } = await cliente.rpc('crear_envio', {
    p_cotizacion_id: cot.data.cotizacion_id,
    p_descripcion_paquete: 'Paquete F05 Test',
    p_destinatario_nombre: 'Destinatario F05',
    p_destinatario_telefono: '+5493757000099',
  });
  assert.ifError(envErr);
  assert.equal(env.ok, true);
  createdEnvioIds.push(env.data.envio_id);

  return {
    envioId: env.data.envio_id as string,
    precioCentavos: env.data.precio_centavos as number,
    estado: env.data.estado as string,
    pinVisible: env.data.pin_visible as string | null,
  };
}

async function enviarWebhookStub(params: {
  dataId: string;
  type?: string;
  ts?: number;
  xSignatureOverride?: string;
}) {
  const xRequestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const firma = firmarWebhookMp({
    dataId: params.dataId,
    xRequestId,
    secret: MP_WEBHOOK_SECRET!,
    ts: params.ts,
  });

  const rawBody = JSON.stringify({
    type: params.type ?? 'order',
    data: { id: params.dataId },
  });

  return procesarWebhookMercadoPago({
    xSignature: params.xSignatureOverride ?? firma.xSignature,
    xRequestId,
    rawBody,
  });
}

async function run() {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const comercio = await signInAs('comercio@motomandado.test');
  const particular = await signInAs('particular@motomandado.test');
  const moto1 = await signInAs('moto1@motomandado.test');
  const moto2 = await signInAs('moto2@motomandado.test');
  const rutaStub = await calcularRuta(ORIGEN_IGUAZU, DESTINO_IGUAZU);

  const createdCotizacionIds: string[] = [];
  const createdEnvioIds: string[] = [];

  try {
    console.log('1. Verificando MP_MODE fail-closed y helper de reembolso...');
    const origMode = process.env.MP_MODE;
    const origAllowStub = process.env.MP_ALLOW_STUB;
    const origAppEnv = process.env.APP_ENV;
    try {
      delete process.env.MP_MODE;
      assert.throws(() => getMpMode(), /MP_MODE/);
      assert.equal(isMpStubAllowed(), false);

      process.env.MP_MODE = 'invalid';
      assert.throws(() => getMpMode(), /MP_MODE/);
      assert.equal(isMpStubAllowed(), false);

      process.env.MP_MODE = 'live';
      assert.equal(getMpMode(), 'live');
      assert.equal(isMpStubAllowed(), false);

      process.env.MP_MODE = 'stub';
      delete process.env.MP_ALLOW_STUB;
      assert.throws(() => getMpMode(), /MP_ALLOW_STUB/);
      assert.equal(isMpStubAllowed(), false);

      process.env.MP_ALLOW_STUB = 'true';
      process.env.APP_ENV = 'production';
      assert.throws(() => getMpMode(), /APP_ENV=production/);
      assert.equal(isMpStubAllowed(), false);
    } finally {
      process.env.MP_MODE = origMode;
      if (origAllowStub === undefined) delete process.env.MP_ALLOW_STUB;
      else process.env.MP_ALLOW_STUB = origAllowStub;
      if (origAppEnv === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = origAppEnv;
    }
    assert.equal(getMpMode(), 'stub');
    assert.equal(isMpStubAllowed(), true);

    const refStub = await ejecutarReembolsoMp({
      mpOrderId: 'stub_pay_test_1',
      mpPaymentId: 'stub_pay_test_1',
      montoCentavos: 250000,
      idempotencyKey: 'test-idem-1',
    });
    assert.ok(refStub.mpRefundId.startsWith('stub_ref_'));
    assert.equal(refStub.estado, 'approved');

    console.log('2. Verificando AC-001/AC-002: Particular pendiente_pago, webhook HMAC (401/200/503), idempotencia y destinos recientes...');
    const destinoUnico = `Calle Pendiente Pago ${Date.now()}, Puerto Iguazú`;
    const env1 = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      destinoUnico,
      createdCotizacionIds,
      createdEnvioIds
    );
    assert.equal(env1.estado, 'pendiente_pago');
    assert.equal(env1.pinVisible, null);

    // Oculto en destinos recientes mientras está pendiente_pago
    const { data: recientesAntes } = await particular.rpc('obtener_destinos_recientes_cliente', {
      p_limite: 10,
    });
    assert.equal(
      (recientesAntes as Array<{ direccion: string }>).some((d) => d.direccion === destinoUnico),
      false,
      'Envío en pendiente_pago no debe aparecer en destinos recientes'
    );

    // 401 firma inválida y firma expirada (>300s)
    const pay1Id = construirStubPaymentId({
      envioId: env1.envioId,
      estado: 'approved',
      montoCentavos: env1.precioCentavos,
      nonce: 'ok1',
    });
    const res401Invalida = await enviarWebhookStub({
      dataId: pay1Id,
      xSignatureOverride: 'ts=1700000000,v1=0000000000000000000000000000000000000000000000000000000000000000',
    });
    assert.equal(res401Invalida.status, 401);

    const res401Expirada = await enviarWebhookStub({
      dataId: pay1Id,
      ts: Math.floor(Date.now() / 1000) - 305,
    });
    assert.equal(res401Expirada.status, 401);

    // VER-F05-11: queryDataId firmado válido pero body.data.id divergente -> 401 MP_FIRMA_INVALIDA
    const reqIdDivergente = `req-div-${Date.now()}`;
    const firmaDivergente = firmarWebhookMp({
      dataId: pay1Id,
      xRequestId: reqIdDivergente,
      secret: MP_WEBHOOK_SECRET!,
    });
    const res401Divergente = await procesarWebhookMercadoPago({
      xSignature: firmaDivergente.xSignature,
      xRequestId: reqIdDivergente,
      queryDataId: pay1Id,
      rawBody: JSON.stringify({
        type: 'order',
        data: { id: 'forged_payment_id' },
      }),
    });
    assert.equal(res401Divergente.status, 401);
    assert.equal(res401Divergente.ok, false);
    assert.equal(res401Divergente.code, 'MP_FIRMA_INVALIDA');

    // VER-F05-11: queryDataId presente y body.data?.id ausente -> valida HMAC con queryDataId y lo usa como dataId
    const envQueryOnly = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    const payQueryOnlyId = construirStubPaymentId({
      envioId: envQueryOnly.envioId,
      estado: 'approved',
      montoCentavos: envQueryOnly.precioCentavos,
      nonce: 'qonly1',
    });
    const reqIdQueryOnly = `req-qonly-${Date.now()}`;
    const firmaQueryOnly = firmarWebhookMp({
      dataId: payQueryOnlyId,
      xRequestId: reqIdQueryOnly,
      secret: MP_WEBHOOK_SECRET!,
    });
    const resQueryOnly = await procesarWebhookMercadoPago({
      xSignature: firmaQueryOnly.xSignature,
      xRequestId: reqIdQueryOnly,
      queryDataId: payQueryOnlyId,
      rawBody: JSON.stringify({
        type: 'order',
        data: {},
      }),
    });
    assert.equal(resQueryOnly.status, 200);
    assert.equal(resQueryOnly.ok, true);
    assert.equal(resQueryOnly.data?.resultado, 'confirmado');
    assert.equal(resQueryOnly.data?.estadoEnvio, 'buscando');

    // 200 evento no-payment ignorado
    const resNoPayment = await enviarWebhookStub({
      dataId: pay1Id,
      type: 'merchant_order',
    });
    assert.equal(resNoPayment.status, 200);
    assert.equal(resNoPayment.ignored, true);

    // F-13: los avisos `payment` de la integración vieja (preferencias) se responden 200 sin efecto
    const resPaymentLegacy = await enviarWebhookStub({
      dataId: pay1Id,
      type: 'payment',
    });
    assert.equal(resPaymentLegacy.status, 200);
    assert.equal(resPaymentLegacy.ignored, true);

    // 503 falla transitoria consulta MP (DEC-14)
    const res503 = await enviarWebhookStub({
      dataId: `stub_transient_${Date.now()}`,
    });
    assert.equal(res503.status, 503);

    // Pago rechazado -> 200, sigue pendiente_pago, sin PIN
    const payRechazadoId = construirStubPaymentId({
      envioId: env1.envioId,
      estado: 'rejected',
      montoCentavos: env1.precioCentavos,
      nonce: 'rej1',
    });
    const resRechazado = await enviarWebhookStub({ dataId: payRechazadoId });
    assert.equal(resRechazado.status, 200);
    assert.equal(resRechazado.data?.estadoEnvio, 'pendiente_pago');

    // Pago aprobado -> 200, pasa a buscando con PIN y ofertas
    const resAprobado = await enviarWebhookStub({ dataId: pay1Id });
    assert.equal(resAprobado.status, 200);
    assert.equal(resAprobado.data?.resultado, 'confirmado');
    assert.equal(resAprobado.data?.estadoEnvio, 'buscando');

    const { data: pinRow1 } = await adminService
      .from('envio_pines')
      .select('pin_visible')
      .eq('envio_id', env1.envioId)
      .single();
    assert.match(pinRow1?.pin_visible ?? '', /^[0-9]{4}$/);

    // Duplicado idempotente mismo mp_payment_id
    const resDupIdem = await enviarWebhookStub({ dataId: pay1Id });
    assert.equal(resDupIdem.status, 200);
    assert.equal(resDupIdem.data?.idempotente, true);

    const { data: pagosEnv1 } = await adminService
      .from('pagos')
      .select('id')
      .eq('envio_id', env1.envioId);
    assert.equal(pagosEnv1?.length, 2, '1 rejected + 1 approved (duplicado no inserta fila)');

    // F-13 (migración 0025): el id de la Order viaja en payload_resumen y el trigger lo copia a pagos.mp_order_id
    const { data: pagoAprobado1 } = await adminService
      .from('pagos')
      .select('mp_order_id')
      .eq('mp_payment_id', pay1Id)
      .single();
    assert.equal(pagoAprobado1?.mp_order_id, pay1Id);

    // Segundo pago distinto sobre envío ya confirmado -> pago_duplicado + 1 reembolso
    const pay2DupId = construirStubPaymentId({
      envioId: env1.envioId,
      estado: 'approved',
      montoCentavos: env1.precioCentavos,
      nonce: 'dup2',
    });
    const resSegundoPago = await enviarWebhookStub({ dataId: pay2DupId });
    assert.equal(resSegundoPago.status, 200);
    assert.equal(resSegundoPago.data?.resultado, 'pago_duplicado');
    assert.ok(resSegundoPago.data?.reembolsoId);

    // Pago con monto divergente sobre envío pendiente_pago -> no confirma + 1 reembolso monto_divergente
    const envDiv = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    const payDivId = construirStubPaymentId({
      envioId: envDiv.envioId,
      estado: 'approved',
      montoCentavos: envDiv.precioCentavos - 500,
      nonce: 'div1',
    });
    const resDiv = await enviarWebhookStub({ dataId: payDivId });
    assert.equal(resDiv.status, 200);
    assert.equal(resDiv.data?.resultado, 'monto_divergente');
    assert.equal(resDiv.data?.estadoEnvio, 'pendiente_pago');
    assert.ok(resDiv.data?.reembolsoId);

    // VER-F05-02: tras monto divergente, reintento válido con monto exacto debe confirmar el envío
    const payDivRetryId = construirStubPaymentId({
      envioId: envDiv.envioId,
      estado: 'approved',
      montoCentavos: envDiv.precioCentavos,
      nonce: 'div-retry-ok',
    });
    const resDivRetry = await enviarWebhookStub({ dataId: payDivRetryId });
    assert.equal(resDivRetry.status, 200);
    assert.equal(resDivRetry.data?.resultado, 'confirmado');
    assert.equal(resDivRetry.data?.estadoEnvio, 'buscando');

    // VER-F05-01: mismo mp_payment_id pasando de in_process -> approved debe confirmar el envío
    const envInProc = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    const sharedMpPaymentId = `shared_pay_${Date.now()}`;
    const { data: procInProc, error: errInProc } = await adminService.rpc('procesar_pago_mercadopago', {
      p_envio_id: envInProc.envioId,
      p_mp_payment_id: sharedMpPaymentId,
      p_mp_preference_id: `stub_pref_${envInProc.envioId}`,
      p_estado: 'in_process',
      p_estado_detalle: 'pending_contingency',
      p_monto_centavos: envInProc.precioCentavos,
      p_moneda: 'ARS',
    });
    assert.ifError(errInProc);
    assert.equal(procInProc.ok, true);
    assert.equal(procInProc.data.estado_envio, 'pendiente_pago');

    const { data: procInProcAppr, error: errInProcAppr } = await adminService.rpc(
      'procesar_pago_mercadopago',
      {
        p_envio_id: envInProc.envioId,
        p_mp_payment_id: sharedMpPaymentId,
        p_mp_preference_id: `stub_pref_${envInProc.envioId}`,
        p_estado: 'approved',
        p_estado_detalle: 'accredited',
        p_monto_centavos: envInProc.precioCentavos,
        p_moneda: 'ARS',
      }
    );
    assert.ifError(errInProcAppr);
    assert.equal(procInProcAppr.ok, true);
    assert.equal(procInProcAppr.data.resultado, 'confirmado');
    assert.equal(procInProcAppr.data.estado_envio, 'buscando');

    // VER-F05-03: external_reference no-UUID responde 200 ignored:true en vez de 500
    const resBadUuid = await enviarWebhookStub({
      dataId: construirStubPaymentId({
        envioId: 'not-a-uuid',
        estado: 'approved',
        montoCentavos: 250000,
        nonce: 'badref',
      }),
    });
    assert.equal(resBadUuid.status, 200);
    assert.equal(resBadUuid.ok, true);
    assert.equal(resBadUuid.ignored, true);

    // VER-F05-08: queryDataId alfanumérico en mayúsculas se firma en minúsculas en manifiesto HMAC
    const xReqQueryLower = `req-qlower-${Date.now()}`;
    const firmaQueryLower = firmarWebhookMp({
      dataId: 'abc123xyz',
      xRequestId: xReqQueryLower,
      secret: MP_WEBHOOK_SECRET!,
    });
    const resQueryLower = await procesarWebhookMercadoPago({
      xSignature: firmaQueryLower.xSignature,
      xRequestId: xReqQueryLower,
      queryDataId: 'ABC123XYZ',
      rawBody: JSON.stringify({
        type: 'order',
        data: { id: 'ABC123XYZ' },
      }),
    });
    assert.equal(resQueryLower.status, 200);
    assert.equal(resQueryLower.ok, true);

    const xReqQueryUpper = `req-qupper-${Date.now()}`;
    const firmaQueryUpper = firmarWebhookMp({
      dataId: 'ABC123XYZ',
      xRequestId: xReqQueryUpper,
      secret: MP_WEBHOOK_SECRET!,
    });
    const resQueryUpper = await procesarWebhookMercadoPago({
      xSignature: firmaQueryUpper.xSignature,
      xRequestId: xReqQueryUpper,
      queryDataId: 'ABC123XYZ',
      rawBody: JSON.stringify({
        type: 'order',
        data: { id: 'ABC123XYZ' },
      }),
    });
    assert.equal(resQueryUpper.status, 401);
    assert.equal(resQueryUpper.ok, false);

    // VER-F05-06: sandbox-local/actions.ts invoca procesarWebhookMercadoPago directo sin headers() ni fetch()
    const sandboxActionsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'app/pago/sandbox-local/actions.ts'),
      'utf8'
    );
    assert.equal(sandboxActionsSrc.includes('next/headers'), false);
    assert.equal(sandboxActionsSrc.includes('x-forwarded-host'), false);
    assert.equal(/\bfetch\s*\(/.test(sandboxActionsSrc), false);
    assert.equal(sandboxActionsSrc.includes('procesarWebhookMercadoPago'), true);

    console.log('3. Verificando concurrencia webhook vs expirar_envios()...');
    const envConc = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    await adminService
      .from('envios')
      .update({ creado_en: new Date(Date.now() - 35 * 60_000).toISOString() })
      .eq('id', envConc.envioId);

    const payConcId = construirStubPaymentId({
      envioId: envConc.envioId,
      estado: 'approved',
      montoCentavos: envConc.precioCentavos,
      nonce: 'conc1',
    });

    await Promise.all([
      enviarWebhookStub({ dataId: payConcId }),
      adminService.rpc('expirar_envios'),
    ]);

    const { data: envConcFinal } = await adminService
      .from('envios')
      .select('estado')
      .eq('id', envConc.envioId)
      .single();
    const { data: reembConc } = await adminService
      .from('reembolsos')
      .select('motivo')
      .eq('envio_id', envConc.envioId);

    if (envConcFinal?.estado === 'buscando') {
      assert.equal(reembConc?.length ?? 0, 0);
    } else {
      assert.equal(envConcFinal?.estado, 'cancelado');
      assert.equal(reembConc?.length, 1);
      assert.equal(reembConc?.[0]?.motivo, 'pago_tardio');
    }

    console.log('4. Verificando AC-003: expirar_envios() en buscando (10m) y pendiente_pago (30m) + ENVIO_EXPIRADO...');
    const envExpPart = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    await enviarWebhookStub({
      dataId: construirStubPaymentId({
        envioId: envExpPart.envioId,
        estado: 'approved',
        montoCentavos: envExpPart.precioCentavos,
        nonce: 'expPart',
      }),
    });
    const envExpCom = await crearCotizacionYEnvio(
      comercio,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    const envExpPend = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );

    const hace12Min = new Date(Date.now() - 12 * 60_000).toISOString();
    const hace35Min = new Date(Date.now() - 35 * 60_000).toISOString();
    await adminService
      .from('envios')
      .update({ buscando_desde: hace12Min })
      .in('id', [envExpPart.envioId, envExpCom.envioId]);
    await adminService
      .from('envios')
      .update({ creado_en: hace35Min })
      .eq('id', envExpPend.envioId);

    await adminService.rpc('expirar_envios');

    const { data: estadosExp } = await adminService
      .from('envios')
      .select('id, estado')
      .in('id', [envExpPart.envioId, envExpCom.envioId, envExpPend.envioId]);
    assert.ok(estadosExp?.every((e) => e.estado === 'cancelado'));

    const { data: reembExpPart } = await adminService
      .from('reembolsos')
      .select('motivo, monto_centavos, estado')
      .eq('envio_id', envExpPart.envioId);
    assert.equal(reembExpPart?.length, 1);
    assert.equal(reembExpPart?.[0]?.motivo, 'expiracion');
    assert.equal(reembExpPart?.[0]?.monto_centavos, envExpPart.precioCentavos);

    const { data: reembExpOtros } = await adminService
      .from('reembolsos')
      .select('id')
      .in('envio_id', [envExpCom.envioId, envExpPend.envioId]);
    assert.equal(reembExpOtros?.length ?? 0, 0);

    // Motociclista intentando aceptar envío expirado recibe ENVIO_EXPIRADO
    await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: -25.6,
      p_lng: -54.574,
    });
    const { data: resAcceptExp } = await moto1.rpc('aceptar_envio', { p_envio_id: envExpPart.envioId });
    assert.equal(resAcceptExp.ok, false);
    assert.equal(resAcceptExp.error.code, 'ENVIO_EXPIRADO');

    console.log('5. Verificando AC-004 y AC-005: cancelar_envio_cliente (pendiente_pago, buscando, aceptado y retirado)...');
    const envCancPend = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    const { data: cancPendRes } = await particular.rpc('cancelar_envio_cliente', {
      p_envio_id: envCancPend.envioId,
    });
    assert.equal(cancPendRes.ok, true);
    assert.equal(cancPendRes.data.reembolso_encolado, false);

    const envCancBusc = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    await enviarWebhookStub({
      dataId: construirStubPaymentId({
        envioId: envCancBusc.envioId,
        estado: 'approved',
        montoCentavos: envCancBusc.precioCentavos,
        nonce: 'cancBusc',
      }),
    });
    const { data: cancBuscRes } = await particular.rpc('cancelar_envio_cliente', {
      p_envio_id: envCancBusc.envioId,
    });
    assert.equal(cancBuscRes.ok, true);
    assert.equal(cancBuscRes.data.cargo_aplicado_centavos, 0);
    assert.equal(cancBuscRes.data.reembolso_encolado, true);
    assert.equal(cancBuscRes.data.reembolso_monto_centavos, envCancBusc.precioCentavos);

    // En aceptado: primero requiere confirmación de cargo
    const envCancAcept = await crearCotizacionYEnvio(
      particular,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    await enviarWebhookStub({
      dataId: construirStubPaymentId({
        envioId: envCancAcept.envioId,
        estado: 'approved',
        montoCentavos: envCancAcept.precioCentavos,
        nonce: 'cancAcept',
      }),
    });
    const { data: acp1 } = await moto1.rpc('aceptar_envio', { p_envio_id: envCancAcept.envioId });
    assert.equal(acp1.ok, true);

    const { data: cancSinCargo } = await particular.rpc('cancelar_envio_cliente', {
      p_envio_id: envCancAcept.envioId,
      p_aceptar_cargo: false,
    });
    assert.equal(cancSinCargo.ok, false);
    assert.equal(cancSinCargo.error.code, 'REQUIERE_CONFIRMACION_CARGO');
    assert.ok(cancSinCargo.data.cargo_cancelacion_centavos > 0);

    const { data: cancConCargo } = await particular.rpc('cancelar_envio_cliente', {
      p_envio_id: envCancAcept.envioId,
      p_aceptar_cargo: true,
    });
    assert.equal(cancConCargo.ok, true);
    assert.equal(cancConCargo.data.reembolso_encolado, true);
    assert.equal(
      cancConCargo.data.reembolso_monto_centavos,
      envCancAcept.precioCentavos - cancConCargo.data.cargo_aplicado_centavos
    );

    const { data: envCancAceptRow } = await adminService
      .from('envios')
      .select('estado, motociclista_id')
      .eq('id', envCancAcept.envioId)
      .single();
    assert.equal(envCancAceptRow?.estado, 'cancelado');
    assert.equal(envCancAceptRow?.motociclista_id, SEED_IDS.moto1, 'AD-4: conserva motociclista_id');

    console.log('6. Verificando AC-006 y AC-007: cancelar_envio_motociclista, reinicio buscando_desde, DEC-09 #4 y suspensión 3/7d/24h DEC-11...');
    await moto2.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: -25.6005,
      p_lng: -54.5745,
    });

    const envMotoCanc = await crearCotizacionYEnvio(
      comercio,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    // Envejecer buscando_desde 8 min
    const hace8Min = new Date(Date.now() - 8 * 60_000).toISOString();
    await adminService
      .from('envios')
      .update({ buscando_desde: hace8Min })
      .eq('id', envMotoCanc.envioId);

    await moto1.rpc('aceptar_envio', { p_envio_id: envMotoCanc.envioId });
    const { data: motoCancRes } = await moto1.rpc('cancelar_envio_motociclista', {
      p_envio_id: envMotoCanc.envioId,
      p_motivo: 'Se rompió la moto',
    });
    assert.equal(motoCancRes.ok, true);
    assert.equal(motoCancRes.data.estado, 'buscando');
    assert.equal(motoCancRes.data.suspendido, false);
    assert.ok(new Date(motoCancRes.data.buscando_desde).getTime() > new Date(hace8Min).getTime());

    // Mismo PIN conservado
    const { data: pinPostCanc } = await adminService
      .from('envio_pines')
      .select('pin_visible')
      .eq('envio_id', envMotoCanc.envioId)
      .single();
    assert.equal(pinPostCanc?.pin_visible, envMotoCanc.pinVisible);

    // moto1 excluido (DEC-09 #4), moto2 sí puede aceptar
    const { data: reAceptMoto1 } = await moto1.rpc('aceptar_envio', { p_envio_id: envMotoCanc.envioId });
    assert.equal(reAceptMoto1.ok, false);
    assert.equal(reAceptMoto1.error.code, 'MOTOCICLISTA_NO_ELEGIBLE');

    const { data: aceptMoto2 } = await moto2.rpc('aceptar_envio', { p_envio_id: envMotoCanc.envioId });
    assert.equal(aceptMoto2.ok, true);

    // En retirado, cancelar_envio_motociclista y cancelar_envio_cliente rechazan
    await moto2.rpc('retirar_envio', { p_envio_id: envMotoCanc.envioId });
    const { data: cancRetMoto } = await moto2.rpc('cancelar_envio_motociclista', {
      p_envio_id: envMotoCanc.envioId,
      p_motivo: 'Accidente o problema de salud',
    });
    assert.equal(cancRetMoto.ok, false);
    assert.equal(cancRetMoto.error.code, 'ESTADO_INVALIDO');

    const { data: cancRetCli } = await comercio.rpc('cancelar_envio_cliente', {
      p_envio_id: envMotoCanc.envioId,
      p_aceptar_cargo: true,
    });
    assert.equal(cancRetCli.ok, false);
    assert.equal(cancRetCli.error.code, 'ESTADO_INVALIDO');

    // Suspensión al 3er evento (moto1 ya tuvo 1 cancelación arriba; hacemos 2 más)
    for (let i = 2; i <= 3; i++) {
      const envLoop = await crearCotizacionYEnvio(
        comercio,
        rutaStub,
        DESTINO_IGUAZU.direccion,
        createdCotizacionIds,
        createdEnvioIds
      );
      await moto1.rpc('aceptar_envio', { p_envio_id: envLoop.envioId });
      const { data: resLoop } = await moto1.rpc('cancelar_envio_motociclista', {
        p_envio_id: envLoop.envioId,
        p_motivo: 'Emergencia de prueba F-05',
      });
      assert.equal(resLoop.ok, true);
      if (i < 3) {
        assert.equal(resLoop.data.suspendido, false);
      } else {
        assert.equal(resLoop.data.suspendido, true);
        assert.ok(resLoop.data.suspendido_hasta);
      }
    }

    const { data: moto1SuspRow } = await adminService
      .from('motociclistas')
      .select('disponible, suspendido_hasta, ultima_suspension_fin')
      .eq('perfil_id', SEED_IDS.moto1)
      .single();
    assert.equal(moto1SuspRow?.disponible, false);
    assert.ok(moto1SuspRow?.suspendido_hasta);
    assert.equal(moto1SuspRow?.suspendido_hasta, moto1SuspRow?.ultima_suspension_fin);

    // Post-suspensión vencida: 1ra cancelación posterior no vuelve a suspender (DEC-11)
    const hace25Horas = new Date(Date.now() - 25 * 3600_000).toISOString();
    const suspVencida = new Date(Date.now() - 60_000).toISOString();
    await adminService
      .from('envio_eventos')
      .update({ creado_en: hace25Horas })
      .eq('actor_id', SEED_IDS.moto1)
      .eq('actor_rol', 'motociclista')
      .eq('estado_anterior', 'aceptado')
      .eq('estado_nuevo', 'buscando');
    await adminService
      .from('motociclistas')
      .update({ suspendido_hasta: suspVencida, ultima_suspension_fin: suspVencida })
      .eq('perfil_id', SEED_IDS.moto1);

    await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: -25.6,
      p_lng: -54.574,
    });
    const envPostSusp = await crearCotizacionYEnvio(
      comercio,
      rutaStub,
      DESTINO_IGUAZU.direccion,
      createdCotizacionIds,
      createdEnvioIds
    );
    await moto1.rpc('aceptar_envio', { p_envio_id: envPostSusp.envioId });
    const { data: resPostSusp } = await moto1.rpc('cancelar_envio_motociclista', {
      p_envio_id: envPostSusp.envioId,
      p_motivo: 'Emergencia post-suspensión',
    });
    assert.equal(resPostSusp.ok, true);
    assert.equal(resPostSusp.data.suspendido, false);
    assert.equal(resPostSusp.data.cancelaciones_recientes, 1);

    console.log('OK: Todas las aserciones RPC/webhook de F-05 pasaron.');
  } finally {
    if (createdEnvioIds.length > 0) {
      const { data: conMovs } = await adminService
        .from('movimientos')
        .select('envio_id')
        .in('envio_id', createdEnvioIds);
      const bloqueados = new Set((conMovs ?? []).map((m) => m.envio_id));
      const eliminables = createdEnvioIds.filter((id) => !bloqueados.has(id));
      if (eliminables.length > 0) {
        await adminService.from('envios').delete().in('id', eliminables);
      }
    }
    if (createdCotizacionIds.length > 0) {
      await adminService.from('cotizaciones').delete().in('id', createdCotizacionIds);
    }
    await adminService
      .from('motociclistas')
      .update({ disponible: true, suspendido_hasta: null, ultima_suspension_fin: null })
      .eq('perfil_id', SEED_IDS.moto1);
    await adminService
      .from('motociclistas')
      .update({ disponible: false, suspendido_hasta: null, ultima_suspension_fin: null })
      .eq('perfil_id', SEED_IDS.moto2);
  }
}

run().catch((err) => {
  console.error('FALLO en tests/f05-rpc.test.ts:', err);
  process.exit(1);
});
