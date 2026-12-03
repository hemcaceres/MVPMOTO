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

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

async function signInAs(email: string, password = TEST_PASSWORD): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL!, PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return client;
}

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
  const client = await signInAs(email);
  return { id, client };
}

async function crearEnvio(
  adminService: SupabaseClient,
  cliente: SupabaseClient,
  clienteId: string,
  descripcion: string
): Promise<{
  envioId: string;
  estado: string;
  precioCentavos: number;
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
    p_destinatario_nombre: 'Destinatario F08',
    p_destinatario_telefono: '3757400088',
  });
  assert.ifError(envErr);
  assert.equal(env.ok, true);

  return {
    envioId: env.data.envio_id as string,
    estado: env.data.estado as string,
    precioCentavos: Number(cot.data.precio_centavos),
    cargoCancelacionCentavos: Number(cot.data.cargo_cancelacion_centavos),
  };
}

async function aprobarPagoParticular(
  adminService: SupabaseClient,
  envioId: string,
  montoCentavos: number,
  paymentId: string
): Promise<string> {
  const { data, error } = await adminService.rpc('procesar_pago_mercadopago', {
    p_envio_id: envioId,
    p_mp_payment_id: paymentId,
    p_mp_preference_id: `pref-${paymentId}`,
    p_estado: 'approved',
    p_estado_detalle: 'accredited',
    p_monto_centavos: montoCentavos,
    p_moneda: 'ARS',
    p_payload_resumen: { source: 'test-f08' },
  });
  assert.ifError(error);
  assert.equal(data.ok, true);
  return data.data.pago_id as string;
}

async function aceptarEnvioPorMoto(
  motoClient: SupabaseClient,
  motoId: string,
  envioId: string
): Promise<void> {
  await motoClient.rpc('actualizar_disponibilidad_y_ubicacion', {
    p_disponible: true,
    p_lat: PUNTO_MOTO.lat,
    p_lng: PUNTO_MOTO.lng,
    p_rumbo: 90,
  });
  const { data: ofertas, error: ofErr } = await motoClient.rpc('obtener_ofertas_cercanas');
  assert.ifError(ofErr);
  assert.ok(Array.isArray(ofertas), `obtener_ofertas_cercanas debe devolver array para ${motoId}`);
  const { data: acp, error: acpErr } = await motoClient.rpc('aceptar_envio', {
    p_envio_id: envioId,
  });
  assert.ifError(acpErr);
  assert.equal(acp.ok, true);
}

async function run() {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const admin = await signInAs('admin@motomandado.test');

  const ts = Date.now();
  const comUser = await crearUsuarioAutenticado(adminService, `f08-com-${ts}@motomandado.test`);
  const partUser = await crearUsuarioAutenticado(adminService, `f08-part-${ts}@motomandado.test`);
  const moto1User = await crearUsuarioAutenticado(adminService, `f08-moto1-${ts}@motomandado.test`);
  const moto2User = await crearUsuarioAutenticado(adminService, `f08-moto2-${ts}@motomandado.test`);

  assert.equal(
    (
      await comUser.client.rpc('registrar_comercio', {
        p_nombre: 'Comercio F08',
        p_telefono: '3757410001',
        p_nombre_comercio: 'Farmacia F08',
        p_direccion: ORIGEN.direccion,
        p_cuit: '20123456789',
        p_condicion_iva: 'Responsable Inscripto',
      })
    ).data.ok,
    true
  );

  assert.equal(
    (
      await partUser.client.rpc('registrar_particular', {
        p_nombre: 'Particular F08',
        p_telefono: '3757410002',
      })
    ).data.ok,
    true
  );

  for (const [label, u] of [
    ['moto1', moto1User],
    ['moto2', moto2User],
  ] as const) {
    const dniPath = `${u.id}/dni-frente.png`;
    const { error: upErr } = await u.client.storage
      .from('dni-documentos')
      .upload(dniPath, TINY_PNG, { contentType: 'image/png', upsert: false });
    assert.ifError(upErr);

    assert.equal(
      (
        await u.client.rpc('registrar_motociclista', {
          p_nombre: `Moto ${label} F08`,
          p_telefono: '3757410003',
          p_dni_numero: '31222333',
          p_dni_foto_path: dniPath,
          p_cvu_cbu: '0000003100000000000008',
        })
      ).data.ok,
      true
    );
  }

  console.log('1. AC-001: Resumen operativo y control de rol...');
  const { data: resAdmin, error: resErr } = await admin.rpc('admin_obtener_resumen_operativo');
  assert.ifError(resErr);
  assert.equal(resAdmin.ok, true);
  assert.equal(typeof resAdmin.data.envios_activos, 'number');

  for (const [label, client] of [
    ['comercio', comUser.client],
    ['particular', partUser.client],
    ['moto1', moto1User.client],
  ] as const) {
    const { data: resNoAdmin } = await client.rpc('admin_obtener_resumen_operativo');
    assert.equal(resNoAdmin.ok, false, `${label} no debe acceder a resumen admin`);
    assert.equal(resNoAdmin.error.code, 'NO_AUTORIZADO');
  }

  console.log('2. AC-002: Listado de envíos sin teléfonos, detalle con teléfonos y auditoría...');
  const envComReasignar = await crearEnvio(adminService, comUser.client, comUser.id, 'Paquete Reasignar');
  await aceptarEnvioPorMoto(moto1User.client, moto1User.id, envComReasignar.envioId);

  const { data: listEnv, error: listEnvErr } = await admin.rpc('admin_listar_envios', {
    p_busqueda: 'Paquete Reasignar',
  });
  assert.ifError(listEnvErr);
  assert.equal(listEnv.ok, true, JSON.stringify(listEnv));
  assert.ok(listEnv.data.items.length >= 1);
  const listItem = listEnv.data.items[0] as Record<string, unknown>;
  assert.equal('destinatario_telefono' in listItem, false, 'Listado no debe exponer teléfonos');
  assert.equal('cliente_telefono' in listItem, false);
  assert.equal('motociclista_telefono' in listItem, false);

  const { data: detEnv } = await admin.rpc('admin_obtener_detalle_envio', {
    p_envio_id: envComReasignar.envioId,
  });
  assert.equal(detEnv.ok, true);
  assert.equal(detEnv.data.envio.destinatario_telefono, '3757400088');
  assert.equal(detEnv.data.envio.cliente_telefono, '3757410001');
  assert.equal(detEnv.data.envio.motociclista_telefono, '3757410003');
  assert.equal('pin_visible' in detEnv.data.pin_estado, false);
  assert.equal('pin_hash' in detEnv.data.pin_estado, false);

  // SELECT directo de destinatario_telefono por admin sigue bloqueado (0015)
  const { error: directTelErr } = await admin
    .from('envios')
    .select('destinatario_telefono')
    .eq('id', envComReasignar.envioId);
  assert.ok(directTelErr, 'Admin no debe poder hacer SELECT directo de destinatario_telefono');

  // Auditoría de lectura sensible sin PII
  const { data: auditReadEnv } = await admin
    .from('admin_auditoria')
    .select('accion, entidad_id, detalle')
    .eq('accion', 'leer_detalle_envio')
    .eq('entidad_id', envComReasignar.envioId);
  assert.ok((auditReadEnv?.length ?? 0) >= 1, 'Debe registrar lectura de detalle de envío');
  const detJson = JSON.stringify(auditReadEnv![0].detalle);
  assert.equal(detJson.includes('3757400088'), false, 'Auditoría no debe contener PII');

  console.log('3. AC-003: forzar_estado_admin (matriz, motivo, liquidación, reembolsos y coherencia F-07)...');
  // Sin motivo -> MOTIVO_OBLIGATORIO
  const { data: sinMotivo } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envComReasignar.envioId,
    p_estado_destino: 'buscando',
    p_motivo: '   ',
    p_liquidar: false,
    p_reembolsar: false,
  });
  assert.equal(sinMotivo.ok, false);
  assert.equal(sinMotivo.error.code, 'MOTIVO_OBLIGATORIO');

  // aceptado -> buscando con p_liquidar=true rechazado
  const { data: busqLiq } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envComReasignar.envioId,
    p_estado_destino: 'buscando',
    p_motivo: 'Reasignar prueba',
    p_liquidar: true,
    p_reembolsar: false,
  });
  assert.equal(busqLiq.ok, false);
  assert.equal(busqLiq.error.code, 'LIQUIDACION_NO_APLICABLE');

  // aceptado -> buscando válido: libera moto1, no suma cancelación de motociclista
  const { data: busqOk } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envComReasignar.envioId,
    p_estado_destino: 'buscando',
    p_motivo: 'Moto sin señal',
    p_liquidar: false,
    p_reembolsar: false,
  });
  assert.equal(busqOk.ok, true);
  assert.equal(busqOk.data.estado_nuevo, 'buscando');

  // moto1 tiene 0 cancelaciones propias
  const { data: moto1Det } = await admin.rpc('admin_obtener_motociclista_detalle', {
    p_perfil_id: moto1User.id,
  });
  assert.equal(moto1Det.ok, true);
  assert.equal(moto1Det.data.cancelaciones_recientes, 0);

  // moto2 acepta envComReasignar y admin fuerza aceptado -> entregado con p_liquidar = true
  await aceptarEnvioPorMoto(moto2User.client, moto2User.id, envComReasignar.envioId);
  const { data: entOk } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envComReasignar.envioId,
    p_estado_destino: 'entregado',
    p_motivo: 'Confirmado por comercio',
    p_liquidar: true,
    p_reembolsar: false,
  });
  assert.equal(entOk.ok, true);

  // Ya finalizado -> ENVIO_YA_FINALIZADO
  const { data: yaFin } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envComReasignar.envioId,
    p_estado_destino: 'cancelado',
    p_motivo: 'Intento post cierre',
    p_liquidar: false,
    p_reembolsar: false,
  });
  assert.equal(yaFin.ok, false);
  assert.equal(yaFin.error.code, 'ENVIO_YA_FINALIZADO');

  // Comercio aceptado -> entregado con p_liquidar = false: sin cargo ni comprobante (VER-F08-03)
  const envComSinLiq = await crearEnvio(adminService, comUser.client, comUser.id, 'Comercio Sin Liq');
  await aceptarEnvioPorMoto(moto1User.client, moto1User.id, envComSinLiq.envioId);
  assert.equal(
    (
      await admin.rpc('forzar_estado_admin', {
        p_envio_id: envComSinLiq.envioId,
        p_estado_destino: 'entregado',
        p_motivo: 'Bonificado admin',
        p_liquidar: false,
        p_reembolsar: false,
      })
    ).data.ok,
    true
  );
  const { data: compComSinLiq } = await comUser.client.rpc('obtener_comprobante_envio', {
    p_envio_id: envComSinLiq.envioId,
  });
  assert.equal(compComSinLiq.ok, false);
  assert.equal(compComSinLiq.error.code, 'COMPROBANTE_NO_DISPONIBLE');

  // Particular retirado -> cancelado: rechaza p_liquidar=true; permite p_liquidar=false, p_reembolsar=true (total)
  const envPartRet = await crearEnvio(adminService, partUser.client, partUser.id, 'Part Retirado');
  await aprobarPagoParticular(adminService, envPartRet.envioId, envPartRet.precioCentavos, `mp-ret-${ts}`);
  await aceptarEnvioPorMoto(moto1User.client, moto1User.id, envPartRet.envioId);
  assert.equal((await moto1User.client.rpc('retirar_envio', { p_envio_id: envPartRet.envioId })).data.ok, true);

  const { data: retLiqRech } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envPartRet.envioId,
    p_estado_destino: 'cancelado',
    p_motivo: 'Intento liquidar retirado',
    p_liquidar: true,
    p_reembolsar: false,
  });
  assert.equal(retLiqRech.ok, false);
  assert.equal(retLiqRech.error.code, 'LIQUIDACION_NO_APLICABLE');

  const { data: retCancOk } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envPartRet.envioId,
    p_estado_destino: 'cancelado',
    p_motivo: 'Siniestro paquete',
    p_liquidar: false,
    p_reembolsar: true,
  });
  assert.equal(retCancOk.ok, true);
  assert.equal(retCancOk.data.monto_reembolso_centavos, envPartRet.precioCentavos);

  // Particular aceptado -> cancelado con p_liquidar=true, p_reembolsar=true (parcial = precio - cargo)
  const envPartParc = await crearEnvio(adminService, partUser.client, partUser.id, 'Part Parcial');
  await aprobarPagoParticular(adminService, envPartParc.envioId, envPartParc.precioCentavos, `mp-parc-${ts}`);
  await aceptarEnvioPorMoto(moto1User.client, moto1User.id, envPartParc.envioId);
  const { data: parcOk } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envPartParc.envioId,
    p_estado_destino: 'cancelado',
    p_motivo: 'Cancelación parcial admin',
    p_liquidar: true,
    p_reembolsar: true,
  });
  assert.equal(parcOk.ok, true);
  assert.equal(
    parcOk.data.monto_reembolso_centavos,
    envPartParc.precioCentavos - envPartParc.cargoCancelacionCentavos
  );

  // Particular aceptado -> cancelado con p_liquidar=false, p_reembolsar=false -> sin cargo ni comprobante (VER-F08-03)
  const envPartPerdonado = await crearEnvio(adminService, partUser.client, partUser.id, 'Part Perdonado');
  await aprobarPagoParticular(adminService, envPartPerdonado.envioId, envPartPerdonado.precioCentavos, `mp-perd-${ts}`);
  await aceptarEnvioPorMoto(moto1User.client, moto1User.id, envPartPerdonado.envioId);
  assert.equal(
    (
      await admin.rpc('forzar_estado_admin', {
        p_envio_id: envPartPerdonado.envioId,
        p_estado_destino: 'cancelado',
        p_motivo: 'Perdonar cargo',
        p_liquidar: false,
        p_reembolsar: false,
      })
    ).data.ok,
    true
  );
  const { data: compPerd } = await partUser.client.rpc('obtener_comprobante_envio', {
    p_envio_id: envPartPerdonado.envioId,
  });
  assert.equal(compPerd.ok, false);
  assert.equal(compPerd.error.code, 'COMPROBANTE_NO_DISPONIBLE');

  // Particular retirado -> entregado con p_liquidar = false: conserva comprobante por pago aprobado (VER-F08-03)
  const envPartEntSinLiq = await crearEnvio(adminService, partUser.client, partUser.id, 'Part Entregado Sin Liq');
  await aprobarPagoParticular(adminService, envPartEntSinLiq.envioId, envPartEntSinLiq.precioCentavos, `mp-esl-${ts}`);
  await aceptarEnvioPorMoto(moto1User.client, moto1User.id, envPartEntSinLiq.envioId);
  assert.equal((await moto1User.client.rpc('retirar_envio', { p_envio_id: envPartEntSinLiq.envioId })).data.ok, true);
  assert.equal(
    (
      await admin.rpc('forzar_estado_admin', {
        p_envio_id: envPartEntSinLiq.envioId,
        p_estado_destino: 'entregado',
        p_motivo: 'Entregado sin liquidar',
        p_liquidar: false,
        p_reembolsar: false,
      })
    ).data.ok,
    true
  );
  const { data: compPartEnt } = await partUser.client.rpc('obtener_comprobante_envio', {
    p_envio_id: envPartEntSinLiq.envioId,
  });
  assert.equal(compPartEnt.ok, true, 'Particular pagado entregado conserva comprobante con p_liquidar=false');

  // REEMBOLSO_SIN_MONTO cuando precio == cargo_cancelacion
  const envSinMonto = await crearEnvio(adminService, partUser.client, partUser.id, 'Part Sin Monto');
  await aprobarPagoParticular(adminService, envSinMonto.envioId, envSinMonto.precioCentavos, `mp-zero-${ts}`);
  await aceptarEnvioPorMoto(moto1User.client, moto1User.id, envSinMonto.envioId);
  psql(`UPDATE public.envios SET recargo_centavos = 0, precio_centavos = precio_base_centavos, cargo_cancelacion_centavos = precio_base_centavos WHERE id = '${envSinMonto.envioId}';`);
  const { data: errSinMonto } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envSinMonto.envioId,
    p_estado_destino: 'cancelado',
    p_motivo: 'Cargo igual al precio',
    p_liquidar: true,
    p_reembolsar: true,
  });
  assert.equal(errSinMonto.ok, false);
  assert.equal(errSinMonto.error.code, 'REEMBOLSO_SIN_MONTO');
  // Liberar moto1 cerrando envSinMonto sin reembolso
  assert.equal(
    (
      await admin.rpc('forzar_estado_admin', {
        p_envio_id: envSinMonto.envioId,
        p_estado_destino: 'cancelado',
        p_motivo: 'Cerrar envío de prueba sin reembolso',
        p_liquidar: false,
        p_reembolsar: false,
      })
    ).data.ok,
    true
  );

  // REEMBOLSO_YA_EXISTENTE cuando ya existe un reembolso previo 'rechazado'
  const envRechPrev = await crearEnvio(adminService, partUser.client, partUser.id, 'Part Reembolso Rechazado');
  const pagoRechId = await aprobarPagoParticular(
    adminService,
    envRechPrev.envioId,
    envRechPrev.precioCentavos,
    `mp-rech-${ts}`
  );
  psql(
    `INSERT INTO public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
     VALUES ('${envRechPrev.envioId}', '${pagoRechId}', 'cancelacion_buscando', ${envRechPrev.precioCentavos}, 'rechazado', 'reembolso:${pagoRechId}:prev');`
  );
  const { data: errYaExiste } = await admin.rpc('forzar_estado_admin', {
    p_envio_id: envRechPrev.envioId,
    p_estado_destino: 'cancelado',
    p_motivo: 'Intento duplicar reembolso',
    p_liquidar: false,
    p_reembolsar: true,
  });
  assert.equal(errYaExiste.ok, false);
  assert.equal(errYaExiste.error.code, 'REEMBOLSO_YA_EXISTENTE');

  console.log('4. AC-004: Motociclistas, lectura DNI auditada, signed URL y suspensiones...');
  const { data: regDni } = await admin.rpc('admin_registrar_lectura_dni', {
    p_perfil_id: moto1User.id,
  });
  assert.equal(regDni.ok, true);
  const { data: signedDni, error: signedDniErr } = await admin.storage
    .from('dni-documentos')
    .createSignedUrl(regDni.data.dni_foto_path, 60);
  assert.ifError(signedDniErr);
  assert.ok(signedDni?.signedUrl);

  // Suspender con envío activo alerta sin alterar el envío
  const envActivoMoto = await crearEnvio(adminService, comUser.client, comUser.id, 'Envio Activo Moto');
  await aceptarEnvioPorMoto(moto1User.client, moto1User.id, envActivoMoto.envioId);
  psql(
    `UPDATE public.motociclistas SET suspendido_hasta = now() + interval '24 hours' WHERE perfil_id = '${moto1User.id}';`
  );

  const { data: suspRes } = await admin.rpc('admin_actualizar_suspension_motociclista', {
    p_perfil_id: moto1User.id,
    p_suspendido_admin: true,
    p_levantar_suspension_temporal: false,
    p_motivo: 'Revisión documentación',
  });
  assert.equal(suspRes.ok, true);
  assert.equal(suspRes.data.suspendido_admin, true);
  assert.equal(suspRes.data.tiene_envio_activo, true);
  assert.equal(suspRes.data.envio_activo_id, envActivoMoto.envioId);

  const { data: reactRes } = await admin.rpc('admin_actualizar_suspension_motociclista', {
    p_perfil_id: moto1User.id,
    p_suspendido_admin: false,
    p_levantar_suspension_temporal: true,
    p_motivo: 'Documentación validada',
  });
  assert.equal(reactRes.ok, true);
  assert.equal(reactRes.data.suspendido_admin, false);
  assert.equal(reactRes.data.suspendido_hasta, null);
  assert.ok(reactRes.data.ultima_suspension_fin);

  console.log('5. AC-005 & AC-006: Liquidaciones cerradas, cuentas corrientes y ajustes...');
  // Insertar movimientos en semana/mes cerrado anterior
  psql(
    `INSERT INTO public.movimientos (perfil_id, tipo, sentido, monto_centavos, nota, creado_en)
     VALUES
       ('${moto2User.id}', 'ajuste', 'haber', 50000, 'Bono semana cerrada', '2026-10-07T15:00:00-03:00'),
       ('${comUser.id}', 'ajuste', 'debe', 80000, 'Cargo mes cerrado', '2026-10-07T15:00:00-03:00');`
  );

  const { data: liqMotoOk } = await admin.rpc('admin_marcar_liquidacion_motociclista_transferida', {
    p_perfil_id: moto2User.id,
    p_periodo_desde: '2026-10-05',
    p_periodo_hasta: '2026-10-12',
    p_referencia: 'TRF-001',
    p_nota: 'Transferencia semana 41',
  });
  assert.equal(liqMotoOk.ok, true);
  assert.equal(liqMotoOk.data.monto_centavos, 50000);

  // Superposición GiST
  const { data: liqSuperpuesta } = await admin.rpc('admin_marcar_liquidacion_motociclista_transferida', {
    p_perfil_id: moto2User.id,
    p_periodo_desde: '2026-10-06',
    p_periodo_hasta: '2026-10-13',
    p_referencia: 'TRF-002',
    p_nota: 'Superpuesta',
  });
  assert.equal(liqSuperpuesta.ok, false);
  assert.equal(liqSuperpuesta.error.code, 'PERIODO_SUPERPUESTO');

  // Comercio: pagar sin facturar rechazado
  const { data: pagarSinFact } = await admin.rpc('admin_actualizar_liquidacion_comercio', {
    p_perfil_id: comUser.id,
    p_mes_inicio: '2026-10-01',
    p_accion: 'pagar',
    p_referencia: 'PAG-001',
  });
  assert.equal(pagarSinFact.ok, false);
  assert.equal(pagarSinFact.error.code, 'REQUIERE_FACTURADO_PREVIO');

  assert.equal(
    (
      await admin.rpc('admin_actualizar_liquidacion_comercio', {
        p_perfil_id: comUser.id,
        p_mes_inicio: '2026-10-01',
        p_accion: 'facturar',
        p_referencia: 'FAC-001',
      })
    ).data.ok,
    true
  );
  assert.equal(
    (
      await admin.rpc('admin_actualizar_liquidacion_comercio', {
        p_perfil_id: comUser.id,
        p_mes_inicio: '2026-10-01',
        p_accion: 'pagar',
        p_referencia: 'PAG-001',
      })
    ).data.ok,
    true
  );

  // Ajustes manuales: rechaza particular y nota vacía; acepta comercio/moto
  const { data: ajPart } = await admin.rpc('admin_crear_ajuste_movimiento', {
    p_perfil_id: partUser.id,
    p_sentido: 'haber',
    p_monto_centavos: 1000,
    p_nota: 'Inválido',
  });
  assert.equal(ajPart.ok, false);
  assert.equal(ajPart.error.code, 'ROL_NO_ELEGIBLE');

  assert.equal(
    (
      await admin.rpc('admin_crear_ajuste_movimiento', {
        p_perfil_id: comUser.id,
        p_sentido: 'haber',
        p_monto_centavos: 12000,
        p_nota: 'Descuento comercial',
      })
    ).data.ok,
    true
  );

  console.log('6. AC-007: Reintento manual de reembolso fallido preservando idempotency_key...');
  const reembFallidoId = psql(
    `SELECT id FROM public.reembolsos WHERE envio_id = '${envPartRet.envioId}' LIMIT 1;`
  );
  const origIdemKey = psql(
    `SELECT idempotency_key FROM public.reembolsos WHERE id = '${reembFallidoId}';`
  );
  psql(
    `UPDATE public.tareas_salientes SET estado = 'fallida', ultimo_error = 'timeout' WHERE reembolso_id = '${reembFallidoId}';
     UPDATE public.reembolsos SET estado = 'fallido', error_detalle = 'timeout' WHERE id = '${reembFallidoId}';`
  );

  const { data: reintOk } = await admin.rpc('admin_reintentar_reembolso', {
    p_reembolso_id: reembFallidoId,
    p_motivo: 'Reintento tras timeout',
  });
  assert.equal(reintOk.ok, true);
  assert.equal(reintOk.data.idempotency_key, origIdemKey);

  // Rechaza reintentar 'rechazado'
  const reembRechId = psql(
    `SELECT id FROM public.reembolsos WHERE envio_id = '${envRechPrev.envioId}' LIMIT 1;`
  );
  const { data: reintRech } = await admin.rpc('admin_reintentar_reembolso', {
    p_reembolso_id: reembRechId,
    p_motivo: 'No permitido',
  });
  assert.equal(reintRech.ok, false);
  assert.equal(reintRech.error.code, 'ESTADO_INVALIDO');

  // Rechaza reintentar 'aprobado' (VER-F08-07 / AC-007)
  const reembAprobId = psql(
    `SELECT id FROM public.reembolsos WHERE envio_id = '${envPartParc.envioId}' LIMIT 1;`
  );
  psql(`UPDATE public.reembolsos SET estado = 'aprobado' WHERE id = '${reembAprobId}';`);
  const { data: reintAprob } = await admin.rpc('admin_reintentar_reembolso', {
    p_reembolso_id: reembAprobId,
    p_motivo: 'No permitido aprobado',
  });
  assert.equal(reintAprob.ok, false);
  assert.equal(reintAprob.error.code, 'ESTADO_INVALIDO');

  console.log('7. AC-008: Configuración dinámica, franjas_criticas y zona de servicio...');
  const { data: cfgOrig } = await admin.rpc('admin_obtener_config');
  assert.equal(cfgOrig.ok, true);

  // cargo > minimo rechazado
  const { data: cfgCargoMal } = await admin.rpc('admin_actualizar_config', {
    p_tarifa_por_km_centavos: cfgOrig.data.tarifa_por_km_centavos,
    p_precio_minimo_centavos: 100000,
    p_porcentaje_comision: cfgOrig.data.porcentaje_comision,
    p_recargo_franja_centavos: cfgOrig.data.recargo_franja_centavos,
    p_cargo_cancelacion_centavos: 150000,
    p_franjas_criticas: cfgOrig.data.franjas_criticas,
    p_radio_inicial_m: cfgOrig.data.radio_inicial_m,
    p_radio_paso_m: cfgOrig.data.radio_paso_m,
    p_radio_paso_minutos: cfgOrig.data.radio_paso_minutos,
    p_expiracion_buscando_minutos: cfgOrig.data.expiracion_buscando_minutos,
    p_expiracion_pendiente_pago_minutos: cfgOrig.data.expiracion_pendiente_pago_minutos,
    p_suspension_umbral_cancelaciones: cfgOrig.data.suspension_umbral_cancelaciones,
    p_suspension_ventana_dias: cfgOrig.data.suspension_ventana_dias,
    p_suspension_duracion_horas: cfgOrig.data.suspension_duracion_horas,
    p_max_intentos_pin: cfgOrig.data.max_intentos_pin,
    p_ubicacion_frescura_seg: cfgOrig.data.ubicacion_frescura_seg,
  });
  assert.equal(cfgCargoMal.ok, false);
  assert.equal(cfgCargoMal.error.code, 'CARGO_SUPERA_MINIMO');

  // franjas inválidas rechazado por trigger
  const { data: cfgFranjaMal } = await admin.rpc('admin_actualizar_config', {
    p_tarifa_por_km_centavos: cfgOrig.data.tarifa_por_km_centavos,
    p_precio_minimo_centavos: cfgOrig.data.precio_minimo_centavos,
    p_porcentaje_comision: cfgOrig.data.porcentaje_comision,
    p_recargo_franja_centavos: cfgOrig.data.recargo_franja_centavos,
    p_cargo_cancelacion_centavos: cfgOrig.data.cargo_cancelacion_centavos,
    p_franjas_criticas: [{ dias: [9], desde: '20:00', hasta: '20:00' }],
    p_radio_inicial_m: cfgOrig.data.radio_inicial_m,
    p_radio_paso_m: cfgOrig.data.radio_paso_m,
    p_radio_paso_minutos: cfgOrig.data.radio_paso_minutos,
    p_expiracion_buscando_minutos: cfgOrig.data.expiracion_buscando_minutos,
    p_expiracion_pendiente_pago_minutos: cfgOrig.data.expiracion_pendiente_pago_minutos,
    p_suspension_umbral_cancelaciones: cfgOrig.data.suspension_umbral_cancelaciones,
    p_suspension_ventana_dias: cfgOrig.data.suspension_ventana_dias,
    p_suspension_duracion_horas: cfgOrig.data.suspension_duracion_horas,
    p_max_intentos_pin: cfgOrig.data.max_intentos_pin,
    p_ubicacion_frescura_seg: cfgOrig.data.ubicacion_frescura_seg,
  });
  assert.equal(cfgFranjaMal.ok, false);
  assert.equal(cfgFranjaMal.error.code, 'FRANJAS_INVALIDAS');

  // Polígono auto-intersectado rechazado (sin ST_MakeValid silencioso)
  const { data: zonaMal } = await admin.rpc('admin_actualizar_zona_servicio', {
    p_geojson: {
      type: 'Polygon',
      coordinates: [
        [
          [-54.6, -25.58],
          [-54.53, -25.635],
          [-54.6, -25.635],
          [-54.53, -25.58],
          [-54.6, -25.58],
        ],
      ],
    },
  });
  assert.equal(zonaMal.ok, false);
  assert.equal(zonaMal.error.code, 'ZONA_INVALIDA');

  // Polígono válido (sentido horario -> normalizado a CCW)
  const { data: zonaOk } = await admin.rpc('admin_actualizar_zona_servicio', {
    p_geojson: {
      type: 'Polygon',
      coordinates: [
        [
          [-54.6, -25.58],
          [-54.53, -25.58],
          [-54.53, -25.635],
          [-54.6, -25.635],
          [-54.6, -25.58],
        ],
      ],
    },
  });
  assert.equal(zonaOk.ok, true);
  assert.ok(zonaOk.data.zona_area_km2 > 1);

  // Restaurar polígono original
  await admin.rpc('admin_actualizar_zona_servicio', {
    p_geojson: cfgOrig.data.zona_servicio_geojson,
  });

  // Coordenadas fuera de rango WGS84 (lat = 100) deben devolver ZONA_INVALIDA (no excepción SQL cruda)
  const { data: zonaWgs84Err, error: zonaWgs84RpcErr } = await admin.rpc(
    'admin_actualizar_zona_servicio',
    {
      p_geojson: {
        type: 'Polygon',
        coordinates: [
          [
            [-54.6, 100],
            [-54.55, 100],
            [-54.55, 101],
            [-54.6, 101],
            [-54.6, 100],
          ],
        ],
      },
    }
  );
  assert.equal(zonaWgs84RpcErr, null);
  assert.equal(zonaWgs84Err.ok, false);
  assert.equal(zonaWgs84Err.error.code, 'ZONA_INVALIDA');

  // admin_listar_cuentas_ajuste devuelve comercios y motociclistas ordenados por rol y nombre
  const { data: cuentasAjusteRes, error: cuentasAjusteErr } = await admin.rpc(
    'admin_listar_cuentas_ajuste'
  );
  assert.equal(cuentasAjusteErr, null);
  assert.equal(cuentasAjusteRes.ok, true);
  const cuentasAjuste = cuentasAjusteRes.data.items as Array<{
    perfil_id: string;
    nombre: string;
    rol: string;
    nombre_comercio: string | null;
    cuit: string | null;
  }>;
  assert.ok(cuentasAjuste.some((c) => c.perfil_id === comUser.id && c.rol === 'comercio'));
  assert.ok(cuentasAjuste.some((c) => c.perfil_id === moto1User.id && c.rol === 'motociclista'));
  assert.ok(!cuentasAjuste.some((c) => c.perfil_id === partUser.id));
  assert.ok(cuentasAjuste.every((c) => c.rol === 'comercio' || c.rol === 'motociclista'));

  console.log('OK: Todas las aserciones de tests/f08-admin.test.ts pasaron.');
}

run().catch((err) => {
  console.error('FALLO en tests/f08-admin.test.ts:', err);
  process.exit(1);
});
