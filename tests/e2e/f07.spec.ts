import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-07/artifacts');
const TEST_PASSWORD = 'TestPassword123!';

const SYNTHETIC_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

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
  const deadline = Date.now() + 20_000;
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

async function mockOsmTiles(page: Page) {
  await page.route('**/*tile.openstreetmap.org/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: SYNTHETIC_PNG,
    });
  });
}

function assertNoTechnicalErrorCodes(text: string) {
  const forbidden = [
    'PGRST',
    'AuthApiError',
    'ENVIO_NO_ENCONTRADO',
    'COMPROBANTE_NO_DISPONIBLE',
    '23505',
    '42501',
    'JWT',
    'Supabase',
  ];
  for (const token of forbidden) {
    expect(text).not.toContain(token);
  }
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
  descripcion: string
): Promise<{
  envioId: string;
  pinVisible: string | null;
  precioBaseCentavos: number;
  recargoCentavos: number;
  precioCentavos: number;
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
    p_distancia_m: 1500,
    p_duracion_seg: 240,
    p_ruta_geojson: RUTA_GEOJSON_STUB,
  });
  expect(cotErr).toBeNull();
  expect(cot.ok).toBe(true);

  const { data: env, error: envErr } = await cliente.rpc('crear_envio', {
    p_cotizacion_id: cot.data.cotizacion_id,
    p_descripcion_paquete: descripcion,
    p_destinatario_nombre: 'Destinatario E2E',
    p_destinatario_telefono: '+54 3757 499999',
  });
  expect(envErr).toBeNull();
  expect(env.ok).toBe(true);

  return {
    envioId: env.data.envio_id as string,
    pinVisible: (env.data.pin_visible as string | null) ?? null,
    precioBaseCentavos: Number(cot.data.precio_base_centavos),
    recargoCentavos: Number(cot.data.recargo_centavos),
    precioCentavos: Number(cot.data.precio_centavos),
    cargoCancelacionCentavos: Number(cot.data.cargo_cancelacion_centavos),
  };
}

function getBaPeriodFixtures() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === 'year')!.value);
  const m = Number(parts.find((p) => p.type === 'month')!.value);
  const d = Number(parts.find((p) => p.type === 'day')!.value);

  const pad = (n: number) => String(n).padStart(2, '0');
  const currMonthStart = `${y}-${pad(m)}-01`;
  const prevMonthDate = new Date(Date.UTC(y, m - 2, 1));
  const prevMonthStart = prevMonthDate.toISOString().slice(0, 10);
  const prev2MonthDate = new Date(Date.UTC(y, m - 3, 1));
  const prev2MonthStart = prev2MonthDate.toISOString().slice(0, 10);

  const todayUtc = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = (todayUtc.getUTCDay() + 6) % 7;
  const thisMonday = new Date(todayUtc.getTime() - dayOfWeek * 86400_000);
  const lastMonday = new Date(thisMonday.getTime() - 7 * 86400_000);
  const twoMondaysAgo = new Date(thisMonday.getTime() - 14 * 86400_000);

  return {
    currMonthStart,
    prevMonthStart,
    prev2MonthStart,
    prevMonthMovAt: `${prevMonthStart.slice(0, 8)}15T15:00:00Z`,
    prev2MonthMovAt: `${prev2MonthStart.slice(0, 8)}15T15:00:00Z`,
    prevMonthFacturadoAt: `${currMonthStart}T03:00:00Z`,
    prev2MonthFacturadoAt: `${prevMonthStart}T03:00:00Z`,
    prev2MonthPagadoAt: `${prevMonthStart}T15:00:00Z`,
    closedWeekRange: `[${twoMondaysAgo.toISOString().slice(0, 10)},${lastMonday.toISOString().slice(0, 10)})`,
    closedWeekMovAt: new Date(twoMondaysAgo.getTime() + 86400_000 + 15 * 3600_000).toISOString(),
    closedWeekTransferidoAt: `${lastMonday.toISOString().slice(0, 10)}T03:00:00Z`,
  };
}

test.describe('F-07 E2E: Mis envíos, comprobante no fiscal, gasto Comercio, ganancias Motociclista y responsive', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  });

  test('AC-003, AC-004, AC-005, AC-006 y AC-008 en mobile 390x844 y desktop 1280x800', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const admin = getAdminClient();
    const ts = Date.now();

    const emailPartEmpty = `f07-part-empty-${ts}@motomandado.test`;
    const emailMotoEmpty = `f07-moto-empty-${ts}@motomandado.test`;
    const emailComercio = `f07-com-${ts}@motomandado.test`;
    const emailParticular = `f07-part-${ts}@motomandado.test`;
    const emailMoto1 = `f07-moto1-${ts}@motomandado.test`;

    const contextPartEmpty = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const contextMotoEmpty = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const contextCom = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const contextPart = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const contextMoto = await browser.newContext({ viewport: { width: 390, height: 844 } });

    try {
      // ---------------------------------------------------------------------
      // 1. AC-003 & AC-006: Estados vacíos con coatí (sin envíos / sin viajes)
      // ---------------------------------------------------------------------
      const pagePartEmpty = await contextPartEmpty.newPage();
      await mockOsmTiles(pagePartEmpty);
      await loginWithMailpitOtp(pagePartEmpty, emailPartEmpty);
      await expect(pagePartEmpty).toHaveURL(/\/elegir-rol$/);
      await pagePartEmpty.getByRole('button', { name: /Quiero mandar algo/i }).click();
      await pagePartEmpty.locator('#p-nombre').fill('Cliente Vacío F07');
      await pagePartEmpty.locator('#p-telefono').fill('+54 3757 480001');
      await pagePartEmpty.getByRole('button', { name: 'Crear cuenta' }).click();
      await expect(pagePartEmpty).toHaveURL(/\/cliente$/);

      await pagePartEmpty.goto('/cliente/envios');
      await expect(pagePartEmpty.getByText('Todavía no hiciste envíos.')).toBeVisible();
      await expect(pagePartEmpty.getByRole('img', { name: 'Todavía no tenés envíos' })).toBeVisible();

      const pageMotoEmpty = await contextMotoEmpty.newPage();
      await mockOsmTiles(pageMotoEmpty);
      await loginWithMailpitOtp(pageMotoEmpty, emailMotoEmpty);
      await expect(pageMotoEmpty).toHaveURL(/\/elegir-rol$/);
      await pageMotoEmpty.getByRole('button', { name: /Quiero repartir/i }).click();
      await pageMotoEmpty.locator('#m-nombre').fill('Moto Vacío F07');
      await pageMotoEmpty.locator('#m-telefono').fill('+54 3757 480002');
      await pageMotoEmpty.locator('#m-dni').fill('39000701');
      await pageMotoEmpty.locator('#m-dni-foto').setInputFiles({
        name: 'dni-vacio.png',
        mimeType: 'image/png',
        buffer: SYNTHETIC_PNG,
      });
      await pageMotoEmpty.locator('#m-cvu').fill('0000000000000000000701');
      await pageMotoEmpty.getByRole('button', { name: 'Completar registro' }).click();
      await expect(pageMotoEmpty).toHaveURL(/\/motociclista$/);

      await pageMotoEmpty.goto('/motociclista/ganancias');
      await expect(pageMotoEmpty.getByText('Todavía no hiciste viajes.')).toBeVisible();
      await expect(
        pageMotoEmpty.getByRole('img', { name: 'Todavía no registraste viajes' })
      ).toBeVisible();
      const volverMotoEmptyBox = await pageMotoEmpty
        .getByRole('link', { name: 'Volver a Inicio' })
        .boundingBox();
      expect(volverMotoEmptyBox).toBeTruthy();
      expect(volverMotoEmptyBox!.height).toBeGreaterThanOrEqual(56);

      // ---------------------------------------------------------------------
      // 2. Crear Comercio, Particular y moto1 vía RPC y preparar datos
      // ---------------------------------------------------------------------
      const comAuth = await crearUsuarioAutenticado(admin, emailComercio);
      const partAuth = await crearUsuarioAutenticado(admin, emailParticular);
      const motoAuth = await crearUsuarioAutenticado(admin, emailMoto1);

      const { error: regComErr } = await comAuth.client.rpc('registrar_comercio', {
        p_nombre: 'Ana Comercio F07',
        p_telefono: '+54 3757 480003',
        p_nombre_comercio: 'Farmacia Iguazú F07',
        p_direccion: 'Av. Victoria Aguirre 100',
        p_cuit: '20304050609',
        p_condicion_iva: 'Monotributista',
      });
      expect(regComErr).toBeNull();
      // F-17 (P-03): habilitar CC para fixture F-07.
      await admin
        .from('comercios')
        .update({ cuenta_corriente_estado: 'habilitada' })
        .eq('perfil_id', comAuth.id);

      const { error: regPartErr } = await partAuth.client.rpc('registrar_particular', {
        p_nombre: 'Bruno Particular F07',
        p_telefono: '+54 3757 480004',
      });
      expect(regPartErr).toBeNull();

      const { error: regMotoErr } = await motoAuth.client.rpc('registrar_motociclista', {
        p_nombre: 'Carlos Moto F07',
        p_telefono: '+54 3757 480005',
        p_dni_numero: '39000702',
        p_dni_foto_path: `${motoAuth.id}/dni.png`,
        p_cvu_cbu: '0000000000000000000702',
      });
      expect(regMotoErr).toBeNull();

      // Poner moto1 disponible para aceptar envíos vía RPC
      const { error: dispErr } = await motoAuth.client.rpc('actualizar_disponibilidad_y_ubicacion', {
        p_disponible: true,
        p_lat: PUNTO_MOTO.lat,
        p_lng: PUNTO_MOTO.lng,
        p_rumbo: 90,
      });
      expect(dispErr).toBeNull();

      // --- Envíos de Comercio:
      // 1) entregado con Plus
      const comEnt = await crearEnvioViaRpc(admin, comAuth.client, comAuth.id, 'F07 Com Entregado Plus');
      await motoAuth.client.rpc('aceptar_envio', { p_envio_id: comEnt.envioId });
      await motoAuth.client.rpc('retirar_envio', { p_envio_id: comEnt.envioId });
      // Ajustar franja crítica + Plus determinista antes de entregar
      const { data: envRowPre } = await admin
        .from('envios')
        .select('precio_base_centavos, recargo_centavos, ganancia_motociclista_centavos')
        .eq('id', comEnt.envioId)
        .single();
      const recargoPlus = 50_000;
      const recargoPrevio = Number(envRowPre!.recargo_centavos);
      const { error: updErr } = await admin
        .from('envios')
        .update({
          en_franja_critica: true,
          recargo_centavos: recargoPlus,
          precio_centavos: Number(envRowPre!.precio_base_centavos) + recargoPlus,
          ganancia_motociclista_centavos:
            Number(envRowPre!.ganancia_motociclista_centavos) - recargoPrevio + recargoPlus,
        })
        .eq('id', comEnt.envioId);
      expect(updErr).toBeNull();
      const { data: entRes } = await motoAuth.client.rpc('entregar_envio', {
        p_envio_id: comEnt.envioId,
        p_pin: comEnt.pinVisible,
      });
      expect(entRes.ok).toBe(true);

      // 2) no_entregado
      const comNoEnt = await crearEnvioViaRpc(admin, comAuth.client, comAuth.id, 'F07 Com NoEntregado');
      await motoAuth.client.rpc('aceptar_envio', { p_envio_id: comNoEnt.envioId });
      await motoAuth.client.rpc('retirar_envio', { p_envio_id: comNoEnt.envioId });
      const { data: noEntRes } = await motoAuth.client.rpc('no_entregar_envio', {
        p_envio_id: comNoEnt.envioId,
      });
      expect(noEntRes.ok).toBe(true);

      // 3) cancelado con cargo (desde aceptado)
      const comCancCargo = await crearEnvioViaRpc(
        admin,
        comAuth.client,
        comAuth.id,
        'F07 Com Cancelado Cargo'
      );
      await motoAuth.client.rpc('aceptar_envio', { p_envio_id: comCancCargo.envioId });
      const { data: cancCargoRes, error: cancCargoErr } = await comAuth.client.rpc(
        'cancelar_envio_cliente',
        {
          p_envio_id: comCancCargo.envioId,
          p_aceptar_cargo: true,
          p_motivo: 'Cancelado con cargo E2E',
        }
      );
      expect(cancCargoErr).toBeNull();
      expect(cancCargoRes.ok).toBe(true);

      // 4) cancelado sin cargo (desde buscando)
      const comCancSinCargo = await crearEnvioViaRpc(
        admin,
        comAuth.client,
        comAuth.id,
        'F07 Com Cancelado SinCargo'
      );
      const { data: cancSinCargoRes, error: cancSinCargoErr } = await comAuth.client.rpc(
        'cancelar_envio_cliente',
        {
          p_envio_id: comCancSinCargo.envioId,
          p_aceptar_cargo: false,
        }
      );
      expect(cancSinCargoErr).toBeNull();
      expect(cancSinCargoRes.ok).toBe(true);

      // 5) activo (buscando)
      await crearEnvioViaRpc(admin, comAuth.client, comAuth.id, 'F07 Com Activo Buscando');

      // --- Envíos de Particular:
      // 1) entregado
      const partEnt = await crearEnvioViaRpc(admin, partAuth.client, partAuth.id, 'F07 Part Entregado');
      await admin.rpc('procesar_pago_mercadopago', {
        p_envio_id: partEnt.envioId,
        p_mp_payment_id: `mp-e2e-ent-${ts}`,
        p_mp_preference_id: `pref-e2e-ent-${ts}`,
        p_estado: 'approved',
        p_estado_detalle: 'accredited',
        p_monto_centavos: partEnt.precioCentavos,
      });
      await motoAuth.client.rpc('aceptar_envio', { p_envio_id: partEnt.envioId });
      await motoAuth.client.rpc('retirar_envio', { p_envio_id: partEnt.envioId });
      const { data: pinPartRow } = await admin
        .from('envio_pines')
        .select('pin_visible')
        .eq('envio_id', partEnt.envioId)
        .single();
      const { data: entPartRes } = await motoAuth.client.rpc('entregar_envio', {
        p_envio_id: partEnt.envioId,
        p_pin: pinPartRow!.pin_visible,
      });
      expect(entPartRes.ok).toBe(true);

      // 2) cancelado sin cargo (desde buscando)
      const partCancBusc = await crearEnvioViaRpc(
        admin,
        partAuth.client,
        partAuth.id,
        'F07 Part Cancelado Buscando'
      );
      await admin.rpc('procesar_pago_mercadopago', {
        p_envio_id: partCancBusc.envioId,
        p_mp_payment_id: `mp-e2e-canc-${ts}`,
        p_mp_preference_id: `pref-e2e-canc-${ts}`,
        p_estado: 'approved',
        p_estado_detalle: 'accredited',
        p_monto_centavos: partCancBusc.precioCentavos,
      });
      await partAuth.client.rpc('cancelar_envio_cliente', {
        p_envio_id: partCancBusc.envioId,
        p_aceptar_cargo: false,
      });

      // 3) pendiente_pago (NO debe aparecer en Mis envíos)
      await crearEnvioViaRpc(admin, partAuth.client, partAuth.id, 'F07 Part Oculto PendientePago');

      // 4) cancelado con buscando_desde IS NULL (NO debe aparecer en Mis envíos)
      const partAband = await crearEnvioViaRpc(
        admin,
        partAuth.client,
        partAuth.id,
        'F07 Part Oculto Abandonado'
      );
      await partAuth.client.rpc('cancelar_envio_cliente', {
        p_envio_id: partAband.envioId,
        p_aceptar_cargo: false,
      });

      // --- Datos históricos cerrados para AC-005 (Comercio) y AC-006 (moto1)
      const fixtures = getBaPeriodFixtures();
      const { error: movHistErr } = await admin.from('movimientos').insert([
        {
          envio_id: comEnt.envioId,
          perfil_id: comAuth.id,
          tipo: 'ajuste',
          sentido: 'debe',
          monto_centavos: 180_000,
          nota: 'Ajuste período anterior facturado',
          creado_en: fixtures.prevMonthMovAt,
        },
        {
          envio_id: comEnt.envioId,
          perfil_id: comAuth.id,
          tipo: 'ajuste',
          sentido: 'debe',
          monto_centavos: 120_000,
          nota: 'Ajuste período anterior pagado',
          creado_en: fixtures.prev2MonthMovAt,
        },
        {
          envio_id: comEnt.envioId,
          perfil_id: motoAuth.id,
          tipo: 'ajuste',
          sentido: 'haber',
          monto_centavos: 350_000,
          nota: 'Viaje semana cerrada anterior',
          creado_en: fixtures.closedWeekMovAt,
        },
      ]);
      expect(movHistErr).toBeNull();

      const { error: liqHistErr } = await admin.from('liquidaciones').insert([
        {
          perfil_id: comAuth.id,
          tipo: 'comercio',
          periodo: `[${fixtures.prevMonthStart},${fixtures.currMonthStart})`,
          monto_centavos: 180_000,
          facturado_en: fixtures.prevMonthFacturadoAt,
          referencia: 'FAC-E2E-01',
        },
        {
          perfil_id: comAuth.id,
          tipo: 'comercio',
          periodo: `[${fixtures.prev2MonthStart},${fixtures.prevMonthStart})`,
          monto_centavos: 120_000,
          facturado_en: fixtures.prev2MonthFacturadoAt,
          pagado_en: fixtures.prev2MonthPagadoAt,
          referencia: 'PAG-E2E-02',
        },
        {
          perfil_id: motoAuth.id,
          tipo: 'motociclista',
          periodo: fixtures.closedWeekRange,
          monto_centavos: 350_000,
          transferido_en: fixtures.closedWeekTransferidoAt,
          referencia: 'TRF-E2E-01',
        },
      ]);
      expect(liqHistErr).toBeNull();

      // ---------------------------------------------------------------------
      // 3. Autenticar sesiones Playwright y probar AC-003 (Mis envíos, 390x844)
      // ---------------------------------------------------------------------
      const pageCom = await contextCom.newPage();
      await mockOsmTiles(pageCom);
      await loginWithMailpitOtp(pageCom, emailComercio);
      await expect(pageCom).toHaveURL(/\/cliente$/);

      const pagePart = await contextPart.newPage();
      await mockOsmTiles(pagePart);
      await loginWithMailpitOtp(pagePart, emailParticular);
      await expect(pagePart).toHaveURL(/\/cliente$/);

      const pageMoto = await contextMoto.newPage();
      await mockOsmTiles(pageMoto);
      await loginWithMailpitOtp(pageMoto, emailMoto1);
      await expect(pageMoto).toHaveURL(/\/motociclista$/);

      await pageCom.goto('/cliente/envios');
      await expect(pageCom.getByRole('heading', { name: 'Mis envíos' })).toBeVisible();
      await expect(pageCom.getByText('F07 Com Entregado Plus')).toBeVisible();
      await expect(pageCom.getByText('F07 Com NoEntregado')).toBeVisible();
      await expect(pageCom.getByText('F07 Com Cancelado Cargo')).toBeVisible();
      await expect(pageCom.getByText('F07 Com Cancelado SinCargo')).toBeVisible();
      const cardCancSinCargo = pageCom.locator('li', { hasText: 'F07 Com Cancelado SinCargo' });
      await expect(cardCancSinCargo).toContainText('Sin cargo');
      await expect(cardCancSinCargo).not.toContainText('Cargo de cancelación');
      await expect(pageCom.getByText('F07 Com Activo Buscando')).toBeVisible();

      // Verificar enlaces de comprobante solo donde corresponde (3: entregado, no_entregado, cancelado con cargo)
      const comprobanteLinksCom = pageCom.locator('a[href$="/comprobante"]');
      await expect(comprobanteLinksCom).toHaveCount(3);
      await expect(
        pageCom.locator(`a[href="/cliente/envios/${comCancSinCargo.envioId}/comprobante"]`)
      ).toHaveCount(0);

      // Verificar ausencia de PIN y teléfonos en Mis envíos
      const comBodyText = await pageCom.locator('main').innerText();
      if (comEnt.pinVisible) {
        expect(comBodyText).not.toContain(comEnt.pinVisible);
      }
      expect(comBodyText).not.toContain('499999');
      expect(comBodyText).not.toContain('480005');
      assertNoTechnicalErrorCodes(comBodyText);

      await pageCom.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-003-cliente-mis-envios-mobile.png'),
        fullPage: true,
      });

      // Particular: pendiente_pago y abandonado NO aparecen
      await pagePart.goto('/cliente/envios');
      await expect(pagePart.getByText('F07 Part Entregado')).toBeVisible();
      await expect(pagePart.getByText('F07 Part Cancelado Buscando')).toBeVisible();
      await expect(pagePart.getByText('F07 Part Oculto PendientePago')).toHaveCount(0);
      await expect(pagePart.getByText('F07 Part Oculto Abandonado')).toHaveCount(0);
      await expect(pagePart.locator('a[href$="/comprobante"]')).toHaveCount(1);

      // ---------------------------------------------------------------------
      // 4. AC-004: Comprobante no fiscal desde Mis envíos y desde detalle + print + rechazos
      // ---------------------------------------------------------------------
      // Instalar espía de window.print() antes de navegar al comprobante
      await pageCom.addInitScript(() => {
        (window as unknown as { __printCalls: number }).__printCalls = 0;
        window.print = () => {
          (window as unknown as { __printCalls: number }).__printCalls += 1;
        };
      });

      // Abrir comprobante del envío entregado desde Mis envíos
      await pageCom.goto('/cliente/envios');
      await pageCom
        .locator(`a[href="/cliente/envios/${comEnt.envioId}/comprobante"]`)
        .click();
      await expect(pageCom).toHaveURL(new RegExp(`/cliente/envios/${comEnt.envioId}/comprobante$`));
      await expect(
        pageCom.getByText('Comprobante no fiscal — No válido como factura')
      ).toBeVisible();
      await expect(pageCom.getByText('Farmacia Iguazú F07')).toBeVisible();
      await expect(pageCom.getByText('CUIT: 20304050609')).toBeVisible();
      await expect(pageCom.getByText('Tarifa base del envío')).toBeVisible();
      await expect(pageCom.getByText('Recargo franja crítica')).toBeVisible();

      const compText = await pageCom.locator('main').innerText();
      if (comEnt.pinVisible) {
        expect(compText).not.toContain(comEnt.pinVisible);
      }
      expect(compText).not.toContain('499999');
      expect(compText).not.toContain('480005');

      // Espiar window.print() al pulsar "Descargar comprobante"
      await pageCom.getByRole('button', { name: 'Descargar comprobante' }).click();
      const printCalls = await pageCom.evaluate(
        () => (window as unknown as { __printCalls: number }).__printCalls
      );
      expect(printCalls).toBe(1);

      await pageCom.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-004-comprobante-no-fiscal-mobile.png'),
        fullPage: true,
      });

      // Abrir comprobante de cancelado con cargo desde /cliente/envios/[id]
      await pageCom.goto(`/cliente/envios/${comCancCargo.envioId}`);
      await pageCom.getByRole('link', { name: 'Ver comprobante' }).click();
      await expect(pageCom).toHaveURL(
        new RegExp(`/cliente/envios/${comCancCargo.envioId}/comprobante$`)
      );
      await expect(
        pageCom.getByText('Comprobante no fiscal — No válido como factura')
      ).toBeVisible();
      await expect(pageCom.getByText('Cargo de cancelación (moto ya asignada)')).toBeVisible();

      // Rechazo limpio para cancelado sin cargo
      const respSinCargo = await pageCom.goto(`/cliente/envios/${comCancSinCargo.envioId}/comprobante`);
      expect(respSinCargo?.status()).toBe(404);

      // Rechazo limpio para envío ajeno (Comercio intentando abrir envío de Particular)
      const respAjeno = await pageCom.goto(`/cliente/envios/${partEnt.envioId}/comprobante`);
      expect(respAjeno?.status()).toBe(404);

      // ---------------------------------------------------------------------
      // 5. AC-005: /cliente/gasto como Comercio y redirección de Particular
      // ---------------------------------------------------------------------
      await pageCom.goto('/cliente/gasto');
      await expect(pageCom.getByRole('heading', { name: 'Gasto del mes' })).toBeVisible();
      await expect(pageCom.getByText('Pendiente', { exact: true })).toBeVisible();
      await expect(pageCom.getByRole('heading', { name: 'Meses anteriores' })).toBeVisible();
      await expect(pageCom.getByText('Facturado', { exact: true })).toBeVisible();
      await expect(pageCom.getByText('Pagado', { exact: true })).toBeVisible();
      await expect(pageCom.getByText('Ref.: FAC-E2E-01')).toBeVisible();
      await expect(pageCom.getByText('Ref.: PAG-E2E-02')).toBeVisible();

      const gastoText = await pageCom.locator('main').innerText();
      assertNoTechnicalErrorCodes(gastoText);

      await pageCom.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-005-comercio-gasto-mensual-mobile.png'),
        fullPage: true,
      });

      // Particular redirigido fuera de /cliente/gasto
      await pagePart.goto('/cliente/gasto');
      await expect(pagePart).toHaveURL(/\/cliente$/);

      // ---------------------------------------------------------------------
      // 6. AC-006: /motociclista/ganancias para moto1 (390x844)
      // ---------------------------------------------------------------------
      await pageMoto.goto('/motociclista/ganancias');
      await expect(pageMoto.getByRole('heading', { name: 'Ganancias' })).toBeVisible();
      await expect(pageMoto.getByText('Hoy', { exact: true })).toBeVisible();
      await expect(pageMoto.getByText('Esta semana', { exact: true })).toBeVisible();
      await expect(pageMoto.getByText('Pendiente de transferencia')).toBeVisible();
      await expect(pageMoto.getByText('Transferido', { exact: true }).first()).toBeVisible();
      await expect(pageMoto.getByRole('heading', { name: 'Por día' })).toBeVisible();
      await expect(pageMoto.getByRole('heading', { name: 'Por semana' })).toBeVisible();
      await expect(pageMoto.getByRole('heading', { name: 'Historial de viajes' })).toBeVisible();
      await expect(pageMoto.getByText(/Plus \+/).first()).toBeVisible();
      await expect(pageMoto.getByText('Cargo de cancelación').first()).toBeVisible();

      const motoGananciasText = await pageMoto.locator('main').innerText();
      expect(motoGananciasText).not.toContain('499999');
      expect(motoGananciasText).not.toContain('480003');
      expect(motoGananciasText).not.toContain('480004');
      expect(motoGananciasText).not.toContain('39000702');
      expect(motoGananciasText).not.toContain('comision');
      if (comEnt.pinVisible) {
        expect(motoGananciasText).not.toContain(comEnt.pinVisible);
      }
      assertNoTechnicalErrorCodes(motoGananciasText);

      // Verificar controles táctiles >= 56 px en Motociclista
      const motoNavLinks = pageMoto.locator('nav[aria-label="Navegación principal"] a');
      const motoNavCount = await motoNavLinks.count();
      expect(motoNavCount).toBeGreaterThan(0);
      for (let i = 0; i < motoNavCount; i += 1) {
        const box = await motoNavLinks.nth(i).boundingBox();
        expect(box).toBeTruthy();
        expect(box!.height).toBeGreaterThanOrEqual(56);
      }

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-006-motociclista-ganancias-mobile.png'),
        fullPage: true,
      });

      // ---------------------------------------------------------------------
      // 7. AC-008: Desktop 1280x800 (alturas táctiles y columna <= 480 px)
      // ---------------------------------------------------------------------
      // Cliente: controles >= 48 px y columna <= 480 px
      await pageCom.setViewportSize({ width: 1280, height: 800 });
      await pageCom.goto('/cliente/gasto');
      await expect(pageCom.getByRole('heading', { name: 'Gasto del mes' })).toBeVisible();
      const comMainBox = await pageCom.locator('main').boundingBox();
      expect(comMainBox).toBeTruthy();
      expect(comMainBox!.width).toBeLessThanOrEqual(480);

      const verMisEnviosBox = await pageCom.getByRole('link', { name: 'Ver Mis envíos' }).boundingBox();
      expect(verMisEnviosBox).toBeTruthy();
      expect(verMisEnviosBox!.height).toBeGreaterThanOrEqual(48);

      // Motociclista: controles >= 56 px y columna <= 480 px + captura desktop
      await pageMoto.setViewportSize({ width: 1280, height: 800 });
      await pageMoto.goto('/motociclista/ganancias');
      await expect(pageMoto.getByRole('heading', { name: 'Ganancias' })).toBeVisible();
      const motoMainBox = await pageMoto.locator('main').boundingBox();
      expect(motoMainBox).toBeTruthy();
      expect(motoMainBox!.width).toBeLessThanOrEqual(480);

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-008-ganancias-gasto-desktop.png'),
        fullPage: true,
      });
    } finally {
      await contextPartEmpty.close();
      await contextMotoEmpty.close();
      await contextCom.close();
      await contextPart.close();
      await contextMoto.close();
    }
  });
});
