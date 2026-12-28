import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

const SEED_IDS = {
  admin: '00000000-0000-4000-8000-000000000001',
  comercio: '00000000-0000-4000-8000-000000000002',
  particular: '00000000-0000-4000-8000-000000000003',
  moto1: '00000000-0000-4000-8000-000000000004',
  moto2: '00000000-0000-4000-8000-000000000005',
};

const TEST_PASSWORD = 'TestPassword123!';

// PNG sintético 1x1 transparente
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

async function run() {
  const anon = createClient(SUPABASE_URL!, PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const admin = await signInAs('admin@motomandado.test');
  const comercio = await signInAs('comercio@motomandado.test');
  const particular = await signInAs('particular@motomandado.test');
  const moto1 = await signInAs('moto1@motomandado.test');
  const moto2 = await signInAs('moto2@motomandado.test');

  console.log('1. Verificando tabla config y permisos de actualización...');
  const { data: cfg, error: cfgErr } = await comercio.from('config').select('radio_inicial_m').eq('id', 1).single();
  assert.ifError(cfgErr);
  assert.equal(cfg.radio_inicial_m, 2000);

  // ERR-F16-04 / REV-ERR-F16-04-O01 (0038): tarifas, comisión y costo MP no son legibles con sesión de usuario.
  const columnasTarifa = [
    'tarifa_por_km_centavos',
    'precio_minimo_centavos',
    'porcentaje_comision',
    'recargo_franja_centavos',
    'cargo_cancelacion_centavos',
  ];
  for (const [label, client] of [
    ['moto1', moto1],
    ['comercio', comercio],
    ['particular', particular],
  ] as const) {
    for (const col of [...columnasTarifa, 'costo_mp_porcentaje']) {
      const { error: e } = await client.from('config').select(col).eq('id', 1);
      assert.ok(e && (e.code === '42501' || /permission denied/i.test(e.message ?? '')), `${label}.config.select(${col}) debe fallar por permisos: ${e?.code} ${e?.message}`);
    }
    for (const col of columnasTarifa) {
      const { error: e } = await client.from('ciudades').select(col).limit(1);
      assert.ok(e && (e.code === '42501' || /permission denied/i.test(e.message ?? '')), `${label}.ciudades.select(${col}) debe fallar por permisos: ${e?.code} ${e?.message}`);
    }
    const { error: selCiudadErr } = await client.from('ciudades').select('id, codigo, nombre').limit(1);
    assert.ifError(selCiudadErr);
  }

  const { data: cfgUpdNonAdmin } = await comercio
    .from('config')
    .update({ radio_inicial_m: 9999 })
    .eq('id', 1)
    .select();
  assert.equal(cfgUpdNonAdmin?.length ?? 0, 0, 'Un comercio no debe poder actualizar config');

  console.log('2. Verificando aislamiento RLS de motociclistas_privado...');
  for (const [label, client] of [
    ['anon', anon],
    ['comercio', comercio],
    ['particular', particular],
  ] as const) {
    const { data, error } = await client.from('motociclistas_privado').select('*');
    if (!error) {
      assert.equal(data.length, 0, `${label} no debe ver filas de motociclistas_privado`);
    }
  }

  const { data: moto1Priv, error: moto1PrivErr } = await moto1
    .from('motociclistas_privado')
    .select('*');
  assert.ifError(moto1PrivErr);
  assert.equal(moto1Priv.length, 1, 'moto1 solo debe ver su propia fila privada');
  assert.equal(moto1Priv[0].perfil_id, SEED_IDS.moto1);

  const { data: moto2Check } = await moto1
    .from('motociclistas_privado')
    .select('*')
    .eq('perfil_id', SEED_IDS.moto2);
  assert.equal(moto2Check?.length ?? 0, 0, 'moto1 no debe ver datos privados de moto2');

  const { data: adminPriv, error: adminPrivErr } = await admin
    .from('motociclistas_privado')
    .select('*');
  assert.ifError(adminPrivErr);
  assert.ok(adminPriv.length >= 2, 'admin debe poder leer motociclistas_privado');

  // ERR-F01-01 (Issue #11 p.2): bloqueo de UPDATE directo en motociclistas_privado / dni_foto_path
  const originalPath = moto1Priv[0].dni_foto_path as string;
  for (const [label, client] of [
    ['moto1', moto1],
    ['anon', anon],
    ['comercio', comercio],
    ['particular', particular],
    ['admin', admin],
  ] as const) {
    const { data: updPrivData, error: updPrivErr } = await client
      .from('motociclistas_privado')
      .update({ dni_foto_path: `${SEED_IDS.moto2}/evil-${label}.png` })
      .eq('perfil_id', SEED_IDS.moto1)
      .select('dni_foto_path');
    assert.ok(
      updPrivErr || (updPrivData?.length ?? 0) === 0,
      `${label} no debe poder hacer UPDATE directo de dni_foto_path en motociclistas_privado`
    );
  }
  const { error: badPrefixErr } = await adminService
    .from('motociclistas_privado')
    .update({ dni_foto_path: `${SEED_IDS.moto2}/dni.png` })
    .eq('perfil_id', SEED_IDS.moto1);
  assert.ok(badPrefixErr, 'CHECK motociclistas_privado_dni_foto_path_formato debe rechazar prefijo ajeno');

  const { error: dotDotErr } = await adminService
    .from('motociclistas_privado')
    .update({ dni_foto_path: `${SEED_IDS.moto1}/../dni.png` })
    .eq('perfil_id', SEED_IDS.moto1);
  assert.ok(dotDotErr, 'CHECK motociclistas_privado_dni_foto_path_formato debe rechazar ..');
  const { data: moto1PrivPostUpd, error: moto1PrivPostUpdErr } = await adminService
    .from('motociclistas_privado')
    .select('dni_foto_path')
    .eq('perfil_id', SEED_IDS.moto1)
    .single();
  assert.ifError(moto1PrivPostUpdErr);
  assert.equal(
    moto1PrivPostUpd.dni_foto_path,
    originalPath,
    'dni_foto_path de moto1 debe permanecer intacto tras intentos de UPDATE directo'
  );

  console.log('3. Verificando bucket privado dni-documentos...');
  const validPath = `${SEED_IDS.moto1}/test-rls-${Date.now()}.png`;
  const { error: uploadOwnErr } = await moto1.storage
    .from('dni-documentos')
    .upload(validPath, TINY_PNG, { contentType: 'image/png', upsert: false });
  assert.ifError(uploadOwnErr);

  const { error: uploadForeignErr } = await moto1.storage
    .from('dni-documentos')
    .upload(`${SEED_IDS.moto2}/evil-${Date.now()}.png`, TINY_PNG, {
      contentType: 'image/png',
      upsert: false,
    });
  assert.ok(uploadForeignErr, 'moto1 no debe poder subir en prefijo ajeno');

  for (const [label, client] of [
    ['anon', anon],
    ['comercio', comercio],
    ['particular', particular],
    ['moto1', moto1],
    ['moto2', moto2],
  ] as const) {
    const { data: dlData, error: dlErr } = await client.storage
      .from('dni-documentos')
      .download(validPath);
    assert.ok(dlErr || !dlData, `${label} no debe poder descargar objetos de dni-documentos`);
  }

  const { data: adminDl, error: adminDlErr } = await admin.storage
    .from('dni-documentos')
    .download(validPath);
  assert.ifError(adminDlErr);
  assert.ok(adminDl, 'admin debe poder descargar objetos de dni-documentos');

  await adminService.storage.from('dni-documentos').remove([validPath]);

  console.log('4. Verificando prevención de escalada de rol a admin...');
  const { error: insertProfileErr } = await comercio
    .from('perfiles')
    .insert({ id: SEED_IDS.comercio, rol: 'admin', nombre: 'Hacker' });
  assert.ok(insertProfileErr, 'No se debe poder insertar perfiles directamente');

  for (const [label, client, uid, expectedRol] of [
    ['comercio', comercio, SEED_IDS.comercio, 'comercio'],
    ['particular', particular, SEED_IDS.particular, 'particular'],
    ['moto1', moto1, SEED_IDS.moto1, 'motociclista'],
  ] as const) {
    const { error: updErr } = await client
      .from('perfiles')
      .update({ rol: 'admin' })
      .eq('id', uid);
    assert.ok(updErr, `${label} no debe poder escalar su rol a admin`);

    const { data: checkRol, error: checkErr } = await client
      .from('perfiles')
      .select('rol')
      .eq('id', uid)
      .single();
    assert.ifError(checkErr);
    assert.equal(checkRol.rol, expectedRol, `${label} debe conservar su rol ${expectedRol}`);
  }

  console.log('5. Verificando RPCs de alta y rechazo de datos incompletos...');
  const { data: anonRpcData, error: anonRpcErr } = await anon.rpc('registrar_particular', {
    p_nombre: 'Anon',
    p_telefono: '123',
  });
  assert.ok(
    anonRpcErr || anonRpcData?.ok === false,
    'anon no debe poder registrar una cuenta via registrar_particular'
  );

  const tempEmail = `temp-moto-${Date.now()}@motomandado.test`;
  const { data: createdUser, error: createUserErr } = await adminService.auth.admin.createUser({
    email: tempEmail,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  assert.ifError(createUserErr);
  const tempUid = createdUser.user.id;

  try {
    const tempClient = await signInAs(tempEmail);
    const { data: badRes, error: badErr } = await tempClient.rpc('registrar_motociclista', {
      p_nombre: 'Moto Temp',
      p_telefono: '+5493757000099',
      p_dni_numero: '00000000',
      p_dni_foto_path: `${tempUid}/dni.png`,
      p_cvu_cbu: '123',
    });
    assert.ifError(badErr);
    assert.equal(badRes.ok, false);
    assert.equal(badRes.error.code, 'CVU_INVALIDO');

    const { data: okRes, error: okErr } = await tempClient.rpc('registrar_motociclista', {
      p_nombre: 'Moto Temp',
      p_telefono: '+5493757000099',
      p_dni_numero: '00000000',
      p_dni_foto_path: `${tempUid}/dni.png`,
      p_cvu_cbu: '0000000000000000000000',
    });
    assert.ifError(okErr);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.data.rol, 'motociclista');
    assert.equal(okRes.data.datos_privados_completos, true);
  } finally {
    await adminService.auth.admin.deleteUser(tempUid);
  }

  console.log('6. Verificando aislamiento RLS de F-02 (cotizaciones, envios, envio_pines, envio_eventos)...');
  const { data: cotF02, error: cotF02Err } = await adminService.rpc('cotizar_envio', {
    p_cliente_id: SEED_IDS.comercio,
    p_origen_direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
    p_origen_lat: -25.5991,
    p_origen_lng: -54.5735,
    p_destino_direccion: 'Av. Tres Fronteras 550, Puerto Iguazú',
    p_destino_lat: -25.5935,
    p_destino_lng: -54.5855,
    p_distancia_m: 1800,
    p_duracion_seg: 220,
    p_ruta_geojson: {
      type: 'LineString',
      coordinates: [
        [-54.5735, -25.5991],
        [-54.5855, -25.5935],
      ],
    },
  });
  assert.ifError(cotF02Err);
  assert.equal(cotF02.ok, true);
  const cotId = cotF02.data.cotizacion_id as string;

  const { data: envF02, error: envF02Err } = await comercio.rpc('crear_envio', {
    p_cotizacion_id: cotId,
    p_descripcion_paquete: 'Paquete RLS',
    p_destinatario_nombre: 'Destinatario RLS',
    p_destinatario_telefono: '+5493757000099',
  });
  assert.ifError(envF02Err);
  assert.equal(envF02.ok, true);
  const envId = envF02.data.envio_id as string;

  try {
    // Ningún rol puede hacer INSERT/UPDATE/DELETE directo por PostgREST
    for (const [label, client] of [
      ['anon', anon],
      ['comercio', comercio],
      ['particular', particular],
      ['moto1', moto1],
      ['admin', admin],
    ] as const) {
      const { error: insCotErr } = await client.from('cotizaciones').insert({
        cliente_id: SEED_IDS.comercio,
        origen_direccion: 'X',
        origen_punto: 'POINT(-54.5735 -25.5991)',
        destino_direccion: 'Y',
        destino_punto: 'POINT(-54.5855 -25.5935)',
        distancia_m: 1000,
        duracion_seg: 120,
        ruta_geojson: { type: 'LineString', coordinates: [] },
        precio_base_centavos: 250000,
        recargo_centavos: 0,
        precio_centavos: 250000,
        comision_centavos: 37500,
        ganancia_motociclista_centavos: 212500,
        cargo_cancelacion_centavos: 100000,
      });
      assert.ok(insCotErr, `${label} no debe poder insertar directamente en cotizaciones`);

      const { error: insEnvErr } = await client.from('envios').insert({
        cliente_id: SEED_IDS.comercio,
        tipo_cliente: 'comercio',
        estado: 'buscando',
        origen_direccion: 'X',
        origen_punto: 'POINT(-54.5735 -25.5991)',
        destino_direccion: 'Y',
        destino_punto: 'POINT(-54.5855 -25.5935)',
        distancia_m: 1000,
        duracion_seg: 120,
        ruta_geojson: { type: 'LineString', coordinates: [] },
        descripcion_paquete: 'X',
        destinatario_nombre: 'X',
        destinatario_telefono: '123',
        precio_base_centavos: 250000,
        recargo_centavos: 0,
        precio_centavos: 250000,
        comision_centavos: 37500,
        ganancia_motociclista_centavos: 212500,
        cargo_cancelacion_centavos: 100000,
      });
      assert.ok(insEnvErr, `${label} no debe poder insertar directamente en envios`);

      const { data: updPinData, error: updPinErr } = await client
        .from('envio_pines')
        .update({ intentos_fallidos: 99 })
        .eq('envio_id', envId)
        .select('envio_id');
      if (!updPinErr) {
        assert.equal(updPinData?.length ?? 0, 0, `${label} no debe poder actualizar envio_pines`);
      }
      const { error: insPinErr } = await client.from('envio_pines').insert({
        envio_id: envId,
        pin_visible: '1234',
        pin_hash: 'hash',
      });
      assert.ok(insPinErr, `${label} no debe poder insertar directamente en envio_pines`);

      const { error: insEvErr } = await client.from('envio_eventos').insert({
        envio_id: envId,
        estado_nuevo: 'buscando',
      });
      assert.ok(insEvErr, `${label} no debe poder insertar en envio_eventos`);
    }

    const { data: pinIntacto, error: pinIntactoErr } = await adminService
      .from('envio_pines')
      .select('intentos_fallidos')
      .eq('envio_id', envId)
      .single();
    assert.ifError(pinIntactoErr);
    assert.equal(pinIntacto.intentos_fallidos, 0, 'intentos_fallidos en envio_pines no debe cambiar');

    // Aislamiento entre dos comercios (F-02 AC-007), lectura directa de perfiles y UPDATE/DELETE bloqueados
    const tempEmailComercio2 = `temp-comercio2-${Date.now()}@motomandado.test`;
    const { data: uComercio2, error: uComercio2Err } = await adminService.auth.admin.createUser({
      email: tempEmailComercio2,
      password: TEST_PASSWORD,
      email_confirm: true,
    });
    assert.ifError(uComercio2Err);
    const comercio2Id = uComercio2.user.id;

    try {
      const comercio2 = await signInAs(tempEmailComercio2);
      const { data: regCom2, error: regCom2Err } = await comercio2.rpc('registrar_comercio', {
        p_nombre: 'Comercio Dos',
        p_telefono: '+5493757000097',
        p_nombre_comercio: 'Comercio Dos Test',
        p_direccion: 'Av. Brasil 200, Puerto Iguazú',
        p_cuit: '00000000000',
        p_condicion_iva: 'Responsable Inscripto',
      });
      assert.ifError(regCom2Err);
      assert.equal(regCom2.ok, true);

      // comercio2 no ve cotizaciones, envios, envio_eventos ni envio_pines de comercio1
      const { data: cotCom2, error: cotCom2Err } = await comercio2
        .from('cotizaciones')
        .select('id')
        .eq('id', cotId);
      assert.ifError(cotCom2Err);
      assert.equal(cotCom2?.length ?? 0, 0, 'comercio2 no debe ver cotizaciones de comercio1');

      const { data: envCom2, error: envCom2Err } = await comercio2
        .from('envios')
        .select('id')
        .eq('id', envId);
      assert.ifError(envCom2Err);
      assert.equal(envCom2?.length ?? 0, 0, 'comercio2 no debe ver envios de comercio1');

      const { data: evCom2, error: evCom2Err } = await comercio2
        .from('envio_eventos')
        .select('id')
        .eq('envio_id', envId);
      assert.ifError(evCom2Err);
      assert.equal(evCom2?.length ?? 0, 0, 'comercio2 no debe ver envio_eventos de comercio1');

      const { data: pinCom2, error: pinCom2Err } = await comercio2
        .from('envio_pines')
        .select('pin_visible')
        .eq('envio_id', envId);
      assert.ifError(pinCom2Err);
      assert.equal(pinCom2?.length ?? 0, 0, 'comercio2 no debe ver envio_pines de comercio1');

      // Lectura directa de public.perfiles (política perfiles_select_propio_o_admin)
      const { data: perfAnon, error: perfAnonErr } = await anon.from('perfiles').select('id');
      if (!perfAnonErr) {
        assert.equal(perfAnon?.length ?? 0, 0, 'anon no debe leer perfiles');
      }

      for (const [label, client, ownId] of [
        ['comercio', comercio, SEED_IDS.comercio],
        ['comercio2', comercio2, comercio2Id],
        ['particular', particular, SEED_IDS.particular],
        ['moto1', moto1, SEED_IDS.moto1],
      ] as const) {
        const { data: perfOwn, error: perfOwnErr } = await client.from('perfiles').select('id');
        assert.ifError(perfOwnErr);
        assert.equal(perfOwn?.length, 1, `${label} solo debe ver su propio perfil`);
        assert.equal(perfOwn?.[0]?.id, ownId, `${label} debe ver únicamente su id en perfiles`);
      }

      const { data: perfAdmin, error: perfAdminErr } = await admin
        .from('perfiles')
        .select('id')
        .in('id', [SEED_IDS.admin, SEED_IDS.comercio, comercio2Id, SEED_IDS.particular, SEED_IDS.moto1]);
      assert.ifError(perfAdminErr);
      assert.equal(perfAdmin?.length, 5, 'admin debe poder leer todos los perfiles');

      // UPDATE y DELETE directos bloqueados en cotizaciones, envios y envio_eventos (incluye comercio2)
      for (const [label, client] of [
        ['anon', anon],
        ['comercio', comercio],
        ['comercio2', comercio2],
        ['particular', particular],
        ['moto1', moto1],
      ] as const) {
        const { data: updCot, error: updCotErr } = await client
          .from('cotizaciones')
          .update({ precio_centavos: 1 })
          .eq('id', cotId)
          .select('id');
        if (!updCotErr) {
          assert.equal(updCot?.length ?? 0, 0, `${label} no debe actualizar cotizaciones`);
        }
        const { data: delCot, error: delCotErr } = await client
          .from('cotizaciones')
          .delete()
          .eq('id', cotId)
          .select('id');
        if (!delCotErr) {
          assert.equal(delCot?.length ?? 0, 0, `${label} no debe borrar cotizaciones`);
        }

        const { data: updEnv, error: updEnvErr } = await client
          .from('envios')
          .update({ estado: 'entregado' })
          .eq('id', envId)
          .select('id');
        if (!updEnvErr) {
          assert.equal(updEnv?.length ?? 0, 0, `${label} no debe actualizar envios`);
        }
        const { data: delEnv, error: delEnvErr } = await client
          .from('envios')
          .delete()
          .eq('id', envId)
          .select('id');
        if (!delEnvErr) {
          assert.equal(delEnv?.length ?? 0, 0, `${label} no debe borrar envios`);
        }

        const { data: updEv, error: updEvErr } = await client
          .from('envio_eventos')
          .update({ motivo: 'hack' })
          .eq('envio_id', envId)
          .select('id');
        if (!updEvErr) {
          assert.equal(updEv?.length ?? 0, 0, `${label} no debe actualizar envio_eventos`);
        }
        const { data: delEv, error: delEvErr } = await client
          .from('envio_eventos')
          .delete()
          .eq('envio_id', envId)
          .select('id');
        if (!delEvErr) {
          assert.equal(delEv?.length ?? 0, 0, `${label} no debe borrar envio_eventos`);
        }
      }

      // comercio2 tampoco puede UPDATE/DELETE envio_pines de comercio1
      const { data: updPinCom2, error: updPinCom2Err } = await comercio2
        .from('envio_pines')
        .update({ intentos_fallidos: 99 })
        .eq('envio_id', envId)
        .select('envio_id');
      if (!updPinCom2Err) {
        assert.equal(updPinCom2?.length ?? 0, 0, 'comercio2 no debe actualizar envio_pines ajeno');
      }
      const { data: delPinCom2, error: delPinCom2Err } = await comercio2
        .from('envio_pines')
        .delete()
        .eq('envio_id', envId)
        .select('envio_id');
      if (!delPinCom2Err) {
        assert.equal(delPinCom2?.length ?? 0, 0, 'comercio2 no debe borrar envio_pines ajeno');
      }
    } finally {
      await adminService.auth.admin.deleteUser(comercio2Id);
    }

    // SELECT en envio_pines: ÚNICAMENTE Cliente dueño del envío
    const { data: pinDueno, error: pinDuenoErr } = await comercio
      .from('envio_pines')
      .select('pin_visible')
      .eq('envio_id', envId);
    assert.ifError(pinDuenoErr);
    assert.equal(pinDueno.length, 1, 'El comercio dueño debe poder leer su envio_pines');

    for (const [label, client] of [
      ['anon', anon],
      ['particular', particular],
      ['moto1', moto1],
      ['moto2', moto2],
      ['admin', admin],
    ] as const) {
      const { data: pinAjeno } = await client
        .from('envio_pines')
        .select('pin_visible')
        .eq('envio_id', envId);
      assert.equal(pinAjeno?.length ?? 0, 0, `${label} no debe ver envio_pines`);
    }

    // SELECT en envios: no visible para moto1 no asignado, particular ni anon
    for (const [label, client] of [
      ['anon', anon],
      ['particular', particular],
      ['moto1', moto1],
    ] as const) {
      const { data: envAjeno } = await client.from('envios').select('id').eq('id', envId);
      assert.equal(envAjeno?.length ?? 0, 0, `${label} no debe ver envios ajenos o no asignados`);
    }

    const { data: envDueno } = await comercio.from('envios').select('id').eq('id', envId);
    assert.equal(envDueno?.length, 1, 'El comercio dueño debe ver su envío');

    const { data: envAdmin } = await admin.from('envios').select('id').eq('id', envId);
    assert.equal(envAdmin?.length, 1, 'Admin debe ver el envío');

    console.log('7. Verificando endurecimiento F-03 (VER-001, VER-003, ubicaciones, ofertas y no-leak DEC-07)...');
    // VER-001: moto1 no puede auto-editar columnas sensibles ni disponible directamente en public.motociclistas
    await adminService
      .from('motociclistas')
      .update({ datos_privados_completos: true, suspendido_admin: false, suspendido_hasta: null })
      .eq('perfil_id', SEED_IDS.moto1);

    const { data: updMotoSensibleData, error: updMotoSensibleErr } = await moto1
      .from('motociclistas')
      .update({ suspendido_admin: true, datos_privados_completos: false })
      .eq('perfil_id', SEED_IDS.moto1)
      .select('perfil_id');
    if (!updMotoSensibleErr) {
      assert.equal(
        updMotoSensibleData?.length ?? 0,
        0,
        'VER-001: moto1 no debe poder actualizar columnas sensibles en motociclistas'
      );
    }

    const { data: moto1PostUpd } = await adminService
      .from('motociclistas')
      .select('datos_privados_completos, suspendido_admin, suspendido_hasta')
      .eq('perfil_id', SEED_IDS.moto1)
      .single();
    assert.equal(moto1PostUpd?.datos_privados_completos, true, 'VER-001: datos_privados_completos intacto');
    assert.equal(moto1PostUpd?.suspendido_admin, false, 'VER-001: suspendido_admin intacto');
    assert.equal(moto1PostUpd?.suspendido_hasta, null, 'VER-001: suspendido_hasta intacto');

    // VER-003: registrar_motociclista rechaza '..' en p_dni_foto_path
    const tempEmailVer003 = `temp-ver003-${Date.now()}@motomandado.test`;
    const { data: uVer003, error: uVer003Err } = await adminService.auth.admin.createUser({
      email: tempEmailVer003,
      password: TEST_PASSWORD,
      email_confirm: true,
    });
    assert.ifError(uVer003Err);
    try {
      const cliVer003 = await signInAs(tempEmailVer003);
      const { data: resTraversal, error: errTraversal } = await cliVer003.rpc('registrar_motociclista', {
        p_nombre: 'Moto Traversal',
        p_telefono: '+5493757000098',
        p_dni_numero: '00000000',
        p_dni_foto_path: `${uVer003.user.id}/../otro/dni.png`,
        p_cvu_cbu: '0000000000000000000000',
      });
      assert.ifError(errTraversal);
      assert.equal(resTraversal.ok, false);
      assert.equal(resTraversal.error.code, 'FOTO_DNI_INVALIDA');
    } finally {
      await adminService.auth.admin.deleteUser(uVer003.user.id);
    }

    // ubicaciones: cero escritura directa, SELECT solo propio/admin
    for (const [label, client] of [
      ['anon', anon],
      ['comercio', comercio],
      ['particular', particular],
      ['moto1', moto1],
      ['moto2', moto2],
      ['admin', admin],
    ] as const) {
      const { error: insUbiErr } = await client.from('ubicaciones').insert({
        motociclista_id: SEED_IDS.moto1,
        punto: 'POINT(-54.5740 -25.6000)',
        rumbo: 90,
      });
      const { data: updUbiData, error: updUbiErr } = await client
        .from('ubicaciones')
        .update({ rumbo: 180 })
        .eq('motociclista_id', SEED_IDS.moto1)
        .select();
      assert.ok(insUbiErr, `${label} no debe poder insertar directamente en ubicaciones`);
      assert.ok(
        updUbiErr || (updUbiData?.length ?? 0) === 0,
        `${label} no debe poder actualizar directamente ubicaciones`
      );
    }

    const { data: ubiMoto1 } = await moto1
      .from('ubicaciones')
      .select('motociclista_id')
      .eq('motociclista_id', SEED_IDS.moto1);
    assert.equal(ubiMoto1?.length, 1, 'moto1 debe ver su propia ubicación');

    for (const [label, client] of [
      ['anon', anon],
      ['comercio', comercio],
      ['particular', particular],
      ['moto2', moto2],
    ] as const) {
      const { data: ubiAjena } = await client
        .from('ubicaciones')
        .select('motociclista_id')
        .eq('motociclista_id', SEED_IDS.moto1);
      assert.equal(ubiAjena?.length ?? 0, 0, `${label} no debe ver ubicaciones ajenas`);
    }

    // ofertas: crear oferta vía moto1 en radio y verificar RLS estricta
    await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: -25.6,
      p_lng: -54.574,
    });
    await moto1.rpc('obtener_ofertas_cercanas');

    for (const [label, client] of [
      ['anon', anon],
      ['comercio', comercio],
      ['particular', particular],
      ['moto1', moto1],
      ['moto2', moto2],
      ['admin', admin],
    ] as const) {
      const { error: insOfErr } = await client.from('ofertas').insert({
        envio_id: envId,
        motociclista_id: SEED_IDS.moto1,
        distancia_al_origen_m: 100,
        radio_aplicado_m: 2000,
      });
      const { data: updOfData, error: updOfErr } = await client
        .from('ofertas')
        .update({ estado: 'pasada' })
        .eq('envio_id', envId)
        .select();
      assert.ok(insOfErr, `${label} no debe poder insertar directamente en ofertas`);
      assert.ok(
        updOfErr || (updOfData?.length ?? 0) === 0,
        `${label} no debe poder actualizar directamente ofertas`
      );
    }

    const { data: ofMoto1 } = await moto1
      .from('ofertas')
      .select('id')
      .eq('envio_id', envId)
      .eq('motociclista_id', SEED_IDS.moto1);
    assert.equal(ofMoto1?.length, 1, 'moto1 debe ver su oferta por RLS');

    for (const [label, client] of [
      ['anon', anon],
      ['comercio', comercio],
      ['particular', particular],
      ['moto2', moto2],
    ] as const) {
      const { data: ofAjena } = await client
        .from('ofertas')
        .select('id')
        .eq('motociclista_id', SEED_IDS.moto1);
      assert.equal(ofAjena?.length ?? 0, 0, `${label} no debe ver ofertas de moto1`);
    }
  } finally {
    await adminService.from('envios').delete().eq('id', envId);
    await adminService.from('cotizaciones').delete().eq('id', cotId);
  }

  console.log('8. Verificando hardening de EXECUTE en funciones internas/triggers y RPCs para anon/authenticated...');
  const assertPermissionDenied = (
    err: { code?: string; message?: string } | null,
    context: string,
    allowNotExposedTrigger = false
  ) => {
    assert.ok(err, `${context}: debe fallar por falta de permisos`);
    const isPermDenied = err.code === '42501' || /permission denied/i.test(err.message ?? '');
    const isNotExposed = allowNotExposedTrigger && err.code === 'PGRST202';
    assert.ok(
      isPermDenied || isNotExposed,
      `${context}: se esperaba 42501 / permission denied${allowNotExposedTrigger ? ' (o PGRST202 para trigger)' : ''}, recibido ${err.code}: ${err.message}`
    );
  };

  for (const [label, client] of [
    ['anon', anon],
    ['moto1', moto1],
    ['comercio', comercio],
  ] as const) {
    const { error: errConf } = await client.rpc('_confirmar_envio_interno', {
      p_envio_id: SEED_IDS.comercio,
      p_actor_id: SEED_IDS.comercio,
      p_actor_rol: 'comercio',
      p_estado_anterior: null,
    });
    assertPermissionDenied(errConf, `${label}._confirmar_envio_interno`);

    const { error: errGen } = await client.rpc('generar_ofertas', {
      p_envio_id: SEED_IDS.comercio,
    });
    assertPermissionDenied(errGen, `${label}.generar_ofertas`);

    const { error: errGenMoto } = await client.rpc('generar_ofertas_para_motociclista', {
      p_motociclista_id: SEED_IDS.moto1,
    });
    assertPermissionDenied(errGenMoto, `${label}.generar_ofertas_para_motociclista`);

    const { error: errEleg } = await client.rpc('motociclista_elegible', {
      p_motociclista_id: SEED_IDS.moto1,
    });
    assertPermissionDenied(errEleg, `${label}.motociclista_elegible`);

    const { error: errRadio } = await client.rpc('radio_busqueda_vigente_m', {
      p_buscando_desde: new Date().toISOString(),
      p_momento: new Date().toISOString(),
    });
    assertPermissionDenied(errRadio, `${label}.radio_busqueda_vigente_m`);

    const { error: errProtMoto } = await client.rpc('proteger_motociclista');
    assertPermissionDenied(errProtMoto, `${label}.proteger_motociclista`, true);

    const { error: errProtRol } = await client.rpc('proteger_rol_perfil');
    assertPermissionDenied(errProtRol, `${label}.proteger_rol_perfil`, true);
  }

  // anon no debe poder invocar RPCs de usuario ni helpers RLS
  const { error: anonRegErr } = await anon.rpc('registrar_particular', {
    p_nombre: 'Anon',
    p_telefono: '123',
  });
  assertPermissionDenied(anonRegErr, 'anon.registrar_particular');

  // ERR-F02-02: ni anon ni authenticated (comercio, particular, moto1) pueden invocar cotizar_envio
  for (const [label, client, clienteId] of [
    ['anon', anon, SEED_IDS.comercio],
    ['comercio', comercio, SEED_IDS.comercio],
    ['particular', particular, SEED_IDS.particular],
    ['moto1', moto1, SEED_IDS.moto1],
  ] as const) {
    const { error: cotPermErr } = await client.rpc('cotizar_envio', {
      p_cliente_id: clienteId,
      p_origen_direccion: 'X',
      p_origen_lat: -25.5991,
      p_origen_lng: -54.5735,
      p_destino_direccion: 'Y',
      p_destino_lat: -25.5935,
      p_destino_lng: -54.5855,
      p_distancia_m: 1000,
      p_duracion_seg: 120,
      p_ruta_geojson: { type: 'LineString', coordinates: [] },
    });
    assertPermissionDenied(cotPermErr, `${label}.cotizar_envio`);
  }

  const { error: anonCrearErr } = await anon.rpc('crear_envio', {
    p_cotizacion_id: SEED_IDS.comercio,
    p_descripcion_paquete: 'X',
    p_destinatario_nombre: 'Y',
    p_destinatario_telefono: '123',
  });
  assertPermissionDenied(anonCrearErr, 'anon.crear_envio');

  const { error: anonAcpErr } = await anon.rpc('aceptar_envio', {
    p_envio_id: SEED_IDS.comercio,
  });
  assertPermissionDenied(anonAcpErr, 'anon.aceptar_envio');

  const { error: anonOfErr } = await anon.rpc('obtener_ofertas_cercanas');
  assertPermissionDenied(anonOfErr, 'anon.obtener_ofertas_cercanas');

  const { error: anonAdmErr } = await anon.rpc('es_admin');
  assertPermissionDenied(anonAdmErr, 'anon.es_admin');

  console.log('9. Verificando privacidad DEC-07 y RLS de F-04 (ubicaciones, envios tras cierre y nuevas RPCs)...');
  const { data: cotF04, error: cotF04Err } = await adminService.rpc('cotizar_envio', {
    p_cliente_id: SEED_IDS.comercio,
    p_origen_direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
    p_origen_lat: -25.5991,
    p_origen_lng: -54.5735,
    p_destino_direccion: 'Av. Tres Fronteras 550, Puerto Iguazú',
    p_destino_lat: -25.5935,
    p_destino_lng: -54.5855,
    p_distancia_m: 1800,
    p_duracion_seg: 220,
    p_ruta_geojson: {
      type: 'LineString',
      coordinates: [
        [-54.5735, -25.5991],
        [-54.5855, -25.5935],
      ],
    },
  });
  assert.ifError(cotF04Err);
  assert.equal(cotF04.ok, true);
  const cotF04Id = cotF04.data.cotizacion_id as string;

  const { data: envF04, error: envF04Err } = await comercio.rpc('crear_envio', {
    p_cotizacion_id: cotF04Id,
    p_descripcion_paquete: 'Paquete RLS F04',
    p_destinatario_nombre: 'Destinatario F04',
    p_destinatario_telefono: '+5493757000099',
  });
  assert.ifError(envF04Err);
  assert.equal(envF04.ok, true);
  const envF04Id = envF04.data.envio_id as string;
  const pinF04 = envF04.data.pin_visible as string;

  try {
    // En buscando, comercio no ve ubicaciones de moto1 ni teléfono
    const { data: ubiBuscando } = await comercio
      .from('ubicaciones')
      .select('motociclista_id')
      .eq('motociclista_id', SEED_IDS.moto1);
    assert.equal(ubiBuscando?.length ?? 0, 0, 'Cliente no debe ver ubicación antes de aceptar');

    await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: -25.6,
      p_lng: -54.574,
    });
    const { data: acpF04 } = await moto1.rpc('aceptar_envio', { p_envio_id: envF04Id });
    assert.equal(acpF04.ok, true);

    // En aceptado, comercio ve ubicación de moto1 pero no de moto2
    const { data: ubiAceptado } = await comercio
      .from('ubicaciones')
      .select('motociclista_id')
      .eq('motociclista_id', SEED_IDS.moto1);
    assert.equal(ubiAceptado?.length, 1, 'Cliente debe ver ubicación del moto asignado en aceptado');

    const { data: ubiMoto2Aceptado } = await comercio
      .from('ubicaciones')
      .select('motociclista_id')
      .eq('motociclista_id', SEED_IDS.moto2);
    assert.equal(ubiMoto2Aceptado?.length ?? 0, 0, 'Cliente no debe ver ubicación de moto2');

    // moto1 ve envío en aceptado pero nunca envio_pines, ni puede UPDATE/DELETE directo en envios/envio_eventos
    const { data: envMotoAceptado, error: envMotoAceptadoErr } = await moto1
      .from('envios')
      .select('id, estado, cargo_cancelacion_centavos')
      .eq('id', envF04Id);
    assert.ifError(envMotoAceptadoErr);
    assert.equal(envMotoAceptado?.length, 1, 'moto1 debe ver su envío en aceptado');
    assert.equal(envMotoAceptado?.[0]?.estado, 'aceptado');

    const { data: envComercioAceptado, error: envComercioAceptadoErr } = await comercio
      .from('envios')
      .select('id')
      .eq('id', envF04Id);
    assert.ifError(envComercioAceptadoErr);
    assert.equal(envComercioAceptado?.length, 1, 'comercio debe poder leer id de su envío');

    // VER-F04-01: verificar que todas las columnas de public.envios salvo destinatario_telefono tengan GRANT SELECT para authenticated
    const enviosColPrivs = psql(`
      SELECT a.attname
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = 'envios'
        AND a.attnum > 0
        AND NOT a.attisdropped
        AND NOT has_column_privilege('authenticated', c.oid, a.attname, 'SELECT')
      ORDER BY a.attname;
    `);
    // ERR-F16-04 (0036) y F-21 (0043): precio, comisión, ganancia y en_franja_critica tampoco son legibles con la sesión del usuario.
    assert.equal(
      enviosColPrivs,
      [
        'comision_centavos',
        'destinatario_telefono',
        'en_franja_critica',
        'ganancia_motociclista_centavos',
        'precio_base_centavos',
        'precio_centavos',
        'recargo_centavos',
      ].join('\n'),
      `Sólo destinatario_telefono, precio, comisión, ganancia y en_franja_critica deben quedar sin SELECT para authenticated (sin permiso: ${enviosColPrivs || 'ninguna'})`
    );

    const enviosAnonCols = psql(`
      SELECT a.attname
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = 'envios'
        AND a.attnum > 0
        AND NOT a.attisdropped
        AND (
          has_column_privilege('public', c.oid, a.attname, 'SELECT')
          OR has_column_privilege('anon', c.oid, a.attname, 'SELECT')
        );
    `);
    assert.equal(
      enviosAnonCols,
      '',
      `Ninguna columna de public.envios debe ser legible por public o anon: ${enviosAnonCols}`
    );

    // Issue #9 p.1: SELECT destinatario_telefono o SELECT * directo en public.envios debe fallar con permission denied
    for (const [label, client] of [
      ['moto1', moto1],
      ['comercio', comercio],
      ['particular', particular],
      ['admin', admin],
      ['anon', anon],
    ] as const) {
      const { error: selTelErr } = await client
        .from('envios')
        .select('destinatario_telefono')
        .eq('id', envF04Id);
      assertPermissionDenied(selTelErr, `${label}.envios.select(destinatario_telefono) [aceptado]`);

      const { error: selAllErr } = await client.from('envios').select('*').eq('id', envF04Id);
      assertPermissionDenied(selAllErr, `${label}.envios.select(*) [aceptado]`);

      // ERR-F16-04: el Motociclista asignado (y nadie con su sesión) lee precio ni comisión.
      for (const col of ['precio_centavos', 'comision_centavos', 'precio_base_centavos', 'recargo_centavos']) {
        const { error: selPrecioErr } = await client.from('envios').select(col).eq('id', envF04Id);
        assertPermissionDenied(selPrecioErr, `${label}.envios.select(${col}) [aceptado]`);
      }
    }

    const { data: envCliRpc, error: envCliRpcErr } = await comercio.rpc('obtener_envio_cliente', {
      p_envio_id: envF04Id,
    });
    assert.ifError(envCliRpcErr);
    assert.equal(
      (envCliRpc as { destinatario_telefono?: string } | null)?.destinatario_telefono,
      '+5493757000099',
      'obtener_envio_cliente debe seguir devolviendo destinatario_telefono al cliente'
    );
    assert.ok(
      Number((envCliRpc as { precio_centavos?: number } | null)?.precio_centavos ?? 0) > 0,
      'ERR-F16-04: obtener_envio_cliente debe seguir devolviendo el precio al cliente'
    );
    const { data: pinMotoAceptado } = await moto1
      .from('envio_pines')
      .select('pin_visible')
      .eq('envio_id', envF04Id);
    assert.equal(pinMotoAceptado?.length ?? 0, 0, 'moto1 nunca debe ver envio_pines');

    const { data: updEnvMoto, error: updEnvMotoErr } = await moto1
      .from('envios')
      .update({ estado: 'entregado' })
      .eq('id', envF04Id)
      .select('id');
    if (!updEnvMotoErr) {
      assert.equal(updEnvMoto?.length ?? 0, 0, 'moto1 asignado en aceptado no debe actualizar envios');
    }
    const { data: delEnvMoto, error: delEnvMotoErr } = await moto1
      .from('envios')
      .delete()
      .eq('id', envF04Id)
      .select('id');
    if (!delEnvMotoErr) {
      assert.equal(delEnvMoto?.length ?? 0, 0, 'moto1 asignado en aceptado no debe borrar envios');
    }

    const { data: updEvMoto, error: updEvMotoErr } = await moto1
      .from('envio_eventos')
      .update({ motivo: 'hack' })
      .eq('envio_id', envF04Id)
      .select('id');
    if (!updEvMotoErr) {
      assert.equal(updEvMoto?.length ?? 0, 0, 'moto1 asignado en aceptado no debe actualizar envio_eventos');
    }
    const { data: delEvMoto, error: delEvMotoErr } = await moto1
      .from('envio_eventos')
      .delete()
      .eq('envio_id', envF04Id)
      .select('id');
    if (!delEvMotoErr) {
      assert.equal(delEvMoto?.length ?? 0, 0, 'moto1 asignado en aceptado no debe borrar envio_eventos');
    }

    const { data: envPostMotoMut } = await adminService
      .from('envios')
      .select('estado')
      .eq('id', envF04Id)
      .single();
    assert.equal(envPostMotoMut?.estado, 'aceptado', 'El envío debe seguir en aceptado');

    // Retirar y entregar
    const { data: retF04 } = await moto1.rpc('retirar_envio', { p_envio_id: envF04Id });
    assert.equal(retF04.ok, true);

    // En retirado: SELECT directo de destinatario_telefono / * sigue bloqueado para moto1,
    // pero columnas permitidas y obtener_envio_activo_motociclista siguen funcionando
    const { error: motoRetTelErr } = await moto1
      .from('envios')
      .select('destinatario_telefono')
      .eq('id', envF04Id);
    assertPermissionDenied(motoRetTelErr, 'moto1.envios.select(destinatario_telefono) [retirado]');

    const { error: motoRetAllErr } = await moto1.from('envios').select('*').eq('id', envF04Id);
    assertPermissionDenied(motoRetAllErr, 'moto1.envios.select(*) [retirado]');

    const { data: envMotoRetirado, error: envMotoRetiradoErr } = await moto1
      .from('envios')
      .select('id, estado, cargo_cancelacion_centavos')
      .eq('id', envF04Id);
    assert.ifError(envMotoRetiradoErr);
    assert.equal(envMotoRetirado?.length, 1);
    assert.equal(envMotoRetirado?.[0]?.estado, 'retirado');

    const { data: actMotoRet, error: actMotoRetErr } = await moto1.rpc(
      'obtener_envio_activo_motociclista'
    );
    assert.ifError(actMotoRetErr);
    assert.equal(
      (actMotoRet as { destinatario_telefono?: string } | null)?.destinatario_telefono,
      '+5493757000099',
      'obtener_envio_activo_motociclista en retirado debe devolver destinatario_telefono'
    );

    const { data: entF04 } = await moto1.rpc('entregar_envio', {
      p_envio_id: envF04Id,
      p_pin: pinF04,
    });
    assert.equal(entF04.ok, true);

    // Tras estado final: comercio pierde acceso a ubicaciones y teléfono, moto1 pierde acceso a envios
    const { data: ubiFinal } = await comercio
      .from('ubicaciones')
      .select('motociclista_id')
      .eq('motociclista_id', SEED_IDS.moto1);
    assert.equal(ubiFinal?.length ?? 0, 0, 'Cliente no debe ver ubicación tras cierre');

    const { data: segFinal } = await comercio.rpc('obtener_seguimiento_vivo_cliente', {
      p_envio_id: envF04Id,
    });
    assert.equal(segFinal?.motociclista_telefono, null);
    assert.equal(segFinal?.motociclista_lat, null);

    const { data: envMotoFinal } = await moto1.from('envios').select('id').eq('id', envF04Id);
    assert.equal(envMotoFinal?.length ?? 0, 0, 'moto1 no debe leer envios tras estado final (DEC-07)');
  } finally {
    const { data: movsF04, error: movsF04Err } = await adminService
      .from('movimientos')
      .select('envio_id')
      .eq('envio_id', envF04Id);
    assert.ifError(movsF04Err);
    if (!movsF04 || movsF04.length === 0) {
      const { error: delF04Err } = await adminService.from('envios').delete().eq('id', envF04Id);
      assert.ifError(delF04Err);
    }
    await adminService.from('cotizaciones').delete().eq('id', cotF04Id);
  }

  // anon recibe permission denied en nuevas RPCs F-04
  const { error: anonRetErr } = await anon.rpc('retirar_envio', { p_envio_id: SEED_IDS.comercio });
  assertPermissionDenied(anonRetErr, 'anon.retirar_envio');

  const { error: anonEntErr } = await anon.rpc('entregar_envio', {
    p_envio_id: SEED_IDS.comercio,
    p_pin: '1234',
  });
  assertPermissionDenied(anonEntErr, 'anon.entregar_envio');

  const { error: anonNoEntErr } = await anon.rpc('no_entregar_envio', {
    p_envio_id: SEED_IDS.comercio,
    p_motivo: null,
  });
  assertPermissionDenied(anonNoEntErr, 'anon.no_entregar_envio');

  const { error: anonSegErr } = await anon.rpc('obtener_seguimiento_vivo_cliente', {
    p_envio_id: SEED_IDS.comercio,
  });
  assertPermissionDenied(anonSegErr, 'anon.obtener_seguimiento_vivo_cliente');

  console.log('10. Verificando RLS, trigger ultima_suspension_fin y grants F-05...');
  // Crear envío Particular en pendiente_pago + pago + reembolso vía adminService
  const { data: cotF05, error: cotF05Err } = await adminService.rpc('cotizar_envio', {
    p_cliente_id: SEED_IDS.particular,
    p_origen_direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
    p_origen_lat: -25.5991,
    p_origen_lng: -54.5735,
    p_destino_direccion: 'Av. Tres Fronteras 550, Puerto Iguazú',
    p_destino_lat: -25.5935,
    p_destino_lng: -54.5855,
    p_distancia_m: 1800,
    p_duracion_seg: 220,
    p_ruta_geojson: {
      type: 'LineString',
      coordinates: [
        [-54.5735, -25.5991],
        [-54.5855, -25.5935],
      ],
    },
  });
  assert.ifError(cotF05Err);
  assert.equal(cotF05.ok, true);
  const cotF05Id = cotF05.data.cotizacion_id as string;

  const { data: envF05, error: envF05Err } = await particular.rpc('crear_envio', {
    p_cotizacion_id: cotF05Id,
    p_descripcion_paquete: 'Paquete RLS F05',
    p_destinatario_nombre: 'Destinatario F05',
    p_destinatario_telefono: '+5493757000099',
  });
  assert.ifError(envF05Err);
  assert.equal(envF05.ok, true);
  const envF05Id = envF05.data.envio_id as string;
  const precioF05 = envF05.data.precio_centavos as number;

  try {
    const { data: pagoRes, error: pagoErr } = await adminService.rpc('procesar_pago_mercadopago', {
      p_envio_id: envF05Id,
      p_mp_payment_id: `rls_pay_${Date.now()}`,
      p_mp_preference_id: `rls_pref_${envF05Id}`,
      p_estado: 'approved',
      p_estado_detalle: 'accredited',
      p_monto_centavos: precioF05,
      p_moneda: 'ARS',
    });
    assert.ifError(pagoErr);
    assert.equal(pagoRes.ok, true);
    const pagoId = pagoRes.data.pago_id as string;

    const { data: cancelRes, error: cancelErr } = await particular.rpc('cancelar_envio_cliente', {
      p_envio_id: envF05Id,
      p_aceptar_cargo: false,
    });
    assert.ifError(cancelErr);
    assert.equal(cancelRes.ok, true);

    // 0 escritura directa en pagos y reembolsos para todos los roles
    for (const [label, client] of [
      ['anon', anon],
      ['comercio', comercio],
      ['particular', particular],
      ['moto1', moto1],
      ['admin', admin],
    ] as const) {
      const { error: insPagoErr } = await client.from('pagos').insert({
        envio_id: envF05Id,
        mp_payment_id: `hack_${label}_${Date.now()}`,
        estado: 'approved',
        monto_centavos: 100,
      });
      assert.ok(insPagoErr, `${label} no debe poder insertar directamente en pagos`);

      const { error: insReembErr } = await client.from('reembolsos').insert({
        envio_id: envF05Id,
        pago_id: pagoId,
        motivo: 'admin',
        monto_centavos: 100,
        idempotency_key: `hack_${label}_${Date.now()}`,
      });
      assert.ok(insReembErr, `${label} no debe poder insertar directamente en reembolsos`);
    }

    // SELECT en pagos y reembolsos: solo particular dueño y admin
    const { data: pagoDueno } = await particular.from('pagos').select('id').eq('envio_id', envF05Id);
    assert.equal(pagoDueno?.length, 1, 'Particular dueño debe ver su pago');
    const { data: reembDueno } = await particular
      .from('reembolsos')
      .select('id')
      .eq('envio_id', envF05Id);
    assert.equal(reembDueno?.length, 1, 'Particular dueño debe ver su reembolso');

    const { data: pagoAdmin } = await admin.from('pagos').select('id').eq('envio_id', envF05Id);
    assert.equal(pagoAdmin?.length, 1, 'Admin debe ver pagos');
    const { data: reembAdmin } = await admin.from('reembolsos').select('id').eq('envio_id', envF05Id);
    assert.equal(reembAdmin?.length, 1, 'Admin debe ver reembolsos');

    for (const [label, client] of [
      ['anon', anon],
      ['comercio', comercio],
      ['moto1', moto1],
    ] as const) {
      const { data: pagoAjeno } = await client.from('pagos').select('id').eq('envio_id', envF05Id);
      assert.equal(pagoAjeno?.length ?? 0, 0, `${label} no debe ver pagos ajenos`);
      const { data: reembAjeno } = await client
        .from('reembolsos')
        .select('id')
        .eq('envio_id', envF05Id);
      assert.equal(reembAjeno?.length ?? 0, 0, `${label} no debe ver reembolsos ajenos`);
    }

    // ultima_suspension_fin protegida en trg_proteger_motociclista
    await adminService
      .from('motociclistas')
      .update({ ultima_suspension_fin: null })
      .eq('perfil_id', SEED_IDS.moto1);

    await moto1
      .from('motociclistas')
      .update({ ultima_suspension_fin: new Date(Date.now() - 86400_000).toISOString() })
      .eq('perfil_id', SEED_IDS.moto1);

    const { data: motoPostSusp } = await adminService
      .from('motociclistas')
      .select('ultima_suspension_fin')
      .eq('perfil_id', SEED_IDS.moto1)
      .single();
    assert.equal(motoPostSusp?.ultima_suspension_fin, null, 'ultima_suspension_fin debe permanecer protegida');

    // Grants 0008: service_role-only RPCs rechazadas para anon y authenticated
    for (const [label, client] of [
      ['anon', anon],
      ['particular', particular],
      ['moto1', moto1],
      ['admin', admin],
    ] as const) {
      const { error: procErr } = await client.rpc('procesar_pago_mercadopago', {
        p_envio_id: envF05Id,
        p_mp_payment_id: 'nope',
        p_mp_preference_id: '',
        p_estado: 'approved',
        p_estado_detalle: '',
        p_monto_centavos: 100,
      });
      assertPermissionDenied(procErr, `${label}.procesar_pago_mercadopago`);

      const { error: expErr } = await client.rpc('expirar_envios');
      assertPermissionDenied(expErr, `${label}.expirar_envios`);

      const { error: confErr } = await client.rpc('_confirmar_envio_interno', {
        p_envio_id: envF05Id,
        p_actor_id: SEED_IDS.particular,
        p_actor_rol: 'particular',
      });
      assertPermissionDenied(confErr, `${label}._confirmar_envio_interno`);
    }

    const { error: anonCancCliErr } = await anon.rpc('cancelar_envio_cliente', {
      p_envio_id: envF05Id,
    });
    assertPermissionDenied(anonCancCliErr, 'anon.cancelar_envio_cliente');

    const { error: anonCancMotoErr } = await anon.rpc('cancelar_envio_motociclista', {
      p_envio_id: envF05Id,
    });
    assertPermissionDenied(anonCancMotoErr, 'anon.cancelar_envio_motociclista');
  } finally {
    const { data: movsF05, error: movsF05Err } = await adminService
      .from('movimientos')
      .select('envio_id')
      .eq('envio_id', envF05Id);
    assert.ifError(movsF05Err);
    if (!movsF05 || movsF05.length === 0) {
      const { error: delF05Err } = await adminService.from('envios').delete().eq('id', envF05Id);
      assert.ifError(delF05Err);
    }
    await adminService.from('cotizaciones').delete().eq('id', cotF05Id);
  }

  console.log('11. Verificando Issue #9 p.2 (SECURITY DEFINER sin EXECUTE para anon/public y default privileges)...');
  const exposedSecDef = psql(`
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.prosecdef = true
      AND (
        has_function_privilege('public', p.oid, 'EXECUTE')
        OR has_function_privilege('anon', p.oid, 'EXECUTE')
      );
  `);
  assert.equal(
    exposedSecDef,
    '',
    `Ninguna función SECURITY DEFINER en public debe ser ejecutable por public o anon: ${exposedSecDef}`
  );

  const defaultPrivCheck = psql(`
    BEGIN;
    CREATE FUNCTION public._tmp_default_priv_check() RETURNS void LANGUAGE sql AS $$ SELECT 1; $$;
    SELECT
      has_function_privilege('public', 'public._tmp_default_priv_check()'::regprocedure, 'EXECUTE')::text
      || '|' ||
      has_function_privilege('anon', 'public._tmp_default_priv_check()'::regprocedure, 'EXECUTE')::text
      || '|' ||
      has_function_privilege('authenticated', 'public._tmp_default_priv_check()'::regprocedure, 'EXECUTE')::text;
    ROLLBACK;
  `);
  const privLines = defaultPrivCheck.split(/\r?\n/).filter(Boolean);
  assert.equal(
    privLines.includes('false|false|false'),
    true,
    `Las funciones nuevas en public no deben heredar EXECUTE por defecto (obtenido: ${defaultPrivCheck})`
  );

  console.log('12. Verificando aislamiento RLS y grants F-06 (tareas_salientes, suscripciones_push, private.despacho_config)...');
  for (const [label, client] of [
    ['anon', anon],
    ['comercio', comercio],
    ['particular', particular],
    ['moto1', moto1],
  ] as const) {
    const { data: tareasData } = await client.from('tareas_salientes').select('id');
    assert.equal(tareasData?.length ?? 0, 0, `${label} no debe leer tareas_salientes`);

    const { error: tareasInsErr } = await client.from('tareas_salientes').insert({
      tipo: 'push_cliente',
      clave_idempotencia: `rls-test-${label}-${Date.now()}`,
      payload: { titulo: 'x', cuerpo: 'y', url: '/' },
    });
    assert.ok(tareasInsErr, `${label} no debe insertar en tareas_salientes`);
  }

  // admin puede hacer SELECT en tareas_salientes pero no escribir
  const { error: adminTareasSelErr } = await admin.from('tareas_salientes').select('id').limit(1);
  assert.ifError(adminTareasSelErr);
  const { error: adminTareasInsErr } = await admin.from('tareas_salientes').insert({
    tipo: 'push_cliente',
    clave_idempotencia: `rls-test-admin-${Date.now()}`,
    payload: { titulo: 'x', cuerpo: 'y', url: '/' },
  });
  assert.ok(adminTareasInsErr, 'admin no debe insertar directamente en tareas_salientes');

  // suscripciones_push: REVOKE ALL para anon y authenticated (incluyendo admin)
  for (const [label, client] of [
    ['anon', anon],
    ['comercio', comercio],
    ['particular', particular],
    ['moto1', moto1],
    ['admin', admin],
  ] as const) {
    const { error: subSelErr } = await client.from('suscripciones_push').select('id');
    assertPermissionDenied(subSelErr, `${label}.suscripciones_push.select`);
  }

  // private.despacho_config inaccesible para anon y authenticated
  const privPrivCheck = psql(`
    SELECT
      has_schema_privilege('anon', 'private', 'USAGE')::text || '|' ||
      has_schema_privilege('authenticated', 'private', 'USAGE')::text || '|' ||
      has_table_privilege('anon', 'private.despacho_config', 'SELECT')::text || '|' ||
      has_table_privilege('authenticated', 'private.despacho_config', 'SELECT')::text;
  `);
  assert.equal(privPrivCheck, 'false|false|false|false', `private.despacho_config no debe ser accesible: ${privPrivCheck}`);

  // RPCs service_role-only F-06 rechazadas para anon y authenticated (incluyendo admin)
  const dummyUuid = '00000000-0000-4000-8000-000000000099';
  for (const [label, client] of [
    ['anon', anon],
    ['particular', particular],
    ['moto1', moto1],
    ['admin', admin],
  ] as const) {
    const { error: tomErr } = await client.rpc('tomar_tareas_salientes');
    assertPermissionDenied(tomErr, `${label}.tomar_tareas_salientes`);

    const { error: compErr } = await client.rpc('completar_tarea_saliente', { p_tarea_id: dummyUuid });
    assertPermissionDenied(compErr, `${label}.completar_tarea_saliente`);

    const { error: fallErr } = await client.rpc('fallar_tarea_saliente', {
      p_tarea_id: dummyUuid,
      p_error: 'x',
    });
    assertPermissionDenied(fallErr, `${label}.fallar_tarea_saliente`);

    const { error: libErr } = await client.rpc('liberar_tareas_salientes', {
      p_tarea_ids: [dummyUuid],
    });
    assertPermissionDenied(libErr, `${label}.liberar_tareas_salientes`);

    const { error: invErr } = await client.rpc('invalidar_suscripcion_push', {
      p_suscripcion_id: dummyUuid,
    });
    assertPermissionDenied(invErr, `${label}.invalidar_suscripcion_push`);

    const { error: recErr } = await client.rpc('reconciliar_reembolso_despacho', {
      p_reembolso_id: dummyUuid,
      p_tarea_id: dummyUuid,
      p_estado: 'aprobado',
    });
    assertPermissionDenied(recErr, `${label}.reconciliar_reembolso_despacho`);

    const { error: cfgDespErr } = await client.rpc('configurar_despacho_interno', {
      p_dispatch_url: 'http://127.0.0.1:3000/api/tareas/despachar',
      p_dispatch_secret: 'nope',
    });
    assertPermissionDenied(cfgDespErr, `${label}.configurar_despacho_interno`);

    const { error: dispCronErr } = await client.rpc('disparar_despachador_outbox');
    assertPermissionDenied(dispCronErr, `${label}.disparar_despachador_outbox`);
  }

  // RPCs authenticated de suscripciones_push rechazadas para anon
  const { error: anonRegPushErr } = await anon.rpc('registrar_suscripcion_push', {
    p_endpoint: 'https://push.stub.motomandado.test/ok/anon',
    p_p256dh: 'k1',
    p_auth: 'a1',
  });
  assertPermissionDenied(anonRegPushErr, 'anon.registrar_suscripcion_push');

  const { error: anonDelPushErr } = await anon.rpc('eliminar_suscripcion_push', {
    p_endpoint: 'https://push.stub.motomandado.test/ok/anon',
  });
  assertPermissionDenied(anonDelPushErr, 'anon.eliminar_suscripcion_push');

  const { error: anonEstPushErr } = await anon.rpc('obtener_estado_push_usuario');
  assertPermissionDenied(anonEstPushErr, 'anon.obtener_estado_push_usuario');

  console.log('13. Verificando aislamiento RLS, append-only y grants F-07 (movimientos, liquidaciones, RPCs)...');
  // Crear un envío entregado con usuario sintético dedicado para verificar movimientos y liquidaciones
  const tsF07 = Date.now();
  const comF07Email = `rls-f07-com-${tsF07}@motomandado.test`;
  const motoF07Email = `rls-f07-moto-${tsF07}@motomandado.test`;

  const { data: uComF07, error: uComF07Err } = await adminService.auth.admin.createUser({
    email: comF07Email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  assert.ifError(uComF07Err);
  const { data: uMotoF07, error: uMotoF07Err } = await adminService.auth.admin.createUser({
    email: motoF07Email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  assert.ifError(uMotoF07Err);

  const comF07Client = await signInAs(comF07Email);
  const motoF07Client = await signInAs(motoF07Email);

  await comF07Client.rpc('registrar_comercio', {
    p_nombre: 'RLS F07 Com',
    p_telefono: '3757411111',
    p_nombre_comercio: 'RLS F07 Kiosco',
    p_direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
    p_cuit: '20111222334',
    p_condicion_iva: 'Monotributo',
  });
  // F-17 (P-03): habilitar CC para fixture RLS F-07.
  await adminService
    .from('comercios')
    .update({ cuenta_corriente_estado: 'habilitada' })
    .eq('perfil_id', uComF07.user!.id);
  await motoF07Client.rpc('registrar_motociclista', {
    p_nombre: 'RLS F07 Moto',
    p_telefono: '3757411112',
    p_dni_numero: '32111222',
    p_dni_foto_path: `${uMotoF07.user!.id}/dni.png`,
    p_cvu_cbu: '0000003100000000000003',
  });
  await motoF07Client.rpc('actualizar_disponibilidad_y_ubicacion', {
    p_disponible: true,
    p_lat: -25.602,
    p_lng: -54.574,
    p_rumbo: 90,
  });

  const { data: cotF07Res } = await adminService.rpc('cotizar_envio', {
    p_cliente_id: uComF07.user!.id,
    p_origen_direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú',
    p_origen_lat: -25.5991,
    p_origen_lng: -54.5735,
    p_destino_direccion: 'Av. Tres Fronteras 550, Puerto Iguazú',
    p_destino_lat: -25.5935,
    p_destino_lng: -54.5855,
    p_distancia_m: 1400,
    p_duracion_seg: 240,
    p_ruta_geojson: {
      type: 'LineString',
      coordinates: [
        [-54.5735, -25.5991],
        [-54.5855, -25.5935],
      ],
    },
  });
  const { data: envF07Res } = await comF07Client.rpc('crear_envio', {
    p_cotizacion_id: cotF07Res.data.cotizacion_id,
    p_descripcion_paquete: 'Paquete RLS F07',
    p_destinatario_nombre: 'Destinatario RLS',
    p_destinatario_telefono: '3757499999',
  });
  const envF07Id = envF07Res.data.envio_id as string;
  await motoF07Client.rpc('aceptar_envio', { p_envio_id: envF07Id });
  await motoF07Client.rpc('retirar_envio', { p_envio_id: envF07Id });
  await motoF07Client.rpc('entregar_envio', {
    p_envio_id: envF07Id,
    p_pin: envF07Res.data.pin_visible,
  });
  await motoF07Client.rpc('actualizar_disponibilidad_y_ubicacion', {
    p_disponible: false,
    p_lat: -25.602,
    p_lng: -54.574,
    p_rumbo: 90,
  });

  // Insertar una liquidación de prueba para verificar SELECT RLS
  const { data: liqRlsRow, error: liqRlsErr } = await adminService
    .from('liquidaciones')
    .insert({
      perfil_id: uMotoF07.user!.id,
      tipo: 'motociclista',
      periodo: '[2026-08-03,2026-08-10)',
      monto_centavos: 100000,
      transferido_en: '2026-08-10T03:00:00Z',
    })
    .select('id')
    .single();
  assert.ifError(liqRlsErr);

  // SELECT movimientos: cada actor ve solo lo propio, nadie no-admin ve comision (perfil_id IS NULL)
  const { data: movComF07 } = await comF07Client.from('movimientos').select('*').eq('envio_id', envF07Id);
  assert.equal(movComF07?.length, 1);
  assert.equal(movComF07![0].tipo, 'cargo_cuenta_corriente');

  const { data: movMotoF07 } = await motoF07Client.from('movimientos').select('*').eq('envio_id', envF07Id);
  assert.equal(movMotoF07?.length, 1);
  assert.equal(movMotoF07![0].tipo, 'ganancia_motociclista');

  const { data: movAdminF07 } = await admin.from('movimientos').select('*').eq('envio_id', envF07Id);
  assert.equal(movAdminF07?.length, 3, 'admin debe ver los 3 asientos incluida comision');

  for (const [label, client] of [
    ['anon', anon],
    ['particular', particular],
    ['moto1', moto1],
  ] as const) {
    const { data: movAjeno } = await client.from('movimientos').select('id').eq('envio_id', envF07Id);
    assert.equal(movAjeno?.length ?? 0, 0, `${label} no debe ver movimientos ajenos ni comisiones`);
  }

  // Escritura directa bloqueada en movimientos y liquidaciones para anon, usuarios y admin
  for (const [label, client] of [
    ['anon', anon],
    ['comercio', comF07Client],
    ['moto', motoF07Client],
    ['admin', admin],
  ] as const) {
    const { error: insMovErr } = await client.from('movimientos').insert({
      perfil_id: uMotoF07.user!.id,
      tipo: 'ajuste',
      sentido: 'haber',
      monto_centavos: 1000,
      nota: `hack-${label}`,
    });
    assert.ok(insMovErr, `${label} no debe poder insertar directamente en movimientos`);

    const { error: insLiqErr } = await client.from('liquidaciones').insert({
      perfil_id: uMotoF07.user!.id,
      tipo: 'motociclista',
      periodo: '[2026-07-06,2026-07-13)',
      monto_centavos: 1000,
    });
    assert.ok(insLiqErr, `${label} no debe poder insertar directamente en liquidaciones`);
  }

  // SELECT liquidaciones: solo propio o admin
  const { data: liqMotoOwn } = await motoF07Client.from('liquidaciones').select('id').eq('id', liqRlsRow.id);
  assert.equal(liqMotoOwn?.length, 1);
  const { data: liqAdminOwn } = await admin.from('liquidaciones').select('id').eq('id', liqRlsRow.id);
  assert.equal(liqAdminOwn?.length, 1);
  const { data: liqComOther } = await comF07Client.from('liquidaciones').select('id').eq('id', liqRlsRow.id);
  assert.equal(liqComOther?.length ?? 0, 0, 'comercio no debe ver liquidación ajena');

  // Trigger append-only BEFORE UPDATE OR DELETE en movimientos (incluso como postgres) -> ERRCODE 42501
  const movIdTarget = movAdminF07![0].id as string;
  let triggerBlockedUpdate = false;
  try {
    psql(`UPDATE public.movimientos SET monto_centavos = 999 WHERE id = '${movIdTarget}';`);
  } catch (err: unknown) {
    triggerBlockedUpdate = true;
    const msg = err instanceof Error ? err.message : String(err);
    assert.match(msg, /append-only/i);
  }
  assert.equal(triggerBlockedUpdate, true, 'Trigger debe bloquear UPDATE en movimientos incluso como postgres');

  let triggerBlockedDelete = false;
  try {
    psql(`DELETE FROM public.movimientos WHERE id = '${movIdTarget}';`);
  } catch (err: unknown) {
    triggerBlockedDelete = true;
    const msg = err instanceof Error ? err.message : String(err);
    assert.match(msg, /append-only/i);
  }
  assert.equal(triggerBlockedDelete, true, 'Trigger debe bloquear DELETE en movimientos incluso como postgres');

  // VER-F07-11: Trigger BEFORE TRUNCATE en movimientos (incluso como postgres) -> ERRCODE 42501
  let triggerBlockedTruncate = false;
  try {
    psql(`DO $$ BEGIN TRUNCATE public.movimientos CASCADE; EXCEPTION WHEN insufficient_privilege THEN RAISE EXCEPTION 'ERRCODE_42501: %', SQLERRM; END $$;`);
  } catch (err: unknown) {
    triggerBlockedTruncate = true;
    const msg = err instanceof Error ? err.message : String(err);
    assert.match(msg, /append-only/i);
    assert.match(msg, /ERRCODE_42501/);
  }
  assert.equal(triggerBlockedTruncate, true, 'Trigger debe bloquear TRUNCATE en movimientos incluso como postgres');

  // Grants 0014: liquidar_envio solo service_role; 4 RPCs lectura rechazadas para anon
  for (const [label, client] of [
    ['anon', anon],
    ['comercio', comF07Client],
    ['particular', particular],
    ['moto', motoF07Client],
    ['admin', admin],
  ] as const) {
    const { error: liqRpcErr } = await client.rpc('liquidar_envio', { p_envio_id: envF07Id });
    assertPermissionDenied(liqRpcErr, `${label}.liquidar_envio`);
  }

  for (const [fnName, args] of [
    ['obtener_historial_cliente', { p_limite: 10, p_offset: 0 }],
    ['obtener_comprobante_envio', { p_envio_id: envF07Id }],
    ['obtener_gasto_mensual_comercio', {}],
    ['obtener_ganancias_motociclista', { p_limite_viajes: 10, p_offset_viajes: 0 }],
  ] as const) {
    const { error: anonReadErr } = await anon.rpc(fnName, args);
    assertPermissionDenied(anonReadErr, `anon.${fnName}`);
  }

  // Auditoría has_function_privilege de funciones F-07
  const f07PrivCheck = psql(`
    SELECT
      has_function_privilege('anon', 'public.liquidar_envio(uuid)', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.liquidar_envio(uuid)', 'EXECUTE')::text || '|' ||
      has_function_privilege('service_role', 'public.liquidar_envio(uuid)', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.bloquear_mutacion_movimientos()', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.validar_y_actualizar_liquidacion()', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.obtener_historial_cliente(integer, integer)', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.obtener_comprobante_envio(uuid)', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.obtener_gasto_mensual_comercio()', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.obtener_ganancias_motociclista(integer, integer)', 'EXECUTE')::text;
  `);
  assert.equal(
    f07PrivCheck,
    'false|false|true|false|false|true|true|true|true',
    `Privilegios F-07 inválidos: ${f07PrivCheck}`
  );

  console.log('14. Verificando hardening F-08 (config, motociclistas, admin_auditoria y RPCs)...');

  // UPDATE directo de admin bloqueado en config y motociclistas (0021)
  const { data: cfgAdminUpd } = await admin
    .from('config')
    .update({ radio_inicial_m: 9999 })
    .eq('id', 1)
    .select('id');
  assert.equal(cfgAdminUpd?.length ?? 0, 0, 'admin no debe poder hacer UPDATE directo en config');

  const { data: motoAdminUpd } = await admin
    .from('motociclistas')
    .update({ suspendido_admin: true })
    .eq('perfil_id', SEED_IDS.moto1)
    .select('perfil_id');
  assert.equal(
    motoAdminUpd?.length ?? 0,
    0,
    'admin no debe poder hacer UPDATE directo en motociclistas'
  );

  // admin_auditoria: INSERT directo bloqueado para todos, SELECT solo admin, append-only 42501
  const { data: auditTrigRes } = await admin.rpc('admin_obtener_motociclista_detalle', {
    p_perfil_id: SEED_IDS.moto1,
  });
  assert.equal(auditTrigRes.ok, true);

  for (const [label, client] of [
    ['anon', anon],
    ['comercio', comercio],
    ['particular', particular],
    ['moto1', moto1],
  ] as const) {
    const { data: auditRows } = await client.from('admin_auditoria').select('id');
    assert.equal(auditRows?.length ?? 0, 0, `${label} no debe ver filas de admin_auditoria`);

    const { error: insAuditErr } = await client.from('admin_auditoria').insert({
      admin_id: SEED_IDS.admin,
      accion: `hack_${label}`,
      entidad: 'config',
    });
    assert.ok(insAuditErr, `${label} no debe poder insertar directamente en admin_auditoria`);
  }

  const { error: insAdminAuditErr } = await admin.from('admin_auditoria').insert({
    admin_id: SEED_IDS.admin,
    accion: 'hack_admin',
    entidad: 'config',
  });
  assert.ok(insAdminAuditErr, 'admin tampoco debe poder insertar directamente en admin_auditoria');

  const { data: auditAdminRows, error: auditAdminErr } = await admin
    .from('admin_auditoria')
    .select('id')
    .limit(1);
  assert.ifError(auditAdminErr);
  assert.ok((auditAdminRows?.length ?? 0) >= 1, 'admin debe poder leer admin_auditoria');

  const auditIdTarget = auditAdminRows![0].id as string;
  for (const [op, sql] of [
    ['UPDATE', `UPDATE public.admin_auditoria SET accion = 'x' WHERE id = '${auditIdTarget}';`],
    ['DELETE', `DELETE FROM public.admin_auditoria WHERE id = '${auditIdTarget}';`],
    [
      'TRUNCATE',
      `DO $$ BEGIN TRUNCATE public.admin_auditoria; EXCEPTION WHEN insufficient_privilege THEN RAISE EXCEPTION 'ERRCODE_42501: %', SQLERRM; END $$;`,
    ],
  ] as const) {
    let blocked = false;
    try {
      psql(sql);
    } catch (err: unknown) {
      blocked = true;
      const msg = err instanceof Error ? err.message : String(err);
      assert.match(msg, /append-only/i);
    }
    assert.equal(blocked, true, `Trigger debe bloquear ${op} en admin_auditoria`);
  }

  // 0015 intacto: admin no puede hacer SELECT destinatario_telefono directo
  const { error: adminTelErr } = await admin
    .from('envios')
    .select('destinatario_telefono')
    .limit(1);
  assert.ok(adminTelErr, '0015 debe seguir bloqueando SELECT destinatario_telefono para admin');

  // Grants 0014 en TODAS las RPCs F-08: anon rechazado, no-admin rechazado con NO_AUTORIZADO
  for (const [fnName, args] of [
    ['admin_obtener_resumen_operativo', {}],
    ['admin_listar_envios', {}],
    ['admin_obtener_detalle_envio', { p_envio_id: envF07Id }],
    [
      'forzar_estado_admin',
      {
        p_envio_id: envF07Id,
        p_estado_destino: 'cancelado',
        p_motivo: 'test',
        p_liquidar: false,
        p_reembolsar: false,
      },
    ],
    ['admin_listar_motociclistas', {}],
    ['admin_obtener_motociclista_detalle', { p_perfil_id: SEED_IDS.moto1 }],
    ['admin_registrar_lectura_dni', { p_perfil_id: SEED_IDS.moto1 }],
    [
      'admin_actualizar_suspension_motociclista',
      { p_perfil_id: SEED_IDS.moto1, p_suspendido_admin: true },
    ],
    ['admin_listar_liquidaciones_motociclistas', {}],
    [
      'admin_marcar_liquidacion_motociclista_transferida',
      {
        p_perfil_id: SEED_IDS.moto1,
        p_periodo_desde: '2026-01-05',
        p_periodo_hasta: '2026-01-12',
      },
    ],
    ['admin_listar_cuentas_corrientes_comercios', {}],
    [
      'admin_actualizar_liquidacion_comercio',
      { p_perfil_id: SEED_IDS.comercio, p_mes_inicio: '2026-01-01', p_accion: 'facturar' },
    ],
    ['admin_listar_movimientos', {}],
    ['admin_listar_cuentas_ajuste', {}],
    [
      'admin_crear_ajuste_movimiento',
      { p_perfil_id: SEED_IDS.moto1, p_sentido: 'haber', p_monto_centavos: 100, p_nota: 'test' },
    ],
    ['admin_listar_reembolsos', {}],
    ['admin_reintentar_reembolso', { p_reembolso_id: '00000000-0000-0000-0000-000000000000' }],
    ['admin_obtener_config', {}],
    [
      'admin_actualizar_config',
      {
        p_radio_inicial_m: 1000,
        p_radio_paso_m: 1000,
        p_radio_paso_minutos: 2,
        p_expiracion_buscando_minutos: 15,
        p_expiracion_pendiente_pago_minutos: 15,
        p_suspension_umbral_cancelaciones: 3,
        p_suspension_ventana_dias: 7,
        p_suspension_duracion_horas: 24,
        p_max_intentos_pin: 5,
        p_ubicacion_frescura_seg: 300,
      },
    ],
    ['admin_listar_ciudades', {}],
    [
      'admin_crear_ciudad',
      {
        p_codigo: 'XXX',
        p_nombre: 'Prueba',
        p_provincia: 'Prueba',
        p_centro_lat: -27.36,
        p_centro_lng: -55.89,
        p_copiar_tarifas_de: '00000000-0000-0000-0000-000000000000',
      },
    ],
    [
      'admin_actualizar_ciudad',
      {
        p_ciudad_id: '00000000-0000-0000-0000-000000000000',
        p_nombre: 'Prueba',
        p_provincia: 'Prueba',
        p_centro_lat: -27.36,
        p_centro_lng: -55.89,
        p_zoom: 14,
        p_tarifa_por_km_centavos: 1000,
        p_precio_minimo_centavos: 1000,
        p_porcentaje_comision: 15,
        p_recargo_franja_centavos: 500,
        p_cargo_cancelacion_centavos: 500,
        p_franjas_criticas: [],
      },
    ],
    [
      'admin_cambiar_estado_ciudad',
      { p_ciudad_id: '00000000-0000-0000-0000-000000000000', p_activa: true },
    ],
    [
      'admin_actualizar_zona_ciudad',
      { p_ciudad_id: '00000000-0000-0000-0000-000000000000', p_geojson: {} },
    ],
    [
      'admin_punto_en_ciudad',
      { p_ciudad_id: '00000000-0000-0000-0000-000000000000', p_lat: -25.6, p_lng: -54.57 },
    ],
  ] as const) {
    const { error: anonF08Err } = await anon.rpc(fnName, args);
    assertPermissionDenied(anonF08Err, `anon.${fnName}`);

    const { data: comF08Res, error: comF08Err } = await comercio.rpc(fnName, args);
    assert.equal(comF08Err, null, `comercio.${fnName} no debe fallar por firma/permiso`);
    assert.equal(comF08Res?.ok, false, `comercio.${fnName} debe ser rechazado`);
    assert.equal(comF08Res?.error?.code, 'NO_AUTORIZADO');
  }

  const f08PrivCheck = psql(`
    SELECT
      has_function_privilege('authenticated', 'public._registrar_admin_auditoria(uuid, text, text, uuid, text, jsonb)', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.validar_config_franjas_criticas()', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.bloquear_mutacion_admin_auditoria()', 'EXECUTE')::text || '|' ||
      has_function_privilege('anon', 'public.forzar_estado_admin(uuid, public.estado_envio, text, boolean, boolean)', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.forzar_estado_admin(uuid, public.estado_envio, text, boolean, boolean)', 'EXECUTE')::text || '|' ||
      has_function_privilege('anon', 'public.admin_actualizar_zona_ciudad(uuid, jsonb)', 'EXECUTE')::text || '|' ||
      has_function_privilege('authenticated', 'public.admin_actualizar_zona_ciudad(uuid, jsonb)', 'EXECUTE')::text;
  `);
  assert.equal(
    f08PrivCheck,
    'false|false|false|false|true|false|true',
    `Privilegios F-08 inválidos: ${f08PrivCheck}`
  );

  console.log('OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.');
}

run().catch((err) => {
  console.error('FALLO en tests/rls.test.ts:', err);
  process.exit(1);
});
