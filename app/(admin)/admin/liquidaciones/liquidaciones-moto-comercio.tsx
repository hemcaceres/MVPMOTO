'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import {
  actualizarLiquidacionComercioAction,
  marcarLiquidacionMotociclistaTransferidaAction,
} from '@/modules/admin/actions';
import type {
  CuentaCorrienteComercioItem,
  LiquidacionMotociclistaItem,
} from '@/modules/admin/types';
import { EstadoComercioBadge } from '../_components/admin-badges';

export function LiquidacionesMotociclistasPanel({
  periodoDesde,
  periodoHasta,
  items,
}: {
  periodoDesde: string;
  periodoHasta: string;
  items: LiquidacionMotociclistaItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleTransferir(item: LiquidacionMotociclistaItem) {
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await marcarLiquidacionMotociclistaTransferidaAction({
        perfilId: item.perfilId,
        periodoDesde,
        periodoHasta,
        referencia: refs[item.perfilId] ?? null,
        nota: notas[item.perfilId] ?? null,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      setSuccessMsg(
        `Transferencia registrada para ${item.nombre} (${formatArsFromCents(res.data.montoCentavos)}).`
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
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
        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-6 text-center text-sm text-ink-secondary">
          No hay motociclistas con movimientos en el período seleccionado ({periodoDesde} a{' '}
          {periodoHasta}).
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.perfilId}
              className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4 lg:flex-row lg:items-center lg:justify-between"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-bold text-ink-primary">{item.nombre}</p>
                  {item.transferido ? (
                    <span className="rounded-full bg-status-success px-2.5 py-0.5 text-xs font-semibold text-white">
                      Transferido
                    </span>
                  ) : (
                    <span className="rounded-full bg-status-warning px-2.5 py-0.5 text-xs font-semibold text-on-status-warning">
                      Pendiente
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-ink-secondary">
                  Neto:{' '}
                  <strong className="text-ink-primary">
                    {formatArsFromCents(item.netoCentavos)}
                  </strong>{' '}
                  · {item.cantidadViajes} viajes · {item.cantidadMovimientos} movimientos
                </p>
                {item.transferido && item.transferidoEn && (
                  <p className="mt-1 text-xs text-ink-secondary">
                    Transferido el {formatDateTimeAr(item.transferidoEn)}
                    {item.referencia ? ` · Ref: ${item.referencia}` : ''}
                    {item.nota ? ` · ${item.nota}` : ''}
                  </p>
                )}
              </div>

              {!item.transferido && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    placeholder="Referencia (opcional)"
                    aria-label={`Referencia transferencia ${item.nombre}`}
                    value={refs[item.perfilId] ?? ''}
                    onChange={(e) =>
                      setRefs((prev) => ({ ...prev, [item.perfilId]: e.target.value }))
                    }
                    className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary placeholder:text-ink-disabled"
                  />
                  <input
                    type="text"
                    placeholder="Nota (opcional)"
                    aria-label={`Nota transferencia ${item.nombre}`}
                    value={notas[item.perfilId] ?? ''}
                    onChange={(e) =>
                      setNotas((prev) => ({ ...prev, [item.perfilId]: e.target.value }))
                    }
                    className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary placeholder:text-ink-disabled"
                  />
                  <button
                    type="button"
                    disabled={isPending || item.netoCentavos <= 0}
                    onClick={() => handleTransferir(item)}
                    className="min-h-[48px] shrink-0 rounded-[12px] bg-action-primary px-4 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    Marcar como transferido
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CuentasCorrientesComerciosPanel({
  mesInicio,
  esCerrado,
  items,
}: {
  mesInicio: string;
  esCerrado: boolean;
  items: CuentaCorrienteComercioItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleAccion(item: CuentaCorrienteComercioItem, accion: 'facturar' | 'pagar') {
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await actualizarLiquidacionComercioAction({
        perfilId: item.perfilId,
        mesInicio,
        accion,
        referencia: refs[item.perfilId] ?? null,
        nota: notas[item.perfilId] ?? null,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      setSuccessMsg(
        `Cuenta corriente de ${item.nombreComercio} marcada como ${res.data.estado} (${formatArsFromCents(res.data.montoCentavos)}).`
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {!esCerrado && (
        <div
          role="alert"
          className="rounded-[12px] border border-status-warning bg-status-warning/20 px-3.5 py-3 text-sm font-medium text-on-status-warning"
        >
          El mes seleccionado aún está abierto en Buenos Aires. Podés consultar el acumulado, pero
          solo podés facturar o cobrar meses cerrados.
        </div>
      )}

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
        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-6 text-center text-sm text-ink-secondary">
          No hay comercios con movimientos en el mes {mesInicio}.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.perfilId}
              className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4 lg:flex-row lg:items-center lg:justify-between"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-bold text-ink-primary">{item.nombreComercio}</p>
                  <EstadoComercioBadge estado={item.estado} />
                </div>
                <p className="mt-1 text-xs text-ink-secondary">
                  CUIT: {item.cuit} · Contacto: {item.contactoNombre}
                </p>
                <p className="mt-1 text-sm text-ink-secondary">
                  Saldo neto:{' '}
                  <strong className="text-ink-primary">
                    {formatArsFromCents(item.netoCentavos)}
                  </strong>{' '}
                  · {item.cantidadEnvios} envíos · {item.cantidadMovimientos} movimientos
                </p>
                {(item.facturadoEn || item.pagadoEn) && (
                  <p className="mt-1 text-xs text-ink-secondary">
                    {item.facturadoEn ? `Facturado: ${formatDateTimeAr(item.facturadoEn)}` : ''}
                    {item.pagadoEn ? ` · Pagado: ${formatDateTimeAr(item.pagadoEn)}` : ''}
                    {item.referencia ? ` · Ref: ${item.referencia}` : ''}
                  </p>
                )}
              </div>

              {item.estado !== 'pagado' && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    placeholder="Referencia (opcional)"
                    aria-label={`Referencia cuenta ${item.nombreComercio}`}
                    value={refs[item.perfilId] ?? ''}
                    onChange={(e) =>
                      setRefs((prev) => ({ ...prev, [item.perfilId]: e.target.value }))
                    }
                    className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary placeholder:text-ink-disabled"
                  />
                  <input
                    type="text"
                    placeholder="Nota (opcional)"
                    aria-label={`Nota cuenta ${item.nombreComercio}`}
                    value={notas[item.perfilId] ?? ''}
                    onChange={(e) =>
                      setNotas((prev) => ({ ...prev, [item.perfilId]: e.target.value }))
                    }
                    className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary placeholder:text-ink-disabled"
                  />

                  {item.estado === 'pendiente' && (
                    <button
                      type="button"
                      disabled={isPending || !esCerrado || item.netoCentavos <= 0}
                      onClick={() => handleAccion(item, 'facturar')}
                      className="min-h-[48px] shrink-0 rounded-[12px] bg-action-primary px-4 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      Marcar como facturado
                    </button>
                  )}

                  {item.estado === 'facturado' && (
                    <button
                      type="button"
                      disabled={isPending || !esCerrado}
                      onClick={() => handleAccion(item, 'pagar')}
                      className="min-h-[48px] shrink-0 rounded-[12px] bg-status-success px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      Marcar como pagado
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
