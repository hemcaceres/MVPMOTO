import { notFound } from 'next/navigation';
import { obtenerEnvioClientePorId } from '@/modules/envios/queries';
import { SeguimientoVivoClient } from './seguimiento-vivo-client';

export const dynamic = 'force-dynamic';

export default async function ClienteEnvioSeguimientoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const envio = await obtenerEnvioClientePorId(id);

  if (!envio) {
    notFound();
  }

  return <SeguimientoVivoClient initialEnvio={envio} />;
}
