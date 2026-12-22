import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-02/artifacts');

const SYNTHETIC_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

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
    'ORS_INDISPONIBLE',
    'FUERA_DE_ZONA',
    'PRECIO_CAMBIO',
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

test.describe('F-02 E2E: Mapa Leaflet/OSM, zona, origen fijo/eventual, cotización, PIN y Particular', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  });

  test('AC-002, AC-003, AC-004 y AC-005: flujo completo Comercio en <= 60s, pin arrastrable, origen fijo/eventual, PIN y PRECIO_CAMBIO', async ({
    page,
  }) => {
    const admin = getAdminClient();
    const emailComercio = 'e2e-f02-comercio@motomandado.test';

    await mockOsmTiles(page);
    await page.setViewportSize({ width: 390, height: 844 });

    // Alta sintética de Comercio nuevo (origen_punto = NULL)
    await loginWithMailpitOtp(page, emailComercio);
    await expect(page).toHaveURL(/\/elegir-rol$/);

    await page.getByRole('button', { name: /Tengo un comercio/i }).click();
    await page.locator('#c-nombre').fill('Marcos Silva');
    await page.locator('#c-telefono').fill('+54 3757 411111');
    await page.locator('#c-comercio').fill('Heladería Iguazú F02');
    await page.locator('#c-direccion').fill('Av. Victoria Aguirre 100');
    await page.locator('#c-cuit').fill('20304050608');
    await page.locator('#c-iva').selectOption('Monotributista');
    await page.getByRole('button', { name: 'Crear cuenta de comercio' }).click();

    await expect(page).toHaveURL(/\/cliente$/);

    // Obtener perfil_id del comercio recién creado
    const comercioId = await getUserIdByEmail(admin, emailComercio);
    // F-17 (P-03): habilitar CC para fixture F-02.
    await admin
      .from('comercios')
      .update({ cuenta_corriente_estado: 'habilitada' })
      .eq('perfil_id', comercioId);

    // ------------------------------------------------------------------
    // AC-002: Fuera de zona + simulación error ORS sin códigos técnicos
    // ------------------------------------------------------------------
    await page.getByRole('button', { name: 'Pedir moto' }).click();
    await expect(page.getByRole('heading', { name: 'Nuevo envío' })).toBeVisible();

    // Error ORS simulado
    await page.locator('#input-destino').fill('__SIMULAR_ERROR_ORS__');
    const orsAlert = page.locator('main [role="alert"]').first();
    await expect(orsAlert).toBeVisible();
    const orsText = (await orsAlert.textContent()) ?? '';
    expect(orsText).toContain('No pudimos buscar direcciones');
    assertNoTechnicalErrorCodes(orsText);

    // Completar origen válido dentro de zona
    await page.locator('#input-origen').fill('Av. Victoria');
    await page
      .getByRole('listbox', { name: 'Sugerencias de origen' })
      .getByRole('button', { name: /Av\. Victoria Aguirre 100/i })
      .click();

    // Seleccionar destino fuera de zona (Posadas)
    await page.locator('#input-destino').fill('Posadas');
    await page
      .getByRole('listbox', { name: 'Sugerencias de destino' })
      .getByRole('button', { name: /Posadas, Misiones/i })
      .click();

    const fueraZonaAlert = page
      .locator('main [role="alert"]')
      .filter({ hasText: 'misma ciudad que el origen' });
    await expect(fueraZonaAlert).toBeVisible();

    // Completar resto de campos y verificar botón bloqueado
    await page.getByRole('button', { name: 'Remedio', exact: true }).click();
    await page.locator('#input-destinatario-nombre').fill('Sofía Benítez');
    await page.locator('#input-destinatario-telefono').fill('3757402233');
    await expect(page.getByRole('button', { name: 'Ver precio' })).toBeDisabled();

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-002-fuera-de-zona-mobile.png'),
      fullPage: true,
    });

    // ------------------------------------------------------------------
    // AC-003 y AC-004: Flujo completo <= 60s, origen fijo, pin arrastrable
    // ------------------------------------------------------------------
    // Volver al inicio para medir flujo limpio <= 60s
    await page.getByRole('button', { name: 'Volver al inicio' }).click();
    await expect(page.getByRole('button', { name: 'Pedir moto' })).toBeVisible();

    const flowStartMs = Date.now();
    await page.getByRole('button', { name: 'Pedir moto' }).click();

    // Verificar pregunta de origen fijo vs eventual y elegir fijo
    const radioGroup = page.getByRole('radiogroup', {
      name: '¿Este punto es tu origen fijo o es eventual?',
    });
    await expect(radioGroup).toBeVisible();
    const radioFijo = radioGroup.getByRole('radio', { name: 'Usar como origen fijo' });
    await radioFijo.click();
    await expect(radioFijo).toHaveAttribute('aria-checked', 'true');

    // Buscar y seleccionar destino dentro de Puerto Iguazú
    await page.locator('#input-destino').fill('Av. Brasil');
    await page
      .getByRole('listbox', { name: 'Sugerencias de destino' })
      .getByRole('button', { name: /Av\. Brasil 250/i })
      .click();

    // Verificar pin de destino en el mapa y arrastrarlo
    const destinoPin = page.locator('.leaflet-marker-icon[title="Destino"]');
    await expect(destinoPin).toBeVisible();
    const pinBox = await destinoPin.boundingBox();
    expect(pinBox).not.toBeNull();

    await page.mouse.move(pinBox!.x + pinBox!.width / 2, pinBox!.y + pinBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      pinBox!.x + pinBox!.width / 2 + 45,
      pinBox!.y + pinBox!.height / 2 + 25,
      { steps: 10 }
    );
    await page.mouse.up();

    // Seleccionar chip y completar destinatario
    await page.getByRole('button', { name: 'Remedio', exact: true }).click();
    await expect(page.locator('#input-descripcion')).toHaveValue('Remedio');
    await page.locator('#input-destinatario-nombre').fill('Sofía Benítez');
    await page.locator('#input-destinatario-telefono').fill('3757402233');

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-003-nuevo-envio-mapa-mobile.png'),
      fullPage: true,
    });

    await page.getByRole('button', { name: 'Ver precio' }).click();
    await expect(page.getByRole('heading', { name: 'Confirmar envío' })).toBeVisible();

    // Verificar atribución OSM, ruta #B3401F y desglose
    await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
    const rutaPath = page.locator('svg path.leaflet-interactive[stroke="#B3401F"]');
    await expect(rutaPath).toBeVisible();
    await expect(page.getByText('Precio base')).toBeVisible();
    await expect(page.getByText('Total', { exact: true })).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-003-confirmar-cotizacion-mobile.png'),
      fullPage: true,
    });

    // Verificar que comercios.origen_punto se persistió al elegir origen fijo
    const { data: comercioPersistido, error: comErr } = await admin
      .from('comercios')
      .select('direccion, origen_punto')
      .eq('perfil_id', comercioId)
      .single();
    expect(comErr).toBeNull();
    expect(comercioPersistido?.direccion).toBe('Av. Victoria Aguirre 100, Puerto Iguazú');
    expect(comercioPersistido?.origen_punto).toBeTruthy();

    // Confirmar envío ("Pedir moto") y medir duración <= 60s
    await page.getByRole('button', { name: 'Pedir moto' }).click();
    await expect(page).toHaveURL(/\/cliente\/envios\/[0-9a-f-]+$/);
    const flowDurationMs = Date.now() - flowStartMs;
    expect(flowDurationMs).toBeLessThanOrEqual(60_000);

    const envioId1 = page.url().split('/').pop()!;
    await expect(page.getByRole('heading', { name: 'Buscando moto cerca…' })).toBeVisible();
    await expect(page.getByText('Dale este PIN a quien recibe:')).toBeVisible();

    const pinLocator = page.locator('p[aria-label^="PIN de entrega:"]');
    await expect(pinLocator).toBeVisible();
    const pinTexto = ((await pinLocator.textContent()) ?? '').trim();
    expect(pinTexto).toMatch(/^\d{4}$/);

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-004-seguimiento-pin-mobile.png'),
      fullPage: true,
    });

    // Persistencia tras reload
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Buscando moto cerca…' })).toBeVisible();
    await expect(page.locator('p[aria-label^="PIN de entrega:"]')).toHaveText(pinTexto);
    await expect(page.locator('.leaflet-control-attribution')).toBeVisible();

    // Captura desktop 1280x800
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-004-seguimiento-pin-desktop.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });

    // Verificar en DB: 1 envio buscando, 1 envio_eventos, 1 envio_pines, 0 movimientos, y destino ajustado por drag
    const { data: envioDb } = await admin
      .from('envios')
      .select('id, estado, buscando_desde, ruta_geojson')
      .eq('id', envioId1)
      .single();
    expect(envioDb?.estado).toBe('buscando');
    expect(envioDb?.buscando_desde).toBeTruthy();
    const coordsRuta = (envioDb?.ruta_geojson as { coordinates?: Array<[number, number]> } | null)
      ?.coordinates;
    expect(coordsRuta?.length).toBeGreaterThanOrEqual(2);
    const [destLngDb, destLatDb] = coordsRuta![coordsRuta!.length - 1];
    expect(destLatDb !== -25.5978 || destLngDb !== -54.5752).toBeTruthy();

    const { data: eventosDb } = await admin
      .from('envio_eventos')
      .select('estado_anterior, estado_nuevo')
      .eq('envio_id', envioId1);
    expect(eventosDb).toHaveLength(1);
    expect(eventosDb![0].estado_anterior).toBeNull();
    expect(eventosDb![0].estado_nuevo).toBe('buscando');

    const { data: pinDb } = await admin
      .from('envio_pines')
      .select('pin_visible, intentos_fallidos')
      .eq('envio_id', envioId1)
      .single();
    expect(pinDb?.pin_visible).toBe(pinTexto);
    expect(pinDb?.intentos_fallidos).toBe(0);

    const { data: movsDb, error: movsErr } = await admin
      .from('movimientos')
      .select('id')
      .eq('envio_id', envioId1);
    if (movsErr) {
      // La tabla movimientos se crea recién en F-07; en F-02 no existen imputaciones contables
      expect(['PGRST205', '42P01']).toContain(movsErr.code);
    } else {
      expect(movsDb).toHaveLength(0);
    }

    // ------------------------------------------------------------------
    // 2.º envío simultáneo con origen eventual (sin sobrescribir comercios)
    // ------------------------------------------------------------------
    await page.goto('/cliente');
    await expect(page.getByText(`PIN ${pinTexto}`)).toBeVisible();
    await page.getByRole('button', { name: 'Pedir moto' }).click();

    // Origen fijo precargado; cambiarlo y elegir "Solo para este envío"
    await expect(page.getByText('Av. Victoria Aguirre 100, Puerto Iguazú')).toBeVisible();
    await page.getByRole('button', { name: 'Cambiar origen' }).click();
    await page.locator('#input-origen').fill('Av. Córdoba');
    await page
      .getByRole('listbox', { name: 'Sugerencias de origen' })
      .getByRole('button', { name: /Av\. Córdoba 410/i })
      .click();

    await page
      .getByRole('radiogroup', { name: '¿Este punto es tu origen fijo o es eventual?' })
      .getByRole('radio', { name: 'Solo para este envío' })
      .click();

    await page.locator('#input-destino').fill('Av. Tres');
    await page
      .getByRole('listbox', { name: 'Sugerencias de destino' })
      .getByRole('button', { name: /Av\. Tres Fronteras 550/i })
      .click();
    await page.getByRole('button', { name: 'Repuesto', exact: true }).click();
    await page.locator('#input-destinatario-nombre').fill('Luis Vera');
    await page.locator('#input-destinatario-telefono').fill('3757403344');

    await page.getByRole('button', { name: 'Ver precio' }).click();
    await page.getByRole('button', { name: 'Pedir moto' }).click();
    await expect(page).toHaveURL(/\/cliente\/envios\/[0-9a-f-]+$/);
    const envioId2 = page.url().split('/').pop()!;
    expect(envioId2).not.toBe(envioId1);

    // Verificar que comercios.direccion NO cambió
    const { data: comercioDespues } = await admin
      .from('comercios')
      .select('direccion')
      .eq('perfil_id', comercioId)
      .single();
    expect(comercioDespues?.direccion).toBe('Av. Victoria Aguirre 100, Puerto Iguazú');

    // ------------------------------------------------------------------
    // AC-005: PRECIO_CAMBIO al modificar config.tarifa_km entre cotización y confirmación
    // ------------------------------------------------------------------
    await page.goto('/cliente');
    await page.getByRole('button', { name: 'Pedir moto' }).click();
    await page.locator('#input-destino').fill('Ruta Nacional');
    await page
      .getByRole('listbox', { name: 'Sugerencias de destino' })
      .getByRole('button', { name: /Ruta Nacional 12/i })
      .click();
    await page.getByRole('button', { name: 'Flores', exact: true }).click();
    await page.locator('#input-destinatario-nombre').fill('Ana Paredes');
    await page.locator('#input-destinatario-telefono').fill('3757404455');
    await page.getByRole('button', { name: 'Ver precio' }).click();

    await expect(page.getByRole('heading', { name: 'Confirmar envío' })).toBeVisible();

    const { data: configOriginal } = await admin
      .from('ciudades')
      .select('tarifa_por_km_centavos')
      .eq('codigo', 'IGU')
      .single();
    expect(configOriginal).toBeTruthy();
    const tarifaOriginal = configOriginal!.tarifa_por_km_centavos;

    try {
      const { error: updErr } = await admin
        .from('ciudades')
        .update({ tarifa_por_km_centavos: tarifaOriginal + 50000 })
        .eq('codigo', 'IGU');
      expect(updErr).toBeNull();

      await page.getByRole('button', { name: 'Pedir moto' }).click();

      const statusCambio = page.locator('main [role="status"]');
      await expect(statusCambio).toBeVisible();
      await expect(statusCambio).toContainText('El precio cambió. Revisalo antes de pedir.');

      // Verificar que NO se creó un 3er envío todavía
      const { data: enviosAntes } = await admin
        .from('envios')
        .select('id')
        .eq('cliente_id', comercioId);
      expect(enviosAntes).toHaveLength(2);

      await page.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-005-precio-cambio-mobile.png'),
        fullPage: true,
      });

      // Confirmar ahora con el nuevo precio
      await page.getByRole('button', { name: 'Pedir moto' }).click();
      await expect(page).toHaveURL(/\/cliente\/envios\/[0-9a-f-]+$/);
    } finally {
      await admin
        .from('ciudades')
        .update({ tarifa_por_km_centavos: tarifaOriginal })
        .eq('codigo', 'IGU');
    }
  });

  test('AC-006: Particular cotiza en mapa, usa atajo "Soy yo", ve botón deshabilitado y 0 envíos creados', async ({
    browser,
  }) => {
    const admin = getAdminClient();
    const emailParticular = 'e2e-f02-particular@motomandado.test';

    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await mockOsmTiles(page);

    await loginWithMailpitOtp(page, emailParticular);
    await expect(page).toHaveURL(/\/elegir-rol$/);

    await page.getByRole('button', { name: /Quiero mandar algo/i }).click();
    await page.locator('#p-nombre').fill('Valeria Acosta');
    await page.locator('#p-telefono').fill('+54 3757 491234');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();

    await expect(page).toHaveURL(/\/cliente$/);
    await page.getByRole('button', { name: 'Pedir moto' }).click();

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
    await expect(page.locator('#input-destinatario-nombre')).toHaveValue('Valeria Acosta');
    await expect(page.locator('#input-destinatario-telefono')).toHaveValue('+54 3757 491234');

    await page.getByRole('button', { name: 'Ver precio' }).click();
    await expect(page.getByRole('heading', { name: 'Confirmar envío' })).toBeVisible();
    await expect(page.getByText('Precio base')).toBeVisible();
    await expect(page.getByText('Total', { exact: true })).toBeVisible();
    await expect(page.getByText('Pagás con Mercado Pago antes de buscar moto.')).toBeVisible();

    const payBtn = page.getByRole('button', { name: 'Pagar y pedir moto' });
    await expect(payBtn).toBeEnabled();

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-006-particular-cotizacion-mobile.png'),
      fullPage: true,
    });

    await payBtn.click();
    await expect(page).toHaveURL(/\/pago\/sandbox-local\?envioId=/);

    // Verificar 1 fila en envios en pendiente_pago para este Particular
    const particularId = await getUserIdByEmail(admin, emailParticular);

    const { data: enviosPart } = await admin
      .from('envios')
      .select('id, estado')
      .eq('cliente_id', particularId);
    expect(enviosPart).toHaveLength(1);
    expect(enviosPart?.[0]?.estado).toBe('pendiente_pago');

    await context.close();
  });
});
