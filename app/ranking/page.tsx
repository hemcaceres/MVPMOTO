import { redirect } from 'next/navigation';
import { obtenerEstadoCuenta } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function RankingRedirectPage() {
  const estado = await obtenerEstadoCuenta();

  if (!estado.autenticado) {
    redirect('/ingresar');
  }

  if (!estado.perfil) {
    redirect('/elegir-rol');
  }

  switch (estado.perfil.rol) {
    case 'comercio':
    case 'particular':
      redirect('/cliente/ranking');
    case 'motociclista':
      redirect('/motociclista/ranking');
    case 'admin':
      redirect('/admin/ranking');
  }
}
