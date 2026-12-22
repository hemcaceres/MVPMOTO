'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, CheckCircle2, XCircle } from 'lucide-react';
import { formatArsFromCents } from '@/lib/format';
import type { PagoCcSandboxLocal } from '@/modules/cuenta-corriente/types';
import type { EnvioSandboxLocal } from '@/modules/pagos/types';
import { simularPagoCcSandboxAction, simularPagoSandboxAction } from './actions';

export function SandboxLocalClient({
  envio,
  pagoCc,
}: {
  envio?: EnvioSandboxLocal;
  pagoCc?: PagoCcSandboxLocal;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<'approved' | 'rejected' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const esCuentaCorriente = Boolean(pagoCc);
  const montoCentavos = pagoCc ? pagoCc.montoCentavos : (envio?.precioCentavos ?? 0);
  const yaNoPendiente = pagoCc
    ? pagoCc.estado !== 'pendiente'
    : envio?.estado !== 'pendiente_pago';
  const backHref = pagoCc
    ? `/cliente/gasto?pago=retorno&pagoCcId=${encodeURIComponent(pagoCc.id)}`
    : `/cliente/envios/${envio?.id ?? ''}?pago=retorno`;

  async function handleSimular(resultado: 'approved' | 'rejected') {
    if (pending) return;
    setPending(resultado);
    setErrorMsg(null);
    try {
      const res = pagoCc
        ? await simularPagoCcSandboxAction({
            pagoCcId: pagoCc.id,
            resultado,
          })
        : await simularPagoSandboxAction({
            envioId: envio!.id,
            resultado,
          });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      router.push(res.data.redirectTo);
    } catch {
      setErrorMsg('Sin conexión. Intentá otra vez.');
    } finally {
      setPending(null);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center gap-5 bg-surface-base px-4 py-8">
      <div className="flex flex-col gap-1.5">
        <span className="inline-flex w-fit items-center rounded-full bg-brand-ocre px-3 py-1 text-xs font-semibold text-on-status-warning">
          Simulador local · Mercado Pago
        </span>
        <h1 className="text-[24px] font-bold leading-tight text-ink-primary">
          {esCuentaCorriente ? 'Confirmar pago de cuenta corriente' : 'Confirmar pago del envío'}
        </h1>
        <p className="text-sm text-ink-secondary">
          Elegí cómo responder al pago para probar el retorno y el webhook en tu entorno local.
        </p>
      </div>

      <div className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
        <span className="text-xs font-semibold text-ink-secondary">
          {esCuentaCorriente ? 'Monto a acreditar' : 'Total congelado'}
        </span>
        <span className="text-[32px] font-bold leading-[1.1] text-ink-primary">
          {formatArsFromCents(montoCentavos)}
        </span>
      </div>

      {yaNoPendiente && (
        <div
          role="status"
          className="rounded-[12px] border border-border-hairline bg-surface-raised p-3 text-sm text-ink-primary"
        >
          {esCuentaCorriente
            ? 'Este pago ya no está pendiente. Podés volver a Gasto para ver tu saldo.'
            : 'Este envío ya no está pendiente de pago. Podés volver al seguimiento para ver su estado.'}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] border border-status-error/30 bg-status-error/10 p-3 text-sm font-medium text-status-error"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void handleSimular('approved')}
          className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{pending === 'approved' ? 'Procesando pago…' : 'Aprobar pago'}</span>
        </button>

        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void handleSimular('rejected')}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-status-error/30 bg-status-error/10 px-4 text-base font-semibold text-status-error transition-colors hover:bg-status-error/15 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <XCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{pending === 'rejected' ? 'Registrando rechazo…' : 'Rechazar pago'}</span>
        </button>

        <Link
          href={backHref}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-base font-semibold text-ink-primary transition-colors hover:bg-border-hairline/40"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Volver sin pagar</span>
        </Link>
      </div>
    </main>
  );
}
