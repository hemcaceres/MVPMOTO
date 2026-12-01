'use server';

import { revalidatePath } from 'next/cache';
import { dispararDespachoInmediato } from '@/lib/despacho/trigger';
import { err, ok, type Result } from '@/lib/result';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { parsearRespuestaAsignacionRpc } from './errors';
import { mapearOfertasCercanas } from './queries';
import type { DisponibilidadResultado, OfertaCercana } from './types';

export async function actualizarDisponibilidadAction(input: {
  disponible: boolean;
  lat?: number | null;
  lng?: number | null;
  rumbo?: number | null;
}): Promise<Result<DisponibilidadResultado>> {
  if (input.disponible) {
    if (
      typeof input.lat !== 'number' ||
      typeof input.lng !== 'number' ||
      !Number.isFinite(input.lat) ||
      !Number.isFinite(input.lng)
    ) {
      return err(
        'COORDENADAS_INVALIDAS',
        'Necesitamos tu ubicación para activar la disponibilidad.'
      );
    }
  }

  const rumboValido =
    typeof input.rumbo === 'number' && Number.isFinite(input.rumbo)
      ? Math.max(0, Math.min(360, Math.round(input.rumbo)))
      : undefined;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('actualizar_disponibilidad_y_ubicacion', {
    p_disponible: input.disponible,
    p_lat: input.lat ?? undefined,
    p_lng: input.lng ?? undefined,
    p_rumbo: rumboValido,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos actualizar tu disponibilidad. Intentá otra vez.');
  }

  const parsed = parsearRespuestaAsignacionRpc(
    data,
    'No pudimos actualizar tu disponibilidad. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  revalidatePath('/motociclista');

  return ok({
    disponible: Boolean(parsed.data.disponible),
    datosPrivadosCompletos: Boolean(parsed.data.datos_privados_completos),
    suspendidoAdmin: Boolean(parsed.data.suspendido_admin),
    suspendidoHasta:
      typeof parsed.data.suspendido_hasta === 'string' ? parsed.data.suspendido_hasta : null,
    lat: typeof parsed.data.lat === 'number' ? parsed.data.lat : null,
    lng: typeof parsed.data.lng === 'number' ? parsed.data.lng : null,
    enZona: typeof parsed.data.en_zona === 'boolean' ? parsed.data.en_zona : null,
    actualizadoEn:
      typeof parsed.data.actualizado_en === 'string' ? parsed.data.actualizado_en : null,
  });
}

export async function reportarUbicacionAction(input: {
  lat: number;
  lng: number;
  rumbo?: number | null;
}): Promise<Result<{ lat: number; lng: number; enZona: boolean; actualizadoEn: string }>> {
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) {
    return err('COORDENADAS_INVALIDAS', 'No pudimos validar tu ubicación actual.');
  }

  const rumboValido =
    typeof input.rumbo === 'number' && Number.isFinite(input.rumbo)
      ? Math.max(0, Math.min(360, Math.round(input.rumbo)))
      : undefined;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('reportar_ubicacion_motociclista', {
    p_lat: input.lat,
    p_lng: input.lng,
    p_rumbo: rumboValido,
  });

  if (error) {
    return err('RPC_ERROR', 'Sin conexión. Reintentando…');
  }

  const parsed = parsearRespuestaAsignacionRpc(
    data,
    'No pudimos actualizar tu ubicación.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  return ok({
    lat: Number(parsed.data.lat ?? input.lat),
    lng: Number(parsed.data.lng ?? input.lng),
    enZona: Boolean(parsed.data.en_zona),
    actualizadoEn: String(parsed.data.actualizado_en ?? ''),
  });
}

export async function obtenerOfertasCercanasAction(): Promise<Result<OfertaCercana[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_ofertas_cercanas');

  if (error) {
    return err('RPC_ERROR', 'No pudimos actualizar las ofertas cercanas.');
  }

  return ok(mapearOfertasCercanas(data));
}

export async function pasarOfertaAction(
  envioId: string
): Promise<Result<{ envioId: string; estado: string }>> {
  if (!envioId) {
    return err('DATOS_INCOMPLETOS', 'Falta el envío de la oferta.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('pasar_oferta', {
    p_envio_id: envioId,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos pasar la oferta. Intentá otra vez.');
  }

  const parsed = parsearRespuestaAsignacionRpc(
    data,
    'No pudimos pasar la oferta. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  revalidatePath('/motociclista');

  return ok({
    envioId: String(parsed.data.envio_id ?? envioId),
    estado: String(parsed.data.estado ?? 'pasada'),
  });
}

export async function aceptarEnvioAction(
  envioId: string
): Promise<Result<{ envioId: string; estado: string; aceptadoEn: string }>> {
  if (!envioId) {
    return err('DATOS_INCOMPLETOS', 'Falta el envío a aceptar.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('aceptar_envio', {
    p_envio_id: envioId,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos aceptar el envío. Intentá otra vez.');
  }

  const parsed = parsearRespuestaAsignacionRpc(
    data,
    'No pudimos aceptar el envío. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  revalidatePath('/motociclista');
  revalidatePath(`/cliente/envios/${envioId}`);
  dispararDespachoInmediato('aceptar_envio');

  return ok({
    envioId: String(parsed.data.envio_id ?? envioId),
    estado: String(parsed.data.estado ?? 'aceptado'),
    aceptadoEn: String(parsed.data.aceptado_en ?? ''),
  });
}

export async function verificarCierreEnvioMotociclistaAction(envioId: string): Promise<
  Result<{
    estado: string;
    cargoCancelacionCentavos: number;
    cancelacionMotivo: string | null;
  }>
> {
  const id = envioId.trim();
  if (!id) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return err('NO_AUTENTICADO', 'Tenés que ingresar para continuar.');
  }

  const admin = createAdminClient();
  const { data: envio, error } = await admin
    .from('envios')
    .select('id, estado, motociclista_id, cargo_cancelacion_centavos')
    .eq('id', id)
    .maybeSingle();

  if (error || !envio) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  if (envio.motociclista_id !== user.id) {
    return err('NO_AUTORIZADO', 'Este envío no pertenece a tu cuenta.');
  }

  let cancelacionMotivo: string | null = null;
  if (envio.estado === 'cancelado') {
    const { data: ev } = await admin
      .from('envio_eventos')
      .select('motivo')
      .eq('envio_id', id)
      .eq('estado_nuevo', 'cancelado')
      .order('creado_en', { ascending: false })
      .limit(1)
      .maybeSingle();
    cancelacionMotivo = ev?.motivo ?? null;
  }

  return ok({
    estado: envio.estado,
    cargoCancelacionCentavos: envio.cargo_cancelacion_centavos,
    cancelacionMotivo,
  });
}
