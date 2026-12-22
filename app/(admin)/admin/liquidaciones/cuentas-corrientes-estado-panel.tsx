'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import {
  adminActualizarEstadoCuentaCorrienteAction,
  adminActualizarTopeComercioAction,
} from '@/modules/cuenta-corriente/actions';
import type {
  CuentaCorrienteAdminEstadoItem,
  EstadoCuentaCorriente,
  FiltroCuentasComerciosAdmin,
} from '@/modules/cuenta-corriente/types';

const ESTADO_BADGE: Record<
  EstadoCuentaCorriente,
  { label: string; className: string }
> = {
  habilitada: {
    label: 'Habilitada',
    className: 'bg-status-success text-white',
  },
  pausada_manual: {
    label: 'Pausada a mano',
    className: 'bg-status-warning text-on-status-warning',
  },
  pausada_vencimiento: {
    label: 'Pausada por vencimiento',
    className: 'bg-status-error/15 text-status-error',
  },
};

export function CuentasCorrientesEstadoPanel({
  filtro,
  ccTopeGeneralCentavos,
  ccDiaVencimiento,
  ccUmbralAvisoPct,
  items,
}: {
  filtro: FiltroCuentasComerciosAdmin;
  ccTopeGeneralCentavos: number;
  ccDiaVencimiento: number;
  ccUmbralAvisoPct: number;
  items: CuentaCorrienteAdminEstadoItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [topesDraft, setTopesDraft] = useState<Record<string, string>>({});
  const [motivosDraft, setMotivosDraft] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function parsearTopePesos(raw: string): number | null | 'INVALID' {
    const limpio = raw.trim().replace(/\s+/g, '').replace(',', '.');
    if (!limpio) return null;
    const n = Number(limpio);
    if (!Number.isFinite(n) || n <= 0) return 'INVALID';
    return Math.round(n * 100);
  }

  function handleGuardarTope(item: CuentaCorrienteAdminEstadoItem) {
    setErrorMsg(null);
    setSuccessMsg(null);
    const raw =
      topesDraft[item.perfilId] !== undefined
        ? topesDraft[item.perfilId]
        : item.topePropioCentavos !== null
          ? String(Math.round(item.topePropioCentavos / 100))
          : '';
    const topeCentavos = parsearTopePesos(raw);
    if (topeCentavos === 'INVALID') {
      setErrorMsg('El tope debe ser mayor a cero (o vacío para usar el general).');
      return;
    }

    startTransition(async () => {
      const res = await adminActualizarTopeComercioAction({
        perfilId: item.perfilId,
        topeCentavos,
        motivo: motivosDraft[item.perfilId] ?? null,
      });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setSuccessMsg(
        `Tope de ${item.nombreComercio} actualizado a ${formatArsFromCents(res.data.topeCentavos)}${
          res.data.topePropioCentavos === null ? ' (general)' : ''
        }.`
      );
      router.refresh();
    });
  }

  function handleCambiarEstado(
    item: CuentaCorrienteAdminEstadoItem,
    nuevoEstado: 'habilitada' | 'pausada_manual'
  ) {
    setErrorMsg(null);
    setSuccessMsg(null);
    const motivo = (motivosDraft[item.perfilId] ?? '').trim();
    if (!motivo) {
      setErrorMsg(`Ingresá un motivo para ${nuevoEstado === 'habilitada' ? 'habilitar' : 'pausar'} a ${item.nombreComercio}.`);
      return;
    }

    startTransition(async () => {
      const res = await adminActualizarEstadoCuentaCorrienteAction({
        perfilId: item.perfilId,
        estado: nuevoEstado,
        motivo,
      });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setMotivosDraft((prev) => ({ ...prev, [item.perfilId]: '' }));
      setSuccessMsg(
        `Cuenta corriente de ${item.nombreComercio}: ${
          res.data.estado === 'habilitada' ? 'Habilitada' : 'Pausada a mano'
        }.`
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4 rounded-[16px] border border-border-hairline bg-surface-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink-primary">
            Estado, topes y habilitación de cuentas corrientes
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Tope general: {formatArsFromCents(ccTopeGeneralCentavos)} · Vencimiento: día{' '}
            {ccDiaVencimiento} · Aviso: {ccUmbralAvisoPct}%
          </p>
        </div>

        <form method="get" action="/admin/liquidaciones" className="flex items-center gap-2">
          <input type="hidden" name="tab" value="comercios" />
          <label htmlFor="cc-filtro-alerta" className="sr-only">
            Filtrar cuentas
          </label>
          <select
            id="cc-filtro-alerta"
            name="filtroCc"
            defaultValue={filtro}
            className="min-h-[44px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          >
            <option value="todos">Todos los comercios</option>
            <option value="alerta">Cerca del tope o vencidos</option>
          </select>
          <button
            type="submit"
            className="min-h-[44px] rounded-[12px] bg-action-primary px-4 text-sm font-semibold text-on-action-primary"
          >
            Filtrar
          </button>
        </form>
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

      {items.length === 0 ? (
        <p className="rounded-[12px] border border-border-hairline bg-surface-base p-4 text-sm text-ink-secondary">
          {filtro === 'alerta'
            ? 'No hay comercios cerca del tope ni con saldo vencido.'
            : 'Todavía no hay comercios registrados.'}
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const badge = ESTADO_BADGE[item.estado];
            const topeInputVal =
              topesDraft[item.perfilId] !== undefined
                ? topesDraft[item.perfilId]
                : item.topePropioCentavos !== null
                  ? String(Math.round(item.topePropioCentavos / 100))
                  : '';

            return (
              <div
                key={item.perfilId}
                data-comercio-id={item.perfilId}
                className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-base p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-bold text-ink-primary">{item.nombreComercio}</p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      {item.tieneVencido && (
                        <span className="rounded-full bg-status-error/15 px-2.5 py-0.5 text-xs font-semibold text-status-error">
                          Vencido: {formatArsFromCents(item.saldoVencidoCentavos)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      CUIT: {item.cuit} · Contacto: {item.contactoNombre}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-lg font-bold text-ink-primary">
                      {formatArsFromCents(item.saldoDeudorCentavos)}{' '}
                      <span className="text-xs font-normal text-ink-secondary">
                        / {formatArsFromCents(item.topeCentavos)}
                        {item.topePropioCentavos === null ? ' (general)' : ' (propio)'}
                      </span>
                    </p>
                    <p className="text-xs text-ink-secondary">
                      Uso: {item.porcentajeUsado}% · Disponible:{' '}
                      {formatArsFromCents(item.disponibleCentavos)}
                      {item.saldoEnCursoCentavos > 0
                        ? ` · En curso: ${formatArsFromCents(item.saldoEnCursoCentavos)}`
                        : ''}
                      {item.saldoAFavorCentavos > 0 && (
                        <span className="font-medium text-status-success">
                          {` · Saldo a favor: ${formatArsFromCents(item.saldoAFavorCentavos)}`}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      Último pago:{' '}
                      {item.ultimoPagoEn ? formatDateTimeAr(item.ultimoPagoEn) : 'Sin pagos'}
                    </p>
                  </div>
                </div>

                {item.motivo && (
                  <p className="text-xs text-ink-secondary">Motivo actual: {item.motivo}</p>
                )}

                <div className="flex flex-wrap items-end gap-2 border-t border-border-hairline pt-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor={`cc-tope-${item.perfilId}`}
                      className="text-[11px] font-semibold text-ink-secondary"
                    >
                      Tope propio (ARS, vacío = general)
                    </label>
                    <input
                      id={`cc-tope-${item.perfilId}`}
                      type="text"
                      inputMode="decimal"
                      placeholder={String(Math.round(ccTopeGeneralCentavos / 100))}
                      value={topeInputVal}
                      onChange={(e) =>
                        setTopesDraft((prev) => ({ ...prev, [item.perfilId]: e.target.value }))
                      }
                      className="min-h-[44px] w-44 rounded-[12px] border border-border-hairline bg-surface-raised px-3 text-sm text-ink-primary"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleGuardarTope(item)}
                    className="min-h-[44px] rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-sm font-semibold text-ink-primary hover:bg-surface-base disabled:opacity-50"
                  >
                    Guardar tope
                  </button>

                  <div className="flex flex-1 flex-col gap-1 min-w-[200px]">
                    <label
                      htmlFor={`cc-motivo-${item.perfilId}`}
                      className="text-[11px] font-semibold text-ink-secondary"
                    >
                      Motivo (obligatorio para pausar/habilitar)
                    </label>
                    <input
                      id={`cc-motivo-${item.perfilId}`}
                      type="text"
                      placeholder="Ej. Aprobación inicial / atraso en pago"
                      value={motivosDraft[item.perfilId] ?? ''}
                      onChange={(e) =>
                        setMotivosDraft((prev) => ({ ...prev, [item.perfilId]: e.target.value }))
                      }
                      className="min-h-[44px] rounded-[12px] border border-border-hairline bg-surface-raised px-3 text-sm text-ink-primary"
                    />
                  </div>

                  {item.estado === 'habilitada' ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleCambiarEstado(item, 'pausada_manual')}
                      className="min-h-[44px] rounded-[12px] bg-status-warning px-4 text-sm font-semibold text-on-status-warning disabled:opacity-50"
                    >
                      Pausar
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleCambiarEstado(item, 'habilitada')}
                      className="min-h-[44px] rounded-[12px] bg-status-success px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {item.estado === 'pausada_vencimiento' ? 'Reactivar' : 'Habilitar'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
