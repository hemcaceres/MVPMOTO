'use server';

import { revalidatePath } from 'next/cache';
import { dispararDespachoInmediato } from '@/lib/despacho/trigger';
import { err, ok, type Result } from '@/lib/result';
import { createClient } from '@/lib/supabase/server';
import { parsearRespuestaEnvioRpc } from './errors';
import {
  buscarDireccionesCore,
  cotizarEnvioCore,
  verificarPuntoEnZona,
  type PuntoEnZona,
  type CotizarEnvioInput,
} from './ors-actions-core';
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
  SeguimientoVivoCliente,
  SugerenciaDireccion,
} from './types';
import { obtenerEnvioClientePorId, obtenerSeguimientoVivoCliente } from './queries';

export async function buscarDireccionesAction(
  query: string,
  foco?: LatLng | null
): Promise<Result<SugerenciaDireccion[]>> {
  return buscarDireccionesCore(query, undefined, foco);
}

export async function validarPuntoZonaAction(
  punto: LatLng
): Promise<Result<PuntoEnZona>> {
  if (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lng)) {
    return err('COORDENADAS_INVALIDAS', 'Las coordenadas indicadas no son válidas.');
  }

  const supabase = await createClient();
  return verificarPuntoEnZona(supabase, punto);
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

export async function cotizarEnvioAction(
  input: CotizarEnvioInput
): Promise<Result<CotizacionEnvio>> {
  return cotizarEnvioCore(input);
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

  if (d.estado === 'buscando') {
    dispararDespachoInmediato('crear_envio');
  }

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
  dispararDespachoInmediato('retirar_envio');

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
      if (pinEstado.pinBloqueado) {
        dispararDespachoInmediato('pin_bloqueado');
      }
    }

    return {
      ...err<EntregaEnvioResultado>(parsed.code, parsed.message),
      pinEstado,
    };
  }

  const d = parsed.data;
  revalidatePath('/motociclista');
  revalidatePath(`/cliente/envios/${envioId}`);
  dispararDespachoInmediato('entregar_envio');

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
  dispararDespachoInmediato('no_entregar_envio');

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
