'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ErrorBanner } from '@/components/error-banner';
import { cambiarEstadoCiudadAdminAction } from '@/modules/admin/actions';

export function EstadoCiudadBoton({
  ciudadId,
  nombre,
  activa,
}: {
  ciudadId: string;
  nombre: string;
  activa: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function cambiar() {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await cambiarEstadoCiudadAdminAction({ ciudadId, activa: !activa });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={cambiar}
        disabled={isPending}
        aria-label={activa ? `Pausar ${nombre}` : `Activar ${nombre}`}
        className={`min-h-[48px] rounded-[12px] px-5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 ${
          activa
            ? 'border border-border-hairline bg-surface-raised text-ink-primary'
            : 'bg-action-primary text-on-action-primary'
        }`}
      >
        {isPending ? 'Guardando…' : activa ? 'Pausar ciudad' : 'Activar ciudad'}
      </button>
      <ErrorBanner message={errorMsg} />
    </div>
  );
}
