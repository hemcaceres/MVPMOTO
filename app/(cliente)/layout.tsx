import { redirect } from 'next/navigation';
import { MobileShell, type NavItem } from '@/components/app-shell';
import { SincronizarPushSesion } from '@/components/notificaciones/sincronizar-push-sesion';
import { obtenerEstadoCuenta, rutaInicioPorRol } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function ClienteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const estado = await obtenerEstadoCuenta();

  if (!estado.autenticado) {
    redirect('/ingresar');
  }

  if (!estado.perfil) {
    redirect('/elegir-rol');
  }

  if (estado.perfil.rol !== 'comercio' && estado.perfil.rol !== 'particular') {
    redirect(rutaInicioPorRol(estado.perfil.rol));
  }

  const navItems: NavItem[] = [
    { href: '/cliente', label: 'Inicio', icon: 'home' },
    { href: '/cliente/envios', label: 'Mis envíos', icon: 'package' },
    ...(estado.perfil.rol === 'comercio'
      ? [{ href: '/cliente/gasto', label: 'Gasto', icon: 'receipt' as const }]
      : []),
    { href: '/cliente/ranking', label: 'Ranking', icon: 'star' },
    { href: '/cliente/cuenta', label: 'Cuenta', icon: 'user' },
  ];

  return (
    <MobileShell navItems={navItems}>
      <SincronizarPushSesion perfilId={estado.perfil.id} />
      {children}
    </MobileShell>
  );
}
