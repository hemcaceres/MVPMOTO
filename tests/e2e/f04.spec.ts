import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { expectSinErroresDeHidratacion, vigilarHidratacion } from './hidratacion';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-04/artifacts');

const SYNTHETIC_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

const PUERTO_IGUAZU_CERCA_650M = { latitude: -25.605, longitude: -54.5735 };
const PUERTO_IGUAZU_MOVIDA = { latitude: -25.5963, longitude: -54.5795 };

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
    'PIN_INCORRECTO',
    'PIN_BLOQUEADO',
    'ENVIO_YA_TOMADO',
    '23505',
    '42501',
    'JWT',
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
  await page.locator('#c-nombre').fill('Valeria Gómez');
  await page.locator('#c-telefono').fill('+54 3757 420200');
  await page.locator('#c-comercio').fill('Farmacia Iguazú F04');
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
): Promise<{ envioId: string; pin: string }> {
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
  const envioId = page.url().split('/').pop()!;
  const pinLocator = page.locator('p[aria-label^="PIN de entrega:"]');
  await expect(pinLocator).toBeVisible();
  const pin = (await pinLocator.innerText()).trim();
  expect(pin).toMatch(/^\d{4}$/);
  return { envioId, pin };
}

async function fillPinDigits(page: Page, pin: string) {
  for (let i = 0; i < 4; i++) {
    await page.getByLabel(`Dígito ${i + 1} del PIN`).fill(pin[i]);
  }
}

test.describe('F-04 E2E: Seguimiento en vivo, retiro, PIN, llamada tel:, entrega y no entregado', () => {
  test.beforeAll(async () => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const admin = getAdminClient();
    await admin.from('envios').update({ estado: 'cancelado' }).eq('estado', 'buscando');
  });

  test('AC-002..AC-007: flujo completo Cliente + Motociclista sin reload en seguimiento vivo', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const runId = Date.now();
    const comercioEmail = `f04-comercio-${runId}@test.local`;
    const motoEmail = `f04-moto-${runId}@test.local`;

    const ctxComercio = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const ctxMoto = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pageComercio = await ctxComercio.newPage();
    const hidratacionPageComercio = vigilarHidratacion(pageComercio);
    const pageMoto = await ctxMoto.newPage();
    const hidratacionPageMoto = vigilarHidratacion(pageMoto);

    await Promise.all([mockOsmTiles(pageComercio), mockOsmTiles(pageMoto)]);

    try {
      await registrarComercioE2E(pageComercio, comercioEmail);
      // F-17 (P-03): habilitar CC para fixture F-04.
      const admin = getAdminClient();
      const { data: usersF04 } = await admin.auth.admin.listUsers({ perPage: 200 });
      const comUserF04 = usersF04?.users.find((u) => u.email?.toLowerCase() === comercioEmail.toLowerCase());
      if (comUserF04) {
        await admin
          .from('comercios')
          .update({ cuenta_corriente_estado: 'habilitada' })
          .eq('perfil_id', comUserF04.id);
      }
      await registrarMotociclistaE2E(
        pageMoto,
        motoEmail,
        'Martín Giménez',
        '+54 3757 420555',
        '35111222',
        '0000003100011122233344'
      );

      await ctxMoto.grantPermissions(['geolocation']);
      await ctxMoto.setGeolocation(PUERTO_IGUAZU_CERCA_650M);
      await pageMoto.getByRole('switch').click();
      await expect(pageMoto.getByRole('switch')).toHaveAttribute('aria-checked', 'true');

      // ------------------------------------------------------------------
      // AC-002: Cliente en /cliente/envios/[id] sin reload ve transición a Aceptado,
      // marcador #B3401F moviéndose, PIN visible, tel: >= 48px y banner offline
      // ------------------------------------------------------------------
      const { pin: pin1 } = await crearEnvioDesdeComercioUi(
        pageComercio,
        'Caja frágil F04',
        'Laura Méndez',
        '3757408899'
      );

      await expect(pageComercio.getByText('Buscando', { exact: true })).toBeVisible();

      const ofertaDialog = pageMoto.getByRole('dialog');
      await expect(ofertaDialog).toBeVisible({ timeout: 22_000 });
      await ofertaDialog.getByRole('button', { name: 'Aceptar' }).click();

      // Sin reload en pageComercio: transición en vivo <= 15s
      await expect(pageComercio.getByText('Aceptado', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        pageComercio.locator('[aria-live="polite"]').getByText('Martín Giménez va para el origen')
      ).toBeVisible();
      await expect(pageComercio.locator('p[aria-label^="PIN de entrega:"]')).toBeVisible();

      const telClienteBtn = pageComercio.getByRole('link', { name: 'Llamar a Martín Giménez' });
      await expect(telClienteBtn).toBeVisible();
      await expect(telClienteBtn).toHaveAttribute('href', /^tel:/);
      const telClienteBox = await telClienteBtn.boundingBox();
      expect(telClienteBox?.height ?? 0).toBeGreaterThanOrEqual(48);

      // Marcador #B3401F visible y moviéndose tras actualizar geolocalización del Motociclista
      const motoMarkerCliente = pageComercio.locator('.motomandado-map-moto');
      await expect(motoMarkerCliente).toBeVisible({ timeout: 15_000 });
      await expect(motoMarkerCliente.locator('circle[fill="#B3401F"]')).toBeVisible();
      const posAntes = await motoMarkerCliente.boundingBox();
      expect(posAntes).not.toBeNull();

      await ctxMoto.setGeolocation(PUERTO_IGUAZU_MOVIDA);
      await expect
        .poll(
          async () => {
            const box = await motoMarkerCliente.boundingBox();
            if (!box || !posAntes) return false;
            return Math.abs(box.x - posAntes.x) > 1 || Math.abs(box.y - posAntes.y) > 1;
          },
          { timeout: 15_000 }
        )
        .toBe(true);

      // Simular desconexión en vista Cliente -> franja "Sin conexión. Reintentando…"
      await ctxComercio.setOffline(true);
      await pageComercio.evaluate(() => window.dispatchEvent(new Event('offline')));
      await expect(pageComercio.getByText('Sin conexión. Reintentando…')).toBeVisible();
      await ctxComercio.setOffline(false);
      await pageComercio.evaluate(() => window.dispatchEvent(new Event('online')));
      await expect(pageComercio.getByText('Sin conexión. Reintentando…')).toBeHidden();

      await pageComercio.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-002-cliente-seguimiento-aceptado-mobile.png'),
        fullPage: true,
      });

      // Desktop 1280x800: columna centrada <= 480px
      await pageComercio.setViewportSize({ width: 1280, height: 800 });
      const clienteColWidth = await pageComercio.evaluate(() => {
        const main = document.querySelector('main');
        return main ? main.getBoundingClientRect().width : 9999;
      });
      expect(clienteColWidth).toBeLessThanOrEqual(480);
      await pageComercio.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-002-cliente-seguimiento-desktop.png'),
        fullPage: true,
      });
      await pageComercio.setViewportSize({ width: 390, height: 844 });

      // ------------------------------------------------------------------
      // AC-003: Motociclista en aceptado -> 2 toques Retiré el paquete ->
      // vista Destino + Cliente en vivo a Retirado
      // ------------------------------------------------------------------
      await expect(pageMoto.getByRole('link', { name: 'Cuenta / Salir' })).toHaveCount(0);
      await expect(
        pageMoto.getByRole('navigation', { name: 'Navegación principal' })
      ).toBeHidden();
      await expect(
        pageMoto.getByText('Dejá la app abierta mientras repartís.')
      ).toBeVisible();

      const llamarClienteOrigen = pageMoto.getByRole('link', { name: 'Llamar al cliente' });
      await expect(llamarClienteOrigen).toBeVisible();
      await expect(llamarClienteOrigen).toHaveAttribute('href', /^tel:/);
      expect((await llamarClienteOrigen.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);

      const retireBtn = pageMoto.getByRole('button', { name: 'Retiré el paquete' });
      await expect(retireBtn).toBeVisible();
      expect((await retireBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(64);
      await retireBtn.click();

      await expect(pageMoto.getByText('¿Confirmás el retiro?')).toBeVisible();
      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-003-moto-confirmar-retiro-mobile.png'),
        fullPage: true,
      });

      await pageMoto.getByRole('button', { name: 'Confirmar retiro' }).click();

      // Vista Destino en Motociclista
      await expect(pageMoto.getByText('Retirado', { exact: true })).toBeVisible();
      await expect(pageMoto.getByLabel('Dígito 1 del PIN')).toBeVisible();
      await expect(pageMoto.getByLabel('Dígito 4 del PIN')).toBeVisible();

      const llamarDestinatario = pageMoto.getByRole('link', { name: 'Llamar a Laura Méndez' });
      await expect(llamarDestinatario).toBeVisible();
      await expect(llamarDestinatario).toHaveAttribute('href', /^tel:/);
      expect((await llamarDestinatario.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);

      // Cliente actualiza en vivo a Retirado (sin reload)
      await expect(pageComercio.getByText('Retirado', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        pageComercio.locator('[aria-live="polite"]').getByText('Martín Giménez va para el destino')
      ).toBeVisible();
      await pageComercio.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-003-cliente-retirado-mobile.png'),
        fullPage: true,
      });

      // ------------------------------------------------------------------
      // AC-004: 5 PINes incorrectos -> PIN_BLOQUEADO persistente tras recarga
      // ------------------------------------------------------------------
      const wrongPin = pin1 === '0000' ? '9999' : '0000';
      const entregarBtn = pageMoto.getByRole('button', { name: 'Entregar', exact: true });
      expect((await entregarBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(64);

      await fillPinDigits(pageMoto, wrongPin);
      await entregarBtn.click();
      await expect(pageMoto.getByText('PIN incorrecto. Te quedan 4 intentos.')).toBeVisible();
      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-004-pin-incorrecto-mobile.png'),
        fullPage: true,
      });

      for (const expectedMsg of [
        'PIN incorrecto. Te quedan 3 intentos.',
        'PIN incorrecto. Te quedan 2 intentos.',
        'PIN incorrecto. Te queda 1 intento.',
      ]) {
        await fillPinDigits(pageMoto, wrongPin);
        await entregarBtn.click();
        await expect(pageMoto.getByText(expectedMsg)).toBeVisible();
      }

      // 5to fallo -> PIN_BLOQUEADO
      await fillPinDigits(pageMoto, wrongPin);
      await entregarBtn.click();
      await expect(
        pageMoto.getByText("Llamá al cliente o marcá 'No pude entregar'.")
      ).toBeVisible();
      await expect(pageMoto.getByLabel('Dígito 1 del PIN')).toBeDisabled();
      await expect(entregarBtn).toBeDisabled();

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-004-pin-bloqueado-mobile.png'),
        fullPage: true,
      });

      // Recarga en /motociclista: bloqueo persiste
      await pageMoto.reload();
      await expect(
        pageMoto.getByText("Llamá al cliente o marcá 'No pude entregar'.")
      ).toBeVisible();
      await expect(pageMoto.getByLabel('Dígito 1 del PIN')).toBeDisabled();
      await expect(pageMoto.getByRole('button', { name: 'Entregar', exact: true })).toBeDisabled();
      assertNoTechnicalErrorCodes(await pageMoto.locator('body').innerText());

      // ------------------------------------------------------------------
      // AC-006: No pude entregar en 2 toques -> cierre No entregado -> Listo
      // y Cliente actualiza en vivo a No entregado sin PIN, moto ni tel:
      // ------------------------------------------------------------------
      const noEntregadoBtn = pageMoto.getByRole('button', { name: 'No pude entregar' });
      expect((await noEntregadoBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);
      await noEntregadoBtn.click();
      await expect(pageMoto.getByText('¿Confirmás que no pudiste entregar?')).toBeVisible();
      await pageMoto.getByRole('button', { name: 'Confirmar no entregado' }).click();

      await expect(pageMoto.getByRole('heading', { name: 'No entregado' })).toBeVisible();
      await expect(
        pageMoto.getByText('Volvé al origen para devolver el paquete.')
      ).toBeVisible();
      await expect(pageMoto.getByRole('dialog')).toHaveCount(0);
      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-006-moto-no-entregado-mobile.png'),
        fullPage: true,
      });

      // Cliente en vivo a No entregado (sin reload)
      await expect(
        pageComercio.getByText('No se pudo entregar. Martín Giménez vuelve con el paquete.')
      ).toBeVisible({ timeout: 15_000 });
      await expect(pageComercio.locator('p[aria-label^="PIN de entrega:"]')).toHaveCount(0);
      await expect(pageComercio.locator('.motomandado-map-moto')).toHaveCount(0);
      await expect(pageComercio.locator('a[href^="tel:"]')).toHaveCount(0);
      await pageComercio.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-006-cliente-no-entregado-mobile.png'),
        fullPage: true,
      });

      const listoNoEntregadoBtn = pageMoto.getByRole('button', { name: 'Listo' });
      expect((await listoNoEntregadoBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(64);
      await listoNoEntregadoBtn.click();
      await expect(
        pageMoto.getByRole('navigation', { name: 'Navegación principal' })
      ).toBeVisible();
      await expect(pageMoto.getByRole('switch')).toHaveAttribute('aria-checked', 'true');

      // ------------------------------------------------------------------
      // AC-005: 2.º envío en retirado -> PIN válido -> Entregar (1 toque) ->
      // festejo coatí + Listo; Cliente actualiza en vivo a Entregado sin PIN/moto/tel
      // ------------------------------------------------------------------
      const { pin: pin2 } = await crearEnvioDesdeComercioUi(
        pageComercio,
        'Documentos E2 F04',
        'Carlos Ruiz',
        '3757401122'
      );

      const ofertaDialog2 = pageMoto.getByRole('dialog');
      await expect(ofertaDialog2).toBeVisible({ timeout: 22_000 });
      await ofertaDialog2.getByRole('button', { name: 'Aceptar' }).click();

      await pageMoto.getByRole('button', { name: 'Retiré el paquete' }).click();
      await pageMoto.getByRole('button', { name: 'Confirmar retiro' }).click();
      await expect(pageMoto.getByLabel('Dígito 1 del PIN')).toBeVisible();

      await fillPinDigits(pageMoto, pin2);
      await pageMoto.getByRole('button', { name: 'Entregar', exact: true }).click();

      await expect(pageMoto.getByText('Entregado', { exact: true })).toBeVisible();
      await expect(
        pageMoto.getByRole('heading', { name: /Entregado a las \d{2}:\d{2}/ })
      ).toBeVisible();
      await expect(
        pageMoto.getByRole('img', { name: 'Coatí festejando la entrega' })
      ).toBeVisible();
      await expect(
        pageMoto.getByText(/Sumaste\s+\$\s*[\d.,]+\s+a tus ganancias/)
      ).toBeVisible();

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-005-moto-entregado-mobile.png'),
        fullPage: true,
      });

      // Desktop 1280x800 en cierre Entregado + prefers-reduced-motion (AC-007)
      await pageMoto.emulateMedia({ reducedMotion: 'reduce' });
      await pageMoto.setViewportSize({ width: 1280, height: 800 });
      const motoCierreWidth = await pageMoto.evaluate(() => {
        const el = document.querySelector('div.max-w-\\[480px\\]');
        return el ? el.getBoundingClientRect().width : 9999;
      });
      expect(motoCierreWidth).toBeLessThanOrEqual(480);
      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-005-moto-entregado-desktop.png'),
        fullPage: true,
      });
      await pageMoto.setViewportSize({ width: 390, height: 844 });
      await pageMoto.emulateMedia({ reducedMotion: 'no-preference' });

      // Cliente actualiza en vivo a Entregado (sin reload)
      await expect(
        pageComercio.getByRole('heading', { name: /Entregado a las \d{2}:\d{2}/ })
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        pageComercio.getByRole('img', { name: 'Coatí festejando entrega completada' })
      ).toBeVisible();
      await expect(pageComercio.getByRole('link', { name: 'Listo' })).toBeVisible();
      await expect(pageComercio.locator('p[aria-label^="PIN de entrega:"]')).toHaveCount(0);
      await expect(pageComercio.locator('.motomandado-map-moto')).toHaveCount(0);
      await expect(pageComercio.locator('a[href^="tel:"]')).toHaveCount(0);
      await pageComercio.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-005-cliente-entregado-mobile.png'),
        fullPage: true,
      });

      assertNoTechnicalErrorCodes(await pageComercio.locator('body').innerText());
      assertNoTechnicalErrorCodes(await pageMoto.locator('body').innerText());

      const listoEntregadoBtn = pageMoto.getByRole('button', { name: 'Listo' });
      expect((await listoEntregadoBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(64);
      await listoEntregadoBtn.click();
      await expect(
        pageMoto.getByRole('navigation', { name: 'Navegación principal' })
      ).toBeVisible();
      expectSinErroresDeHidratacion(hidratacionPageComercio);
      expectSinErroresDeHidratacion(hidratacionPageMoto);
    } finally {
      await Promise.all([ctxComercio.close(), ctxMoto.close()]);
    }
  });
});
