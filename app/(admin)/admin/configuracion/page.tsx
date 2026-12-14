import Link from 'next/link';
import { ErrorBanner } from '@/components/error-banner';
import { obtenerConfigAdmin } from '@/modules/admin/queries';
import { ConfigForm } from './config-form';

export const dynamic = 'force-dynamic';

export default async function AdminConfiguracionPage() {
  const res = await obtenerConfigAdmin();

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-bold leading-tight text-ink-primary">Configuración</h1>
        <p className="mt-1 text-base text-ink-secondary">
          Reglas de despacho, expiraciones, suspensiones y PIN, iguales para todas las ciudades.
          Las tarifas, franjas críticas y zonas se editan en{' '}
          <Link href="/admin/ciudades" className="font-semibold text-ink-primary underline">
            Ciudades
          </Link>
          .
        </p>
      </header>

      {!res.ok ? <ErrorBanner message={res.error.message} /> : <ConfigForm initialConfig={res.data} />}
    </section>
  );
}
