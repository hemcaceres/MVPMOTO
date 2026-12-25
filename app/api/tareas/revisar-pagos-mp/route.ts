import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { dispararDespachoInmediato } from "@/lib/despacho/trigger";
import { revisarPagosRecientesMp } from "@/modules/pagos/revision";

// F-19 (REV-F18-O02): la llama una vez por día pg_cron, con el mismo secreto del despachador.

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const expectedSecret = process.env.DISPATCH_SECRET?.trim();
  if (!expectedSecret) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "CONFIG_ERROR",
          message: "DISPATCH_SECRET no configurado.",
        },
      },
      { status: 500 },
    );
  }

  const providedSecret = request.headers.get("x-dispatch-secret")?.trim();
  if (!providedSecret || !secretsMatch(providedSecret, expectedSecret)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Secreto de despacho inválido.",
        },
      },
      { status: 401 },
    );
  }

  try {
    const resumen = await revisarPagosRecientesMp();
    if (resumen.registrados > 0) {
      dispararDespachoInmediato("revision-pagos-mp");
    }
    return NextResponse.json({ ok: true, data: resumen });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error al revisar pagos.";
    return NextResponse.json(
      { ok: false, error: { code: "REVISION_ERROR", message } },
      { status: 500 },
    );
  }
}
