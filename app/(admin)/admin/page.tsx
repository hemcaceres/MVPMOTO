import { obtenerEstadoCuenta } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const estado = await obtenerEstadoCuenta();
  if (!estado.autenticado || !estado.perfil) return null;

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-bold leading-tight text-ink-primary">
          Panel de Administración
        </h1>
        <p className="mt-1 text-base text-ink-secondary">
          Base operativa de motoMandado en Puerto Iguazú.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
          <p className="text-xs font-semibold text-ink-secondary">Estado de la plataforma</p>
          <p className="mt-1 text-lg font-bold text-status-success">Operativa</p>
          <p className="mt-1 text-sm text-ink-secondary">
            Cuentas, RLS y Storage privado activos.
          </p>
        </div>

        <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4">
          <p className="text-xs font-semibold text-ink-secondary">Administrador activo</p>
          <p className="mt-1 text-lg font-bold text-ink-primary">{estado.perfil.nombre}</p>
          {estado.email && <p className="mt-1 text-sm text-ink-secondary">{estado.email}</p>}
        </div>
      </div>
    </section>
  );
}
