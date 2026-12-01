'use client';

import { useTransition } from 'react';
import { LogOut } from 'lucide-react';
import { bajaPushAntesDeCerrarSesion } from '@/lib/notificaciones/push-client';
import { cerrarSesion } from '@/modules/cuentas/actions';

export function SignOutPushButton({
  className = '',
  tall = false,
}: {
  className?: string;
  tall?: boolean;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => {
        startTransition(async () => {
          await bajaPushAntesDeCerrarSesion();
          await cerrarSesion();
        });
      }}
      className={`inline-flex w-full items-center justify-center gap-2 rounded-[12px] border border-border-hairline bg-surface-raised px-4 font-semibold text-ink-primary transition-colors hover:bg-border-hairline/50 disabled:opacity-60 ${
        tall ? 'min-h-[56px] text-base' : 'min-h-[48px] text-base'
      } ${className}`}
    >
      <LogOut className="h-5 w-5" aria-hidden="true" />
      <span>{isPending ? 'Saliendo…' : 'Salir'}</span>
    </button>
  );
}
