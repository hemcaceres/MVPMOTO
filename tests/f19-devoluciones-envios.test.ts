import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { construirStubPaymentId } from "../integrations/mercadopago";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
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
process.env.APP_ENV = process.env.APP_ENV || "local";
process.env.MP_MODE = process.env.MP_MODE || "stub";
process.env.MP_ALLOW_STUB = process.env.MP_ALLOW_STUB || "true";
process.env.MP_WEBHOOK_SECRET =
  process.env.MP_WEBHOOK_SECRET || "ci-mp-webhook-secret";
process.env.WEBPUSH_MODE = process.env.WEBPUSH_MODE || "stub";
process.env.WEBPUSH_ALLOW_STUB = process.env.WEBPUSH_ALLOW_STUB || "true";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const pubKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
assert.ok(
  url && pubKey && svcKey,
  "Faltan variables de Supabase en .env.local",
);

const adminSvc = createClient(url, svcKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const ORIGEN = { direccion: "Av. Victoria Aguirre 100, Puerto Iguazú" };
const DESTINO = { direccion: "Av. Tres Fronteras 550, Puerto Iguazú" };

async function signInAs(
  email: string,
  password: string,
): Promise<SupabaseClient> {
  const c = createClient(url, pubKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await c.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return c;
}

async function mkUser(email: string, password: string) {
  const { data, error } = await adminSvc.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.ifError(error);
  return { id: data.user!.id, client: await signInAs(email, password) };
}

let iguId = "";
let clienteId = "";

/** Envío suelto pagado con Mercado Pago, con su pago aprobado. */
async function envioPagado(
  estado: string,
  mpPaymentId: string,
  mpOrderId?: string,
) {
  const { data: env, error } = await adminSvc
    .from("envios")
    .insert({
      ciudad_id: iguId,
      cliente_id: clienteId,
      tipo_cliente: "particular",
      modalidad_pago: "mercado_pago",
      estado,
      origen_direccion: ORIGEN.direccion,
      destino_direccion: DESTINO.direccion,
      distancia_m: 1000,
      duracion_seg: 200,
      descripcion_paquete: "Envío F-19",
      destinatario_nombre: "D19",
      destinatario_telefono: "3757400190",
      precio_base_centavos: 300000,
      recargo_centavos: 0,
      precio_centavos: 300000,
      comision_centavos: 45000,
      ganancia_motociclista_centavos: 255000,
      cargo_cancelacion_centavos: 100000,
      en_franja_critica: false,
      buscando_desde: new Date().toISOString(),
    })
    .select("id")
    .single();
  assert.ifError(error);
  const { data: pago, error: pErr } = await adminSvc
    .from("pagos")
    .insert({
      envio_id: env!.id,
      mp_payment_id: mpPaymentId,
      estado: "approved",
      estado_detalle: "accredited",
      monto_centavos: 300000,
      payload_resumen: mpOrderId ? { mp_order_id: mpOrderId } : null,
    })
    .select("id")
    .single();
  assert.ifError(pErr);
  return { envioId: env!.id as string, pagoId: pago!.id as string };
}

async function aviso(
  envioId: string,
  mpPaymentId: string,
  estado: string,
  devuelto: number,
  contracargo = false,
) {
  const { data, error } = await adminSvc.rpc("procesar_pago_mercadopago", {
    p_envio_id: envioId,
    p_mp_payment_id: mpPaymentId,
    p_mp_preference_id: "",
    p_estado: estado,
    p_estado_detalle: estado,
    p_monto_centavos: 300000,
    p_moneda: "ARS",
    p_monto_devuelto_centavos: devuelto,
    p_contracargo: contracargo,
  });
  assert.ifError(error);
  assert.equal(data.ok, true, JSON.stringify(data));
  return data.data as Record<string, unknown>;
}

async function avisosDe(envioId: string, destinatario: string) {
  const { data, error } = await adminSvc
    .from("tareas_salientes")
    .select("payload")
    .eq("tipo", "aviso_cuenta_corriente")
    .eq("envio_id", envioId)
    .eq("destinatario_id", destinatario);
  assert.ifError(error);
  return data ?? [];
}

async function pagoDe(pagoId: string) {
  const { data, error } = await adminSvc
    .from("pagos")
    .select("monto_devuelto_externo_centavos, contracargo_en, revisado_mp_en")
    .eq("id", pagoId)
    .single();
  assert.ifError(error);
  return data!;
}

async function run() {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const password = "TestPassword123!";

  const adminUser = await mkUser(
    `f19-admin-${suffix}@motoenvios.test`,
    password,
  );
  await adminSvc
    .from("perfiles")
    .insert({ id: adminUser.id, rol: "admin", nombre: "Admin F19" });

  const part = await mkUser(`f19-part-${suffix}@motoenvios.test`, password);
  const { data: reg, error: regErr } = await part.client.rpc(
    "registrar_particular",
    {
      p_nombre: "Particular F19",
      p_telefono: "3757400019",
    },
  );
  assert.ifError(regErr);
  assert.equal(reg.ok, true);
  clienteId = part.id;
  iguId = (
    await adminSvc.from("ciudades").select("id").eq("codigo", "IGU").single()
  ).data!.id;

  console.log("1. AC-001: envío entregado devuelto entero, aviso repetido...");
  const e1 = await envioPagado("entregado", `f19-p1-${suffix}`);
  const a1 = await aviso(e1.envioId, `f19-p1-${suffix}`, "refunded", 300000);
  assert.equal(a1.resultado, "devuelto");
  assert.equal(a1.estado_envio, "entregado");
  const a1b = await aviso(e1.envioId, `f19-p1-${suffix}`, "refunded", 300000);
  assert.equal(a1b.resultado, "devolucion_ya_registrada");
  assert.equal(a1b.idempotente, true);
  assert.equal(
    (await pagoDe(e1.pagoId)).monto_devuelto_externo_centavos,
    300000,
  );
  const env1 = (
    await adminSvc.from("envios").select("estado").eq("id", e1.envioId).single()
  ).data!;
  assert.equal(env1.estado, "entregado", "el envío sigue entregado");
  assert.equal(
    (await avisosDe(e1.envioId, part.id)).length,
    1,
    "un aviso al cliente",
  );
  const avAdmin1 = await avisosDe(e1.envioId, adminUser.id);
  assert.equal(avAdmin1.length, 1, "un aviso al Admin");
  const cuerpoAdmin = String(
    (avAdmin1[0].payload as Record<string, unknown>).cuerpo ?? "",
  );
  assert.ok(
    cuerpoAdmin.includes("al motociclista se le paga como siempre"),
    cuerpoAdmin,
  );
  assert.ok(/ME-IGU-[0-9A-F]{8}/.test(cuerpoAdmin), cuerpoAdmin);

  console.log("2. AC-002 A: devoluciones parciales sucesivas...");
  const e2 = await envioPagado("aceptado", `f19-p2-${suffix}`);
  assert.equal(
    (await aviso(e2.envioId, `f19-p2-${suffix}`, "approved", 100000)).resultado,
    "devuelto",
  );
  assert.equal(
    (await aviso(e2.envioId, `f19-p2-${suffix}`, "approved", 100000)).resultado,
    "devolucion_ya_registrada",
  );
  assert.equal(
    (await aviso(e2.envioId, `f19-p2-${suffix}`, "approved", 150000)).resultado,
    "devuelto",
  );
  assert.equal(
    (await pagoDe(e2.pagoId)).monto_devuelto_externo_centavos,
    150000,
  );
  assert.equal((await avisosDe(e2.envioId, adminUser.id)).length, 2);
  const env2 = (
    await adminSvc.from("envios").select("estado").eq("id", e2.envioId).single()
  ).data!;
  assert.equal(env2.estado, "aceptado");

  console.log(
    "3. AC-002 B: la devolución que hizo la app no se cuenta dos veces...",
  );
  const e3 = await envioPagado("cancelado", `f19-p3-${suffix}`);
  const { error: rErr } = await adminSvc.from("reembolsos").insert({
    envio_id: e3.envioId,
    pago_id: e3.pagoId,
    motivo: "cancelacion_buscando",
    monto_centavos: 300000,
    estado: "aprobado",
    idempotency_key: `reembolso:${e3.pagoId}:cancelacion_buscando`,
  });
  assert.ifError(rErr);
  const a3 = await aviso(e3.envioId, `f19-p3-${suffix}`, "refunded", 300000);
  assert.equal(a3.resultado, "devolucion_ya_registrada");
  assert.equal((await pagoDe(e3.pagoId)).monto_devuelto_externo_centavos, 0);
  assert.equal(
    (await avisosDe(e3.envioId, adminUser.id)).length,
    0,
    "sin aviso al Admin",
  );

  console.log("4. AC-003: envío «Buscando» con contracargo se cancela solo...");
  const e4 = await envioPagado("buscando", `f19-p4-${suffix}`);
  const a4 = await aviso(
    e4.envioId,
    `f19-p4-${suffix}`,
    "charged_back",
    0,
    true,
  );
  assert.equal(a4.resultado, "contracargo");
  assert.equal(a4.estado_envio, "cancelado");
  const env4 = (
    await adminSvc.from("envios").select("estado").eq("id", e4.envioId).single()
  ).data!;
  assert.equal(env4.estado, "cancelado");
  const { data: ev4 } = await adminSvc
    .from("envio_eventos")
    .select("motivo")
    .eq("envio_id", e4.envioId)
    .eq("estado_nuevo", "cancelado");
  assert.ok(
    String(ev4?.[0]?.motivo ?? "").startsWith("Cancelado automáticamente"),
    JSON.stringify(ev4),
  );
  const { count: reemb4 } = await adminSvc
    .from("reembolsos")
    .select("id", { count: "exact", head: true })
    .eq("envio_id", e4.envioId);
  assert.equal(reemb4, 0, "no se intenta otra devolución");
  const p4 = await pagoDe(e4.pagoId);
  assert.equal(p4.monto_devuelto_externo_centavos, 300000);
  assert.ok(p4.contracargo_en);
  assert.equal(
    (await aviso(e4.envioId, `f19-p4-${suffix}`, "charged_back", 0, true))
      .resultado,
    "devolucion_ya_registrada",
  );
  const avCli4 = await avisosDe(e4.envioId, part.id);
  assert.equal(avCli4.length, 1);
  assert.ok(
    String(
      (avCli4[0].payload as Record<string, unknown>).cuerpo ?? "",
    ).includes("Cancelamos el envío"),
    JSON.stringify(avCli4),
  );

  console.log(
    "5. Devolución total de un envío «Buscando» también lo cancela...",
  );
  const e5 = await envioPagado("buscando", `f19-p5-${suffix}`);
  const a5 = await aviso(e5.envioId, `f19-p5-${suffix}`, "refunded", 300000);
  assert.equal(a5.estado_envio, "cancelado");

  console.log("6. AC-004: la revisión diaria registra un aviso perdido...");
  process.env.MP_MODE = "stub";
  const { revisarPagosRecientesMp } = await import("../modules/pagos/revision");
  // En stub el id de la Order trae el estado: la Order de este pago ya figura devuelta.
  const e6 = await envioPagado("entregado", `f19-p6-${suffix}`);
  const stubId = construirStubPaymentId({
    envioId: e6.envioId,
    estado: "refunded",
    montoCentavos: 300000,
    nonce: suffix,
  });
  const { error: upErr } = await adminSvc
    .from("pagos")
    .update({
      mp_payment_id: stubId,
      mp_order_id: stubId,
      payload_resumen: { mp_order_id: stubId },
    })
    .eq("id", e6.pagoId);
  assert.ifError(upErr);
  const resumen1 = await revisarPagosRecientesMp({ presupuestoMs: 120_000 });
  assert.ok(resumen1.registrados >= 1, JSON.stringify(resumen1));
  const p6 = await pagoDe(e6.pagoId);
  assert.equal(p6.monto_devuelto_externo_centavos, 300000);
  assert.ok(p6.revisado_mp_en, "queda marcada la revisión");
  assert.equal((await avisosDe(e6.envioId, adminUser.id)).length, 1);
  await revisarPagosRecientesMp({ presupuestoMs: 120_000 });
  assert.equal(
    (await avisosDe(e6.envioId, adminUser.id)).length,
    1,
    "otra revisión no duplica",
  );

  console.log("7. El cliente ve lo devuelto de su pago (RLS)...");
  const { data: propio, error: propioErr } = await part.client
    .from("pagos")
    .select("monto_devuelto_externo_centavos")
    .eq("id", e1.pagoId)
    .single();
  assert.ifError(propioErr);
  assert.equal(propio!.monto_devuelto_externo_centavos, 300000);

  console.log(
    "8. REV-F19-O01: cancelar en «Buscando» tras una devolución parcial pide solo el resto...",
  );
  const e8 = await envioPagado("buscando", `f19-p8-${suffix}`);
  assert.equal(
    (await aviso(e8.envioId, `f19-p8-${suffix}`, "approved", 100000)).resultado,
    "devuelto",
  );
  const { data: c8, error: c8Err } = await part.client.rpc(
    "cancelar_envio_cliente",
    { p_envio_id: e8.envioId, p_aceptar_cargo: false },
  );
  assert.ifError(c8Err);
  assert.equal(c8.ok, true, JSON.stringify(c8));
  const { data: r8 } = await adminSvc
    .from("reembolsos")
    .select("monto_centavos")
    .eq("envio_id", e8.envioId);
  assert.equal(r8?.length, 1);
  assert.equal(r8![0].monto_centavos, 200000, "devuelve $2.000, no $3.000");

  console.log(
    "9. REV-F19-O01: el Admin cancela con reembolso un envío con devolución parcial...",
  );
  const e9 = await envioPagado("aceptado", `f19-p9-${suffix}`);
  await aviso(e9.envioId, `f19-p9-${suffix}`, "approved", 250000);
  const { data: f9, error: f9Err } = await adminUser.client.rpc(
    "forzar_estado_admin",
    {
      p_envio_id: e9.envioId,
      p_estado_destino: "cancelado",
      p_motivo: "Prueba F-19 O01",
      p_liquidar: false,
      p_reembolsar: true,
    },
  );
  assert.ifError(f9Err);
  assert.equal(f9.ok, true, JSON.stringify(f9));
  const { data: r9 } = await adminSvc
    .from("reembolsos")
    .select("monto_centavos")
    .eq("envio_id", e9.envioId);
  assert.equal(r9?.length, 1);
  assert.equal(r9![0].monto_centavos, 50000);

  console.log(
    "10. REV-F19-O01: si Mercado Pago ya devolvió todo, el Admin recibe una explicación...",
  );
  const e10 = await envioPagado("aceptado", `f19-p10-${suffix}`);
  await aviso(e10.envioId, `f19-p10-${suffix}`, "refunded", 300000);
  const { error: f10Err } = await adminUser.client.rpc("forzar_estado_admin", {
    p_envio_id: e10.envioId,
    p_estado_destino: "cancelado",
    p_motivo: "Prueba F-19 O01 total",
    p_liquidar: false,
    p_reembolsar: true,
  });
  assert.ok(f10Err, "debe rechazar el reembolso");
  assert.ok(
    String(f10Err!.message).includes("no queda nada para devolver"),
    f10Err!.message,
  );
  const env10 = (
    await adminSvc.from("envios").select("estado").eq("id", e10.envioId).single()
  ).data!;
  assert.equal(env10.estado, "aceptado", "no cambia nada");
  const { data: f10b, error: f10bErr } = await adminUser.client.rpc(
    "forzar_estado_admin",
    {
      p_envio_id: e10.envioId,
      p_estado_destino: "cancelado",
      p_motivo: "Prueba F-19 O01 sin reembolso",
      p_liquidar: false,
      p_reembolsar: false,
    },
  );
  assert.ifError(f10bErr);
  assert.equal(f10b.ok, true, JSON.stringify(f10b));

  console.log("OK: todas las comprobaciones F-19 pasaron.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
