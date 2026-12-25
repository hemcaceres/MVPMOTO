"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  revisarPagosMpAhoraAction,
  volverAConsultarPagoMpAction,
} from "@/modules/admin/actions";

const TEXTO_RESULTADO: Record<string, string> = {
  devuelto: "Se registró una devolución de Mercado Pago.",
  contracargo: "Se registró un contracargo.",
  confirmado: "Se registró el pago.",
  acreditado: "Se registró el pago.",
};

/** F-19: botón «Volver a consultar en Mercado Pago» de un pago (cualquier fecha). */
export function VolverAConsultarMpButton({
  mpOrderId,
  envioId,
}: {
  mpOrderId: string;
  envioId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mensaje, setMensaje] = useState<string | null>(null);

  return (
    <div className="mt-2 flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setMensaje(null);
            const res = await volverAConsultarPagoMpAction({
              mpOrderId,
              envioId,
            });
            if (!res.ok) {
              setMensaje(res.error.message);
              return;
            }
            setMensaje(
              res.data.registrado
                ? (TEXTO_RESULTADO[res.data.resultado ?? ""] ??
                    "Se registró un cambio del pago.")
                : "Sin cambios: el pago ya estaba al día.",
            );
            router.refresh();
          })
        }
        className="inline-flex min-h-[40px] w-fit items-center rounded-[12px] border border-border-hairline bg-surface-raised px-3 text-xs font-semibold text-ink-primary disabled:opacity-50"
      >
        {pending ? "Consultando…" : "Volver a consultar en Mercado Pago"}
      </button>
      {mensaje && (
        <p role="status" className="text-xs text-ink-secondary">
          {mensaje}
        </p>
      )}
    </div>
  );
}

/** F-19: corre ahora la revisión diaria de pagos y permite consultar una Order por número. */
export function RevisarPagosMpPanel() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [orderId, setOrderId] = useState("");

  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
      <div>
        <h2 className="text-base font-bold text-ink-primary">
          Revisar pagos en Mercado Pago
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Todos los días la app vuelve a consultar los pagos acreditados de los
          últimos 90 días, por si se perdió un aviso de devolución. Podés
          hacerlo ahora o consultar un pago más viejo con su número de Order.
        </p>
      </div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setMensaje(null);
            const res = await revisarPagosMpAhoraAction();
            if (!res.ok) {
              setMensaje(res.error.message);
              return;
            }
            const d = res.data;
            setMensaje(
              `Revisados: ${d.revisados}. Cambios registrados: ${d.registrados}.` +
                (d.errores > 0
                  ? ` No se pudieron consultar: ${d.errores}.`
                  : "") +
                (d.pendientes > 0
                  ? ` Quedan ${d.pendientes} para la próxima revisión.`
                  : ""),
            );
            router.refresh();
          })
        }
        className="inline-flex min-h-[48px] w-fit items-center rounded-[12px] bg-action-primary px-4 text-sm font-semibold text-on-action-primary disabled:opacity-50"
      >
        {pending ? "Revisando…" : "Revisar ahora"}
      </button>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const id = orderId.trim();
          if (!id) return;
          startTransition(async () => {
            setMensaje(null);
            const res = await volverAConsultarPagoMpAction({ mpOrderId: id });
            if (!res.ok) {
              setMensaje(res.error.message);
              return;
            }
            setMensaje(
              res.data.registrado
                ? (TEXTO_RESULTADO[res.data.resultado ?? ""] ??
                    "Se registró un cambio del pago.")
                : "Sin cambios: el pago ya estaba al día.",
            );
            router.refresh();
          });
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-ink-secondary">
          Número de Order
          <input
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            className="min-h-[44px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </label>
        <button
          type="submit"
          disabled={pending || !orderId.trim()}
          className="inline-flex min-h-[44px] items-center rounded-[12px] border border-border-hairline bg-surface-raised px-3 text-sm font-semibold text-ink-primary disabled:opacity-50"
        >
          Consultar
        </button>
      </form>
      {mensaje && (
        <p role="status" className="text-sm text-ink-primary">
          {mensaje}
        </p>
      )}
    </div>
  );
}
