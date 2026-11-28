import { redirect } from 'next/navigation';
import { obtenerEstadoCuenta, rutaInicioPorRol } from '@/modules/cuentas/queries';
import { IngresarForm } from './ingresar-form';

export const dynamic = 'force-dynamic';

export default async function IngresarPage() {
  const estado = await obtenerEstadoCuenta();

  if (estado.autenticado) {
    redirect(estado.perfil ? rutaInicioPorRol(estado.perfil.rol) : '/elegir-rol');
  }

  return <IngresarForm />;
}
