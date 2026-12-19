'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { err, ok, type Result } from '@/lib/result';

export type EstadoPushUsuario = {
  activa: boolean;
  cantidad: number;
};

type RpcEnvelope = {
  ok?: boolean;
  data?: unknown;
  error?: {
    code?: string;
    message?: string;
  };
};

function extraerErrorRpc(payload: unknown, fallback: string): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const env = payload as RpcEnvelope;
  if (env.ok === false) {
    const code = env.error?.code ?? '';
    if (code === 'NO_AUTENTICADO') {
      return 'Tenés que ingresar para administrar tus avisos.';
    }
    if (code === 'ENDPOINT_INVALIDO') {
      return 'El navegador devolvió una dirección de avisos inválida.';
    }
    const raw = env.error?.message?.trim();
    if (raw && !/\b[A-Z][A-Z0-9_]{2,}\b/.test(raw)) {
      return raw;
    }
    return fallback;
  }
  return null;
}

export async function registrarSuscripcionPushAction(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}): Promise<Result<{ registrada: true }>> {
  const endpoint = input.endpoint.trim();
  const p256dh = input.p256dh.trim();
  const auth = input.auth.trim();
  const userAgent = input.userAgent?.trim() || null;

  if (!endpoint || !p256dh || !auth) {
    return err('DATOS_INCOMPLETOS', 'Faltan datos de la suscripción de avisos.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('registrar_suscripcion_push', {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_user_agent: userAgent ?? undefined,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos guardar tus avisos. Intentá otra vez.');
  }

  const rpcErr = extraerErrorRpc(data, 'No pudimos guardar tus avisos. Intentá otra vez.');
  if (rpcErr) {
    return err('RPC_RECHAZO', rpcErr);
  }

  revalidatePath('/cliente/cuenta');
  revalidatePath('/motociclista/cuenta');
  revalidatePath('/admin/cuenta');
  revalidatePath('/admin/configuracion');
  return ok({ registrada: true });
}

export async function eliminarSuscripcionPushAction(
  endpointInput?: string | null
): Promise<Result<{ eliminada: true }>> {
  const endpoint = endpointInput?.trim() || undefined;
  const supabase = await createClient();

  const { data, error } = await supabase.rpc('eliminar_suscripcion_push', {
    p_endpoint: endpoint,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos desactivar los avisos. Intentá otra vez.');
  }

  const rpcErr = extraerErrorRpc(data, 'No pudimos desactivar los avisos. Intentá otra vez.');
  if (rpcErr) {
    return err('RPC_RECHAZO', rpcErr);
  }

  revalidatePath('/cliente/cuenta');
  revalidatePath('/motociclista/cuenta');
  revalidatePath('/admin/cuenta');
  revalidatePath('/admin/configuracion');
  return ok({ eliminada: true });
}

export async function obtenerEstadoPushUsuarioAction(): Promise<Result<EstadoPushUsuario>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_estado_push_usuario');

  if (error) {
    return err('RPC_ERROR', 'No pudimos consultar el estado de los avisos.');
  }

  const rpcErr = extraerErrorRpc(data, 'No pudimos consultar el estado de los avisos.');
  if (rpcErr) {
    return err('RPC_RECHAZO', rpcErr);
  }

  const rawPayload =
    data && typeof data === 'object' && 'ok' in data && 'data' in data
      ? (data as RpcEnvelope).data
      : data;

  if (!rawPayload || typeof rawPayload !== 'object') {
    return ok({ activa: false, cantidad: 0 });
  }

  const row = rawPayload as Record<string, unknown>;
  const cantidadRaw =
    row.cantidad_dispositivos ?? row.cantidad ?? row.cantidad_activas ?? row.activas;
  const cantidadParsed = typeof cantidadRaw === 'number' && Number.isFinite(cantidadRaw)
    ? Math.max(0, cantidadRaw)
    : 0;
  const activa = Boolean(
    row.activa ?? row.tiene_suscripcion ?? row.suscripcion_activa ?? cantidadParsed > 0
  );
  const cantidad = cantidadParsed > 0 ? cantidadParsed : activa ? 1 : 0;

  return ok({ activa, cantidad });
}
