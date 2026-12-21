'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckCircle2, History, Landmark } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatDateTimeAr } from '@/lib/format';
import { actualizarDatosCobroAction } from '@/modules/pagos-motociclista/actions';
import type { DatosCobroMotociclistaData } from '@/modules/pagos-motociclista/types';
import {
  normalizarCvuCbu,
  validarDatosCobro,
} from '@/modules/pagos-motociclista/validation';

type FieldErrors = {
  cvuCbu?: string;
  alias?: string;
  titularNombre?: string;
  cuilCuit?: string;
};

const CAMBIO_LABELS: Record<string, string> = {
  fecha: 'Fecha',
  cvu_cbu: 'CBU/CVU',
  cvu_cbu_anterior: 'CBU/CVU anterior',
  cvu_cbu_nuevo: 'CBU/CVU nuevo',
  alias: 'Alias',
  alias_anterior: 'Alias anterior',
  alias_nuevo: 'Alias nuevo',
  titular_nombre: 'Titular',
  titular_anterior: 'Titular anterior',
  titular_nombre_anterior: 'Titular anterior',
  titular_nuevo_presente: 'Titular cargado',
  cuil_cuit: 'CUIL/CUIT',
  cuil_cuit_anterior: 'CUIL/CUIT anterior',
  cuil_cuit_nuevo: 'CUIL/CUIT nuevo',
};

function formatearLabelCambio(key: string): string {
  if (CAMBIO_LABELS[key]) return CAMBIO_LABELS[key];
  const spaced = key.replace(/_/g, ' ').trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : key;
}

function formatearValorCambio(key: string, val: unknown): string {
  if (typeof val === 'boolean') return val ? 'Sí' : 'No';
  if (typeof val === 'string' && key === 'fecha' && !Number.isNaN(Date.parse(val))) {
    return `${formatDateTimeAr(val)} hs`;
  }
  return String(val);
}

function mapearErrorACampo(code: string, message: string): FieldErrors {
  switch (code) {
    case 'CVU_CBU_INVALIDO':
      return { cvuCbu: message };
    case 'ALIAS_INVALIDO':
      return { alias: message };
    case 'TITULAR_OBLIGATORIO':
      return { titularNombre: message };
    case 'CUIL_CUIT_INVALIDO':
      return { cuilCuit: message };
    default:
      return {};
  }
}

export function DatosCobroForm({
  initialData,
}: {
  initialData: DatosCobroMotociclistaData;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [cvuCbu, setCvuCbu] = useState(initialData.cvuCbu ?? '');
  const [alias, setAlias] = useState(initialData.alias ?? '');
  const [titularNombre, setTitularNombre] = useState(initialData.titularNombre ?? '');
  const [cuilCuit, setCuilCuit] = useState(initialData.cuilCuit ?? '');

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const cvuNormalizado = normalizarCvuCbu(cvuCbu);
  const tipoDetectado =
    cvuNormalizado.length > 0
      ? cvuNormalizado.startsWith('000')
        ? 'CVU (cuenta virtual)'
        : 'CBU (cuenta bancaria)'
      : null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setFieldErrors({});

    const validacion = validarDatosCobro({
      cvuCbu,
      alias,
      titularNombre,
      cuilCuit,
    });

    if (!validacion.valido) {
      setFieldErrors(mapearErrorACampo(validacion.code, validacion.error));
      setErrorMsg(validacion.error);
      return;
    }

    startTransition(async () => {
      const res = await actualizarDatosCobroAction({
        cvuCbu: validacion.cvuCbu,
        alias: validacion.alias,
        titularNombre: validacion.titularNombre,
        cuilCuit: validacion.cuilCuit,
      });

      if (!res.ok) {
        setFieldErrors(mapearErrorACampo(res.error.code, res.error.message));
        setErrorMsg(res.error.message);
        return;
      }

      setCvuCbu(res.data.cvuCbu ?? '');
      setAlias(res.data.alias ?? '');
      setTitularNombre(res.data.titularNombre);
      setCuilCuit(res.data.cuilCuit ?? '');
      setSuccessMsg(
        res.data.cambioRegistrado
          ? 'Datos de cobro actualizados. El cambio quedó registrado para tu próximo pago.'
          : 'Datos de cobro guardados.'
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Landmark className="h-5 w-5 shrink-0 text-ink-primary" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-ink-primary">Datos de cobro</h2>
            <p className="text-xs text-ink-secondary">
              Necesitás cargar un CBU/CVU o un alias y el nombre del titular para cobrar tus pagos.
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            initialData.completos
              ? 'bg-status-success/15 text-status-success'
              : 'bg-status-warning/20 text-on-status-warning'
          }`}
        >
          {initialData.completos ? 'Completos' : 'Incompletos'}
        </span>
      </div>

      {initialData.actualizadoEn && (
        <p className="text-xs text-ink-secondary">
          Último cambio: {formatDateTimeAr(initialData.actualizadoEn)} hs
        </p>
      )}

      {(initialData.cvuCbu || initialData.alias) && (
        <div className="flex flex-col gap-1 rounded-[10px] border border-border-hairline bg-surface-base px-3 py-2 text-xs text-ink-secondary">
          {initialData.cvuCbu && (
            <p className="break-all">
              {initialData.tipo === 'cvu' ? 'CVU' : 'CBU'} guardado:{' '}
              <span className="font-mono font-medium text-ink-primary">{initialData.cvuCbu}</span>
            </p>
          )}
          {initialData.alias && (
            <p className="break-all">
              Alias guardado:{' '}
              <span className="font-mono font-medium text-ink-primary">{initialData.alias}</span>
            </p>
          )}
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

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="cobro-cvu-cbu" className="text-xs font-semibold text-ink-secondary">
              CBU o CVU (22 dígitos)
            </label>
            {tipoDetectado && (
              <span className="rounded-full border border-border-hairline bg-surface-base px-2 py-0.5 text-[11px] font-semibold text-ink-primary">
                {tipoDetectado}
              </span>
            )}
          </div>
          <input
            id="cobro-cvu-cbu"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="00000031000..."
            value={cvuCbu}
            onChange={(e) => setCvuCbu(e.target.value)}
            aria-invalid={Boolean(fieldErrors.cvuCbu)}
            className={`min-h-[48px] rounded-[12px] border bg-surface-base px-3 font-mono text-sm text-ink-primary placeholder:text-ink-disabled ${
              fieldErrors.cvuCbu ? 'border-status-error' : 'border-border-hairline'
            }`}
          />
          {fieldErrors.cvuCbu ? (
            <p className="text-xs font-medium text-status-error">{fieldErrors.cvuCbu}</p>
          ) : (
            <p className="text-xs text-ink-secondary">
              Si empieza con 000 es CVU (billetera virtual).
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cobro-alias" className="text-xs font-semibold text-ink-secondary">
            Alias (6 a 20 caracteres)
          </label>
          <input
            id="cobro-alias"
            type="text"
            autoComplete="off"
            placeholder="mi.alias.mp"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            aria-invalid={Boolean(fieldErrors.alias)}
            className={`min-h-[48px] rounded-[12px] border bg-surface-base px-3 text-sm text-ink-primary placeholder:text-ink-disabled ${
              fieldErrors.alias ? 'border-status-error' : 'border-border-hairline'
            }`}
          />
          {fieldErrors.alias ? (
            <p className="text-xs font-medium text-status-error">{fieldErrors.alias}</p>
          ) : (
            <p className="text-xs text-ink-secondary">
              Letras, números, punto y guion.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cobro-titular" className="text-xs font-semibold text-ink-secondary">
            Nombre del titular *
          </label>
          <input
            id="cobro-titular"
            type="text"
            required
            placeholder="Como figura en el banco o billetera"
            value={titularNombre}
            onChange={(e) => setTitularNombre(e.target.value)}
            aria-invalid={Boolean(fieldErrors.titularNombre)}
            className={`min-h-[48px] rounded-[12px] border bg-surface-base px-3 text-sm text-ink-primary placeholder:text-ink-disabled ${
              fieldErrors.titularNombre ? 'border-status-error' : 'border-border-hairline'
            }`}
          />
          {fieldErrors.titularNombre && (
            <p className="text-xs font-medium text-status-error">{fieldErrors.titularNombre}</p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cobro-cuil" className="text-xs font-semibold text-ink-secondary">
            CUIL / CUIT (11 dígitos)
          </label>
          <input
            id="cobro-cuil"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="20304050609"
            value={cuilCuit}
            onChange={(e) => setCuilCuit(e.target.value)}
            aria-invalid={Boolean(fieldErrors.cuilCuit)}
            className={`min-h-[48px] rounded-[12px] border bg-surface-base px-3 font-mono text-sm text-ink-primary placeholder:text-ink-disabled ${
              fieldErrors.cuilCuit ? 'border-status-error' : 'border-border-hairline'
            }`}
          />
          {fieldErrors.cuilCuit && (
            <p className="text-xs font-medium text-status-error">{fieldErrors.cuilCuit}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isPending ? 'Guardando datos…' : 'Guardar datos de cobro'}
        </button>
      </form>

      {initialData.historial.length > 0 && (
        <div className="mt-2 flex flex-col gap-2 border-t border-border-hairline pt-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Historial reciente de cambios</span>
          </div>
          <ul className="flex flex-col gap-2">
            {initialData.historial.slice(0, 5).map((item) => {
              const entries = Object.entries(item.cambios).filter(
                ([, val]) => val !== null && val !== undefined && String(val).trim() !== ''
              );
              return (
                <li
                  key={item.id}
                  className="rounded-[12px] border border-border-hairline bg-surface-base px-3 py-2 text-xs text-ink-secondary"
                >
                  <p className="font-semibold text-ink-primary">
                    {formatDateTimeAr(item.creadoEn)} hs
                  </p>
                  {entries.length > 0 && (
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {entries.map(([key, val]) => (
                        <li key={key} className="font-mono text-[11px] text-ink-secondary">
                          {formatearLabelCambio(key)}: {formatearValorCambio(key, val)}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
