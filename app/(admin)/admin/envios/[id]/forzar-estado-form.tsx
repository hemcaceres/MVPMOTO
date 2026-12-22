'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents } from '@/lib/format';
import { forzarEstadoAdminAction } from '@/modules/admin/actions';
import type { EstadoEnvioAdmin } from '@/modules/admin/types';

type Props = {
  envioId: string;
  estadoActual: EstadoEnvioAdmin;
  tipoCliente: 'comercio' | 'particular';
  precioCentavos: number;
  cargoCancelacionCentavos: number;
  tienePagoAprobado: boolean;
  tieneReembolsoPrevio: boolean;
};

const DESTINOS_POR_ESTADO: Partial<Record<EstadoEnvioAdmin, EstadoEnvioAdmin[]>> = {
  pendiente_pago: ['cancelado'],
  buscando: ['cancelado'],
  aceptado: ['buscando', 'entregado', 'no_entregado', 'cancelado'],
  retirado: ['entregado', 'no_entregado', 'cancelado'],
};

const LABEL_DESTINO: Record<EstadoEnvioAdmin, string> = {
  pendiente_pago: 'Pendiente de pago',
  buscando: 'Volver a buscando (liberar moto)',
  aceptado: 'Aceptado',
  retirado: 'Retirado',
  entregado: 'Entregado',
  no_entregado: 'No entregado',
  cancelado: 'Cancelado',
};

type OpcionReembolso = 'ninguno' | 'parcial' | 'total';

export function ForzarEstadoForm({
  envioId,
  estadoActual,
  tipoCliente,
  precioCentavos,
  cargoCancelacionCentavos,
  tienePagoAprobado,
  tieneReembolsoPrevio,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const destinos = DESTINOS_POR_ESTADO[estadoActual] ?? [];
  const esEstadoFinal = destinos.length === 0;

  const [estadoDestino, setEstadoDestino] = useState<EstadoEnvioAdmin>(
    destinos[0] ?? 'cancelado'
  );
  const [motivo, setMotivo] = useState('');
  const [liquidar, setLiquidar] = useState<boolean>(destinos[0] === 'entregado');
  const [opcionReembolso, setOpcionReembolso] = useState<OpcionReembolso>('ninguno');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (esEstadoFinal) {
    return (
      <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
        <h2 className="text-lg font-bold text-ink-primary">Forzar estado</h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Este envío ya está en estado final ({estadoActual}). No se puede cambiar el estado desde
          aquí; si necesitás corregir saldos, registrá un ajuste manual.
        </p>
        <Link
          href="/admin/liquidaciones?tab=ajustes"
          className="mt-3 inline-flex min-h-[48px] items-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-sm font-semibold text-ink-primary hover:bg-surface-raised"
        >
          Ir a ajustes manuales
        </Link>
      </div>
    );
  }

  const permiteLiquidar =
    estadoDestino === 'entregado' ||
    estadoDestino === 'no_entregado' ||
    (estadoActual === 'aceptado' && estadoDestino === 'cancelado');

  const permiteReembolsoParticular =
    estadoDestino === 'cancelado' &&
    tienePagoAprobado &&
    !tieneReembolsoPrevio;

  const permiteReembolsoParcial =
    permiteReembolsoParticular && estadoActual === 'aceptado';

  const montoParcialCentavos = Math.max(0, precioCentavos - cargoCancelacionCentavos);

  function handleDestinoChange(nuevoDestino: EstadoEnvioAdmin) {
    setEstadoDestino(nuevoDestino);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (nuevoDestino === 'buscando') {
      setLiquidar(false);
      setOpcionReembolso('ninguno');
    } else if (nuevoDestino === 'entregado' || nuevoDestino === 'no_entregado') {
      setLiquidar(true);
      setOpcionReembolso('ninguno');
    } else if (nuevoDestino === 'cancelado') {
      setLiquidar(false);
      setOpcionReembolso('ninguno');
    }
  }

  function handleOpcionReembolsoChange(opcion: OpcionReembolso) {
    setOpcionReembolso(opcion);
    if (opcion === 'parcial') {
      setLiquidar(true);
    } else if (opcion === 'total') {
      setLiquidar(false);
    }
  }

  function handleLiquidarChange(checked: boolean) {
    setLiquidar(checked);
    if (permiteReembolsoParticular && estadoActual === 'aceptado') {
      if (checked && opcionReembolso === 'total') {
        setOpcionReembolso('parcial');
      } else if (!checked && opcionReembolso === 'parcial') {
        setOpcionReembolso('total');
      }
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!motivo.trim()) {
      setErrorMsg('Ingresá un motivo para justificar el cambio de estado.');
      return;
    }

    const reembolsarFinal =
      permiteReembolsoParticular && opcionReembolso !== 'ninguno';
    const liquidarFinal = permiteLiquidar ? liquidar : false;

    startTransition(async () => {
      const res = await forzarEstadoAdminAction({
        envioId,
        estadoDestino,
        motivo: motivo.trim(),
        liquidar: liquidarFinal,
        reembolsar: reembolsarFinal,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      const detalleReembolso =
        res.data.reembolsoId && res.data.montoReembolsoCentavos !== null
          ? ` Se encoló un reembolso por ${formatArsFromCents(res.data.montoReembolsoCentavos)}.`
          : '';
      setSuccessMsg(
        `Estado actualizado de ${res.data.estadoAnterior} a ${res.data.estadoNuevo}.${detalleReembolso}`
      );
      setMotivo('');
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
    >
      <div>
        <h2 className="text-lg font-bold text-ink-primary">Forzar estado del envío</h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Toda transición manual queda registrada en auditoría y eventos del envío.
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

      <div className="flex flex-col gap-1">
        <label htmlFor="forzar-estado-destino" className="text-xs font-semibold text-ink-secondary">
          Estado destino
        </label>
        <select
          id="forzar-estado-destino"
          value={estadoDestino}
          onChange={(e) => handleDestinoChange(e.target.value as EstadoEnvioAdmin)}
          className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm font-semibold text-ink-primary"
        >
          {destinos.map((d) => (
            <option key={d} value={d}>
              {LABEL_DESTINO[d]}
            </option>
          ))}
        </select>
      </div>

      {permiteLiquidar && (
        <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-[12px] border border-border-hairline bg-surface-base px-3.5 py-2 text-sm text-ink-primary">
          <input
            type="checkbox"
            checked={liquidar}
            onChange={(e) => handleLiquidarChange(e.target.checked)}
            className="h-5 w-5 accent-action-primary"
          />
          <span>
            <strong>Liquidar envío</strong>{' '}
            <span className="text-ink-secondary">
              {estadoDestino === 'cancelado'
                ? `(cobrar cargo de cancelación de ${formatArsFromCents(cargoCancelacionCentavos)})`
                : '(acreditar ganancia al motociclista y cargo a cuenta corriente si aplica)'}
            </span>
          </span>
        </label>
      )}

      {estadoActual === 'retirado' && estadoDestino === 'cancelado' && (
        <p className="rounded-[12px] border border-border-hairline bg-surface-base px-3.5 py-2.5 text-xs text-ink-secondary">
          En cancelaciones desde <strong>retirado</strong> no se liquida automáticamente. Si
          corresponde compensar al motociclista, registrá un ajuste manual en Liquidaciones.
        </p>
      )}

      {estadoDestino === 'cancelado' && (tipoCliente === 'particular' || tienePagoAprobado) && (
        <div className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-base p-3.5">
          <p className="text-xs font-semibold text-ink-secondary">
            {tipoCliente === 'comercio'
              ? 'Reembolso por Mercado Pago (Comercio)'
              : 'Reembolso al cliente Particular'}
          </p>

          {!tienePagoAprobado ? (
            <p className="text-sm text-ink-secondary">
              No hay un pago aprobado para reembolsar en este envío.
            </p>
          ) : tieneReembolsoPrevio ? (
            <p className="text-sm text-ink-secondary">
              Ya existe un reembolso registrado para el pago principal; no se puede generar otro.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-[12px] border border-border-hairline px-3 py-2 text-sm text-ink-primary">
                <input
                  type="radio"
                  name="opcion-reembolso"
                  value="ninguno"
                  checked={opcionReembolso === 'ninguno'}
                  onChange={() => handleOpcionReembolsoChange('ninguno')}
                  className="h-4 w-4 accent-action-primary"
                />
                <span>Sin reembolso</span>
              </label>

              {permiteReembolsoParcial && (
                <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-[12px] border border-border-hairline px-3 py-2 text-sm text-ink-primary">
                  <input
                    type="radio"
                    name="opcion-reembolso"
                    value="parcial"
                    checked={opcionReembolso === 'parcial'}
                    onChange={() => handleOpcionReembolsoChange('parcial')}
                    className="h-4 w-4 accent-action-primary"
                  />
                  <span>
                    Reembolso parcial (precio − cargo de cancelación:{' '}
                    <strong>{formatArsFromCents(montoParcialCentavos)}</strong>)
                  </span>
                </label>
              )}

              <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-[12px] border border-border-hairline px-3 py-2 text-sm text-ink-primary">
                <input
                  type="radio"
                  name="opcion-reembolso"
                  value="total"
                  checked={opcionReembolso === 'total'}
                  onChange={() => handleOpcionReembolsoChange('total')}
                  className="h-4 w-4 accent-action-primary"
                />
                <span>
                  Reembolso total (<strong>{formatArsFromCents(precioCentavos)}</strong>)
                </span>
              </label>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="forzar-estado-motivo" className="text-xs font-semibold text-ink-secondary">
          Motivo obligatorio
        </label>
        <textarea
          id="forzar-estado-motivo"
          rows={3}
          required
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Explicá por qué se fuerza el estado de este envío…"
          className="w-full rounded-[12px] border border-border-hairline bg-surface-base p-3 text-sm text-ink-primary placeholder:text-ink-disabled"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="min-h-[48px] rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {isPending ? 'Aplicando cambio…' : 'Confirmar cambio de estado'}
      </button>
    </form>
  );
}
