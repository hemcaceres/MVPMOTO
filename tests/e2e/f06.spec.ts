import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-06/artifacts');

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

function getDispatchSecret(): string {
  const secret = process.env.DISPATCH_SECRET?.trim();
  if (!secret) {
    throw new Error('Falta DISPATCH_SECRET en .env.local');
  }
  return secret;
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

async function installPushAndAudioMocks(
  page: Page,
  options: {
    permissionToGrant: 'granted' | 'denied';
    endpointId: string;
    disableVibrate?: boolean;
    blockAudio?: boolean;
  }
) {
  await page.addInitScript((opts) => {
    const STORAGE_KEY_PERM = '__f06_mock_notif_perm';
    const STORAGE_KEY_SUB = '__f06_mock_push_sub';
    // REV-F06-P80-01: totales de la pestaña (sobreviven a las navegaciones).
    const STORAGE_KEY_TOTAL_PERM = '__f06_mock_total_permiso';
    const STORAGE_KEY_TOTAL_SUB = '__f06_mock_total_subscribe';
    const sumarTotal = (clave: string) => {
      const n = Number(window.sessionStorage.getItem(clave) ?? '0');
      window.sessionStorage.setItem(clave, String(n + 1));
    };

    if (!window.sessionStorage.getItem(STORAGE_KEY_PERM)) {
      window.sessionStorage.setItem(STORAGE_KEY_PERM, 'default');
    }

    const state = {
      requestPermissionCalls: 0,
      subscribeCalls: 0,
      vibrateCalls: [] as Array<number | number[]>,
      audioOscillatorCalls: 0,
    };

    (window as unknown as Record<string, unknown>).__f06Mocks = state;

    const MockNotification = function MockNotification() {
      // constructor stub
    } as unknown as typeof Notification;

    Object.defineProperty(MockNotification, 'permission', {
      configurable: true,
      get() {
        return (window.sessionStorage.getItem(STORAGE_KEY_PERM) ?? 'default') as NotificationPermission;
      },
    });

    MockNotification.requestPermission = async () => {
      state.requestPermissionCalls += 1;
      sumarTotal(STORAGE_KEY_TOTAL_PERM);
      window.sessionStorage.setItem(STORAGE_KEY_PERM, opts.permissionToGrant);
      return opts.permissionToGrant;
    };

    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: MockNotification,
    });

    const buildSub = (endpoint: string) => ({
      endpoint,
      expirationTime: null,
      options: { userVisibleOnly: true, applicationServerKey: null },
      getKey: () => null,
      toJSON: () => ({
        endpoint,
        keys: {
          p256dh:
            'BOr8w5t7p2nJ3yX8Q5z0d1k3L8mN9pQ2rS4tU6vW8xY0zA1bC2dE3fG4hI5jK6lM7nO8pQ9rS0tU1vW2xY3zA',
          auth: 'dGVzdC1hdXRoLWtleS0wMQ',
        },
      }),
      unsubscribe: async () => {
        window.sessionStorage.removeItem(STORAGE_KEY_SUB);
        return true;
      },
    });

    if (typeof PushManager !== 'undefined') {
      PushManager.prototype.getSubscription = async function () {
        const saved = window.sessionStorage.getItem(STORAGE_KEY_SUB);
        return saved ? (buildSub(saved) as unknown as PushSubscription) : null;
      };
      PushManager.prototype.subscribe = async function () {
        state.subscribeCalls += 1;
        sumarTotal(STORAGE_KEY_TOTAL_SUB);
        const endpoint = `https://push.stub.motomandado.test/ok/${opts.endpointId}`;
        window.sessionStorage.setItem(STORAGE_KEY_SUB, endpoint);
        return buildSub(endpoint) as unknown as PushSubscription;
      };
    }

    if (opts.disableVibrate) {
      try {
        Object.defineProperty(Navigator.prototype, 'vibrate', {
          configurable: true,
          value: undefined,
        });
      } catch {
        // ignore
      }
    } else {
      Object.defineProperty(Navigator.prototype, 'vibrate', {
        configurable: true,
        writable: true,
        value: (pattern: number | number[]) => {
          state.vibrateCalls.push(pattern);
          return true;
        },
      });
    }

    if (opts.blockAudio) {
      const BlockedAudioCtx = function () {
        throw new Error('Audio blocked in test');
      };
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        writable: true,
        value: BlockedAudioCtx,
      });
      Object.defineProperty(window, 'webkitAudioContext', {
        configurable: true,
        writable: true,
        value: BlockedAudioCtx,
      });
    } else {
      const OrigAudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      class SpyAudioContext {
        state: AudioContextState = 'running';
        currentTime = 0;
        destination = {} as AudioDestinationNode;

        constructor() {
          if (OrigAudioCtx) {
            // keep compatible interface without failing in headless
          }
        }

        async resume() {
          this.state = 'running';
        }

        createOscillator() {
          state.audioOscillatorCalls += 1;
          return {
            type: 'sine',
            frequency: { setValueAtTime: () => undefined },
            connect: () => undefined,
            start: () => undefined,
            stop: () => undefined,
          };
        }

        createGain() {
          return {
            gain: {
              setValueAtTime: () => undefined,
              exponentialRampToValueAtTime: () => undefined,
            },
            connect: () => undefined,
          };
        }
      }

      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        writable: true,
        value: SpyAudioContext,
      });
      Object.defineProperty(window, 'webkitAudioContext', {
        configurable: true,
        writable: true,
        value: SpyAudioContext,
      });
    }
  }, options);
}

async function registrarParticularE2E(page: Page, email: string) {
  await loginWithMailpitOtp(page, email);
  await expect(page).toHaveURL(/\/elegir-rol$/);

  await page.getByRole('button', { name: /Quiero mandar algo/i }).click();
  await page.locator('#p-nombre').fill('Lucía Fernández F06');
  await page.locator('#p-telefono').fill('+54 3757 000601');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/cliente$/);
}

async function registrarMotociclistaE2E(page: Page, email: string, nombre: string, dni: string) {
  await loginWithMailpitOtp(page, email);
  await expect(page).toHaveURL(/\/elegir-rol$/);

  await page.getByRole('button', { name: /Quiero repartir/i }).click();
  await page.locator('#m-nombre').fill(nombre);
  await page.locator('#m-telefono').fill('+54 3757 000602');
  await page.locator('#m-dni').fill(dni);
  await page.locator('#m-dni-foto').setInputFiles({
    name: 'dni-sintetico.png',
    mimeType: 'image/png',
    buffer: SYNTHETIC_PNG,
  });
  await page.locator('#m-cvu').fill('0000000000000000000006');
  await page.getByRole('button', { name: 'Completar registro' }).click();
  await expect(page).toHaveURL(/\/motociclista$/);
}

async function crearEnvioParticularYPayUi(page: Page): Promise<string> {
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

  await page.getByRole('button', { name: 'Aprobar pago' }).click();
  await expect(page).toHaveURL(new RegExp(`/cliente/envios/${envioId}\\?pago=retorno$`));
  await expect(page.getByRole('heading', { name: 'Buscando moto cerca…' })).toBeVisible({
    timeout: 15_000,
  });

  return envioId!;
}

test.describe('F-06 — Outbox, Web Push VAPID, /sw.js, sonido/vibración y reembolsos', () => {
  test('Flujo completo AC-003, AC-005, AC-006, AC-007 y AC-008', async ({ browser }) => {
    test.setTimeout(180_000);
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

    const admin = getAdminClient();
    await admin.from('envios').update({ estado: 'cancelado' }).eq('estado', 'buscando');
    const dispatchSecret = getDispatchSecret();
    const ts = Date.now();
    const emailParticular = `e2e-f06-part-${ts}@motomandado.test`;
    const emailMoto = `e2e-f06-moto-${ts}@motomandado.test`;
    const emailMotoDegraded = `e2e-f06-moto-deg-${ts}@motomandado.test`;

    // -----------------------------------------------------------------------
    // 1. Cliente Particular (390x844): cero prompt al abrir, tarjeta Activar avisos,
    //    tono suave in-app sin push activo y activación en Cuenta
    // -----------------------------------------------------------------------
    const contextPart = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const pagePart = await contextPart.newPage();
    await mockOsmTiles(pagePart);
    await installPushAndAudioMocks(pagePart, {
      permissionToGrant: 'granted',
      endpointId: `cliente-${ts}`,
    });

    await registrarParticularE2E(pagePart, emailParticular);

    // Verificar cero prompts al abrir /cliente
    const promptCountCliente = await pagePart.evaluate(
      () => (window as unknown as { __f06Mocks: { requestPermissionCalls: number } }).__f06Mocks.requestPermissionCalls
    );
    expect(promptCountCliente).toBe(0);

    // -----------------------------------------------------------------------
    // 2a. Motociclista (390x844): cero prompt al abrir; denegar permiso no bloquea Disponible
    // -----------------------------------------------------------------------
    const contextMotoDenied = await browser.newContext({
      viewport: { width: 390, height: 844 },
      geolocation: PUERTO_IGUAZU_CERCA_650M,
      permissions: ['geolocation'],
    });
    const pageMotoDenied = await contextMotoDenied.newPage();
    await mockOsmTiles(pageMotoDenied);
    await installPushAndAudioMocks(pageMotoDenied, {
      permissionToGrant: 'denied',
      endpointId: `moto-denied-${ts}`,
    });

    await registrarMotociclistaE2E(pageMotoDenied, emailMoto, 'Carlos Ríos F06', '00000006');

    const promptCountMotoOpen = await pageMotoDenied.evaluate(
      () => (window as unknown as { __f06Mocks: { requestPermissionCalls: number } }).__f06Mocks.requestPermissionCalls
    );
    expect(promptCountMotoOpen).toBe(0);

    const switchDispDenied = pageMotoDenied.getByRole('switch');
    expect((await switchDispDenied.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    await switchDispDenied.click();
    await expect(pageMotoDenied.getByText('Buscando ofertas cercanas')).toBeVisible({ timeout: 15_000 });
    await expect(switchDispDenied).toHaveAttribute('aria-checked', 'true');

    const promptCountMotoDenied = await pageMotoDenied.evaluate(
      () => (window as unknown as { __f06Mocks: { requestPermissionCalls: number } }).__f06Mocks.requestPermissionCalls
    );
    expect(promptCountMotoDenied).toBe(1);

    await switchDispDenied.click();
    await expect(switchDispDenied).toHaveAttribute('aria-checked', 'false');
    await contextMotoDenied.close();

    // -----------------------------------------------------------------------
    // 1b. Cliente Particular crea envío -> tarjeta "Activar avisos" (>= 48 px)
    // -----------------------------------------------------------------------
    const envioPartId1 = await crearEnvioParticularYPayUi(pagePart);

    const btnActivarTarjeta = pagePart.getByRole('button', { name: 'Activar avisos' });
    await expect(btnActivarTarjeta).toBeVisible();
    expect((await btnActivarTarjeta.boundingBox())!.height).toBeGreaterThanOrEqual(48);

    const promptCountPostEnvio = await pagePart.evaluate(
      () => (window as unknown as { __f06Mocks: { requestPermissionCalls: number } }).__f06Mocks.requestPermissionCalls
    );
    expect(promptCountPostEnvio).toBe(0);

    await pagePart.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-005-cliente-activar-avisos-mobile.png'),
      fullPage: true,
    });

    // -----------------------------------------------------------------------
    // 2b. Motociclista (390x844): conceder persiste suscripciones_push y registra /sw.js;
    //     nueva oferta dispara sonido + vibración una vez por oferta_id
    // -----------------------------------------------------------------------

    // Nuevo contexto para el mismo motociclista con permiso concedido
    const contextMoto = await browser.newContext({
      viewport: { width: 390, height: 844 },
      geolocation: PUERTO_IGUAZU_CERCA_650M,
      permissions: ['geolocation'],
    });
    const pageMoto = await contextMoto.newPage();
    await mockOsmTiles(pageMoto);
    await installPushAndAudioMocks(pageMoto, {
      permissionToGrant: 'granted',
      endpointId: `moto-ok-${ts}`,
    });

    await loginWithMailpitOtp(pageMoto, emailMoto);
    await expect(pageMoto).toHaveURL(/\/motociclista$/);

    const switchDisp = pageMoto.getByRole('switch');
    await switchDisp.click();
    await expect(pageMoto.getByText('Buscando ofertas cercanas')).toBeVisible({ timeout: 15_000 });

    // Verificar registro real de /sw.js y persistencia en suscripciones_push
    await expect
      .poll(async () => {
        return await pageMoto.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration('/');
          return Boolean(reg && (reg.active || reg.installing || reg.waiting));
        });
      })
      .toBe(true);

    await expect
      .poll(
        async () => {
          const { data } = await admin
            .from('suscripciones_push')
            .select('endpoint, activa')
            .eq('endpoint', `https://push.stub.motomandado.test/ok/moto-ok-${ts}`);
          return data ?? [];
        },
        { timeout: 15_000 }
      )
      .toEqual([
        {
          endpoint: `https://push.stub.motomandado.test/ok/moto-ok-${ts}`,
          activa: true,
        },
      ]);

    // Generar oferta para el envío de Particular y esperar Hoja de Oferta
    await admin.rpc('generar_ofertas', { p_envio_id: envioPartId1 });

    await expect(pageMoto.getByText('Nueva oferta')).toBeVisible({ timeout: 15_000 });
    const btnAceptar = pageMoto.getByRole('button', { name: 'Aceptar' });
    const btnPasar = pageMoto.getByRole('button', { name: 'Pasar' });
    expect((await btnAceptar.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    expect((await btnPasar.boundingBox())!.height).toBeGreaterThanOrEqual(56);

    // Verificar audio + vibración disparados exactamente 1 vez por oferta_id
    await expect
      .poll(async () => {
        return await pageMoto.evaluate(() => {
          const m = (window as unknown as {
            __f06Mocks: { vibrateCalls: unknown[]; audioOscillatorCalls: number };
          }).__f06Mocks;
          return { vib: m.vibrateCalls.length, aud: m.audioOscillatorCalls };
        });
      })
      .toEqual({ vib: 1, aud: 2 }); // 2 notas por alertarNuevaOferta

    // Esperar 1.5s y simular visibilitychange; no debe volver a vibrar para la misma oferta_id
    await pageMoto.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await pageMoto.waitForTimeout(1500);
    const mocksPostRerender = await pageMoto.evaluate(() => {
      return (window as unknown as {
        __f06Mocks: { vibrateCalls: unknown[]; audioOscillatorCalls: number };
      }).__f06Mocks;
    });
    expect(mocksPostRerender.vibrateCalls.length).toBe(1);

    await pageMoto.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-007-moto-oferta-alerta-mobile.png'),
      fullPage: true,
    });

    // -----------------------------------------------------------------------
    // 3. Tono suave in-app en Cliente sin push activo ante transición en vivo
    // -----------------------------------------------------------------------
    const audioAntesCliente = await pagePart.evaluate(
      () => (window as unknown as { __f06Mocks: { audioOscillatorCalls: number } }).__f06Mocks.audioOscillatorCalls
    );
    expect(audioAntesCliente).toBe(0);

    // Motociclista acepta oferta -> Cliente pasa de buscando a aceptado en vivo
    await btnAceptar.click();
    await expect(pagePart.getByText(/va para el origen/i)).toBeVisible({ timeout: 15_000 });

    await expect
      .poll(async () => {
        return await pagePart.evaluate(
          () => (window as unknown as { __f06Mocks: { audioOscillatorCalls: number } }).__f06Mocks.audioOscillatorCalls
        );
      })
      .toBeGreaterThanOrEqual(1);

    // -----------------------------------------------------------------------
    // 4. Activación de avisos en /cliente/cuenta + verificación /motociclista/cuenta
    // -----------------------------------------------------------------------
    await pagePart.goto('/cliente/cuenta');
    await expect(pagePart.getByRole('heading', { name: 'Avisos en el celular' })).toBeVisible();
    const btnCuentaActivar = pagePart.getByRole('button', { name: 'Activar avisos' });
    expect((await btnCuentaActivar.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await btnCuentaActivar.click();

    await expect(pagePart.getByText('Avisos activados en este dispositivo.')).toBeVisible();
    await expect(pagePart.getByRole('button', { name: 'Desactivar avisos' })).toBeVisible();

    await expect
      .poll(
        async () => {
          const { data } = await admin
            .from('suscripciones_push')
            .select('endpoint, activa')
            .eq('endpoint', `https://push.stub.motomandado.test/ok/cliente-${ts}`);
          return data ?? [];
        },
        { timeout: 15_000 }
      )
      .toEqual([
        {
          endpoint: `https://push.stub.motomandado.test/ok/cliente-${ts}`,
          activa: true,
        },
      ]);

    await pagePart.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-005-cuenta-notificaciones-mobile.png'),
      fullPage: true,
    });

    // -----------------------------------------------------------------------
    // 5. AC-003: Reembolso aprobado y reembolso fallido/rechazado en /cliente/envios/[id]
    // -----------------------------------------------------------------------
    // 5a. Reembolso aprobado tras expiración
    const envioExpOkId = await crearEnvioParticularYPayUi(pagePart);
    const doceMinAtras = new Date(Date.now() - 12 * 60 * 1000).toISOString();
    await admin.from('envios').update({ buscando_desde: doceMinAtras }).eq('id', envioExpOkId);
    const { error: expErr1 } = await admin.rpc('expirar_envios');
    expect(expErr1).toBeNull();

    const dispatchRes1 = await pagePart.request.post('/api/tareas/despachar', {
      headers: { 'x-dispatch-secret': dispatchSecret },
    });
    expect(dispatchRes1.status()).toBe(200);

    await pagePart.reload();
    await expect(
      pagePart.getByRole('heading', { name: 'No encontramos moto. Te devolvimos la plata.' })
    ).toBeVisible({ timeout: 15_000 });
    assertNoTechnicalErrorCodes(await pagePart.locator('body').innerText());

    await pagePart.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-003-reembolso-aprobado-particular-mobile.png'),
      fullPage: true,
    });

    // 5b. Reembolso rechazado/demorado tras expiración
    const envioExpRejId = await crearEnvioParticularYPayUi(pagePart);
    await admin
      .from('pagos')
      .update({
        mp_payment_id: `stub_pay__${envioExpRejId}__approved__330000__refund_rejected__1`,
      })
      .eq('envio_id', envioExpRejId);
    await admin.from('envios').update({ buscando_desde: doceMinAtras }).eq('id', envioExpRejId);
    const { error: expErr2 } = await admin.rpc('expirar_envios');
    expect(expErr2).toBeNull();

    const dispatchRes2 = await pagePart.request.post('/api/tareas/despachar', {
      headers: { 'x-dispatch-secret': dispatchSecret },
    });
    expect(dispatchRes2.status()).toBe(200);

    await pagePart.reload();
    await expect(
      pagePart.getByRole('heading', {
        name: 'No encontramos moto. Tuvimos una demora con la devolución; nuestro equipo la está revisando.',
      })
    ).toBeVisible({ timeout: 15_000 });
    assertNoTechnicalErrorCodes(await pagePart.locator('body').innerText());

    await pagePart.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-003-reembolso-demorado-particular-mobile.png'),
      fullPage: true,
    });

    // -----------------------------------------------------------------------
    // 6. AC-006: Verificación de handler push y notificationclick de public/sw.js
    // -----------------------------------------------------------------------
    const swResponse = await pagePart.request.get('/sw.js');
    expect(swResponse.status()).toBe(200);
    const cacheControl = swResponse.headers()['cache-control'] ?? '';
    expect(cacheControl).toContain('no-cache');
    expect(cacheControl).toContain('no-store');
    const swSource = await swResponse.text();

    const swTestResult = await pagePart.evaluate(async (code) => {
      const listeners: Record<string, Array<(ev: unknown) => void>> = {};
      const shownNotifications: Array<{ title: string; options: Record<string, unknown> }> = [];
      const postedMessages: Array<Record<string, unknown>> = [];
      const openedWindows: string[] = [];
      const navigatedUrls: string[] = [];

      const mockSelf = {
        location: { origin: window.location.origin },
        skipWaiting: async () => undefined,
        clients: {
          claim: async () => undefined,
          matchAll: async () => [
            {
              url: `${window.location.origin}/cliente`,
              postMessage: (msg: Record<string, unknown>) => {
                postedMessages.push(msg);
              },
              focus: async () => ({
                navigate: async (u: string) => {
                  navigatedUrls.push(u);
                  return undefined;
                },
              }),
            },
          ],
          openWindow: async (u: string) => {
            openedWindows.push(u);
            return null;
          },
        },
        registration: {
          showNotification: async (title: string, options: Record<string, unknown>) => {
            shownNotifications.push({ title, options });
          },
        },
        addEventListener: (type: string, fn: (ev: unknown) => void) => {
          listeners[type] = listeners[type] ?? [];
          listeners[type].push(fn);
        },
      };

      const runner = new Function('self', code);
      runner(mockSelf);

      const triggerPush = async (payload: unknown) => {
        const waitPromises: Promise<unknown>[] = [];
        const ev = {
          data: {
            json: () => payload,
            text: () => JSON.stringify(payload),
          },
          waitUntil: (p: Promise<unknown>) => waitPromises.push(p),
        };
        for (const fn of listeners['push'] ?? []) fn(ev);
        await Promise.all(waitPromises);
      };

      const triggerClick = async (url: string) => {
        const waitPromises: Promise<unknown>[] = [];
        const ev = {
          notification: {
            close: () => undefined,
            data: { url },
          },
          waitUntil: (p: Promise<unknown>) => waitPromises.push(p),
        };
        for (const fn of listeners['notificationclick'] ?? []) fn(ev);
        await Promise.all(waitPromises);
      };

      await triggerPush({
        evento: 'nueva_oferta',
        titulo: '¡Nueva oferta cerca tuyo!',
        cuerpo: 'Tenés un envío disponible para aceptar.',
        url: '/motociclista',
        tag: 'oferta-real-1',
        envio_id: 'envio-real-1',
        oferta_id: 'oferta-real-1',
      });
      await triggerPush({
        evento: 'envio_entregado',
        titulo: 'Tu envío fue entregado',
        cuerpo: 'Tu PIN: 4829 y tel +54 3757 420123',
        url: 'https://evil.test/phish',
        tag: 'estado-real-2',
        envio_id: 'envio-real-2',
      });
      await triggerPush({
        title: 'Devolución aprobada',
        body: 'Te devolvimos la plata de tu envío.',
        url: '/cliente',
        evento: 'reembolso_aprobado',
        envioId: 'envio-fallback-3',
      });

      await triggerClick('/cliente/envios/123');
      await triggerClick('https://evil.test/phish');

      return { shownNotifications, postedMessages, navigatedUrls, openedWindows };
    }, swSource);

    expect(swTestResult.shownNotifications).toHaveLength(3);
    expect(swTestResult.postedMessages).toHaveLength(3);

    expect(swTestResult.shownNotifications[0].title).toBe('¡Nueva oferta cerca tuyo!');
    expect(swTestResult.shownNotifications[0].options.body).toBe(
      'Tenés un envío disponible para aceptar.'
    );
    expect(swTestResult.shownNotifications[0].options.tag).toBe('oferta-real-1');
    expect(swTestResult.shownNotifications[0].options.data).toEqual({
      url: '/motociclista',
      evento: 'nueva_oferta',
      envioId: 'envio-real-1',
      ofertaId: 'oferta-real-1',
    });
    expect(swTestResult.postedMessages[0]).toEqual({
      type: 'MOTOMANDADO_PUSH',
      evento: 'nueva_oferta',
      url: '/motociclista',
      tag: 'oferta-real-1',
      title: '¡Nueva oferta cerca tuyo!',
      body: 'Tenés un envío disponible para aceptar.',
      envioId: 'envio-real-1',
      ofertaId: 'oferta-real-1',
    });

    const sanitizedBody = String(swTestResult.shownNotifications[1].options.body);
    expect(swTestResult.shownNotifications[1].title).toBe('Tu envío fue entregado');
    expect(sanitizedBody).not.toContain('4829');
    expect(sanitizedBody).not.toContain('420123');
    expect(sanitizedBody).toContain('[dato protegido]');
    expect(
      (swTestResult.shownNotifications[1].options.data as { url: string }).url
    ).toBe('/');
    expect(swTestResult.postedMessages[1].title).toBe('Tu envío fue entregado');
    expect(String(swTestResult.postedMessages[1].body)).toContain('[dato protegido]');
    expect(swTestResult.postedMessages[1].envioId).toBe('envio-real-2');

    expect(swTestResult.shownNotifications[2].title).toBe('Devolución aprobada');
    expect(swTestResult.shownNotifications[2].options.body).toBe(
      'Te devolvimos la plata de tu envío.'
    );
    expect(swTestResult.postedMessages[2].envioId).toBe('envio-fallback-3');

    expect(swTestResult.navigatedUrls).toEqual(['/cliente/envios/123', '/']);

    // -----------------------------------------------------------------------
    // 7. AC-007 degradación sin vibrate ni AudioContext
    // -----------------------------------------------------------------------
    const contextDeg = await browser.newContext({
      viewport: { width: 390, height: 844 },
      geolocation: PUERTO_IGUAZU_CERCA_650M,
      permissions: ['geolocation'],
    });
    const pageDeg = await contextDeg.newPage();
    const pageErrorsDeg: string[] = [];
    pageDeg.on('pageerror', (err) => pageErrorsDeg.push(err.message));
    await mockOsmTiles(pageDeg);
    await installPushAndAudioMocks(pageDeg, {
      permissionToGrant: 'granted',
      endpointId: `moto-deg-${ts}`,
      disableVibrate: true,
      blockAudio: true,
    });

    await registrarMotociclistaE2E(pageDeg, emailMotoDegraded, 'Sofía Vega F06', '00000007');
    await pageDeg.getByRole('switch').click();
    await expect(pageDeg.getByText('Buscando ofertas cercanas')).toBeVisible({ timeout: 15_000 });

    const envioDegId = await crearEnvioParticularYPayUi(pagePart);
    await admin.rpc('generar_ofertas', { p_envio_id: envioDegId });
    await expect(pageDeg.getByText('Nueva oferta')).toBeVisible({ timeout: 15_000 });
    expect(pageErrorsDeg).toEqual([]);
    await contextDeg.close();

    // -----------------------------------------------------------------------
    // 8. AC-008 Desktop 1280x800: columna <= 480 px centrada y captura
    // -----------------------------------------------------------------------
    await pagePart.setViewportSize({ width: 1280, height: 800 });
    await pagePart.goto('/cliente/cuenta');
    await expect(pagePart.getByRole('heading', { name: 'Avisos en el celular' })).toBeVisible();

    const mainBox = await pagePart.locator('main').boundingBox();
    expect(mainBox).toBeTruthy();
    expect(mainBox!.width).toBeLessThanOrEqual(480);

    await pagePart.screenshot({
      path: path.join(ARTIFACTS_DIR, 'AC-008-avisos-desktop.png'),
      fullPage: true,
    });

    await contextPart.close();
    await contextMoto.close();
  });

  // REV-F16-P78-02: la cuenta A deja su suscripción en el navegador (la baja al
  // cerrar sesión no llegó) y entra la cuenta B. Al cargar cualquier pantalla
  // autenticada, la suscripción del navegador pasa a B sin abrir Cuenta.
  test('Reasignación de la suscripción push al cambiar de cuenta en el mismo navegador', async ({ browser }) => {
    test.setTimeout(150_000);
    const admin = getAdminClient();
    const ts = Date.now();
    const endpoint = `https://push.stub.motomandado.test/ok/reasignar-${ts}`;
    const emailA = `e2e-f06-reasig-a-${ts}@motomandado.test`;
    const emailB = `e2e-f06-reasig-b-${ts}@motomandado.test`;

    const idPorEmail = async (email: string): Promise<string> => {
      for (let pagina = 1; pagina <= 50; pagina += 1) {
        const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
        if (error) throw error;
        const u = data.users.find((x) => x.email === email);
        if (u) return u.id;
        if (data.users.length < 200) break;
      }
      throw new Error(`No se encontró el usuario ${email}`);
    };
    const perfilDeEndpoint = async () => {
      const { data } = await admin
        .from('suscripciones_push')
        .select('perfil_id, activa')
        .eq('endpoint', endpoint);
      return data ?? [];
    };
    // REV-F06-P79-03 / REV-F06-P80-01: la sincronización nunca pide permiso ni crea
    // suscripciones. Se cuentan los totales de la pestaña (en sessionStorage), no
    // sólo los del documento actual, así una llamada en una página intermedia del
    // login también falla.
    const contadores = async () =>
      page.evaluate(() => ({
        permiso: Number(window.sessionStorage.getItem('__f06_mock_total_permiso') ?? '0'),
        subscribe: Number(window.sessionStorage.getItem('__f06_mock_total_subscribe') ?? '0'),
      }));
    const reiniciarContadores = async () =>
      page.evaluate(() => {
        window.sessionStorage.setItem('__f06_mock_total_permiso', '0');
        window.sessionStorage.setItem('__f06_mock_total_subscribe', '0');
      });

    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await mockOsmTiles(page);
    await installPushAndAudioMocks(page, { permissionToGrant: 'granted', endpointId: `reasignar-${ts}` });

    // Cuenta A activa avisos en Cuenta.
    await registrarParticularE2E(page, emailA);
    await page.goto('/cliente/cuenta');
    await page.getByRole('button', { name: 'Activar avisos' }).click();
    await expect(page.getByText('Avisos activados en este dispositivo.')).toBeVisible();
    await expect.poll(async () => (await perfilDeEndpoint()).length, { timeout: 15_000 }).toBe(1);
    const perfilA = await idPorEmail(emailA);
    expect((await perfilDeEndpoint())[0].perfil_id).toBe(perfilA);
    // «Activar avisos» sí pidió permiso y suscribió; desde acá todo debe quedar en 0.
    expect(await contadores()).toEqual({ permiso: 1, subscribe: 1 });
    await reiniciarContadores();

    // A vuelve a cargar su inicio: la sincronización la marca como hecha en esta
    // pestaña (es el estado que dejaba sin cubrir REV-F06-P79-01).
    await page.goto('/cliente');
    await expect
      .poll(
        async () =>
          page.evaluate((id) => {
            const claves = Object.keys(window.sessionStorage);
            return claves.some(
              (k) => k.startsWith('push-sincronizado') && (k.includes(id) || window.sessionStorage.getItem(k) === id)
            );
          }, perfilA),
        { timeout: 15_000 }
      )
      .toBe(true);

    // Sesión de A perdida sin baja de la suscripción (cookies borradas, el
    // navegador conserva la suscripción y el permiso).
    await context.clearCookies();

    // Cuenta B entra y sólo ve su inicio: no abre Cuenta.
    await registrarParticularE2E(page, emailB);
    const perfilB = await idPorEmail(emailB);
    expect(perfilB).not.toBe(perfilA);
    await expect
      .poll(async () => (await perfilDeEndpoint())[0]?.perfil_id, { timeout: 15_000 })
      .toBe(perfilB);
    expect((await perfilDeEndpoint())[0].activa).toBe(true);
    expect(await contadores()).toEqual({ permiso: 0, subscribe: 0 });

    // REV-F06-P79-01: vuelve A en la misma pestaña, otra vez sin «Salir».
    await context.clearCookies();
    await loginWithMailpitOtp(page, emailA);
    await expect(page).toHaveURL(/\/cliente$/);
    await expect
      .poll(async () => (await perfilDeEndpoint())[0]?.perfil_id, { timeout: 15_000 })
      .toBe(perfilA);
    expect(await contadores()).toEqual({ permiso: 0, subscribe: 0 });
    expect(await perfilDeEndpoint()).toHaveLength(1);

    // REV-F06-P80-01 (resguardo): A desactiva en este dispositivo. Con permiso
    // concedido y SIN suscripción local, recorrer pantallas no crea otra ni
    // re-activa la fila.
    await page.goto('/cliente/cuenta');
    await page.getByRole('button', { name: 'Desactivar avisos' }).click();
    await expect(page.getByText('Avisos desactivados.')).toBeVisible();
    await expect
      .poll(async () => (await perfilDeEndpoint()).filter((f) => f.activa).length, { timeout: 15_000 })
      .toBe(0);
    await page.goto('/cliente');
    await page.goto('/cliente/cuenta');
    await expect(page.getByRole('button', { name: 'Activar avisos' })).toBeVisible();
    expect(await page.evaluate(() => window.sessionStorage.getItem('__f06_mock_push_sub'))).toBeNull();
    expect(await contadores()).toEqual({ permiso: 0, subscribe: 0 });
    expect((await perfilDeEndpoint()).filter((f) => f.activa)).toHaveLength(0);

    await context.close();
  });
});
