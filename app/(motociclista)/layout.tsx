import { redirect } from 'next/navigation';
import { MobileShell, type NavItem } from '@/components/app-shell';
import { obtenerEstadoCuenta, rutaInicioPorRol } from '@/modules/cuentas/queries';

export const dynamic = 'force-dynamic';

export default async function MotociclistaLayout({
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

  if (estado.perfil.rol !== 'motociclista') {
    redirect(rutaInicioPorRol(estado.perfil.rol));
  }

  const navItems: NavItem[] = [
    { href: '/motociclista', label: 'Inicio', icon: 'home' },
    { href: '/motociclista/ganancias', label: 'Ganancias', icon: 'wallet' },
    { href: '/motociclista/cuenta', label: 'Cuenta', icon: 'user' },
  ];

  return (
    <MobileShell navItems={navItems} riderMode>
      {children}
    </MobileShell>
  );
}
