import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-12/artifacts');
const TEST_PASSWORD = 'TestPassword123!';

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


// Ciudad de prueba centrada en la dirección «Posadas, Misiones» del stub de ORS.
const CENTRO_PRUEBA = { lat: -27.3621, lng: -55.9009 };
const PUNTO_PRUEBA_DESTINO = { direccion: 'Calle de prueba 900, Ciudad de prueba', lat: -27.3561, lng: -55.8949 };
const PUNTO_MOTO_PRUEBA = { lat: -27.363, lng: -55.9 };

function codigoCiudadDePrueba(ts: number): string {
  const letra = (n: number) => String.fromCharCode(65 + (n % 26));
  // Empieza con Z para no chocar con códigos reales
  return `Z${letra(Math.floor(ts / 1000))}${letra(Math.floor(ts / 26000))}`;
}

test.use({ actionTimeout: 15_000 });

test.describe('F-12 E2E: varias ciudades (AC-002, AC-003, AC-005 y filtro del panel)', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  });

  test('alta y activación de ciudad, fuera de zona, pantallas sin ciudad fija y filtro por ciudad', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const admin = getAdminClient();
    const ts = Date.now();
    const codigo = codigoCiudadDePrueba(ts);
    const nombreCiudad = `Ciudad Prueba ${codigo}`;
    const emailComercio = `f12-e2e-com-${ts}@motomandado.test`;
    const emailMoto = `f12-e2e-moto-${ts}@motomandado.test`;

    const contextAdmin = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const contextCom = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const contextMoto = await browser.newContext({
      viewport: { width: 390, height: 844 },
      geolocation: { latitude: PUNTO_MOTO_PRUEBA.lat, longitude: PUNTO_MOTO_PRUEBA.lng },
      permissions: ['geolocation'],
    });
    let ciudadId: string | null = null;

    try {
      // -------------------------------------------------------------------
      // AC-002: el Administrador crea y activa una ciudad desde el panel
      // -------------------------------------------------------------------
      const pageAdmin = await contextAdmin.newPage();
      await mockOsmTiles(pageAdmin);
      await loginWithMailpitOtp(pageAdmin, 'admin@motomandado.test');
      await expect(pageAdmin).toHaveURL(/\/admin$/);

      await pageAdmin.goto('/admin/ciudades');
      await expect(pageAdmin.getByRole('heading', { name: 'Ciudades', exact: true })).toBeVisible();
      await expect(pageAdmin.getByRole('link', { name: /Puerto Iguazú/ })).toBeVisible();

      await pageAdmin.locator('#nueva-nombre').fill(nombreCiudad);
      await pageAdmin.locator('#nueva-provincia').fill('Misiones');
      await pageAdmin.locator('#nueva-codigo').fill('IGU');
      await pageAdmin.locator('#nueva-lat').fill(String(CENTRO_PRUEBA.lat));
      await pageAdmin.locator('#nueva-lng').fill(String(CENTRO_PRUEBA.lng));
      await pageAdmin.getByRole('button', { name: 'Crear ciudad' }).click();
      const errorRepetido = pageAdmin.locator('main [role="alert"]').first();
      await expect(errorRepetido).toBeVisible();
      assertNoTechnicalErrorCodes((await errorRepetido.textContent()) ?? '');

      await pageAdmin.locator('#nueva-codigo').fill(codigo.toLowerCase());
      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-002-admin-ciudades-desktop.png'),
        fullPage: true,
      });
      await pageAdmin.getByRole('button', { name: 'Crear ciudad' }).click();
      await expect(pageAdmin).toHaveURL(/\/admin\/ciudades\/[0-9a-f-]{36}$/);
      ciudadId = pageAdmin.url().split('/').pop()!;
      await expect(pageAdmin.getByRole('heading', { level: 1 })).toContainText(nombreCiudad);
      await expect(pageAdmin.getByText('Pausada: no recibe pedidos nuevos')).toBeVisible();

      // Tarifa propia y activación
      await pageAdmin.locator('#cfg-tarifa').fill('950');
      await pageAdmin.getByRole('button', { name: 'Guardar ciudad' }).click();
      await expect(pageAdmin.getByText(/Ciudad guardada .* Aplica a nuevas cotizaciones\./)).toBeVisible();
      await pageAdmin.getByRole('button', { name: `Activar ${nombreCiudad}` }).click();
      await expect(pageAdmin.getByText('Activa: recibe pedidos')).toBeVisible();
      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-002-admin-ciudad-nueva-desktop.png'),
        fullPage: true,
      });

      const { data: filaCiudad } = await admin
        .from('ciudades')
        .select('codigo, activa, tarifa_por_km_centavos')
        .eq('id', ciudadId)
        .single();
      expect(filaCiudad).toEqual({ codigo, activa: true, tarifa_por_km_centavos: 95000 });

      // -------------------------------------------------------------------
      // AC-003 y AC-005: Comercio en 390x844, fuera de zona y Destino en otra ciudad
      // -------------------------------------------------------------------
      const { id: comId, client: comClient } = await crearUsuarioAutenticado(admin, emailComercio);
      expect(
        (
          await comClient.rpc('registrar_comercio', {
            p_nombre: 'Comercio F12 E2E',
            p_telefono: '+54 3757 410121',
            p_nombre_comercio: 'Kiosco F12',
            p_direccion: 'Av. Victoria Aguirre 100',
            p_cuit: '20304050608',
            p_condicion_iva: 'Monotributista',
          })
        ).data.ok
      ).toBe(true);
      // F-17 (P-03): habilitar CC para fixture F-12.
      await admin
        .from('comercios')
        .update({ cuenta_corriente_estado: 'habilitada' })
        .eq('perfil_id', comId);

      const pageCom = await contextCom.newPage();
      await mockOsmTiles(pageCom);
      await loginWithMailpitOtp(pageCom, emailComercio);
      await expect(pageCom).toHaveURL(/\/cliente$/);
      const textoInicio = (await pageCom.locator('main').textContent()) ?? '';
      expect(textoInicio).not.toContain('Puerto Iguazú');
      await pageCom.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-005-cliente-inicio-mobile.png'),
        fullPage: true,
      });

      await pageCom.getByRole('button', { name: 'Pedir moto' }).click();
      await expect(pageCom.getByRole('heading', { name: 'Nuevo envío' })).toBeVisible();

      // Origen fuera de toda ciudad activa
      await pageCom.locator('#input-origen').fill('Aeropuerto');
      await pageCom
        .getByRole('listbox', { name: 'Sugerencias de origen' })
        .getByRole('button', { name: /Aeropuerto Cataratas/i })
        .click();
      const alertaOrigen = pageCom
        .locator('main [role="alert"]')
        .filter({ hasText: 'Todavía no llegamos a tu zona' });
      await expect(alertaOrigen).toBeVisible();
      const textoOrigen = (await alertaOrigen.textContent()) ?? '';
      expect(textoOrigen).toContain('Puerto Iguazú (Misiones)');
      expect(textoOrigen).toContain(nombreCiudad);
      assertNoTechnicalErrorCodes(textoOrigen);
      await pageCom.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-003-origen-fuera-de-zona-mobile.png'),
        fullPage: true,
      });

      // Origen en Puerto Iguazú y Destino en la ciudad de prueba
      await pageCom.locator('#input-origen').fill('Av. Victoria');
      await pageCom
        .getByRole('listbox', { name: 'Sugerencias de origen' })
        .getByRole('button', { name: /Av\. Victoria Aguirre 100/i })
        .click();
      await pageCom.locator('#input-destino').fill('Posadas');
      await pageCom
        .getByRole('listbox', { name: 'Sugerencias de destino' })
        .getByRole('button', { name: /Posadas, Misiones/i })
        .click();
      await expect(
        pageCom.locator('main [role="alert"]').filter({ hasText: 'misma ciudad que el origen' })
      ).toBeVisible();
      await pageCom.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-003-destino-otra-ciudad-mobile.png'),
        fullPage: true,
      });

      // -------------------------------------------------------------------
      // AC-005: Motociclista en la ciudad de prueba, pantalla sin ciudad fija
      // -------------------------------------------------------------------
      const { id: motoId, client: motoClient } = await crearUsuarioAutenticado(admin, emailMoto);
      const dniPath = `${motoId}/dni-frente.png`;
      await admin.storage
        .from('dni-documentos')
        .upload(dniPath, SYNTHETIC_PNG, { contentType: 'image/png', upsert: true });
      expect(
        (
          await motoClient.rpc('registrar_motociclista', {
            p_nombre: 'Moto F12 E2E',
            p_telefono: '+54 3757 430321',
            p_dni_numero: '38111321',
            p_dni_foto_path: dniPath,
            p_cvu_cbu: '0000003100081112223321',
          })
        ).data.ok
      ).toBe(true);

      const pageMoto = await contextMoto.newPage();
      await mockOsmTiles(pageMoto);
      await loginWithMailpitOtp(pageMoto, emailMoto);
      await expect(pageMoto).toHaveURL(/\/motociclista$/);
      await expect(pageMoto.getByRole('region', { name: 'Mapa de disponibilidad' })).toBeVisible();
      const textoMoto = (await pageMoto.locator('main').textContent()) ?? '';
      expect(textoMoto).not.toContain('Puerto Iguazú');
      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'AC-005-motociclista-mobile.png'),
        fullPage: true,
      });

      // -------------------------------------------------------------------
      // Punto 8: Resumen y Envíos del panel filtrados por ciudad
      // -------------------------------------------------------------------
      const { data: perfilCom } = await admin
        .from('perfiles')
        .select('id')
        .eq('id', (await comClient.auth.getUser()).data.user!.id)
        .single();
      const { data: cot } = await admin.rpc('cotizar_envio', {
        p_cliente_id: perfilCom!.id,
        p_origen_direccion: 'Posadas, Misiones',
        p_origen_lat: CENTRO_PRUEBA.lat,
        p_origen_lng: CENTRO_PRUEBA.lng,
        p_destino_direccion: PUNTO_PRUEBA_DESTINO.direccion,
        p_destino_lat: PUNTO_PRUEBA_DESTINO.lat,
        p_destino_lng: PUNTO_PRUEBA_DESTINO.lng,
        p_distancia_m: 1000,
        p_duracion_seg: 180,
        p_ruta_geojson: {
          type: 'LineString',
          coordinates: [
            [CENTRO_PRUEBA.lng, CENTRO_PRUEBA.lat],
            [PUNTO_PRUEBA_DESTINO.lng, PUNTO_PRUEBA_DESTINO.lat],
          ],
        },
      });
      expect(cot.ok).toBe(true);
      const { data: env } = await comClient.rpc('crear_envio', {
        p_cotizacion_id: cot.data.cotizacion_id,
        p_descripcion_paquete: 'Paquete F12 E2E',
        p_destinatario_nombre: 'Destinatario F12',
        p_destinatario_telefono: '3757400121',
      });
      expect(env.ok).toBe(true);

      await pageAdmin.goto(`/admin?ciudad=${ciudadId}`);
      await expect(pageAdmin.getByText(`en ${nombreCiudad}.`)).toBeVisible();
      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'punto8-admin-resumen-por-ciudad-desktop.png'),
        fullPage: false,
      });

      await pageAdmin.goto(`/admin/envios?ciudad=${ciudadId}`);
      await expect(pageAdmin.locator('#filtro-ciudad')).toHaveValue(ciudadId);
      await expect(pageAdmin.getByText('1 resultado')).toBeVisible();
      await expect(pageAdmin.getByRole('cell', { name: new RegExp(codigo) })).toBeVisible();
      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'punto8-admin-envios-por-ciudad-desktop.png'),
        fullPage: false,
      });
    } finally {
      // Dejar la ciudad de prueba pausada para no afectar otras pruebas
      if (ciudadId) {
        await admin.from('ciudades').update({ activa: false }).eq('id', ciudadId);
      }
      await contextAdmin.close();
      await contextCom.close();
      await contextMoto.close();
    }
  });
});
