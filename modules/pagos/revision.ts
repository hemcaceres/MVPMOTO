import { createAdminClient } from "@/lib/supabase/admin";
import { procesarOrderMp } from "./webhook";

/**
 * F-19 (REV-F18-O02): vuelve a consultar en Mercado Pago las Orders de los pagos aprobados
 * recientes (envíos sueltos y «Pagar mi cuenta») y registra por el mismo camino que el aviso
 * lo que se haya perdido (devoluciones y contracargos). Las RPC son idempotentes.
 *
 * Va primero lo que nunca se revisó o se revisó hace más tiempo, así un corte por tiempo
 * sigue al día siguiente con el resto.
 */

export const REVISION_PAGOS_DIAS = 90;
const LIMITE_POR_TIPO = 200;
const PRESUPUESTO_MS = 20_000;

export type RevisionPagosResumen = {
  revisados: number;
  registrados: number;
  errores: number;
  pendientes: number;
  presupuestoAgotado: boolean;
};

type Candidato = {
  tabla: "pagos" | "pagos_cuenta_corriente";
  id: string;
  mpOrderId: string;
};

export async function revisarPagosRecientesMp(options?: {
  dias?: number;
  presupuestoMs?: number;
}): Promise<RevisionPagosResumen> {
  const admin = createAdminClient();
  const dias = options?.dias ?? REVISION_PAGOS_DIAS;
  const presupuesto = options?.presupuestoMs ?? PRESUPUESTO_MS;
  const desde = new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString();
  const inicio = Date.now();

  const [envios, cc] = await Promise.all([
    admin
      .from("pagos")
      .select(
        "id, mp_order_id, monto_centavos, monto_devuelto_externo_centavos, revisado_mp_en",
      )
      .eq("estado", "approved")
      .not("mp_order_id", "is", null)
      .gte("creado_en", desde)
      .order("revisado_mp_en", { ascending: true, nullsFirst: true })
      .limit(LIMITE_POR_TIPO),
    admin
      .from("pagos_cuenta_corriente")
      .select(
        "id, mp_order_id, monto_centavos, monto_devuelto_centavos, revisado_mp_en",
      )
      .eq("estado", "aprobado")
      .not("mp_order_id", "is", null)
      .gte("creado_en", desde)
      .order("revisado_mp_en", { ascending: true, nullsFirst: true })
      .limit(LIMITE_POR_TIPO),
  ]);

  if (envios.error)
    throw new Error(`No pudimos leer los pagos: ${envios.error.message}`);
  if (cc.error)
    throw new Error(
      `No pudimos leer los pagos de cuenta corriente: ${cc.error.message}`,
    );

  // Un pago ya devuelto entero no cambia más; no hace falta volver a consultarlo.
  const candidatos: (Candidato & { revisadoEn: string | null })[] = [
    ...(envios.data ?? [])
      .filter((p) => p.monto_devuelto_externo_centavos < p.monto_centavos)
      .map((p) => ({
        tabla: "pagos" as const,
        id: p.id,
        mpOrderId: String(p.mp_order_id),
        revisadoEn: p.revisado_mp_en,
      })),
    ...(cc.data ?? [])
      .filter((p) => p.monto_devuelto_centavos < p.monto_centavos)
      .map((p) => ({
        tabla: "pagos_cuenta_corriente" as const,
        id: p.id,
        mpOrderId: String(p.mp_order_id),
        revisadoEn: p.revisado_mp_en,
      })),
  ].sort((a, b) => (a.revisadoEn ?? "").localeCompare(b.revisadoEn ?? ""));

  const resumen: RevisionPagosResumen = {
    revisados: 0,
    registrados: 0,
    errores: 0,
    pendientes: 0,
    presupuestoAgotado: false,
  };

  for (let i = 0; i < candidatos.length; i += 1) {
    if (Date.now() - inicio >= presupuesto) {
      resumen.presupuestoAgotado = true;
      resumen.pendientes = candidatos.length - i;
      break;
    }
    const c = candidatos[i];
    const res = await consultarYRegistrar(c.mpOrderId);
    resumen.revisados += 1;
    if (!res.ok) {
      resumen.errores += 1;
      continue;
    }
    if (res.registrado) resumen.registrados += 1;
    await admin
      .from(c.tabla)
      .update({ revisado_mp_en: new Date().toISOString() })
      .eq("id", c.id)
      .then(
        () => undefined,
        () => undefined,
      );
  }

  return resumen;
}

/** Consulta una Order y la registra como si hubiera llegado el aviso (botón del Admin). */
export async function consultarYRegistrar(
  mpOrderId: string,
): Promise<{
  ok: boolean;
  registrado: boolean;
  resultado: string | null;
  message?: string;
}> {
  try {
    const r = await procesarOrderMp(mpOrderId);
    if (!r.ok) {
      return {
        ok: false,
        registrado: false,
        resultado: null,
        message: r.message,
      };
    }
    const resultado = r.data?.resultado ?? null;
    const registrado = Boolean(r.data && !r.data.idempotente && resultado);
    return { ok: true, registrado, resultado };
  } catch (error) {
    return {
      ok: false,
      registrado: false,
      resultado: null,
      message:
        error instanceof Error
          ? error.message
          : "Error al consultar Mercado Pago.",
    };
  }
}
