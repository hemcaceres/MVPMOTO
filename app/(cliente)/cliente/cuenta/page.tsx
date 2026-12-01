import { AvisosCuentaCard } from '@/components/notificaciones/avisos-cuenta-card';
import { SignOutPushButton } from '@/components/notificaciones/sign-out-push-button';
import { obtenerDatosComercio, obtenerEstadoCuenta } from '@/modules/cuentas/queries';
import { obtenerEstadoPushUsuarioAction } from '@/modules/notificaciones/actions';

export const dynamic = 'force-dynamic';

export default async function ClienteCuentaPage() {
  const [estado, estadoPush] = await Promise.all([
    obtenerEstadoCuenta(),
    obtenerEstadoPushUsuarioAction(),
  ]);
  if (!estado.autenticado || !estado.perfil) return null;

  const comercio =
    estado.perfil.rol === 'comercio' ? await obtenerDatosComercio(estado.userId) : null;
  const pushActivo = estadoPush.ok ? estadoPush.data.activa : false;

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Cuenta</h1>
        <p className="text-sm text-ink-secondary">
          {estado.perfil.rol === 'comercio' ? 'Cuenta de comercio' : 'Cuenta particular'}
        </p>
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

        {comercio && (
          <>
            <div className="border-t border-border-hairline pt-3">
              <p className="text-xs text-ink-secondary">Comercio</p>
              <p className="text-base font-semibold text-ink-primary">
                {comercio.nombre_comercio}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">Dirección</p>
              <p className="text-base text-ink-primary">{comercio.direccion}</p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">CUIT</p>
              <p className="font-mono text-base text-ink-primary">{comercio.cuit}</p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">Condición frente al IVA</p>
              <p className="text-base text-ink-primary">{comercio.condicion_iva}</p>
            </div>
          </>
        )}
      </div>

      <AvisosCuentaCard initialActivo={pushActivo} />

      <SignOutPushButton />
    </section>
  );
}
