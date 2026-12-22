import Link from 'next/link';
import { ErrorBanner } from '@/components/error-banner';
import { AvisosCuentaCard } from '@/components/notificaciones/avisos-cuenta-card';
import { obtenerConfigAdmin, obtenerUsoGoogleMapsAdmin } from '@/modules/admin/queries';
import { obtenerEstadoPushUsuarioAction } from '@/modules/notificaciones/actions';
import { ConfigForm } from './config-form';
import { CostoMpForm } from './costo-mp-form';
import { CuentaCorrienteConfigForm } from './cuenta-corriente-config-form';
import { UsoGoogleMapsPanel } from './uso-google-maps-panel';

export const dynamic = 'force-dynamic';

export default async function AdminConfiguracionPage() {
  const [res, usoRes, estadoPush] = await Promise.all([
    obtenerConfigAdmin(),
    obtenerUsoGoogleMapsAdmin(),
    obtenerEstadoPushUsuarioAction(),
  ]);
  const pushActivo = estadoPush.ok ? estadoPush.data.activa : false;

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

      {!res.ok ? (
        <ErrorBanner message={res.error.message} />
      ) : (
        <>
          <ConfigForm initialConfig={res.data} />
          <CuentaCorrienteConfigForm
            initialTopeGeneralCentavos={res.data.ccTopeGeneralCentavos}
            initialDiaVencimiento={res.data.ccDiaVencimiento}
            initialUmbralAvisoPct={res.data.ccUmbralAvisoPct}
          />
          <CostoMpForm initialPorcentaje={res.data.costoMpPorcentaje} />
        </>
      )}

      {!usoRes.ok ? (
        <ErrorBanner message={usoRes.error.message} />
      ) : (
        <UsoGoogleMapsPanel uso={usoRes.data} />
      )}

      <AvisosCuentaCard initialActivo={pushActivo} adminMode />
    </section>
  );
}
