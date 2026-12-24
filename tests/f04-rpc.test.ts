import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { calcularRuta } from '../integrations/ors';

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
const SEED_IDS = {
  comercio: '00000000-0000-4000-8000-000000000002',
  moto1: '00000000-0000-4000-8000-000000000004',
  moto2: '00000000-0000-4000-8000-000000000005',
};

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
const PUNTO_MOTO_2 = { lat: -25.601, lng: -54.575 };

async function signInAs(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL!, PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password: TEST_PASSWORD });
  assert.ifError(error);
  if (data.session?.access_token) {
    await client.realtime.setAuth(data.session.access_token);
  }
  return client;
}

async function crearEnvioBuscando(
  comercio: SupabaseClient,
  descripcion: string,
  createdCotIds: string[],
  createdEnvIds: string[]
): Promise<{ envioId: string; pinVisible: string }> {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const {
    data: { user },
  } = await comercio.auth.getUser();
  assert.ok(user, 'Se requiere usuario comercio autenticado');

  const ruta = await calcularRuta(ORIGEN, DESTINO);
  const { data: cot, error: cotErr } = await adminService.rpc('cotizar_envio', {
    p_cliente_id: user.id,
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
  createdCotIds.push(cot.data.cotizacion_id);

  const { data: env, error: envErr } = await comercio.rpc('crear_envio', {
    p_cotizacion_id: cot.data.cotizacion_id,
    p_descripcion_paquete: descripcion,
    p_destinatario_nombre: 'Destinatario F04',
    p_destinatario_telefono: '+5493757000099',
  });
  assert.ifError(envErr);
  assert.equal(env.ok, true);
  createdEnvIds.push(env.data.envio_id);
  return {
    envioId: env.data.envio_id as string,
    pinVisible: env.data.pin_visible as string,
  };
}

function pinDistinto(pin: string): string {
  return pin === '0000' ? '9999' : '0000';
}

async function run() {
  const adminService = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const comercio = await signInAs('comercio@motomandado.test');
  const moto1 = await signInAs('moto1@motomandado.test');
  const moto2 = await signInAs('moto2@motomandado.test');

  const createdCotIds: string[] = [];
  const createdEnvIds: string[] = [];

  try {
    console.log('1. Verificando transiciones inválidas, retiro y aislamiento DEC-07...');
    await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
      p_disponible: true,
      p_lat: PUNTO_MOTO.lat,
      p_lng: PUNTO_MOTO.lng,
    });

    const { envioId: e1, pinVisible: pin1 } = await crearEnvioBuscando(
      comercio,
      'Paquete F04 bloqueo',
      createdCotIds,
      createdEnvIds
    );

    // En buscando, no se puede retirar/entregar/no_entregar y seguimiento oculta moto
    const { data: segBuscando } = await comercio.rpc('obtener_seguimiento_vivo_cliente', {
      p_envio_id: e1,
    });
    assert.equal(segBuscando.estado, 'buscando');
    assert.equal(segBuscando.motociclista_telefono, null);
    assert.equal(segBuscando.motociclista_lat, null);

    const { data: retBuscando } = await moto1.rpc('retirar_envio', { p_envio_id: e1 });
    assert.equal(retBuscando.ok, false);

    // Aceptar con moto1
    const { data: acp1 } = await moto1.rpc('aceptar_envio', { p_envio_id: e1 });
    assert.equal(acp1.ok, true);

    // En aceptado, no se puede entregar ni no_entregar; moto2 no puede retirar
    const { data: entAntes } = await moto1.rpc('entregar_envio', { p_envio_id: e1, p_pin: pin1 });
    assert.equal(entAntes.ok, false);
    assert.equal(entAntes.error.code, 'ESTADO_INVALIDO');

    const { data: noEntAntes } = await moto1.rpc('no_entregar_envio', { p_envio_id: e1 });
    assert.equal(noEntAntes.ok, false);
    assert.equal(noEntAntes.error.code, 'ESTADO_INVALIDO');

    const { data: retAjeno } = await moto2.rpc('retirar_envio', { p_envio_id: e1 });
    assert.equal(retAjeno.ok, false);
    assert.equal(retAjeno.error.code, 'NO_AUTORIZADO');

    // En aceptado, obtener_envio_activo_motociclista NO expone destinatario_telefono ni PIN
    const { data: actAceptado } = await moto1.rpc('obtener_envio_activo_motociclista');
    assert.equal(actAceptado.id, e1);
    assert.equal('destinatario_telefono' in actAceptado, false);
    assert.equal('pin_visible' in actAceptado, false);
    assert.equal('pin_hash' in actAceptado, false);
    assert.ok(actAceptado.comercio_nombre);

    // Retirar con moto1
    const { data: ret1 } = await moto1.rpc('retirar_envio', { p_envio_id: e1 });
    assert.equal(ret1.ok, true);
    assert.equal(ret1.data.estado, 'retirado');
    assert.ok(ret1.data.retirado_en);

    // En retirado, obtener_envio_activo_motociclista incluye destinatario_telefono pero nunca PIN
    const { data: actRetirado } = await moto1.rpc('obtener_envio_activo_motociclista');
    assert.equal(actRetirado.estado, 'retirado');
    assert.equal(actRetirado.destinatario_telefono, '+5493757000099');
    assert.equal('pin_visible' in actRetirado, false);
    assert.equal('pin_hash' in actRetirado, false);

    // Seguimiento vivo cliente expone teléfono y coords en retirado
    const { data: segRetirado } = await comercio.rpc('obtener_seguimiento_vivo_cliente', {
      p_envio_id: e1,
    });
    assert.equal(segRetirado.estado, 'retirado');
    assert.equal(segRetirado.motociclista_id, SEED_IDS.moto1);
    assert.ok(segRetirado.motociclista_telefono);
    assert.equal(typeof segRetirado.motociclista_lat, 'number');

    console.log('2. Verificando formato inválido sin quemar intento, intentos 1..5 y bloqueo persistente...');
    const { data: fmtBad } = await moto1.rpc('entregar_envio', { p_envio_id: e1, p_pin: '12ab' });
    assert.equal(fmtBad.ok, false);
    assert.equal(fmtBad.error.code, 'PIN_FORMATO_INVALIDO');

    const { data: pinPostFmt } = await adminService
      .from('envio_pines')
      .select('intentos_fallidos')
      .eq('envio_id', e1)
      .single();
    assert.equal(pinPostFmt?.intentos_fallidos, 0, 'Formato inválido no debe quemar intento');

    const malo = pinDistinto(pin1);
    for (let i = 1; i <= 4; i++) {
      const { data: resFallo } = await moto1.rpc('entregar_envio', { p_envio_id: e1, p_pin: malo });
      assert.equal(resFallo.ok, false);
      assert.equal(resFallo.error.code, 'PIN_INCORRECTO');
      assert.equal(resFallo.data.intentos_fallidos, i);
      assert.equal(resFallo.data.intentos_restantes, 5 - i);
      assert.equal(resFallo.data.pin_bloqueado, false);
    }

    // 5to intento -> PIN_BLOQUEADO
    const { data: resBloq } = await moto1.rpc('entregar_envio', { p_envio_id: e1, p_pin: malo });
    assert.equal(resBloq.ok, false);
    assert.equal(resBloq.error.code, 'PIN_BLOQUEADO');
    assert.equal(resBloq.data.intentos_fallidos, 5);
    assert.equal(resBloq.data.pin_bloqueado, true);

    // Incluso con PIN correcto posterior, sigue bloqueado
    const { data: resCorrectoBloq } = await moto1.rpc('entregar_envio', {
      p_envio_id: e1,
      p_pin: pin1,
    });
    assert.equal(resCorrectoBloq.ok, false);
    assert.equal(resCorrectoBloq.error.code, 'PIN_BLOQUEADO');

    const { data: segBloq } = await comercio.rpc('obtener_seguimiento_vivo_cliente', {
      p_envio_id: e1,
    });
    assert.equal(segBloq.pin_bloqueado, true);

    console.log('3. Verificando no_entregar_envio tras PIN_BLOQUEADO (conservando disponible)...');
    const { data: noEnt } = await moto1.rpc('no_entregar_envio', {
      p_envio_id: e1,
      p_motivo: 'PIN bloqueado en destino',
    });
    assert.equal(noEnt.ok, true);
    assert.equal(noEnt.data.estado, 'no_entregado');
    assert.ok(noEnt.data.finalizado_en);
    assert.equal(typeof noEnt.data.origen_lat, 'number');
    assert.equal(typeof noEnt.data.origen_lng, 'number');

    // disponible se conserva sin cambios (Opción B)
    const { data: estadoPostNoEnt } = await moto1.rpc('obtener_estado_motociclista');
    assert.equal(estadoPostNoEnt.disponible, true);

    // F-07: no_entregar_envio liquida 3 asientos (ganancia_motociclista, comision, cargo_cuenta_corriente)
    const { data: movsNoEnt } = await adminService
      .from('movimientos')
      .select('id')
      .eq('envio_id', e1);
    assert.equal(movsNoEnt?.length ?? 0, 3);

    // Cliente ve datos sensibles ocultos tras cierre
    const { data: segPostNoEnt } = await comercio.rpc('obtener_seguimiento_vivo_cliente', {
      p_envio_id: e1,
    });
    assert.equal(segPostNoEnt.estado, 'no_entregado');
    assert.equal(segPostNoEnt.motociclista_telefono, null);
    assert.equal(segPostNoEnt.motociclista_lat, null);

    console.log('4. Verificando entrega exitosa con PIN correcto y fix FOUND en reportar_ubicacion...');
    const { envioId: e2, pinVisible: pin2 } = await crearEnvioBuscando(
      comercio,
      'Paquete F04 entrega ok',
      createdCotIds,
      createdEnvIds
    );
    const { data: acp2 } = await moto1.rpc('aceptar_envio', { p_envio_id: e2 });
    assert.equal(acp2.ok, true);

    // Simular disponible = false con envío activo -> reportar_ubicacion_motociclista debe seguir funcionando
    await adminService
      .from('motociclistas')
      .update({ disponible: false })
      .eq('perfil_id', SEED_IDS.moto1);
    const { data: repActivo } = await moto1.rpc('reportar_ubicacion_motociclista', {
      p_lat: PUNTO_MOTO_2.lat,
      p_lng: PUNTO_MOTO_2.lng,
      p_rumbo: 90,
    });
    assert.equal(repActivo.ok, true, 'Debe permitir reportar ubicación con envío activo aunque disponible=false');

    const { data: ret2 } = await moto1.rpc('retirar_envio', { p_envio_id: e2 });
    assert.equal(ret2.ok, true);

    const { data: ent2 } = await moto1.rpc('entregar_envio', { p_envio_id: e2, p_pin: pin2 });
    assert.equal(ent2.ok, true);
    assert.equal(ent2.data.estado, 'entregado');
    assert.ok(ent2.data.finalizado_en);
    assert.ok(ent2.data.ganancia_motociclista_centavos > 0);
    // ERR-F16-04 / REV-ERR-F16-04-R01 (0037): el Motociclista no recibe el precio del cliente ni la comisión.
    assert.equal('precio_centavos' in ent2.data, false, 'entregar_envio no debe devolver precio_centavos');
    assert.equal('comision_centavos' in ent2.data, false, 'entregar_envio no debe devolver comision_centavos');

    // F-07: entregar_envio liquida 3 asientos (ganancia_motociclista, comision, cargo_cuenta_corriente)
    const { data: movsEnt2 } = await adminService
      .from('movimientos')
      .select('id')
      .eq('envio_id', e2);
    assert.equal(movsEnt2?.length ?? 0, 3);

    // Sin disponible ni envío activo, reportar_ubicacion_motociclista rechaza
    const { data: repInactivo } = await moto1.rpc('reportar_ubicacion_motociclista', {
      p_lat: PUNTO_MOTO.lat,
      p_lng: PUNTO_MOTO.lng,
    });
    assert.equal(repInactivo.ok, false);
    assert.equal(repInactivo.error.code, 'MOTOCICLISTA_NO_DISPONIBLE');

    console.log('5. Verificando suscripción Realtime Postgres Changes sobre envios y ubicaciones...');
    let envioRtEstado: string | null = null;
    let ubicacionRtRecibida = false;
    let comercioPayloads: Array<Record<string, unknown>> = [];
    let motoPayloads: Array<Record<string, unknown>> = [];

    for (let attempt = 1; attempt <= 3; attempt++) {
      await moto1.rpc('actualizar_disponibilidad_y_ubicacion', {
        p_disponible: true,
        p_lat: PUNTO_MOTO.lat,
        p_lng: PUNTO_MOTO.lng,
      });

      const { envioId: eRt, pinVisible: pinRt } = await crearEnvioBuscando(
        comercio,
        `Paquete F04 Realtime #${attempt}`,
        createdCotIds,
        createdEnvIds
      );

      envioRtEstado = null;
      ubicacionRtRecibida = false;
      comercioPayloads = [];
      motoPayloads = [];

      const channel = comercio.channel(`test-f04-rt-${Date.now()}-${attempt}`);
      const motoChannel = moto1.channel(`test-f04-moto-rt-${Date.now()}-${attempt}`);
      try {
        await Promise.all([
          new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(() => {
              reject(new Error('Timeout esperando suscripción Realtime cliente'));
            }, 10_000);

            channel
              .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'envios', filter: `id=eq.${eRt}` },
                (payload) => {
                  const nuevo = (payload.new ?? {}) as Record<string, unknown>;
                  comercioPayloads.push(nuevo);
                  if (typeof nuevo.estado === 'string') {
                    envioRtEstado = nuevo.estado;
                  }
                }
              )
              .on(
                'postgres_changes',
                {
                  event: '*',
                  schema: 'public',
                  table: 'ubicaciones',
                  filter: `motociclista_id=eq.${SEED_IDS.moto1}`,
                },
                () => {
                  ubicacionRtRecibida = true;
                }
              )
              .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                  clearTimeout(timeout);
                  resolve();
                }
              });
          }),
          new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(() => {
              reject(new Error('Timeout esperando suscripción Realtime moto'));
            }, 10_000);

            motoChannel
              .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'envios', filter: `id=eq.${eRt}` },
                (payload) => {
                  const nuevo = (payload.new ?? {}) as Record<string, unknown>;
                  motoPayloads.push(nuevo);
                }
              )
              .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                  clearTimeout(timeout);
                  resolve();
                }
              });
          }),
        ]);

        const { data: acpRt } = await moto1.rpc('aceptar_envio', { p_envio_id: eRt });
        assert.equal(acpRt.ok, true);

        const { data: ubiRt } = await moto1.rpc('reportar_ubicacion_motociclista', {
          p_lat: -25.603 - attempt * 0.0005,
          p_lng: -54.576 - attempt * 0.0005,
          p_rumbo: 180,
        });
        assert.equal(ubiRt.ok, true);

        const deadline = Date.now() + 10_000;
        while (Date.now() < deadline && (envioRtEstado !== 'aceptado' || !ubicacionRtRecibida)) {
          await new Promise((r) => setTimeout(r, 150));
        }

        if (envioRtEstado === 'aceptado' && ubicacionRtRecibida) {
          const { data: retRt } = await moto1.rpc('retirar_envio', { p_envio_id: eRt });
          assert.equal(retRt.ok, true);

          const deadlineRet = Date.now() + 10_000;
          while (
            Date.now() < deadlineRet &&
            (!comercioPayloads.some((p) => p.estado === 'retirado') ||
              !motoPayloads.some((p) => p.estado === 'retirado'))
          ) {
            await new Promise((r) => setTimeout(r, 150));
          }

          const { data: entRt } = await moto1.rpc('entregar_envio', {
            p_envio_id: eRt,
            p_pin: pinRt,
          });
          assert.equal(entRt.ok, true);

          const deadlineEnt = Date.now() + 10_000;
          while (
            Date.now() < deadlineEnt &&
            !comercioPayloads.some((p) => p.estado === 'entregado')
          ) {
            await new Promise((r) => setTimeout(r, 150));
          }
          break;
        }
      } finally {
        await comercio.removeChannel(channel);
        await moto1.removeChannel(motoChannel);
        // Liberar envío si quedó aceptado para permitir reintento limpio
        await adminService
          .from('envios')
          .update({ estado: 'cancelado' })
          .eq('id', eRt)
          .in('estado', ['buscando', 'aceptado', 'retirado']);
      }

      if (attempt < 3) {
        console.log(`   Reintentando Realtime (intento ${attempt}/3 tras warmup)...`);
        await new Promise((r) => setTimeout(r, 1500));
      }
    }

    assert.equal(
      comercioPayloads.some((p) => p.estado === 'aceptado'),
      true,
      'Realtime debe entregar UPDATE aceptado de envios al cliente'
    );
    assert.equal(
      comercioPayloads.some((p) => p.estado === 'retirado'),
      true,
      'Realtime debe entregar UPDATE retirado de envios al cliente'
    );
    assert.equal(
      comercioPayloads.some((p) => p.estado === 'entregado'),
      true,
      'Realtime debe entregar UPDATE entregado de envios al cliente'
    );
    assert.equal(
      motoPayloads.some((p) => p.estado === 'retirado'),
      true,
      'Realtime debe entregar UPDATE retirado de envios al motociclista'
    );
    assert.equal(ubicacionRtRecibida, true, 'Realtime debe entregar evento de ubicaciones al cliente');

    for (const payload of [...comercioPayloads, ...motoPayloads]) {
      assert.equal(
        'destinatario_telefono' in payload,
        false,
        'Issue #9 p.1: payload Realtime de envios NO debe incluir destinatario_telefono'
      );
      assert.equal(typeof payload.estado, 'string', 'payload Realtime debe incluir estado');
      assert.equal(
        typeof payload.cargo_cancelacion_centavos,
        'number',
        'payload Realtime debe incluir cargo_cancelacion_centavos'
      );
    }

    console.log('OK: Todas las aserciones RPC y Realtime de F-04 pasaron.');
  } finally {
    await comercio.removeAllChannels();
    await comercio.realtime.disconnect();
    await moto1.removeAllChannels();
    await moto1.realtime.disconnect();
    if (createdEnvIds.length > 0) {
      const { data: conMovs, error: movsErr } = await adminService
        .from('movimientos')
        .select('envio_id')
        .in('envio_id', createdEnvIds);
      assert.ifError(movsErr);
      const bloqueados = new Set((conMovs ?? []).map((m) => m.envio_id));
      const eliminables = createdEnvIds.filter((id) => !bloqueados.has(id));
      if (eliminables.length > 0) {
        const { error: delErr } = await adminService.from('envios').delete().in('id', eliminables);
        assert.ifError(delErr);
      }
    }
    for (const id of createdCotIds) {
      await adminService.from('cotizaciones').delete().eq('id', id);
    }
    await adminService
      .from('motociclistas')
      .update({ disponible: true, suspendido_admin: false, suspendido_hasta: null })
      .eq('perfil_id', SEED_IDS.moto1);
    await adminService
      .from('motociclistas')
      .update({ disponible: false, suspendido_admin: false, suspendido_hasta: null })
      .eq('perfil_id', SEED_IDS.moto2);
  }
}

run().catch((err) => {
  console.error('FALLO en tests/f04-rpc.test.ts:', err);
  process.exit(1);
});
