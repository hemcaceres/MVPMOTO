import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-05/artifacts');

const SYNTHETIC_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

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
    'REQUIERE_CONFIRMACION_CARGO',
    'ENVIO_EXPIRADO',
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

async function registrarParticularE2E(page: Page, email: string) {
  await loginWithMailpitOtp(page, email);
  await expect(page).toHaveURL(/\/elegir-rol$/);

  await page.getByRole('button', { name: /Quiero mandar algo/i }).click();
  await page.locator('#p-nombre').fill('Valeria Acosta');
  await page.locator('#p-telefono').fill('+54 3757 000001');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/cliente$/);
}

async function registrarComercioE2E(page: Page, email: string) {
  await loginWithMailpitOtp(page, email);
  await expect(page).toHaveURL(/\/elegir-rol$/);

  await page.getByRole('button', { name: /Tengo un comercio/i }).click();
  await page.locator('#c-nombre').fill('Bruno Pereyra');
  await page.locator('#c-telefono').fill('+54 3757 000002');
  await page.locator('#c-comercio').fill('Despensa Iguazú F05');
  await page.locator('#c-direccion').fill('Av. Victoria Aguirre 100');
  await page.locator('#c-cuit').fill('20000000001');
  await page.locator('#c-iva').selectOption('Monotributista');
  await page.getByRole('button', { name: 'Crear cuenta de comercio' }).click();
  await expect(page).toHaveURL(/\/cliente$/);
}

async function registrarMotociclistaE2E(page: Page, email: string) {
  await loginWithMailpitOtp(page, email);
  await expect(page).toHaveURL(/\/elegir-rol$/);

  await page.getByRole('button', { name: /Quiero repartir/i }).click();
  await page.locator('#m-nombre').fill('Martín Giménez F05');
  await page.locator('#m-telefono').fill('+54 3757 000003');
  await page.locator('#m-dni').fill('00000005');
  await page.locator('#m-dni-foto').setInputFiles({
    name: 'dni-sintetico.png',
    mimeType: 'image/png',
    buffer: SYNTHETIC_PNG,
  });
  await page.locator('#m-cvu').fill('0000000000000000000005');
  await page.getByRole('button', { name: 'Completar registro' }).click();
  await expect(page).toHaveURL(/\/motociclista$/);
}

async function crearEnvioParticularEnPendientePagoUi(page: Page): Promise<string> {
  await page.goto('/cliente');
  await page.getByRole('button', { name: 'Pedir moto' }).click();
  await expect(page.getByRole('heading', { name: 'Nuevo envío' })).toBeVisible();

  await page.locator('#input-origen').fill('Av. Victoria');
  await page
    .getByRole('listbox', { name: 'Sugerencias de origen' })
    .getByRole('button', { name: /Av\. Victoria Aguirre 100/i })
    .click();

  await page.locator('#input-destino').fill('Av. Brasil');
  await page
    .getByRole('listbox', { name: 'Sugerencias de destino' })
    .getByRole('button', { name: /Av\. Brasil 250/i })
    .click();

  await page.getByRole('button', { name: 'Comida', exact: true }).click();
  await page.getByRole('button', { name: 'Soy yo' }).click();

  await page.getByRole('button', { name: 'Ver precio' }).click();
  await expect(page.getByRole('heading', { name: 'Confirmar envío' })).toBeVisible();
  await page.getByRole('button', { name: 'Pagar y pedir moto' }).click();

  await expect(page).toHaveURL(/\/pago\/sandbox-local\?envioId=[0-9a-f-]+/);
  const url = new URL(page.url());
  const envioId = url.searchParams.get('envioId');
  expect(envioId).toBeTruthy();
  return envioId!;
}

async function crearEnvioComercioEnBuscandoUi(
  page: Page,
  descripcion: string,
  destinatarioNombre: string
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
  await page.locator('#input-destinatario-telefono').fill('+54 3757 000099');

  await page.getByRole('button', { name: 'Ver precio' }).click();
  await expect(page.getByRole('heading', { name: 'Confirmar envío' })).toBeVisible();
  await page.getByRole('button', { name: 'Pedir moto' }).click();

  await expect(page).toHaveURL(/\/cliente\/envios\/[0-9a-f-]+$/);
  const envioId = page.url().split('/').pop()!;
  await expect(page.getByRole('heading', { name: 'Buscando moto cerca…' })).toBeVisible();
  return envioId;
}

test.describe('F-05 — Pago Particular MP, expiración 10 min, cancelaciones y suspensión', () => {
  test('Flujo completo AC-001..AC-008 con Particular, Comercio y Motociclista', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

    const admin = getAdminClient();
    const ts = Date.now();
    const emailParticular = `e2e-f05-part-${ts}@motomandado.test`;
    const emailComercio = `e2e-f05-com-${ts}@motomandado.test`;
    const emailMoto = `e2e-f05-moto-${ts}@motomandado.test`;

    const contextPart = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const pagePart = await contextPart.newPage();
    await mockOsmTiles(pagePart);

    // -----------------------------------------------------------------------
    // AC-001 + AC-002: Particular pendiente_pago, rechazo, reintento y aprobación
    // -----------------------------------------------------------------------
    await registrarParticularE2E(pagePart, emailParticular);
    const envioPartId = await crearEnvioParticularEnPendientePagoUi(pagePart);

    // Verificar estado inicial en DB: pendiente_pago, sin PIN ni ofertas
    const { data: envPend } = await admin
      .from('envios')
      .select('estado')
      .eq('id', envioPartId)
      .single();
    expect(envPend?.estado).toBe('pendiente_pago');

    const { data: pinesPend } = await admin
      .from('envio_pines')
      .select('envio_id')
      .eq('envio_id', envioPartId);
    expect(pinesPend).toHaveLength(0);

    // Volver sin pagar -> pantalla pendiente_pago
    await pagePart.getByRole('link', { name: 'Volver sin pagar' }).click();
    await expect(pagePart).toHaveURL(
      new RegExp(`/cliente/envios/${envioPartId}\\?pago=retorno$`)
    );
    await expect(pagePart.getByRole('heading', { name: 'Estamos confirmando tu pago…' })).toBeVisible();

    const btnReintentar = pagePart.getByRole('button', { name: 'Reintentar pago' });
    const btnCancelarPend = pagePart.getByRole('button', { name: 'Cancelar' });
    await expect(btnReintentar).toBeVisible();
    await expect(btnCancelarPend).toBeVisible();
    expect((await btnReintentar.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    expect((await btnCancelarPend.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    assertNoTechnicalErrorCodes(await pagePart.locator('body').innerText());

    await pagePart.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-001-particular-pago-pendiente-mobile.png'),
      fullPage: true,
    });

    // AC-002: Simular rechazo y verificar reintento
    await btnReintentar.click();
    await expect(pagePart).toHaveURL(/\/pago\/sandbox-local\?envioId=/);
    await pagePart.getByRole('button', { name: 'Rechazar pago' }).click();
    await expect(pagePart).toHaveURL(
      new RegExp(`/cliente/envios/${envioPartId}\\?pago=retorno$`)
    );
    await expect(
      pagePart.getByText('El último intento fue rechazado. Podés reintentar el pago o cancelar.')
    ).toBeVisible();

    const { data: envPostRechazo } = await admin
      .from('envios')
      .select('estado')
      .eq('id', envioPartId)
      .single();
    expect(envPostRechazo?.estado).toBe('pendiente_pago');

    // Reintentar y aprobar pago
    await pagePart.getByRole('button', { name: 'Reintentar pago' }).click();
    await expect(pagePart).toHaveURL(/\/pago\/sandbox-local\?envioId=/);
    await pagePart.getByRole('button', { name: 'Aprobar pago' }).click();
    await expect(pagePart).toHaveURL(
      new RegExp(`/cliente/envios/${envioPartId}\\?pago=retorno$`)
    );

    await expect(pagePart.getByRole('heading', { name: 'Buscando moto cerca…' })).toBeVisible({
      timeout: 15_000,
    });
    const pinPartLocator = pagePart.locator('p[aria-label^="PIN de entrega:"]');
    await expect(pinPartLocator).toBeVisible();
    assertNoTechnicalErrorCodes(await pagePart.locator('body').innerText());

    await pagePart.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-001-particular-buscando-pin-mobile.png'),
      fullPage: true,
    });

    // -----------------------------------------------------------------------
    // AC-003: Expiración automática 10 min (Particular pagado y Comercio)
    // -----------------------------------------------------------------------
    const doceMinAtras = new Date(Date.now() - 12 * 60 * 1000).toISOString();
    await admin
      .from('envios')
      .update({ buscando_desde: doceMinAtras })
      .eq('id', envioPartId);
    const { error: expPartErr } = await admin.rpc('expirar_envios');
    expect(expPartErr).toBeNull();

    await expect(
      pagePart.getByRole('heading', { name: 'No encontramos moto. Te vamos a devolver la plata.' })
    ).toBeVisible({ timeout: 15_000 });
    await expect(pinPartLocator).toHaveCount(0);
    await expect(pagePart.getByRole('link', { name: 'Volver a pedir' })).toBeVisible();
    assertNoTechnicalErrorCodes(await pagePart.locator('body').innerText());

    await pagePart.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-003-expirado-particular-mobile.png'),
      fullPage: true,
    });

    await pagePart.getByRole('link', { name: 'Volver a pedir' }).click();
    await expect(pagePart).toHaveURL(/\/cliente$/);

    // Comercio expirado
    const contextCom = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const pageCom = await contextCom.newPage();
    await mockOsmTiles(pageCom);
    await registrarComercioE2E(pageCom, emailComercio);
    // F-17 (P-03): habilitar CC para fixture F-05.
    const { data: usersF05 } = await admin.auth.admin.listUsers({ perPage: 200 });
    const comUserF05 = usersF05?.users.find((u) => u.email?.toLowerCase() === emailComercio.toLowerCase());
    if (comUserF05) {
      await admin
        .from('comercios')
        .update({ cuenta_corriente_estado: 'habilitada' })
        .eq('perfil_id', comUserF05.id);
    }

    const envioComExpId = await crearEnvioComercioEnBuscandoUi(
      pageCom,
      'Caja F05 expiración',
      'Laura Méndez'
    );
    await admin
      .from('envios')
      .update({ buscando_desde: doceMinAtras })
      .eq('id', envioComExpId);
    const { error: expComErr } = await admin.rpc('expirar_envios');
    expect(expComErr).toBeNull();

    await expect(
      pageCom.getByRole('heading', { name: 'No encontramos moto. No se cobró nada.' })
    ).toBeVisible({ timeout: 15_000 });
    await expect(pageCom.getByRole('link', { name: 'Volver a pedir' })).toBeVisible();
    assertNoTechnicalErrorCodes(await pageCom.locator('body').innerText());

    await pageCom.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-003-expirado-comercio-mobile.png'),
      fullPage: true,
    });

    // -----------------------------------------------------------------------
    // AC-004: Cancelación del Cliente en buscando gratis
    // -----------------------------------------------------------------------
    await crearEnvioComercioEnBuscandoUi(pageCom, 'Sobre F05 cancelar gratis', 'Sofía Ruiz');
    const btnCancelarBuscando = pageCom.getByRole('button', { name: 'Cancelar' });
    await expect(btnCancelarBuscando).toBeVisible();
    expect((await btnCancelarBuscando.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await btnCancelarBuscando.click();

    await expect(pageCom.getByText('¿Confirmás cancelar el envío? Es gratis.')).toBeVisible();
    await pageCom.getByRole('button', { name: 'Confirmar cancelación' }).click();

    await expect(
      pageCom.getByRole('heading', { name: 'Cancelaste el envío sin cargo' })
    ).toBeVisible();
    await expect(pageCom.getByText('No se cobró nada.')).toBeVisible();
    assertNoTechnicalErrorCodes(await pageCom.locator('body').innerText());

    await pageCom.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-004-cliente-cancelado-buscando-mobile.png'),
      fullPage: true,
    });

    // -----------------------------------------------------------------------
    // AC-005: Cancelación del Cliente en aceptado con Cargo + sync en vivo al Moto
    // -----------------------------------------------------------------------
    const contextMoto = await browser.newContext({
      viewport: { width: 390, height: 844 },
      geolocation: PUERTO_IGUAZU_CERCA_650M,
      permissions: ['geolocation'],
    });
    const pageMoto = await contextMoto.newPage();
    await mockOsmTiles(pageMoto);
    await registrarMotociclistaE2E(pageMoto, emailMoto);

    const switchDisp = pageMoto.getByRole('switch');
    await switchDisp.click();
    await expect(switchDisp).toHaveAttribute('aria-checked', 'true');

    // Particular crea y paga un 2.º envío
    const envioPart2Id = await crearEnvioParticularEnPendientePagoUi(pagePart);
    await pagePart.getByRole('button', { name: 'Aprobar pago' }).click();
    await expect(pagePart.getByRole('heading', { name: 'Buscando moto cerca…' })).toBeVisible({
      timeout: 15_000,
    });

    // Moto acepta la oferta
    const btnAceptarOferta = pageMoto.getByRole('button', { name: 'Aceptar' }).first();
    await expect(btnAceptarOferta).toBeVisible({ timeout: 20_000 });
    await btnAceptarOferta.click();
    await expect(pageMoto.getByRole('button', { name: 'Retiré el paquete' })).toBeVisible({
      timeout: 15_000,
    });

    // Cliente actualiza en vivo a Aceptado
    await expect(
      pagePart.getByRole('heading', { name: /Martín Giménez F05 va para el origen/i })
    ).toBeVisible({ timeout: 15_000 });

    // Cliente toca Cancelar -> ve cargo exacto
    await pagePart.getByRole('button', { name: 'Cancelar' }).click();
    await expect(
      pagePart.getByText(/Si cancelás ahora, se aplica un cargo de cancelación de \$/i)
    ).toBeVisible();
    assertNoTechnicalErrorCodes(await pagePart.locator('body').innerText());

    await pagePart.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-005-cliente-confirmar-cargo-mobile.png'),
      fullPage: true,
    });

    await pagePart.getByRole('button', { name: 'Confirmar y aceptar cargo' }).click();
    await expect(pagePart.getByRole('heading', { name: 'Cancelaste el envío' })).toBeVisible();

    // Motociclista detecta en vivo (<= 15 s, sin reload) la cancelación con cargo a favor
    await expect(
      pageMoto.getByText(/El cliente canceló el envío\. Tenés un cargo de cancelación de \$/i)
    ).toBeVisible({ timeout: 15_000 });
    await expect(switchDisp).toBeVisible();
    assertNoTechnicalErrorCodes(await pageMoto.locator('body').innerText());

    await pageMoto.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-005-moto-envio-cancelado-mobile.png'),
      fullPage: true,
    });

    // -----------------------------------------------------------------------
    // AC-006: Cancelación del Motociclista en aceptado, exclusión y vuelta a buscando
    // -----------------------------------------------------------------------
    await crearEnvioComercioEnBuscandoUi(pageCom, 'Paquete F05 cancela moto 1', 'Carlos Paz');
    const btnAceptar2 = pageMoto.getByRole('button', { name: 'Aceptar' }).first();
    await expect(btnAceptar2).toBeVisible({ timeout: 20_000 });
    await btnAceptar2.click();
    await expect(pageMoto.getByRole('button', { name: 'Retiré el paquete' })).toBeVisible({
      timeout: 15_000,
    });

    await expect(
      pageCom.getByRole('heading', { name: /Martín Giménez F05 va para el origen/i })
    ).toBeVisible({ timeout: 15_000 });

    const btnCancelarMoto = pageMoto.getByRole('button', { name: 'Cancelar' });
    await expect(btnCancelarMoto).toBeVisible();
    expect((await btnCancelarMoto.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    await btnCancelarMoto.click();

    await expect(
      pageMoto.getByText('Si soltás este envío, cuenta para una suspensión.')
    ).toBeVisible();
    await expect(pageMoto.getByRole('button', { name: 'Confirmar cancelación' })).toBeDisabled();
    await pageMoto.getByRole('radio', { name: 'Se rompió la moto' }).check();
    assertNoTechnicalErrorCodes(await pageMoto.locator('body').innerText());

    await pageMoto.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-006-moto-confirmar-cancelar-mobile.png'),
      fullPage: true,
    });

    await pageMoto.getByRole('button', { name: 'Confirmar cancelación' }).click();
    await expect(
      pageMoto.getByText('Cancelaste el envío. Volvió a estar disponible para otros motociclistas.')
    ).toBeVisible({ timeout: 15_000 });

    // Cliente vuelve en vivo a Buscando moto cerca…
    await expect(pageCom.getByRole('heading', { name: 'Buscando moto cerca…' })).toBeVisible({
      timeout: 15_000,
    });
    // Motociclista cancelador no vuelve a recibir ese mismo envío
    await expect(pageMoto.getByText('Paquete F05 cancela moto 1')).toHaveCount(0);

    // -----------------------------------------------------------------------
    // AC-007: 3 cancelaciones en 7 días -> suspensión automática 24 h
    // -----------------------------------------------------------------------
    for (let i = 2; i <= 3; i++) {
      await crearEnvioComercioEnBuscandoUi(pageCom, `Paquete F05 cancela moto ${i}`, 'Ana Ríos');
      const btnAceptarIter = pageMoto.getByRole('button', { name: 'Aceptar' }).first();
      await expect(btnAceptarIter).toBeVisible({ timeout: 20_000 });
      await btnAceptarIter.click();
      await expect(pageMoto.getByRole('button', { name: 'Retiré el paquete' })).toBeVisible({
        timeout: 15_000,
      });

      await pageMoto.getByRole('button', { name: 'Cancelar' }).click();
      await pageMoto.getByRole('radio', { name: 'Se rompió la moto' }).check();
      await pageMoto.getByRole('button', { name: 'Confirmar cancelación' }).click();

      if (i < 3) {
        await expect(
          pageMoto.getByText(
            'Cancelaste el envío. Volvió a estar disponible para otros motociclistas.'
          )
        ).toBeVisible({ timeout: 15_000 });
      }
    }

    await expect(pageMoto.getByText('Suspendido', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(pageMoto.getByText('Cuenta suspendida')).toBeVisible();
    await expect(
      pageMoto.getByText(/Podés volver a conectarte a las \d{2}:\d{2}\./)
    ).toBeVisible();
    await expect(switchDisp).toBeDisabled();
    assertNoTechnicalErrorCodes(await pageMoto.locator('body').innerText());

    await pageMoto.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-007-moto-suspendido-3-cancelaciones-mobile.png'),
      fullPage: true,
    });

    // -----------------------------------------------------------------------
    // AC-008: Desktop 1280x800 columna centrada <= 480 px y sin códigos técnicos
    // -----------------------------------------------------------------------
    const storagePart = await contextPart.storageState();
    const contextDesktop = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      storageState: storagePart,
    });
    const pageDesktop = await contextDesktop.newPage();
    await mockOsmTiles(pageDesktop);

    await pageDesktop.goto(`/cliente/envios/${envioPart2Id}`);
    await expect(
      pageDesktop.getByRole('heading', { name: 'Cancelaste el envío' })
    ).toBeVisible();
    assertNoTechnicalErrorCodes(await pageDesktop.locator('body').innerText());

    const mainBox = await pageDesktop.locator('main').boundingBox();
    expect(mainBox).not.toBeNull();
    expect(mainBox!.width).toBeLessThanOrEqual(480);
    const centerLeft = mainBox!.x;
    const centerRight = 1280 - (mainBox!.x + mainBox!.width);
    expect(Math.abs(centerLeft - centerRight)).toBeLessThanOrEqual(16);

    await pageDesktop.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-008-cancelado-desktop.png'),
      fullPage: true,
    });

    await contextDesktop.close();
    await contextMoto.close();
    await contextCom.close();
    await contextPart.close();
  });
});
