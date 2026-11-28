import { createClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/database.types';

export type RolUsuario = Database['public']['Enums']['rol_usuario'];
export type PerfilRow = Database['public']['Tables']['perfiles']['Row'];
export type ComercioRow = Database['public']['Tables']['comercios']['Row'];
export type MotociclistaRow = Database['public']['Tables']['motociclistas']['Row'];
export type MotociclistaPrivadoRow = Database['public']['Tables']['motociclistas_privado']['Row'];

export type EstadoCuenta =
  | { autenticado: false }
  | { autenticado: true; userId: string; email: string | null; perfil: null }
  | { autenticado: true; userId: string; email: string | null; perfil: PerfilRow };

export async function obtenerEstadoCuenta(): Promise<EstadoCuenta> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { autenticado: false };
  }

  const { data: perfil } = await supabase
    .from('perfiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  return {
    autenticado: true,
    userId: user.id,
    email: user.email ?? null,
    perfil: perfil ?? null,
  };
}

export function rutaInicioPorRol(rol: RolUsuario): string {
  switch (rol) {
    case 'comercio':
    case 'particular':
      return '/cliente';
    case 'motociclista':
      return '/motociclista';
    case 'admin':
      return '/admin';
  }
}

export async function obtenerDatosComercio(perfilId: string): Promise<ComercioRow | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('comercios')
    .select('*')
    .eq('perfil_id', perfilId)
    .maybeSingle();

  return data ?? null;
}

export async function obtenerDatosMotociclista(perfilId: string): Promise<{
  motociclista: MotociclistaRow | null;
  privado: MotociclistaPrivadoRow | null;
}> {
  const supabase = await createClient();
  const [{ data: motociclista }, { data: privado }] = await Promise.all([
    supabase.from('motociclistas').select('*').eq('perfil_id', perfilId).maybeSingle(),
    supabase.from('motociclistas_privado').select('*').eq('perfil_id', perfilId).maybeSingle(),
  ]);

  return {
    motociclista: motociclista ?? null,
    privado: privado ?? null,
  };
}
