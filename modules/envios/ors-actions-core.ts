import {
  autocompleteGoogle,
  calcularRutaGoogle,
  placeDetailsGoogle,
  type DetalleLugar,
  type ServicioGoogleMaps,
  type SugerenciaPlace,
} from '@/integrations/google-maps';
import { autocompleteDireccion, calcularRuta, OrsError } from '@/integrations/ors';
import type { Json } from '@/lib/database.types';
import {
  consultarServicioGoogleMaps,
  registrarUsoServicioGoogleMaps,
  type EstadoServicioGoogleMaps,
} from '@/lib/google-maps/uso';
import { err, ok, type Result } from '@/lib/result';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import {
  mapearCodigoErrorEnvio,
  MENSAJE_DESTINO_OTRA_CIUDAD,
  MENSAJE_FUERA_DE_ZONA,
  parsearRespuestaEnvioRpc,
} from './errors';
import type {
  CotizacionEnvio,
  DetalleDireccionPlace,
  LatLng,
  RutaGeoJson,
  SugerenciaDireccion,
  SugerenciaDireccionPlace,
} from './types';

export const TREINTA_DIAS_MS = 30 * 24 * 60 * 60 * 1000;

export type BuscarDireccionesDeps = {
  getUser?: () => Promise<{ user: { id: string } | null; error: unknown }>;
  getUserRole?: (userId: string) => Promise<{ rol: string | null; error: unknown }>;
  autocompleteDireccion?: (query: string, foco?: LatLng | null) => Promise<SugerenciaDireccion[]>;
};

export type BuscarDireccionesPlacesDeps = BuscarDireccionesDeps & {
  consultarServicio?: (servicio: ServicioGoogleMaps) => Promise<EstadoServicioGoogleMaps>;
  registrarUso?: (servicio: ServicioGoogleMaps) => Promise<unknown>;
  autocompleteGoogle?: (
    query: string,
    options?: { foco?: LatLng | null; sessionToken?: string | null }
  ) => Promise<SugerenciaPlace[]>;
};

export type ObtenerDetalleLugarDeps = {
  getUser?: () => Promise<{ user: { id: string } | null; error: unknown }>;
  getUserRole?: (userId: string) => Promise<{ rol: string | null; error: unknown }>;
  consultarServicio?: (servicio: ServicioGoogleMaps) => Promise<EstadoServicioGoogleMaps>;
  registrarUso?: (servicio: ServicioGoogleMaps) => Promise<unknown>;
  placeDetailsGoogle?: (
    placeId: string,
    options?: { sessionToken?: string | null }
  ) => Promise<DetalleLugar>;
};

async function verificarRolCliente(
  supabase: Awaited<ReturnType<typeof createClient>> | null,
  userId: string,
  getUserRole: ((userId: string) => Promise<{ rol: string | null; error: unknown }>) | undefined,
  unauthorizedMessage: string
): Promise<Result<true>> {
  const roleResult = getUserRole
    ? await getUserRole(userId)
    : await supabase!
        .from('perfiles')
        .select('rol')
        .eq('id', userId)
        .maybeSingle()
        .then(({ data, error }) => ({
          rol: data?.rol ?? null,
          error,
        }));

  if (roleResult.error) {
    return err('RPC_ERROR', 'No pudimos validar tu perfil. Intentá otra vez.');
  }

  if (roleResult.rol !== 'comercio' && roleResult.rol !== 'particular') {
    return err('NO_AUTORIZADO', unauthorizedMessage);
  }

  return ok(true);
}

export type CotizarEnvioInput = {
  origenDireccion: string;
  origenLat: number;
  origenLng: number;
  origenPlaceId?: string | null;
  destinoDireccion: string;
  destinoLat: number;
  destinoLng: number;
  destinoPlaceId?: string | null;
};

export type CotizarEnvioDeps = {
  getUser?: () => Promise<{ user: { id: string } | null; error: unknown }>;
  getUserRole?: (userId: string) => Promise<{ rol: string | null; error: unknown }>;
  checkPointInZone?: (punto: LatLng) => Promise<Result<PuntoEnZona>>;
  calcularRuta?: typeof calcularRuta;
  consultarServicio?: (servicio: ServicioGoogleMaps) => Promise<EstadoServicioGoogleMaps>;
  registrarUso?: (servicio: ServicioGoogleMaps) => Promise<unknown>;
  calcularRutaGoogle?: typeof calcularRutaGoogle;
  cotizarEnvioRpc?: (params: {
    p_cliente_id: string;
    p_origen_direccion: string;
    p_origen_lat: number;
    p_origen_lng: number;
    p_origen_place_id?: string | null;
    p_destino_direccion: string;
    p_destino_lat: number;
    p_destino_lng: number;
    p_destino_place_id?: string | null;
    p_distancia_m: number;
    p_duracion_seg: number;
    p_ruta_geojson: Json;
  }) => Promise<{ data: unknown; error: unknown }>;
};

export type PuntoEnZona = { enZona: boolean; ciudadId?: string | null };

export async function verificarPuntoEnZona(
  supabase: Awaited<ReturnType<typeof createClient>>,
  punto: LatLng
): Promise<Result<PuntoEnZona>> {
  const { data, error } = await supabase.rpc('punto_en_zona_servicio', {
    p_lat: punto.lat,
    p_lng: punto.lng,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos validar la ubicación en el mapa. Intentá otra vez.');
  }

  const parsed = parsearRespuestaEnvioRpc(
    data,
    'No pudimos validar la ubicación en el mapa. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  const ciudad = parsed.data.ciudad as { id?: unknown } | null | undefined;
  return ok({
    enZona: Boolean(parsed.data.en_zona),
    ciudadId: ciudad && typeof ciudad.id === 'string' ? ciudad.id : null,
  });
}

export async function buscarDireccionesCore(
  query: string,
  deps?: BuscarDireccionesDeps,
  foco?: LatLng | null
): Promise<Result<SugerenciaDireccion[]>> {
  try {
    const needsSupabase = !deps?.getUser || !deps?.getUserRole;
    const supabase = needsSupabase ? await createClient() : null;

    const authResult = deps?.getUser
      ? await deps.getUser()
      : await supabase!.auth.getUser().then(({ data, error }) => ({
          user: data.user,
          error,
        }));

    if (authResult.error || !authResult.user) {
      return err('NO_AUTENTICADO', 'Tenés que ingresar para buscar direcciones.');
    }

    const rolCheck = await verificarRolCliente(
      supabase,
      authResult.user.id,
      deps?.getUserRole,
      'Solo comercios y particulares pueden buscar direcciones.'
    );
    if (!rolCheck.ok) {
      return err(rolCheck.error.code, rolCheck.error.message);
    }

    const trimmed = query.trim();
    if (trimmed.length < 3) {
      return ok([]);
    }
    const autocomplete = deps?.autocompleteDireccion ?? autocompleteDireccion;
    const focoValido =
      foco && Number.isFinite(foco.lat) && Number.isFinite(foco.lng) ? foco : null;
    const sugerencias = await autocomplete(trimmed, focoValido);
    return ok(sugerencias);
  } catch (error) {
    if (error instanceof OrsError) {
      return err(error.code, mapearCodigoErrorEnvio(error.code, error.message));
    }
    return err(
      'ORS_INDISPONIBLE',
      'No pudimos buscar direcciones en este momento. Podés mover el pin en el mapa.'
    );
  }
}

export function necesitaRefrescoCoords(
  coordsFechaIso: string | null | undefined,
  lat: number | null | undefined,
  lng: number | null | undefined,
  ahoraMs = Date.now()
): boolean {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return true;
  }
  if (!coordsFechaIso) return true;
  const ts = Date.parse(coordsFechaIso);
  if (!Number.isFinite(ts)) return true;
  return ahoraMs - ts > TREINTA_DIAS_MS;
}

export async function buscarDireccionesPlacesCore(
  query: string,
  deps?: BuscarDireccionesPlacesDeps,
  foco?: LatLng | null,
  sessionToken?: string | null
): Promise<Result<SugerenciaDireccionPlace[]>> {
  try {
    const needsSupabase = !deps?.getUser || !deps?.getUserRole;
    const supabase = needsSupabase ? await createClient() : null;

    const authResult = deps?.getUser
      ? await deps.getUser()
      : await supabase!.auth.getUser().then(({ data, error }) => ({
          user: data.user,
          error,
        }));

    if (authResult.error || !authResult.user) {
      return err('NO_AUTENTICADO', 'Tenés que ingresar para buscar direcciones.');
    }

    const rolCheck = await verificarRolCliente(
      supabase,
      authResult.user.id,
      deps?.getUserRole,
      'Solo comercios y particulares pueden buscar direcciones.'
    );
    if (!rolCheck.ok) {
      return err(rolCheck.error.code, rolCheck.error.message);
    }

    const trimmed = query.trim();
    if (trimmed.length < 3) {
      return ok([]);
    }

    const focoValido =
      foco && Number.isFinite(foco.lat) && Number.isFinite(foco.lng) ? foco : null;

    const consultar = deps?.consultarServicio ?? consultarServicioGoogleMaps;
    const estado = await consultar('autocomplete');

    if (estado.debeUsarGoogle) {
      try {
        const gAutocomplete = deps?.autocompleteGoogle ?? autocompleteGoogle;
        const gRes = await gAutocomplete(trimmed, {
          foco: focoValido,
          sessionToken: sessionToken ?? null,
        });
        const registrar = deps?.registrarUso ?? registrarUsoServicioGoogleMaps;
        await registrar('autocomplete');
        return ok(gRes);
      } catch {
        // Respaldo automático a ORS ante error o rechazo de Google
      }
    }

    const autocomplete = deps?.autocompleteDireccion ?? autocompleteDireccion;
    const orsRes = await autocomplete(trimmed, focoValido);
    return ok(
      orsRes.map((s) => ({
        id: s.id,
        placeId: null,
        label: s.label,
        lat: s.lat,
        lng: s.lng,
        proveedor: 'ors' as const,
      }))
    );
  } catch (error) {
    if (error instanceof OrsError) {
      return err(error.code, mapearCodigoErrorEnvio(error.code, error.message));
    }
    return err(
      'ORS_INDISPONIBLE',
      'No pudimos buscar direcciones en este momento. Podés mover el pin en el mapa.'
    );
  }
}

export async function obtenerDetalleLugarCore(
  input: { placeId: string; sessionToken?: string | null },
  deps?: ObtenerDetalleLugarDeps
): Promise<Result<DetalleDireccionPlace>> {
  const placeId = input.placeId.trim();
  if (!placeId) {
    return err('LUGAR_INVALIDO', 'Falta el identificador de la dirección seleccionada.');
  }

  try {
    const needsSupabase = !deps?.getUser || !deps?.getUserRole;
    const supabase = needsSupabase ? await createClient() : null;

    const authResult = deps?.getUser
      ? await deps.getUser()
      : await supabase!.auth.getUser().then(({ data, error }) => ({
          user: data.user,
          error,
        }));

    if (authResult.error || !authResult.user) {
      return err('NO_AUTENTICADO', 'Tenés que ingresar para seleccionar direcciones.');
    }

    const rolCheck = await verificarRolCliente(
      supabase,
      authResult.user.id,
      deps?.getUserRole,
      'Solo comercios y particulares pueden seleccionar direcciones.'
    );
    if (!rolCheck.ok) {
      return err(rolCheck.error.code, rolCheck.error.message);
    }

    const consultar = deps?.consultarServicio ?? consultarServicioGoogleMaps;
    const estado = await consultar('place_details');
    if (!estado.debeUsarGoogle) {
      return err(
        'GOOGLE_MAPS_DESACTIVADO',
        'Google Maps está en modo respaldo en este momento. Buscá la dirección o mové el pin en el mapa.'
      );
    }

    const getDetails = deps?.placeDetailsGoogle ?? placeDetailsGoogle;
    const detalle = await getDetails(placeId, { sessionToken: input.sessionToken ?? null });
    const registrar = deps?.registrarUso ?? registrarUsoServicioGoogleMaps;
    await registrar('place_details');

    return ok({
      placeId: detalle.placeId,
      direccion: detalle.direccion,
      lat: detalle.lat,
      lng: detalle.lng,
      proveedor: 'google',
    });
  } catch {
    return err(
      'GOOGLE_MAPS_INDISPONIBLE',
      'No pudimos obtener las coordenadas de esa dirección. Podés mover el pin en el mapa.'
    );
  }
}

export async function resolverDestinoRecienteCore(
  input: {
    direccion: string;
    lat: number | null;
    lng: number | null;
    placeId?: string | null;
    requiereRefresco?: boolean;
    creadoEn?: string;
    ahoraMs?: number;
  },
  deps?: ObtenerDetalleLugarDeps
): Promise<
  Result<{
    direccion: string;
    lat: number;
    lng: number;
    placeId: string | null;
    refrescado: boolean;
  }>
> {
  const placeId = input.placeId?.trim() || null;
  const debeRefrescar =
    Boolean(input.requiereRefresco) ||
    necesitaRefrescoCoords(input.creadoEn, input.lat, input.lng, input.ahoraMs);

  if (placeId && debeRefrescar) {
    const detalle = await obtenerDetalleLugarCore({ placeId }, deps);
    if (detalle.ok) {
      return ok({
        direccion: detalle.data.direccion || input.direccion,
        lat: detalle.data.lat,
        lng: detalle.data.lng,
        placeId: detalle.data.placeId ?? placeId,
        refrescado: true,
      });
    }
  }

  if (
    !input.requiereRefresco &&
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng)
  ) {
    return ok({
      direccion: input.direccion,
      lat: input.lat,
      lng: input.lng,
      placeId,
      refrescado: false,
    });
  }

  return err(
    'COORDENADAS_NO_DISPONIBLES',
    'Esta dirección ya no tiene coordenadas guardadas. Buscala de nuevo en el mapa.'
  );
}

export async function cotizarEnvioCore(
  input: CotizarEnvioInput,
  deps?: CotizarEnvioDeps
): Promise<Result<CotizacionEnvio>> {
  const origenDireccion = input.origenDireccion.trim();
  const destinoDireccion = input.destinoDireccion.trim();

  if (!origenDireccion || !destinoDireccion) {
    return err('DATOS_INCOMPLETOS', 'Completá el origen y el destino del envío.');
  }

  if (
    !Number.isFinite(input.origenLat) ||
    !Number.isFinite(input.origenLng) ||
    !Number.isFinite(input.destinoLat) ||
    !Number.isFinite(input.destinoLng)
  ) {
    return err('COORDENADAS_INVALIDAS', 'Las coordenadas indicadas no son válidas.');
  }

  const needsSupabase = !deps?.getUser || !deps?.getUserRole || !deps?.checkPointInZone;
  const supabase = needsSupabase ? await createClient() : null;

  const authResult = deps?.getUser
    ? await deps.getUser()
    : await supabase!.auth.getUser().then(({ data, error }) => ({
        user: data.user,
        error,
      }));

  if (authResult.error || !authResult.user) {
    return err('NO_AUTENTICADO', 'Tenés que ingresar para cotizar un envío.');
  }

  const user = authResult.user;

  const rolCheck = await verificarRolCliente(
    supabase,
    user.id,
    deps?.getUserRole,
    'Solo comercios y particulares pueden cotizar envíos.'
  );
  if (!rolCheck.ok) {
    return err(rolCheck.error.code, rolCheck.error.message);
  }

  const checkZona =
    deps?.checkPointInZone ?? ((punto: LatLng) => verificarPuntoEnZona(supabase!, punto));

  const [origenZona, destinoZona] = await Promise.all([
    checkZona({ lat: input.origenLat, lng: input.origenLng }),
    checkZona({ lat: input.destinoLat, lng: input.destinoLng }),
  ]);

  if (!origenZona.ok) {
    return err(origenZona.error.code, origenZona.error.message);
  }
  if (!origenZona.data.enZona) {
    return err('ORIGEN_FUERA_DE_ZONA', MENSAJE_FUERA_DE_ZONA);
  }

  if (!destinoZona.ok) {
    return err(destinoZona.error.code, destinoZona.error.message);
  }
  const otraCiudad =
    Boolean(origenZona.data.ciudadId) &&
    Boolean(destinoZona.data.ciudadId) &&
    origenZona.data.ciudadId !== destinoZona.data.ciudadId;
  if (!destinoZona.data.enZona || otraCiudad) {
    return err('DESTINO_FUERA_DE_ZONA', MENSAJE_DESTINO_OTRA_CIUDAD);
  }

  const origen = { lat: input.origenLat, lng: input.origenLng };
  const destino = { lat: input.destinoLat, lng: input.destinoLng };
  let ruta;
  try {
    if (deps?.calcularRuta) {
      ruta = await deps.calcularRuta(origen, destino);
    } else {
      const consultar = deps?.consultarServicio ?? consultarServicioGoogleMaps;
      const estado = await consultar('routes');
      let rutaGoogle = null;

      if (estado.debeUsarGoogle) {
        try {
          const calcGoogle = deps?.calcularRutaGoogle ?? calcularRutaGoogle;
          rutaGoogle = await calcGoogle(origen, destino);
          const registrar = deps?.registrarUso ?? registrarUsoServicioGoogleMaps;
          await registrar('routes');
        } catch {
          rutaGoogle = null;
        }
      }

      ruta = rutaGoogle ?? (await calcularRuta(origen, destino));
    }
  } catch (error) {
    if (error instanceof OrsError) {
      return err(error.code, mapearCodigoErrorEnvio(error.code, error.message));
    }
    return err(
      'ORS_INDISPONIBLE',
      'No pudimos calcular la ruta en este momento. Intentá otra vez.'
    );
  }

  const rpcParams = {
    p_cliente_id: user.id,
    p_origen_direccion: origenDireccion,
    p_origen_lat: input.origenLat,
    p_origen_lng: input.origenLng,
    p_origen_place_id: input.origenPlaceId?.trim() || null,
    p_destino_direccion: destinoDireccion,
    p_destino_lat: input.destinoLat,
    p_destino_lng: input.destinoLng,
    p_destino_place_id: input.destinoPlaceId?.trim() || null,
    p_distancia_m: ruta.distanciaM,
    p_duracion_seg: ruta.duracionSeg,
    p_ruta_geojson: ruta.rutaGeojson as unknown as Json,
  };

  const { data, error } = deps?.cotizarEnvioRpc
    ? await deps.cotizarEnvioRpc(rpcParams)
    : await createAdminClient().rpc('cotizar_envio', {
        p_cliente_id: rpcParams.p_cliente_id,
        p_origen_direccion: rpcParams.p_origen_direccion,
        p_origen_lat: rpcParams.p_origen_lat,
        p_origen_lng: rpcParams.p_origen_lng,
        p_destino_direccion: rpcParams.p_destino_direccion,
        p_destino_lat: rpcParams.p_destino_lat,
        p_destino_lng: rpcParams.p_destino_lng,
        p_distancia_m: rpcParams.p_distancia_m,
        p_duracion_seg: rpcParams.p_duracion_seg,
        p_ruta_geojson: rpcParams.p_ruta_geojson,
        p_origen_place_id: rpcParams.p_origen_place_id ?? undefined,
        p_destino_place_id: rpcParams.p_destino_place_id ?? undefined,
      });

  if (error) {
    return err('RPC_ERROR', 'No pudimos calcular la cotización. Intentá otra vez.');
  }

  const parsed = parsearRespuestaEnvioRpc(
    data,
    'No pudimos calcular la cotización. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  const d = parsed.data;
  return ok({
    cotizacionId: String(d.cotizacion_id),
    origenDireccion: String(d.origen_direccion ?? origenDireccion),
    origenLat: Number(d.origen_lat ?? input.origenLat),
    origenLng: Number(d.origen_lng ?? input.origenLng),
    origenPlaceId: typeof d.origen_place_id === 'string' ? d.origen_place_id : (input.origenPlaceId ?? null),
    destinoDireccion: String(d.destino_direccion ?? destinoDireccion),
    destinoLat: Number(d.destino_lat ?? input.destinoLat),
    destinoLng: Number(d.destino_lng ?? input.destinoLng),
    destinoPlaceId: typeof d.destino_place_id === 'string' ? d.destino_place_id : (input.destinoPlaceId ?? null),
    distanciaM: Number(d.distancia_m ?? ruta.distanciaM),
    duracionSeg: Number(d.duracion_seg ?? ruta.duracionSeg),
    rutaGeojson: (d.ruta_geojson as RutaGeoJson) ?? ruta.rutaGeojson,
    precioBaseCentavos: Number(d.precio_base_centavos ?? 0),
    recargoCentavos: Number(d.recargo_centavos ?? 0),
    precioCentavos: Number(d.precio_centavos ?? 0),
    comisionCentavos: Number(d.comision_centavos ?? 0),
    gananciaMotociclistaCentavos: Number(d.ganancia_motociclista_centavos ?? 0),
    cargoCancelacionCentavos: Number(d.cargo_cancelacion_centavos ?? 0),
    enFranjaCritica: Boolean(d.en_franja_critica),
    expiraEn: String(d.expira_en ?? ''),
  });
}
