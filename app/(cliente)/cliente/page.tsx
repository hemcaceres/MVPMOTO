import Link from 'next/link';
import { CoatiIllustration, CoatiLogo } from '@/components/coati-illustration';
import { obtenerDatosComercio, obtenerEstadoCuenta } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function ClienteInicioPage() {
  const estado = await obtenerEstadoCuenta();
  if (!estado.autenticado || !estado.perfil) return null;

  const comercio =
    estado.perfil.rol === 'comercio' ? await obtenerDatosComercio(estado.userId) : null;

  return (
    <section className="flex flex-col gap-6">
      <header className="flex items-center gap-3">
        <CoatiLogo className="h-10 w-10 shrink-0" />
        <div>
          <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
            {comercio ? comercio.nombre_comercio : `Hola, ${estado.perfil.nombre}`}
          </h1>
          <p className="text-xs text-ink-secondary">
            {comercio ? comercio.direccion : 'Puerto Iguazú'}
          </p>
        </div>
      </header>

      <div className="flex flex-col items-center rounded-[20px] border border-border-hairline bg-surface-raised px-4 py-8 text-center">
        <CoatiIllustration
          className="mb-4 h-28 w-36"
          label="Coatí de motoMandado listo para llevar tu primer envío"
        />
        <h2 className="text-[20px] font-bold text-ink-primary">¿A dónde lo llevamos?</h2>
        <p className="mt-2 max-w-[300px] text-base text-ink-secondary">
          Pedí tu primer envío en menos de un minuto.
        </p>

        <div className="mt-6 w-full">
          <Link
            href="/cliente/envios"
            className="flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
          >
            Pedir moto (próximamente)
          </Link>
        </div>
      </div>
    </section>
  );
}
