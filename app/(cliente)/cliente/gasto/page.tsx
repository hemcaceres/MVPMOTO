import { redirect } from 'next/navigation';
import { obtenerEstadoCuenta } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function ClienteGastoPage() {
  const estado = await obtenerEstadoCuenta();

  if (!estado.autenticado || !estado.perfil) {
    redirect('/ingresar');
  }

  if (estado.perfil.rol !== 'comercio') {
    redirect('/cliente');
  }

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Gasto del mes</h1>
        <p className="text-sm text-ink-secondary">Resumen de tu cuenta corriente mensual.</p>
      </header>

      <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
        <p className="text-sm text-ink-secondary">Total acumulado del mes</p>
        <p className="mt-1 text-[32px] font-bold leading-none text-ink-primary">$0</p>
        <p className="mt-3 text-sm text-ink-secondary">
          Todavía no registraste envíos en este período.
        </p>
      </div>
    </section>
  );
}
