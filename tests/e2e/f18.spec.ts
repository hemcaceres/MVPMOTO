import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expectSinErroresDeHidratacion, vigilarHidratacion } from './hidratacion';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-18/artifacts');
const TEST_PASSWORD = 'TestPassword123!';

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

async function mockOsmTiles(page: Page) {
  const png1x1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: png1x1 })
  );
}

async function getLatestOtpFromMailpit(email: string, sinceMs: number): Promise<string> {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=30`);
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
        }
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`No llegó código OTP a Mailpit para ${email}`);
}

async function loginWithMailpitOtp(page: Page, email: string) {
  const sinceMs = Date.now();
  await page.goto('/ingresar');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Enviar código' }).click();
  const otpInput = page.locator('#otp-code');
  await expect(otpInput).toBeVisible();
  const otp = await getLatestOtpFromMailpit(email, sinceMs);
  await otpInput.fill(otp);
  await page.getByRole('button', { name: 'Confirmar código' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/ingresar'));
}

test.describe('F-18 E2E: devolución de un pago de cuenta corriente y «Pagar mi cuenta» sobre lo terminado', () => {
  test('AC-001 y AC-004 en Gasto (390×844)', async ({ browser }) => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const admin = getAdminClient();
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const emailCom = `e2e-f18-com-${suffix}@motoenvios.test`;
    const comAuth = await crearUsuarioAutenticado(admin, emailCom);
    const motoAuth = await crearUsuarioAutenticado(admin, `e2e-f18-moto-${suffix}@motoenvios.test`);
    await motoAuth.client.rpc('registrar_motociclista', {
      p_nombre: 'Moto E2E F18',
      p_telefono: '+54 3757 481802',
      p_dni_numero: '34555618',
      p_dni_foto_path: `${motoAuth.id}/dni.png`,
      p_cvu_cbu: '0000003100000000000018',
    });
    await comAuth.client.rpc('registrar_comercio', {
      p_nombre: 'Comercio E2E F18',
      p_telefono: '+54 3757 481801',
      p_nombre_comercio: 'Almacén F18',
      p_direccion: ORIGEN.direccion,
      p_cuit: '20304050618',
      p_condicion_iva: 'Monotributo',
    });

    const { data: igu } = await admin.from('ciudades').select('id').eq('codigo', 'IGU').single();
    const hoy = new Date();
    const mesPasado = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 1, 15, 15, 0, 0));
    const base = {
      ciudad_id: igu!.id,
      cliente_id: comAuth.id,
      tipo_cliente: 'comercio',
      modalidad_pago: 'cuenta_corriente',
      origen_direccion: ORIGEN.direccion,
      destino_direccion: DESTINO.direccion,
      distancia_m: 1500,
      duracion_seg: 300,
      destinatario_nombre: 'Cliente F18',
      destinatario_telefono: '3757401818',
      recargo_centavos: 0,
      cargo_cancelacion_centavos: 100000,
      en_franja_critica: false,
    };
    // Envío entregado el mes pasado por $5.000 (terminado) y uno en curso por $2.000
    const { data: envCerr, error: e1 } = await admin
      .from('envios')
      .insert({
        ...base,
        estado: 'entregado',
        motociclista_id: motoAuth.id,
        descripcion_paquete: 'Pedido mes cerrado F18',
        precio_base_centavos: 500000,
        precio_centavos: 500000,
        comision_centavos: 75000,
        ganancia_motociclista_centavos: 425000,
        buscando_desde: mesPasado.toISOString(),
        finalizado_en: mesPasado.toISOString(),
      })
      .select('id')
      .single();
    expect(e1).toBeNull();
    const { data: liq } = await admin.rpc('liquidar_envio', { p_envio_id: envCerr!.id });
    expect(liq.ok, JSON.stringify(liq)).toBe(true);
    const { error: e2 } = await admin.from('envios').insert({
      ...base,
      estado: 'buscando',
      descripcion_paquete: 'Pedido en curso F18',
      precio_base_centavos: 200000,
      precio_centavos: 200000,
      comision_centavos: 30000,
      ganancia_motociclista_centavos: 170000,
      buscando_desde: new Date().toISOString(),
    });
    expect(e2).toBeNull();

    // Pago de $5.000 acreditado y después devuelto en parte ($2.000) por Mercado Pago
    const { data: intento } = await comAuth.client.rpc('crear_intento_pago_cuenta_corriente', {
      p_monto_centavos: 500000,
    });
    expect(intento.ok, JSON.stringify(intento)).toBe(true);
    const pagoCcId = intento.data.pago_cc_id as string;
    const { data: acred } = await admin.rpc('procesar_pago_cuenta_corriente_mp', {
      p_pago_cc_id: pagoCcId,
      p_mp_payment_id: `e2e_pay_${suffix}`,
      p_mp_order_id: `e2e_order_${suffix}`,
      p_estado: 'approved',
      p_estado_detalle: 'accredited',
      p_monto_centavos: 500000,
    });
    expect(acred.data.resultado).toBe('acreditado');
    const { data: dev } = await admin.rpc('procesar_pago_cuenta_corriente_mp', {
      p_pago_cc_id: pagoCcId,
      p_mp_payment_id: `e2e_pay_${suffix}`,
      p_mp_order_id: `e2e_order_${suffix}`,
      p_estado: 'approved',
      p_estado_detalle: 'partially_refunded',
      p_monto_centavos: 500000,
      p_monto_devuelto_centavos: 200000,
    });
    expect(dev.data.resultado).toBe('devuelto');

    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const h = vigilarHidratacion(page);
    await mockOsmTiles(page);
    try {
      await loginWithMailpitOtp(page, emailCom);
      await page.goto('/cliente/gasto');
      await expect(page.getByTestId('aviso-devolucion-cc')).toContainText(
        /Mercado Pago devolvió \$\s2\.000 de tus pagos/
      );
      await expect(page.getByRole('heading', { name: 'Pagar mi cuenta' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Envíos terminados \(\$\s2\.000\)/ })).toBeVisible();
      await expect(page.getByText(/Los envíos en curso \(\$\s2\.000\) se pagan cuando/)).toBeVisible();
      await page.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac004-pagar-terminado-390.png'),
        fullPage: true,
      });

      // El tope sigue sin dejar pagar de más: $2.001 se rechaza en la pantalla
      await page.locator('#input-monto-pago-cc').fill('2001');
      await page.getByRole('button', { name: 'Pagar mi cuenta' }).click();
      await expect(
        page.getByText(/El monto no puede superar lo que debés por envíos terminados \(\$\s2\.000\)\./)
      ).toBeVisible();
      expectSinErroresDeHidratacion(h);
    } finally {
      await ctx.close();
    }
  });
});
