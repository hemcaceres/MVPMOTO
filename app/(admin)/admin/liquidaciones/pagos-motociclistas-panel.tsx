'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Wallet,
} from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr, formatTimeAr } from '@/lib/format';
import {
  anularPagoMotociclistaAction,
  cerrarPagoMotociclistaAction,
  confirmarPagoMotociclistaAction,
} from '@/modules/pagos-motociclista/actions';
import type {
  AsientoSaldoAdminItem,
  DetalleSaldoMotociclistaAdminData,
  EstadoConciliacionEnvio,
  PagoMotociclistaAdminResumen,
  SaldoMotociclistaAdminItem,
} from '@/modules/pagos-motociclista/types';

function formatDiaBa(diaBa: string): string {
  const parts = diaBa.split('-');
  if (parts.length !== 3) return diaBa;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getDestinoLabel(tipo: string | null, cvuCbu: string | null, alias: string | null): string {
  if (cvuCbu) {
    const label = tipo === 'cvu' || cvuCbu.startsWith('000') ? 'CVU' : 'CBU';
    return `${label}: ${cvuCbu}`;
  }
  if (alias) return `Alias: ${alias}`;
  return 'Sin datos de cobro';
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback abajo
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const ok = await copyText(value);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-[10px] border border-border-hairline bg-surface-base px-2.5 text-xs font-semibold text-ink-primary hover:border-ink-secondary"
      aria-label={label}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-status-success" aria-hidden="true" />
          <span>Copiado</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Copiar</span>
        </>
      )}
    </button>
  );
}

function ConciliacionBadge({
  estado,
  reembolsoCentavos,
}: {
  estado: EstadoConciliacionEnvio | null;
  reembolsoCentavos: number;
}) {
  if (!estado) return null;

  switch (estado) {
    case 'cobrado':
      return (
        <span className="inline-flex items-center rounded-full bg-status-success/15 px-2 py-0.5 text-[11px] font-semibold text-status-success">
          Cobrado
        </span>
      );
    case 'reembolso_parcial':
      return (
        <span className="inline-flex items-center rounded-full bg-status-warning/25 px-2 py-0.5 text-[11px] font-semibold text-on-status-warning">
          Reembolso parcial {formatArsFromCents(reembolsoCentavos)}
        </span>
      );
    case 'reembolso_total':
      return (
        <span className="inline-flex items-center rounded-full bg-status-error/15 px-2 py-0.5 text-[11px] font-semibold text-status-error">
          Reembolso total {formatArsFromCents(reembolsoCentavos)}
        </span>
      );
    case 'cc_pendiente':
      return (
        <span className="inline-flex items-center rounded-full border border-border-hairline bg-surface-base px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
          Cuenta corriente: pendiente
        </span>
      );
    case 'cc_facturado':
      return (
        <span className="inline-flex items-center rounded-full border border-border-hairline bg-surface-base px-2 py-0.5 text-[11px] font-semibold text-ink-primary">
          Cuenta corriente: facturado
        </span>
      );
    case 'cc_pagado':
      return (
        <span className="inline-flex items-center rounded-full bg-status-success/15 px-2 py-0.5 text-[11px] font-semibold text-status-success">
          Cuenta corriente: pagado
        </span>
      );
    case 'sin_cobro_confirmado':
      return (
        <span className="inline-flex items-center rounded-full bg-status-error/15 px-2 py-0.5 text-[11px] font-semibold text-status-error">
          Sin cobro confirmado
        </span>
      );
  }
}

function agruparPorDia(asientos: AsientoSaldoAdminItem[]): Array<{
  diaBa: string;
  items: AsientoSaldoAdminItem[];
}> {
  const map = new Map<string, AsientoSaldoAdminItem[]>();
  for (const a of asientos) {
    const key = a.diaBa || 'sin-fecha';
    const list = map.get(key) ?? [];
    list.push(a);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([diaBa, items]) => ({ diaBa, items }));
}

function PagoPorTransferirCard({
  pago,
  isPending,
  onConfirmar,
  onAnular,
}: {
  pago: PagoMotociclistaAdminResumen;
  isPending: boolean;
  onConfirmar: (pagoId: string, ref: string) => void;
  onAnular: (pagoId: string, motivo: string) => void;
}) {
  const [referencia, setReferencia] = useState('');
  const [showAnular, setShowAnular] = useState(false);
  const [motivo, setMotivo] = useState('');

  const destinoPrincipal = pago.destinoCvuCbu ?? pago.destinoAlias ?? '';
  const montoStr = (pago.montoCentavos / 100).toFixed(2);

  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-status-warning bg-status-warning/10 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-flex rounded-full bg-status-warning px-2.5 py-0.5 text-xs font-semibold text-on-status-warning">
            Por transferir
          </span>
          <p className="mt-1 text-xs text-ink-secondary">
            Cerrado el {formatDateTimeAr(pago.creadoEn)} hs ·{' '}
            {pago.cantidadViajes > 0 ? `${pago.cantidadViajes} mov.` : 'Ajustes'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <p className="text-xl font-bold text-ink-primary">
            {formatArsFromCents(pago.montoCentavos)}
          </p>
          <CopyButton value={montoStr} label="Copiar monto" />
        </div>
      </div>

      {pago.avisoCambioDatosEn && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[10px] border border-status-warning bg-surface-raised px-3 py-2 text-xs font-medium text-on-status-warning"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Datos de cobro cambiados el {formatDateTimeAr(pago.avisoCambioDatosEn)} hs.
            Verificá el destino antes de transferir.
          </span>
        </div>
      )}

      <div className="grid gap-2 rounded-[10px] border border-border-hairline bg-surface-raised p-3 text-xs sm:grid-cols-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-ink-secondary">
              {pago.destinoTipo === 'cvu'
                ? 'CVU'
                : pago.destinoTipo === 'cbu'
                  ? 'CBU'
                  : 'Alias'}
            </p>
            <p className="break-all font-mono text-sm font-semibold text-ink-primary">
              {destinoPrincipal}
            </p>
          </div>
          {destinoPrincipal && (
            <CopyButton value={destinoPrincipal} label="Copiar CBU/CVU o alias" />
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-ink-secondary">Titular</p>
            <p className="text-sm font-semibold text-ink-primary">{pago.destinoTitular}</p>
            {pago.destinoCuilCuit && (
              <p className="font-mono text-[11px] text-ink-secondary">
                CUIL/CUIT: {pago.destinoCuilCuit}
              </p>
            )}
          </div>
          <CopyButton value={pago.destinoTitular} label="Copiar titular" />
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-1">
          <label
            htmlFor={`ref-op-${pago.id}`}
            className="text-xs font-semibold text-ink-secondary"
          >
            Número de operación de Mercado Pago
          </label>
          <input
            id={`ref-op-${pago.id}`}
            type="text"
            placeholder="Ej: 1234567890"
            value={referencia}
            onChange={(e) => setReferencia(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-raised px-3 font-mono text-sm text-ink-primary"
          />
        </div>
        <button
          type="button"
          disabled={isPending || !referencia.trim()}
          onClick={() => onConfirmar(pago.id, referencia.trim())}
          className="min-h-[48px] shrink-0 rounded-[12px] bg-status-success px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          Confirmar pago
        </button>
      </div>

      <div className="border-t border-border-hairline pt-2">
        {!showAnular ? (
          <button
            type="button"
            disabled={isPending}
            onClick={() => setShowAnular(true)}
            className="min-h-[44px] text-xs font-semibold text-status-error underline"
          >
            Anular este corte
          </button>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-1">
              <label
                htmlFor={`anular-motivo-${pago.id}`}
                className="text-xs font-semibold text-status-error"
              >
                Motivo de anulación (obligatorio)
              </label>
              <input
                id={`anular-motivo-${pago.id}`}
                type="text"
                placeholder="Ej: Error en monto o cambio de cuenta"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                className="min-h-[48px] rounded-[12px] border border-status-error/40 bg-surface-raised px-3 text-sm text-ink-primary"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isPending || !motivo.trim()}
                onClick={() => onAnular(pago.id, motivo.trim())}
                className="min-h-[48px] rounded-[12px] bg-status-error px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Anular
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setShowAnular(false);
                  setMotivo('');
                }}
                className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-sm font-semibold text-ink-primary"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function PagosMotociclistasPanel({
  costoMpPorcentaje,
  items,
  selectedMotoId,
  detalle,
  filtroHasta,
  fechaHasta,
  finDeAyerBaIso,
  defaultCsvDesde,
  defaultCsvHasta,
}: {
  costoMpPorcentaje: number;
  items: SaldoMotociclistaAdminItem[];
  selectedMotoId: string | null;
  detalle: DetalleSaldoMotociclistaAdminData | null;
  filtroHasta: 'ahora' | 'ayer' | 'fecha';
  fechaHasta: string;
  finDeAyerBaIso: string;
  defaultCsvDesde: string;
  defaultCsvHasta: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [csvDesde, setCsvDesde] = useState(defaultCsvDesde);
  const [csvHasta, setCsvHasta] = useState(defaultCsvHasta);

  function getHastaIsoForCerrar(): string | null {
    if (filtroHasta === 'ayer') return finDeAyerBaIso;
    if (filtroHasta === 'fecha' && /^\d{4}-\d{2}-\d{2}$/.test(fechaHasta)) {
      return new Date(`${fechaHasta}T23:59:59.999-03:00`).toISOString();
    }
    return detalle?.corteGeneradoEn ?? null;
  }

  function handleCerrarPago() {
    if (!detalle) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    startTransition(async () => {
      const res = await cerrarPagoMotociclistaAction({
        perfilId: detalle.perfilId,
        hastaIso: getHastaIsoForCerrar(),
        montoEsperadoCentavos: detalle.totales.saldoSinPagarCentavos,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        if (res.error.code === 'MONTO_CAMBIO') {
          router.refresh();
        }
        return;
      }

      setSuccessMsg(
        `Pago congelado por ${formatArsFromCents(res.data.montoCentavos)} (Por transferir). Transferí desde Mercado Pago y cargá el número de operación.`
      );
      router.refresh();
    });
  }

  function handleConfirmarPago(pagoId: string, ref: string) {
    setErrorMsg(null);
    setSuccessMsg(null);

    startTransition(async () => {
      const res = await confirmarPagoMotociclistaAction({
        pagoId,
        referenciaOperacion: ref,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      setSuccessMsg(
        `Pago confirmado (${formatArsFromCents(res.data.montoCentavos)}, Op. ${res.data.referenciaOperacion}). Se envió el aviso al motociclista.`
      );
      router.refresh();
    });
  }

  function handleAnularPago(pagoId: string, motivo: string) {
    setErrorMsg(null);
    setSuccessMsg(null);

    startTransition(async () => {
      const res = await anularPagoMotociclistaAction({ pagoId, motivo });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setSuccessMsg(
        `Pago anulado. Se liberaron ${res.data.movimientosLiberados} movimientos que volvieron a sin pagar.`
      );
      router.refresh();
    });
  }

  const csvValid =
    /^\d{4}-\d{2}-\d{2}$/.test(csvDesde) &&
    /^\d{4}-\d{2}-\d{2}$/.test(csvHasta) &&
    csvHasta >= csvDesde;
  const csvHref = `/api/admin/pagos-motociclistas/csv?desde=${encodeURIComponent(csvDesde)}&hasta=${encodeURIComponent(csvHasta)}`;

  const grupos = detalle ? agruparPorDia(detalle.asientos) : [];
  const pagosPorTransferir = detalle?.pagos.filter((p) => p.estado === 'por_transferir') ?? [];
  const pagosPagados = detalle?.pagos.filter((p) => p.estado === 'pagado') ?? [];
  const pagosAnulados = detalle?.pagos.filter((p) => p.estado === 'anulado') ?? [];

  const sinDatosCobro = Boolean(detalle && !detalle.datosCobro.completos);
  const saldoNoPositivo = Boolean(detalle && detalle.totales.saldoSinPagarCentavos <= 0);
  const disableCerrar = isPending || !detalle || sinDatosCobro || saldoNoPositivo;

  return (
    <div className="flex flex-col gap-6">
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

      {/* Listado de motociclistas con saldo sin pagar / cortes pendientes */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-ink-primary">
            Saldos sin pagar ({items.length})
          </h2>
          <span className="text-xs text-ink-secondary">
            Costo est. MP: {costoMpPorcentaje}%
          </span>
        </div>

        {items.length === 0 ? (
          <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-6 text-center text-sm text-ink-secondary">
            No hay motociclistas con saldo sin pagar ni cortes pendientes en este momento.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((item) => {
              const selected = selectedMotoId === item.perfilId;
              const esSaldoNegativo = item.saldoSinPagarCentavos < 0;
              return (
                <Link
                  key={item.perfilId}
                  href={`/admin/liquidaciones?tab=pagos&moto=${encodeURIComponent(item.perfilId)}`}
                  className={`flex flex-col gap-2 rounded-[12px] border p-4 transition-colors ${
                    selected
                      ? 'border-action-primary bg-surface-raised ring-1 ring-action-primary'
                      : 'border-border-hairline bg-surface-raised hover:border-ink-secondary'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-base font-bold text-ink-primary">{item.nombre}</span>
                      {item.trabajandoAhora && (
                        <span className="rounded-full bg-status-success/15 px-2 py-0.5 text-[11px] font-semibold text-status-success">
                          Trabajando ahora
                        </span>
                      )}
                      {item.pagosPorTransferirCount > 0 && (
                        <span className="rounded-full bg-status-warning px-2 py-0.5 text-[11px] font-semibold text-on-status-warning">
                          {item.pagosPorTransferirCount} por transferir
                        </span>
                      )}
                    </div>

                    <div className="text-right">
                      {esSaldoNegativo ? (
                        <span className="inline-flex rounded-full bg-status-warning/20 px-2.5 py-0.5 text-xs font-semibold text-on-status-warning">
                          Saldo a favor de motoEnvios{' '}
                          {formatArsFromCents(Math.abs(item.saldoSinPagarCentavos))}
                        </span>
                      ) : (
                        <p className="text-lg font-bold text-ink-primary">
                          {formatArsFromCents(item.saldoSinPagarCentavos)}
                        </p>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-ink-secondary">
                    {item.cantidadViajes === 1 ? '1 viaje' : `${item.cantidadViajes} viajes`}
                    {item.desdeEn ? ` · Desde ${formatDateTimeAr(item.desdeEn)}` : ''}
                    {item.ultimoViajeEn
                      ? ` · Último ${formatDateTimeAr(item.ultimoViajeEn)}`
                      : ''}
                  </p>

                  <p
                    className={`font-mono text-xs ${
                      item.datosCobro.completos ? 'text-ink-primary' : 'font-semibold text-status-error'
                    }`}
                  >
                    {item.datosCobro.completos
                      ? getDestinoLabel(
                          item.datosCobro.tipo,
                          item.datosCobro.cvuCbu,
                          item.datosCobro.alias
                        )
                      : 'Sin datos de cobro'}
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {item.ultimoCambioDatosEn && (
                      <span className="rounded-full bg-status-warning/20 px-2 py-0.5 text-[11px] font-semibold text-on-status-warning">
                        Datos de cobro cambiados el {formatDateTimeAr(item.ultimoCambioDatosEn)}
                      </span>
                    )}
                    {item.enviosARevisar > 0 && (
                      <span className="rounded-full bg-status-error/15 px-2 py-0.5 text-[11px] font-semibold text-status-error">
                        {item.enviosARevisar} a revisar
                      </span>
                    )}
                    {item.reembolsosPostPagoCount > 0 && (
                      <span className="rounded-full bg-status-error/15 px-2 py-0.5 text-[11px] font-semibold text-status-error">
                        {item.reembolsosPostPagoCount} reembolso post-pago
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Detalle del motociclista seleccionado */}
      {detalle && (
        <div className="flex flex-col gap-5 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-hairline pb-4">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 shrink-0 text-ink-primary" aria-hidden="true" />
              <div>
                <h3 className="text-xl font-bold text-ink-primary">{detalle.nombre}</h3>
                <p className="text-xs text-ink-secondary">
                  {detalle.datosCobro.completos
                    ? `${getDestinoLabel(
                        detalle.datosCobro.tipo,
                        detalle.datosCobro.cvuCbu,
                        detalle.datosCobro.alias
                      )} · Titular: ${detalle.datosCobro.titularNombre ?? '-'}`
                    : 'Sin datos de cobro cargados'}
                </p>
              </div>
            </div>

            {/* Filtro Hasta */}
            <form
              method="get"
              action="/admin/liquidaciones"
              className="flex flex-wrap items-end gap-2"
            >
              <input type="hidden" name="tab" value="pagos" />
              <input type="hidden" name="moto" value={detalle.perfilId} />
              <div className="flex flex-wrap gap-1.5">
                <Link
                  href={`/admin/liquidaciones?tab=pagos&moto=${encodeURIComponent(detalle.perfilId)}&corte=ahora`}
                  className={`inline-flex min-h-[44px] items-center rounded-[10px] px-3 text-xs font-semibold ${
                    filtroHasta === 'ahora'
                      ? 'bg-action-primary text-on-action-primary'
                      : 'border border-border-hairline bg-surface-base text-ink-primary'
                  }`}
                >
                  Ahora
                </Link>
                <Link
                  href={`/admin/liquidaciones?tab=pagos&moto=${encodeURIComponent(detalle.perfilId)}&corte=ayer`}
                  className={`inline-flex min-h-[44px] items-center rounded-[10px] px-3 text-xs font-semibold ${
                    filtroHasta === 'ayer'
                      ? 'bg-action-primary text-on-action-primary'
                      : 'border border-border-hairline bg-surface-base text-ink-primary'
                  }`}
                >
                  Hasta el fin de ayer
                </Link>
              </div>
              <div className="flex items-end gap-1.5">
                <input
                  type="hidden"
                  name="corte"
                  value="fecha"
                />
                <input
                  type="date"
                  name="fechaHasta"
                  aria-label="Hasta fecha (hora Buenos Aires)"
                  defaultValue={fechaHasta}
                  className="min-h-[44px] rounded-[10px] border border-border-hairline bg-surface-base px-2.5 text-xs text-ink-primary"
                />
                <button
                  type="submit"
                  className="min-h-[44px] rounded-[10px] border border-border-hairline bg-surface-base px-3 text-xs font-semibold text-ink-primary hover:border-ink-secondary"
                >
                  Aplicar
                </button>
              </div>
            </form>
          </div>

          {/* Banners de aviso */}
          {detalle.ultimoCambioDatosEn && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[12px] border border-status-warning bg-status-warning/20 px-3.5 py-3 text-sm font-medium text-on-status-warning"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                Datos de cobro cambiados el {formatDateTimeAr(detalle.ultimoCambioDatosEn)} hs.
                Revisá el destino antes de transferir.
              </span>
            </div>
          )}

          {detalle.totales.enviosARevisar > 0 && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[12px] border border-status-error/30 bg-status-error/10 px-3.5 py-3 text-sm font-medium text-status-error"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                {detalle.totales.enviosARevisar === 1
                  ? 'Hay 1 envío a revisar en conciliación.'
                  : `Hay ${detalle.totales.enviosARevisar} envíos a revisar en conciliación.`}{' '}
                No bloquea el cierre; revisalo antes de pagar.
              </span>
            </div>
          )}

          {detalle.reembolsosPostPago.length > 0 && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-[12px] border border-status-error/30 bg-status-error/10 px-3.5 py-3 text-sm text-ink-primary"
            >
              <div className="flex items-center gap-2 font-semibold text-status-error">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  {detalle.reembolsosPostPago.length === 1
                    ? '1 envío ya pagado recibió un reembolso posterior'
                    : `${detalle.reembolsosPostPago.length} envíos ya pagados recibieron reembolsos posteriores`}
                </span>
              </div>
              <ul className="flex flex-col gap-1 text-xs text-ink-secondary">
                {detalle.reembolsosPostPago.map((r) => (
                  <li key={r.reembolsoId}>
                    {r.numeroComprobante} · Reembolso{' '}
                    {formatArsFromCents(r.reembolsoMontoCentavos)} ({r.reembolsoEstado}) el{' '}
                    {formatDateTimeAr(r.reembolsoCreadoEn)} hs
                    {r.pagoReferencia ? ` · Pago Op. ${r.pagoReferencia}` : ''}
                  </li>
                ))}
              </ul>
              <Link
                href="/admin/liquidaciones?tab=ajustes"
                className="w-fit text-xs font-semibold text-status-error underline"
              >
                Cargar ajuste manual si corresponde
              </Link>
            </div>
          )}

          {/* Totales y botón Cerrar y pagar */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-[10px] border border-border-hairline bg-surface-base p-3">
              <p className="text-[11px] font-medium text-ink-secondary">Cobrado</p>
              <p className="mt-0.5 text-base font-bold text-ink-primary">
                {formatArsFromCents(detalle.totales.cobradoCentavos)}
              </p>
            </div>
            <div className="rounded-[10px] border border-border-hairline bg-surface-base p-3">
              <p className="text-[11px] font-medium text-ink-secondary">Comisión</p>
              <p className="mt-0.5 text-base font-bold text-ink-primary">
                {formatArsFromCents(detalle.totales.comisionCentavos)}
              </p>
            </div>
            <div className="rounded-[10px] border border-border-hairline bg-surface-base p-3">
              <p className="text-[11px] font-medium text-ink-secondary">A pagar</p>
              <p className="mt-0.5 text-base font-bold text-ink-primary">
                {detalle.totales.saldoSinPagarCentavos < 0
                  ? `-${formatArsFromCents(Math.abs(detalle.totales.saldoSinPagarCentavos))}`
                  : formatArsFromCents(detalle.totales.saldoSinPagarCentavos)}
              </p>
            </div>
            <div className="rounded-[10px] border border-border-hairline bg-surface-base p-3">
              <p className="text-[11px] font-medium text-ink-secondary">
                Costo est. MP ({detalle.totales.costoMpPorcentaje}%)
              </p>
              <p className="mt-0.5 text-base font-bold text-ink-primary">
                {formatArsFromCents(detalle.totales.costoMpCentavos)}
              </p>
            </div>
            <div className="rounded-[10px] border border-border-hairline bg-surface-base p-3">
              <p className="text-[11px] font-medium text-ink-secondary">Neto motoEnvios</p>
              <p className="mt-0.5 text-base font-bold text-brand-selva">
                {formatArsFromCents(detalle.totales.netoPlataformaCentavos)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-ink-secondary">
              {sinDatosCobro ? (
                <span className="font-semibold text-status-error">
                  No se puede cerrar: sin datos de cobro.
                </span>
              ) : saldoNoPositivo ? (
                <span className="font-semibold text-on-status-warning">
                  {detalle.totales.saldoSinPagarCentavos < 0
                    ? `Saldo a favor de motoEnvios ${formatArsFromCents(Math.abs(detalle.totales.saldoSinPagarCentavos))}`
                    : 'No hay saldo positivo para pagar en este corte.'}
                </span>
              ) : (
                <span>
                  {detalle.totales.cantidadViajes === 1
                    ? '1 viaje/movimiento incluido'
                    : `${detalle.totales.cantidadViajes} viajes/movimientos incluidos`}
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={disableCerrar}
              onClick={handleCerrarPago}
              className="min-h-[48px] rounded-[12px] bg-action-primary px-6 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {isPending ? 'Cerrando pago…' : 'Cerrar y pagar'}
            </button>
          </div>

          {/* Cortes agrupados por día */}
          <div className="flex flex-col gap-4">
            <h4 className="text-base font-bold text-ink-primary">
              Detalle sin pagar ({detalle.asientos.length})
            </h4>

            {grupos.length === 0 ? (
              <p className="rounded-[10px] border border-border-hairline bg-surface-base p-4 text-sm text-ink-secondary">
                No hay movimientos sin pagar hasta el corte seleccionado.
              </p>
            ) : (
              grupos.map((grupo) => (
                <div key={grupo.diaBa} className="flex flex-col gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-secondary">
                    Jornada {formatDiaBa(grupo.diaBa)}
                  </p>

                  {/* Tabla desktop */}
                  <div className="hidden overflow-x-auto rounded-[10px] border border-border-hairline md:block">
                    <table className="w-full min-w-[780px] text-left text-xs">
                      <thead className="bg-surface-base text-ink-secondary">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Hora</th>
                          <th className="px-3 py-2 font-semibold">Comprobante</th>
                          <th className="px-3 py-2 font-semibold">Ciudad</th>
                          <th className="px-3 py-2 font-semibold">Estado</th>
                          <th className="px-3 py-2 font-semibold">Conciliación</th>
                          <th className="px-3 py-2 text-right font-semibold">Cobrado</th>
                          <th className="px-3 py-2 text-right font-semibold">Comisión</th>
                          <th className="px-3 py-2 text-right font-semibold">Moto</th>
                          <th className="px-3 py-2 text-right font-semibold">MP est.</th>
                          <th className="px-3 py-2 text-right font-semibold">Neto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline bg-surface-raised">
                        {grupo.items.map((a, idx) => (
                          <tr key={`${a.movimientoId ?? a.envioId ?? idx}`}>
                            <td className="px-3 py-2 font-mono">{formatTimeAr(a.fecha)}</td>
                            <td className="px-3 py-2 font-mono font-semibold text-ink-primary">
                              {a.numeroComprobante ?? (a.esAjusteSinEnvio ? 'Ajuste' : '-')}
                            </td>
                            <td className="px-3 py-2 text-ink-secondary">
                              {a.ciudadNombre ?? '-'}
                            </td>
                            <td className="px-3 py-2 text-ink-secondary">{a.estadoFinal}</td>
                            <td className="px-3 py-2">
                              <ConciliacionBadge
                                estado={a.conciliacionEstado}
                                reembolsoCentavos={a.reembolsoCentavos}
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              {formatArsFromCents(a.cobradoCentavos)}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {formatArsFromCents(a.comisionCentavos)}
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-ink-primary">
                              <div>{formatArsFromCents(a.totalMotoCentavos)}</div>
                              {(a.plusCentavos !== 0 ||
                                a.cargoCancelacionCentavos !== 0 ||
                                a.ajusteCentavos !== 0) && (
                                <div className="text-[10px] font-normal text-ink-secondary">
                                  {a.plusCentavos > 0
                                    ? `Plus ${formatArsFromCents(a.plusCentavos)} `
                                    : ''}
                                  {a.cargoCancelacionCentavos !== 0
                                    ? `Cargo ${formatArsFromCents(a.cargoCancelacionCentavos)} `
                                    : ''}
                                  {a.ajusteCentavos !== 0
                                    ? `Aj. ${formatArsFromCents(a.ajusteCentavos)}`
                                    : ''}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {formatArsFromCents(a.costoMpCentavos)}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-brand-selva">
                              {formatArsFromCents(a.netoPlataformaCentavos)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Cards mobile */}
                  <ul className="flex flex-col gap-2 md:hidden">
                    {grupo.items.map((a, idx) => (
                      <li
                        key={`m-${a.movimientoId ?? a.envioId ?? idx}`}
                        className="flex flex-col gap-1.5 rounded-[10px] border border-border-hairline bg-surface-base p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono font-bold text-ink-primary">
                              {a.numeroComprobante ?? (a.esAjusteSinEnvio ? 'Ajuste' : '-')}
                            </p>
                            <p className="text-ink-secondary">
                              {formatTimeAr(a.fecha)} hs · {a.ciudadNombre ?? '-'} ·{' '}
                              {a.estadoFinal}
                            </p>
                          </div>
                          <span className="text-sm font-bold text-ink-primary">
                            {formatArsFromCents(a.totalMotoCentavos)}
                          </span>
                        </div>
                        <ConciliacionBadge
                          estado={a.conciliacionEstado}
                          reembolsoCentavos={a.reembolsoCentavos}
                        />
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-secondary">
                          <span>Cobrado {formatArsFromCents(a.cobradoCentavos)}</span>
                          <span>Com. {formatArsFromCents(a.comisionCentavos)}</span>
                          <span>MP est. {formatArsFromCents(a.costoMpCentavos)}</span>
                          <span className="font-semibold text-brand-selva">
                            Neto {formatArsFromCents(a.netoPlataformaCentavos)}
                          </span>
                        </div>
                        {a.nota && <p className="text-[11px] text-ink-secondary">{a.nota}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>

          {/* Pagos por transferir */}
          {pagosPorTransferir.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-border-hairline pt-4">
              <h4 className="text-base font-bold text-ink-primary">
                Pagos por transferir ({pagosPorTransferir.length})
              </h4>
              {pagosPorTransferir.map((pg) => (
                <PagoPorTransferirCard
                  key={pg.id}
                  pago={pg}
                  isPending={isPending}
                  onConfirmar={handleConfirmarPago}
                  onAnular={handleAnularPago}
                />
              ))}
            </div>
          )}

          {/* Pagos pagados */}
          {pagosPagados.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-border-hairline pt-4">
              <h4 className="text-base font-bold text-ink-primary">
                Pagos realizados ({pagosPagados.length})
              </h4>
              <ul className="flex flex-col gap-2">
                {pagosPagados.map((pg) => (
                  <li
                    key={pg.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-[10px] border border-border-hairline bg-surface-base p-3 text-xs"
                  >
                    <div>
                      <span className="inline-flex rounded-full bg-status-success px-2 py-0.5 text-[11px] font-semibold text-white">
                        Pagado
                      </span>
                      <p className="mt-1 text-ink-secondary">
                        {pg.pagadoEn ? `${formatDateTimeAr(pg.pagadoEn)} hs` : '-'}
                        {pg.referenciaOperacion ? ` · Op. ${pg.referenciaOperacion}` : ''}
                        {` · ${pg.cantidadViajes > 0 ? `${pg.cantidadViajes} mov.` : 'Ajustes'}`}
                      </p>
                      {pg.reembolsosPostPagoCount > 0 && (
                        <p className="mt-1 font-semibold text-status-error">
                          Reembolso post-pago ({pg.reembolsosPostPagoCount})
                        </p>
                      )}
                    </div>
                    <span className="text-base font-bold text-ink-primary">
                      {formatArsFromCents(pg.montoCentavos)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Pagos anulados */}
          {pagosAnulados.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-border-hairline pt-4">
              <h4 className="text-base font-bold text-ink-primary">
                Pagos anulados ({pagosAnulados.length})
              </h4>
              <ul className="flex flex-col gap-2">
                {pagosAnulados.map((pg) => (
                  <li
                    key={pg.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-[10px] border border-border-hairline bg-surface-base p-3 text-xs text-ink-secondary"
                  >
                    <div>
                      <span className="inline-flex rounded-full border border-border-hairline bg-surface-raised px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                        Anulado
                      </span>
                      <p className="mt-1">
                        {pg.anuladoEn ? `${formatDateTimeAr(pg.anuladoEn)} hs` : '-'}
                        {pg.motivoAnulacion ? ` · Motivo: ${pg.motivoAnulacion}` : ''}
                      </p>
                    </div>
                    <span className="font-semibold line-through">
                      {formatArsFromCents(pg.montoCentavos)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Bloque CSV */}
      <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
        <div>
          <h3 className="text-base font-bold text-ink-primary">Exportar pagos a CSV</h3>
          <p className="text-xs text-ink-secondary">
            Incluye nombre, titular, CBU/CVU o alias, CUIL/CUIT, monto, fecha y número de operación (sin DNI).
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="csv-desde" className="text-xs font-semibold text-ink-secondary">
              Desde
            </label>
            <input
              id="csv-desde"
              type="date"
              value={csvDesde}
              onChange={(e) => setCsvDesde(e.target.value)}
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="csv-hasta" className="text-xs font-semibold text-ink-secondary">
              Hasta
            </label>
            <input
              id="csv-hasta"
              type="date"
              value={csvHasta}
              onChange={(e) => setCsvHasta(e.target.value)}
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
            />
          </div>
          {csvValid ? (
            <a
              href={csvHref}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Descargar CSV</span>
            </a>
          ) : (
            <span className="inline-flex min-h-[48px] items-center rounded-[12px] border border-border-hairline px-5 text-sm text-ink-disabled">
              Rango inválido
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
