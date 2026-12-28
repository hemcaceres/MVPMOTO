import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expectSinErroresDeHidratacion, vigilarHidratacion } from './hidratacion';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'specs/F-20/artifacts');
const TEST_PASSWORD = 'TestPassword123!';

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
          // Mailpit recibió el mail fallback (sin código) porque Kong devolvió 404 en /email/magic_link.html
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
      // Ignore external font/tile hiccups if any; keep all app errors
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

async function crearEnvio(
  admin: SupabaseClient,
  opts: {
    ciudadId: string;
    clienteId: string;
    tipoCliente: 'particular' | 'comercio';
    motociclistaId: string | null;
    estado: 'buscando' | 'aceptado' | 'entregado';
    finalizadoEn?: string | null;
    descripcion?: string;
  }
) {
  const { data, error } = await admin
    .from('envios')
    .insert({
      ciudad_id: opts.ciudadId,
      cliente_id: opts.clienteId,
      tipo_cliente: opts.tipoCliente,
      modalidad_pago: opts.tipoCliente === 'comercio' ? 'cuenta_corriente' : 'mercado_pago',
      motociclista_id: opts.motociclistaId,
      estado: opts.estado,
      origen_direccion: 'Av. Victoria Aguirre 100',
      origen_punto: 'POINT(-54.5735 -25.5991)',
      destino_direccion: 'Av. Tres Fronteras 550',
      destino_punto: 'POINT(-54.5810 -25.6020)',
      distancia_m: 1200,
      duracion_seg: 240,
      ruta_geojson: {
        type: 'LineString',
        coordinates: [
          [-54.5735, -25.5991],
          [-54.581, -25.602],
        ],
      },
      descripcion_paquete: opts.descripcion ?? 'Paquete E2E F-20',
      destinatario_nombre: 'Destinatario F20',
      destinatario_telefono: '3757400200',
      precio_base_centavos: 300000,
      recargo_centavos: 0,
      precio_centavos: 300000,
      comision_centavos: 45000,
      ganancia_motociclista_centavos: 255000,
      cargo_cancelacion_centavos: 100000,
      en_franja_critica: false,
      buscando_desde: new Date().toISOString(),
      aceptado_en: new Date().toISOString(),
      finalizado_en:
        opts.finalizadoEn ?? (opts.estado === 'entregado' ? new Date().toISOString() : null),
    })
    .select('id')
    .single();
  if (error || !data) throw new Error(`crearEnvio falló: ${error?.message}`);
  return { id: data.id as string };
}

test.describe('F-20 E2E: Puntuación y ranking de motociclistas', () => {
  test('AC-001, AC-003, AC-004 y AC-005 en navegador real', async ({ browser }) => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const admin = getAdminClient();
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const emailAdmin = `e2e-f20-admin-${suffix}@motoenvios.test`;
    const emailCli1 = `e2e-f20-cli1-${suffix}@motoenvios.test`;
    const emailCli2 = `e2e-f20-cli2-${suffix}@motoenvios.test`;
    const emailCom1 = `e2e-f20-com1-${suffix}@motoenvios.test`;

    const adm = await crearUsuarioAutenticado(admin, emailAdmin);
    await admin.from('perfiles').insert({ id: adm.id, rol: 'admin', nombre: 'Admin E2E F20' });

    const cli1 = await crearUsuarioAutenticado(admin, emailCli1);
    await admin.from('perfiles').insert({
      id: cli1.id,
      rol: 'particular',
      nombre: 'Laura Martínez',
      telefono: '3757400001',
    });

    const cli2 = await crearUsuarioAutenticado(admin, emailCli2);
    await admin.from('perfiles').insert({
      id: cli2.id,
      rol: 'particular',
      nombre: 'Martín Gómez',
      telefono: '3757400002',
    });

    const com1 = await crearUsuarioAutenticado(admin, emailCom1);
    await admin.from('perfiles').insert({
      id: com1.id,
      rol: 'comercio',
      nombre: 'Comercio E2E F20',
      telefono: '3757400003',
    });
    await admin.from('comercios').insert({
      perfil_id: com1.id,
      nombre_comercio: 'Farmacia F20',
      direccion: 'Av. Brasil 100',
      cuit: '20123456720',
      condicion_iva: 'Monotributo',
    });

    const crearMoto = async (prefix: string, nombre: string) => {
      const email = `e2e-f20-${prefix}-${suffix}@motoenvios.test`;
      const u = await crearUsuarioAutenticado(admin, email);
      await admin.from('perfiles').insert({
        id: u.id,
        rol: 'motociclista',
        nombre,
        telefono: '3757400099',
      });
      await admin.from('motociclistas').insert({
        perfil_id: u.id,
        disponible: true,
        datos_privados_completos: true,
      });
      return { ...u, email };
    };

    const motoA = await crearMoto('motoa', 'Carlos Pérez');
    const motoB = await crearMoto('motob', 'Ana López');
    const motoC = await crearMoto('motoc', 'Luis Díaz');
    const motoD = await crearMoto('motod', 'Marta Silva');

    const { data: igu } = await admin
      .from('ciudades')
      .select('id, nombre, zona_servicio')
      .eq('codigo', 'IGU')
      .single();
    if (!igu) throw new Error('No se encontró la ciudad IGU');

    const letras = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const randCode =
      'E' + letras[Math.floor(Math.random() * 26)] + letras[Math.floor(Math.random() * 26)];
    const city2Nombre = 'Posadas';
    const { data: city2, error: city2Err } = await admin
      .from('ciudades')
      .insert({
        codigo: randCode,
        nombre: city2Nombre,
        provincia: 'Misiones',
        zona_servicio: igu.zona_servicio,
        centro_lat: -27.3621,
        centro_lng: -55.9008,
        activa: true,
        tarifa_por_km_centavos: 100000,
        precio_minimo_centavos: 200000,
        porcentaje_comision: 15,
        recargo_franja_centavos: 50000,
        cargo_cancelacion_centavos: 100000,
      })
      .select('id')
      .single();
    if (city2Err || !city2) throw new Error(`city2 insert falló: ${city2Err?.message}`);

    try {
      // Seed motoB: 4 puntuaciones -> «Nuevo»
      for (const estrellas of [5, 5, 4, 4]) {
        const env = await crearEnvio(admin, {
          ciudadId: igu.id,
          clienteId: cli1.id,
          tipoCliente: 'particular',
          motociclistaId: motoB.id,
          estado: 'entregado',
        });
        const { error } = await cli1.client.rpc('calificar_envio', {
          p_envio_id: env.id,
          p_estrellas: estrellas,
        });
        if (error) throw error;
      }

      // Seed motoC: 6 puntuaciones (5,5,4,4,5,3) -> «4,3 ★ · 6»
      const notasC = [5, 5, 4, 4, 5, 3];
      let envioOfensivoId = '';
      for (let i = 0; i < notasC.length; i += 1) {
        const env = await crearEnvio(admin, {
          ciudadId: igu.id,
          clienteId: cli2.id,
          tipoCliente: 'particular',
          motociclistaId: motoC.id,
          estado: 'entregado',
        });
        const { error } = await cli2.client.rpc('calificar_envio', {
          p_envio_id: env.id,
          p_estrellas: notasC[i],
          p_comentario:
            i === 0
              ? 'Excelente entrega, muy puntual'
              : i === 5
                ? 'Comentario ofensivo de prueba'
                : undefined,
          p_motivos: notasC[i] <= 3 ? ['otro'] : [],
        });
        if (error) throw error;
        if (i === 5) envioOfensivoId = env.id;
      }

      // Seed motoD en segunda ciudad con 3 puntuaciones -> «Nuevo»
      for (const estrellas of [5, 4, 5]) {
        const env = await crearEnvio(admin, {
          ciudadId: city2.id,
          clienteId: com1.id,
          tipoCliente: 'comercio',
          motociclistaId: motoD.id,
          estado: 'entregado',
        });
        const { error } = await com1.client.rpc('calificar_envio', {
          p_envio_id: env.id,
          p_estrellas: estrellas,
        });
        if (error) throw error;
      }

      // Envíos para AC-001 y AC-003
      const envAC001 = await crearEnvio(admin, {
        ciudadId: igu.id,
        clienteId: cli1.id,
        tipoCliente: 'particular',
        motociclistaId: motoA.id,
        estado: 'entregado',
        descripcion: 'Caja libros AC-001',
      });
      const envMotoB = await crearEnvio(admin, {
        ciudadId: igu.id,
        clienteId: cli1.id,
        tipoCliente: 'particular',
        motociclistaId: motoB.id,
        estado: 'aceptado',
        descripcion: 'Paquete motoB Nuevo',
      });
      const envMotoC = await crearEnvio(admin, {
        ciudadId: igu.id,
        clienteId: cli1.id,
        tipoCliente: 'particular',
        motociclistaId: motoC.id,
        estado: 'aceptado',
        descripcion: 'Paquete motoC 4,3',
      });
      const envBuscandoRealtime = await crearEnvio(admin, {
        ciudadId: igu.id,
        clienteId: cli1.id,
        tipoCliente: 'particular',
        motociclistaId: null,
        estado: 'buscando',
        descripcion: 'Paquete buscando -> aceptado Realtime F-20',
      });

      // --- Sin sesión: /ranking redirige a /ingresar ---
      const ctxAnon = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const pageAnon = await ctxAnon.newPage();
      const saludAnon = vigilarSalud(pageAnon);
      await pageAnon.goto('/ranking');
      await pageAnon.waitForURL((u) => u.pathname.startsWith('/ingresar'));
      await expect(pageAnon.getByLabel('Email')).toBeVisible();
      saludAnon.verificar();
      await ctxAnon.close();

      // --- AC-001, AC-003 y AC-004 (Particular, 390×844) ---
      const ctxCli = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const pageCli = await ctxCli.newPage();
      await mockOsmTiles(pageCli);
      const saludCli = vigilarSalud(pageCli);
      await loginWithMailpitOtp(pageCli, emailCli1, admin);

      // AC-001: puntuar envío entregado con 4 estrellas y comentario
      await pageCli.goto(`/cliente/envios/${envAC001.id}`);
      await expect(pageCli.getByText('¿Cómo te fue con Carlos Pérez?')).toBeVisible();
      await pageCli.getByRole('radio', { name: '4 estrellas' }).click();
      await pageCli.getByLabel('Comentario (opcional)').fill('Muy atento y llegó rápido.');
      await pageCli.getByRole('button', { name: 'Enviar puntuación' }).click();
      await expect(pageCli.getByText('¡Gracias por puntuar!')).toBeVisible();
      await pageCli.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac001-puntuar-390.png'),
        fullPage: true,
      });

      // Recargar y verificar persistencia
      await pageCli.reload();
      await expect(pageCli.getByText('Editá tu puntuación para Carlos Pérez')).toBeVisible();
      await expect(pageCli.getByLabel('Comentario (opcional)')).toHaveValue(
        'Muy atento y llegó rápido.'
      );
      await expect(pageCli.getByRole('radio', { name: '4 estrellas' })).toHaveAttribute(
        'aria-checked',
        'true'
      );

      // Editar puntuación y verificar reemplazo (una sola fila en DB)
      await pageCli.getByRole('radio', { name: '5 estrellas' }).click();
      await pageCli.getByLabel('Comentario (opcional)').fill('Excelente, editado a 5 estrellas.');
      await pageCli.getByRole('button', { name: 'Guardar cambios' }).click();
      await expect(pageCli.getByText('¡Gracias por puntuar!')).toBeVisible();

      const { data: califsAC001 } = await admin
        .from('calificaciones')
        .select('id, estrellas, comentario')
        .eq('envio_id', envAC001.id);
      expect(califsAC001?.length).toBe(1);
      expect(califsAC001?.[0].estrellas).toBe(5);
      expect(califsAC001?.[0].comentario).toBe('Excelente, editado a 5 estrellas.');

      // AC-003: Condición A (4 puntuaciones -> «Nuevo»)
      await pageCli.goto(`/cliente/envios/${envMotoB.id}`);
      await expect(pageCli.getByText('Ana López va para el origen')).toBeVisible();
      await expect(pageCli.getByText('Nuevo', { exact: true })).toBeVisible();

      // AC-003: Condición B (6 puntuaciones 5,5,4,4,5,3 -> «4,3 ★ · 6»)
      await pageCli.goto(`/cliente/envios/${envMotoC.id}`);
      await expect(pageCli.getByText('Luis Díaz va para el origen')).toBeVisible();
      await expect(pageCli.getByText('4,3 ★ · 6')).toBeVisible();
      await pageCli.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac003-cliente-ve-promedio-390.png'),
        fullPage: true,
      });

      // AC-003 (REV-F20-01): cambio en vivo buscando -> aceptado sin recargar
      // Liberar a motoC del envío activo previo (uq_envios_motociclista_activo)
      await admin
        .from('envios')
        .update({ estado: 'entregado', finalizado_en: new Date().toISOString() })
        .eq('id', envMotoC.id);
      await pageCli.goto(`/cliente/envios/${envBuscandoRealtime.id}`);
      await expect(pageCli.getByText('Buscando moto cerca…')).toBeVisible();
      const { error: acceptErr } = await admin
        .from('envios')
        .update({
          estado: 'aceptado',
          motociclista_id: motoC.id,
          aceptado_en: new Date().toISOString(),
        })
        .eq('id', envBuscandoRealtime.id);
      if (acceptErr) throw acceptErr;
      await expect(pageCli.getByText('Luis Díaz va para el origen')).toBeVisible({
        timeout: 15_000,
      });
      await expect(pageCli.getByText('4,3 ★ · 6')).toBeVisible({ timeout: 10_000 });

      // AC-004: Ranking vista Particular (vía /ranking)
      await pageCli.goto('/ranking');
      await pageCli.waitForURL((u) => u.pathname === '/cliente/ranking');
      await expect(pageCli.getByRole('heading', { name: 'Ranking', exact: true })).toBeVisible();
      await expect(pageCli.locator('#ranking-ciudad-select')).toBeVisible();
      // IGU primero
      await pageCli.locator('#ranking-ciudad-select').selectOption(igu.id);
      await expect(pageCli.getByText('Luis D.')).toBeVisible();
      await expect(pageCli.getByText('4,3 ★ · 6')).toBeVisible();
      await expect(pageCli.getByText('Ana L.')).toBeVisible();
      // Expandir comentarios de Luis D. y comprobar anonimato
      await pageCli.getByRole('button', { name: /Comentarios \(2\)/ }).click();
      await expect(pageCli.getByText('Excelente entrega, muy puntual')).toBeVisible();
      await expect(pageCli.getByText('Comentario ofensivo de prueba')).toBeVisible();
      const bodyCliente = await pageCli.locator('body').innerText();
      expect(bodyCliente).not.toContain('Martín Gómez');
      expect(bodyCliente).not.toContain('Laura Martínez');
      expect(bodyCliente).not.toContain(envioOfensivoId);
      await pageCli.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac004-ranking-cliente-390.png'),
        fullPage: true,
      });

      // Verificar segunda ciudad con motociclista «Nuevo» (3 puntuaciones)
      await pageCli.locator('#ranking-ciudad-select').selectOption(city2.id);
      await expect(pageCli.getByText('Marta S.')).toBeVisible();
      await expect(pageCli.getByText('3 puntuaciones')).toBeVisible();

      saludCli.verificar();
      await ctxCli.close();

      // --- AC-004 (Comercio, 390×844) ---
      const ctxCom = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const pageCom = await ctxCom.newPage();
      const saludCom = vigilarSalud(pageCom);
      await loginWithMailpitOtp(pageCom, emailCom1, admin);
      await pageCom.goto('/ranking');
      await pageCom.waitForURL((u) => u.pathname === '/cliente/ranking');
      await pageCom.locator('#ranking-ciudad-select').selectOption(igu.id);
      await expect(pageCom.getByText('Luis D.')).toBeVisible();
      await expect(pageCom.getByText('4,3 ★ · 6')).toBeVisible();
      saludCom.verificar();
      await ctxCom.close();

      // --- AC-004 (Motociclista, 390×844) ---
      const ctxMoto = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const pageMoto = await ctxMoto.newPage();
      const saludMoto = vigilarSalud(pageMoto);
      await loginWithMailpitOtp(pageMoto, motoC.email, admin);
      await pageMoto.goto('/ranking');
      await pageMoto.waitForURL((u) => u.pathname === '/motociclista/ranking');
      await expect(pageMoto.getByText('Puesto #1 de 1')).toBeVisible();
      await pageMoto.locator('#ranking-ciudad-select').selectOption(igu.id);
      await expect(pageMoto.getByText('Luis D.')).toBeVisible();
      const bodyMoto = await pageMoto.locator('body').innerText();
      expect(bodyMoto).not.toContain('Martín Gómez');
      expect(bodyMoto).not.toContain(envioOfensivoId);
      await pageMoto.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac004-ranking-motociclista-390.png'),
        fullPage: true,
      });
      saludMoto.verificar();
      await ctxMoto.close();

      // --- AC-005 (Admin, 1280×800) ---
      const ctxAdm = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const pageAdm = await ctxAdm.newPage();
      const saludAdm = vigilarSalud(pageAdm);
      await loginWithMailpitOtp(pageAdm, emailAdmin, admin);
      await pageAdm.goto('/ranking');
      await pageAdm.waitForURL((u) => u.pathname === '/admin/ranking');
      await expect(
        pageAdm.getByRole('heading', { name: 'Ranking y calificaciones' })
      ).toBeVisible();
      await pageAdm.locator('#admin-ranking-ciudad').selectOption(igu.id);
      const luisCard = pageAdm.locator('li', { hasText: 'Luis D.' }).first();
      await luisCard.getByRole('button', { name: /Ver detalle/ }).click();
      await expect(luisCard.getByText('Martín Gómez').first()).toBeVisible();
      await expect(luisCard.getByText('Comentario ofensivo de prueba')).toBeVisible();

      const itemOfensivo = luisCard.locator('li', { hasText: 'Comentario ofensivo de prueba' });
      await itemOfensivo.getByRole('button', { name: 'Ocultar comentario' }).click();
      await expect(itemOfensivo.getByText('Comentario oculto')).toBeVisible();
      await pageAdm.screenshot({
        path: path.join(ARTIFACTS_DIR, 'ac005-ranking-admin.png'),
        fullPage: true,
      });
      saludAdm.verificar();
      await ctxAdm.close();

      // Confirmar que tras ocultar, el comentario ya no se ve en ranking público pero se mantiene 4,3 ★ · 6
      const ctxCli2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const pageCli2 = await ctxCli2.newPage();
      const saludCli2 = vigilarSalud(pageCli2);
      await loginWithMailpitOtp(pageCli2, emailCli1, admin);
      await pageCli2.goto('/cliente/ranking');
      await pageCli2.locator('#ranking-ciudad-select').selectOption(igu.id);
      await expect(pageCli2.getByText('4,3 ★ · 6')).toBeVisible();
      await pageCli2
        .locator('li', { hasText: 'Luis D.' })
        .first()
        .getByRole('button', { name: /Comentarios \(1\)/ })
        .click();
      await expect(pageCli2.getByText('Excelente entrega, muy puntual')).toBeVisible();
      await expect(pageCli2.getByText('Comentario ofensivo de prueba')).toHaveCount(0);
      saludCli2.verificar();
      await ctxCli2.close();
    } finally {
      await admin.from('ciudades').delete().eq('id', city2.id);
    }
  });
});
