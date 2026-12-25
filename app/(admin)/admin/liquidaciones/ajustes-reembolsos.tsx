'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckCircle2, RefreshCcw } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents, formatDateTimeAr } from '@/lib/format';
import {
  crearAjusteMovimientoAction,
  reintentarReembolsoAction,
} from '@/modules/admin/actions';
import type {
  MovimientoAdminItem,
  ReembolsoAdminItem,
  SentidoMovimientoAdmin,
} from '@/modules/admin/types';
import { EstadoReembolsoBadge } from '../_components/admin-badges';

/** REV-F18-O03: nombres legibles de los tipos de asiento del libro. */
const ETIQUETA_TIPO_MOVIMIENTO: Record<string, string> = {
  ganancia_motociclista: 'Ganancia del motociclista',
  comision: 'Comisión',
  cargo_cuenta_corriente: 'Cargo de cuenta corriente',
  cargo_cancelacion: 'Cargo por cancelación',
  pago_cuenta_corriente: 'Pago de cuenta corriente',
  devolucion_pago_cuenta_corriente: 'Devolución de pago',
  ajuste: 'Ajuste',
};

export type CuentaAjusteOption = {
  perfilId: string;
  label: string;
};

export function AjustesMovimientosPanel({
  cuentas,
  movimientos,
}: {
  cuentas: CuentaAjusteOption[];
  movimientos: MovimientoAdminItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [perfilId, setPerfilId] = useState(cuentas[0]?.perfilId ?? '');
  const [sentido, setSentido] = useState<SentidoMovimientoAdmin>('haber');
  const [montoPesos, setMontoPesos] = useState('');
  const [nota, setNota] = useState('');
  const [envioId, setEnvioId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const parsedPesos = Number(montoPesos.replace(',', '.'));
    const montoCentavos = Math.round(parsedPesos * 100);

    if (!perfilId.trim()) {
      setErrorMsg('Seleccioná un comercio o motociclista.');
      return;
    }
    if (!Number.isFinite(montoCentavos) || montoCentavos <= 0) {
      setErrorMsg('El monto debe ser mayor a cero.');
      return;
    }
    if (!nota.trim()) {
      setErrorMsg('Ingresá una nota explicando el motivo del ajuste.');
      return;
    }

    startTransition(async () => {
      const res = await crearAjusteMovimientoAction({
        perfilId: perfilId.trim(),
        sentido,
        montoCentavos,
        nota: nota.trim(),
        envioId: envioId.trim() || null,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      setMontoPesos('');
      setNota('');
      setEnvioId('');
      setSuccessMsg('Ajuste registrado en movimientos (append-only).');
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
      >
        <div>
          <h2 className="text-lg font-bold text-ink-primary">Nuevo ajuste manual</h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Inserta un asiento append-only tipo <code>ajuste</code> con fecha actual.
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

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor="ajuste-perfil" className="text-xs font-semibold text-ink-secondary">
              Cuenta (Comercio o Motociclista)
            </label>
            {cuentas.length > 0 ? (
              <select
                id="ajuste-perfil"
                value={perfilId}
                onChange={(e) => setPerfilId(e.target.value)}
                className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
              >
                {cuentas.map((c) => (
                  <option key={c.perfilId} value={c.perfilId}>
                    {c.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="ajuste-perfil"
                type="text"
                value={perfilId}
                onChange={(e) => setPerfilId(e.target.value)}
                placeholder="UUID de perfil"
                className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
              />
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ajuste-sentido" className="text-xs font-semibold text-ink-secondary">
              Sentido
            </label>
            <select
              id="ajuste-sentido"
              value={sentido}
              onChange={(e) => setSentido(e.target.value as SentidoMovimientoAdmin)}
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
            >
              <option value="haber">Haber (a favor)</option>
              <option value="debe">Debe (cargo)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ajuste-monto" className="text-xs font-semibold text-ink-secondary">
              Monto (ARS)
            </label>
            <input
              id="ajuste-monto"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={montoPesos}
              onChange={(e) => setMontoPesos(e.target.value)}
              placeholder="Ej: 1500"
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor="ajuste-nota" className="text-xs font-semibold text-ink-secondary">
              Nota obligatoria
            </label>
            <input
              id="ajuste-nota"
              type="text"
              required
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Motivo del ajuste manual…"
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ajuste-envio" className="text-xs font-semibold text-ink-secondary">
              Envío ID (opcional)
            </label>
            <input
              id="ajuste-envio"
              type="text"
              value={envioId}
              onChange={(e) => setEnvioId(e.target.value)}
              placeholder="UUID del envío"
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="min-h-[48px] w-fit rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isPending ? 'Registrando ajuste…' : 'Registrar ajuste'}
        </button>
      </form>

      <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
        <h3 className="text-lg font-bold text-ink-primary">Últimos movimientos</h3>
        {movimientos.length === 0 ? (
          <p className="mt-2 text-sm text-ink-secondary">Sin movimientos recientes.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-[12px] border border-border-hairline bg-surface-base">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-raised text-xs font-semibold text-ink-secondary">
                  <th className="px-3 py-2.5">Fecha</th>
                  <th className="px-3 py-2.5">Cuenta</th>
                  <th className="px-3 py-2.5">Tipo / Sentido</th>
                  <th className="px-3 py-2.5">Nota</th>
                  <th className="px-3 py-2.5 text-right">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {movimientos.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2.5 text-xs text-ink-secondary">
                      {formatDateTimeAr(m.creadoEn)}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-ink-primary">
                      {m.perfilNombre ?? '—'}
                      {m.perfilRol ? ` (${m.perfilRol})` : ''}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-ink-primary">
                      {ETIQUETA_TIPO_MOVIMIENTO[m.tipo] ?? m.tipo} · <strong>{m.sentido}</strong>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-ink-secondary">{m.nota ?? '—'}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-ink-primary">
                      {formatArsFromCents(m.montoCentavos)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function ReembolsosPanel({ items }: { items: ReembolsoAdminItem[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleReintentar(r: ReembolsoAdminItem) {
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await reintentarReembolsoAction({
        reembolsoId: r.id,
        motivo: 'Reintento manual desde panel admin',
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      setSuccessMsg(
        `Reembolso reencolado con idempotency_key intacta (${res.data.idempotencyKey}).`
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
          No hay reembolsos para el filtro seleccionado.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((r) => (
            <div
              key={r.id}
              className={`flex flex-col gap-3 rounded-[12px] border p-4 lg:flex-row lg:items-center lg:justify-between ${
                r.estado === 'fallido'
                  ? 'border-status-error/40 bg-status-error/5'
                  : 'border-border-hairline bg-surface-raised'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-bold text-ink-primary">
                    {r.clienteNombre} · {formatArsFromCents(r.montoCentavos)}
                  </p>
                  <EstadoReembolsoBadge estado={r.estado} />
                </div>
                <p className="mt-1 text-xs text-ink-secondary">
                  Motivo: {r.motivo} · Intentos: {r.intentos} · {formatDateTimeAr(r.creadoEn)}
                </p>
                <p className="mt-1 break-all font-mono text-xs text-ink-secondary">
                  idempotency_key: {r.idempotencyKey}
                </p>
                {r.errorDetalle && (
                  <p className="mt-1 text-xs font-medium text-status-error">{r.errorDetalle}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/admin/envios/${r.envioId}`}
                  className="inline-flex min-h-[48px] items-center rounded-[12px] border border-border-hairline bg-surface-base px-3.5 text-xs font-semibold text-ink-primary hover:bg-surface-raised"
                >
                  Ver envío
                </Link>

                {r.estado === 'fallido' && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleReintentar(r)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-action-primary px-4 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <RefreshCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Reintentar reembolso</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
