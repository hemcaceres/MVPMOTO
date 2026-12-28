import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-01/artifacts');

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
          // Supabase local envía un token numérico (6 u 8 dígitos) en el cuerpo del email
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

  const maxLength = await otpInput.getAttribute('maxlength');
  const pattern = await otpInput.getAttribute('pattern');
  expect(maxLength === null || Number(maxLength) > 6).toBeTruthy();
  expect(pattern).toBeNull();

  const otp = await fetchLatestOtpFromMailpit(email, startMs);
  await otpInput.fill(otp);
  await page.getByRole('button', { name: 'Confirmar código' }).click();
}

function assertNoTechnicalErrorCodes(text: string) {
  const forbidden = [
    'PGRST',
    'AuthApiError',
    'OTP_EXPIRED',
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

test.describe('F-01 E2E: Auth OTP, altas por rol, Storage privado y UI móvil/escritorio', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  });

  test('AC-002, AC-003 y AC-007: OTP inválido/válido, alta Comercio, 4 pestañas, ancho <= 480px y Salir', async ({
    page,
  }) => {
    const email = 'e2e-comercio@motomandado.test';
    await page.setViewportSize({ width: 390, height: 844 });

    // AC-002: enviar OTP y probar error con código inválido sin códigos técnicos
    const startMs = Date.now();
    await page.goto('/ingresar');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Enviar código' }).click();

    const otpInput = page.locator('#otp-code');
    await expect(otpInput).toBeVisible();
    expect(await otpInput.getAttribute('maxlength')).toBeNull();

    await otpInput.fill('000000');
    await page.getByRole('button', { name: 'Confirmar código' }).click();

    const errorAlert = page.locator('main [role="alert"]');
    await expect(errorAlert).toBeVisible();
    const errorText = (await errorAlert.textContent()) ?? '';
    expect(errorText.trim().length).toBeGreaterThan(5);
    assertNoTechnicalErrorCodes(errorText);

    // AC-002: ingresar OTP real desde Mailpit -> /elegir-rol
    const otp = await fetchLatestOtpFromMailpit(email, startMs);
    await otpInput.fill(otp);
    await page.getByRole('button', { name: 'Confirmar código' }).click();

    await expect(page).toHaveURL(/\/elegir-rol$/);
    await expect(page.getByText('Tengo un comercio')).toBeVisible();
    await expect(page.getByText('Quiero mandar algo')).toBeVisible();
    await expect(page.getByText('Quiero repartir')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-002-elegir-rol-mobile.png'),
      fullPage: true,
    });

    // AC-003: seleccionar Comercio e intentar envío incompleto -> error claro sin guardar
    await page.getByRole('button', { name: /Tengo un comercio/i }).click();
    await page.getByRole('button', { name: 'Crear cuenta de comercio' }).click();
    await expect(page.locator('main [role="alert"]')).toBeVisible();
    assertNoTechnicalErrorCodes((await page.locator('main [role="alert"]').textContent()) ?? '');
    await expect(page).toHaveURL(/\/elegir-rol$/);

    // AC-003: alta completa de Comercio
    await page.locator('#c-nombre').fill('Graciela Gómez');
    await page.locator('#c-telefono').fill('+54 3757 412345');
    await page.locator('#c-comercio').fill('Farmacia Iguazú E2E');
    await page.locator('#c-direccion').fill('Av. Victoria Aguirre 450');
    await page.locator('#c-cuit').fill('20304050607');
    await page.locator('#c-iva').selectOption('Responsable Inscripto');
    await page.getByRole('button', { name: 'Crear cuenta de comercio' }).click();

    await expect(page).toHaveURL(/\/cliente$/);
    const nav = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(nav.getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Mis envíos' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Gasto' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Ranking' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Cuenta' })).toBeVisible();
    expect(await nav.getByRole('link').count()).toBe(5);

    // AC-007: verificar ancho máximo <= 480px en desktop 1280x800
    await page.setViewportSize({ width: 1280, height: 800 });
    const shellWidth = await page.evaluate(() => {
      const el = document.querySelector('div.max-w-\\[480px\\]');
      return el ? el.getBoundingClientRect().width : 9999;
    });
    expect(shellWidth).toBeLessThanOrEqual(480);
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-007-cliente-desktop.png'),
      fullPage: true,
    });

    // Volver a móvil 390x844 e ir a Cuenta para verificar persistencia tras reload
    await page.setViewportSize({ width: 390, height: 844 });
    await nav.getByRole('link', { name: 'Cuenta' }).click();
    await expect(page).toHaveURL(/\/cliente\/cuenta$/);
    await expect(page.getByText('Farmacia Iguazú E2E')).toBeVisible();
    await expect(page.getByText('20304050607')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Graciela Gómez')).toBeVisible();
    await expect(page.getByText('Farmacia Iguazú E2E')).toBeVisible();

    // AC-007: verificar altura de botón Salir >= 48px
    const signOutBtn = page.getByRole('button', { name: 'Salir' });
    const signOutBox = await signOutBtn.boundingBox();
    expect(signOutBox).not.toBeNull();
    expect(signOutBox!.height).toBeGreaterThanOrEqual(48);

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-003-alta-comercio-mobile.png'),
      fullPage: true,
    });

    // AC-007: cierre de sesión -> /ingresar
    await signOutBtn.click();
    await expect(page).toHaveURL(/\/ingresar$/);
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-007-cuenta-salir-mobile.png'),
      fullPage: true,
    });
  });

  test('AC-004: alta Particular, 3 pestañas (sin Gasto) y persistencia en Cuenta', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    await loginWithMailpitOtp(page, 'e2e-particular@motomandado.test');
    await expect(page).toHaveURL(/\/elegir-rol$/);

    await page.getByRole('button', { name: /Quiero mandar algo/i }).click();
    await page.locator('#p-nombre').fill('Lucía Fernández');
    await page.locator('#p-telefono').fill('+54 3757 498765');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();

    await expect(page).toHaveURL(/\/cliente$/);
    const nav = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(nav.getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Mis envíos' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Ranking' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Cuenta' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Gasto' })).toHaveCount(0);
    expect(await nav.getByRole('link').count()).toBe(4);

    await nav.getByRole('link', { name: 'Cuenta' }).click();
    await expect(page).toHaveURL(/\/cliente\/cuenta$/);
    await page.reload();
    await expect(page.getByText('Cuenta particular')).toBeVisible();
    await expect(page.getByText('Lucía Fernández')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-004-alta-particular-mobile.png'),
      fullPage: true,
    });

    await context.close();
  });

  test('AC-005 y AC-007: bloqueo sin DNI/foto/CVU, alta Motociclista, Storage privado y botones >= 56px', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    await loginWithMailpitOtp(page, 'e2e-moto@motomandado.test');
    await expect(page).toHaveURL(/\/elegir-rol$/);

    await page.getByRole('button', { name: /Quiero repartir/i }).click();

    // Intentar enviar sin DNI, foto ni CVU -> debe bloquearse con mensaje claro
    await page.locator('#m-nombre').fill('Tito Méndez');
    await page.locator('#m-telefono').fill('+54 3757 455555');
    await page.getByRole('button', { name: 'Completar registro' }).click();
    await expect(page.locator('main [role="alert"]')).toBeVisible();
    await expect(page).toHaveURL(/\/elegir-rol$/);

    // Completar DNI, PNG sintético y CVU
    await page.locator('#m-dni').fill('00000000');
    const syntheticPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    await page.locator('#m-dni-foto').setInputFiles({
      name: 'dni-sintetico.png',
      mimeType: 'image/png',
      buffer: syntheticPng,
    });
    await page.locator('#m-cvu').fill('0000000000000000000000');

    const submitBtn = page.getByRole('button', { name: 'Completar registro' });
    const submitBox = await submitBtn.boundingBox();
    expect(submitBox).not.toBeNull();
    expect(submitBox!.height).toBeGreaterThanOrEqual(56);

    await submitBtn.click();

    await expect(page).toHaveURL(/\/motociclista$/);
    const nav = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(nav.getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Ganancias' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Ranking' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Cuenta' })).toBeVisible();
    expect(await nav.getByRole('link').count()).toBe(4);

    // AC-007: pestañas de Motociclista >= 56px
    const tabBox = await nav.getByRole('link', { name: 'Cuenta' }).boundingBox();
    expect(tabBox).not.toBeNull();
    expect(tabBox!.height).toBeGreaterThanOrEqual(56);

    await nav.getByRole('link', { name: 'Cuenta' }).click();
    await expect(page).toHaveURL(/\/motociclista\/cuenta$/);
    await page.reload();

    await expect(page.getByText('Datos privados completos')).toBeVisible();
    await expect(page.getByText('Tito Méndez')).toBeVisible();
    await expect(page.getByText('00000000', { exact: true })).toBeVisible();
    await expect(page.getByText('0000000000000000000000')).toBeVisible();

    // AC-007: botón Salir en Motociclista >= 56px
    const signOutBox = await page.getByRole('button', { name: 'Salir' }).boundingBox();
    expect(signOutBox).not.toBeNull();
    expect(signOutBox!.height).toBeGreaterThanOrEqual(56);

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-005-alta-motociclista-mobile.png'),
      fullPage: true,
    });

    // AC-005: verificar objeto en bucket privado dni-documentos vía Admin API
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(supabaseUrl).toBeTruthy();
    expect(serviceRoleKey).toBeTruthy();

    const admin = createClient(supabaseUrl!, serviceRoleKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: usersData } = await admin.auth.admin.listUsers();
    const motoUser = usersData.users.find(
      (u) => u.email?.toLowerCase() === 'e2e-moto@motomandado.test'
    );
    expect(motoUser).toBeTruthy();

    const { data: files, error: listError } = await admin.storage
      .from('dni-documentos')
      .list(motoUser!.id);
    expect(listError).toBeNull();
    expect(files && files.length).toBeGreaterThanOrEqual(1);

    await context.close();
  });
});
