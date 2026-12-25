import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertCircle, CheckCircle2, Receipt } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import { conciliarPagoCuentaCorrienteEnServidor } from '@/modules/cuenta-corriente/queries';
import { obtenerEstadoCuenta } from '@/modules/cuentas/queries';
import { obtenerGastoMensualComercio } from '@/modules/liquidacion/queries';
import type { EstadoLiquidacionComercio } from '@/modules/liquidacion/types';
import { PagarCuentaPanel } from './pagar-cuenta-panel';

export const dynamic = 'force-dynamic';

const ESTADO_CUENTA_BADGE: Record<
  EstadoLiquidacionComercio,
  { label: string; className: string }
> = {
  pendiente: {
    label: 'Pendiente',
    className: 'border border-border-hairline bg-surface-base text-ink-secondary',
  },
  facturado: {
    label: 'Facturado',
    className: 'bg-status-warning text-on-status-warning',
  },
  pagado: {
    label: 'Pagado',
    className: 'bg-status-success text-on-action-primary',
  },
};

const ESTADO_PAGO_CC_BADGE: Record<
  'pendiente' | 'aprobado' | 'rechazado' | 'cancelado',
  { label: string; className: string }
> = {
  pendiente: {
    label: 'Pendiente',
    className: 'bg-status-warning text-on-status-warning',
  },
  aprobado: {
    label: 'Acreditado',
    className: 'bg-status-success text-on-action-primary',
  },
  rechazado: {
    label: 'Rechazado',
    className: 'bg-status-error/15 text-status-error',
  },
  cancelado: {
    label: 'Cancelado',
    className: 'border border-border-hairline bg-surface-base text-ink-secondary',
  },
};

function formatMesLabel(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    return isoDate;
  }
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, 15, 12, 0, 0));
  const formatted = new Intl.DateTimeFormat('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function formatFechaCorta(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export default async function ClienteGastoPage({
  searchParams,
}: {
  searchParams: Promise<{ pago?: string; pagoCcId?: string }>;
}) {
  const estado = await obtenerEstadoCuenta();

  if (!estado.autenticado || !estado.perfil) {
    redirect('/ingresar');
  }

  if (estado.perfil.rol !== 'comercio') {
    redirect('/cliente');
  }

  const sp = await searchParams;
  let estadoRetornoPago: string | null = null;
  if (sp.pago === 'retorno' && sp.pagoCcId?.trim()) {
    const conc = await conciliarPagoCuentaCorrienteEnServidor(sp.pagoCcId.trim());
    if (conc.ok) {
      estadoRetornoPago = conc.data.estado;
    }
  }

  const res = await obtenerGastoMensualComercio();

  if (!res.ok) {
    if (
      res.error.code === 'FORBIDDEN' ||
      res.error.code === 'ROL_NO_AUTORIZADO' ||
      res.error.code === 'NO_AUTORIZADO'
    ) {
      redirect('/cliente');
    }

    return (
      <section className="flex flex-col gap-6">
        <header>
          <h1 className="text-[20px] font-bold text-ink-primary">Gasto del mes</h1>
          <p className="text-sm text-ink-secondary">Resumen de tu cuenta corriente mensual.</p>
        </header>
        <ErrorBanner message={res.error.message} />
        <Link
          href="/cliente"
          className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
        >
          Volver a Inicio
        </Link>
      </section>
    );
  }

  const data = res.data;
  const cc = data.cuentaCorriente ?? null;
  const pagosRecientes = data.pagosRecientes ?? [];
  const badgeActual = ESTADO_CUENTA_BADGE[data.mesActualEstado];
  const mesesAnteriores = data.meses.filter((mes) => !mes.esMesActual);
  const sinMovimientos =
    data.meses.length === 0 &&
    data.mesActualEnvios === 0 &&
    (!cc || (cc.saldoDeudorCentavos === 0 && cc.saldoAFavorCentavos === 0));

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Gasto del mes</h1>
        <p className="text-sm text-ink-secondary">Resumen de tu cuenta corriente mensual.</p>
      </header>

      {estadoRetornoPago === 'aprobado' && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[12px] border border-status-success/30 bg-status-success/10 px-3.5 py-3 text-sm font-medium text-status-success"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>¡Pago acreditado! Tu cupo de cuenta corriente ya fue actualizado.</span>
        </div>
      )}

      {(estadoRetornoPago === 'rechazado' || estadoRetornoPago === 'cancelado') && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] border border-status-error/30 bg-status-error/10 px-3.5 py-3 text-sm font-medium text-status-error"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>El pago no fue aprobado. Tu saldo deudor no cambió.</span>
        </div>
      )}

      {estadoRetornoPago === 'pendiente' && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[12px] border border-brand-ocre bg-brand-ocre/20 px-3.5 py-3 text-sm font-medium text-ink-primary"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Tu pago está pendiente de confirmación en Mercado Pago.</span>
        </div>
      )}

      {cc && (
        <div className="flex flex-col gap-3 rounded-[20px] border border-border-hairline bg-surface-raised p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink-secondary">Saldo deudor total</p>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                cc.estado === 'habilitada'
                  ? cc.porcentajeUsado >= cc.umbralAvisoPct
                    ? 'bg-status-warning text-on-status-warning'
                    : 'bg-status-success text-on-action-primary'
                  : 'bg-status-error/15 text-status-error'
              }`}
            >
              {cc.estado === 'habilitada'
                ? 'Habilitada'
                : cc.estado === 'pausada_vencimiento'
                  ? 'Pausada por vencimiento'
                  : 'Pausada'}
            </span>
          </div>

          <p className="text-[32px] font-bold leading-none text-ink-primary">
            {formatArsFromCents(cc.saldoDeudorCentavos)}
          </p>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-base">
            <div
              className={`h-full transition-all ${
                cc.porcentajeUsado >= 100
                  ? 'bg-status-error'
                  : cc.porcentajeUsado >= cc.umbralAvisoPct
                    ? 'bg-status-warning'
                    : 'bg-status-success'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, cc.porcentajeUsado))}%` }}
            />
          </div>

          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-ink-secondary">
            <span>Tope: {formatArsFromCents(cc.topeCentavos)}</span>
            <span>Disponible: {formatArsFromCents(cc.disponibleCentavos)}</span>
            <span>Uso: {cc.porcentajeUsado}%</span>
          </div>

          {cc.saldoEnCursoCentavos > 0 && (
            <p className="text-xs text-ink-secondary">
              Incluye {formatArsFromCents(cc.saldoEnCursoCentavos)} ({cc.enviosEnCurso}{' '}
              {cc.enviosEnCurso === 1 ? 'envío en curso' : 'envíos en curso'}).
            </p>
          )}

          {cc.saldoAFavorCentavos > 0 && (
            <p
              role="status"
              className="rounded-[12px] border border-status-success/30 bg-status-success/10 px-3 py-2 text-xs font-medium text-status-success"
            >
              Tenés un saldo a favor de {formatArsFromCents(cc.saldoAFavorCentavos)}. Se descuenta
              automáticamente de tus próximos envíos.
            </p>
          )}

          {cc.devueltoCentavos > 0 && cc.ultimaDevolucionEn && (
            <p
              role="status"
              data-testid="aviso-devolucion-cc"
              className="rounded-[12px] border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-xs font-medium text-ink-primary"
            >
              Mercado Pago devolvió {formatArsFromCents(cc.devueltoCentavos)} de tus pagos (el
              último, el {formatDateTimeAr(cc.ultimaDevolucionEn)}). Ese monto volvió a tu deuda.
            </p>
          )}

          {cc.estado !== 'habilitada' && cc.motivo && (
            <p className="rounded-[12px] bg-surface-base px-3 py-2 text-xs text-ink-secondary">
              {cc.motivo}
            </p>
          )}
        </div>
      )}

      {cc && cc.saldoDeudorCentavos > 0 && (
        <PagarCuentaPanel
          saldoPagableCentavos={cc.saldoMovimientosCentavos}
          saldoCerradoPendienteCentavos={cc.saldoCerradoPendienteCentavos}
          saldoEnCursoCentavos={cc.saldoEnCursoCentavos}
        />
      )}

      <div className="flex flex-col gap-3 rounded-[20px] border border-border-hairline bg-surface-raised p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-ink-secondary">
            {data.mesActualInicio ? formatMesLabel(data.mesActualInicio) : 'Mes en curso'}
          </p>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${badgeActual.className}`}
          >
            {badgeActual.label}
          </span>
        </div>

        <p className="text-[28px] font-bold leading-none text-ink-primary">
          {formatArsFromCents(data.mesActualCentavos)}
        </p>

        <p className="text-sm text-ink-secondary">
          {data.mesActualEnvios === 1
            ? '1 envío o cargo registrado en el período.'
            : `${data.mesActualEnvios} envíos o cargos registrados en el período.`}
        </p>
      </div>

      {sinMovimientos ? (
        <div className="flex flex-col items-center gap-3 rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-6 text-center">
          <Receipt className="h-8 w-8 text-ink-secondary" aria-hidden="true" />
          <p className="text-base font-semibold text-ink-primary">
            Todavía no tenés movimientos en tu cuenta corriente.
          </p>
          <p className="text-sm text-ink-secondary">
            Cuando completes un envío o se impute un cargo, va a aparecer en este resumen.
          </p>
          <Link
            href="/cliente"
            className="mt-2 flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
          >
            Pedir moto
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <h2 className="text-base font-bold text-ink-primary">Meses anteriores</h2>

          {mesesAnteriores.length === 0 ? (
            <p className="rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-sm text-ink-secondary">
              Todavía no tenés períodos cerrados anteriores.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {mesesAnteriores.map((mes) => {
                const badge = ESTADO_CUENTA_BADGE[mes.estado];
                const pagadoParcial =
                  typeof mes.pagadoCentavos === 'number' &&
                  mes.pagadoCentavos > 0 &&
                  typeof mes.pendienteCentavos === 'number' &&
                  mes.pendienteCentavos > 0;
                return (
                  <li
                    key={mes.mesInicio}
                    className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink-primary">
                        {formatMesLabel(mes.mesInicio)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {mes.vencido && (
                          <span className="rounded-full bg-status-error/15 px-2.5 py-1 text-xs font-semibold text-status-error">
                            Vencido
                          </span>
                        )}
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xl font-bold text-ink-primary">
                        {formatArsFromCents(mes.totalCentavos)}
                      </span>
                      <span className="text-xs text-ink-secondary">
                        {mes.cantidadEnvios === 1
                          ? '1 envío/cargo'
                          : `${mes.cantidadEnvios} envíos/cargos`}
                      </span>
                    </div>

                    {pagadoParcial && (
                      <p className="text-xs font-medium text-ink-secondary">
                        Pagado: {formatArsFromCents(mes.pagadoCentavos!)} · Pendiente:{' '}
                        <strong className="text-ink-primary">
                          {formatArsFromCents(mes.pendienteCentavos!)}
                        </strong>
                      </p>
                    )}

                    {(mes.fechaVencimiento || mes.facturadoEn || mes.pagadoEn || mes.referencia) && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-border-hairline pt-2 text-xs text-ink-secondary">
                        {mes.fechaVencimiento && mes.estado !== 'pagado' && (
                          <span>Vence: {formatFechaCorta(mes.fechaVencimiento)}</span>
                        )}
                        {mes.facturadoEn && (
                          <span>Facturado: {formatDateTimeAr(mes.facturadoEn)} hs</span>
                        )}
                        {mes.pagadoEn && (
                          <span>Pagado: {formatDateTimeAr(mes.pagadoEn)} hs</span>
                        )}
                        {mes.referencia && <span>Ref.: {mes.referencia}</span>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {pagosRecientes.length > 0 && (
            <div className="mt-2 flex flex-col gap-2">
              <h2 className="text-base font-bold text-ink-primary">Pagos recientes</h2>
              <ul className="flex flex-col gap-2">
                {pagosRecientes.map((pago) => {
                  // F-19 (REV-F18-O03): un pago devuelto o contracargado no figura como acreditado.
                  const devueltoEntero =
                    pago.estado === 'aprobado' &&
                    pago.montoDevueltoCentavos >= pago.montoCentavos;
                  const devueltoParcial =
                    pago.estado === 'aprobado' && !devueltoEntero && pago.montoDevueltoCentavos > 0;
                  const pBadge =
                    pago.estado === 'aprobado' && pago.contracargo
                      ? { label: 'Contracargo', className: 'bg-status-error/15 text-status-error' }
                      : devueltoEntero
                        ? { label: 'Devuelto', className: 'bg-status-warning text-on-status-warning' }
                        : ESTADO_PAGO_CC_BADGE[pago.estado];
                  return (
                    <li
                      key={pago.id}
                      data-testid="pago-reciente"
                      className="flex items-center justify-between gap-2 rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-ink-primary">
                          {formatArsFromCents(pago.montoCentavos)}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          {formatDateTimeAr(pago.acreditadoEn ?? pago.creadoEn)} hs
                        </p>
                        {devueltoParcial && !pago.contracargo && (
                          <p className="text-xs font-semibold text-ink-primary">
                            Devuelto {formatArsFromCents(pago.montoDevueltoCentavos)}
                          </p>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${pBadge.className}`}
                      >
                        {pBadge.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <Link
            href="/cliente/envios"
            className="mt-1 flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-sm font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
          >
            Ver Mis envíos
          </Link>
        </div>
      )}
    </section>
  );
}
