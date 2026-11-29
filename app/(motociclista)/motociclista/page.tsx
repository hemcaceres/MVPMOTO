import {
  obtenerEnvioActivoMotociclista,
  obtenerEstadoMotociclista,
  obtenerOfertasCercanas,
} from '@/modules/asignacion/queries';
import { MotociclistaHomeClient } from './motociclista-home-client';

export const dynamic = 'force-dynamic';

export default async function MotociclistaInicioPage() {
  const [estadoMotociclista, envioActivo] = await Promise.all([
    obtenerEstadoMotociclista(),
    obtenerEnvioActivoMotociclista(),
  ]);

  if (!estadoMotociclista) {
    return null;
  }

  const ofertas =
    estadoMotociclista.disponible && !envioActivo
      ? await obtenerOfertasCercanas()
      : [];

  return (
    <MotociclistaHomeClient
      initialEstado={estadoMotociclista}
      initialOfertas={ofertas}
      initialEnvioActivo={envioActivo}
    />
  );
}
