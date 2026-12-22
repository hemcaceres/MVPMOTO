import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-08/artifacts');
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
    'NO_AUTORIZADO',
    'ENVIO_YA_FINALIZADO',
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
    p_destinatario_nombre: 'Destinatario F08 E2E',
    p_destinatario_telefono: '+54 3757 498888',
  });
  expect(envErr).toBeNull();
  expect(env.ok).toBe(true);

  return {
    envioId: env.data.envio_id as string,
    pinVisible: (env.data.pin_visible as string | null) ?? null,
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
  const prevMonthDate = new Date(Date.UTC(y, m - 2, 1));
  const prevMonthStart = prevMonthDate.toISOString().slice(0, 10);
  void pad;

  const todayUtc = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = (todayUtc.getUTCDay() + 6) % 7;
  const thisMonday = new Date(todayUtc.getTime() - dayOfWeek * 86400_000);
  const lastMonday = new Date(thisMonday.getTime() - 7 * 86400_000);
  const twoMondaysAgo = new Date(thisMonday.getTime() - 14 * 86400_000);

  return {
    prevMonthStart,
    prevMonthMovAt: `${prevMonthStart.slice(0, 8)}15T15:00:00Z`,
    closedWeekDesde: twoMondaysAgo.toISOString().slice(0, 10),
    closedWeekHasta: lastMonday.toISOString().slice(0, 10),
    closedWeekMovAt: new Date(twoMondaysAgo.getTime() + 86400_000 + 15 * 3600_000).toISOString(),
  };
}

test.use({ actionTimeout: 15_000 });

test.describe('F-08 E2E: Panel de Administrador completo (AC-001..AC-008)', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  });

  test('AC-001..AC-008 en desktop 1280x800 y mobile 390x844', async ({ browser }) => {
    test.setTimeout(180_000);
    const admin = getAdminClient();
    const ts = Date.now();
    const fixtures = getBaPeriodFixtures();

    const emailComercio = `f08-e2e-com-${ts}@motomandado.test`;
    const emailParticular = `f08-e2e-part-${ts}@motomandado.test`;
    const emailMoto1 = `f08-e2e-moto1-${ts}@motomandado.test`;
    const emailMoto2 = `f08-e2e-moto2-${ts}@motomandado.test`;

    const contextAnon = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const contextCom = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const contextMoto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const contextAdminDesktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    let contextAdminMobile: Awaited<ReturnType<typeof browser.newContext>> | null = null;

    try {
      // ---------------------------------------------------------------------
      // 0. Preparar actores sintéticos y datos de prueba para F-08
      // ---------------------------------------------------------------------
      const { id: comId, client: comClient } = await crearUsuarioAutenticado(admin, emailComercio);
      const { id: partId, client: partClient } = await crearUsuarioAutenticado(admin, emailParticular);
      const { id: motoId, client: motoClient } = await crearUsuarioAutenticado(admin, emailMoto1);
      const { id: moto2Id, client: moto2Client } = await crearUsuarioAutenticado(admin, emailMoto2);

      expect(
        (
          await comClient.rpc('registrar_comercio', {
            p_nombre: 'Comercio F08 E2E',
            p_telefono: '+54 3757 410101',
            p_nombre_comercio: 'Farmacia Iguazú F08',
            p_direccion: ORIGEN.direccion,
            p_cuit: '20304050608',
            p_condicion_iva: 'Responsable Inscripto',
          })
        ).data.ok
      ).toBe(true);
      // F-17 (P-03): habilitar CC para fixture F-08.
      await admin
        .from('comercios')
        .update({ cuenta_corriente_estado: 'habilitada' })
        .eq('perfil_id', comId);

      expect(
        (
          await partClient.rpc('registrar_particular', {
            p_nombre: 'Particular F08 E2E',
            p_telefono: '+54 3757 420202',
          })
        ).data.ok
      ).toBe(true);

      const dniPath = `${motoId}/dni-frente.png`;
      const { error: uploadErr } = await admin.storage
        .from('dni-documentos')
        .upload(dniPath, SYNTHETIC_PNG, { contentType: 'image/png', upsert: true });
      expect(uploadErr).toBeNull();

      expect(
        (
          await motoClient.rpc('registrar_motociclista', {
            p_nombre: 'Moto F08 E2E',
            p_telefono: '+54 3757 430303',
            p_dni_numero: '38111222',
            p_dni_foto_path: dniPath,
            p_cvu_cbu: '0000003100081112223344',
          })
        ).data.ok
      ).toBe(true);

      // Poner motos disponibles y ubicadas
      expect(
        (
          await motoClient.rpc('actualizar_disponibilidad_y_ubicacion', {
            p_disponible: true,
            p_lat: PUNTO_MOTO.lat,
            p_lng: PUNTO_MOTO.lng,
            p_rumbo: 90,
          })
        ).data.ok
      ).toBe(true);

      const dni2Path = `${moto2Id}/dni-frente.png`;
      await admin.storage
        .from('dni-documentos')
        .upload(dni2Path, SYNTHETIC_PNG, { contentType: 'image/png', upsert: true });
      expect(
        (
          await moto2Client.rpc('registrar_motociclista', {
            p_nombre: 'Moto2 F08 E2E',
            p_telefono: '+54 3757 430304',
            p_dni_numero: '38111223',
            p_dni_foto_path: dni2Path,
            p_cvu_cbu: '0000003100081112223345',
          })
        ).data.ok
      ).toBe(true);
      expect(
        (
          await moto2Client.rpc('actualizar_disponibilidad_y_ubicacion', {
            p_disponible: true,
            p_lat: PUNTO_MOTO.lat,
            p_lng: PUNTO_MOTO.lng,
            p_rumbo: 90,
          })
        ).data.ok
      ).toBe(true);

      // Crear envío entregado en período cerrado para AC-005 (Comercio y Moto1)
      const envCerrado = await crearEnvioViaRpc(
        admin,
        comClient,
        comId,
        'F08 E2E Periodo Cerrado'
      );
      expect(
        (await motoClient.rpc('aceptar_envio', { p_envio_id: envCerrado.envioId })).data.ok
      ).toBe(true);
      expect(
        (
          await admin
            .from('envios')
            .update({ estado: 'entregado', finalizado_en: fixtures.closedWeekMovAt })
            .eq('id', envCerrado.envioId)
        ).error
      ).toBeNull();
      expect(
        (
          await admin.from('movimientos').insert([
            {
              envio_id: envCerrado.envioId,
              perfil_id: motoId,
              tipo: 'ganancia_motociclista',
              sentido: 'haber',
              monto_centavos: 170000,
              nota: 'Viaje cerrado E2E',
              creado_en: fixtures.closedWeekMovAt,
            },
            {
              envio_id: envCerrado.envioId,
              perfil_id: comId,
              tipo: 'cargo_cuenta_corriente',
              sentido: 'debe',
              monto_centavos: 200000,
              nota: 'Envío cerrado E2E',
              creado_en: fixtures.prevMonthMovAt,
            },
          ])
        ).error
      ).toBeNull();

      // Crear envío Comercio aceptado por Moto1 (para envío activo de moto1 + AC-004)
      const envComAceptado = await crearEnvioViaRpc(
        admin,
        comClient,
        comId,
        'F08 E2E Comercio Activo'
      );
      expect(
        (await motoClient.rpc('aceptar_envio', { p_envio_id: envComAceptado.envioId })).data.ok
      ).toBe(true);

      // Crear envío Particular pagado y aceptado por Moto2 (para AC-003 forzar_estado_admin)
      const envPartAceptado = await crearEnvioViaRpc(
        admin,
        partClient,
        partId,
        'F08 E2E Particular Forzar'
      );
      const pagoPart = await admin.rpc('procesar_pago_mercadopago', {
        p_envio_id: envPartAceptado.envioId,
        p_mp_payment_id: `mp-f08-e2e-${ts}`,
        p_mp_preference_id: `pref-f08-e2e-${ts}`,
        p_estado: 'approved',
        p_estado_detalle: 'accredited',
        p_monto_centavos: envPartAceptado.precioCentavos,
        p_moneda: 'ARS',
        p_payload_resumen: { source: 'e2e-f08' },
      });
      expect(pagoPart.error).toBeNull();
      expect(pagoPart.data.ok).toBe(true);
      expect(
        (await moto2Client.rpc('aceptar_envio', { p_envio_id: envPartAceptado.envioId })).data.ok
      ).toBe(true);

      // Crear envío Particular pagado y cancelado con reembolso 'fallido' (para AC-007)
      const envPartReembolso = await crearEnvioViaRpc(
        admin,
        partClient,
        partId,
        'F08 E2E Reembolso Fallido'
      );
      const pagoReemb = await admin.rpc('procesar_pago_mercadopago', {
        p_envio_id: envPartReembolso.envioId,
        p_mp_payment_id: `mp-f08-reemb-${ts}`,
        p_mp_preference_id: `pref-f08-reemb-${ts}`,
        p_estado: 'approved',
        p_estado_detalle: 'accredited',
        p_monto_centavos: envPartReembolso.precioCentavos,
        p_moneda: 'ARS',
        p_payload_resumen: { source: 'e2e-f08-reemb' },
      });
      expect(pagoReemb.error).toBeNull();
      const pagoReembId = pagoReemb.data.data.pago_id as string;
      const reembolsoIdempotency = `reembolso:${pagoReembId}:e2e`;

      const { error: updCancelErr } = await admin
        .from('envios')
        .update({ estado: 'cancelado' })
        .eq('id', envPartReembolso.envioId);
      expect(updCancelErr).toBeNull();

      const { data: reembRow, error: reembErr } = await admin
        .from('reembolsos')
        .insert({
          pago_id: pagoReembId,
          envio_id: envPartReembolso.envioId,
          motivo: 'cancelacion_buscando',
          monto_centavos: envPartReembolso.precioCentavos,
          estado: 'fallido',
          idempotency_key: reembolsoIdempotency,
          intentos: 1,
          error_detalle: 'Timeout simulado MP',
        })
        .select('id')
        .single();
      expect(reembErr).toBeNull();

      const { error: tareaFallidaErr } = await admin.from('tareas_salientes').insert({
        tipo: 'reembolso',
        envio_id: envPartReembolso.envioId,
        reembolso_id: reembRow!.id,
        clave_idempotencia: `reembolso:${reembRow!.id}:inicial`,
        estado: 'fallida',
        intentos: 3,
        max_intentos: 3,
        ultimo_error: 'Timeout simulado MP',
      });
      expect(tareaFallidaErr).toBeNull();

      // ---------------------------------------------------------------------
      // 1. AC-001: Redirección de no-admin (anon, comercio, moto)
      // ---------------------------------------------------------------------
      const pageAnon = await contextAnon.newPage();
      await pageAnon.goto('/admin');
      await expect(pageAnon).toHaveURL(/\/ingresar$/);

      const pageCom = await contextCom.newPage();
      await mockOsmTiles(pageCom);
      await loginWithMailpitOtp(pageCom, emailComercio);
      await expect(pageCom).toHaveURL(/\/cliente$/);
      await pageCom.goto('/admin');
      await expect(pageCom).toHaveURL(/\/cliente$/);

      const pageMoto = await contextMoto.newPage();
      await mockOsmTiles(pageMoto);
      await loginWithMailpitOtp(pageMoto, emailMoto1);
      await expect(pageMoto).toHaveURL(/\/motociclista$/);
      await pageMoto.goto('/admin');
      await expect(pageMoto).toHaveURL(/\/motociclista$/);

      // ---------------------------------------------------------------------
      // 2. AC-001: Login Admin + AdminShell desktop (1280x800) & mobile (390x844)
      // ---------------------------------------------------------------------
      const pageAdmin = await contextAdminDesktop.newPage();
      await mockOsmTiles(pageAdmin);
      await loginWithMailpitOtp(pageAdmin, 'admin@motomandado.test');
      await expect(pageAdmin).toHaveURL(/\/admin$/);

      await expect(pageAdmin.getByRole('heading', { name: 'Resumen operativo' })).toBeVisible();
      await expect(pageAdmin.getByText('Envíos activos')).toBeVisible();
      await expect(pageAdmin.getByText('Reembolsos y tareas fallidas')).toBeVisible();

      // Verificar max-w-[1200px] y controles >= 48px
      const shellWidth = await pageAdmin.locator('div.max-w-\\[1200px\\]').first().boundingBox();
      expect(shellWidth).toBeTruthy();
      expect(shellWidth!.width).toBeLessThanOrEqual(1200);

      for (const label of [
        'Resumen',
        'Envíos',
        'Motociclistas',
        'Liquidaciones',
        'Configuración',
        'Cuenta',
      ]) {
        const navLink = pageAdmin.getByRole('link', { name: label, exact: true });
        await expect(navLink).toBeVisible();
        const box = await navLink.boundingBox();
        expect(box).toBeTruthy();
        expect(box!.height).toBeGreaterThanOrEqual(48);
      }

      const resumenText = await pageAdmin.locator('body').innerText();
      assertNoTechnicalErrorCodes(resumenText);

      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-001-admin-resumen-desktop.png'),
        fullPage: false,
      });

      // Mobile 390x844 (reutilizando sesión autenticada de Admin para evitar rate-limit OTP)
      contextAdminMobile = await browser.newContext({
        viewport: { width: 390, height: 844 },
        storageState: await contextAdminDesktop.storageState(),
      });
      const pageAdminMob = await contextAdminMobile.newPage();
      await mockOsmTiles(pageAdminMob);
      await pageAdminMob.goto('/admin');
      await expect(pageAdminMob).toHaveURL(/\/admin$/);
      await expect(pageAdminMob.getByRole('heading', { name: 'Resumen operativo' })).toBeVisible();
      await pageAdminMob.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-001-admin-resumen-mobile.png'),
        fullPage: false,
      });

      // ---------------------------------------------------------------------
      // 3. AC-002: Monitoreo de Envíos y detalle con teléfonos y estado PIN
      // ---------------------------------------------------------------------
      await pageAdmin.getByRole('link', { name: 'Envíos', exact: true }).click();
      await expect(pageAdmin).toHaveURL(/\/admin\/envios$/);
      await expect(pageAdmin.getByRole('heading', { name: 'Envíos' })).toBeVisible();

      await pageAdmin.locator('#filtro-busqueda').fill('Destinatario F08 E2E');
      await pageAdmin.getByRole('button', { name: 'Filtrar' }).click();
      await expect(pageAdmin.getByText('Farmacia Iguazú F08').first()).toBeVisible();

      // Abrir detalle del envío Particular aceptado
      await pageAdmin.goto(`/admin/envios/${envPartAceptado.envioId}`);
      await expect(pageAdmin.getByText('Contactos y teléfonos')).toBeVisible();
      await expect(pageAdmin.getByText('+54 3757 420202')).toBeVisible();
      await expect(pageAdmin.getByText('+54 3757 498888')).toBeVisible();
      await expect(pageAdmin.getByText('+54 3757 430304')).toBeVisible();
      await expect(pageAdmin.getByText('Estado del PIN')).toBeVisible();
      await expect(pageAdmin.getByText('0 / 5')).toBeVisible();

      const detalleText = await pageAdmin.locator('body').innerText();
      if (envPartAceptado.pinVisible) {
        expect(detalleText).not.toContain(envPartAceptado.pinVisible);
      }

      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-002-admin-envios-detalle-desktop.png'),
        fullPage: false,
      });

      // ---------------------------------------------------------------------
      // 4. AC-003: forzar_estado_admin desde UI (motivo obligatorio + reembolso parcial)
      // ---------------------------------------------------------------------
      await pageAdmin.locator('#forzar-estado-destino').selectOption('cancelado');
      await pageAdmin.getByRole('radio', { name: /Reembolso parcial/i }).check();

      // Intentar sin motivo -> error amigable (bypass HTML5 required via evaluate)
      await pageAdmin.locator('#forzar-estado-motivo').evaluate((el: HTMLTextAreaElement) => {
        el.required = false;
      });
      await pageAdmin.getByRole('button', { name: 'Confirmar cambio de estado' }).click();
      await expect(
        pageAdmin.getByText('Ingresá un motivo para justificar el cambio de estado.')
      ).toBeVisible();

      // Enviar con motivo válido
      await pageAdmin
        .locator('#forzar-estado-motivo')
        .fill('Cancelación operativa E2E con reembolso parcial');
      await pageAdmin.getByRole('button', { name: 'Confirmar cambio de estado' }).click();
      await expect(
        pageAdmin.getByText(/Estado actualizado de aceptado a cancelado\. Se encoló un reembolso/)
      ).toBeVisible();
      await expect(
        pageAdmin.getByText(/Este envío ya está en estado final \(cancelado\)/)
      ).toBeVisible();

      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-003-admin-forzar-estado-desktop.png'),
        fullPage: false,
      });

      // ---------------------------------------------------------------------
      // 5. AC-004: Motociclistas — visor DNI por signed URL, suspender (alerta activo) y reactivar
      // ---------------------------------------------------------------------
      await pageAdmin.goto(`/admin/motociclistas/${motoId}`);
      await expect(pageAdmin.getByRole('heading', { name: 'Moto F08 E2E' })).toBeVisible();
      await expect(pageAdmin.getByText('38111222')).toBeVisible();
      await expect(pageAdmin.getByText('0000003100081112223344')).toBeVisible();
      await expect(pageAdmin.getByText(/tiene un envío activo en curso/i)).toBeVisible();

      await pageAdmin.getByRole('button', { name: 'Ver DNI' }).click();
      const dniImg = pageAdmin.getByRole('img', { name: 'Documento de identidad del motociclista' });
      await expect(dniImg).toBeVisible();
      const loadedOk = await dniImg.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0
      );
      expect(loadedOk).toBe(true);

      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-004-admin-motociclistas-dni-desktop.png'),
        fullPage: false,
      });

      // Simular suspensión temporal previa también para probar levantamiento al reactivar
      await admin
        .from('motociclistas')
        .update({ suspendido_hasta: new Date(Date.now() + 24 * 3600_000).toISOString() })
        .eq('perfil_id', motoId);
      await pageAdmin.reload();

      await pageAdmin.locator('#moto-suspension-motivo').fill('Revisión preventiva E2E');
      await pageAdmin.getByRole('button', { name: 'Suspender' }).click();
      await expect(pageAdmin.getByText('Motociclista suspendido correctamente.')).toBeVisible();

      // Reactivar levantando suspensión temporal
      await pageAdmin
        .getByLabel('Levantar también suspensión temporal (24 h) si está vigente')
        .check();
      await pageAdmin.locator('#moto-suspension-motivo').fill('Documentación verificada E2E');
      await pageAdmin.getByRole('button', { name: 'Reactivar' }).click();
      await expect(pageAdmin.getByText('Motociclista reactivado correctamente.')).toBeVisible();

      const { data: motoPostReact } = await admin
        .from('motociclistas')
        .select('suspendido_admin, suspendido_hasta')
        .eq('perfil_id', motoId)
        .single();
      expect(motoPostReact?.suspendido_admin).toBe(false);
      expect(motoPostReact?.suspendido_hasta).toBeNull();

      // ---------------------------------------------------------------------
      // 6. AC-005: Histórico semanal Motociclistas (solo lectura desde F-16) y Cuentas Corrientes Comercios
      // ---------------------------------------------------------------------
      await pageAdmin.goto(
        `/admin/liquidaciones?tab=motociclistas&desde=${fixtures.closedWeekDesde}&hasta=${fixtures.closedWeekHasta}`
      );
      await expect(pageAdmin.getByText('Moto F08 E2E').first()).toBeVisible();
      await expect(
        pageAdmin.getByText(/Histórico semanal de solo lectura/i)
      ).toBeVisible();
      await expect(
        pageAdmin.getByRole('button', { name: 'Marcar como transferido' })
      ).toHaveCount(0);

      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-005-admin-liquidaciones-desktop.png'),
        fullPage: false,
      });

      // Comercios: mes cerrado -> Facturado -> Pagado
      await pageAdmin.goto(
        `/admin/liquidaciones?tab=comercios&mesInicio=${fixtures.prevMonthStart}`
      );
      await expect(pageAdmin.getByText('Farmacia Iguazú F08').first()).toBeVisible();
      const cardComercioF08 = pageAdmin
        .locator('div.rounded-\\[12px\\]')
        .filter({ has: pageAdmin.getByLabel('Referencia cuenta Farmacia Iguazú F08') });
      await pageAdmin.getByLabel('Referencia cuenta Farmacia Iguazú F08').fill('FAC-F08-E2E');
      await cardComercioF08.getByRole('button', { name: 'Marcar como facturado' }).click();
      await expect(
        pageAdmin.getByText(/Cuenta corriente de Farmacia Iguazú F08 marcada como facturado/)
      ).toBeVisible();

      await pageAdmin.getByLabel('Referencia cuenta Farmacia Iguazú F08').fill('PAG-F08-E2E');
      await cardComercioF08.getByRole('button', { name: 'Marcar como pagado' }).click();
      await expect(
        pageAdmin.getByText(/Cuenta corriente de Farmacia Iguazú F08 marcada como pagado/)
      ).toBeVisible();

      // Verificar reflejo en /motociclista/ganancias y /cliente/gasto
      await pageMoto.goto('/motociclista/ganancias');
      await expect(pageMoto.getByText('Transferido').first()).toBeVisible();

      await pageCom.goto('/cliente/gasto');
      await expect(pageCom.getByText('Pagado').first()).toBeVisible();
      await expect(pageCom.getByText(/PAG-F08-E2E/).first()).toBeVisible();

      // ---------------------------------------------------------------------
      // 7. AC-006: Ajuste manual append-only en movimientos y saldo actualizado
      // ---------------------------------------------------------------------
      await pageAdmin.goto('/admin/liquidaciones?tab=ajustes');
      await pageAdmin.locator('#ajuste-perfil').selectOption(motoId);
      await pageAdmin.locator('#ajuste-sentido').selectOption('haber');
      await pageAdmin.locator('#ajuste-monto').fill('500');
      await pageAdmin.locator('#ajuste-nota').fill('Bono operativo F08 E2E');
      await pageAdmin.getByRole('button', { name: 'Registrar ajuste' }).click();
      await expect(
        pageAdmin.getByText('Ajuste registrado en movimientos (append-only).')
      ).toBeVisible();
      await expect(pageAdmin.getByText('Bono operativo F08 E2E')).toBeVisible();

      await pageMoto.goto('/motociclista/ganancias');
      await expect(pageMoto.getByText('$ 500').first()).toBeVisible();

      // ---------------------------------------------------------------------
      // 8. AC-007: Reintento manual de reembolso 'fallido' preservando idempotency_key
      // ---------------------------------------------------------------------
      await pageAdmin.goto('/admin/liquidaciones?tab=reembolsos&estadoReembolso=fallido');
      await expect(pageAdmin.getByText(reembolsoIdempotency)).toBeVisible();
      await pageAdmin.getByRole('button', { name: 'Reintentar reembolso' }).first().click();
      await expect(
        pageAdmin.getByText(`Reembolso reencolado con idempotency_key intacta (${reembolsoIdempotency}).`)
      ).toBeVisible();

      // Despachar outbox en modo stub y verificar estado 'aprobado' + idempotency_key preservada
      const dispatchSecret = process.env.DISPATCH_SECRET ?? '';
      const dispRes = await pageAdmin.request.post('/api/tareas/despachar', {
        headers: {
          'x-dispatch-secret': dispatchSecret,
        },
        data: { limite: 20 },
      });
      expect(dispRes.ok()).toBe(true);

      const { data: reembFinal } = await admin
        .from('reembolsos')
        .select('estado, idempotency_key')
        .eq('id', reembRow!.id)
        .single();
      expect(reembFinal?.estado).toBe('aprobado');
      expect(reembFinal?.idempotency_key).toBe(reembolsoIdempotency);

      // ---------------------------------------------------------------------
      // 9. AC-008: Configuración dinámica, Editor Leaflet Zona de servicio y nueva cotización
      // ---------------------------------------------------------------------
      // Desde F-12 la tarifa y la zona son de cada ciudad (/admin/ciudades/[id]).
      const { data: ciudadIgu } = await admin
        .from('ciudades')
        .select('id')
        .eq('codigo', 'IGU')
        .single();
      await pageAdmin.goto('/admin/ciudades');
      await expect(
        pageAdmin.getByRole('heading', { name: 'Ciudades', exact: true })
      ).toBeVisible();
      await pageAdmin.goto(`/admin/ciudades/${ciudadIgu!.id}`);
      await expect(pageAdmin.getByRole('heading', { level: 1 })).toContainText('Puerto Iguazú');

      // Cambiar tarifa por km a 1200 ARS
      await pageAdmin.locator('#cfg-tarifa').fill('1200');
      await pageAdmin.getByRole('button', { name: 'Guardar ciudad' }).click();
      await expect(
        pageAdmin.getByText(/Ciudad guardada .* Aplica a nuevas cotizaciones\./)
      ).toBeVisible();

      // Verificar punto dentro de zona en el editor Leaflet y guardar zona
      await pageAdmin.getByRole('button', { name: 'Verificar punto' }).click();
      await expect(pageAdmin.getByText('Dentro de la zona de servicio')).toBeVisible();

      // Insertar vértice intermedio en el editor Leaflet y guardar zona
      await pageAdmin.locator('.motomandado-zone-midpoint').first().click({ force: true });
      await pageAdmin.getByRole('button', { name: 'Guardar zona de servicio' }).click();
      await expect(
        pageAdmin.getByText(/Zona de servicio guardada/)
      ).toBeVisible();

      await pageAdmin
        .getByRole('heading', { name: 'Zona de servicio de Puerto Iguazú' })
        .scrollIntoViewIfNeeded();
      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-008-admin-config-zona-desktop.png'),
        fullPage: false,
      });

      // Verificar impacto en nueva cotización
      const { data: cotNueva } = await admin.rpc('cotizar_envio', {
        p_cliente_id: comId,
        p_origen_direccion: ORIGEN.direccion,
        p_origen_lat: ORIGEN.lat,
        p_origen_lng: ORIGEN.lng,
        p_destino_direccion: DESTINO.direccion,
        p_destino_lat: DESTINO.lat,
        p_destino_lng: DESTINO.lng,
        p_distancia_m: 3000,
        p_duracion_seg: 300,
        p_ruta_geojson: RUTA_GEOJSON_STUB,
      });
      expect(cotNueva.ok).toBe(true);
      expect(Number(cotNueva.data.precio_base_centavos)).toBe(360000);
    } finally {
      await contextAnon.close();
      await contextCom.close();
      await contextMoto.close();
      await contextAdminDesktop.close();
      await contextAdminMobile?.close();
    }
  });
});
