import { SignOutButton } from '@/components/sign-out-button';
import { obtenerEstadoCuenta } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function AdminCuentaPage() {
  const estado = await obtenerEstadoCuenta();
  if (!estado.autenticado || !estado.perfil) return null;

  return (
    <section className="flex max-w-[520px] flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Cuenta de Administrador</h1>
        <p className="text-sm text-ink-secondary">Datos persistidos de tu sesión.</p>
      </header>

      <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
        <div>
          <p className="text-xs text-ink-secondary">Nombre</p>
          <p className="text-base font-semibold text-ink-primary">{estado.perfil.nombre}</p>
        </div>
        {estado.email && (
          <div>
            <p className="text-xs text-ink-secondary">Email</p>
            <p className="text-base text-ink-primary">{estado.email}</p>
          </div>
        )}
        <div>
          <p className="text-xs text-ink-secondary">Rol</p>
          <p className="text-base text-ink-primary">Administrador</p>
        </div>
      </div>

      <SignOutButton />
    </section>
  );
}
