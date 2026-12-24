import type { Json } from '@/lib/database.types';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { necesitaRefrescoCoords } from './ors-actions-core';
import type {
  DestinoReciente,
  EnvioClienteResumen,
  EstadoEnvio,
  OrigenComercioInfo,
  RolClienteEnvio,
  RutaGeoJson,
  SeguimientoVivoCliente,
} from './types';

export async function obtenerOrigenComercio(): Promise<OrigenComercioInfo | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_origen_comercio');
  if (error || !data || typeof data !== 'object') {
    return null;
  }

  const row = data as Record<string, unknown>;
  if (typeof row.direccion !== 'string') {
    return null;
  }

  return {
    nombreComercio: typeof row.nombre_comercio === 'string' ? row.nombre_comercio : undefined,
    direccion: row.direccion,
    lat: typeof row.lat === 'number' ? row.lat : null,
    lng: typeof row.lng === 'number' ? row.lng : null,
    placeId: typeof row.place_id === 'string' ? row.place_id : null,
    coordsActualizadasAt:
      typeof row.coords_actualizadas_at === 'string' ? row.coords_actualizadas_at : null,
  };
}

export async function obtenerDestinosRecientes(limite = 5): Promise<DestinoReciente[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_destinos_recientes_cliente', {
    p_limite: limite,
  });

  if (error || !Array.isArray(data)) {
    return [];
  }

  return data
    .filter(
      (item): item is { [key: string]: Json | undefined } =>
        Boolean(item && typeof item === 'object' && !Array.isArray(item))
    )
    .flatMap((item) => {
      const direccion = String(item.direccion ?? '');
      const hasCoords = typeof item.lat === 'number' && typeof item.lng === 'number';
      const placeId = typeof item.place_id === 'string' ? item.place_id : null;
      if (!direccion || (!hasCoords && !placeId)) {
        return [];
      }
      const creadoEn = typeof item.creado_en === 'string' ? item.creado_en : undefined;
      const latNum = hasCoords ? Number(item.lat) : 0;
      const lngNum = hasCoords ? Number(item.lng) : 0;
      const requiereRefresco =
        Boolean(placeId) &&
        (!hasCoords || necesitaRefrescoCoords(creadoEn, latNum, lngNum));
      return [
        {
          direccion,
          lat: latNum,
          lng: lngNum,
          placeId,
          requiereRefresco,
          creadoEn,
        },
      ];
    });
}

export async function obtenerEnvioClientePorId(
  envioId: string
): Promise<EnvioClienteResumen | null> {
  if (!envioId) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_envio_cliente', {
    p_envio_id: envioId,
  });

  if (error || !data || typeof data !== 'object') {
    return null;
  }

  const row = data as Record<string, unknown>;
  if (typeof row.id !== 'string') {
    return null;
  }

  let cancelacionMotivo: string | null = null;
  let cancelacionEstadoAnterior: EstadoEnvio | null = null;
  if (row.estado === 'cancelado') {
    const { data: ev } = await supabase
      .from('envio_eventos')
      .select('motivo, estado_anterior')
      .eq('envio_id', envioId)
      .eq('estado_nuevo', 'cancelado')
      .order('creado_en', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (ev) {
      cancelacionMotivo = ev.motivo ?? null;
      cancelacionEstadoAnterior = (ev.estado_anterior as EstadoEnvio | null) ?? null;
    }
  }

  return {
    id: row.id,
    tipoCliente: row.tipo_cliente as RolClienteEnvio,
    estado: row.estado as EstadoEnvio,
    origenDireccion: String(row.origen_direccion ?? ''),
    origenLat: typeof row.origen_lat === 'number' ? row.origen_lat : null,
    origenLng: typeof row.origen_lng === 'number' ? row.origen_lng : null,
    destinoDireccion: String(row.destino_direccion ?? ''),
    destinoLat: typeof row.destino_lat === 'number' ? row.destino_lat : null,
    destinoLng: typeof row.destino_lng === 'number' ? row.destino_lng : null,
    distanciaM: Number(row.distancia_m ?? 0),
    duracionSeg: Number(row.duracion_seg ?? 0),
    rutaGeojson: (row.ruta_geojson as RutaGeoJson | null) ?? null,
    descripcionPaquete: String(row.descripcion_paquete ?? ''),
    destinatarioNombre: String(row.destinatario_nombre ?? ''),
    destinatarioTelefono: String(row.destinatario_telefono ?? ''),
    precioBaseCentavos: Number(row.precio_base_centavos ?? 0),
    recargoCentavos: Number(row.recargo_centavos ?? 0),
    precioCentavos: Number(row.precio_centavos ?? 0),
    cargoCancelacionCentavos: Number(row.cargo_cancelacion_centavos ?? 0),
    enFranjaCritica: Boolean(row.en_franja_critica),
    mpPreferenceId: typeof row.mp_preference_id === 'string' ? row.mp_preference_id : null,
    buscandoDesde: typeof row.buscando_desde === 'string' ? row.buscando_desde : null,
    aceptadoEn: typeof row.aceptado_en === 'string' ? row.aceptado_en : null,
    retiradoEn: typeof row.retirado_en === 'string' ? row.retirado_en : null,
    finalizadoEn: typeof row.finalizado_en === 'string' ? row.finalizado_en : null,
    creadoEn: String(row.creado_en ?? ''),
    pinVisible: typeof row.pin_visible === 'string' ? row.pin_visible : null,
    pinBloqueado: Boolean(row.pin_bloqueado),
    motociclistaNombre:
      typeof row.motociclista_nombre === 'string' ? row.motociclista_nombre : null,
    motociclistaId: typeof row.motociclista_id === 'string' ? row.motociclista_id : null,
    motociclistaTelefono:
      typeof row.motociclista_telefono === 'string' ? row.motociclista_telefono : null,
    motociclistaLat: typeof row.motociclista_lat === 'number' ? row.motociclista_lat : null,
    motociclistaLng: typeof row.motociclista_lng === 'number' ? row.motociclista_lng : null,
    motociclistaRumbo: typeof row.motociclista_rumbo === 'number' ? row.motociclista_rumbo : null,
    motociclistaActualizadoEn:
      typeof row.motociclista_actualizado_en === 'string' ? row.motociclista_actualizado_en : null,
    reembolsoEstado: typeof row.reembolso_estado === 'string' ? row.reembolso_estado : null,
    reembolsoMontoCentavos:
      typeof row.reembolso_monto_centavos === 'number' ? row.reembolso_monto_centavos : null,
    reembolsoMotivo: typeof row.reembolso_motivo === 'string' ? row.reembolso_motivo : null,
    ultimoPagoEstado: typeof row.ultimo_pago_estado === 'string' ? row.ultimo_pago_estado : null,
    cancelacionMotivo,
    cancelacionEstadoAnterior,
  };
}

export async function obtenerSeguimientoVivoCliente(
  envioId: string
): Promise<SeguimientoVivoCliente | null> {
  if (!envioId) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_seguimiento_vivo_cliente', {
    p_envio_id: envioId,
  });

  if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const row = data as Record<string, unknown>;
  if (typeof row.envio_id !== 'string') {
    return null;
  }

  let cancelacionMotivo: string | null = null;
  let cancelacionEstadoAnterior: EstadoEnvio | null = null;
  if (row.estado === 'cancelado') {
    const { data: ev } = await supabase
      .from('envio_eventos')
      .select('motivo, estado_anterior')
      .eq('envio_id', envioId)
      .eq('estado_nuevo', 'cancelado')
      .order('creado_en', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (ev) {
      cancelacionMotivo = ev.motivo ?? null;
      cancelacionEstadoAnterior = (ev.estado_anterior as EstadoEnvio | null) ?? null;
    }
  }

  return {
    envioId: row.envio_id,
    estado: row.estado as EstadoEnvio,
    motociclistaNombre:
      typeof row.motociclista_nombre === 'string' ? row.motociclista_nombre : null,
    aceptadoEn: typeof row.aceptado_en === 'string' ? row.aceptado_en : null,
    retiradoEn: typeof row.retirado_en === 'string' ? row.retirado_en : null,
    finalizadoEn: typeof row.finalizado_en === 'string' ? row.finalizado_en : null,
    cargoCancelacionCentavos: Number(row.cargo_cancelacion_centavos ?? 0),
    pinBloqueado: Boolean(row.pin_bloqueado),
    motociclistaId: typeof row.motociclista_id === 'string' ? row.motociclista_id : null,
    motociclistaTelefono:
      typeof row.motociclista_telefono === 'string' ? row.motociclista_telefono : null,
    motociclistaLat: typeof row.motociclista_lat === 'number' ? row.motociclista_lat : null,
    motociclistaLng: typeof row.motociclista_lng === 'number' ? row.motociclista_lng : null,
    motociclistaRumbo: typeof row.motociclista_rumbo === 'number' ? row.motociclista_rumbo : null,
    motociclistaActualizadoEn:
      typeof row.motociclista_actualizado_en === 'string' ? row.motociclista_actualizado_en : null,
    reembolsoEstado: typeof row.reembolso_estado === 'string' ? row.reembolso_estado : null,
    reembolsoMontoCentavos:
      typeof row.reembolso_monto_centavos === 'number' ? row.reembolso_monto_centavos : null,
    reembolsoMotivo: typeof row.reembolso_motivo === 'string' ? row.reembolso_motivo : null,
    ultimoPagoEstado: typeof row.ultimo_pago_estado === 'string' ? row.ultimo_pago_estado : null,
    cancelacionMotivo,
    cancelacionEstadoAnterior,
  };
}

export async function listarEnviosActivosCliente(): Promise<EnvioClienteResumen[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return [];

  // ERR-F16-04: el precio ya no es legible con la sesión del usuario (0036); se lee en el
  // servidor y sólo para los Envíos propios (filtro por cliente_id).
  const { data, error } = await createAdminClient()
    .from('envios')
    .select(
      'id, tipo_cliente, estado, origen_direccion, destino_direccion, distancia_m, duracion_seg, descripcion_paquete, destinatario_nombre, precio_base_centavos, recargo_centavos, precio_centavos, cargo_cancelacion_centavos, en_franja_critica, buscando_desde, creado_en, envio_pines(pin_visible)'
    )
    .eq('cliente_id', user.id)
    .in('estado', ['buscando', 'aceptado', 'retirado'])
    .order('creado_en', { ascending: false });

  if (error || !data) {
    return [];
  }

  return data.map((row) => {
    const pinRel = row.envio_pines as { pin_visible?: string } | { pin_visible?: string }[] | null;
    const pinVisible = Array.isArray(pinRel)
      ? (pinRel[0]?.pin_visible ?? null)
      : (pinRel?.pin_visible ?? null);

    return {
      id: row.id,
      tipoCliente: row.tipo_cliente as RolClienteEnvio,
      estado: row.estado,
      origenDireccion: row.origen_direccion,
      destinoDireccion: row.destino_direccion,
      distanciaM: row.distancia_m,
      duracionSeg: row.duracion_seg,
      descripcionPaquete: row.descripcion_paquete,
      destinatarioNombre: row.destinatario_nombre,
      destinatarioTelefono: null,
      precioBaseCentavos: row.precio_base_centavos,
      recargoCentavos: row.recargo_centavos,
      precioCentavos: row.precio_centavos,
      cargoCancelacionCentavos: row.cargo_cancelacion_centavos,
      enFranjaCritica: row.en_franja_critica,
      buscandoDesde: row.buscando_desde,
      creadoEn: row.creado_en,
      pinVisible,
    };
  });
}
