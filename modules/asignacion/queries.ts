import type { RutaGeoJson } from '@/lib/geo';
import { createClient } from '@/lib/supabase/server';
import type { EstadoEnvio } from '@/modules/envios/types';
import type {
  EnvioActivoMotociclista,
  EstadoMotociclista,
  OfertaCercana,
} from './types';

export function mapearOfertasCercanas(data: unknown): OfertaCercana[] {
  if (!Array.isArray(data)) {
    return [];
  }

  return data
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && !Array.isArray(item))
    )
    .map((item) => ({
      ofertaId: String(item.oferta_id ?? ''),
      envioId: String(item.envio_id ?? ''),
      origenDireccion: String(item.origen_direccion ?? ''),
      origenLat: Number(item.origen_lat),
      origenLng: Number(item.origen_lng),
      destinoDireccion: String(item.destino_direccion ?? ''),
      destinoLat: Number(item.destino_lat),
      destinoLng: Number(item.destino_lng),
      distanciaAlOrigenM: Number(item.distancia_al_origen_m ?? 0),
      distanciaEnvioM: Number(item.distancia_envio_m ?? 0),
      duracionSeg: Number(item.duracion_seg ?? 0),
      gananciaMotociclistaCentavos: Number(item.ganancia_motociclista_centavos ?? 0),
      recargoCentavos: Number(item.recargo_centavos ?? 0),
      enFranjaCritica: Boolean(item.en_franja_critica),
      descripcionPaquete: String(item.descripcion_paquete ?? ''),
      buscandoDesde: String(item.buscando_desde ?? ''),
      radioVigenteM: Number(item.radio_vigente_m ?? 2000),
    }))
    .filter((item) => item.ofertaId.length > 0 && item.envioId.length > 0);
}

export async function obtenerEstadoMotociclista(): Promise<EstadoMotociclista | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_estado_motociclista');

  if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const row = data as Record<string, unknown>;
  if (typeof row.perfil_id !== 'string') {
    return null;
  }

  return {
    perfilId: row.perfil_id,
    nombre: String(row.nombre ?? ''),
    disponible: Boolean(row.disponible),
    datosPrivadosCompletos: Boolean(row.datos_privados_completos),
    suspendidoAdmin: Boolean(row.suspendido_admin),
    suspendidoHasta: typeof row.suspendido_hasta === 'string' ? row.suspendido_hasta : null,
    lat: typeof row.lat === 'number' ? row.lat : null,
    lng: typeof row.lng === 'number' ? row.lng : null,
    ubicacionActualizadaEn:
      typeof row.ubicacion_actualizada_en === 'string' ? row.ubicacion_actualizada_en : null,
    enZona: typeof row.en_zona === 'boolean' ? row.en_zona : null,
    elegible: Boolean(row.elegible),
  };
}

export async function obtenerOfertasCercanas(): Promise<OfertaCercana[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_ofertas_cercanas');

  if (error) {
    return [];
  }

  return mapearOfertasCercanas(data);
}

export async function obtenerEnvioActivoMotociclista(): Promise<EnvioActivoMotociclista | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_envio_activo_motociclista');

  if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const row = data as Record<string, unknown>;
  if (typeof row.id !== 'string') {
    return null;
  }

  return {
    id: row.id,
    estado: row.estado as EstadoEnvio,
    origenDireccion: String(row.origen_direccion ?? ''),
    origenLat: Number(row.origen_lat),
    origenLng: Number(row.origen_lng),
    destinoDireccion: String(row.destino_direccion ?? ''),
    destinoLat: Number(row.destino_lat),
    destinoLng: Number(row.destino_lng),
    distanciaM: Number(row.distancia_m ?? 0),
    duracionSeg: Number(row.duracion_seg ?? 0),
    rutaGeojson: (row.ruta_geojson as RutaGeoJson | null) ?? null,
    descripcionPaquete: String(row.descripcion_paquete ?? ''),
    gananciaMotociclistaCentavos: Number(row.ganancia_motociclista_centavos ?? 0),
    recargoCentavos: Number(row.recargo_centavos ?? 0),
    enFranjaCritica: Boolean(row.en_franja_critica),
    aceptadoEn: typeof row.aceptado_en === 'string' ? row.aceptado_en : null,
    retiradoEn: typeof row.retirado_en === 'string' ? row.retirado_en : null,
    clienteNombre: String(row.cliente_nombre ?? ''),
    comercioNombre: typeof row.comercio_nombre === 'string' ? row.comercio_nombre : null,
    clienteTelefono: typeof row.cliente_telefono === 'string' ? row.cliente_telefono : null,
    destinatarioNombre: String(row.destinatario_nombre ?? ''),
    destinatarioTelefono:
      typeof row.destinatario_telefono === 'string' ? row.destinatario_telefono : null,
    pinIntentosFallidos: Number(row.pin_intentos_fallidos ?? 0),
    pinMaxIntentos: Number(row.pin_max_intentos ?? 5),
    pinIntentosRestantes: Number(row.pin_intentos_restantes ?? 5),
    pinBloqueado: Boolean(row.pin_bloqueado),
  };
}
