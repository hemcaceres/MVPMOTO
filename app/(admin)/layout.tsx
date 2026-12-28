import { redirect } from 'next/navigation';
import { AdminShell, type NavItem } from '@/components/app-shell';
import { SincronizarPushSesion } from '@/components/notificaciones/sincronizar-push-sesion';
import { obtenerEstadoCuenta, rutaInicioPorRol } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({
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

  if (estado.perfil.rol !== 'admin') {
    redirect(rutaInicioPorRol(estado.perfil.rol));
  }

  const navItems: NavItem[] = [
    { href: '/admin', label: 'Resumen', icon: 'home' },
    { href: '/admin/envios', label: 'Envíos', icon: 'truck' },
    { href: '/admin/motociclistas', label: 'Motociclistas', icon: 'users' },
    { href: '/admin/liquidaciones', label: 'Liquidaciones', icon: 'wallet' },
    { href: '/admin/ranking', label: 'Ranking', icon: 'star' },
    { href: '/admin/ciudades', label: 'Ciudades', icon: 'map' },
    { href: '/admin/configuracion', label: 'Configuración', icon: 'settings' },
    { href: '/admin/cuenta', label: 'Cuenta', icon: 'user' },
  ];

  return (
    <AdminShell navItems={navItems} adminName={estado.perfil.nombre}>
      <SincronizarPushSesion perfilId={estado.perfil.id} />
      {children}
    </AdminShell>
  );
}
