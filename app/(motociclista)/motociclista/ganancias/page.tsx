import Link from 'next/link';
import { CoatiIllustration } from '@/components/coati-illustration';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import { obtenerGananciasMotociclista } from '@/modules/liquidacion/queries';
import { obtenerPagosMotociclista } from '@/modules/pagos-motociclista/queries';
import { PagosRecibidosList } from './pagos-recibidos-list';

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

function normalizarIsoSeg(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? iso : new Date(ms).toISOString();
}

function buildEstadoPagoMaps(pagosData: {
  viajesSinPagar: Array<{ fecha: string; diaBa: string; tipo: string; montoCentavos: number }>;
  pagos: Array<{
    estado: 'por_transferir' | 'pagado';
    viajes: Array<{ fecha: string; diaBa: string; tipo: string; montoCentavos: number }>;
  }>;
}) {
  const byKey = new Map<string, 'pagado' | 'por_transferir' | 'sin_pagar'>();
  const byDia = new Map<
    string,
    { pagado: number; porTransferir: number; sinPagar: number }
  >();

  const sumarDia = (
    diaBa: string,
    estado: 'pagado' | 'por_transferir' | 'sin_pagar',
    montoCentavos: number
  ) => {
    const prev = byDia.get(diaBa) ?? { pagado: 0, porTransferir: 0, sinPagar: 0 };
    if (estado === 'pagado') prev.pagado += montoCentavos;
    else if (estado === 'por_transferir') prev.porTransferir += montoCentavos;
    else prev.sinPagar += montoCentavos;
    byDia.set(diaBa, prev);
  };

  for (const v of pagosData.viajesSinPagar) {
    const key = `${normalizarIsoSeg(v.fecha)}|${v.tipo}`;
    byKey.set(key, 'sin_pagar');
    if (v.diaBa) sumarDia(v.diaBa, 'sin_pagar', v.montoCentavos);
  }
  for (const p of pagosData.pagos) {
    for (const v of p.viajes) {
      const key = `${normalizarIsoSeg(v.fecha)}|${v.tipo}`;
      byKey.set(key, p.estado);
      if (v.diaBa) sumarDia(v.diaBa, p.estado, v.montoCentavos);
    }
  }

  return { byKey, byDia };
}

function renderEstadoPeriodoLabel(totales: {
  pagado: number;
  porTransferir: number;
  sinPagar: number;
}): { text: string; className: string } {
  const pendiente = totales.sinPagar + totales.porTransferir;
  if (pendiente === 0 && totales.pagado > 0) {
    return { text: 'Transferido', className: 'text-[11px] font-semibold text-brand-selva' };
  }
  if (totales.pagado === 0 && totales.porTransferir > 0 && totales.sinPagar === 0) {
    return { text: 'Por transferir', className: 'text-[11px] font-semibold text-on-status-warning' };
  }
  if (totales.pagado === 0 && pendiente !== 0) {
    return { text: 'Sin pagar', className: 'text-[11px] text-ink-secondary' };
  }
  if (pendiente > 0) {
    return {
      text: `Sin pagar ${formatArsFromCents(pendiente)}`,
      className: 'text-[11px] text-ink-secondary',
    };
  }
  return { text: 'Sin movimientos', className: 'text-[11px] text-ink-secondary' };
}

export default async function MotociclistaGananciasPage() {
  const [res, pagosRes] = await Promise.all([
    obtenerGananciasMotociclista(50, 0),
    obtenerPagosMotociclista(50, 0),
  ]);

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
  const pagosData = pagosRes.ok ? pagosRes.data : null;
  const estadoMaps = pagosData ? buildEstadoPagoMaps(pagosData) : null;
  const pendienteMostrarCentavos = pagosData
    ? pagosData.saldoSinPagarCentavos + pagosData.porTransferirCentavos
    : data.pendienteCentavos;
  const transferidoMostrarCentavos = pagosData
    ? pagosData.pagadoCentavos
    : data.transferidoCentavos;
  const sinActividad =
    data.viajes.length === 0 &&
    data.porDia.length === 0 &&
    data.pendienteCentavos === 0 &&
    data.transferidoCentavos === 0 &&
    (!pagosData ||
      (pagosData.saldoSinPagarCentavos === 0 &&
        pagosData.porTransferirCentavos === 0 &&
        pagosData.pagadoCentavos === 0 &&
        pagosData.viajesSinPagar.length === 0 &&
        pagosData.pagos.length === 0));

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
                {formatArsFromCents(pendienteMostrarCentavos)}
              </p>
            </div>

            <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
              <p className="text-xs font-medium text-ink-secondary">Transferido</p>
              <p className="mt-1 text-[22px] font-bold leading-tight text-brand-selva">
                {formatArsFromCents(transferidoMostrarCentavos)}
              </p>
            </div>
          </div>

          {!pagosRes.ok ? (
            <ErrorBanner message={pagosRes.error.message} />
          ) : (
            pagosData && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
                  <h2 className="text-base font-bold text-ink-primary">Mis pagos</h2>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-[10px] border border-border-hairline bg-surface-base p-2.5">
                      <p className="text-[11px] font-medium text-ink-secondary">Sin pagar</p>
                      <p className="mt-0.5 text-sm font-bold text-ink-primary">
                        {formatArsFromCents(pagosData.saldoSinPagarCentavos)}
                      </p>
                    </div>
                    <div className="rounded-[10px] border border-border-hairline bg-surface-base p-2.5">
                      <p className="text-[11px] font-medium text-ink-secondary">Por transferir</p>
                      <p className="mt-0.5 text-sm font-bold text-ink-primary">
                        {formatArsFromCents(pagosData.porTransferirCentavos)}
                      </p>
                    </div>
                    <div className="rounded-[10px] border border-border-hairline bg-surface-base p-2.5">
                      <p className="text-[11px] font-medium text-ink-secondary">Pagado</p>
                      <p className="mt-0.5 text-sm font-bold text-brand-selva">
                        {formatArsFromCents(pagosData.pagadoCentavos)}
                      </p>
                    </div>
                  </div>

                  {pagosData.saldoSinPagarCentavos < 0 && (
                    <div
                      role="status"
                      className="rounded-[10px] border border-status-warning bg-status-warning/20 px-3 py-2 text-xs font-semibold text-on-status-warning"
                    >
                      Saldo a favor de motoEnvios{' '}
                      {formatArsFromCents(Math.abs(pagosData.saldoSinPagarCentavos))}. Se
                      descuenta automáticamente de tu próximo pago.
                    </div>
                  )}

                  {pagosData.viajesSinPagar.length > 0 && (
                    <div className="flex flex-col gap-2 border-t border-border-hairline pt-3">
                      <p className="text-xs font-semibold text-ink-secondary">
                        Viajes sin pagar ({pagosData.viajesSinPagar.length})
                      </p>
                      <ul className="flex flex-col gap-2">
                        {pagosData.viajesSinPagar.map((v, idx) => (
                          <li
                            key={`sp-${idx}-${v.fecha}`}
                            className="flex items-start justify-between gap-2 rounded-[10px] border border-border-hairline bg-surface-base px-3 py-2 text-xs"
                          >
                            <div className="flex flex-col gap-0.5">
                              <span className="font-semibold text-ink-primary">
                                {v.numeroComprobante ?? (v.esAjuste ? 'Ajuste' : 'Viaje')}
                              </span>
                              <span className="text-ink-secondary">
                                {formatDateTimeAr(v.fecha)} hs · {v.estadoFinal}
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
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-3">
                  <h2 className="text-base font-bold text-ink-primary">Pagos recibidos</h2>
                  <PagosRecibidosList pagos={pagosData.pagos} />
                </div>
              </div>
            )
          )}

          {data.porDia.length > 0 && (
            <div className="flex flex-col gap-3">
              <h2 className="text-base font-bold text-ink-primary">Por día</h2>
              <ul className="flex flex-col gap-2">
                {data.porDia.map((dia) => {
                  const diaF16 = estadoMaps?.byDia.get(dia.fecha);
                  const diaLabel = diaF16 ? renderEstadoPeriodoLabel(diaF16) : null;
                  return (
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
                            ? '1 viaje'
                            : `${dia.cantidadViajes} viajes`}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-bold text-ink-primary">
                          {formatArsFromCents(dia.totalCentavos)}
                        </p>
                        {diaLabel ? (
                          <p className={diaLabel.className}>{diaLabel.text}</p>
                        ) : !pagosData ? (
                          dia.transferidoCentavos > 0 && dia.pendienteCentavos === 0 ? (
                            <p className="text-[11px] font-semibold text-brand-selva">Transferido</p>
                          ) : dia.pendienteCentavos > 0 && dia.transferidoCentavos === 0 ? (
                            <p className="text-[11px] text-ink-secondary">Pendiente</p>
                          ) : (
                            <p className="text-[11px] text-ink-secondary">
                              Pend. {formatArsFromCents(dia.pendienteCentavos)}
                            </p>
                          )
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {data.porSemana.length > 0 && (
            <div className="flex flex-col gap-3">
              <h2 className="text-base font-bold text-ink-primary">Por semana</h2>
              <ul className="flex flex-col gap-2">
                {data.porSemana.map((sem) => {
                  let semF16: { pagado: number; porTransferir: number; sinPagar: number } | null =
                    null;
                  if (estadoMaps) {
                    const acc = { pagado: 0, porTransferir: 0, sinPagar: 0 };
                    let found = false;
                    for (const [diaBa, vals] of estadoMaps.byDia.entries()) {
                      if (diaBa >= sem.semanaInicio && diaBa <= sem.semanaFin) {
                        acc.pagado += vals.pagado;
                        acc.porTransferir += vals.porTransferir;
                        acc.sinPagar += vals.sinPagar;
                        found = true;
                      }
                    }
                    if (found) semF16 = acc;
                  }
                  const semLabel = semF16 ? renderEstadoPeriodoLabel(semF16) : null;
                  return (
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
                            ? '1 viaje'
                            : `${sem.cantidadViajes} viajes`}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-bold text-ink-primary">
                          {formatArsFromCents(sem.totalCentavos)}
                        </p>
                        {semLabel ? (
                          <p className={semLabel.className}>{semLabel.text}</p>
                        ) : !pagosData ? (
                          sem.transferidoCentavos > 0 && sem.pendienteCentavos === 0 ? (
                            <p className="text-[11px] font-semibold text-brand-selva">Transferido</p>
                          ) : (
                            <p className="text-[11px] text-ink-secondary">
                              Pend. {formatArsFromCents(sem.pendienteCentavos)}
                            </p>
                          )
                        ) : null}
                      </div>
                    </li>
                  );
                })}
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

                const estadoF16 = estadoMaps?.byKey.get(
                  `${normalizarIsoSeg(viaje.creadoEn)}|${viaje.tipo}`
                );
                const badgeText =
                  estadoF16 === 'pagado'
                    ? 'Transferido'
                    : estadoF16 === 'por_transferir'
                      ? 'Por transferir'
                      : estadoF16 === 'sin_pagar'
                        ? 'Sin pagar'
                        : viaje.transferido
                          ? 'Transferido'
                          : 'Pendiente';
                const badgeClass =
                  badgeText === 'Transferido'
                    ? 'bg-status-success text-on-action-primary'
                    : badgeText === 'Por transferir'
                      ? 'bg-status-warning text-on-status-warning'
                      : 'border border-border-hairline bg-surface-base text-ink-secondary';

                return (
                  <li
                    key={viaje.movimientoId}
                    className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
                        >
                          {badgeText}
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
