import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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
  const { data: cfg, error: cfgErr } = await comercio.from('config').select('*').eq('id', 1).single();
  assert.ifError(cfgErr);
  assert.equal(cfg.porcentaje_comision, 15);
  assert.equal(cfg.radio_inicial_m, 2000);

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

  console.log('OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.');
}

run().catch((err) => {
  console.error('FALLO en tests/rls.test.ts:', err);
  process.exit(1);
});
