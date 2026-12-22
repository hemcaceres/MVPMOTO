'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatDateTimeAr } from '@/lib/format';
import { adminActualizarConfigCuentaCorrienteAction } from '@/modules/cuenta-corriente/actions';

export function CuentaCorrienteConfigForm({
  initialTopeGeneralCentavos,
  initialDiaVencimiento,
  initialUmbralAvisoPct,
}: {
  initialTopeGeneralCentavos: number;
  initialDiaVencimiento: number;
  initialUmbralAvisoPct: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [topePesos, setTopePesos] = useState(
    String(Math.round(initialTopeGeneralCentavos / 100))
  );
  const [diaVencimiento, setDiaVencimiento] = useState(String(initialDiaVencimiento));
  const [umbralAvisoPct, setUmbralAvisoPct] = useState(String(initialUmbralAvisoPct));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const topeNum = Number(topePesos.replace(',', '.'));
    const diaNum = Number(diaVencimiento);
    const umbralNum = Number(umbralAvisoPct);

    if (!Number.isFinite(topeNum) || topeNum <= 0) {
      setErrorMsg('El tope general debe ser mayor a cero.');
      return;
    }

    startTransition(async () => {
      const res = await adminActualizarConfigCuentaCorrienteAction({
        ccTopeGeneralCentavos: Math.round(topeNum * 100),
        ccDiaVencimiento: diaNum,
        ccUmbralAvisoPct: umbralNum,
      });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setTopePesos(String(Math.round(res.data.ccTopeGeneralCentavos / 100)));
      setDiaVencimiento(String(res.data.ccDiaVencimiento));
      setUmbralAvisoPct(String(res.data.ccUmbralAvisoPct));
      setSuccessMsg(
        `Parámetros de cuenta corriente guardados (${formatDateTimeAr(res.data.actualizadoEn)}).`
      );
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
    >
      <div>
        <h2 className="text-xl font-bold text-ink-primary">
          Cuenta corriente de comercios
        </h2>
        <p className="mt-1 text-xs text-ink-secondary">
          Tope general por defecto para comercios sin tope propio, día de vencimiento mensual y
          porcentaje de aviso previo.
        </p>
      </div>

      <ErrorBanner message={errorMsg} />
      {successMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[12px] border border-status-success/30 bg-status-success/10 px-3.5 py-3 text-sm font-medium text-status-success"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-cc-tope" className="text-xs font-semibold text-ink-secondary">
            Tope general (ARS)
          </label>
          <input
            id="cfg-cc-tope"
            type="number"
            min="1"
            step="1"
            required
            value={topePesos}
            onChange={(e) => setTopePesos(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-cc-vencimiento" className="text-xs font-semibold text-ink-secondary">
            Día de vencimiento (1 a 28)
          </label>
          <input
            id="cfg-cc-vencimiento"
            type="number"
            min="1"
            max="28"
            required
            value={diaVencimiento}
            onChange={(e) => setDiaVencimiento(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-cc-umbral" className="text-xs font-semibold text-ink-secondary">
            Umbral de aviso (%)
          </label>
          <input
            id="cfg-cc-umbral"
            type="number"
            min="1"
            max="99"
            required
            value={umbralAvisoPct}
            onChange={(e) => setUmbralAvisoPct(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="min-h-[48px] w-fit rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {isPending ? 'Guardando…' : 'Guardar cuenta corriente'}
      </button>
    </form>
  );
}
