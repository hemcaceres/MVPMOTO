import { obtenerEstadoCuenta } from '@/modules/cuentas/queries';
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

  const [comercio, destinosRecientes, enviosActivos, ciudades] = await Promise.all([
    rol === 'comercio' ? obtenerOrigenComercio() : Promise.resolve(null),
    obtenerDestinosRecientes(5),
    listarEnviosActivosCliente(),
    listarCiudadesActivas(),
  ]);

  return (
    <ClientePedidoFlow
      rol={rol}
      perfilNombre={estado.perfil.nombre}
      perfilTelefono={estado.perfil.telefono ?? ''}
      comercio={comercio}
      destinosRecientes={destinosRecientes}
      enviosActivos={enviosActivos}
      ciudades={ciudades}
    />
  );
}
