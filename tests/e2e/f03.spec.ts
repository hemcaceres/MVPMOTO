import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { expectSinErroresDeHidratacion, vigilarHidratacion } from './hidratacion';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-03/artifacts');

const SYNTHETIC_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

const PUERTO_IGUAZU_CENTRO = { latitude: -25.5991, longitude: -54.5735 };
const PUERTO_IGUAZU_LEJOS_2500M = { latitude: -25.6216, longitude: -54.5735 };
const PUERTO_IGUAZU_CERCA_650M = { latitude: -25.605, longitude: -54.5735 };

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

async function getUserIdByEmail(admin: SupabaseClient, email: string): Promise<string> {
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (error) throw error;
  const user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!user) throw new Error(`Usuario no encontrado en auth.users: ${email}`);
  return user.id;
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
          const admin = getAdminClient();
          const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
            type: 'magiclink',
            email,
          });
          if (!linkErr && linkData.properties?.email_otp) {
            return linkData.properties.email_otp;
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
    'MOTOCICLISTA_NO_ELEGIBLE',
    'ENVIO_YA_TOMADO',
    'SUSPENDIDO_TEMPORAL',
    'SUSPENDIDO_ADMIN',
    '23505',
    '42501',
    'JWT',
    'stack',
    'Supabase',
  ];
  for (const token of forbidden) {
    expect(text).not.toContain(token);
  }
}

async function registrarMotociclistaE2E(
  page: Page,
  email: string,
  nombre: string,
  telefono: string,
  dni: string,
  cvu: string
) {
  await loginWithMailpitOtp(page, email);
  await expect(page).toHaveURL(/\/elegir-rol$/);

  await page.getByRole('button', { name: /Quiero repartir/i }).click();
  await page.locator('#m-nombre').fill(nombre);
  await page.locator('#m-telefono').fill(telefono);
  await page.locator('#m-dni').fill(dni);
  await page.locator('#m-dni-foto').setInputFiles({
    name: 'dni-sintetico.png',
    mimeType: 'image/png',
    buffer: SYNTHETIC_PNG,
  });
  await page.locator('#m-cvu').fill(cvu);
  await page.getByRole('button', { name: 'Completar registro' }).click();
  await expect(page).toHaveURL(/\/motociclista$/);
}

async function registrarComercioE2E(page: Page, email: string) {
  await loginWithMailpitOtp(page, email);
  await expect(page).toHaveURL(/\/elegir-rol$/);

  await page.getByRole('button', { name: /Tengo un comercio/i }).click();
  await page.locator('#c-nombre').fill('Carolina Duarte');
  await page.locator('#c-telefono').fill('+54 3757 420100');
  await page.locator('#c-comercio').fill('Despensa Iguazú F03');
  await page.locator('#c-direccion').fill('Av. Victoria Aguirre 100');
  await page.locator('#c-cuit').fill('20304050609');
  await page.locator('#c-iva').selectOption('Monotributista');
  await page.getByRole('button', { name: 'Crear cuenta de comercio' }).click();
  await expect(page).toHaveURL(/\/cliente$/);
}

async function crearEnvioDesdeComercioUi(
  page: Page,
  descripcion: string,
  destinatarioNombre: string,
  destinatarioTelefono: string
): Promise<string> {
  await page.goto('/cliente');
  await page.getByRole('button', { name: 'Pedir moto' }).click();
  await expect(page.getByRole('heading', { name: 'Nuevo envío' })).toBeVisible();

  const inputOrigen = page.locator('#input-origen');
  if (await inputOrigen.isVisible()) {
    await inputOrigen.fill('Av. Victoria');
    await page
      .getByRole('listbox', { name: 'Sugerencias de origen' })
      .getByRole('button', { name: /Av\. Victoria Aguirre 100/i })
      .click();

    const radioFijo = page
      .getByRole('radiogroup', { name: '¿Este punto es tu origen fijo o es eventual?' })
      .getByRole('radio', { name: 'Usar como origen fijo' });
    if (await radioFijo.isVisible()) {
      await radioFijo.click();
    }
  }

  await page.locator('#input-destino').fill('Av. Tres');
  await page
    .getByRole('listbox', { name: 'Sugerencias de destino' })
    .getByRole('button', { name: /Av\. Tres Fronteras 550/i })
    .click();

  await page.locator('#input-descripcion').fill(descripcion);
  await page.locator('#input-destinatario-nombre').fill(destinatarioNombre);
  await page.locator('#input-destinatario-telefono').fill(destinatarioTelefono);

  await page.getByRole('button', { name: 'Ver precio' }).click();
  await expect(page.getByRole('heading', { name: 'Confirmar envío' })).toBeVisible();
  await page.getByRole('button', { name: 'Pedir moto' }).click();

  await expect(page).toHaveURL(/\/cliente\/envios\/[0-9a-f-]+$/);
  return page.url().split('/').pop()!;
}

test.describe('F-03 E2E: Disponibilidad, geolocalización, radio dinámico, ofertas y aceptación atómica', () => {
  test.beforeAll(async () => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    // Aislar F-03 de envíos 'buscando' residuales de suites previas (p.ej. F-02)
    const admin = getAdminClient();
    await admin.from('envios').update({ estado: 'cancelado' }).eq('estado', 'buscando');
  });

  test('AC-002 y AC-003: permiso denegado, disponibilidad en mapa con recarga, desactivación y suspensión temporal/admin', async ({
    browser,
  }) => {
    const admin = getAdminClient();
    const emailMoto = 'e2e-f03-moto-disp@motomandado.test';

    const context: BrowserContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    const hidratacionPage = vigilarHidratacion(page);
    await mockOsmTiles(page);

    try {
      await registrarMotociclistaE2E(
        page,
        emailMoto,
        'Mateo Acosta',
        '+54 3757 431001',
        '00000101',
        '0000000000000000000101'
      );
      const motoId = await getUserIdByEmail(admin, emailMoto);

      // AC-002 (a): Permiso de geolocalización denegado -> "Sin ubicación", disponible=false
      const switchBtn = page.getByRole('switch');
      await expect(switchBtn).toBeVisible();
      const switchBox = await switchBtn.boundingBox();
      expect(switchBox).not.toBeNull();
      expect(switchBox!.height).toBeGreaterThanOrEqual(56);

      await switchBtn.click();

      await expect(page.locator('main [role="alert"]')).toContainText('Sin ubicación');
      await expect(switchBtn).toHaveAttribute('aria-checked', 'false');
      assertNoTechnicalErrorCodes((await page.locator('main').textContent()) ?? '');

      const { data: motoSinUbic } = await admin
        .from('motociclistas')
        .select('disponible')
        .eq('perfil_id', motoId)
        .single();
      expect(motoSinUbic?.disponible).toBe(false);

      await page.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-002-sin-ubicacion-mobile.png'),
        fullPage: true,
      });

      // AC-002 (b): Conceder geolocalización en Puerto Iguazú -> Disponible, verde selva, fila en ubicaciones, reload
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation(PUERTO_IGUAZU_CENTRO);

      await switchBtn.click();
      await expect(switchBtn).toHaveAttribute('aria-checked', 'true');
      await expect(switchBtn).toContainText('Disponible');

      await expect(switchBtn).toHaveCSS('background-color', 'rgb(30, 86, 49)'); // #1E5631

      await expect(
        page
          .getByRole('region', { name: 'Mapa de disponibilidad' })
          .locator('.leaflet-control-attribution')
      ).toContainText('OpenStreetMap');

      const { data: ubicDb, error: ubicErr } = await admin
        .from('ubicaciones')
        .select('motociclista_id, actualizado_en')
        .eq('motociclista_id', motoId)
        .single();
      expect(ubicErr).toBeNull();
      expect(ubicDb?.motociclista_id).toBe(motoId);
      expect(ubicDb?.actualizado_en).toBeTruthy();

      await page.reload();
      await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByRole('switch')).toContainText('Disponible');
      await expect(
        page
          .getByRole('region', { name: 'Mapa de disponibilidad' })
          .locator('.leaflet-control-attribution')
      ).toBeVisible();

      await page.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-002-disponible-mapa-mobile.png'),
        fullPage: true,
      });

      // Desactivar a No disponible
      await page.getByRole('switch').click();
      await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
      await expect(page.getByRole('switch')).toContainText('No disponible');

      const { data: motoDesact } = await admin
        .from('motociclistas')
        .select('disponible')
        .eq('perfil_id', motoId)
        .single();
      expect(motoDesact?.disponible).toBe(false);

      // AC-003: Suspensión temporal en hora Buenos Aires + /motociclista/cuenta + admin
      const futuroIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const horaEsperadaBsAs = new Intl.DateTimeFormat('es-AR', {
        timeZone: 'America/Argentina/Buenos_Aires',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(futuroIso));

      await admin
        .from('motociclistas')
        .update({ suspendido_hasta: futuroIso })
        .eq('perfil_id', motoId);

      await page.reload();
      await expect(page.getByRole('switch')).toBeDisabled();
      await expect(page.locator('main [role="alert"]')).toContainText(
        `Podés volver a conectarte a las ${horaEsperadaBsAs}.`
      );
      await expect(
        page
          .getByRole('region', { name: 'Mapa de disponibilidad' })
          .locator('.leaflet-control-attribution')
      ).toBeVisible();

      await page.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-003-suspendido-mobile.png'),
        fullPage: true,
      });

      await page.goto('/motociclista/cuenta');
      await expect(page.locator('main [role="alert"]')).toContainText(
        `Podés volver a conectarte a las ${horaEsperadaBsAs}.`
      );

      await admin
        .from('motociclistas')
        .update({ suspendido_hasta: null, suspendido_admin: true })
        .eq('perfil_id', motoId);

      await page.goto('/motociclista');
      await expect(page.getByRole('switch')).toBeDisabled();
      await expect(page.locator('main [role="alert"]')).toContainText(
        'Tu cuenta está suspendida por administración.'
      );
      expectSinErroresDeHidratacion(hidratacionPage);
    } finally {
      await context.close();
    }
  });

  test('AC-004, AC-005, AC-006 y AC-007: ampliación de radio, hoja con Plus y Pasar, carrera 2 navegadores y persistencia en Motociclista y Cliente', async ({
    browser,
  }) => {
    const admin = getAdminClient();
    const emailComercio = 'e2e-f03-comercio@motomandado.test';
    const emailMoto1 = 'e2e-f03-moto1@motomandado.test';
    const emailMoto2 = 'e2e-f03-moto2@motomandado.test';

    const ctxComercio = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const ctxMoto1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const ctxMoto2 = await browser.newContext({ viewport: { width: 390, height: 844 } });

    const pageComercio = await ctxComercio.newPage();

    const hidratacionPageComercio = vigilarHidratacion(pageComercio);
    const pageMoto1 = await ctxMoto1.newPage();
    const hidratacionPageMoto1 = vigilarHidratacion(pageMoto1);
    const pageMoto2 = await ctxMoto2.newPage();
    const hidratacionPageMoto2 = vigilarHidratacion(pageMoto2);

    await Promise.all([
      mockOsmTiles(pageComercio),
      mockOsmTiles(pageMoto1),
      mockOsmTiles(pageMoto2),
    ]);

    const { data: configOrig, error: configOrigErr } = await admin
      .from('ciudades')
      .select('franjas_criticas')
      .eq('codigo', 'IGU')
      .single();
    if (configOrigErr) {
      throw new Error(`No se pudo leer ciudades.franjas_criticas (IGU): ${configOrigErr.message}`);
    }

    try {
      // Forzar franja crítica activa 24/7 para garantizar Plus +$X en AC-005
      const { error: updConfigErr } = await admin
        .from('ciudades')
        .update({
          franjas_criticas: [{ dias: [0, 1, 2, 3, 4, 5, 6], desde: '00:00', hasta: '23:59' }],
        })
        .eq('codigo', 'IGU');
      if (updConfigErr) {
        throw new Error(`No se pudo actualizar ciudades.franjas_criticas (IGU): ${updConfigErr.message}`);
      }

      await Promise.all([
        registrarComercioE2E(pageComercio, emailComercio),
        registrarMotociclistaE2E(
          pageMoto1,
          emailMoto1,
          'Lucas Pereyra',
          '+54 3757 432001',
          '00000201',
          '0000000000000000000201'
        ),
        registrarMotociclistaE2E(
          pageMoto2,
          emailMoto2,
          'Sofía Benítez',
          '+54 3757 432002',
          '00000202',
          '0000000000000000000202'
        ),
      ]);

      const moto1Id = await getUserIdByEmail(admin, emailMoto1);
      const comercioId = await getUserIdByEmail(admin, emailComercio);
      // F-17 (P-03): habilitar CC para fixture F-03.
      await admin
        .from('comercios')
        .update({ cuenta_corriente_estado: 'habilitada' })
        .eq('perfil_id', comercioId);

      // ------------------------------------------------------------------
      // AC-004 y AC-005: Moto1 a ~2.5 km (fuera de 2000 m), ampliación > 3 min, hoja Plus y Pasar
      // ------------------------------------------------------------------
      await ctxMoto1.grantPermissions(['geolocation']);
      await ctxMoto1.setGeolocation(PUERTO_IGUAZU_LEJOS_2500M);
      await pageMoto1.getByRole('switch').click();
      await expect(pageMoto1.getByRole('switch')).toHaveAttribute('aria-checked', 'true');

      const telDest1 = '3757409988';
      const envioId1 = await crearEnvioDesdeComercioUi(
        pageComercio,
        'Caja farmacia F03',
        'Valeria Gómez',
        telDest1
      );

      // A minuto 0 (radio 2000 m), Moto1 a ~2.5 km NO debe ver la oferta
      await pageMoto1.waitForTimeout(1500);
      await expect(pageMoto1.getByRole('dialog')).toHaveCount(0);

      // Simular > 3 minutos en buscando_desde (radio pasa a 3000 m)
      const haceCuatroMin = new Date(Date.now() - 4 * 60 * 1000).toISOString();
      await admin
        .from('envios')
        .update({ buscando_desde: haceCuatroMin })
        .eq('id', envioId1);

      const dialogMoto1 = pageMoto1.getByRole('dialog');
      await expect(dialogMoto1).toBeVisible({ timeout: 22_000 });

      // AC-005 (actualizado F-21): oferta a ciegas, sin Plus/distancias/paquete, alturas y privacidad
      await expect(dialogMoto1.getByText('Tenés un envío para tomar')).toBeVisible();
      await expect(dialogMoto1.getByText(/^\d{2}:\d{2}$/)).toBeVisible({ timeout: 5_000 });
      await expect(dialogMoto1.getByText(/Plus \+\$/)).toHaveCount(0);
      await expect(dialogMoto1.getByText('Al origen')).toHaveCount(0);
      await expect(dialogMoto1.getByText('Del envío')).toHaveCount(0);
      await expect(dialogMoto1.getByText('Caja farmacia F03')).toHaveCount(0);
      await expect(dialogMoto1.locator('.leaflet-container')).toHaveCount(0);

      const btnAceptar = dialogMoto1.getByRole('button', { name: 'Aceptar' });
      const btnPasar = dialogMoto1.getByRole('button', { name: 'Pasar' });
      const aceptarBox = await btnAceptar.boundingBox();
      const pasarBox = await btnPasar.boundingBox();
      expect(aceptarBox!.height).toBeGreaterThanOrEqual(64);
      expect(pasarBox!.height).toBeGreaterThanOrEqual(56);

      // Cero PIN ni teléfonos en el DOM de la oferta
      const { data: pinE1 } = await admin
        .from('envio_pines')
        .select('pin_visible')
        .eq('envio_id', envioId1)
        .single();
      const domText = (await pageMoto1.locator('body').innerText()) ?? '';
      expect(domText).not.toContain(telDest1);
      expect(domText).not.toContain('420100');
      if (pinE1?.pin_visible) {
        expect(domText).not.toContain(pinE1.pin_visible);
      }

      await pageMoto1.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-005-oferta-plus-mobile.png'),
        fullPage: true,
      });

      // Tocar Pasar -> cierra hoja y mantiene envío en buscando
      await btnPasar.click();
      await expect(dialogMoto1).toHaveCount(0);

      const { data: ofertaPasada } = await admin
        .from('ofertas')
        .select('estado')
        .eq('envio_id', envioId1)
        .eq('motociclista_id', moto1Id)
        .single();
      expect(ofertaPasada?.estado).toBe('pasada');

      const { data: envio1Estado } = await admin
        .from('envios')
        .select('estado')
        .eq('id', envioId1)
        .single();
      expect(envio1Estado?.estado).toBe('buscando');

      // Cerrar envioId1 antes de AC-006 para que Moto1 y Moto2 compitan por el mismo envío (envioId2)
      await admin.from('envios').update({ estado: 'cancelado' }).eq('id', envioId1);

      // ------------------------------------------------------------------
      // AC-006: Carrera real simultánea entre 2 contextos de navegador
      // ------------------------------------------------------------------
      await ctxMoto1.setGeolocation(PUERTO_IGUAZU_CERCA_650M);
      // Desactivar y reactivar para actualizar ubicación de Moto1 cerca de Origen
      await pageMoto1.getByRole('switch').click();
      await expect(pageMoto1.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
      await pageMoto1.getByRole('switch').click();
      await expect(pageMoto1.getByRole('switch')).toHaveAttribute('aria-checked', 'true');

      await ctxMoto2.grantPermissions(['geolocation']);
      await ctxMoto2.setGeolocation(PUERTO_IGUAZU_CERCA_650M);
      await pageMoto2.getByRole('switch').click();
      await expect(pageMoto2.getByRole('switch')).toHaveAttribute('aria-checked', 'true');

      const envioId2 = await crearEnvioDesdeComercioUi(
        pageComercio,
        'Sobre urgente F03',
        'Martín Sosa',
        '3757407766'
      );

      const dialog1 = pageMoto1.getByRole('dialog');
      const dialog2 = pageMoto2.getByRole('dialog');
      await expect(dialog1).toBeVisible({ timeout: 22_000 });
      await expect(dialog2).toBeVisible({ timeout: 22_000 });

      await Promise.all([
        dialog1.getByRole('button', { name: 'Aceptar' }).click(),
        dialog2.getByRole('button', { name: 'Aceptar' }).click(),
      ]);

      // Esperar resolución en ambos contextos
      await expect
        .poll(
          async () => {
            const m1Won = await pageMoto1
              .getByText('Dejá la app abierta mientras repartís.')
              .isVisible();
            const m2Won = await pageMoto2
              .getByText('Dejá la app abierta mientras repartís.')
              .isVisible();
            const m1Lost = await pageMoto1.getByText('Ya la tomó otro.').isVisible();
            const m2Lost = await pageMoto2.getByText('Ya la tomó otro.').isVisible();
            return (m1Won && m2Lost) || (m2Won && m1Lost);
          },
          { timeout: 15_000 }
        )
        .toBe(true);

      const moto1Gano = await pageMoto1
        .getByText('Dejá la app abierta mientras repartís.')
        .isVisible();
      const winnerPage = moto1Gano ? pageMoto1 : pageMoto2;
      const loserPage = moto1Gano ? pageMoto2 : pageMoto1;
      const winnerNombre = moto1Gano ? 'Lucas Pereyra' : 'Sofía Benítez';

      await expect(loserPage.getByRole('dialog')).toHaveCount(0);
      await expect(loserPage.getByText('Ya la tomó otro.')).toBeVisible();

      await winnerPage.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-006-envio-aceptado-mobile.png'),
        fullPage: true,
      });
      await loserPage.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-006-ya-la-tomo-otro-mobile.png'),
        fullPage: true,
      });

      // ------------------------------------------------------------------
      // AC-007: Recarga en Motociclista (390x844 y 1280x800) y en Cliente
      // ------------------------------------------------------------------
      await winnerPage.reload();
      await expect(winnerPage.getByText('Aceptado', { exact: true })).toBeVisible();
      await expect(
        winnerPage.getByText('Dejá la app abierta mientras repartís.')
      ).toBeVisible();
      await expect(winnerPage.getByRole('link', { name: 'Cuenta / Salir' })).toHaveCount(0);
      await expect(
        winnerPage.getByRole('navigation', { name: 'Navegación principal' })
      ).toBeHidden();
      await expect(winnerPage.getByRole('button', { name: /Retiré el paquete/i })).toBeVisible();

      await winnerPage.setViewportSize({ width: 1280, height: 800 });
      await winnerPage.reload();
      await expect(
        winnerPage.getByText('Dejá la app abierta mientras repartís.')
      ).toBeVisible();
      await expect(
        winnerPage
          .getByRole('region', { name: 'Mapa del envío activo' })
          .locator('.leaflet-control-attribution')
      ).toBeVisible();
      const shellWidth = await winnerPage.evaluate(() => {
        const el = document.querySelector('div.max-w-\\[480px\\]');
        return el ? el.getBoundingClientRect().width : 9999;
      });
      expect(shellWidth).toBeLessThanOrEqual(480);

      await winnerPage.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-007-envio-aceptado-desktop.png'),
        fullPage: true,
      });

      // Cliente recarga /cliente/envios/[id] y ve Aceptado + nombre del motociclista + PIN
      await pageComercio.goto(`/cliente/envios/${envioId2}`);
      await pageComercio.reload();
      await expect(pageComercio.getByText('Aceptado', { exact: true })).toBeVisible();
      await expect(pageComercio.getByText(`${winnerNombre} va para el origen`)).toBeVisible();
      await expect(pageComercio.locator('p[aria-label^="PIN de entrega:"]')).toBeVisible();
      await expect(
        pageComercio
          .getByRole('region', { name: 'Mapa del envío' })
          .locator('.leaflet-control-attribution')
      ).toBeVisible();

      await pageComercio.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-007-cliente-aceptado-mobile.png'),
        fullPage: true,
      });
      expectSinErroresDeHidratacion(hidratacionPageComercio);
      expectSinErroresDeHidratacion(hidratacionPageMoto1);
      expectSinErroresDeHidratacion(hidratacionPageMoto2);
    } finally {
      if (configOrig) {
        const { error: restoreConfigErr } = await admin
          .from('ciudades')
          .update({
            franjas_criticas: configOrig.franjas_criticas,
          })
          .eq('codigo', 'IGU');
        if (restoreConfigErr) {
          throw new Error(
            `No se pudo restaurar ciudades.franjas_criticas (IGU): ${restoreConfigErr.message}`
          );
        }
      }
      await Promise.all([ctxComercio.close(), ctxMoto1.close(), ctxMoto2.close()]);
    }
  });
});
