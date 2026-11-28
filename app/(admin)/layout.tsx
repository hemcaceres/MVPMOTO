import { redirect } from 'next/navigation';
import { AdminShell, type NavItem } from '@/components/app-shell';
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
    { href: '/admin', label: 'Resumen', icon: 'truck' },
    { href: '/admin/cuenta', label: 'Cuenta', icon: 'user' },
  ];

  return (
    <AdminShell navItems={navItems} adminName={estado.perfil.nombre}>
      {children}
    </AdminShell>
  );
}
