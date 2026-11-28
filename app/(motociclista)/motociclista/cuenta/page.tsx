import { CheckCircle2 } from 'lucide-react';
import { SignOutButton } from '@/components/sign-out-button';
import { obtenerDatosMotociclista, obtenerEstadoCuenta } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function MotociclistaCuentaPage() {
  const estado = await obtenerEstadoCuenta();
  if (!estado.autenticado || !estado.perfil) return null;

  const { motociclista, privado } = await obtenerDatosMotociclista(estado.userId);
  const datosCompletos = motociclista?.datos_privados_completos ?? false;

  return (
    <section className="flex flex-col gap-6">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-bold text-ink-primary">Cuenta</h1>
          <p className="text-sm text-ink-secondary">Motociclista</p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            datosCompletos
              ? 'bg-status-success/15 text-status-success'
              : 'bg-surface-raised text-ink-secondary'
          }`}
        >
          {datosCompletos && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
          <span>{datosCompletos ? 'Datos privados completos' : 'Datos incompletos'}</span>
        </span>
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
          <p className="text-xs text-ink-secondary">Teléfono</p>
          <p className="text-base text-ink-primary">
            {estado.perfil.telefono || 'No informado'}
          </p>
        </div>

        {privado && (
          <>
            <div className="border-t border-border-hairline pt-3">
              <p className="text-xs text-ink-secondary">DNI</p>
              <p className="font-mono text-base text-ink-primary">{privado.dni_numero}</p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">Foto del DNI</p>
              <p className="text-sm font-medium text-status-success">
                Documento cargado en resguardo privado
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">CVU / CBU propio</p>
              <p className="font-mono text-sm break-all text-ink-primary">{privado.cvu_cbu}</p>
            </div>
          </>
        )}
      </div>

      <SignOutButton tall />
    </section>
  );
}
