import Link from 'next/link';
import { CoatiIllustration } from '@/components/coati-illustration';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import { obtenerGananciasMotociclista } from '@/modules/liquidacion/queries';

export const dynamic = 'force-dynamic';

function formatFechaBa(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatRangoSemanaBa(inicio: string, fin: string): string {
  const pIni = inicio.split('-');
  const pFin = fin.split('-');
  if (pIni.length !== 3 || pFin.length !== 3) return `${inicio} - ${fin}`;
  return `${pIni[2]}/${pIni[1]} al ${pFin[2]}/${pFin[1]}`;
}

export default async function MotociclistaGananciasPage() {
  const res = await obtenerGananciasMotociclista(50, 0);

  if (!res.ok) {
    return (
      <section className="flex flex-col gap-6">
        <header>
          <h1 className="text-[20px] font-bold text-ink-primary">Ganancias</h1>
          <p className="text-sm text-ink-secondary">Tu resumen por día y por semana.</p>
        </header>
        <ErrorBanner message={res.error.message} />
        <Link
          href="/motociclista"
          className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
        >
          Volver a Inicio
        </Link>
      </section>
    );
  }

  const data = res.data;
  const sinActividad =
    data.viajes.length === 0 &&
    data.porDia.length === 0 &&
    data.pendienteCentavos === 0 &&
    data.transferidoCentavos === 0;

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Ganancias</h1>
        <p className="text-sm text-ink-secondary">
          Tu resumen por día y por semana en horario de Buenos Aires.
        </p>
      </header>

      {sinActividad ? (
        <div className="flex flex-col items-center rounded-[20px] border border-border-hairline bg-surface-raised px-4 py-8 text-center">
          <CoatiIllustration className="mb-4 h-28 w-36" label="Todavía no registraste viajes" />
          <p className="text-base font-semibold text-ink-primary">Todavía no hiciste viajes.</p>
          <p className="mt-1 text-sm text-ink-secondary">
            Cuando completes tu primer envío, vas a ver tus ganancias acá.
          </p>
          <Link
            href="/motociclista"
            className="mt-5 flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
          >
            Volver a Inicio
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <p className="text-xs font-medium text-ink-secondary">Hoy</p>
              <p className="mt-1 text-[24px] font-bold leading-tight text-ink-primary">
                {formatArsFromCents(data.hoyCentavos)}
              </p>
            </div>

            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <p className="text-xs font-medium text-ink-secondary">Esta semana</p>
              <p className="mt-1 text-[24px] font-bold leading-tight text-ink-primary">
                {formatArsFromCents(data.semanaActualCentavos)}
              </p>
            </div>

            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <p className="text-xs font-medium text-ink-secondary">
                Pendiente de transferencia
              </p>
              <p className="mt-1 text-[22px] font-bold leading-tight text-ink-primary">
                {formatArsFromCents(data.pendienteCentavos)}
              </p>
            </div>

            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <p className="text-xs font-medium text-ink-secondary">Transferido</p>
              <p className="mt-1 text-[22px] font-bold leading-tight text-brand-selva">
                {formatArsFromCents(data.transferidoCentavos)}
              </p>
            </div>
          </div>

          {data.porDia.length > 0 && (
            <div className="flex flex-col gap-3">
              <h2 className="text-base font-bold text-ink-primary">Por día</h2>
              <ul className="flex flex-col gap-2">
                {data.porDia.map((dia) => (
                  <li
                    key={dia.fecha}
                    className="flex items-center justify-between gap-3 rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink-primary">
                        {formatFechaBa(dia.fecha)}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {dia.cantidadViajes === 1
                          ? '1 movimiento'
                          : `${dia.cantidadViajes} movimientos`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-bold text-ink-primary">
                        {formatArsFromCents(dia.totalCentavos)}
                      </p>
                      {dia.transferidoCentavos > 0 && dia.pendienteCentavos === 0 ? (
                        <p className="text-[11px] font-semibold text-brand-selva">Transferido</p>
                      ) : dia.pendienteCentavos > 0 && dia.transferidoCentavos === 0 ? (
                        <p className="text-[11px] text-ink-secondary">Pendiente</p>
                      ) : (
                        <p className="text-[11px] text-ink-secondary">
                          Pend. {formatArsFromCents(dia.pendienteCentavos)}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.porSemana.length > 0 && (
            <div className="flex flex-col gap-3">
              <h2 className="text-base font-bold text-ink-primary">Por semana</h2>
              <ul className="flex flex-col gap-2">
                {data.porSemana.map((sem) => (
                  <li
                    key={sem.semanaInicio}
                    className="flex items-center justify-between gap-3 rounded-[12px] border border-border-hairline bg-surface-raised px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink-primary">
                        Semana {formatRangoSemanaBa(sem.semanaInicio, sem.semanaFin)}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {sem.cantidadViajes === 1
                          ? '1 movimiento'
                          : `${sem.cantidadViajes} movimientos`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-bold text-ink-primary">
                        {formatArsFromCents(sem.totalCentavos)}
                      </p>
                      {sem.transferidoCentavos > 0 && sem.pendienteCentavos === 0 ? (
                        <p className="text-[11px] font-semibold text-brand-selva">Transferido</p>
                      ) : (
                        <p className="text-[11px] text-ink-secondary">
                          Pend. {formatArsFromCents(sem.pendienteCentavos)}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <h2 className="text-base font-bold text-ink-primary">Historial de viajes</h2>
            <ul className="flex flex-col gap-3">
              {data.viajes.map((viaje) => {
                const tienePlus =
                  viaje.tipo === 'ganancia_motociclista' &&
                  ((typeof viaje.recargoCentavos === 'number' && viaje.recargoCentavos > 0) ||
                    Boolean(viaje.enFranjaCritica));
                const esCancelacion = viaje.tipo === 'cargo_cancelacion';
                const esAjuste = viaje.tipo === 'ajuste';

                return (
                  <li
                    key={viaje.movimientoId}
                    className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            viaje.transferido
                              ? 'bg-status-success text-on-action-primary'
                              : 'border border-border-hairline bg-surface-base text-ink-secondary'
                          }`}
                        >
                          {viaje.transferido ? 'Transferido' : 'Pendiente'}
                        </span>

                        {tienePlus && (
                          <span className="rounded-full bg-status-warning px-2.5 py-0.5 text-xs font-semibold text-on-status-warning">
                            {typeof viaje.recargoCentavos === 'number' && viaje.recargoCentavos > 0
                              ? `Plus +${formatArsFromCents(viaje.recargoCentavos)}`
                              : 'Plus'}
                          </span>
                        )}

                        {esCancelacion && (
                          <span className="rounded-full border border-border-hairline bg-surface-base px-2.5 py-0.5 text-xs font-semibold text-ink-primary">
                            Cargo de cancelación
                          </span>
                        )}

                        {esAjuste && (
                          <span className="rounded-full border border-border-hairline bg-surface-base px-2.5 py-0.5 text-xs font-semibold text-ink-primary">
                            Ajuste
                          </span>
                        )}
                      </div>

                      <span className="text-base font-bold text-ink-primary">
                        {formatArsFromCents(viaje.signedCentavos)}
                      </span>
                    </div>

                    <p className="text-xs text-ink-secondary">
                      {formatDateTimeAr(viaje.creadoEn)} hs
                    </p>

                    {viaje.origenDireccion && viaje.destinoDireccion && (
                      <p className="text-sm text-ink-primary">
                        {viaje.origenDireccion} → {viaje.destinoDireccion}
                      </p>
                    )}

                    {esAjuste && viaje.nota && (
                      <p className="text-xs text-ink-secondary">{viaje.nota}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <Link
            href="/motociclista"
            className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-base font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
          >
            Volver a Inicio
          </Link>
        </>
      )}
    </section>
  );
}
