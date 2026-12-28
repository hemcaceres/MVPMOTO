'use server';

import { revalidatePath } from 'next/cache';
import { dispararDespachoInmediato } from '@/lib/despacho/trigger';
import { err, ok, type Result } from '@/lib/result';
import { createClient } from '@/lib/supabase/server';
import type {
  AdvertenciaCalificacion,
  CalificacionClienteItem,
  MotivoCalificacion,
} from './types';
import { validarCalificacionInput } from './validation';

function parseRpcResult<T>(payload: unknown, fallbackMessage: string): Result<T> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return err('RPC_ERROR', fallbackMessage);
  }
  const obj = payload as {
    ok?: unknown;
    data?: unknown;
    error?: { code?: unknown; message?: unknown };
  };
  if (obj.ok === true) {
    return ok(obj.data as T);
  }
  const code = typeof obj.error?.code === 'string' ? obj.error.code : 'RPC_ERROR';
  const message =
    typeof obj.error?.message === 'string' ? obj.error.message : fallbackMessage;
  return err(code, message);
}

export async function calificarEnvioAction(input: {
  envioId: string;
  estrellas: number;
  comentario?: string;
  motivos?: MotivoCalificacion[];
}): Promise<Result<CalificacionClienteItem>> {
  const validado = validarCalificacionInput(input);
  if (!validado.ok) {
    return validado;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('calificar_envio', {
    p_envio_id: validado.data.envioId,
    p_estrellas: validado.data.estrellas,
    p_comentario: validado.data.comentario ?? undefined,
    p_motivos: validado.data.motivos,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcResult<CalificacionClienteItem>(
    data,
    'No pudimos guardar tu calificación.'
  );
  if (!parsed.ok) return parsed;

  revalidatePath(`/cliente/envios/${validado.data.envioId}`);
  revalidatePath('/cliente/envios');
  revalidatePath('/cliente/ranking');
  revalidatePath('/motociclista/ranking');
  revalidatePath('/admin/ranking');
  dispararDespachoInmediato('calificar_envio');

  return parsed;
}

export async function ocultarComentarioAction(input: {
  calificacionId: string;
  oculto: boolean;
}): Promise<
  Result<{
    id: string;
    comentario_oculto: boolean;
    comentario_oculto_en: string | null;
    comentario_oculto_por: string | null;
  }>
> {
  const id = typeof input.calificacionId === 'string' ? input.calificacionId.trim() : '';
  if (!id) {
    return err('CALIFICACION_NO_ENCONTRADA', 'No encontramos esa calificación.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('ocultar_comentario_calificacion', {
    p_calificacion_id: id,
    p_oculto: Boolean(input.oculto),
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcResult<{
    id: string;
    comentario_oculto: boolean;
    comentario_oculto_en: string | null;
    comentario_oculto_por: string | null;
  }>(data, 'No pudimos actualizar la visibilidad del comentario.');
  if (!parsed.ok) return parsed;

  revalidatePath('/cliente/ranking');
  revalidatePath('/motociclista/ranking');
  revalidatePath('/admin/ranking');

  return parsed;
}

export async function enviarAdvertenciaManualAction(input: {
  motociclistaId: string;
  mensaje?: string;
}): Promise<Result<AdvertenciaCalificacion>> {
  const motociclistaId =
    typeof input.motociclistaId === 'string' ? input.motociclistaId.trim() : '';
  if (!motociclistaId) {
    return err('MOTOCICLISTA_NO_ENCONTRADO', 'No encontramos al motociclista.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('enviar_advertencia_calificacion_admin', {
    p_motociclista_id: motociclistaId,
    p_mensaje: input.mensaje?.trim() || undefined,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcResult<AdvertenciaCalificacion>(
    data,
    'No pudimos enviar la advertencia.'
  );
  if (!parsed.ok) return parsed;

  revalidatePath('/motociclista/ranking');
  revalidatePath('/admin/ranking');
  dispararDespachoInmediato('enviar_advertencia_calificacion_admin');

  return parsed;
}
