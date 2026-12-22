import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { calcularRuta } from '../integrations/ors';

const SUPABASE_DB_CONTAINER =
  process.env.SUPABASE_DB_CONTAINER?.trim() || 'supabase_db_MVPMOTO';

function psql(sql: string): string {
  return execFileSync(
    'docker',
    ['exec', SUPABASE_DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-t', '-A', '-c', sql],
    { encoding: 'utf8' }
  ).trim();
}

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

const PUNTO_MOTO = { lat: -25.602, lng: -54.574 };

async function crearUsuarioAutenticado(
  adminService: SupabaseClient,
  email: string
): Promise<{ id: string; client: SupabaseClient }> {
  const { data: created, error: createErr } = await adminService.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  assert.ifError(createErr);
  const id = created.user!.id;

  const client = createClient(SUPABASE_URL!, PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: signErr } = await client.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });
  assert.ifError(signErr);

  return { id, client };
}

async function crearEnvioParaCliente(
  adminService: SupabaseClient,
  cliente: SupabaseClient,
  clienteId: string,
  descripcion: string
): Promise<{
  envioId: string;
  estado: string;
  pinVisible: string | null;
  precioBaseCentavos: number;
  recargoCentavos: number;
  precioCentavos: number;
  comisionCentavos: number;
  gananciaCentavos: number;
  cargoCancelacionCentavos: number;
}> {
  const ruta = await calcularRuta(ORIGEN, DESTINO);
  const { data: cot, error: cotErr } = await adminService.rpc('cotizar_envio', {
    p_cliente_id: clienteId,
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

  const { data: env, error: envErr } = await cliente.rpc('crear_envio', {
    p_cotizacion_id: cot.data.cotizacion_id,
    p_descripcion_paquete: descripcion,
    p_destinatario_nombre: 'Destinatario F07',
    p_destinatario_telefono: '3757400099',
  });
  assert.ifError(envErr);
  assert.equal(env.ok, true);

  return {
    envioId: env.data.envio_id as string,
    estado: env.data.estado as string,
    pinVisible: (env.data.pin_visible as string | null) ?? null,
    precioBaseCentavos: Number(cot.data.precio_base_centavos),
    recargoCentavos: Number(cot.data.recargo_centavos),
    precioCentavos: Number(cot.data.precio_centavos),
    comisionCentavos: Number(cot.data.comision_centavos),
    gananciaCentavos: Number(cot.data.ganancia_motociclista_centavos),
    cargoCancelacionCentavos: Number(cot.data.cargo_cancelacion_centavos),
  };
}

async function run() {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const ts = Date.now();
  const comUser = await crearUsuarioAutenticado(adminService, `f07-com-${ts}@motomandado.test`);
  const partUser = await crearUsuarioAutenticado(adminService, `f07-part-${ts}@motomandado.test`);
  const motoUser = await crearUsuarioAutenticado(adminService, `f07-moto-${ts}@motomandado.test`);
  const moto2User = await crearUsuarioAutenticado(adminService, `f07-moto2-${ts}@motomandado.test`);

  // Registrar perfiles sintéticos
  const { data: regCom, error: regComErr } = await comUser.client.rpc('registrar_comercio', {
    p_nombre: 'Comercio F07',
    p_telefono: '3757400001',
    p_nombre_comercio: 'Kiosco F07',
    p_direccion: ORIGEN.direccion,
    p_cuit: '20123456789',
    p_condicion_iva: 'Responsable Inscripto',
  });
  assert.ifError(regComErr);
  assert.equal(regCom.ok, true);
  // F-17 (P-03): comercios nuevos arrancan pausados; habilitar CC para fixture F-07.
  await adminService
    .from('comercios')
    .update({ cuenta_corriente_estado: 'habilitada' })
    .eq('perfil_id', comUser.id);

  const { data: regPart, error: regPartErr } = await partUser.client.rpc('registrar_particular', {
    p_nombre: 'Particular F07',
    p_telefono: '3757400002',
  });
  assert.ifError(regPartErr);
  assert.equal(regPart.ok, true);

  for (const [label, u] of [
    ['moto1', motoUser],
    ['moto2', moto2User],
  ] as const) {
    const { data: regMoto, error: regMotoErr } = await u.client.rpc('registrar_motociclista', {
      p_nombre: `Moto ${label} F07`,
      p_telefono: '3757400003',
      p_dni_numero: '30111222',
      p_dni_foto_path: `${u.id}/dni.png`,
      p_cvu_cbu: '0000003100000000000001',
    });
    assert.ifError(regMotoErr);
    assert.equal(regMoto.ok, true);

    const { data: disp, error: dispErr } = await u.client.rpc(
      'actualizar_disponibilidad_y_ubicacion',
      {
        p_disponible: true,
        p_lat: PUNTO_MOTO.lat,
        p_lng: PUNTO_MOTO.lng,
        p_rumbo: 90,
      }
    );
    assert.ifError(dispErr);
    assert.equal(disp.ok, true);
  }

  // Asegurar que moto2 no compita si no lo usamos para aceptar
  await moto2User.client.rpc('actualizar_disponibilidad_y_ubicacion', {
    p_disponible: false,
    p_lat: PUNTO_MOTO.lat,
    p_lng: PUNTO_MOTO.lng,
    p_rumbo: 90,
  });

  console.log('1. AC-001: Liquidación exacta e idempotente para todos los estados finales...');

  // (a) Comercio entregado
  const envComEnt = await crearEnvioParaCliente(
    adminService,
    comUser.client,
    comUser.id,
    'F07 Comercio Entregado'
  );
  assert.equal(envComEnt.estado, 'buscando');
  const { data: movPre } = await adminService
    .from('movimientos')
    .select('id')
    .eq('envio_id', envComEnt.envioId);
  assert.equal(movPre?.length ?? 0, 0, '_confirmar_envio_interno no debe insertar movimientos');

  const { data: acp1 } = await motoUser.client.rpc('aceptar_envio', { p_envio_id: envComEnt.envioId });
  assert.equal(acp1.ok, true);
  const { data: ret1 } = await motoUser.client.rpc('retirar_envio', { p_envio_id: envComEnt.envioId });
  assert.equal(ret1.ok, true);
  const { data: ent1 } = await motoUser.client.rpc('entregar_envio', {
    p_envio_id: envComEnt.envioId,
    p_pin: envComEnt.pinVisible,
  });
  assert.equal(ent1.ok, true);

  const { data: movsComEnt } = await adminService
    .from('movimientos')
    .select('*')
    .eq('envio_id', envComEnt.envioId);
  assert.equal(movsComEnt?.length, 3, 'Comercio entregado debe generar 3 asientos');
  const gan1 = movsComEnt!.find((m) => m.tipo === 'ganancia_motociclista');
  const com1 = movsComEnt!.find((m) => m.tipo === 'comision');
  const cc1 = movsComEnt!.find((m) => m.tipo === 'cargo_cuenta_corriente');
  assert.ok(gan1 && gan1.perfil_id === motoUser.id && gan1.sentido === 'haber');
  assert.ok(com1 && com1.perfil_id === null && com1.sentido === 'haber');
  assert.ok(cc1 && cc1.perfil_id === comUser.id && cc1.sentido === 'debe');
  assert.equal(
    com1!.monto_centavos + gan1!.monto_centavos - envComEnt.recargoCentavos,
    envComEnt.precioBaseCentavos
  );
  assert.equal(cc1!.monto_centavos, envComEnt.precioCentavos);

  // (b) Particular entregado (sin cargo_cuenta_corriente)
  const envPartEnt = await crearEnvioParaCliente(
    adminService,
    partUser.client,
    partUser.id,
    'F07 Particular Entregado'
  );
  assert.equal(envPartEnt.estado, 'pendiente_pago');
  const { data: pagoPart } = await adminService.rpc('procesar_pago_mercadopago', {
    p_envio_id: envPartEnt.envioId,
    p_mp_payment_id: `mp-f07-ent-${ts}`,
    p_mp_preference_id: `pref-f07-ent-${ts}`,
    p_estado: 'approved',
    p_estado_detalle: 'accredited',
    p_monto_centavos: envPartEnt.precioCentavos,
  });
  assert.equal(pagoPart.ok, true);
  const { data: acp2 } = await motoUser.client.rpc('aceptar_envio', { p_envio_id: envPartEnt.envioId });
  assert.equal(acp2.ok, true);
  const { data: ret2 } = await motoUser.client.rpc('retirar_envio', { p_envio_id: envPartEnt.envioId });
  assert.equal(ret2.ok, true);
  const { data: pinPart } = await adminService
    .from('envio_pines')
    .select('pin_visible')
    .eq('envio_id', envPartEnt.envioId)
    .single();
  const { data: ent2 } = await motoUser.client.rpc('entregar_envio', {
    p_envio_id: envPartEnt.envioId,
    p_pin: pinPart!.pin_visible,
  });
  assert.equal(ent2.ok, true);

  const { data: movsPartEnt } = await adminService
    .from('movimientos')
    .select('*')
    .eq('envio_id', envPartEnt.envioId);
  assert.equal(movsPartEnt?.length, 2, 'Particular entregado debe generar 2 asientos (sin cuenta corriente)');
  assert.ok(movsPartEnt!.some((m) => m.tipo === 'ganancia_motociclista'));
  assert.ok(movsPartEnt!.some((m) => m.tipo === 'comision' && m.perfil_id === null));

  // (c) Comercio no_entregado
  const envComNoEnt = await crearEnvioParaCliente(
    adminService,
    comUser.client,
    comUser.id,
    'F07 Comercio No Entregado'
  );
  assert.equal((await motoUser.client.rpc('aceptar_envio', { p_envio_id: envComNoEnt.envioId })).data.ok, true);
  assert.equal((await motoUser.client.rpc('retirar_envio', { p_envio_id: envComNoEnt.envioId })).data.ok, true);
  assert.equal(
    (
      await motoUser.client.rpc('no_entregar_envio', {
        p_envio_id: envComNoEnt.envioId,
        p_motivo: 'Nadie atendió',
      })
    ).data.ok,
    true
  );
  const { data: movsNoEnt } = await adminService
    .from('movimientos')
    .select('*')
    .eq('envio_id', envComNoEnt.envioId);
  assert.equal(movsNoEnt?.length, 3, 'Comercio no_entregado debe generar 3 asientos');

  // (d) Comercio cancelado desde aceptado
  const envComCancAcp = await crearEnvioParaCliente(
    adminService,
    comUser.client,
    comUser.id,
    'F07 Comercio Cancelado Aceptado'
  );
  assert.equal((await motoUser.client.rpc('aceptar_envio', { p_envio_id: envComCancAcp.envioId })).data.ok, true);
  const { data: cancComAcp } = await comUser.client.rpc('cancelar_envio_cliente', {
    p_envio_id: envComCancAcp.envioId,
    p_aceptar_cargo: true,
    p_motivo: 'Ya no lo necesito',
  });
  assert.equal(cancComAcp.ok, true);
  const { data: movsComCancAcp } = await adminService
    .from('movimientos')
    .select('*')
    .eq('envio_id', envComCancAcp.envioId);
  assert.equal(movsComCancAcp?.length, 2, 'Comercio cancelado desde aceptado debe generar 2 asientos');
  assert.ok(
    movsComCancAcp!.some(
      (m) =>
        m.tipo === 'cargo_cancelacion' &&
        m.sentido === 'haber' &&
        m.perfil_id === motoUser.id &&
        m.monto_centavos === envComCancAcp.cargoCancelacionCentavos
    )
  );
  assert.ok(
    movsComCancAcp!.some(
      (m) =>
        m.tipo === 'cargo_cuenta_corriente' &&
        m.sentido === 'debe' &&
        m.perfil_id === comUser.id &&
        m.monto_centavos === envComCancAcp.cargoCancelacionCentavos
    )
  );

  // (e) Particular cancelado desde aceptado
  const envPartCancAcp = await crearEnvioParaCliente(
    adminService,
    partUser.client,
    partUser.id,
    'F07 Particular Cancelado Aceptado'
  );
  await adminService.rpc('procesar_pago_mercadopago', {
    p_envio_id: envPartCancAcp.envioId,
    p_mp_payment_id: `mp-f07-canc-${ts}`,
    p_mp_preference_id: `pref-f07-canc-${ts}`,
    p_estado: 'approved',
    p_estado_detalle: 'accredited',
    p_monto_centavos: envPartCancAcp.precioCentavos,
  });
  assert.equal((await motoUser.client.rpc('aceptar_envio', { p_envio_id: envPartCancAcp.envioId })).data.ok, true);
  const { data: cancPartAcp } = await partUser.client.rpc('cancelar_envio_cliente', {
    p_envio_id: envPartCancAcp.envioId,
    p_aceptar_cargo: true,
    p_motivo: 'Cambio de planes',
  });
  assert.equal(cancPartAcp.ok, true);
  const { data: movsPartCancAcp } = await adminService
    .from('movimientos')
    .select('*')
    .eq('envio_id', envPartCancAcp.envioId);
  assert.equal(movsPartCancAcp?.length, 1, 'Particular cancelado desde aceptado debe generar 1 asiento');
  assert.equal(movsPartCancAcp![0].tipo, 'cargo_cancelacion');

  // (f) Cancelado desde buscando y pendiente_pago -> 0 asientos
  const envComCancBusc = await crearEnvioParaCliente(
    adminService,
    comUser.client,
    comUser.id,
    'F07 Comercio Cancelado Buscando'
  );
  assert.equal(
    (
      await comUser.client.rpc('cancelar_envio_cliente', {
        p_envio_id: envComCancBusc.envioId,
        p_aceptar_cargo: false,
      })
    ).data.ok,
    true
  );

  const envPartPend = await crearEnvioParaCliente(
    adminService,
    partUser.client,
    partUser.id,
    'F07 Particular Pendiente Pago'
  );
  const envPartCancPend = await crearEnvioParaCliente(
    adminService,
    partUser.client,
    partUser.id,
    'F07 Particular Cancelado Pendiente'
  );
  assert.equal(
    (
      await partUser.client.rpc('cancelar_envio_cliente', {
        p_envio_id: envPartCancPend.envioId,
        p_aceptar_cargo: false,
      })
    ).data.ok,
    true
  );

  const { data: movsSinCargo } = await adminService
    .from('movimientos')
    .select('id')
    .in('envio_id', [envComCancBusc.envioId, envPartPend.envioId, envPartCancPend.envioId]);
  assert.equal(movsSinCargo?.length ?? 0, 0, 'Cancelados sin aceptación / pendiente_pago no generan asientos');

  // Idempotencia de liquidar_envio (incluyendo comision con perfil_id IS NULL)
  for (const id of [
    envComEnt.envioId,
    envPartEnt.envioId,
    envComNoEnt.envioId,
    envComCancAcp.envioId,
    envPartCancAcp.envioId,
    envComCancBusc.envioId,
  ]) {
    const { data: liqRep, error: liqRepErr } = await adminService.rpc('liquidar_envio', {
      p_envio_id: id,
    });
    assert.ifError(liqRepErr);
    assert.equal(liqRep.ok, true);
    assert.equal(liqRep.data.movimientos_insertados, 0, `liquidar_envio debe ser idempotente para ${id}`);
  }

  // (g) Caso borde: monto 0 centavos omitido sin error
  const envZeroCom = await crearEnvioParaCliente(
    adminService,
    partUser.client,
    partUser.id,
    'F07 Borde 0 Centavos'
  );
  await adminService.rpc('procesar_pago_mercadopago', {
    p_envio_id: envZeroCom.envioId,
    p_mp_payment_id: `mp-f07-zero-${ts}`,
    p_mp_preference_id: `pref-f07-zero-${ts}`,
    p_estado: 'approved',
    p_estado_detalle: 'accredited',
    p_monto_centavos: envZeroCom.precioCentavos,
  });
  psql(`
    UPDATE public.envios
    SET estado = 'entregado',
        motociclista_id = '${motoUser.id}',
        comision_centavos = 0,
        ganancia_motociclista_centavos = precio_centavos,
        finalizado_en = now()
    WHERE id = '${envZeroCom.envioId}';
  `);
  const { data: liqZero, error: liqZeroErr } = await adminService.rpc('liquidar_envio', {
    p_envio_id: envZeroCom.envioId,
  });
  assert.ifError(liqZeroErr);
  assert.equal(liqZero.ok, true);
  assert.equal(liqZero.data.movimientos_insertados, 1, 'Debe omitir comision=0 e insertar solo ganancia');

  // VER-F07-13: comision = 0 con comUser debe insertar 2 asientos (ganancia_motociclista + cargo_cuenta_corriente) omitiendo comision
  const envZeroComComercio = await crearEnvioParaCliente(
    adminService,
    comUser.client,
    comUser.id,
    'F07 Borde 0 Centavos Comercio'
  );
  psql(`
    UPDATE public.envios
    SET estado = 'entregado',
        motociclista_id = '${motoUser.id}',
        comision_centavos = 0,
        ganancia_motociclista_centavos = precio_centavos,
        finalizado_en = now()
    WHERE id = '${envZeroComComercio.envioId}';
  `);
  const { data: liqZeroCom, error: liqZeroComErr } = await adminService.rpc('liquidar_envio', {
    p_envio_id: envZeroComComercio.envioId,
  });
  assert.ifError(liqZeroComErr);
  assert.equal(liqZeroCom.ok, true);
  assert.equal(
    liqZeroCom.data.movimientos_insertados,
    2,
    'Comercio con comision=0 debe insertar 2 asientos (ganancia + cargo_cuenta_corriente)'
  );
  const { data: movsZeroCom } = await adminService
    .from('movimientos')
    .select('*')
    .eq('envio_id', envZeroComComercio.envioId);
  assert.equal(movsZeroCom?.length, 2);
  assert.ok(movsZeroCom!.some((m) => m.tipo === 'ganancia_motociclista' && m.sentido === 'haber'));
  assert.ok(movsZeroCom!.some((m) => m.tipo === 'cargo_cuenta_corriente' && m.sentido === 'debe'));
  assert.ok(!movsZeroCom!.some((m) => m.tipo === 'comision'), 'No debe insertar comision=0');

  console.log('2. AC-002: Bordes UTC vs America/Argentina/Buenos_Aires, ajuste, liquidaciones y GiST...');

  // Usuario dedicado para bordes temporales exactos en BA
  const bordeCom = await crearUsuarioAutenticado(adminService, `f07-borde-com-${ts}@motomandado.test`);
  const bordeMoto = await crearUsuarioAutenticado(adminService, `f07-borde-moto-${ts}@motomandado.test`);
  await bordeCom.client.rpc('registrar_comercio', {
    p_nombre: 'Borde Com',
    p_telefono: '3757400010',
    p_nombre_comercio: 'Borde Kiosco',
    p_direccion: ORIGEN.direccion,
    p_cuit: '20987654321',
    p_condicion_iva: 'Monotributo',
  });
  // F-17 (P-03): habilitar CC para fixture F-07.
  await adminService
    .from('comercios')
    .update({ cuenta_corriente_estado: 'habilitada' })
    .eq('perfil_id', bordeCom.id);
  await bordeMoto.client.rpc('registrar_motociclista', {
    p_nombre: 'Borde Moto',
    p_telefono: '3757400011',
    p_dni_numero: '31222333',
    p_dni_foto_path: `${bordeMoto.id}/dni.png`,
    p_cvu_cbu: '0000003100000000000002',
  });

  // Crear envío sintético finalizado para referenciar en movimientos de borde
  const envBorde = await crearEnvioParaCliente(
    adminService,
    bordeCom.client,
    bordeCom.id,
    'Envío Borde BA'
  );

  // Ajuste sin nota debe fallar por movimientos_coherencia_tipo
  const { error: ajusteSinNotaErr } = await adminService.from('movimientos').insert({
    perfil_id: bordeCom.id,
    tipo: 'ajuste',
    sentido: 'haber',
    monto_centavos: 1000,
    nota: '   ',
  });
  assert.ok(ajusteSinNotaErr, 'ajuste sin nota debe ser rechazado');

  // Insertar movimientos en bordes UTC vs BA:
  // 2026-10-01T02:30:00Z = 2026-09-30 23:30 ART (Septiembre, miércoles)
  // 2026-10-05T02:30:00Z = 2026-10-04 23:30 ART (Octubre, domingo -> semana 2026-09-28..2026-10-04)
  // 2026-10-05T03:30:00Z = 2026-10-05 00:30 ART (Octubre, lunes -> semana 2026-10-05..2026-10-11)
  const { error: movBordeErr } = await adminService.from('movimientos').insert([
    {
      envio_id: envBorde.envioId,
      perfil_id: bordeCom.id,
      tipo: 'cargo_cuenta_corriente',
      sentido: 'debe',
      monto_centavos: 250000,
      creado_en: '2026-10-01T02:30:00Z',
    },
    {
      perfil_id: bordeCom.id,
      tipo: 'ajuste',
      sentido: 'haber',
      monto_centavos: 50000,
      nota: 'Bonificación septiembre',
      creado_en: '2026-10-01T02:45:00Z',
    },
    {
      envio_id: envBorde.envioId,
      perfil_id: bordeMoto.id,
      tipo: 'ganancia_motociclista',
      sentido: 'haber',
      monto_centavos: 200000,
      creado_en: '2026-10-05T02:30:00Z',
    },
    {
      perfil_id: bordeMoto.id,
      tipo: 'ajuste',
      sentido: 'haber',
      monto_centavos: 30000,
      nota: 'Bono puntualidad',
      creado_en: '2026-10-05T03:30:00Z',
    },
  ]);
  assert.ifError(movBordeErr);

  // Validación de período abierto en liquidaciones debe ser rechazada
  const { error: liqAbiertaMotoErr } = await adminService.from('liquidaciones').insert({
    perfil_id: bordeMoto.id,
    tipo: 'motociclista',
    periodo: '[2026-09-28,2026-10-05)',
    monto_centavos: 200000,
    transferido_en: '2026-10-05T02:59:59Z', // 23:59:59 ART del 2026-10-04 (período aún abierto)
  });
  assert.ok(liqAbiertaMotoErr, 'transferido_en antes del cierre BA debe ser rechazado');

  const { error: liqAbiertaComErr } = await adminService.from('liquidaciones').insert({
    perfil_id: bordeCom.id,
    tipo: 'comercio',
    periodo: '[2026-09-01,2026-10-01)',
    monto_centavos: 200000,
    facturado_en: '2026-10-01T02:00:00Z', // 23:00 ART del 2026-09-30 (período aún abierto)
  });
  assert.ok(liqAbiertaComErr, 'facturado_en antes del cierre BA debe ser rechazado');

  // Insertar liquidaciones válidas en períodos cerrados
  const { error: liqComOkErr } = await adminService.from('liquidaciones').insert({
    perfil_id: bordeCom.id,
    tipo: 'comercio',
    periodo: '[2026-09-01,2026-10-01)',
    monto_centavos: 200000,
    facturado_en: '2026-10-01T03:00:00Z',
    referencia: 'FAC-2026-09',
  });
  assert.ifError(liqComOkErr);

  const { error: liqMotoOkErr } = await adminService.from('liquidaciones').insert({
    perfil_id: bordeMoto.id,
    tipo: 'motociclista',
    periodo: '[2026-09-28,2026-10-05)',
    monto_centavos: 200000,
    transferido_en: '2026-10-05T03:00:00Z',
    referencia: 'TRF-2026-W40',
  });
  assert.ifError(liqMotoOkErr);

  // Superposición GiST debe ser rechazada
  const { error: gistOverlapErr } = await adminService.from('liquidaciones').insert({
    perfil_id: bordeMoto.id,
    tipo: 'motociclista',
    periodo: '[2026-10-04,2026-10-11)',
    monto_centavos: 10000,
    transferido_en: '2026-10-11T03:00:00Z',
  });
  assert.ok(gistOverlapErr, 'Períodos superpuestos deben ser rechazados por EXCLUDE USING gist');

  // Verificar obtener_gasto_mensual_comercio
  const { data: gastoRes, error: gastoErr } = await bordeCom.client.rpc('obtener_gasto_mensual_comercio');
  assert.ifError(gastoErr);
  assert.equal(gastoRes.ok, true);
  const sepMes = (gastoRes.data.meses as Array<Record<string, unknown>>).find(
    (m) => m.mes_inicio === '2026-09-01'
  );
  assert.ok(sepMes, 'El movimiento de 2026-10-01T02:30:00Z debe caer en 2026-09-01 en hora BA');
  assert.equal(sepMes!.total_centavos, 200000, '250000 debe - 50000 haber = 200000');
  assert.equal(sepMes!.estado, 'facturado');

  // Verificar obtener_ganancias_motociclista
  const { data: ganRes, error: ganErr } = await bordeMoto.client.rpc(
    'obtener_ganancias_motociclista',
    { p_limite_viajes: 50, p_offset_viajes: 0 }
  );
  assert.ifError(ganErr);
  assert.equal(ganRes.ok, true);
  assert.equal(ganRes.data.transferido_centavos, 200000);
  assert.equal(ganRes.data.pendiente_centavos, 30000);
  const dias = ganRes.data.por_dia as Array<Record<string, unknown>>;
  assert.ok(dias.some((d) => d.fecha === '2026-10-04' && d.total_centavos === 200000 && d.transferido_centavos === 200000));
  assert.ok(dias.some((d) => d.fecha === '2026-10-05' && d.total_centavos === 30000 && d.pendiente_centavos === 30000));
  const semanas = ganRes.data.por_semana as Array<Record<string, unknown>>;
  assert.ok(
    semanas.some(
      (s) =>
        s.semana_inicio === '2026-09-28' &&
        s.total_centavos === 200000 &&
        s.transferido_centavos === 200000
    ),
    '2026-10-05T02:30Z (domingo 23:30 BA) debe caer en semana_inicio 2026-09-28'
  );
  assert.ok(
    semanas.some(
      (s) =>
        s.semana_inicio === '2026-10-05' &&
        s.total_centavos === 30000 &&
        s.pendiente_centavos === 30000
    ),
    '2026-10-05T03:30Z (lunes 00:30 BA) debe caer en semana_inicio 2026-10-05'
  );
  assert.equal(
    ganRes.data.total_viajes,
    1,
    'VER-F07-13: total_viajes debe excluir filas ajuste para alinear con viajes'
  );

  console.log('3. AC-003..AC-007: Historial, Comprobante, Gasto/Ganancias por rol y cero PII...');

  // Historial Particular: oculta pendiente_pago y cancelado con buscando_desde IS NULL
  const { data: histPart, error: histPartErr } = await partUser.client.rpc(
    'obtener_historial_cliente',
    { p_limite: 50, p_offset: 0 }
  );
  assert.ifError(histPartErr);
  assert.equal(histPart.ok, true);
  const partItems = histPart.data.items as Array<Record<string, unknown>>;
  assert.ok(!partItems.some((i) => i.id === envPartPend.envioId), 'No debe mostrar pendiente_pago');
  assert.ok(!partItems.some((i) => i.id === envPartCancPend.envioId), 'No debe mostrar cancelado sin buscando_desde');
  assert.ok(partItems.some((i) => i.id === envPartEnt.envioId && i.tiene_comprobante === true));
  assert.ok(partItems.some((i) => i.id === envPartCancAcp.envioId && i.tiene_comprobante === true));

  // Cero PII en historial
  for (const item of partItems) {
    assert.equal('pin_visible' in item, false);
    assert.equal('destinatario_telefono' in item, false);
    assert.equal('motociclista_telefono' in item, false);
    assert.equal('motociclista_id' in item, false);
    assert.equal('comision_centavos' in item, false);
    assert.equal('ganancia_motociclista_centavos' in item, false);
  }

  // Comprobante Comercio entregado
  const { data: compCom, error: compComErr } = await comUser.client.rpc('obtener_comprobante_envio', {
    p_envio_id: envComEnt.envioId,
  });
  assert.ifError(compComErr);
  assert.equal(compCom.ok, true);
  assert.match(compCom.data.leyenda, /Comprobante no fiscal/);
  // F-14 AC-001 + F-12 AC-008: prefijo de la marca, código de la ciudad (IGU) y 8 caracteres del id.
  assert.equal(
    compCom.data.numero_comprobante,
    'ME-IGU-' + envComEnt.envioId.replace(/-/g, '').slice(0, 8).toUpperCase()
  );
  assert.equal(compCom.data.comercio.cuit, '20123456789');
  assert.equal(compCom.data.importe_total_centavos, envComEnt.precioCentavos);
  assert.equal('pin_visible' in compCom.data, false);
  assert.equal('destinatario_telefono' in compCom.data, false);
  assert.equal('motociclista_telefono' in compCom.data, false);
  assert.equal('comision_centavos' in compCom.data, false);

  // Comprobante cancelado sin cargo -> COMPROBANTE_NO_DISPONIBLE
  const { data: compSinCargo } = await comUser.client.rpc('obtener_comprobante_envio', {
    p_envio_id: envComCancBusc.envioId,
  });
  assert.equal(compSinCargo.ok, false);
  assert.equal(compSinCargo.error.code, 'COMPROBANTE_NO_DISPONIBLE');

  // Comprobante ajeno -> ENVIO_NO_ENCONTRADO (sin oracle)
  const { data: compAjeno } = await partUser.client.rpc('obtener_comprobante_envio', {
    p_envio_id: envComEnt.envioId,
  });
  assert.equal(compAjeno.ok, false);
  assert.equal(compAjeno.error.code, 'ENVIO_NO_ENCONTRADO');

  // Restricción de rol en obtener_gasto_mensual_comercio y obtener_ganancias_motociclista
  const { data: gastoPart } = await partUser.client.rpc('obtener_gasto_mensual_comercio');
  assert.equal(gastoPart.ok, false);
  assert.equal(gastoPart.error.code, 'NO_AUTORIZADO');

  const { data: ganCom } = await comUser.client.rpc('obtener_ganancias_motociclista');
  assert.equal(ganCom.ok, false);
  assert.equal(ganCom.error.code, 'NO_AUTORIZADO');

  // Cero PII en viajes de obtener_ganancias_motociclista
  const { data: ganMoto1 } = await motoUser.client.rpc('obtener_ganancias_motociclista');
  assert.equal(ganMoto1.ok, true);
  for (const v of ganMoto1.data.viajes as Array<Record<string, unknown>>) {
    assert.equal('cliente_telefono' in v, false);
    assert.equal('destinatario_telefono' in v, false);
    assert.equal('pin_visible' in v, false);
    assert.equal('comision_centavos' in v, false);
    assert.equal('dni_numero' in v, false);
    assert.equal('cvu_cbu' in v, false);
  }

  // Desactivar disponibilidad de motos sintéticas para no interferir con otras suites (f03-rpc)
  await motoUser.client.rpc('actualizar_disponibilidad_y_ubicacion', {
    p_disponible: false,
    p_lat: PUNTO_MOTO.lat,
    p_lng: PUNTO_MOTO.lng,
    p_rumbo: 90,
  });

  console.log('OK: Todas las aserciones de tests/f07-liquidacion.test.ts pasaron.');
}

run().catch((err) => {
  console.error('FALLO en tests/f07-liquidacion.test.ts:', err);
  process.exit(1);
});
