'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatDateTimeAr } from '@/lib/format';
import { actualizarCostoMpAction } from '@/modules/pagos-motociclista/actions';

export function CostoMpForm({ initialPorcentaje }: { initialPorcentaje: number }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [porcentaje, setPorcentaje] = useState(String(initialPorcentaje));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const parsed = Number(porcentaje.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      setErrorMsg('Ingresá un porcentaje válido entre 0 y 100.');
      return;
    }

    startTransition(async () => {
      const res = await actualizarCostoMpAction(parsed);
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setPorcentaje(String(res.data.costoMpPorcentaje));
      setSuccessMsg(
        `Costo de Mercado Pago actualizado a ${res.data.costoMpPorcentaje}% (${formatDateTimeAr(res.data.actualizadoEn)}).`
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
          Costo de cobro de Mercado Pago (%)
        </h2>
        <p className="mt-1 text-xs text-ink-secondary">
          Solo informativo: no cambia el precio ni lo que cobra el motociclista.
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

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-costo-mp" className="text-xs font-semibold text-ink-secondary">
            Porcentaje estimado (%)
          </label>
          <input
            id="cfg-costo-mp"
            type="number"
            min="0"
            max="100"
            step="0.01"
            required
            value={porcentaje}
            onChange={(e) => setPorcentaje(e.target.value)}
            className="min-h-[48px] w-40 rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="min-h-[48px] rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isPending ? 'Guardando…' : 'Guardar costo MP'}
        </button>
      </div>
    </form>
  );
}
