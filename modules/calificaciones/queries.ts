import { createClient } from '@/lib/supabase/server';
import type {
  CalificacionClienteItem,
  CiudadRanking,
  CiudadRankingAdmin,
  MiRankingMotociclista,
  ResumenCalificacionMotociclista,
} from './types';

function extractRpcData<T>(payload: unknown): T | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }
  const obj = payload as { ok?: unknown; data?: unknown };
  if (obj.ok !== true) {
    return null;
  }
  return obj.data as T;
}

export async function obtenerResumenMotociclista(
  motociclistaId: string
): Promise<ResumenCalificacionMotociclista | null> {
  const id = motociclistaId.trim();
  if (!id) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_resumen_calificacion_motociclista', {
    p_motociclista_id: id,
  });
  if (error) return null;
  return extractRpcData<ResumenCalificacionMotociclista>(data);
}

export async function obtenerRankingPublico(ciudadId?: string): Promise<CiudadRanking[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_ranking_motociclistas', {
    p_ciudad_id: ciudadId?.trim() || undefined,
  });
  if (error) return [];
  return extractRpcData<CiudadRanking[]>(data) ?? [];
}

export async function obtenerMiRanking(): Promise<MiRankingMotociclista | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_mi_calificacion_motociclista');
  if (error) return null;
  return extractRpcData<MiRankingMotociclista>(data);
}

export async function obtenerCalificacionesCliente(
  envioIds?: string[]
): Promise<CalificacionClienteItem[]> {
  const supabase = await createClient();
  const filtrados = envioIds?.map((id) => id.trim()).filter(Boolean);
  const { data, error } = await supabase.rpc('obtener_mis_calificaciones_cliente', {
    p_envio_ids: filtrados && filtrados.length > 0 ? filtrados : undefined,
  });
  if (error) return [];
  return extractRpcData<CalificacionClienteItem[]>(data) ?? [];
}

export async function obtenerRankingAdmin(ciudadId?: string): Promise<CiudadRankingAdmin[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_ranking_admin', {
    p_ciudad_id: ciudadId?.trim() || undefined,
  });
  if (error) return [];
  return extractRpcData<CiudadRankingAdmin[]>(data) ?? [];
}
