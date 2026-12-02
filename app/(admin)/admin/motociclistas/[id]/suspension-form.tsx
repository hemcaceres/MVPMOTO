'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { actualizarSuspensionMotociclistaAction } from '@/modules/admin/actions';

export function SuspensionMotociclistaForm({
  perfilId,
  suspendidoAdmin,
  tieneSuspensionTemporal,
  envioActivo,
}: {
  perfilId: string;
  suspendidoAdmin: boolean;
  tieneSuspensionTemporal: boolean;
  envioActivo: { id: string; estado: string } | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [motivo, setMotivo] = useState('');
  const [levantarTemporal, setLevantarTemporal] = useState(tieneSuspensionTemporal);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const estaSuspendido = suspendidoAdmin || tieneSuspensionTemporal;

  function ejecutar(nuevoSuspendidoAdmin: boolean) {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!motivo.trim()) {
      setErrorMsg('Ingresá un motivo para registrar la acción.');
      return;
    }

    startTransition(async () => {
      const res = await actualizarSuspensionMotociclistaAction({
        perfilId,
        suspendidoAdmin: nuevoSuspendidoAdmin,
        levantarSuspensionTemporal: !nuevoSuspendidoAdmin ? levantarTemporal : false,
        motivo: motivo.trim(),
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      setMotivo('');
      setSuccessMsg(
        nuevoSuspendidoAdmin
          ? 'Motociclista suspendido correctamente.'
          : 'Motociclista reactivado correctamente.'
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
      <div>
        <h2 className="text-lg font-bold text-ink-primary">Gestión de suspensión</h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Suspender desactiva la disponibilidad y expira ofertas pendientes.
        </p>
      </div>

      {!suspendidoAdmin && envioActivo && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] border border-status-warning bg-status-warning/20 px-3.5 py-3 text-sm font-medium text-on-status-warning"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>
            Este motociclista tiene un envío activo en curso ({envioActivo.estado}). Si lo
            suspendés, su envío actual no se modifica, pero no recibirá nuevas ofertas.
          </span>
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

      {estaSuspendido && (
        <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-[12px] border border-border-hairline bg-surface-base px-3.5 py-2 text-sm text-ink-primary">
          <input
            type="checkbox"
            checked={levantarTemporal}
            onChange={(e) => setLevantarTemporal(e.target.checked)}
            className="h-5 w-5 accent-action-primary"
          />
          <span>Levantar también suspensión temporal (24 h) si está vigente</span>
        </label>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="moto-suspension-motivo" className="text-xs font-semibold text-ink-secondary">
          Motivo obligatorio
        </label>
        <textarea
          id="moto-suspension-motivo"
          rows={2}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Explicá el motivo de la suspensión o reactivación…"
          className="w-full rounded-[12px] border border-border-hairline bg-surface-base p-3 text-sm text-ink-primary placeholder:text-ink-disabled"
        />
      </div>

      <div className="flex flex-wrap gap-3">
        {!suspendidoAdmin && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => ejecutar(true)}
            className="min-h-[48px] flex-1 rounded-[12px] bg-status-error px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isPending ? 'Procesando…' : 'Suspender'}
          </button>
        )}

        {estaSuspendido && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => ejecutar(false)}
            className="min-h-[48px] flex-1 rounded-[12px] bg-status-success px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isPending ? 'Procesando…' : 'Reactivar'}
          </button>
        )}
      </div>
    </div>
  );
}
