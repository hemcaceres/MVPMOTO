import { notFound } from 'next/navigation';
import {
  obtenerCalificacionesCliente,
  obtenerResumenMotociclista,
} from '@/modules/calificaciones/queries';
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
  const [envio, devolucionMp, calificaciones] = await Promise.all([
    obtenerEnvioClientePorId(id),
    obtenerDevolucionMpEnvio(id),
    obtenerCalificacionesCliente([id]),
  ]);

  if (!envio) {
    notFound();
  }

  const resumenMotociclista = envio.motociclistaId
    ? await obtenerResumenMotociclista(envio.motociclistaId)
    : null;

  return (
    <SeguimientoVivoClient
      initialEnvio={envio}
      devolucionMp={devolucionMp}
      initialCalificacion={calificaciones[0] ?? null}
      initialResumenMotociclista={resumenMotociclista}
    />
  );
}
