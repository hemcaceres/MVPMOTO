import { createClient } from '@/lib/supabase/server';
import type { CiudadActiva } from './types';
import { parsearCiudadesActivas } from './format';

export async function listarCiudadesActivas(): Promise<CiudadActiva[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('listar_ciudades_activas');
  if (error) return [];
  return parsearCiudadesActivas(data);
}
