import {
  obtenerEnvioActivoMotociclista,
  obtenerEstadoMotociclista,
  obtenerOfertasCercanas,
} from '@/modules/asignacion/queries';
import { listarCiudadesActivas } from '@/modules/ciudades/queries';
import { MotociclistaHomeClient } from './motociclista-home-client';

export const dynamic = 'force-dynamic';

export default async function MotociclistaInicioPage() {
  const [estadoMotociclista, envioActivo, ciudades] = await Promise.all([
    obtenerEstadoMotociclista(),
    obtenerEnvioActivoMotociclista(),
    listarCiudadesActivas(),
  ]);
  const primera = ciudades[0] ?? null;
  const centroMapa = primera
    ? { lat: primera.centroLat, lng: primera.centroLng, zoom: primera.zoom }
    : null;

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
      centroMapa={centroMapa}
    />
  );
}
