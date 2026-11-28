import { redirect } from 'next/navigation';
import { obtenerEstadoCuenta, rutaInicioPorRol } from '@/modules/cuentas/queries';
import { ElegirRolFlow } from './elegir-rol-flow';

export const dynamic = 'force-dynamic';

export default async function ElegirRolPage() {
  const estado = await obtenerEstadoCuenta();

  if (!estado.autenticado) {
    redirect('/ingresar');
  }

  if (estado.perfil) {
    redirect(rutaInicioPorRol(estado.perfil.rol));
  }

  return <ElegirRolFlow userId={estado.userId} email={estado.email} />;
}
