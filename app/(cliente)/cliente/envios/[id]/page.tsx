import { notFound } from 'next/navigation';
import { obtenerEnvioClientePorId } from '@/modules/envios/queries';
import { obtenerDevolucionMpEnvio } from '@/modules/pagos/queries';
import { SeguimientoVivoClient } from './seguimiento-vivo-client';

export const dynamic = 'force-dynamic';

export default async function ClienteEnvioSeguimientoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [envio, devolucionMp] = await Promise.all([
    obtenerEnvioClientePorId(id),
    obtenerDevolucionMpEnvio(id),
  ]);

  if (!envio) {
    notFound();
  }

  return <SeguimientoVivoClient initialEnvio={envio} devolucionMp={devolucionMp} />;
}
