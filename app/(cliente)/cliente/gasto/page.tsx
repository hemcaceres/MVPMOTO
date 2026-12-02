import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Receipt } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import { obtenerEstadoCuenta } from '@/modules/cuentas/queries';
import { obtenerGastoMensualComercio } from '@/modules/liquidacion/queries';
import type { EstadoLiquidacionComercio } from '@/modules/liquidacion/types';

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

export default async function ClienteGastoPage() {
  const estado = await obtenerEstadoCuenta();

  if (!estado.autenticado || !estado.perfil) {
    redirect('/ingresar');
  }

  if (estado.perfil.rol !== 'comercio') {
    redirect('/cliente');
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
  const badgeActual = ESTADO_CUENTA_BADGE[data.mesActualEstado];
  const mesesAnteriores = data.meses.filter((mes) => !mes.esMesActual);
  const sinMovimientos = data.meses.length === 0 && data.mesActualEnvios === 0;

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Gasto del mes</h1>
        <p className="text-sm text-ink-secondary">Resumen de tu cuenta corriente mensual.</p>
      </header>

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

        <p className="text-[32px] font-bold leading-none text-ink-primary">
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
                return (
                  <li
                    key={mes.mesInicio}
                    className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink-primary">
                        {formatMesLabel(mes.mesInicio)}
                      </span>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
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

                    {(mes.facturadoEn || mes.pagadoEn || mes.referencia) && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-border-hairline pt-2 text-xs text-ink-secondary">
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
