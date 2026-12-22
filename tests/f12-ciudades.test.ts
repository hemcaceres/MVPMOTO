// F-12: varias ciudades (AC-001..AC-004, AC-006, AC-008). Datos 100 % sintéticos.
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

const TEST_PASSWORD = 'TestPassword123!';


// Puerto Iguazú (IGU, creada por la migración 0023)
const IGU_ORIGEN = { direccion: 'Av. Victoria Aguirre 100, Puerto Iguazú', lat: -25.5991, lng: -54.5735 };
const IGU_DESTINO = { direccion: 'Av. Tres Fronteras 550, Puerto Iguazú', lat: -25.5935, lng: -54.5855 };
const IGU_MOTO = { lat: -25.602, lng: -54.574 };

// Ciudad de prueba (datos sintéticos): centro en Posadas, zona inicial ±0,02°
const PRB_CENTRO = { lat: -27.3671, lng: -55.8961 };
const PRB_ORIGEN = { direccion: 'Calle de prueba 100, Ciudad de prueba', lat: -27.3671, lng: -55.8961 };
const PRB_DESTINO = { direccion: 'Calle de prueba 900, Ciudad de prueba', lat: -27.3600, lng: -55.8900 };
const PRB_MOTO = { lat: -27.3680, lng: -55.8955 };

// Fuera de toda ciudad (Córdoba capital)
const FUERA = { direccion: 'Fuera de zona', lat: -31.4167, lng: -64.1833 };

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

type Punto = { direccion: string; lat: number; lng: number };

async function signInAs(email: string, password = TEST_PASSWORD): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL!, PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return client;
}

async function crearUsuario(adminService: SupabaseClient, email: string) {
  const { data: created, error } = await adminService.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  assert.ifError(error);
  return { id: created.user!.id, client: await signInAs(email) };
}

async function cotizar(adminService: SupabaseClient, clienteId: string, o: Punto, d: Punto) {
  // Distancia geodésica * 1,3 como recorrido: suficiente para la validación de la RPC.
  const rad = Math.PI / 180;
  const dLat = (d.lat - o.lat) * rad;
  const dLng = (d.lng - o.lng) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(o.lat * rad) * Math.cos(d.lat * rad) * Math.sin(dLng / 2) ** 2;
  const metros = Math.max(1, Math.round(2 * 6371000 * Math.asin(Math.sqrt(a)) * 1.3));
  const { data, error } = await adminService.rpc('cotizar_envio', {
    p_cliente_id: clienteId,
    p_origen_direccion: o.direccion,
    p_origen_lat: o.lat,
    p_origen_lng: o.lng,
    p_destino_direccion: d.direccion,
    p_destino_lat: d.lat,
    p_destino_lng: d.lng,
    p_distancia_m: Math.min(metros, 100000),
    p_duracion_seg: 600,
    p_ruta_geojson: { type: 'LineString', coordinates: [[o.lng, o.lat], [d.lng, d.lat]] },
  });
  assert.ifError(error);
  return data as {
    ok: boolean;
    data?: Record<string, unknown>;
    error?: { code: string; message: string };
  };
}

async function crearEnvio(
  adminService: SupabaseClient,
  cliente: { id: string; client: SupabaseClient },
  o: Punto,
  d: Punto,
  descripcion: string
): Promise<string> {
  const cot = await cotizar(adminService, cliente.id, o, d);
  assert.equal(cot.ok, true, JSON.stringify(cot));
  const { data: env, error } = await cliente.client.rpc('crear_envio', {
    p_cotizacion_id: cot.data!.cotizacion_id,
    p_descripcion_paquete: descripcion,
    p_destinatario_nombre: 'Destinatario F12',
    p_destinatario_telefono: '3757412000',
  });
  assert.ifError(error);
  assert.equal(env.ok, true, JSON.stringify(env));
  return env.data.envio_id as string;
}

async function ubicarMoto(moto: SupabaseClient, p: { lat: number; lng: number }) {
  const { data, error } = await moto.rpc('actualizar_disponibilidad_y_ubicacion', {
    p_disponible: true,
    p_lat: p.lat,
    p_lng: p.lng,
    p_rumbo: 90,
  });
  assert.ifError(error);
  assert.equal(data.ok, true, JSON.stringify(data));
  return data.data as Record<string, unknown>;
}

async function ofertasDe(moto: SupabaseClient): Promise<string[]> {
  const { data, error } = await moto.rpc('obtener_ofertas_cercanas');
  assert.ifError(error);
  assert.ok(Array.isArray(data));
  return (data as Array<{ envio_id: string }>).map((o) => o.envio_id);
}

async function run() {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const admin = await signInAs('admin@motomandado.test');
  const ts = Date.now();
  const sufijo = String(ts).slice(-6);

  const com = await crearUsuario(adminService, `f12-com-${ts}@motomandado.test`);
  assert.equal(
    (
      await com.client.rpc('registrar_comercio', {
        p_nombre: 'Comercio F12',
        p_telefono: '3757412001',
        p_nombre_comercio: 'Comercio F12',
        p_direccion: IGU_ORIGEN.direccion,
        p_cuit: '20123456789',
        p_condicion_iva: 'Responsable Inscripto',
      })
    ).data.ok,
    true
  );
  // F-17 (P-03): habilitar CC para fixture F-12.
  await adminService
    .from('comercios')
    .update({ cuenta_corriente_estado: 'habilitada' })
    .eq('perfil_id', com.id);

  const motos: Array<{ id: string; client: SupabaseClient }> = [];
  for (const label of ['a', 'b']) {
    const u = await crearUsuario(adminService, `f12-moto-${label}-${ts}@motomandado.test`);
    const dniPath = `${u.id}/dni-frente.png`;
    const { error: upErr } = await u.client.storage
      .from('dni-documentos')
      .upload(dniPath, TINY_PNG, { contentType: 'image/png', upsert: false });
    assert.ifError(upErr);
    const { data: reg } = await u.client.rpc('registrar_motociclista', {
      p_nombre: `Moto ${label} F12`,
      p_telefono: '3757412002',
      p_dni_numero: '31222444',
      p_dni_foto_path: dniPath,
      p_cvu_cbu: '0000003100000000000012',
    });
    assert.equal(reg.ok, true, JSON.stringify(reg));
    motos.push(u);
  }
  const [motoPrb, motoIgu] = motos;

  const creadas: string[] = [];
  try {
    console.log('1. AC-001: Puerto Iguazú creada desde la configuración, mismo precio que antes...');
    const { data: lista } = await admin.rpc('admin_listar_ciudades');
    assert.equal(lista.ok, true);
    const igu = (lista.data as Array<Record<string, unknown>>).find((c) => c.codigo === 'IGU')!;
    assert.ok(igu, 'IGU existe');
    assert.equal(igu.activa, true);
    const { data: cfg } = await adminService.from('config').select('*').eq('id', 1).single();
    assert.equal(Number(igu.tarifa_por_km_centavos), Number(cfg!.tarifa_por_km_centavos));
    assert.equal(Number(igu.precio_minimo_centavos), Number(cfg!.precio_minimo_centavos));
    assert.equal(Number(igu.porcentaje_comision), Number(cfg!.porcentaje_comision));
    assert.equal(Number(igu.recargo_franja_centavos), Number(cfg!.recargo_franja_centavos));
    assert.equal(Number(igu.cargo_cancelacion_centavos), Number(cfg!.cargo_cancelacion_centavos));
    assert.deepEqual(igu.franjas_criticas, cfg!.franjas_criticas);

    const cotIgu = await cotizar(adminService, com.id, IGU_ORIGEN, IGU_DESTINO);
    assert.equal(cotIgu.ok, true, JSON.stringify(cotIgu));
    const { data: cotIguRow } = await adminService
      .from('cotizaciones')
      .select('ciudad_id, distancia_m, precio_centavos, creado_en')
      .eq('id', cotIgu.data!.cotizacion_id as string)
      .single();
    assert.equal(cotIguRow!.ciudad_id, igu.id);
    // Fórmula de F-02 con los valores de config (lo que cobraba antes de F-12)
    const base = Math.max(
      Number(cfg!.precio_minimo_centavos),
      Math.round((cotIguRow!.distancia_m / 1000) * Number(cfg!.tarifa_por_km_centavos))
    );
    const { data: precioLegacy } = await adminService.rpc('calcular_precio', {
      p_distancia_m: cotIguRow!.distancia_m,
      p_momento: cotIguRow!.creado_en,
    });
    assert.equal(Number(precioLegacy.precio_base_centavos), base);
    assert.equal(Number(precioLegacy.precio_centavos), cotIguRow!.precio_centavos);

    const { data: activasCom } = await com.client.rpc('listar_ciudades_activas');
    assert.ok((activasCom as Array<{ codigo: string }>).some((c) => c.codigo === 'IGU'));

    console.log('2. AC-002: alta de ciudad desde el panel (validaciones, permisos, tarifas propias)...');
    const codigo = `P${String.fromCharCode(65 + (ts % 26))}${String.fromCharCode(65 + (Math.floor(ts / 26) % 26))}`;
    const nombre = `Ciudad prueba ${sufijo}`;
    const crearArgs = {
      p_codigo: codigo,
      p_nombre: nombre,
      p_provincia: 'Misiones',
      p_centro_lat: PRB_CENTRO.lat,
      p_centro_lng: PRB_CENTRO.lng,
      p_copiar_tarifas_de: igu.id,
    };
    const { data: noAdmin } = await com.client.rpc('admin_crear_ciudad', crearArgs);
    assert.equal(noAdmin.ok, false);
    assert.equal(noAdmin.error.code, 'NO_AUTORIZADO');
    const { data: codMal } = await admin.rpc('admin_crear_ciudad', { ...crearArgs, p_codigo: 'P1' });
    assert.equal(codMal.error.code, 'CODIGO_INVALIDO');
    const { data: codRep } = await admin.rpc('admin_crear_ciudad', { ...crearArgs, p_codigo: 'IGU' });
    assert.equal(codRep.error.code, 'CODIGO_REPETIDO');
    const { data: fueraAr } = await admin.rpc('admin_crear_ciudad', { ...crearArgs, p_centro_lat: 10 });
    assert.equal(fueraAr.error.code, 'COORDENADAS_INVALIDAS');

    const { data: nueva } = await admin.rpc('admin_crear_ciudad', crearArgs);
    assert.equal(nueva.ok, true, JSON.stringify(nueva));
    const prbId = nueva.data.id as string;
    creadas.push(prbId);
    assert.equal(nueva.data.activa, false, 'nace pausada');
    assert.equal(nueva.data.codigo, codigo);
    assert.equal(Number(nueva.data.tarifa_por_km_centavos), Number(igu.tarifa_por_km_centavos));

    // Pausada: todavía no acepta pedidos
    const cotPausada = await cotizar(adminService, com.id, PRB_ORIGEN, PRB_DESTINO);
    assert.equal(cotPausada.ok, false);
    assert.equal(cotPausada.error!.code, 'ORIGEN_FUERA_DE_ZONA');

    // Tarifas propias: el doble por km y otro mínimo
    const tarifaPrb = Number(igu.tarifa_por_km_centavos) * 2;
    const { data: upd } = await admin.rpc('admin_actualizar_ciudad', {
      p_ciudad_id: prbId,
      p_nombre: nombre,
      p_provincia: 'Misiones',
      p_centro_lat: PRB_CENTRO.lat,
      p_centro_lng: PRB_CENTRO.lng,
      p_zoom: 13,
      p_tarifa_por_km_centavos: tarifaPrb,
      p_precio_minimo_centavos: 100000,
      p_porcentaje_comision: 10,
      p_recargo_franja_centavos: 0,
      p_cargo_cancelacion_centavos: 50000,
      p_franjas_criticas: [],
    });
    assert.equal(upd.ok, true, JSON.stringify(upd));
    assert.equal(upd.data.zoom, 13);

    const { data: act } = await admin.rpc('admin_cambiar_estado_ciudad', { p_ciudad_id: prbId, p_activa: true });
    assert.equal(act.ok, true, JSON.stringify(act));

    const cotPrb = await cotizar(adminService, com.id, PRB_ORIGEN, PRB_DESTINO);
    assert.equal(cotPrb.ok, true, JSON.stringify(cotPrb));
    const { data: cotPrbRow } = await adminService
      .from('cotizaciones')
      .select('ciudad_id, distancia_m, precio_base_centavos, comision_centavos')
      .eq('id', cotPrb.data!.cotizacion_id as string)
      .single();
    assert.equal(cotPrbRow!.ciudad_id, prbId);
    const basePrb = Math.max(100000, Math.round((cotPrbRow!.distancia_m / 1000) * tarifaPrb));
    assert.equal(Number(cotPrbRow!.precio_base_centavos), basePrb, 'usa las tarifas de la ciudad');
    assert.equal(Number(cotPrbRow!.comision_centavos), Math.round(basePrb * 0.1));

    // Punto de prueba del editor
    const { data: pIn } = await admin.rpc('admin_punto_en_ciudad', { p_ciudad_id: prbId, p_lat: PRB_ORIGEN.lat, p_lng: PRB_ORIGEN.lng });
    assert.equal(pIn.data.en_zona, true);
    const { data: pOut } = await admin.rpc('admin_punto_en_ciudad', { p_ciudad_id: prbId, p_lat: IGU_ORIGEN.lat, p_lng: IGU_ORIGEN.lng });
    assert.equal(pOut.data.en_zona, false);

    // Zona superpuesta con una ciudad activa: no se puede activar
    const codigoSup = `Q${codigo.slice(1)}`;
    const { data: sup } = await admin.rpc('admin_crear_ciudad', {
      ...crearArgs,
      p_codigo: codigoSup,
      p_nombre: `Superpuesta ${sufijo}`,
      p_centro_lat: IGU_ORIGEN.lat,
      p_centro_lng: IGU_ORIGEN.lng,
    });
    assert.equal(sup.ok, true, JSON.stringify(sup));
    creadas.push(sup.data.id);
    const { data: supAct } = await admin.rpc('admin_cambiar_estado_ciudad', { p_ciudad_id: sup.data.id, p_activa: true });
    assert.equal(supAct.ok, false);
    assert.equal(supAct.error.code, 'ZONA_SUPERPUESTA');

    // El código no se cambia
    const { error: codUpdErr } = await adminService.from('ciudades').update({ codigo: 'ZZZ' }).eq('id', prbId);
    assert.ok(codUpdErr, 'el código es fijo');

    console.log('3. AC-003: fuera de zona y destino en otra ciudad...');
    const cotFuera = await cotizar(adminService, com.id, FUERA, FUERA);
    assert.equal(cotFuera.ok, false);
    assert.equal(cotFuera.error!.code, 'ORIGEN_FUERA_DE_ZONA');
    assert.equal(cotFuera.error!.message, 'Todavía no llegamos a tu zona.');

    const cotEntre = await cotizar(adminService, com.id, IGU_ORIGEN, PRB_DESTINO);
    assert.equal(cotEntre.ok, false);
    assert.equal(cotEntre.error!.code, 'DESTINO_FUERA_DE_ZONA');
    assert.match(cotEntre.error!.message, /Puerto Iguazú/);

    const { data: zonaPrb } = await com.client.rpc('punto_en_zona_servicio', { p_lat: PRB_ORIGEN.lat, p_lng: PRB_ORIGEN.lng });
    assert.equal(zonaPrb.data.en_zona, true);
    assert.equal(zonaPrb.data.ciudad.codigo, codigo);
    const { data: zonaFuera } = await com.client.rpc('punto_en_zona_servicio', { p_lat: FUERA.lat, p_lng: FUERA.lng });
    assert.equal(zonaFuera.data.en_zona, false);

    const { data: activas2 } = await com.client.rpc('listar_ciudades_activas');
    const codigosActivos = (activas2 as Array<{ codigo: string }>).map((c) => c.codigo);
    assert.ok(codigosActivos.includes('IGU') && codigosActivos.includes(codigo));
    assert.ok(!codigosActivos.includes(codigoSup), 'las pausadas no se listan');

    console.log('4. AC-006: cada motociclista recibe sólo ofertas de la ciudad donde está...');
    const envPrb = await crearEnvio(adminService, com, PRB_ORIGEN, PRB_DESTINO, 'Paquete ciudad prueba');
    const envIgu = await crearEnvio(adminService, com, IGU_ORIGEN, IGU_DESTINO, 'Paquete Iguazú F12');
    const { data: envRows } = await adminService.from('envios').select('id, ciudad_id').in('id', [envPrb, envIgu]);
    assert.equal(envRows!.find((e) => e.id === envPrb)!.ciudad_id, prbId);
    assert.equal(envRows!.find((e) => e.id === envIgu)!.ciudad_id, igu.id);

    const estPrb = await ubicarMoto(motoPrb.client, PRB_MOTO);
    assert.equal(estPrb.en_zona, true);
    const estIgu = await ubicarMoto(motoIgu.client, IGU_MOTO);
    assert.equal(estIgu.en_zona, true);

    const ofPrb = await ofertasDe(motoPrb.client);
    assert.ok(ofPrb.includes(envPrb), 'la moto en la ciudad de prueba ve el envío de su ciudad');
    assert.ok(!ofPrb.includes(envIgu), 'y no el de Puerto Iguazú');
    const ofIgu = await ofertasDe(motoIgu.client);
    assert.ok(ofIgu.includes(envIgu));
    assert.ok(!ofIgu.includes(envPrb));

    // La moto se muda a Iguazú: deja de ver la oferta vieja de la ciudad de prueba
    await ubicarMoto(motoPrb.client, IGU_MOTO);
    const ofMudada = await ofertasDe(motoPrb.client);
    assert.ok(!ofMudada.includes(envPrb));
    assert.ok(ofMudada.includes(envIgu));
    await ubicarMoto(motoPrb.client, PRB_MOTO);

    console.log('5. AC-008: comprobante con el código de la ciudad...');
    const { data: acp } = await motoPrb.client.rpc('aceptar_envio', { p_envio_id: envPrb });
    assert.equal(acp.ok, true, JSON.stringify(acp));
    const { data: ent } = await admin.rpc('forzar_estado_admin', {
      p_envio_id: envPrb,
      p_estado_destino: 'entregado',
      p_motivo: 'Prueba F-12',
      p_liquidar: true,
      p_reembolsar: false,
    });
    assert.equal(ent.ok, true, JSON.stringify(ent));
    const { data: comp } = await com.client.rpc('obtener_comprobante_envio', { p_envio_id: envPrb });
    assert.equal(comp.ok, true, JSON.stringify(comp));
    assert.equal(
      comp.data.numero_comprobante,
      `ME-${codigo}-` + envPrb.replace(/-/g, '').slice(0, 8).toUpperCase()
    );

    console.log('6. AC-004: ciudad pausada no acepta pedidos y el envío en curso sigue...');
    const envCurso = await crearEnvio(adminService, com, PRB_ORIGEN, PRB_DESTINO, 'Paquete en curso');
    const cotAntesPausa = await cotizar(adminService, com.id, PRB_ORIGEN, PRB_DESTINO);
    assert.equal(cotAntesPausa.ok, true);
    const { data: acp2 } = await motoPrb.client.rpc('aceptar_envio', { p_envio_id: envCurso });
    assert.equal(acp2.ok, true, JSON.stringify(acp2));

    const { data: pausa } = await admin.rpc('admin_cambiar_estado_ciudad', { p_ciudad_id: prbId, p_activa: false });
    assert.equal(pausa.ok, true);

    const cotPausa = await cotizar(adminService, com.id, PRB_ORIGEN, PRB_DESTINO);
    assert.equal(cotPausa.ok, false);
    assert.equal(cotPausa.error!.code, 'ORIGEN_FUERA_DE_ZONA');
    const { data: crearPausa } = await com.client.rpc('crear_envio', {
      p_cotizacion_id: cotAntesPausa.data!.cotizacion_id,
      p_descripcion_paquete: 'No debería crearse',
      p_destinatario_nombre: 'Destinatario F12',
      p_destinatario_telefono: '3757412000',
    });
    assert.equal(crearPausa.ok, false);
    assert.equal(crearPausa.error.code, 'ORIGEN_FUERA_DE_ZONA');

    const { data: ret } = await motoPrb.client.rpc('retirar_envio', { p_envio_id: envCurso });
    assert.equal(ret.ok, true, `el envío en curso sigue: ${JSON.stringify(ret)}`);

    const { data: activas3 } = await com.client.rpc('listar_ciudades_activas');
    assert.ok(!(activas3 as Array<{ codigo: string }>).some((c) => c.codigo === codigo));

    // Cerrar el envío en curso para no dejar a la moto ocupada
    const { data: cierre } = await admin.rpc('forzar_estado_admin', {
      p_envio_id: envCurso,
      p_estado_destino: 'entregado',
      p_motivo: 'Cierre prueba F-12',
      p_liquidar: true,
      p_reembolsar: false,
    });
    assert.equal(cierre.ok, true, JSON.stringify(cierre));

    console.log('7. Configuración general sin tarifas...');
    const { data: cfgAdmin } = await admin.rpc('admin_obtener_config');
    assert.equal(cfgAdmin.ok, true);
    assert.equal('tarifa_por_km_centavos' in cfgAdmin.data, false);
    assert.equal('zona_servicio_geojson' in cfgAdmin.data, false);

    console.log('8. Panel de Administrador con filtro por ciudad...');
    const { data: lstPrb } = await admin.rpc('admin_listar_envios', { p_ciudad_id: prbId, p_limite: 100 });
    assert.equal(lstPrb.ok, true, JSON.stringify(lstPrb));
    const itemsPrb = lstPrb.data.items as Array<{ id: string; ciudad_codigo: string }>;
    assert.ok(itemsPrb.some((i) => i.id === envPrb));
    assert.ok(!itemsPrb.some((i) => i.id === envIgu), 'el filtro deja afuera a Puerto Iguazú');
    assert.ok(itemsPrb.every((i) => i.ciudad_codigo === codigo));
    const { data: lstTodas } = await admin.rpc('admin_listar_envios', { p_limite: 100 });
    const idsTodas = (lstTodas.data.items as Array<{ id: string }>).map((i) => i.id);
    assert.ok(idsTodas.includes(envPrb) && idsTodas.includes(envIgu), 'sin filtro se ven todas');
    const { data: resPrb } = await admin.rpc('admin_obtener_resumen_operativo', { p_ciudad_id: prbId });
    assert.equal(resPrb.ok, true, JSON.stringify(resPrb));
    const { count: buscandoPrb } = await adminService
      .from('envios')
      .select('id', { count: 'exact', head: true })
      .eq('ciudad_id', prbId)
      .eq('estado', 'buscando');
    assert.equal(resPrb.data.envios_buscando, buscandoPrb ?? 0);
    const { data: resNoAdmin } = await com.client.rpc('admin_obtener_resumen_operativo', { p_ciudad_id: prbId });
    assert.equal(resNoAdmin.ok, false);
    assert.equal(resNoAdmin.error.code, 'NO_AUTORIZADO');

    console.log('9. AC-006 (R-02): dos ciudades vecinas y una moto dentro del radio de ambos orígenes...');
    // Dos ciudades contiguas (cuadrados de ±0,02° que comparten un borde, sin superponerse).
    const VECINA = { lat: -31.0, lng: -60.0 };
    const letra = (n: number) => String.fromCharCode(65 + (n % 26));
    const codA = `V${letra(ts)}${letra(Math.floor(ts / 26))}`;
    const codB = `W${letra(ts)}${letra(Math.floor(ts / 26))}`;
    const idsVecinas: string[] = [];
    for (const [cod, lng] of [[codA, VECINA.lng], [codB, VECINA.lng + 0.04]] as const) {
      const { data: v } = await admin.rpc('admin_crear_ciudad', {
        p_codigo: cod,
        p_nombre: `Vecina ${cod} ${sufijo}`,
        p_provincia: 'Santa Fe',
        p_centro_lat: VECINA.lat,
        p_centro_lng: lng,
        p_copiar_tarifas_de: igu.id,
      });
      assert.equal(v.ok, true, JSON.stringify(v));
      creadas.push(v.data.id as string);
      idsVecinas.push(v.data.id as string);
      const { data: act } = await admin.rpc('admin_cambiar_estado_ciudad', { p_ciudad_id: v.data.id, p_activa: true });
      assert.equal(act.ok, true, `ciudades contiguas no se superponen: ${JSON.stringify(act)}`);
    }
    const origenA = { direccion: 'Origen vecina A', lat: VECINA.lat, lng: VECINA.lng + 0.017 };
    const destinoA = { direccion: 'Destino vecina A', lat: VECINA.lat + 0.005, lng: VECINA.lng + 0.005 };
    const origenB = { direccion: 'Origen vecina B', lat: VECINA.lat, lng: VECINA.lng + 0.023 };
    const destinoB = { direccion: 'Destino vecina B', lat: VECINA.lat + 0.005, lng: VECINA.lng + 0.035 };
    const motoEnA = { lat: VECINA.lat, lng: VECINA.lng + 0.019 };

    // La moto está dentro del radio inicial de los dos orígenes: sólo la ciudad decide.
    const { data: cfgRadio } = await adminService.from('config').select('radio_inicial_m').eq('id', 1).single();
    const metrosPorGradoLng = 111320 * Math.cos((VECINA.lat * Math.PI) / 180);
    const distA = Math.abs(motoEnA.lng - origenA.lng) * metrosPorGradoLng;
    const distB = Math.abs(motoEnA.lng - origenB.lng) * metrosPorGradoLng;
    assert.ok(distA < cfgRadio!.radio_inicial_m && distB < cfgRadio!.radio_inicial_m, `radio ${cfgRadio!.radio_inicial_m} m, distancias ${distA.toFixed(0)} y ${distB.toFixed(0)} m`);

    const envA = await crearEnvio(adminService, com, origenA, destinoA, 'Paquete vecina A');
    const envB = await crearEnvio(adminService, com, origenB, destinoB, 'Paquete vecina B');
    const { data: filasVecinas } = await adminService.from('envios').select('id, ciudad_id').in('id', [envA, envB]);
    assert.equal(filasVecinas!.find((e) => e.id === envA)!.ciudad_id, idsVecinas[0]);
    assert.equal(filasVecinas!.find((e) => e.id === envB)!.ciudad_id, idsVecinas[1]);

    await ubicarMoto(motoIgu.client, motoEnA);
    const ofVecina = await ofertasDe(motoIgu.client);
    assert.ok(ofVecina.includes(envA), 'recibe la oferta de su ciudad');
    assert.ok(!ofVecina.includes(envB), 'no recibe la de la ciudad vecina aunque esté dentro del radio');
    const { count: ofertasB } = await adminService
      .from('ofertas')
      .select('id', { count: 'exact', head: true })
      .eq('envio_id', envB)
      .eq('motociclista_id', motoIgu.id);
    assert.equal(ofertasB ?? 0, 0, 'trg_ofertas_misma_ciudad no deja crear la oferta');

    // Cancelar los envíos de prueba para no dejar pedidos buscando
    for (const id of [envA, envB]) {
      const { data: canc } = await admin.rpc('forzar_estado_admin', {
        p_envio_id: id,
        p_estado_destino: 'cancelado',
        p_motivo: 'Cierre prueba F-12 R-02',
        p_liquidar: false,
        p_reembolsar: false,
      });
      assert.equal(canc.ok, true, JSON.stringify(canc));
    }

    console.log('OK: Todas las aserciones de tests/f12-ciudades.test.ts pasaron.');
  } finally {
    // Dejar sólo Puerto Iguazú activa para el resto de las suites
    for (const id of creadas) {
      await adminService.from('ciudades').update({ activa: false }).eq('id', id);
    }
    for (const m of motos) {
      await m.client.rpc('actualizar_disponibilidad_y_ubicacion', {
        p_disponible: false,
        p_lat: IGU_MOTO.lat,
        p_lng: IGU_MOTO.lng,
        p_rumbo: 0,
      });
    }
  }
}

run().catch((err) => {
  console.error('FALLO en tests/f12-ciudades.test.ts:', err);
  process.exit(1);
});
