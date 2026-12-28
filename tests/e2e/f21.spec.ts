import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { calcularRuta } from '../../integrations/ors';
import { expectSinErroresDeHidratacion, vigilarHidratacion } from './hidratacion';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-21/artifacts');
const TEST_PASSWORD = 'TestPassword123!';

const ORIGEN = {
  direccion: 'Av. Victoria Aguirre 250, Puerto Iguazú',
  lat: -25.5991,
  lng: -54.5735,
};
const DESTINO = {
  direccion: 'Av. Córdoba 400, Puerto Iguazú',
  lat: -25.6052,
  lng: -54.5681,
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
  if (!url || !key) throw new Error('Faltan variables de Supabase en .env.local');
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function getUserClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Faltan variables públicas de Supabase en .env.local');
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function crearUsuarioAutenticado(admin: SupabaseClient, email: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser falló: ${error?.message}`);
  const client = getUserClient();
  const { error: signInErr } = await client.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });
  if (signInErr) throw new Error(`signIn falló: ${signInErr.message}`);
  return { id: data.user.id, client };
}

async function getLatestOtpFromMailpit(
  email: string,
  sinceMs: number
): Promise<string | null> {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=40`);
    if (res.ok) {
      const json = (await res.json()) as {
        messages?: Array<{ ID: string; Created: string; To?: Array<{ Address: string }> }>;
      };
      const match = (json.messages ?? []).find(
        (m) =>
          (m.To ?? []).some((t) => t.Address.toLowerCase() === email.toLowerCase()) &&
          new Date(m.Created).getTime() >= sinceMs - 5_000
      );
      if (match) {
        const msgRes = await fetch(`${MAILPIT_URL}/api/v1/message/${match.ID}`);
        if (msgRes.ok) {
          const msg = (await msgRes.json()) as { Text?: string; HTML?: string };
          const body = `${msg.Text ?? ''} ${msg.HTML ?? ''}`;
          const code = body.match(/\b(\d{6,8})\b/);
          if (code) return code[1];
          return null;
        }
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

async function loginWithMailpitOtp(page: Page, email: string, admin: SupabaseClient) {
  const sinceMs = Date.now();
  await page.goto('/ingresar');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Enviar código' }).click();
  const otpInput = page.locator('#otp-code');
  await expect(otpInput).toBeVisible();
  let otp = await getLatestOtpFromMailpit(email, sinceMs);
  if (!otp) {
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });
    if (error || !data.properties?.email_otp) {
      throw new Error(`No llegó OTP a Mailpit ni generateLink funcionó: ${error?.message}`);
    }
    otp = data.properties.email_otp;
  }
  await otpInput.fill(otp);
  await page.getByRole('button', { name: 'Confirmar código' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/ingresar'));
}

async function mockOsmTiles(page: Page) {
  const png1x1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: png1x1 })
  );
}

function vigilarSalud(page: Page) {
  const hidratacion = vigilarHidratacion(page);
  const consoleErrors: string[] = [];
  const badResponses: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!text.includes('tile.openstreetmap.org')) {
        consoleErrors.push(text);
      }
    }
  });
  page.on('response', (res) => {
    const url = res.url();
    if (url.startsWith('http://127.0.0.1:3000') && res.status() >= 400) {
      badResponses.push(`${res.status()} ${url}`);
    }
  });

  return {
    verificar: () => {
      expectSinErroresDeHidratacion(hidratacion);
      expect(badResponses, 'respuestas 4xx/5xx de la app').toEqual([]);
      expect(consoleErrors, 'errores de consola').toEqual([]);
    },
  };
}

function formatArsRegex(cents: number): RegExp {
  const pesos = Math.round(cents / 100);
  const formatted = pesos.toLocaleString('es-AR');
  return new RegExp(`\\$\\s*${formatted.replace(/\./g, '\\.')}`);
}

async function crearEnvioBuscando(
  admin: SupabaseClient,
  comercioClient: SupabaseClient,
  comercioId: string,
  descripcion: string
): Promise<{
  envioId: string;
  pin: string;
  gananciaCentavos: number;
  recargoCentavos: number;
}> {
  const ruta = await calcularRuta(ORIGEN, DESTINO);

  const { data: cotRes, error: cotErr } = await admin.rpc('cotizar_envio', {
    p_cliente_id: comercioId,
    p_origen_direccion: ORIGEN.direccion,
    p_origen_lat: ORIGEN.lat,
    p_origen_lng: ORIGEN.lng,
    p_destino_direccion: DESTINO.direccion,
    p_destino_lat: DESTINO.lat,
    p_destino_lng: DESTINO.lng,
    p_distancia_m: ruta.distanciaM,
    p_duracion_seg: ruta.duracionSeg,
    p_ruta_geojson: ruta.rutaGeojson,
  });
  if (cotErr || !cotRes?.ok) {
    throw new Error(`cotizar_envio falló: ${cotErr?.message ?? JSON.stringify(cotRes)}`);
  }

  const { data: envRes, error: envErr } = await comercioClient.rpc('crear_envio', {
    p_cotizacion_id: cotRes.data.cotizacion_id,
    p_descripcion_paquete: descripcion,
    p_destinatario_nombre: 'Destinatario F21',
    p_destinatario_telefono: '3757400210',
  });
  if (envErr || !envRes?.ok) {
    throw new Error(`crear_envio falló: ${envErr?.message ?? JSON.stringify(envRes)}`);
  }

  const envioId = envRes.data.envio_id as string;
  const [{ data: pinRow }, { data: envRow }] = await Promise.all([
    admin.from('envio_pines').select('pin_visible').eq('envio_id', envioId).single(),
    admin
      .from('envios')
      .select('ganancia_motociclista_centavos, recargo_centavos')
      .eq('id', envioId)
      .single(),
  ]);

  if (!pinRow?.pin_visible) throw new Error('No se encontró pin_visible para el envío');
  if (!envRow) throw new Error('No se encontró fila en envios');

  return {
    envioId,
    pin: pinRow.pin_visible,
    gananciaCentavos: Number(envRow.ganancia_motociclista_centavos),
    recargoCentavos: Number(envRow.recargo_centavos),
  };
}

test.describe('F-21 E2E: Ofertas a ciegas, ganancia al entregar y motivo al soltar', () => {
  test('AC-001, AC-003, AC-004, AC-005 y AC-006 (local) en 390×844', async ({ browser }) => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const admin = getAdminClient();
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const emailComercio = `e2e-f21-com-${suffix}@motoenvios.test`;
    const emailMoto = `e2e-f21-moto-${suffix}@motoenvios.test`;

    const comercio = await crearUsuarioAutenticado(admin, emailComercio);
    await admin.from('perfiles').insert({
      id: comercio.id,
      rol: 'comercio',
      nombre: 'Comercio F21',
      telefono: '3757400211',
    });
    await admin.from('comercios').insert({
      perfil_id: comercio.id,
      nombre_comercio: 'Farmacia F21',
      direccion: ORIGEN.direccion,
      cuit: '20123456721',
      condicion_iva: 'Monotributo',
      cuenta_corriente_estado: 'habilitada',
    });

    const moto = await crearUsuarioAutenticado(admin, emailMoto);
    await admin.from('perfiles').insert({
      id: moto.id,
      rol: 'motociclista',
      nombre: 'Mateo F21',
      telefono: '3757400212',
    });
    await admin.from('motociclistas').insert({
      perfil_id: moto.id,
      disponible: false,
      datos_privados_completos: true,
    });
    await admin.from('motociclistas_privado').insert({
      perfil_id: moto.id,
      dni_numero: '00000212',
      dni_foto_path: `${moto.id}/dni-frente.png`,
      cvu_cbu: '0000000000000000000212',
    });

    const { data: iguOrig } = await admin
      .from('ciudades')
      .select('franjas_criticas')
      .eq('codigo', 'IGU')
      .single();

    const ctxMoto = await browser.newContext({
      viewport: { width: 390, height: 844 },
      geolocation: { latitude: ORIGEN.lat, longitude: ORIGEN.lng },
      permissions: ['geolocation'],
    });
    const pageMoto = await ctxMoto.newPage();
    await mockOsmTiles(pageMoto);
    const saludMoto = vigilarSalud(pageMoto);

    const createdEnvIds: string[] = [];

    try {
      // Aislamiento frente a envíos `buscando` residuales de suites E2E previas en CI
      // (ej. `Torta F17` en `f17.spec.ts`), que aparecerían antes en la oferta a ciegas.
      const { error: cleanOfErr } = await admin
        .from('ofertas')
        .update({ estado: 'expirada', actualizado_en: new Date().toISOString() })
        .eq('estado', 'pendiente');
      expect(cleanOfErr).toBeNull();
      const { error: cleanEnvErr } = await admin
        .from('envios')
        .update({ estado: 'cancelado', finalizado_en: new Date().toISOString() })
        .eq('estado', 'buscando');
      expect(cleanEnvErr).toBeNull();

      // Activar franja crítica 24/7 para garantizar Plus en AC-001/AC-003/AC-004
      await admin
        .from('ciudades')
        .update({
          franjas_criticas: [
            { dias: [0, 1, 2, 3, 4, 5, 6], desde: '00:00', hasta: '23:59' },
          ],
        })
        .eq('codigo', 'IGU');

      await loginWithMailpitOtp(pageMoto, emailMoto, admin);
      await expect(pageMoto).toHaveURL(/\/motociclista$/);

      const switchDisp = pageMoto.getByRole('switch');
      await switchDisp.click();
      await expect(switchDisp).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });

      // ------------------------------------------------------------------
      // AC-001: Oferta a ciegas de envío con Plus
      // ------------------------------------------------------------------
      const envio1 = await crearEnvioBuscando(
        admin,
        comercio.client,
        comercio.id,
        'Paquete secreto F-21'
      );
      createdEnvIds.push(envio1.envioId);
      expect(envio1.recargoCentavos).toBeGreaterThan(0);

      const dialogOferta = pageMoto.getByRole('dialog');
      await expect(dialogOferta).toBeVisible({ timeout: 22_000 });
      await expect(dialogOferta.getByText('Tenés un envío para tomar')).toBeVisible();
      await expect(dialogOferta.getByText(/^\d{2}:\d{2}$/)).toBeVisible({ timeout: 5_000 });
      await expect(dialogOferta.getByRole('button', { name: 'Aceptar' })).toBeVisible();
      await expect(dialogOferta.getByRole('button', { name: 'Pasar' })).toBeVisible();

      // Prohibido mostrar mapa, direcciones, distancias, monto, Plus ni paquete
      await expect(dialogOferta.locator('.leaflet-container')).toHaveCount(0);
      await expect(dialogOferta.getByRole('region')).toHaveCount(0);
      const textoOferta = await dialogOferta.innerText();
      expect(textoOferta).not.toContain('Victoria Aguirre');
      expect(textoOferta).not.toContain('Córdoba');
      expect(textoOferta).not.toContain('Al origen');
      expect(textoOferta).not.toContain('Del envío');
      expect(textoOferta).not.toMatch(/\bkm\b/i);
      expect(textoOferta).not.toContain('$');
      expect(textoOferta).not.toMatch(/\bPlus\b/i);
      expect(textoOferta).not.toContain('Paquete secreto F-21');
      expect(textoOferta).not.toContain('Tu ganancia');

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac001-oferta-ciega-390.png'),
        fullPage: true,
      });

      // ------------------------------------------------------------------
      // AC-003: Tras aceptar -> Origen, Destino, mapa/ruta y paquete;
      //         NO muestra «Tu ganancia» ni Plus en aceptado ni retirado
      // ------------------------------------------------------------------
      await dialogOferta.getByRole('button', { name: 'Aceptar' }).click();
      await expect(pageMoto.getByText('Aceptado', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(pageMoto.getByText('Origen (retiro)')).toBeVisible();
      await expect(pageMoto.getByText(ORIGEN.direccion)).toBeVisible();
      await expect(pageMoto.getByText('Destino (entrega)')).toBeVisible();
      await expect(pageMoto.getByText(DESTINO.direccion)).toBeVisible();
      await expect(pageMoto.getByText('Paquete secreto F-21')).toBeVisible();
      await expect(
        pageMoto.getByRole('region', { name: 'Mapa del envío activo' })
      ).toBeVisible();

      const textoAceptado = await pageMoto.locator('body').innerText();
      expect(textoAceptado).not.toContain('Tu ganancia');
      expect(textoAceptado).not.toMatch(/\bPlus\b/i);
      expect(textoAceptado).not.toContain('$');

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac003-envio-aceptado-390.png'),
        fullPage: true,
      });

      // Retirar -> tampoco muestra ganancia ni Plus
      await pageMoto.getByRole('button', { name: 'Retiré el paquete' }).click();
      await pageMoto.getByRole('button', { name: 'Confirmar retiro' }).click();
      await expect(pageMoto.getByText('Retirado', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      const textoRetirado = await pageMoto.locator('body').innerText();
      expect(textoRetirado).not.toContain('Tu ganancia');
      expect(textoRetirado).not.toMatch(/\bPlus\b/i);
      expect(textoRetirado).not.toContain('$');

      // ------------------------------------------------------------------
      // AC-004: Entregar con PIN -> «Sumaste $X a tus ganancias» (+ Plus)
      //         y aparece en /motociclista/ganancias
      // ------------------------------------------------------------------
      for (let i = 0; i < 4; i++) {
        await pageMoto.getByLabel(`Dígito ${i + 1} del PIN`).fill(envio1.pin[i]);
      }
      await pageMoto.getByRole('button', { name: 'Entregar', exact: true }).click();

      await expect(pageMoto.getByText('Entregado', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        pageMoto.getByText(/Sumaste\s+\$\s*[\d.,]+\s+a tus ganancias/)
      ).toBeVisible();
      await expect(
        pageMoto.getByText(formatArsRegex(envio1.gananciaCentavos))
      ).toBeVisible();
      await expect(pageMoto.getByText(/Incluye Plus \+\$\s*[\d.,]+/)).toBeVisible();

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac004-entregado-390.png'),
        fullPage: true,
      });

      await pageMoto.getByRole('button', { name: 'Listo' }).click();
      await expect(pageMoto.getByRole('switch')).toHaveAttribute('aria-checked', 'true');

      // Ir a /motociclista/ganancias y confirmar el envío con su parte
      await pageMoto.goto('/motociclista/ganancias');
      await expect(pageMoto.getByRole('heading', { name: 'Ganancias' })).toBeVisible();
      await expect(
        pageMoto.getByText(formatArsRegex(envio1.gananciaCentavos)).first()
      ).toBeVisible();

      // ------------------------------------------------------------------
      // AC-005: Soltar envío aceptado pide aviso y motivo obligatorio
      // ------------------------------------------------------------------
      await pageMoto.goto('/motociclista');
      await expect(pageMoto.getByRole('switch')).toHaveAttribute('aria-checked', 'true');

      const envio2 = await crearEnvioBuscando(
        admin,
        comercio.client,
        comercio.id,
        'Paquete para soltar F-21'
      );
      createdEnvIds.push(envio2.envioId);

      const dialogOferta2 = pageMoto.getByRole('dialog');
      await expect(dialogOferta2).toBeVisible({ timeout: 22_000 });
      await dialogOferta2.getByRole('button', { name: 'Aceptar' }).click();
      await expect(pageMoto.getByText('Aceptado', { exact: true })).toBeVisible({
        timeout: 15_000,
      });

      await pageMoto.getByRole('button', { name: 'Cancelar' }).click();
      await expect(
        pageMoto.getByText('Si soltás este envío, cuenta para una suspensión.')
      ).toBeVisible();

      const btnConfirmarCancel = pageMoto.getByRole('button', { name: 'Confirmar cancelación' });
      await expect(btnConfirmarCancel).toBeDisabled();

      // Elegir «Otro» sin texto -> sigue bloqueado y muestra error
      await pageMoto.getByRole('radio', { name: 'Otro' }).check();
      await expect(pageMoto.getByText('Escribí el motivo antes de confirmar.')).toBeVisible();
      await expect(btnConfirmarCancel).toBeDisabled();

      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac005-soltar-motivo-390.png'),
        fullPage: true,
      });

      // Elegir motivo válido y confirmar
      await pageMoto.getByRole('radio', { name: 'Se rompió la moto' }).check();
      await expect(btnConfirmarCancel).toBeEnabled();
      await btnConfirmarCancel.click();

      await expect(
        pageMoto.getByText(
          'Cancelaste el envío. Volvió a estar disponible para otros motociclistas.'
        )
      ).toBeVisible({ timeout: 15_000 });

      // No se le vuelve a ofrecer al mismo motociclista
      await pageMoto.waitForTimeout(2_000);
      await expect(pageMoto.getByRole('dialog')).toHaveCount(0);

      // Confirmar en DB: volvió a buscando, sin motociclista y sumó evento de cancelación
      const [{ data: env2Db }, { data: cancelDb }] = await Promise.all([
        admin
          .from('envios')
          .select('estado, motociclista_id')
          .eq('id', envio2.envioId)
          .single(),
        admin
          .from('envio_eventos')
          .select('estado_anterior, estado_nuevo, actor_rol, motivo')
          .eq('envio_id', envio2.envioId)
          .eq('actor_id', moto.id)
          .eq('estado_nuevo', 'buscando'),
      ]);
      expect(env2Db?.estado).toBe('buscando');
      expect(env2Db?.motociclista_id).toBeNull();
      expect(cancelDb?.length).toBe(1);
      expect(cancelDb?.[0].estado_anterior).toBe('aceptado');
      expect(cancelDb?.[0].actor_rol).toBe('motociclista');
      expect(cancelDb?.[0].motivo).toBe('Se rompió la moto');

      // ------------------------------------------------------------------
      // AC-006 (local): landing/src/index.html
      // ------------------------------------------------------------------
      const landingHtml = fs.readFileSync(
        path.resolve(process.cwd(), 'landing/src/index.html'),
        'utf8'
      );
      expect(landingHtml).toContain('Al terminar cada envío ves cuánto ganaste.');
      expect(landingHtml).not.toContain('Ves cuánto ganás antes de aceptar.');

      saludMoto.verificar();
    } finally {
      if (createdEnvIds.length > 0) {
        await admin
          .from('envios')
          .update({ estado: 'cancelado', finalizado_en: new Date().toISOString() })
          .in('id', createdEnvIds)
          .in('estado', ['buscando', 'aceptado', 'retirado']);
      }
      if (iguOrig) {
        await admin
          .from('ciudades')
          .update({ franjas_criticas: iguOrig.franjas_criticas })
          .eq('codigo', 'IGU');
      }
      await ctxMoto.close();
    }
  });
});
