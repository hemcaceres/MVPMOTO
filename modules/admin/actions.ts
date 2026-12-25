'use server';

import { revalidatePath } from 'next/cache';
import { dispararDespachoInmediato } from '@/lib/despacho/trigger';
import { err, ok, type Result } from '@/lib/result';
import { createClient } from '@/lib/supabase/server';
import {
  consultarYRegistrar,
  revisarPagosRecientesMp,
  type RevisionPagosResumen,
} from '@/modules/pagos/revision';
import { parseAdminRpcPayload } from './errors';
import { parsearCiudadAdmin } from './queries';
import type {
  CiudadAdmin,
  EstadoEnvioAdmin,
  ForzarEstadoAdminResult,
  FranjaCriticaConfig,
  PolygonGeoJson,
  SentidoMovimientoAdmin,
  SuspensionMotociclistaResult,
} from './types';

export async function forzarEstadoAdminAction(input: {
  envioId: string;
  estadoDestino: EstadoEnvioAdmin;
  motivo: string;
  liquidar: boolean;
  reembolsar: boolean;
}): Promise<Result<ForzarEstadoAdminResult>> {
  const envioId = input.envioId.trim();
  const motivo = input.motivo.trim();
  if (!envioId) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }
  if (!motivo) {
    return err('MOTIVO_OBLIGATORIO', 'Ingresá un motivo para justificar el cambio de estado.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('forzar_estado_admin', {
    p_envio_id: envioId,
    p_estado_destino: input.estadoDestino,
    p_motivo: motivo,
    p_liquidar: input.liquidar,
    p_reembolsar: input.reembolsar,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseAdminRpcPayload(data, 'No pudimos actualizar el estado del envío.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin');
  revalidatePath('/admin/envios');
  revalidatePath(`/admin/envios/${envioId}`);
  dispararDespachoInmediato('forzar_estado_admin');

  const d = parsed.data;
  const reembolsoId = typeof d.reembolso_id === 'string' ? d.reembolso_id : null;
  let montoReembolsoCentavos =
    typeof d.monto_reembolso_centavos === 'number' ? d.monto_reembolso_centavos : null;
  if (reembolsoId) {
    // REV-F19-O01: el monto real puede ser menor si Mercado Pago ya devolvió una parte por fuera.
    const { data: rem } = await supabase
      .from('reembolsos')
      .select('monto_centavos')
      .eq('id', reembolsoId)
      .maybeSingle();
    if (rem && typeof rem.monto_centavos === 'number') montoReembolsoCentavos = rem.monto_centavos;
  }
  return ok({
    envioId: String(d.envio_id ?? envioId),
    estadoAnterior: d.estado_anterior as EstadoEnvioAdmin,
    estadoNuevo: d.estado_nuevo as EstadoEnvioAdmin,
    liquidado: Boolean(d.liquidado),
    reembolsoId,
    montoReembolsoCentavos,
  });
}

export async function obtenerUrlFotoDniAction(
  perfilId: string
): Promise<Result<{ signedUrl: string; expiresInSec: number }>> {
  const id = perfilId.trim();
  if (!id) {
    return err('MOTOCICLISTA_NO_ENCONTRADO', 'No encontramos ese motociclista.');
  }

  const supabase = await createClient();

  // 1. Registrar lectura en admin_auditoria ANTES de generar signed URL; abortar si falla.
  const { data: auditData, error: auditError } = await supabase.rpc(
    'admin_registrar_lectura_dni',
    {
      p_perfil_id: id,
    }
  );

  if (auditError) {
    return err(auditError.code || 'RPC_ERROR', auditError.message);
  }

  const parsed = parseAdminRpcPayload(auditData, 'No pudimos registrar la lectura de DNI.');
  if (!parsed.ok) {
    return parsed;
  }

  const dniFotoPath = String(parsed.data.dni_foto_path ?? '').trim();
  if (!dniFotoPath || !dniFotoPath.startsWith(`${id}/`) || dniFotoPath.includes('..')) {
    return err('FOTO_DNI_NO_DISPONIBLE', 'La ruta de la foto de DNI no es válida.');
  }

  // 2. Generar signed URL corta (60 s) con cliente autenticado (nunca service_role)
  const { data: signedData, error: signedError } = await supabase.storage
    .from('dni-documentos')
    .createSignedUrl(dniFotoPath, 60);

  if (signedError || !signedData?.signedUrl) {
    return err(
      'FOTO_DNI_NO_DISPONIBLE',
      'La foto del DNI no está disponible en el almacenamiento en este momento.'
    );
  }

  return ok({
    signedUrl: signedData.signedUrl,
    expiresInSec: 60,
  });
}

export async function actualizarSuspensionMotociclistaAction(input: {
  perfilId: string;
  suspendidoAdmin: boolean;
  levantarSuspensionTemporal?: boolean;
  motivo: string;
}): Promise<Result<SuspensionMotociclistaResult>> {
  const perfilId = input.perfilId.trim();
  const motivo = input.motivo.trim();
  if (!perfilId) {
    return err('MOTOCICLISTA_NO_ENCONTRADO', 'No encontramos ese motociclista.');
  }
  if (!motivo) {
    return err('MOTIVO_OBLIGATORIO', 'Ingresá un motivo para registrar la acción.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_suspension_motociclista', {
    p_perfil_id: perfilId,
    p_suspendido_admin: input.suspendidoAdmin,
    p_levantar_suspension_temporal: Boolean(input.levantarSuspensionTemporal),
    p_motivo: motivo,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseAdminRpcPayload(data, 'No pudimos actualizar el estado del motociclista.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin');
  revalidatePath('/admin/motociclistas');
  revalidatePath(`/admin/motociclistas/${perfilId}`);

  const d = parsed.data;
  return ok({
    perfilId: String(d.perfil_id ?? perfilId),
    suspendidoAdmin: Boolean(d.suspendido_admin),
    suspendidoHasta: typeof d.suspendido_hasta === 'string' ? d.suspendido_hasta : null,
    ultimaSuspensionFin:
      typeof d.ultima_suspension_fin === 'string' ? d.ultima_suspension_fin : null,
    disponible: Boolean(d.disponible),
    tieneEnvioActivo: Boolean(d.tiene_envio_activo),
    envioActivoId: typeof d.envio_activo_id === 'string' ? d.envio_activo_id : null,
  });
}

export async function marcarLiquidacionMotociclistaTransferidaAction(input: {
  perfilId: string;
  periodoDesde: string;
  periodoHasta: string;
  referencia?: string | null;
  nota?: string | null;
}): Promise<Result<{ liquidacionId: string; montoCentavos: number }>> {
  const perfilId = input.perfilId.trim();
  if (!perfilId || !input.periodoDesde || !input.periodoHasta) {
    return err('DATOS_INCOMPLETOS', 'Indicá el motociclista y el período cerrado.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_marcar_liquidacion_motociclista_transferida', {
    p_perfil_id: perfilId,
    p_periodo_desde: input.periodoDesde,
    p_periodo_hasta: input.periodoHasta,
    p_referencia: input.referencia?.trim() || undefined,
    p_nota: input.nota?.trim() || undefined,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseAdminRpcPayload(data, 'No pudimos registrar la transferencia.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/liquidaciones');

  return ok({
    liquidacionId: String(parsed.data.liquidacion_id ?? ''),
    montoCentavos: Number(parsed.data.monto_centavos ?? 0),
  });
}

export async function actualizarLiquidacionComercioAction(input: {
  perfilId: string;
  mesInicio: string;
  accion: 'facturar' | 'pagar';
  referencia?: string | null;
  nota?: string | null;
}): Promise<Result<{ liquidacionId: string; estado: string; montoCentavos: number }>> {
  const perfilId = input.perfilId.trim();
  if (!perfilId || !input.mesInicio) {
    return err('DATOS_INCOMPLETOS', 'Indicá el comercio y el mes cerrado.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_liquidacion_comercio', {
    p_perfil_id: perfilId,
    p_mes_inicio: input.mesInicio,
    p_accion: input.accion,
    p_referencia: input.referencia?.trim() || undefined,
    p_nota: input.nota?.trim() || undefined,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseAdminRpcPayload(data, 'No pudimos actualizar la cuenta corriente.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/liquidaciones');

  return ok({
    liquidacionId: String(parsed.data.liquidacion_id ?? ''),
    estado: String(parsed.data.estado ?? ''),
    montoCentavos: Number(parsed.data.monto_centavos ?? 0),
  });
}

export async function crearAjusteMovimientoAction(input: {
  perfilId: string;
  sentido: SentidoMovimientoAdmin;
  montoCentavos: number;
  nota: string;
  envioId?: string | null;
}): Promise<Result<{ id: string }>> {
  const perfilId = input.perfilId.trim();
  const nota = input.nota.trim();
  if (!perfilId || !nota || !Number.isFinite(input.montoCentavos) || input.montoCentavos <= 0) {
    return err('PARAMETROS_INVALIDOS', 'Completá cuenta, monto mayor a cero y nota obligatoria.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_crear_ajuste_movimiento', {
    p_perfil_id: perfilId,
    p_sentido: input.sentido,
    p_monto_centavos: Math.round(input.montoCentavos),
    p_nota: nota,
    p_envio_id: input.envioId?.trim() || undefined,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseAdminRpcPayload(data, 'No pudimos registrar el ajuste.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/liquidaciones');

  return ok({ id: String(parsed.data.id ?? '') });
}

export async function reintentarReembolsoAction(input: {
  reembolsoId: string;
  motivo?: string | null;
}): Promise<Result<{ reembolsoId: string; idempotencyKey: string; tareaId: string }>> {
  const reembolsoId = input.reembolsoId.trim();
  if (!reembolsoId) {
    return err('REEMBOLSO_NO_ENCONTRADO', 'No encontramos ese reembolso.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_reintentar_reembolso', {
    p_reembolso_id: reembolsoId,
    p_motivo: input.motivo?.trim() || undefined,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseAdminRpcPayload(data, 'No pudimos reintentar el reembolso.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin');
  revalidatePath('/admin/liquidaciones');
  dispararDespachoInmediato('reintentar_reembolso');

  return ok({
    reembolsoId: String(parsed.data.reembolso_id ?? reembolsoId),
    idempotencyKey: String(parsed.data.idempotency_key ?? ''),
    tareaId: String(parsed.data.tarea_id ?? ''),
  });
}

export async function actualizarConfigAdminAction(input: {
  radioInicialM: number;
  radioPasoM: number;
  radioPasoMinutos: number;
  expiracionBuscandoMinutos: number;
  expiracionPendientePagoMinutos: number;
  suspensionUmbralCancelaciones: number;
  suspensionVentanaDias: number;
  suspensionDuracionHoras: number;
  maxIntentosPin: number;
  ubicacionFrescuraSeg: number;
  usarGoogleMaps?: boolean;
  respaldoAlLimiteGratis?: boolean;
}): Promise<Result<{ actualizadoEn: string }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_config', {
    p_radio_inicial_m: Math.round(input.radioInicialM),
    p_radio_paso_m: Math.round(input.radioPasoM),
    p_radio_paso_minutos: Math.round(input.radioPasoMinutos),
    p_expiracion_buscando_minutos: Math.round(input.expiracionBuscandoMinutos),
    p_expiracion_pendiente_pago_minutos: Math.round(input.expiracionPendientePagoMinutos),
    p_suspension_umbral_cancelaciones: Math.round(input.suspensionUmbralCancelaciones),
    p_suspension_ventana_dias: Math.round(input.suspensionVentanaDias),
    p_suspension_duracion_horas: Math.round(input.suspensionDuracionHoras),
    p_max_intentos_pin: Math.round(input.maxIntentosPin),
    p_ubicacion_frescura_seg: Math.round(input.ubicacionFrescuraSeg),
    p_usar_google_maps:
      typeof input.usarGoogleMaps === 'boolean' ? input.usarGoogleMaps : undefined,
    p_respaldo_al_limite_gratis:
      typeof input.respaldoAlLimiteGratis === 'boolean'
        ? input.respaldoAlLimiteGratis
        : undefined,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseAdminRpcPayload(data, 'No pudimos guardar la configuración.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/configuracion');

  return ok({
    actualizadoEn: String(parsed.data.actualizado_en ?? ''),
  });
}

export async function actualizarGoogleMapsConfigAdminAction(input: {
  usarGoogleMaps: boolean;
  respaldoAlLimiteGratis: boolean;
}): Promise<
  Result<{ usarGoogleMaps: boolean; respaldoAlLimiteGratis: boolean; actualizadoEn: string }>
> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_google_maps_config', {
    p_usar_google_maps: Boolean(input.usarGoogleMaps),
    p_respaldo_al_limite_gratis: Boolean(input.respaldoAlLimiteGratis),
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseAdminRpcPayload(data, 'No pudimos guardar los ajustes de Google Maps.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/configuracion');
  revalidatePath('/cliente');
  revalidatePath('/motociclista');

  return ok({
    usarGoogleMaps: Boolean(parsed.data.usar_google_maps),
    respaldoAlLimiteGratis: Boolean(parsed.data.respaldo_al_limite_gratis),
    actualizadoEn: String(parsed.data.actualizado_en ?? ''),
  });
}

function revalidarCiudades(ciudadId?: string) {
  revalidatePath('/admin/ciudades');
  if (ciudadId) revalidatePath(`/admin/ciudades/${ciudadId}`);
  revalidatePath('/cliente');
  revalidatePath('/motociclista');
}

export async function crearCiudadAdminAction(input: {
  codigo: string;
  nombre: string;
  provincia: string;
  centroLat: number;
  centroLng: number;
  copiarTarifasDe: string;
}): Promise<Result<CiudadAdmin>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_crear_ciudad', {
    p_codigo: input.codigo.trim().toUpperCase(),
    p_nombre: input.nombre.trim(),
    p_provincia: input.provincia.trim(),
    p_centro_lat: input.centroLat,
    p_centro_lng: input.centroLng,
    p_copiar_tarifas_de: input.copiarTarifasDe,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos crear la ciudad.');
  if (!parsed.ok) return parsed;
  const ciudad = parsearCiudadAdmin(parsed.data);
  revalidarCiudades(ciudad.id);
  return ok(ciudad);
}

export async function actualizarCiudadAdminAction(input: {
  ciudadId: string;
  nombre: string;
  provincia: string;
  centroLat: number;
  centroLng: number;
  zoom: number;
  tarifaPorKmCentavos: number;
  precioMinimoCentavos: number;
  porcentajeComision: number;
  recargoFranjaCentavos: number;
  cargoCancelacionCentavos: number;
  franjasCriticas: FranjaCriticaConfig[];
}): Promise<Result<CiudadAdmin>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_ciudad', {
    p_ciudad_id: input.ciudadId,
    p_nombre: input.nombre.trim(),
    p_provincia: input.provincia.trim(),
    p_centro_lat: input.centroLat,
    p_centro_lng: input.centroLng,
    p_zoom: Math.round(input.zoom),
    p_tarifa_por_km_centavos: Math.round(input.tarifaPorKmCentavos),
    p_precio_minimo_centavos: Math.round(input.precioMinimoCentavos),
    p_porcentaje_comision: input.porcentajeComision,
    p_recargo_franja_centavos: Math.round(input.recargoFranjaCentavos),
    p_cargo_cancelacion_centavos: Math.round(input.cargoCancelacionCentavos),
    p_franjas_criticas: input.franjasCriticas,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos guardar la ciudad.');
  if (!parsed.ok) return parsed;
  const ciudad = parsearCiudadAdmin(parsed.data);
  revalidarCiudades(ciudad.id);
  return ok(ciudad);
}

export async function cambiarEstadoCiudadAdminAction(input: {
  ciudadId: string;
  activa: boolean;
}): Promise<Result<CiudadAdmin>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_cambiar_estado_ciudad', {
    p_ciudad_id: input.ciudadId,
    p_activa: input.activa,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(
    data,
    input.activa ? 'No pudimos activar la ciudad.' : 'No pudimos pausar la ciudad.'
  );
  if (!parsed.ok) return parsed;
  const ciudad = parsearCiudadAdmin(parsed.data);
  revalidarCiudades(ciudad.id);
  return ok(ciudad);
}

export async function actualizarZonaCiudadAdminAction(
  ciudadId: string,
  geojson: PolygonGeoJson
): Promise<Result<{ zonaServicioGeojson: PolygonGeoJson; zonaAreaKm2: number }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_zona_ciudad', {
    p_ciudad_id: ciudadId,
    p_geojson: geojson,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseAdminRpcPayload(data, 'No pudimos guardar la zona de servicio.');
  if (!parsed.ok) return parsed;

  revalidarCiudades(ciudadId);

  return ok({
    zonaServicioGeojson: parsed.data.zona_servicio_geojson as PolygonGeoJson,
    zonaAreaKm2: Number(parsed.data.zona_area_km2 ?? 0),
  });
}

/** ¿El punto cae dentro de la zona de esa ciudad? Se compara con la zona guardada. */
export async function verificarPuntoZonaAdminAction(
  punto: { lat: number; lng: number },
  ciudadId: string
): Promise<Result<{ enZona: boolean }>> {
  if (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lng)) {
    return err('COORDENADAS_INVALIDAS', 'Las coordenadas indicadas no son válidas.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_punto_en_ciudad', {
    p_ciudad_id: ciudadId,
    p_lat: punto.lat,
    p_lng: punto.lng,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos verificar el punto.');
  if (!parsed.ok) return parsed;

  return ok({ enZona: Boolean(parsed.data.en_zona) });
}

async function esAdminActual(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('es_admin');
  return !error && data === true;
}

/**
 * F-19: «Volver a consultar en Mercado Pago» un pago (cualquier fecha). Registra devoluciones
 * y contracargos que se hayan perdido, igual que el aviso.
 */
export async function volverAConsultarPagoMpAction(input: {
  mpOrderId: string;
  envioId?: string | null;
}): Promise<Result<{ registrado: boolean; resultado: string | null }>> {
  const mpOrderId = input.mpOrderId.trim();
  if (!mpOrderId || mpOrderId.length > 200) {
    return err('ORDER_INVALIDA', 'Falta el número de la Order de Mercado Pago.');
  }
  if (!(await esAdminActual())) {
    return err('NO_AUTORIZADO', 'Solo un administrador puede hacer esto.');
  }

  const res = await consultarYRegistrar(mpOrderId);
  if (!res.ok) {
    return err('MP_ERROR', res.message || 'No pudimos consultar el pago en Mercado Pago.');
  }
  if (res.registrado) {
    dispararDespachoInmediato('admin-volver-a-consultar-mp');
  }
  if (input.envioId) revalidatePath(`/admin/envios/${input.envioId}`);
  revalidatePath('/admin/liquidaciones');
  return ok({ registrado: res.registrado, resultado: res.resultado });
}

/** F-19: corre ahora la misma revisión diaria (pagos aprobados de los últimos 90 días). */
export async function revisarPagosMpAhoraAction(): Promise<Result<RevisionPagosResumen>> {
  if (!(await esAdminActual())) {
    return err('NO_AUTORIZADO', 'Solo un administrador puede hacer esto.');
  }
  try {
    const resumen = await revisarPagosRecientesMp();
    if (resumen.registrados > 0) {
      dispararDespachoInmediato('admin-revisar-pagos-mp');
    }
    revalidatePath('/admin');
    revalidatePath('/admin/liquidaciones');
    return ok(resumen);
  } catch (error) {
    return err(
      'REVISION_ERROR',
      error instanceof Error ? error.message : 'No pudimos revisar los pagos.'
    );
  }
}
