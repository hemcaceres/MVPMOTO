import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/lib/database.types';
import { resolverRedireccionCanonica } from '@/lib/config/redireccion';

export async function proxy(request: NextRequest) {
  // F-10 (AC-006): la dirección vieja redirige al dominio propio antes de tocar la sesión.
  const destino = resolverRedireccionCanonica(
    request.headers.get('x-forwarded-host') ?? request.headers.get('host'),
    request.nextUrl.pathname,
    request.nextUrl.search,
  );
  if (destino) {
    return NextResponse.redirect(destino, 308);
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refresca el token de sesión si está vencido.
  await supabase.auth.getUser();

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|sw\\.js|api/tareas/despachar|api/tareas/revisar-pagos-mp|api/mercadopago|api/health/dispatch|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
