import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { vigilarHidratacion } from './hidratacion';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-17/artifacts');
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

test.describe('F-17 E2E: Cuenta corriente de Comercios, pago por envío, Pagar mi cuenta y Admin', () => {
  test('AC-002, AC-003 y AC-006: flujo real en móvil (390×844) y Admin (1280×800)', async ({
    browser,
  }) => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const admin = getAdminClient();
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const emailCom = `e2e-f17-com-${suffix}@motoenvios.test`;
    const emailMoto = `e2e-f17-moto-${suffix}@motoenvios.test`;
    const emailAdmin = `e2e-f17-admin-${suffix}@motoenvios.test`;

    const comAuth = await crearUsuarioAutenticado(admin, emailCom);
    const motoAuth = await crearUsuarioAutenticado(admin, emailMoto);
    const adminAuth = await crearUsuarioAutenticado(admin, emailAdmin);
    await admin.from('perfiles').insert({ id: adminAuth.id, rol: 'admin', nombre: 'Admin F17 E2E' });

    await comAuth.client.rpc('registrar_comercio', {
      p_nombre: 'Comercio E2E F17',
      p_telefono: '+54 3757 481701',
      p_nombre_comercio: 'Panadería F17',
      p_direccion: ORIGEN.direccion,
      p_cuit: '20304050608',
      p_condicion_iva: 'Monotributo',
    });
    await motoAuth.client.rpc('registrar_motociclista', {
      p_nombre: 'Moto E2E F17',
      p_telefono: '+54 3757 481702',
      p_dni_numero: '34555666',
      p_dni_foto_path: `${motoAuth.id}/dni.png`,
      p_cvu_cbu: '0000003100000000000017',
    });

    // Insertar un envío cerrado del mes pasado por $5.000 para probar «Pagar mi cuenta»
    const { data: igu } = await admin.from('ciudades').select('id').eq('codigo', 'IGU').single();
    const hoy = new Date();
    const mesPasado = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 1, 15, 15, 0, 0));
    const { data: envCerr } = await admin
      .from('envios')
      .insert({
        ciudad_id: igu!.id,
        cliente_id: comAuth.id,
        motociclista_id: motoAuth.id,
        tipo_cliente: 'comercio',
        modalidad_pago: 'cuenta_corriente',
        estado: 'entregado',
        origen_direccion: ORIGEN.direccion,
        destino_direccion: DESTINO.direccion,
        distancia_m: 1500,
        duracion_seg: 300,
        descripcion_paquete: 'Pedido mes cerrado F17',
        destinatario_nombre: 'Cliente F17',
        destinatario_telefono: '3757401111',
        precio_base_centavos: 500000,
        recargo_centavos: 0,
        precio_centavos: 500000,
        comision_centavos: 75000,
        ganancia_motociclista_centavos: 425000,
        cargo_cancelacion_centavos: 100000,
        en_franja_critica: false,
        buscando_desde: mesPasado.toISOString(),
        finalizado_en: mesPasado.toISOString(),
      })
      .select('id')
      .single();
    await admin.rpc('liquidar_envio', { p_envio_id: envCerr!.id });

    // 1. Comercio en 390×844: cuenta pausada por defecto (P-03) -> paga envío por MP en sandbox
    const ctxCom = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pageCom = await ctxCom.newPage();
    const hCom = vigilarHidratacion(pageCom);
    await mockOsmTiles(pageCom);

    try {
      await loginWithMailpitOtp(pageCom, emailCom);
      await expect(pageCom).toHaveURL(/\/cliente$/);
      await expect(pageCom.getByText('Cuenta corriente')).toBeVisible();
      await expect(pageCom.getByText('Pausada')).toBeVisible();

      await pageCom.getByRole('button', { name: 'Pedir moto' }).click();
      await pageCom.locator('#input-origen').fill('Av. Victoria');
      await pageCom
        .getByRole('listbox', { name: 'Sugerencias de origen' })
        .getByRole('button', { name: /Av\. Victoria Aguirre 100/i })
        .click();
      await pageCom.locator('#input-destino').fill('Av. Tres');
      await pageCom
        .getByRole('listbox', { name: 'Sugerencias de destino' })
        .getByRole('button', { name: /Av\. Tres Fronteras 550/i })
        .click();
      await pageCom.locator('#input-descripcion').fill('Torta F17');
      await pageCom.locator('#input-destinatario-nombre').fill('Ana F17');
      await pageCom.locator('#input-destinatario-telefono').fill('3757401234');
      await pageCom.getByRole('button', { name: 'Ver precio' }).click();

      await expect(pageCom.getByText('Tu cuenta corriente está pausada')).toBeVisible();
      await expect(pageCom.getByRole('button', { name: 'Pagar y pedir moto' })).toBeVisible();
      await pageCom.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac002-confirmar-pausada-390.png'),
        fullPage: true,
      });

      await pageCom.getByRole('button', { name: 'Pagar y pedir moto' }).click();
      await expect(pageCom).toHaveURL(/\/pago\/sandbox-local\?envioId=/);
      await pageCom.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac002-pago-por-envio-390.png'),
        fullPage: true,
      });
      await pageCom.getByRole('button', { name: 'Aprobar pago' }).click();
      await expect(pageCom).toHaveURL(/\/cliente\/envios\/[0-9a-f-]+/);
      await expect(pageCom.getByRole('heading', { name: 'Buscando moto cerca…' })).toBeVisible();

      // 2. Comercio en /cliente/gasto: «Pagar mi cuenta» con Mercado Pago sandbox
      await pageCom.goto('/cliente/gasto');
      await expect(pageCom.getByRole('heading', { name: 'Pagar mi cuenta' })).toBeVisible();
      await pageCom.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac003-pagar-cuenta-390.png'),
        fullPage: true,
      });
      await pageCom.getByRole('button', { name: 'Pagar mi cuenta' }).click();
      await expect(pageCom).toHaveURL(/\/pago\/sandbox-local\?pagoCcId=/);
      await pageCom.getByRole('button', { name: 'Aprobar pago' }).click();
      await expect(pageCom).toHaveURL(/\/cliente\/gasto\?pago=retorno&pagoCcId=/);
      await expect(pageCom.getByText(/Pago acreditado/i)).toBeVisible();

      // REV-F17-01: verificar conciliación SSR al volver de MP antes de que llegue el webhook
      // (pagoCc en 'pendiente' con mp_order_id stub aprobado; no debe lanzar error de revalidatePath).
      const { data: envSsr } = await admin
        .from('envios')
        .insert({
          ciudad_id: igu!.id,
          cliente_id: comAuth.id,
          motociclista_id: motoAuth.id,
          tipo_cliente: 'comercio',
          modalidad_pago: 'cuenta_corriente',
          estado: 'entregado',
          origen_direccion: ORIGEN.direccion,
          destino_direccion: DESTINO.direccion,
          distancia_m: 1000,
          duracion_seg: 200,
          descripcion_paquete: 'Envío SSR conciliación F17',
          destinatario_nombre: 'Cliente SSR',
          destinatario_telefono: '3757401199',
          precio_base_centavos: 150000,
          recargo_centavos: 0,
          precio_centavos: 150000,
          comision_centavos: 22500,
          ganancia_motociclista_centavos: 127500,
          cargo_cancelacion_centavos: 100000,
          en_franja_critica: false,
          buscando_desde: new Date().toISOString(),
          finalizado_en: new Date().toISOString(),
        })
        .select('id')
        .single();
      await admin.rpc('liquidar_envio', { p_envio_id: envSsr!.id });
      const { data: intSsr } = await comAuth.client.rpc('crear_intento_pago_cuenta_corriente', {
        p_monto_centavos: 150000,
      });
      const pagoSsrId = intSsr.data.pago_cc_id as string;
      await admin
        .from('pagos_cuenta_corriente')
        .update({
          mp_order_id: `stub_pay__cc_${pagoSsrId}__approved__150000__ssr${Date.now()}`,
        })
        .eq('id', pagoSsrId);
      await pageCom.goto(`/cliente/gasto?pago=retorno&pagoCcId=${pagoSsrId}`);
      await expect(pageCom.getByText(/Pago acreditado/i)).toBeVisible();
      expect(hCom).toEqual([]);
    } finally {
      await ctxCom.close();
    }

    // 3. Admin en 1280×800: /admin/liquidaciones?tab=comercios (tope, habilitar, pausar, filtro)
    const ctxAdmin = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageAdmin = await ctxAdmin.newPage();
    const hAdmin = vigilarHidratacion(pageAdmin);
    await mockOsmTiles(pageAdmin);

    try {
      await loginWithMailpitOtp(pageAdmin, emailAdmin);
      await pageAdmin.goto('/admin/liquidaciones?tab=comercios');
      await expect(
        pageAdmin.getByRole('heading', { name: /Estado, topes y habilitación/i })
      ).toBeVisible();
      await expect(pageAdmin.getByText('Panadería F17').first()).toBeVisible();

      const cardCom = pageAdmin.locator(`[data-comercio-id="${comAuth.id}"]`);
      await expect(cardCom).toBeVisible();

      await cardCom.locator(`#cc-tope-${comAuth.id}`).fill('25000');
      await cardCom.locator(`#cc-motivo-${comAuth.id}`).fill('Habilitación E2E F17');
      await cardCom.getByRole('button', { name: 'Guardar tope' }).click();
      await expect(pageAdmin.getByText(/Tope de Panadería F17 actualizado/i)).toBeVisible();

      await cardCom.locator(`#cc-motivo-${comAuth.id}`).fill('Habilitación E2E F17');
      await cardCom.getByRole('button', { name: 'Habilitar' }).click();
      await expect(pageAdmin.getByText(/Cuenta corriente de Panadería F17: Habilitada/i)).toBeVisible();
      await expect(cardCom.getByText('Habilitada', { exact: true })).toBeVisible();
      await expect(cardCom.getByRole('button', { name: 'Pausar' })).toBeVisible();

      await pageAdmin.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac006-admin-cuentas-1280.png'),
        fullPage: true,
      });

      await pageAdmin.goto('/admin/configuracion');
      await expect(
        pageAdmin.getByRole('heading', { name: 'Cuenta corriente de comercios' })
      ).toBeVisible();
      expect(hAdmin).toEqual([]);
    } finally {
      await ctxAdmin.close();
    }
  });
});
