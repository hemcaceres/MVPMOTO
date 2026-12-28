'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Package,
  Receipt,
  User,
  Wallet,
  Truck,
  Users,
  Settings,
  MapPinned,
  Star,
} from 'lucide-react';
import { CoatiLogo } from '@/components/coati-illustration';
import { SignOutButton } from '@/components/sign-out-button';
import { MARCA } from '@/lib/marca';

export type NavIconName =
  | 'home'
  | 'package'
  | 'receipt'
  | 'user'
  | 'wallet'
  | 'truck'
  | 'users'
  | 'settings'
  | 'map'
  | 'star';

export type NavItem = {
  href: string;
  label: string;
  icon: NavIconName;
};

const ICON_MAP: Record<NavIconName, React.ComponentType<{ className?: string }>> = {
  home: Home,
  package: Package,
  receipt: Receipt,
  user: User,
  wallet: Wallet,
  truck: Truck,
  users: Users,
  settings: Settings,
  map: MapPinned,
  star: Star,
};

export function MobileShell({
  children,
  navItems,
  riderMode = false,
}: {
  children: React.ReactNode;
  navItems: NavItem[];
  riderMode?: boolean;
}) {
  const pathname = usePathname();

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-surface-base">
      <main className="flex-1 px-4 pt-5 pb-24">{children}</main>

      <nav
        aria-label="Navegación principal"
        className="fixed bottom-0 left-1/2 z-40 w-full max-w-[480px] -translate-x-1/2 border-t border-border-hairline bg-surface-base/95 backdrop-blur"
      >
        <ul className="flex items-stretch justify-around px-2 py-1.5">
          {navItems.map((item) => {
            const Icon = ICON_MAP[item.icon];
            const isActive =
              pathname === item.href ||
              (item.href !== '/cliente' &&
                item.href !== '/motociclista' &&
                pathname.startsWith(item.href));

            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-1 rounded-[12px] px-2 py-1.5 text-xs font-semibold transition-colors ${
                    riderMode ? 'min-h-[56px]' : 'min-h-[48px]'
                  } ${
                    isActive
                      ? 'bg-surface-raised text-ink-primary'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

export function AdminShell({
  children,
  navItems,
  adminName,
}: {
  children: React.ReactNode;
  navItems: NavItem[];
  adminName: string;
}) {
  const pathname = usePathname();

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[1200px] bg-surface-base md:flex">
      <aside className="flex flex-col justify-between border-b border-border-hairline bg-surface-raised p-4 md:w-64 md:shrink-0 md:border-r md:border-b-0">
        <div>
          <div className="flex items-center gap-3 pb-4">
            <CoatiLogo className="h-9 w-9 shrink-0" />
            <div>
              <p className="text-base font-bold text-ink-primary">{MARCA}</p>
              <p className="text-xs text-ink-secondary">Panel Administrador</p>
            </div>
          </div>

          <nav aria-label="Navegación de administración">
            <ul className="flex flex-wrap gap-1.5 md:flex-col">
              {navItems.map((item) => {
                const Icon = ICON_MAP[item.icon];
                const isActive =
                  pathname === item.href ||
                  (item.href !== '/admin' && pathname.startsWith(item.href));

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex min-h-[48px] items-center gap-3 rounded-[12px] px-3 text-sm font-semibold transition-colors ${
                        isActive
                          ? 'bg-action-primary text-on-action-primary'
                          : 'text-ink-secondary hover:bg-surface-base hover:text-ink-primary'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>

        <div className="mt-4 border-t border-border-hairline pt-4">
          <p className="mb-2 truncate text-xs text-ink-secondary">
            Sesión: <strong className="text-ink-primary">{adminName}</strong>
          </p>
          <SignOutButton />
        </div>
      </aside>

      <main className="flex-1 p-4 md:p-6">{children}</main>
    </div>
  );
}
