'use client';

import { useState, useTransition } from 'react';
import { Eye, ShieldCheck } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { obtenerUrlFotoDniAction } from '@/modules/admin/actions';

export function DniViewer({
  perfilId,
  tieneFoto,
}: {
  perfilId: string;
  tieneFoto: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [expiresInSec, setExpiresInSec] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleVerDni() {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await obtenerUrlFotoDniAction(perfilId);
      if (!res.ok) {
        setSignedUrl(null);
        setErrorMsg(res.error.message);
        return;
      }
      setSignedUrl(res.data.signedUrl);
      setExpiresInSec(res.data.expiresInSec);
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-base p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink-primary">Foto de DNI (solo lectura)</p>
          <p className="text-xs text-ink-secondary">
            {tieneFoto
              ? 'Se genera una URL firmada temporal de 60 segundos y se registra en auditoría.'
              : 'Este motociclista todavía no cargó su foto de DNI.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleVerDni}
          disabled={isPending || !tieneFoto}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-action-primary px-4 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          <span>{isPending ? 'Generando acceso…' : signedUrl ? 'Actualizar DNI' : 'Ver DNI'}</span>
        </button>
      </div>

      <ErrorBanner message={errorMsg} />

      {signedUrl && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-status-success">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Acceso temporal activo ({expiresInSec ?? 60} s).</span>
          </div>
          <div className="overflow-hidden rounded-[12px] border border-border-hairline bg-surface-raised">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={signedUrl}
              alt="Documento de identidad del motociclista"
              onError={() =>
                setErrorMsg(
                  'No pudimos cargar la imagen del DNI (puede haber expirado o no existir en el almacenamiento).'
                )
              }
              className="max-h-[360px] w-full object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
