import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-16/artifacts');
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

const RUTA_GEOJSON_STUB = {
  type: 'LineString',
  coordinates: [
    [ORIGEN.lng, ORIGEN.lat],
    [DESTINO.lng, DESTINO.lat],
  ],
};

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

function getAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local');
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function getUserClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env.local');
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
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
  if (resto === 1) {
    throw new Error('Elegí un prefijo cuyo resto no sea 1');
  }
  const dv = resto === 0 ? 0 : 11 - resto;
  return `${prefijo10}${dv}`;
}

interface MailpitMessageSummary {
  ID: string;
  Created: string;
  To: Array<{ Address: string }>;
}

interface MailpitMessagesResponse {
  messages: MailpitMessageSummary[];
}

interface MailpitMessageDetail {
  Text?: string;
  HTML?: string;
}

async function fetchLatestOtpFromMailpit(
  email: string,
  afterTimestampMs: number
): Promise<string> {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
    if (res.ok) {
      const data = (await res.json()) as MailpitMessagesResponse;
      const matching = (data.messages ?? []).filter((m) => {
        const toMatch = m.To?.some(
          (t) => t.Address.toLowerCase() === email.toLowerCase()
        );
        const createdMs = Date.parse(m.Created);
        return toMatch && (Number.isNaN(createdMs) || createdMs >= afterTimestampMs - 5000);
      });

      if (matching.length > 0) {
        const latest = matching[0];
        const detailRes = await fetch(`${MAILPIT_URL}/api/v1/message/${latest.ID}`);
        if (detailRes.ok) {
          const detail = (await detailRes.json()) as MailpitMessageDetail;
          const body = `${detail.Text ?? ''}\n${detail.HTML ?? ''}`;
          const otpMatch = body.match(/\b(\d{6,8})\b/);
          if (otpMatch) {
            return otpMatch[1];
          }
        }
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`No se recibió OTP en Mailpit para ${email}`);
}

async function loginWithMailpitOtp(page: Page, email: string) {
  const startMs = Date.now();
  await page.goto('/ingresar');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Enviar código' }).click();

  const otpInput = page.locator('#otp-code');
  await expect(otpInput).toBeVisible();

  const otp = await fetchLatestOtpFromMailpit(email, startMs);
  await otpInput.fill(otp);
  await page.getByRole('button', { name: 'Confirmar código' }).click();
}

async function crearUsuarioAutenticado(
  admin: SupabaseClient,
  email: string
): Promise<{ id: string; client: SupabaseClient }> {
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  expect(createErr).toBeNull();
  const userId = created.user!.id;

  const client = getUserClient();
  const { error: signErr } = await client.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });
  expect(signErr).toBeNull();

  return { id: userId, client };
}

async function crearEnvioViaRpc(
  admin: SupabaseClient,
  cliente: SupabaseClient,
  clienteId: string,
  descripcion: string,
  telefonoDest = '+54 3757 491616'
): Promise<{
  envioId: string;
  pinVisible: string | null;
  precioCentavos: number;
  precioBaseCentavos: number;
  recargoCentavos: number;
  comisionCentavos: number;
  gananciaCentavos: number;
  cargoCancelacionCentavos: number;
}> {
  const { data: cot, error: cotErr } = await admin.rpc('cotizar_envio', {
    p_cliente_id: clienteId,
    p_origen_direccion: ORIGEN.direccion,
    p_origen_lat: ORIGEN.lat,
    p_origen_lng: ORIGEN.lng,
    p_destino_direccion: DESTINO.direccion,
    p_destino_lat: DESTINO.lat,
    p_destino_lng: DESTINO.lng,
    p_distancia_m: 1800,
    p_duracion_seg: 280,
    p_ruta_geojson: RUTA_GEOJSON_STUB,
  });
  expect(cotErr).toBeNull();
  expect(cot.ok).toBe(true);

  const { data: env, error: envErr } = await cliente.rpc('crear_envio', {
    p_cotizacion_id: cot.data.cotizacion_id,
    p_descripcion_paquete: descripcion,
    p_destinatario_nombre: 'Destinatario F16 Secreto',
    p_destinatario_telefono: telefonoDest,
  });
  expect(envErr).toBeNull();
  expect(env.ok).toBe(true);

  const { data: envRow } = await admin
    .from('envios')
    .select(
      'precio_centavos, precio_base_centavos, recargo_centavos, comision_centavos, ganancia_motociclista_centavos, cargo_cancelacion_centavos'
    )
    .eq('id', env.data.envio_id)
    .single();

  return {
    envioId: env.data.envio_id as string,
    pinVisible: (env.data.pin_visible as string | null) ?? null,
    precioCentavos: Number(envRow!.precio_centavos),
    precioBaseCentavos: Number(envRow!.precio_base_centavos),
    recargoCentavos: Number(envRow!.recargo_centavos),
    comisionCentavos: Number(envRow!.comision_centavos),
    gananciaCentavos: Number(envRow!.ganancia_motociclista_centavos),
    cargoCancelacionCentavos: Number(envRow!.cargo_cancelacion_centavos),
  };
}

function getBaYesterdayIso(): string {
  const hoyBa = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const inicioHoyBa = new Date(`${hoyBa}T00:00:00.000-03:00`);
  // Ayer a las 15:00 hs de Buenos Aires (UTC-3)
  return new Date(inicioHoyBa.getTime() - 9 * 3600_000).toISOString();
}

test.describe('F-16 E2E: Pagos a motociclistas, datos de cobro, conciliación y vista Motociclista', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  });

  test('AC-001, AC-002, AC-003, AC-004 y AC-006 en 390x844 y 1280x800', async ({ browser }) => {
    test.setTimeout(180_000);
    const admin = getAdminClient();
    const ts = Date.now();

    const emailCom = `f16-e2e-com-${ts}@motomandado.test`;
    const emailPart = `f16-e2e-part-${ts}@motomandado.test`;
    const emailMotoA = `f16-e2e-motoa-${ts}@motomandado.test`;
    const emailMotoB = `f16-e2e-motob-${ts}@motomandado.test`;

    const cvuInicial = generarCvuCbuValido('00000310000000000101');
    const cvuNuevo = generarCvuCbuValido('00000310000000000202');
    const cvuInvalido = cvuNuevo.slice(0, 21) + ((Number(cvuNuevo[21]) + 1) % 10);
    const cvuMotoB = generarCvuCbuValido('00000310000000000303');
    const cuilValido = generarCuilValido('2030123456');

    const ayerBaIso = getBaYesterdayIso();

    const contextMotoA = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const contextAdmin = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    let contextAdminMob: Awaited<ReturnType<typeof browser.newContext>> | null = null;

    try {
      // ---------------------------------------------------------------------
      // 0. Crear actores y datos sintéticos representativos
      // ---------------------------------------------------------------------
      const comAuth = await crearUsuarioAutenticado(admin, emailCom);
      const partAuth = await crearUsuarioAutenticado(admin, emailPart);
      const motoAAuth = await crearUsuarioAutenticado(admin, emailMotoA);
      const motoBAuth = await crearUsuarioAutenticado(admin, emailMotoB);

      expect(
        (
          await comAuth.client.rpc('registrar_comercio', {
            p_nombre: 'Comercio Privado F16',
            p_telefono: '+54 3757 481111',
            p_nombre_comercio: 'Panadería Secreta F16',
            p_direccion: ORIGEN.direccion,
            p_cuit: '20304050608',
            p_condicion_iva: 'Monotributo',
          })
        ).data.ok
      ).toBe(true);
      // F-17 (P-03): habilitar CC para fixture F-16.
      await admin
        .from('comercios')
        .update({ cuenta_corriente_estado: 'habilitada' })
        .eq('perfil_id', comAuth.id);

      expect(
        (
          await partAuth.client.rpc('registrar_particular', {
            p_nombre: 'Particular Privado F16',
            p_telefono: '+54 3757 482222',
          })
        ).data.ok
      ).toBe(true);

      expect(
        (
          await motoAAuth.client.rpc('registrar_motociclista', {
            p_nombre: 'Mateo F16',
            p_telefono: '+54 3757 483333',
            p_dni_numero: '38160101',
            p_dni_foto_path: `${motoAAuth.id}/dni.png`,
            p_cvu_cbu: cvuInicial,
          })
        ).data.ok
      ).toBe(true);

      expect(
        (
          await motoBAuth.client.rpc('registrar_motociclista', {
            p_nombre: 'Moto En Curso F16',
            p_telefono: '+54 3757 484444',
            p_dni_numero: '38160202',
            p_dni_foto_path: `${motoBAuth.id}/dni.png`,
            p_cvu_cbu: cvuMotoB,
          })
        ).data.ok
      ).toBe(true);

      await motoAAuth.client.rpc('actualizar_disponibilidad_y_ubicacion', {
        p_disponible: true,
        p_lat: PUNTO_MOTO.lat,
        p_lng: PUNTO_MOTO.lng,
        p_rumbo: 90,
      });
      await motoBAuth.client.rpc('actualizar_disponibilidad_y_ubicacion', {
        p_disponible: true,
        p_lat: PUNTO_MOTO.lat,
        p_lng: PUNTO_MOTO.lng,
        p_rumbo: 90,
      });

      // Fijar costo MP estimado en 4.5% para ver cálculos reales en detalle
      const { error: mpCfgErr } = await admin
        .from('config')
        .update({ costo_mp_porcentaje: 4.5 })
        .eq('id', 1);
      expect(mpCfgErr).toBeNull();

      // --- AC-001: Motociclista en /motociclista/cuenta (390x844) ---
      const pageMoto = await contextMotoA.newPage();
      await loginWithMailpitOtp(pageMoto, emailMotoA);
      await expect(pageMoto).toHaveURL(/\/motociclista$/);

      await pageMoto.goto('/motociclista/cuenta');
      await expect(pageMoto.getByRole('heading', { name: 'Datos de cobro' })).toBeVisible();

      // Rechazar CBU/CVU con dígito verificador inválido
      await pageMoto.locator('#cobro-cvu-cbu').fill(cvuInvalido);
      await pageMoto.locator('#cobro-titular').fill('Mateo Titular F16');
      await pageMoto.getByRole('button', { name: 'Guardar datos de cobro' }).click();
      await expect(
        pageMoto.getByText(/dígito verificador.*inválido/i).first()
      ).toBeVisible();

      // Rechazar alias con caracteres no permitidos
      await pageMoto.locator('#cobro-cvu-cbu').fill(cvuNuevo);
      await pageMoto.locator('#cobro-alias').fill('alias invalido!');
      await pageMoto.getByRole('button', { name: 'Guardar datos de cobro' }).click();
      await expect(
        pageMoto.getByText(/alias debe tener entre 6 y 20 caracteres/i).first()
      ).toBeVisible();

      // Guardar CBU/CVU, alias, titular y CUIL válidos -> registra cambio en historial
      await pageMoto.locator('#cobro-cvu-cbu').fill(cvuNuevo);
      await pageMoto.locator('#cobro-alias').fill('mateo.f16-pago');
      await pageMoto.locator('#cobro-titular').fill('Mateo Titular F16');
      await pageMoto.locator('#cobro-cuil').fill(cuilValido);
      await expect(pageMoto.getByText('CVU (cuenta virtual)')).toBeVisible();
      await pageMoto.getByRole('button', { name: 'Guardar datos de cobro' }).click();
      await expect(
        pageMoto.getByText(/Datos de cobro actualizados\. El cambio quedó registrado/i)
      ).toBeVisible();
      await expect(pageMoto.getByText('Historial reciente de cambios')).toBeVisible();
      await expect(pageMoto.getByText(`****${cvuInicial.slice(-4)}`)).toBeVisible();

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac001-datos-cobro-390.png'),
        fullPage: true,
      });

      // --- Preparar envíos de dos días y estados de conciliación para AC-002 / AC-004 ---
      // 1) Ayer: Particular entregado -> Cobrado
      const envPartAyer = await crearEnvioViaRpc(
        admin,
        partAuth.client,
        partAuth.id,
        'F16 Part Ayer Cobrado'
      );
      await admin.rpc('procesar_pago_mercadopago', {
        p_envio_id: envPartAyer.envioId,
        p_mp_payment_id: `mp-f16-ayer-${ts}`,
        p_mp_preference_id: `pref-f16-ayer-${ts}`,
        p_estado: 'approved',
        p_estado_detalle: 'accredited',
        p_monto_centavos: envPartAyer.precioCentavos,
      });
      await motoAAuth.client.rpc('aceptar_envio', { p_envio_id: envPartAyer.envioId });
      await motoAAuth.client.rpc('retirar_envio', { p_envio_id: envPartAyer.envioId });
      const { error: envPartAyerUpdErr } = await admin
        .from('envios')
        .update({ estado: 'entregado', finalizado_en: ayerBaIso })
        .eq('id', envPartAyer.envioId);
      expect(envPartAyerUpdErr).toBeNull();
      const { error: movPartAyerErr } = await admin.from('movimientos').insert([
        {
          envio_id: envPartAyer.envioId,
          perfil_id: motoAAuth.id,
          tipo: 'ganancia_motociclista',
          sentido: 'haber',
          monto_centavos: envPartAyer.gananciaCentavos,
          nota: 'Ganancia Particular ayer F16 E2E',
          creado_en: ayerBaIso,
        },
      ]);
      expect(movPartAyerErr).toBeNull();

      // 2) Ayer: Comercio entregado con Plus -> Cuenta corriente: pendiente
      const envComAyer = await crearEnvioViaRpc(
        admin,
        comAuth.client,
        comAuth.id,
        'F16 Com Ayer Plus'
      );
      await motoAAuth.client.rpc('aceptar_envio', { p_envio_id: envComAyer.envioId });
      await motoAAuth.client.rpc('retirar_envio', { p_envio_id: envComAyer.envioId });
      // De noche (franja crítica) `crear_envio` ya aplica un recargo: el Plus de
      // $500 se calcula sobre el precio base para respetar
      // envios_precio_total_valido (precio = base + recargo) a cualquier hora.
      const precioComAyer = envComAyer.precioBaseCentavos + 50_000;
      const gananciaComAyer = envComAyer.gananciaCentavos - envComAyer.recargoCentavos + 50_000;
      const { error: envComAyerUpdErr } = await admin
        .from('envios')
        .update({
          en_franja_critica: true,
          recargo_centavos: 50_000,
          precio_centavos: precioComAyer,
          ganancia_motociclista_centavos: gananciaComAyer,
          estado: 'entregado',
          finalizado_en: ayerBaIso,
        })
        .eq('id', envComAyer.envioId);
      expect(envComAyerUpdErr).toBeNull();
      const { error: movComAyerErr } = await admin.from('movimientos').insert([
        {
          envio_id: envComAyer.envioId,
          perfil_id: motoAAuth.id,
          tipo: 'ganancia_motociclista',
          sentido: 'haber',
          monto_centavos: gananciaComAyer,
          nota: 'Ganancia Comercio ayer con Plus F16 E2E',
          creado_en: ayerBaIso,
        },
        {
          envio_id: envComAyer.envioId,
          perfil_id: comAuth.id,
          tipo: 'cargo_cuenta_corriente',
          sentido: 'debe',
          monto_centavos: precioComAyer,
          nota: 'Cargo CC Comercio ayer F16 E2E',
          creado_en: ayerBaIso,
        },
      ]);
      expect(movComAyerErr).toBeNull();

      // 3) Hoy: Particular entregado con reembolso parcial
      const envPartReemb = await crearEnvioViaRpc(
        admin,
        partAuth.client,
        partAuth.id,
        'F16 Part Hoy Reembolso Parcial'
      );
      const pagoReembRes = await admin.rpc('procesar_pago_mercadopago', {
        p_envio_id: envPartReemb.envioId,
        p_mp_payment_id: `mp-f16-reemb-${ts}`,
        p_mp_preference_id: `pref-f16-reemb-${ts}`,
        p_estado: 'approved',
        p_estado_detalle: 'accredited',
        p_monto_centavos: envPartReemb.precioCentavos,
      });
      const pagoReembId = pagoReembRes.data.data.pago_id as string;
      await motoAAuth.client.rpc('aceptar_envio', { p_envio_id: envPartReemb.envioId });
      await motoAAuth.client.rpc('retirar_envio', { p_envio_id: envPartReemb.envioId });
      const { data: pinReemb } = await admin
        .from('envio_pines')
        .select('pin_visible')
        .eq('envio_id', envPartReemb.envioId)
        .single();
      expect(
        (
          await motoAAuth.client.rpc('entregar_envio', {
            p_envio_id: envPartReemb.envioId,
            p_pin: pinReemb!.pin_visible,
          })
        ).data.ok
      ).toBe(true);
      const { error: reembInsErr } = await admin.from('reembolsos').insert({
        pago_id: pagoReembId,
        envio_id: envPartReemb.envioId,
        motivo: 'cancelacion_aceptado',
        monto_centavos: 40_000,
        estado: 'aprobado',
        idempotency_key: `reembolso:f16-e2e:${ts}`,
      });
      expect(reembInsErr).toBeNull();

      // 4) Hoy: Particular entregado SIN pago aprobado registrado -> Sin cobro confirmado
      const envSinCobro = await crearEnvioViaRpc(
        admin,
        partAuth.client,
        partAuth.id,
        'F16 Part Hoy Sin Cobro'
      );
      await admin.rpc('procesar_pago_mercadopago', {
        p_envio_id: envSinCobro.envioId,
        p_mp_payment_id: `mp-f16-sincobro-${ts}`,
        p_mp_preference_id: `pref-f16-sincobro-${ts}`,
        p_estado: 'approved',
        p_estado_detalle: 'accredited',
        p_monto_centavos: envSinCobro.precioCentavos,
      });
      await motoAAuth.client.rpc('aceptar_envio', { p_envio_id: envSinCobro.envioId });
      await motoAAuth.client.rpc('retirar_envio', { p_envio_id: envSinCobro.envioId });
      const { data: pinSinCobro } = await admin
        .from('envio_pines')
        .select('pin_visible')
        .eq('envio_id', envSinCobro.envioId)
        .single();
      expect(
        (
          await motoAAuth.client.rpc('entregar_envio', {
            p_envio_id: envSinCobro.envioId,
            p_pin: pinSinCobro!.pin_visible,
          })
        ).data.ok
      ).toBe(true);
      await admin.from('pagos').delete().eq('envio_id', envSinCobro.envioId);

      // 5) Hoy: Moto B con envío EN CURSO (aceptado, NO terminado) -> no debe aparecer
      const envEnCurso = await crearEnvioViaRpc(
        admin,
        comAuth.client,
        comAuth.id,
        'F16 En Curso MotoB'
      );
      expect(
        (await motoBAuth.client.rpc('aceptar_envio', { p_envio_id: envEnCurso.envioId })).data.ok
      ).toBe(true);

      // --- AC-002 & AC-004: Admin en /admin/liquidaciones?tab=pagos (1280x800) ---
      const pageAdmin = await contextAdmin.newPage();
      await loginWithMailpitOtp(pageAdmin, 'admin@motomandado.test');
      await expect(pageAdmin).toHaveURL(/\/admin$/);

      await pageAdmin.goto(`/admin/liquidaciones?tab=pagos&moto=${motoAAuth.id}`);
      await expect(pageAdmin.getByRole('heading', { name: 'Saldos sin pagar', exact: false })).toBeVisible();
      await expect(pageAdmin.getByText('Moto En Curso F16')).toHaveCount(0);
      await expect(pageAdmin.getByText('Mateo F16').first()).toBeVisible();
      await expect(pageAdmin.getByText('Cobrado', { exact: true }).first()).toBeVisible();
      await expect(pageAdmin.getByText('Comisión', { exact: true }).first()).toBeVisible();
      await expect(pageAdmin.getByText('Neto motoEnvios', { exact: true }).first()).toBeVisible();
      await expect(pageAdmin.getByText(/Costo est\. MP \(4\.5%\)/i).first()).toBeVisible();
      await expect(pageAdmin.getByText(/Jornada /i)).toHaveCount(2);

      // Captura AC-004 (estados de conciliación + aviso envíos a revisar)
      await expect(pageAdmin.getByText('Reembolso parcial $ 400').first()).toBeVisible();
      await expect(pageAdmin.getByText('Cuenta corriente: pendiente').first()).toBeVisible();
      await expect(pageAdmin.getByText('Sin cobro confirmado').first()).toBeVisible();
      await expect(pageAdmin.getByText(/envíos a revisar en conciliación/i)).toBeVisible();

      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac004-conciliacion-1280.png'),
        fullPage: true,
      });

      // Filtro "Hasta el fin de ayer" -> solo deben quedar los 2 viajes de ayer
      await pageAdmin.getByRole('link', { name: 'Hasta el fin de ayer' }).click();
      await expect(pageAdmin).toHaveURL(/corte=ayer/);
      await expect(pageAdmin.getByText(/Jornada /i)).toHaveCount(1);
      await expect(pageAdmin.getByText('Sin cobro confirmado')).toHaveCount(0);

      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac002-saldo-y-detalle-1280.png'),
        fullPage: true,
      });

      // --- AC-003: Cerrar y pagar (1280x800 y 390x844), anular y confirmar ---
      await pageAdmin.getByRole('link', { name: 'Ahora', exact: true }).click();
      await expect(pageAdmin).toHaveURL(/corte=ahora/);
      await pageAdmin.getByRole('button', { name: 'Cerrar y pagar' }).click();
      await expect(pageAdmin.getByText(/Pago congelado por .*Por transferir/i)).toBeVisible();
      await expect(pageAdmin.getByRole('button', { name: 'Copiar monto' })).toBeVisible();
      await expect(pageAdmin.getByRole('button', { name: 'Copiar CBU/CVU o alias' })).toBeVisible();
      await expect(pageAdmin.getByRole('button', { name: 'Copiar titular' })).toBeVisible();

      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac003-cerrar-y-pagar-1280.png'),
        fullPage: true,
      });

      // Anular corte por_transferir con motivo obligatorio desde mobile 390x844
      contextAdminMob = await browser.newContext({
        viewport: { width: 390, height: 844 },
        storageState: await contextAdmin.storageState(),
      });
      const pageAdminMob = await contextAdminMob.newPage();
      await pageAdminMob.goto(`/admin/liquidaciones?tab=pagos&moto=${motoAAuth.id}`);
      await pageAdminMob.getByRole('button', { name: 'Anular este corte' }).click();
      await pageAdminMob.locator('input[id^="anular-motivo-"]').fill('Prueba anulación E2E F16');
      await pageAdminMob.getByRole('button', { name: 'Anular', exact: true }).click();
      await expect(pageAdminMob.getByText(/Pago anulado\. Se liberaron/i)).toBeVisible();
      await expect(pageAdminMob.getByText('Pagos anulados (1)')).toBeVisible();

      // Volver a cerrar y confirmar con número de operación -> Pagado
      await pageAdminMob.getByRole('button', { name: 'Cerrar y pagar' }).click();
      await expect(pageAdminMob.getByText(/Pago congelado por/i)).toBeVisible();
      await pageAdminMob.locator('input[id^="ref-op-"]').fill('MP-OP-F16-778899');
      await pageAdminMob.getByRole('button', { name: 'Confirmar pago' }).click();
      await expect(pageAdminMob.getByText(/Pago confirmado.*MP-OP-F16-778899/i)).toBeVisible();
      await expect(pageAdminMob.getByText('Pagos realizados (1)')).toBeVisible();

      await pageAdminMob.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac003-cerrar-y-pagar-390.png'),
        fullPage: true,
      });

      // Agregar un ajuste sin pagar para que /motociclista/ganancias muestre "Sin pagar" + "Pagado"
      const { error: ajErr } = await admin.from('movimientos').insert({
        perfil_id: motoAAuth.id,
        tipo: 'ajuste',
        sentido: 'haber',
        monto_centavos: 120_000,
        nota: 'Bono viaje extra F16',
      });
      expect(ajErr).toBeNull();

      // --- AC-006: Vista del Motociclista en /motociclista/ganancias (390x844) ---
      await pageMoto.goto('/motociclista/ganancias');
      await expect(pageMoto.getByRole('heading', { name: 'Mis pagos' })).toBeVisible();
      await expect(pageMoto.getByText('Sin pagar', { exact: true }).first()).toBeVisible();
      await expect(pageMoto.getByText('Bono viaje extra F16').first()).toBeVisible();
      await expect(pageMoto.getByText('Operación: MP-OP-F16-778899')).toBeVisible();

      // Expandir detalle del pago recibido
      await pageMoto.getByRole('button', { name: /Ver detalle/i }).first().click();

      const bodyText = await pageMoto.locator('main').innerText();
      // Asserts negativos estrictos P-06 y privacidad
      expect(bodyText.toLowerCase()).not.toContain('comisión');
      expect(bodyText.toLowerCase()).not.toContain('comision');
      expect(bodyText.toLowerCase()).not.toContain('costo mp');
      expect(bodyText.toLowerCase()).not.toContain('neto motoenvios');
      expect(bodyText).not.toContain('cobrado_centavos');
      expect(bodyText).not.toContain('comision_centavos');
      expect(bodyText).not.toContain('491616');
      expect(bodyText).not.toContain('481111');
      expect(bodyText).not.toContain('482222');
      expect(bodyText).not.toContain('Panadería Secreta F16');
      expect(bodyText).not.toContain('Particular Privado F16');
      expect(bodyText).not.toContain('Destinatario F16 Secreto');
      if (envComAyer.pinVisible) {
        expect(bodyText).not.toContain(envComAyer.pinVisible);
      }

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac006-ganancias-moto-390.png'),
        fullPage: true,
      });
    } finally {
      await contextMotoA.close();
      await contextAdmin.close();
      if (contextAdminMob) await contextAdminMob.close();
    }
  });
});
