import { ErrorBanner } from '@/components/error-banner';
import { obtenerConfigAdmin } from '@/modules/admin/queries';
import { ConfigForm } from './config-form';
import { ZonaEditorDynamic } from './zona-editor-dynamic';

export const dynamic = 'force-dynamic';

export default async function AdminConfiguracionPage() {
  const res = await obtenerConfigAdmin();

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-bold leading-tight text-ink-primary">Configuración</h1>
        <p className="mt-1 text-base text-ink-secondary">
          Tarifas, franjas críticas, reglas de despacho y zona de servicio en Puerto Iguazú.
        </p>
      </header>

      {!res.ok ? (
        <ErrorBanner message={res.error.message} />
      ) : (
        <>
          <ConfigForm initialConfig={res.data} />
          <ZonaEditorDynamic
            initialGeojson={res.data.zonaServicioGeojson}
            initialAreaKm2={res.data.zonaAreaKm2}
          />
        </>
      )}
    </section>
  );
}
