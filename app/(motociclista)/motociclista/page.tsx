import Link from 'next/link';
import { CoatiIllustration, CoatiLogo } from '@/components/coati-illustration';
import { obtenerDatosMotociclista, obtenerEstadoCuenta } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function MotociclistaInicioPage() {
  const estado = await obtenerEstadoCuenta();
  if (!estado.autenticado || !estado.perfil) return null;

  const { motociclista } = await obtenerDatosMotociclista(estado.userId);
  const datosCompletos = motociclista?.datos_privados_completos ?? false;

  return (
    <section className="flex flex-col gap-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CoatiLogo className="h-10 w-10 shrink-0" />
          <div>
            <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
              Hola, {estado.perfil.nombre}
            </h1>
            <p className="text-xs text-ink-secondary">Modo repartidor · Puerto Iguazú</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
            datosCompletos
              ? 'bg-status-success/15 text-status-success'
              : 'bg-surface-raised text-ink-secondary'
          }`}
        >
          {datosCompletos ? 'Cuenta habilitada' : 'Faltan datos'}
        </span>
      </header>

      <div className="flex flex-col items-center rounded-[20px] border border-border-hairline bg-surface-raised px-4 py-8 text-center">
        <CoatiIllustration
          className="mb-4 h-28 w-36"
          label="Coatí de motoMandado listo para repartir"
        />
        <h2 className="text-[20px] font-bold text-ink-primary">Estás no disponible</h2>
        <p className="mt-2 max-w-[300px] text-base text-ink-secondary">
          Próximamente vas a poder activar tu disponibilidad desde acá para recibir ofertas.
        </p>

        <div className="mt-6 w-full">
          <Link
            href="/motociclista/cuenta"
            className="flex h-[64px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-[20px] font-bold text-on-action-primary transition-opacity hover:opacity-90"
          >
            Ver mi cuenta
          </Link>
        </div>
      </div>
    </section>
  );
}
