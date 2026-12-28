import { obtenerEstadoCuenta } from '@/modules/cuentas/queries';
import { obtenerResumenCuentaCorrienteComercio } from '@/modules/cuenta-corriente/queries';
import { obtenerResumenMotociclista } from '@/modules/calificaciones/queries';
import type { ResumenCalificacionMotociclista } from '@/modules/calificaciones/types';
import {
  listarEnviosActivosCliente,
  obtenerDestinosRecientes,
  obtenerOrigenComercio,
} from '@/modules/envios/queries';
import { listarCiudadesActivas } from '@/modules/ciudades/queries';
import { ClientePedidoFlow } from './cliente-pedido-flow';

export const dynamic = 'force-dynamic';

export default async function ClienteInicioPage() {
  const estado = await obtenerEstadoCuenta();
  if (!estado.autenticado || !estado.perfil) return null;

  const rol = estado.perfil.rol === 'comercio' ? 'comercio' : 'particular';

  const [comercio, destinosRecientes, enviosActivos, ciudades, cuentaCorrienteRes] =
    await Promise.all([
      rol === 'comercio' ? obtenerOrigenComercio() : Promise.resolve(null),
      obtenerDestinosRecientes(5),
      listarEnviosActivosCliente(),
      listarCiudadesActivas(),
      rol === 'comercio' ? obtenerResumenCuentaCorrienteComercio() : Promise.resolve(null),
    ]);

  const motoIds = Array.from(
    new Set(
      enviosActivos
        .map((e) => e.motociclistaId)
        .filter((id): id is string => Boolean(id))
    )
  );
  const resumenesLista =
    motoIds.length > 0
      ? await Promise.all(motoIds.map((id) => obtenerResumenMotociclista(id)))
      : [];
  const resumenesMotociclistas: Record<string, ResumenCalificacionMotociclista> = {};
  for (const r of resumenesLista) {
    if (r) resumenesMotociclistas[r.motociclista_id] = r;
  }

  return (
    <ClientePedidoFlow
      rol={rol}
      perfilNombre={estado.perfil.nombre}
      perfilTelefono={estado.perfil.telefono ?? ''}
      comercio={comercio}
      destinosRecientes={destinosRecientes}
      enviosActivos={enviosActivos}
      ciudades={ciudades}
      cuentaCorriente={cuentaCorrienteRes?.ok ? cuentaCorrienteRes.data : null}
      resumenesMotociclistas={resumenesMotociclistas}
    />
  );
}
