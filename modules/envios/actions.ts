'use server';

import { revalidatePath } from 'next/cache';
import { autocompleteDireccion, calcularRuta, OrsError } from '@/integrations/ors';
import type { Json } from '@/lib/database.types';
import { err, ok, type Result } from '@/lib/result';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { mapearCodigoErrorEnvio, parsearRespuestaEnvioRpc } from './errors';
import type {
  CotizacionEnvio,
  EntregaEnvioResultado,
  EnvioClienteResumen,
  EnvioCreado,
  EstadoEnvio,
  LatLng,
  NoEntregadoResultado,
  OrigenComercioInfo,
  PinErrorEstado,
  RetiroEnvioResultado,
  RutaGeoJson,
  SeguimientoVivoCliente,
  SugerenciaDireccion,
} from './types';
import { obtenerEnvioClientePorId, obtenerSeguimientoVivoCliente } from './queries';

export async function buscarDireccionesAction(
  query: string
): Promise<Result<SugerenciaDireccion[]>> {
  try {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      return ok([]);
    }
    const sugerencias = await autocompleteDireccion(trimmed);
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

export async function validarPuntoZonaAction(
  punto: LatLng
): Promise<Result<{ enZona: boolean }>> {
  if (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lng)) {
    return err('COORDENADAS_INVALIDAS', 'Las coordenadas indicadas no son válidas.');
  }

  const supabase = await createClient();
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

  return ok({ enZona: Boolean(parsed.data.en_zona) });
}

export async function guardarOrigenComercioAction(input: {
  direccion: string;
  lat: number;
  lng: number;
}): Promise<Result<OrigenComercioInfo>> {
  const direccion = input.direccion.trim();
  if (!direccion) {
    return err('DATOS_INCOMPLETOS', 'Escribí la dirección de origen.');
  }
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) {
    return err('COORDENADAS_INVALIDAS', 'Las coordenadas del origen no son válidas.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('actualizar_origen_comercio', {
    p_direccion: direccion,
    p_lat: input.lat,
    p_lng: input.lng,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos guardar el origen del comercio. Intentá otra vez.');
  }

  const parsed = parsearRespuestaEnvioRpc(
    data,
    'No pudimos guardar el origen del comercio. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  revalidatePath('/cliente');
  return ok({
    direccion: String(parsed.data.direccion ?? direccion),
    lat: Number(parsed.data.lat ?? input.lat),
    lng: Number(parsed.data.lng ?? input.lng),
  });
}

export async function cotizarEnvioAction(input: {
  origenDireccion: string;
  origenLat: number;
  origenLng: number;
  destinoDireccion: string;
  destinoLat: number;
  destinoLng: number;
}): Promise<Result<CotizacionEnvio>> {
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

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return err('NO_AUTENTICADO', 'Tenés que ingresar para cotizar un envío.');
  }

  let ruta;
  try {
    ruta = await calcularRuta(
      { lat: input.origenLat, lng: input.origenLng },
      { lat: input.destinoLat, lng: input.destinoLng }
    );
  } catch (error) {
    if (error instanceof OrsError) {
      return err(error.code, mapearCodigoErrorEnvio(error.code, error.message));
    }
    return err(
      'ORS_INDISPONIBLE',
      'No pudimos calcular la ruta en este momento. Intentá otra vez.'
    );
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('cotizar_envio', {
    p_cliente_id: user.id,
    p_origen_direccion: origenDireccion,
    p_origen_lat: input.origenLat,
    p_origen_lng: input.origenLng,
    p_destino_direccion: destinoDireccion,
    p_destino_lat: input.destinoLat,
    p_destino_lng: input.destinoLng,
    p_distancia_m: ruta.distanciaM,
    p_duracion_seg: ruta.duracionSeg,
    p_ruta_geojson: ruta.rutaGeojson as unknown as Json,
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
    destinoDireccion: String(d.destino_direccion ?? destinoDireccion),
    destinoLat: Number(d.destino_lat ?? input.destinoLat),
    destinoLng: Number(d.destino_lng ?? input.destinoLng),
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

export async function crearEnvioAction(input: {
  cotizacionId: string;
  descripcionPaquete: string;
  destinatarioNombre: string;
  destinatarioTelefono: string;
}): Promise<Result<EnvioCreado>> {
  const cotizacionId = input.cotizacionId.trim();
  const descripcionPaquete = input.descripcionPaquete.trim();
  const destinatarioNombre = input.destinatarioNombre.trim();
  const destinatarioTelefono = input.destinatarioTelefono.trim();

  if (!cotizacionId || !descripcionPaquete || !destinatarioNombre || !destinatarioTelefono) {
    return err('DATOS_INCOMPLETOS', 'Completá qué enviás y los datos de quien recibe.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('crear_envio', {
    p_cotizacion_id: cotizacionId,
    p_descripcion_paquete: descripcionPaquete,
    p_destinatario_nombre: destinatarioNombre,
    p_destinatario_telefono: destinatarioTelefono,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos confirmar el envío. Intentá otra vez.');
  }

  const parsed = parsearRespuestaEnvioRpc(
    data,
    'No pudimos confirmar el envío. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  const d = parsed.data;
  revalidatePath('/cliente');

  return ok({
    envioId: String(d.envio_id),
    estado: d.estado as EstadoEnvio,
    pinVisible: typeof d.pin_visible === 'string' ? d.pin_visible : null,
    precioCentavos: Number(d.precio_centavos ?? 0),
    recargoCentavos: Number(d.recargo_centavos ?? 0),
    enFranjaCritica: Boolean(d.en_franja_critica),
    buscandoDesde: typeof d.buscando_desde === 'string' ? d.buscando_desde : null,
    creadoEn: typeof d.creado_en === 'string' ? d.creado_en : undefined,
  });
}

export async function retirarEnvioAction(
  envioId: string
): Promise<Result<RetiroEnvioResultado>> {
  const id = envioId.trim();
  if (!id) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('retirar_envio', {
    p_envio_id: id,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos registrar el retiro del paquete. Intentá otra vez.');
  }

  const parsed = parsearRespuestaEnvioRpc(
    data,
    'No pudimos registrar el retiro del paquete. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  const d = parsed.data;
  revalidatePath('/motociclista');
  revalidatePath(`/cliente/envios/${id}`);

  return ok({
    envioId: String(d.envio_id ?? id),
    estado: (d.estado as EstadoEnvio) ?? 'retirado',
    retiradoEn: String(d.retirado_en ?? ''),
    destinatarioTelefono: d.destinatario_telefono ? String(d.destinatario_telefono) : null,
  });
}

export type EntregarEnvioActionResult = Result<EntregaEnvioResultado> & {
  pinEstado?: PinErrorEstado;
};

export async function entregarEnvioAction(input: {
  envioId: string;
  pin: string;
}): Promise<EntregarEnvioActionResult> {
  const envioId = input.envioId.trim();
  const pin = input.pin.trim();

  if (!envioId) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }
  if (!/^[0-9]{4}$/.test(pin)) {
    return err('PIN_FORMATO_INVALIDO', 'Ingresá los 4 dígitos del PIN.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('entregar_envio', {
    p_envio_id: envioId,
    p_pin: pin,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos confirmar la entrega. Intentá otra vez.');
  }

  const parsed = parsearRespuestaEnvioRpc(
    data,
    'No pudimos confirmar la entrega. Intentá otra vez.'
  );
  if (!parsed.ok) {
    const pinEstado =
      parsed.data && typeof parsed.data.intentos_fallidos === 'number'
        ? {
            intentosFallidos: Number(parsed.data.intentos_fallidos),
            intentosRestantes: Number(parsed.data.intentos_restantes ?? 0),
            maxIntentos: Number(parsed.data.max_intentos ?? 5),
            pinBloqueado: Boolean(parsed.data.pin_bloqueado),
          }
        : undefined;

    if (pinEstado) {
      revalidatePath('/motociclista');
      revalidatePath(`/cliente/envios/${envioId}`);
    }

    return {
      ...err<EntregaEnvioResultado>(parsed.code, parsed.message),
      pinEstado,
    };
  }

  const d = parsed.data;
  revalidatePath('/motociclista');
  revalidatePath(`/cliente/envios/${envioId}`);

  return ok({
    envioId: String(d.envio_id ?? envioId),
    estado: (d.estado as EstadoEnvio) ?? 'entregado',
    finalizadoEn: String(d.finalizado_en ?? ''),
    gananciaMotociclistaCentavos: Number(d.ganancia_motociclista_centavos ?? 0),
    recargoCentavos: Number(d.recargo_centavos ?? 0),
    precioCentavos: Number(d.precio_centavos ?? 0),
    enFranjaCritica: Boolean(d.en_franja_critica),
    origenDireccion: String(d.origen_direccion ?? ''),
    destinoDireccion: String(d.destino_direccion ?? ''),
    descripcionPaquete: String(d.descripcion_paquete ?? ''),
  });
}

export async function noEntregarEnvioAction(input: {
  envioId: string;
  motivo?: string | null;
}): Promise<Result<NoEntregadoResultado>> {
  const envioId = input.envioId.trim();
  if (!envioId) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('no_entregar_envio', {
    p_envio_id: envioId,
    p_motivo: input.motivo?.trim() || undefined,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos cerrar el envío como no entregado. Intentá otra vez.');
  }

  const parsed = parsearRespuestaEnvioRpc(
    data,
    'No pudimos cerrar el envío como no entregado. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  const d = parsed.data;
  revalidatePath('/motociclista');
  revalidatePath(`/cliente/envios/${envioId}`);

  return ok({
    envioId: String(d.envio_id ?? envioId),
    estado: (d.estado as EstadoEnvio) ?? 'no_entregado',
    finalizadoEn: String(d.finalizado_en ?? ''),
    origenDireccion: String(d.origen_direccion ?? ''),
    origenLat: Number(d.origen_lat ?? 0),
    origenLng: Number(d.origen_lng ?? 0),
    destinoDireccion: String(d.destino_direccion ?? ''),
    gananciaMotociclistaCentavos: Number(d.ganancia_motociclista_centavos ?? 0),
    recargoCentavos: Number(d.recargo_centavos ?? 0),
    enFranjaCritica: Boolean(d.en_franja_critica),
  });
}

export async function obtenerSeguimientoVivoClienteAction(
  envioId: string
): Promise<Result<SeguimientoVivoCliente>> {
  const id = envioId.trim();
  if (!id) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const seguimiento = await obtenerSeguimientoVivoCliente(id);
  if (!seguimiento) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos el seguimiento de ese envío.');
  }

  return ok(seguimiento);
}

export async function obtenerEnvioClienteAction(
  envioId: string
): Promise<Result<EnvioClienteResumen>> {
  const id = envioId.trim();
  if (!id) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const envio = await obtenerEnvioClientePorId(id);
  if (!envio) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  return ok(envio);
}
