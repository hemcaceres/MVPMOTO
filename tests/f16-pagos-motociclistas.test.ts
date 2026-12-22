import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  enmascararValor,
  formatearCsvPagos,
  obtenerFinDeAyerBaIso,
  sanitizarCeldaCsv,
  validarAlias,
  validarCuilCuit,
  validarCvuCbu,
  validarDatosCobro,
} from '../modules/pagos-motociclista/validation';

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

/** Genera un CBU/CVU sintético de 22 dígitos con verificadores BCRA válidos. */
function generarCvuCbuValido(prefijo19: string, banco2?: string): string {
  const b1 = prefijo19.slice(0, 7).padEnd(7, '0');
  const w1 = [7, 1, 3, 9, 7, 1, 3];
  const s1 = [...b1].reduce((acc, ch, i) => acc + Number(ch) * w1[i], 0);
  const dv1 = (10 - (s1 % 10)) % 10;

  const b2 = (banco2 ?? prefijo19.slice(7)).slice(0, 13).padEnd(13, '0');
  const w2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];
  const s2 = [...b2].reduce((acc, ch, i) => acc + Number(ch) * w2[i], 0);
  const dv2 = (10 - (s2 % 10)) % 10;

  return `${b1}${dv1}${b2}${dv2}`;
}

/** Genera un CUIL/CUIT sintético válido de 11 dígitos. */
function generarCuilValido(prefijo10: string): string {
  const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const s = [...prefijo10].reduce((acc, ch, i) => acc + Number(ch) * w[i], 0);
  const resto = s % 11;
  assert.notEqual(resto, 1, 'Elegí un prefijo cuyo resto no sea 1');
  const dv = resto === 0 ? 0 : 11 - resto;
  return `${prefijo10}${dv}`;
}

function runUnitTests() {
  const cvuValido = generarCvuCbuValido('00000310000000000001');
  const cbuValido = generarCvuCbuValido('01700990000000000001');
  const cuilValido = generarCuilValido('2030123456');

  // 1. CBU/CVU
  const rCvu = validarCvuCbu(cvuValido);
  assert.equal(rCvu.valido, true);
  if (rCvu.valido) assert.equal(rCvu.tipo, 'cvu');

  const rCbu = validarCvuCbu(cbuValido);
  assert.equal(rCbu.valido, true);
  if (rCbu.valido) assert.equal(rCbu.tipo, 'cbu');

  // Dígito verificador bloque 1 inválido
  const cvuDv1Mal = cvuValido.slice(0, 7) + ((Number(cvuValido[7]) + 1) % 10) + cvuValido.slice(8);
  assert.equal(validarCvuCbu(cvuDv1Mal).valido, false);

  // Dígito verificador bloque 2 inválido
  const cvuDv2Mal = cvuValido.slice(0, 21) + ((Number(cvuValido[21]) + 1) % 10);
  assert.equal(validarCvuCbu(cvuDv2Mal).valido, false);

  // Largo incorrecto
  assert.equal(validarCvuCbu('12345').valido, false);

  // 2. Alias
  assert.equal(validarAlias('moto.iguazu-01').valido, true);
  assert.equal(validarAlias('ab').valido, false);
  assert.equal(validarAlias('alias con espacio').valido, false);
  assert.equal(validarAlias('alias_invalido').valido, false);

  // 3. CUIL/CUIT
  assert.equal(validarCuilCuit(cuilValido).valido, true);
  const cuilMal = cuilValido.slice(0, 10) + ((Number(cuilValido[10]) + 1) % 10);
  assert.equal(validarCuilCuit(cuilMal).valido, false);
  assert.equal(validarCuilCuit('2030').valido, false);

  // 4. validarDatosCobro
  assert.equal(
    validarDatosCobro({ titularNombre: 'Juan Perez' }).valido,
    false,
    'Debe exigir CBU/CVU o alias'
  );
  assert.equal(
    validarDatosCobro({ alias: 'moto.iguazu-01', titularNombre: '   ' }).valido,
    false,
    'Debe exigir titular'
  );
  const soloAlias = validarDatosCobro({
    alias: 'moto.iguazu-01',
    titularNombre: 'Juan Perez',
    cuilCuit: cuilValido,
  });
  assert.equal(soloAlias.valido, true);
  if (soloAlias.valido) {
    assert.equal(soloAlias.tipo, 'alias');
    assert.equal(soloAlias.cvuCbu, null);
    assert.equal(soloAlias.cuilCuit, cuilValido);
  }

  // 5. Enmascarado
  assert.equal(enmascararValor(cvuValido), `****${cvuValido.slice(-4)}`);
  assert.equal(enmascararValor(''), null);

  // 6. Sanitización CSV (fórmulas) y sin DNI
  assert.equal(sanitizarCeldaCsv('=CMD|calc'), "'=CMD|calc");
  assert.equal(sanitizarCeldaCsv('+1+1'), "'+1+1");
  assert.equal(sanitizarCeldaCsv('-100'), "'-100");
  assert.equal(sanitizarCeldaCsv('@SUM(A1)'), "'@SUM(A1)");
  const csv = formatearCsvPagos([
    {
      nombre: '=EvilMoto',
      titularNombre: 'Juan "El Moto"',
      destinoTipo: 'cvu',
      destinoValor: cvuValido,
      cuilCuit: cuilValido,
      montoCentavos: 125050,
      estado: 'pagado',
      fecha: '2026-12-21T12:00:00Z',
      referenciaOperacion: 'OP-12345',
    },
  ]);
  assert.ok(csv.includes("'=EvilMoto"));
  assert.ok(csv.includes('"Juan ""El Moto"""'));
  assert.ok(csv.includes('1250.50'));
  assert.ok(!csv.toLowerCase().includes('dni'), 'El CSV no debe incluir columna DNI');

  // 7. Fin de ayer Buenos Aires
  const finAyer = obtenerFinDeAyerBaIso(new Date('2026-12-21T15:00:00.000Z'));
  assert.equal(finAyer, '2026-12-21T02:59:59.999Z');

  console.log('[OK] Tests unitarios puros F-16 (CBU/CVU, alias, CUIL, CSV, fechas BA) aprobados.');
}

async function signInAs(url: string, key: string, email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return client;
}

async function runIntegrationTests() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const pubKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !pubKey || !svcKey) {
    console.log('[SKIP] Integración F-16 omitida: faltan variables SUPABASE en .env.local.');
    return;
  }

  // Verificar si Supabase local responde antes de correr el suite completo
  try {
    const res = await fetch(`${url}/rest/v1/`, {
      headers: { apikey: pubKey },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok && res.status !== 401) {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (err) {
    console.log(
      `[SKIP] Integración F-16 omitida: Supabase local no disponible (${err instanceof Error ? err.message : String(err)}).`
    );
    return;
  }

  const adminSvc = createClient(url, svcKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const password = 'TestPassword123!';
  const suffix = Date.now();

  const cvu1 = generarCvuCbuValido('00000310000000000011');
  const cvu2 = generarCvuCbuValido('00000310000000000022');
  const cuil1 = generarCuilValido('2030123456');

  const mkUser = async (email: string) => {
    const { data, error } = await adminSvc.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.ifError(error);
    return { id: data.user!.id, client: await signInAs(url, pubKey, email, password) };
  };

  // Crear admin, moto1, moto2 y comercio
  const adminUser = await mkUser(`f16-admin-${suffix}@motoenvios.test`);
  await adminSvc.from('perfiles').insert({ id: adminUser.id, rol: 'admin', nombre: 'Admin F16' });

  const moto1 = await mkUser(`f16-moto1-${suffix}@motoenvios.test`);
  const { error: rm1 } = await moto1.client.rpc('registrar_motociclista', {
    p_nombre: 'Moto Uno F16',
    p_telefono: '+5493757000011',
    p_dni_numero: '30111222',
    p_dni_foto_path: `${moto1.id}/dni.png`,
    p_cvu_cbu: cvu1,
  });
  assert.ifError(rm1);

  const moto2 = await mkUser(`f16-moto2-${suffix}@motoenvios.test`);
  const { error: rm2 } = await moto2.client.rpc('registrar_motociclista', {
    p_nombre: 'Moto Dos F16',
    p_telefono: '+5493757000022',
    p_dni_numero: '30333444',
    p_dni_foto_path: `${moto2.id}/dni.png`,
    p_cvu_cbu: cvu2,
  });
  assert.ifError(rm2);

  const comercio = await mkUser(`f16-com-${suffix}@motoenvios.test`);
  const { error: rc } = await comercio.client.rpc('registrar_comercio', {
    p_nombre: 'Comercio F16',
    p_telefono: '+5493757000033',
    p_nombre_comercio: 'Tienda F16',
    p_direccion: 'Av. Victoria Aguirre 100',
    p_cuit: '20111222334',
    p_condicion_iva: 'Monotributo',
  });
  assert.ifError(rc);
  // F-17 (P-03): habilitar CC para fixture F-16.
  await adminSvc
    .from('comercios')
    .update({ cuenta_corriente_estado: 'habilitada' })
    .eq('perfil_id', comercio.id);

  // AC-001: sin titular no se puede cerrar pago
  const { data: sinDatosRes } = await adminUser.client.rpc('admin_cerrar_pago_motociclista', {
    p_perfil_id: moto1.id,
  });
  assert.equal((sinDatosRes as { ok: boolean; error: { code: string } }).ok, false);
  assert.equal((sinDatosRes as { error: { code: string } }).error.code, 'SIN_DATOS_COBRO');

  // Hallazgo de T-007 en producción: el action omitía p_cvu_cbu o p_alias cuando
  // venían vacíos y PostgREST no encontraba la función (sin default en SQL).
  // Se envían siempre, en null si faltan: solo alias y solo CBU/CVU deben guardar.
  const { data: soloAliasRes, error: soloAliasErr } = await moto1.client.rpc(
    'actualizar_datos_cobro',
    { p_cvu_cbu: null, p_alias: 'moto.solo.alias', p_titular_nombre: 'Moto Uno Titular' },
  );
  assert.ifError(soloAliasErr);
  assert.equal((soloAliasRes as { ok: boolean }).ok, true, 'Solo alias debe guardar');

  const { data: soloCvuRes, error: soloCvuErr } = await moto1.client.rpc(
    'actualizar_datos_cobro',
    { p_cvu_cbu: cvu1, p_alias: null, p_titular_nombre: 'Moto Uno Titular' },
  );
  assert.ifError(soloCvuErr);
  assert.equal((soloCvuRes as { ok: boolean }).ok, true, 'Solo CBU/CVU debe guardar');

  // AC-001: actualización válida + historial + aislamiento RLS
  const { data: updRes } = await moto1.client.rpc('actualizar_datos_cobro', {
    p_cvu_cbu: cvu1,
    p_alias: 'moto.uno.f16',
    p_titular_nombre: 'Moto Uno Titular',
    p_cuil_cuit: cuil1,
  });
  assert.equal((updRes as { ok: boolean }).ok, true);

  // Admin no puede editar datos de cobro
  const { data: adminEditRes } = await adminUser.client.rpc('actualizar_datos_cobro', {
    p_cvu_cbu: cvu2,
    p_alias: 'otro.alias',
    p_titular_nombre: 'Hack',
  });
  assert.equal((adminEditRes as { ok: boolean }).ok, false);

  // Otro moto y comercio no ven historial ni datos privados de moto1
  const { data: histMoto2 } = await moto2.client
    .from('motociclistas_datos_cobro_historial')
    .select('id')
    .eq('perfil_id', moto1.id);
  assert.equal((histMoto2 ?? []).length, 0);

  const { data: privCom } = await comercio.client
    .from('motociclistas_privado')
    .select('perfil_id')
    .eq('perfil_id', moto1.id);
  assert.equal((privCom ?? []).length, 0);

  // Un Comercio con un ajuste en movimientos NO debe aparecer en admin_saldos_motociclistas()
  const { data: ajCom } = await adminUser.client.rpc('admin_crear_ajuste_movimiento', {
    p_perfil_id: comercio.id,
    p_sentido: 'haber',
    p_monto_centavos: 150000,
    p_nota: 'Ajuste comercio prueba F16',
  });
  assert.equal((ajCom as { ok: boolean }).ok, true);

  const { data: saldosRes } = await adminUser.client.rpc('admin_saldos_motociclistas');
  assert.equal((saldosRes as { ok: boolean }).ok, true);
  const saldosItems = ((saldosRes as { data?: { items?: Array<{ perfil_id: string }> } }).data?.items ?? []);
  assert.equal(
    saldosItems.some((item) => item.perfil_id === comercio.id),
    false,
    'Un comercio con ajuste en movimientos no debe aparecer en admin_saldos_motociclistas()'
  );

  // AC-005: saldo negativo no se puede pagar; luego se compensa
  const { data: ajNeg } = await adminUser.client.rpc('admin_crear_ajuste_movimiento', {
    p_perfil_id: moto1.id,
    p_sentido: 'debe',
    p_monto_centavos: 50000,
    p_nota: 'Descuento prueba F16 (-$500)',
  });
  assert.equal((ajNeg as { ok: boolean }).ok, true);

  const { data: cerrarNeg } = await adminUser.client.rpc('admin_cerrar_pago_motociclista', {
    p_perfil_id: moto1.id,
  });
  assert.equal((cerrarNeg as { ok: boolean }).ok, false);
  assert.ok(
    String((cerrarNeg as { error: { message: string } }).error.message)
      .toLowerCase()
      .includes('saldo a favor de motoenvios')
  );

  // Ajuste positivo de $3.000 -> neto $2.500
  const { data: ajPos } = await adminUser.client.rpc('admin_crear_ajuste_movimiento', {
    p_perfil_id: moto1.id,
    p_sentido: 'haber',
    p_monto_centavos: 300000,
    p_nota: 'Crédito prueba F16 (+$3000)',
  });
  assert.equal((ajPos as { ok: boolean }).ok, true);

  // AC-003: dos cierres simultáneos -> exactamente uno gana (cero doble pago)
  const [c1, c2] = await Promise.all([
    adminUser.client.rpc('admin_cerrar_pago_motociclista', { p_perfil_id: moto1.id }),
    adminUser.client.rpc('admin_cerrar_pago_motociclista', { p_perfil_id: moto1.id }),
  ]);
  const r1 = c1.data as { ok: boolean; data?: { id: string; monto_centavos: number } };
  const r2 = c2.data as { ok: boolean; data?: { id: string; monto_centavos: number } };
  const ganadores = [r1, r2].filter((r) => r.ok);
  assert.equal(ganadores.length, 1, 'Solo uno de los dos cierres simultáneos debe prosperar');
  const pagoId = ganadores[0].data!.id;
  assert.equal(ganadores[0].data!.monto_centavos, 250000);

  // Anular pago por_transferir -> libera movimientos
  const { data: anularRes } = await adminUser.client.rpc('admin_anular_pago_motociclista', {
    p_pago_id: pagoId,
    p_motivo: 'Error de prueba',
  });
  assert.equal((anularRes as { ok: boolean }).ok, true);

  // Volver a cerrar y confirmar pago
  const { data: cierre2 } = await adminUser.client.rpc('admin_cerrar_pago_motociclista', {
    p_perfil_id: moto1.id,
  });
  const pagoId2 = (cierre2 as { ok: boolean; data: { id: string } }).data.id;

  const { data: confRes } = await adminUser.client.rpc('admin_confirmar_pago_motociclista', {
    p_pago_id: pagoId2,
    p_referencia: 'MP-OP-998877',
  });
  assert.equal((confRes as { ok: boolean }).ok, true);

  // No se puede anular un pago pagado
  const { data: anularPagado } = await adminUser.client.rpc('admin_anular_pago_motociclista', {
    p_pago_id: pagoId2,
    p_motivo: 'Intento inválido',
  });
  assert.equal((anularPagado as { ok: boolean }).ok, false);
  assert.equal((anularPagado as { error: { code: string } }).error.code, 'PAGO_YA_PAGADO');

  // AC-006: P-06 estricto en vista del motociclista
  const { data: vistaMoto } = await moto1.client.rpc('obtener_pagos_motociclista');
  const vistaJson = JSON.stringify(vistaMoto);
  assert.equal((vistaMoto as { ok: boolean }).ok, true);
  assert.ok(!vistaJson.includes('cobrado_centavos'));
  assert.ok(!vistaJson.includes('comision_centavos'));
  assert.ok(!vistaJson.includes('costo_mp_centavos'));
  assert.ok(!vistaJson.includes('neto_plataforma_centavos'));
  assert.ok(!vistaJson.includes('destinatario_telefono'));

  // Outbox contiene tarea 'pago_motociclista_confirmado'
  const { data: tareas } = await adminSvc
    .from('tareas_salientes')
    .select('id, tipo, destinatario_id, payload')
    .eq('clave_idempotencia', `pago_motociclista_confirmado:${pagoId2}`);
  assert.equal((tareas ?? []).length, 1);
  assert.equal(tareas![0].tipo, 'pago_motociclista_confirmado');

  // Costo MP
  const { data: cmpRes } = await adminUser.client.rpc('admin_actualizar_costo_mp', {
    p_porcentaje: 4.5,
  });
  assert.equal((cmpRes as { ok: boolean }).ok, true);

  // CSV export (sin DNI)
  const hoy = new Date().toISOString().slice(0, 10);
  const { data: expRes } = await adminUser.client.rpc('admin_exportar_pagos_motociclistas', {
    p_desde: hoy,
    p_hasta: hoy,
  });
  assert.equal((expRes as { ok: boolean }).ok, true);
  assert.ok(!JSON.stringify(expRes).toLowerCase().includes('dni'));

  // ERR-F16-R02: tras confirmar el pago, ultimo_cambio_datos_en vuelve a null hasta un cambio nuevo
  const { data: detDespuesPago } = await adminUser.client.rpc('admin_detalle_saldo_motociclista', {
    p_perfil_id: moto1.id,
  });
  assert.equal((detDespuesPago as { ok: boolean }).ok, true);
  assert.equal(
    (detDespuesPago as { data: { ultimo_cambio_datos_en: string | null } }).data.ultimo_cambio_datos_en,
    null,
    'ERR-F16-R02: el aviso de cambio de datos debe apagarse luego de pagar'
  );

  // Un cambio nuevo vuelve a encender ultimo_cambio_datos_en
  const { data: updRes2 } = await moto1.client.rpc('actualizar_datos_cobro', {
    p_cvu_cbu: cvu1,
    p_alias: 'moto.uno.nuevo',
    p_titular_nombre: 'Moto Uno Titular',
    p_cuil_cuit: cuil1,
  });
  assert.equal((updRes2 as { ok: boolean }).ok, true);
  const { data: detNuevoCambio } = await adminUser.client.rpc('admin_detalle_saldo_motociclista', {
    p_perfil_id: moto1.id,
  });
  assert.ok(
    (detNuevoCambio as { data: { ultimo_cambio_datos_en: string | null } }).data.ultimo_cambio_datos_en,
    'ERR-F16-R02: un cambio posterior al pago debe volver a mostrar el aviso'
  );

  // ERR-F16-R03: corte_generado_en y validación p_monto_esperado_centavos (MONTO_CAMBIO)
  const { data: ajR03a } = await adminUser.client.rpc('admin_crear_ajuste_movimiento', {
    p_perfil_id: moto1.id,
    p_sentido: 'haber',
    p_monto_centavos: 100000,
    p_nota: 'Ajuste R03 antes del detalle',
  });
  assert.equal((ajR03a as { ok: boolean }).ok, true);

  const { data: detR03 } = await adminUser.client.rpc('admin_detalle_saldo_motociclista', {
    p_perfil_id: moto1.id,
  });
  const corteGen = (detR03 as { data: { corte_generado_en: string; totales: { saldo_sin_pagar_centavos: number } } }).data.corte_generado_en;
  assert.ok(corteGen, 'admin_detalle_saldo_motociclista debe devolver corte_generado_en');

  // Movimiento posterior al corte_generado_en no entra si se respeta p_hasta
  const { data: ajR03b } = await adminUser.client.rpc('admin_crear_ajuste_movimiento', {
    p_perfil_id: moto1.id,
    p_sentido: 'haber',
    p_monto_centavos: 50000,
    p_nota: 'Ajuste R03 posterior al detalle',
  });
  assert.equal((ajR03b as { ok: boolean }).ok, true);

  const { data: cierreMontoMal } = await adminUser.client.rpc('admin_cerrar_pago_motociclista', {
    p_perfil_id: moto1.id,
    p_hasta: null,
    p_monto_esperado_centavos: 100000,
  });
  assert.equal((cierreMontoMal as { ok: boolean }).ok, false);
  assert.equal((cierreMontoMal as { error: { code: string } }).error.code, 'MONTO_CAMBIO');

  const { data: cierreExacto } = await adminUser.client.rpc('admin_cerrar_pago_motociclista', {
    p_perfil_id: moto1.id,
    p_hasta: corteGen,
    p_monto_esperado_centavos: 100000,
  });
  assert.equal((cierreExacto as { ok: boolean }).ok, true);
  assert.equal(
    (cierreExacto as { data: { monto_centavos: number } }).data.monto_centavos,
    100000,
    'ERR-F16-R03: no debe incluir movimientos posteriores a corte_generado_en'
  );

  // ERR-F16-R01: asientos cubiertos por liquidación semanal ya transferida quedan excluidos de F-16
  await moto2.client.rpc('actualizar_datos_cobro', {
    p_cvu_cbu: cvu2,
    p_alias: 'moto.dos.f16',
    p_titular_nombre: 'Moto Dos Titular',
    p_cuil_cuit: cuil1,
  });
  const fechaSemanaPasadaIso = '2026-12-09T15:00:00.000Z';
  const { error: insMovErr } = await adminSvc.from('movimientos').insert({
    perfil_id: moto2.id,
    tipo: 'ajuste',
    sentido: 'haber',
    monto_centavos: 75000,
    nota: 'Ajuste semana ya transferida R01',
    creado_en: fechaSemanaPasadaIso,
  });
  assert.ifError(insMovErr);

  const { error: insLiqErr } = await adminSvc.from('liquidaciones').insert({
    perfil_id: moto2.id,
    tipo: 'motociclista',
    periodo: '[2026-12-07,2026-12-14)',
    monto_centavos: 75000,
    transferido_en: '2026-12-15T12:00:00.000Z',
    referencia: 'TRANSF-HIST-R01',
  });
  assert.ifError(insLiqErr);

  const { data: saldosR01 } = await adminUser.client.rpc('admin_saldos_motociclistas');
  const itemsR01 = ((saldosR01 as { data?: { items?: Array<{ perfil_id: string }> } }).data?.items ?? []);
  assert.equal(
    itemsR01.some((i) => i.perfil_id === moto2.id),
    false,
    'ERR-F16-R01: moto2 con todo en liquidación semanal transferida no debe aparecer en admin_saldos_motociclistas'
  );
  const { data: detR01 } = await adminUser.client.rpc('admin_detalle_saldo_motociclista', {
    p_perfil_id: moto2.id,
  });
  assert.equal(
    (detR01 as { data: { totales: { saldo_sin_pagar_centavos: number } } }).data.totales.saldo_sin_pagar_centavos,
    0,
    'ERR-F16-R01: detalle debe excluir asiento de liquidación semanal transferida'
  );
  const { data: cerrarR01 } = await adminUser.client.rpc('admin_cerrar_pago_motociclista', {
    p_perfil_id: moto2.id,
  });
  assert.equal((cerrarR01 as { ok: boolean }).ok, false);
  const { data: vistaMoto2R01 } = await moto2.client.rpc('obtener_pagos_motociclista');
  assert.equal(
    (vistaMoto2R01 as { data: { saldo_sin_pagar_centavos: number } }).data.saldo_sin_pagar_centavos,
    0,
    'ERR-F16-R01: obtener_pagos_motociclista debe excluir asiento de liquidación semanal transferida'
  );

  console.log('[OK] Tests de integración F-16 aprobados contra Supabase local.');
}

async function main() {
  loadEnvLocal();
  runUnitTests();
  if (!process.argv.includes('--unit-only')) {
    await runIntegrationTests();
  }
}

main().catch((err) => {
  console.error('[FAIL] f16-pagos-motociclistas:', err);
  process.exit(1);
});
