'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CreditCard } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatArsFromCents } from '@/lib/format';
import { iniciarPagoCuentaCorrienteAction } from '@/modules/cuenta-corriente/actions';

/**
 * F-18 (REV-F17-O03): sólo se paga lo ya terminado; los envíos en curso se pagan cuando terminan.
 */
export function PagarCuentaPanel({
  saldoPagableCentavos,
  saldoCerradoPendienteCentavos,
  saldoEnCursoCentavos,
}: {
  saldoPagableCentavos: number;
  saldoCerradoPendienteCentavos: number;
  saldoEnCursoCentavos: number;
}) {
  const router = useRouter();
  const sugeridoCentavos =
    saldoCerradoPendienteCentavos > 0 ? saldoCerradoPendienteCentavos : saldoPagableCentavos;
  const [montoTexto, setMontoTexto] = useState<string>(
    sugeridoCentavos > 0 ? String((sugeridoCentavos / 100).toFixed(2)).replace(/\.00$/, '') : ''
  );
  const [pending, setPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (saldoPagableCentavos <= 0) {
    if (saldoEnCursoCentavos <= 0) return null;
    return (
      <div className="rounded-[16px] border border-border-hairline bg-surface-raised p-4">
        <h2 className="text-base font-bold text-ink-primary">Pagar mi cuenta</h2>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Por ahora sólo tenés envíos en curso. Los vas a poder pagar cuando terminen.
        </p>
      </div>
    );
  }

  function parsearMontoACentavos(raw: string): number {
    const limpio = raw.trim().replace(/\s+/g, '').replace(',', '.');
    const n = Number(limpio);
    if (!Number.isFinite(n) || n <= 0) return Number.NaN;
    return Math.round(n * 100);
  }

  async function handlePagar(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const centavos = parsearMontoACentavos(montoTexto);
    if (Number.isNaN(centavos) || centavos <= 0) {
      setErrorMsg('Ingresá un monto válido mayor a cero.');
      return;
    }
    if (centavos > saldoPagableCentavos) {
      setErrorMsg(
        `El monto no puede superar lo que debés por envíos terminados (${formatArsFromCents(saldoPagableCentavos)}).`
      );
      return;
    }

    setPending(true);
    try {
      const res = await iniciarPagoCuentaCorrienteAction(centavos);
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      if (
        res.data.checkoutUrl.startsWith('http://') ||
        res.data.checkoutUrl.startsWith('https://')
      ) {
        window.location.assign(res.data.checkoutUrl);
      } else {
        router.push(res.data.checkoutUrl);
      }
    } catch {
      setErrorMsg('Sin conexión. Intentá otra vez.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={handlePagar}
      className="flex flex-col gap-3 rounded-[16px] border border-border-hairline bg-surface-raised p-4"
    >
      <div>
        <h2 className="text-base font-bold text-ink-primary">Pagar mi cuenta</h2>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Pagá el total o el monto que elijas con Mercado Pago para liberar cupo en el momento.
        </p>
        {saldoEnCursoCentavos > 0 && (
          <p className="mt-1 text-xs text-ink-secondary">
            Los envíos en curso ({formatArsFromCents(saldoEnCursoCentavos)}) se pagan cuando
            terminan.
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {saldoCerradoPendienteCentavos > 0 && (
          <button
            type="button"
            onClick={() =>
              setMontoTexto(
                String((saldoCerradoPendienteCentavos / 100).toFixed(2)).replace(/\.00$/, '')
              )
            }
            className="min-h-[40px] rounded-full border border-border-hairline bg-surface-base px-3 text-xs font-semibold text-ink-primary hover:border-ink-secondary"
          >
            Meses cerrados ({formatArsFromCents(saldoCerradoPendienteCentavos)})
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            setMontoTexto(String((saldoPagableCentavos / 100).toFixed(2)).replace(/\.00$/, ''))
          }
          className="min-h-[40px] rounded-full border border-border-hairline bg-surface-base px-3 text-xs font-semibold text-ink-primary hover:border-ink-secondary"
        >
          Envíos terminados ({formatArsFromCents(saldoPagableCentavos)})
        </button>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="input-monto-pago-cc" className="text-xs font-semibold text-ink-secondary">
          Monto a pagar (ARS)
        </label>
        <input
          id="input-monto-pago-cc"
          type="text"
          inputMode="decimal"
          value={montoTexto}
          onChange={(e) => setMontoTexto(e.target.value)}
          placeholder="Ej. 5000"
          className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3.5 text-base font-semibold text-ink-primary"
        />
      </div>

      <ErrorBanner message={errorMsg} />

      <button
        type="submit"
        disabled={pending}
        className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <CreditCard className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span>{pending ? 'Abriendo Mercado Pago…' : 'Pagar mi cuenta'}</span>
      </button>
    </form>
  );
}
