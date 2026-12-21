'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import type { PagoMotociclistaItem } from '@/modules/pagos-motociclista/types';

function formatDiaBa(diaBa: string): string {
  const parts = diaBa.split('-');
  if (parts.length !== 3) return diaBa;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function PagosRecibidosList({ pagos }: { pagos: PagoMotociclistaItem[] }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  if (pagos.length === 0) {
    return (
      <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-sm text-ink-secondary">
        Todavía no recibiste pagos cerrados.
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {pagos.map((pago) => {
        const isOpen = Boolean(expanded[pago.id]);
        const esPagado = pago.estado === 'pagado';
        return (
          <li
            key={pago.id}
            className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-1">
                <span
                  className={`inline-flex w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    esPagado
                      ? 'bg-status-success text-on-action-primary'
                      : 'bg-status-warning text-on-status-warning'
                  }`}
                >
                  {esPagado ? 'Pagado' : 'Por transferir'}
                </span>
                <p className="text-xs text-ink-secondary">
                  {esPagado && pago.pagadoEn
                    ? `Pagado el ${formatDateTimeAr(pago.pagadoEn)} hs`
                    : `Cerrado el ${formatDateTimeAr(pago.creadoEn)} hs`}
                </p>
                {pago.referenciaOperacion && (
                  <p className="font-mono text-xs text-ink-primary">
                    Operación: {pago.referenciaOperacion}
                  </p>
                )}
              </div>

              <span className="text-lg font-bold text-ink-primary">
                {formatArsFromCents(pago.montoCentavos)}
              </span>
            </div>

            {pago.viajes.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((prev) => ({ ...prev, [pago.id]: !prev[pago.id] }))
                  }
                  aria-expanded={isOpen}
                  className="flex min-h-[48px] w-full items-center justify-between rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm font-semibold text-ink-primary"
                >
                  <span>
                    {isOpen ? 'Ocultar' : 'Ver'} detalle (
                    {pago.viajes.length === 1
                      ? '1 movimiento'
                      : `${pago.viajes.length} movimientos`}
                    )
                  </span>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                </button>

                {isOpen && (
                  <ul className="flex flex-col gap-2 border-t border-border-hairline pt-2">
                    {pago.viajes.map((v, idx) => (
                      <li
                        key={`${pago.id}-${idx}-${v.fecha}`}
                        className="flex items-start justify-between gap-2 rounded-[10px] bg-surface-base px-3 py-2 text-xs"
                      >
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-ink-primary">
                            {v.numeroComprobante ?? (v.esAjuste ? 'Ajuste' : 'Movimiento')}
                          </span>
                          <span className="text-ink-secondary">
                            {formatDiaBa(v.diaBa)} · {v.estadoFinal}
                          </span>
                          {v.plusCentavos > 0 && (
                            <span className="font-semibold text-on-status-warning">
                              Plus +{formatArsFromCents(v.plusCentavos)}
                            </span>
                          )}
                          {v.esAjuste && v.nota && (
                            <span className="text-ink-secondary">{v.nota}</span>
                          )}
                        </div>
                        <span className="shrink-0 font-bold text-ink-primary">
                          {formatArsFromCents(v.montoCentavos)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
