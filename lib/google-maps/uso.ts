import type { ServicioGoogleMaps } from '@/integrations/google-maps';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  enviarAvisoLimiteGoogleMaps,
  type AvisoLimiteGoogleMapsDeps,
} from '@/modules/notificaciones/aviso-google-maps';

export type EstadoServicioGoogleMaps = {
  mes: string;
  servicio: ServicioGoogleMaps;
  usos: number;
  umbral: number;
  usarGoogleMaps: boolean;
  respaldoAlLimiteGratis: boolean;
  enRespaldo: boolean;
  debeUsarGoogle: boolean;
};

export type RegistroUsoGoogleMapsResult = {
  mes: string;
  servicio: ServicioGoogleMaps;
  usos: number;
  umbral: number;
  alcanzoLimite: boolean;
  debeAvisar: boolean;
  usarGoogleMaps: boolean;
  respaldoAlLimiteGratis: boolean;
  enRespaldo: boolean;
};

export type UsoGoogleMapsDeps = {
  consultarServicioRpc?: (servicio: ServicioGoogleMaps) => Promise<{ data: unknown; error: unknown }>;
  registrarUsoRpc?: (
    servicio: ServicioGoogleMaps,
    cantidad?: number
  ) => Promise<{ data: unknown; error: unknown }>;
  enviarAviso?: (
    input: {
      servicio: ServicioGoogleMaps;
      mes: string;
      usos: number;
      umbral: number;
      respaldoAlLimiteGratis: boolean;
    },
    deps?: AvisoLimiteGoogleMapsDeps
  ) => Promise<unknown>;
};

function parseRpcData(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const obj = data as { ok?: unknown; data?: unknown };
  if (obj.ok !== true || !obj.data || typeof obj.data !== 'object') return null;
  return obj.data as Record<string, unknown>;
}

export async function consultarServicioGoogleMaps(
  servicio: ServicioGoogleMaps,
  deps?: UsoGoogleMapsDeps
): Promise<EstadoServicioGoogleMaps> {
  try {
    const { data, error } = deps?.consultarServicioRpc
      ? await deps.consultarServicioRpc(servicio)
      : await createAdminClient().rpc('consultar_servicio_google_maps', {
          p_servicio: servicio,
        });

    if (error) {
      throw new Error('RPC_ERROR');
    }

    const d = parseRpcData(data);
    if (!d) {
      throw new Error('RPC_PAYLOAD_INVALIDO');
    }

    return {
      mes: String(d.mes ?? ''),
      servicio,
      usos: Number(d.usos ?? 0),
      umbral: Number(d.umbral ?? 9500),
      usarGoogleMaps: Boolean(d.usar_google_maps),
      respaldoAlLimiteGratis: Boolean(d.respaldo_al_limite_gratis),
      enRespaldo: Boolean(d.en_respaldo),
      debeUsarGoogle: Boolean(d.debe_usar_google),
    };
  } catch {
    // Fail-safe hacia respaldo si falla la consulta de estado
    return {
      mes: '',
      servicio,
      usos: 0,
      umbral: 9500,
      usarGoogleMaps: false,
      respaldoAlLimiteGratis: true,
      enRespaldo: true,
      debeUsarGoogle: false,
    };
  }
}

export async function registrarUsoServicioGoogleMaps(
  servicio: ServicioGoogleMaps,
  cantidad = 1,
  deps?: UsoGoogleMapsDeps
): Promise<RegistroUsoGoogleMapsResult | null> {
  try {
    const { data, error } = deps?.registrarUsoRpc
      ? await deps.registrarUsoRpc(servicio, cantidad)
      : await createAdminClient().rpc('registrar_uso_google_maps', {
          p_servicio: servicio,
          p_cantidad: cantidad,
        });

    if (error) return null;
    const d = parseRpcData(data);
    if (!d) return null;

    const result: RegistroUsoGoogleMapsResult = {
      mes: String(d.mes ?? ''),
      servicio,
      usos: Number(d.usos ?? 0),
      umbral: Number(d.umbral ?? 9500),
      alcanzoLimite: Boolean(d.alcanzo_limite),
      debeAvisar: Boolean(d.debe_avisar),
      usarGoogleMaps: Boolean(d.usar_google_maps),
      respaldoAlLimiteGratis: Boolean(d.respaldo_al_limite_gratis),
      enRespaldo: Boolean(d.en_respaldo),
    };

    if (result.debeAvisar) {
      const notificar = deps?.enviarAviso ?? enviarAvisoLimiteGoogleMaps;
      await notificar({
        servicio: result.servicio,
        mes: result.mes,
        usos: result.usos,
        umbral: result.umbral,
        respaldoAlLimiteGratis: result.respaldoAlLimiteGratis,
      }).catch(() => undefined);
    }

    return result;
  } catch {
    return null;
  }
}

export function validarSolicitudUsoMapsJs(body: {
  servicio?: unknown;
}):
  | { ok: true; servicio: 'maps_js' }
  | { ok: false; code: 'SERVICIO_NO_PERMITIDO'; message: string } {
  const servicio = typeof body.servicio === 'string' ? body.servicio.trim() : 'maps_js';
  if (servicio !== 'maps_js') {
    return {
      ok: false,
      code: 'SERVICIO_NO_PERMITIDO',
      message: 'Solo se puede registrar carga de mapa JS desde el navegador.',
    };
  }
  return { ok: true, servicio: 'maps_js' };
}
