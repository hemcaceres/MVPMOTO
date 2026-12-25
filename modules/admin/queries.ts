import { err, ok, type Result } from '@/lib/result';
import { createClient } from '@/lib/supabase/server';
import { parseAdminRpcPayload } from './errors';
import type {
  CiudadAdmin,
  ConfigAdminData,
  CuentaAjusteAdmin,
  CuentaCorrienteComercioItem,
  DetalleEnvioAdmin,
  EnvioListadoAdminItem,
  EstadoEnvioAdmin,
  EstadoLiquidacionComercioAdmin,
  FiltroMotociclistasAdmin,
  FranjaCriticaConfig,
  LiquidacionMotociclistaItem,
  ListadoCuentasCorrientesData,
  ListadoEnviosAdminData,
  ListadoLiquidacionesMotociclistasData,
  ListadoMotociclistasAdminData,
  ListadoMovimientosAdminData,
  ListadoReembolsosAdminData,
  MotociclistaDetalleAdmin,
  MotociclistaListadoAdminItem,
  MovimientoAdminItem,
  PolygonGeoJson,
  ReembolsoAdminItem,
  ResumenOperativoAdmin,
  RolUsuarioAdmin,
  SentidoMovimientoAdmin,
  ServicioGoogleMapsAdmin,
  UsoGoogleMapsAdminData,
} from './types';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => Boolean(asRecord(item)))
    : [];
}

export async function obtenerResumenOperativoAdmin(params?: {
  ciudadId?: string | null;
}): Promise<Result<ResumenOperativoAdmin>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_obtener_resumen_operativo', {
    p_ciudad_id: params?.ciudadId || undefined,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar el resumen operativo.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  return ok({
    enviosActivos: Number(d.envios_activos ?? 0),
    enviosPendientePago: Number(d.envios_pendiente_pago ?? 0),
    enviosBuscando: Number(d.envios_buscando ?? 0),
    enviosAceptado: Number(d.envios_aceptado ?? 0),
    enviosRetirado: Number(d.envios_retirado ?? 0),
    enviosNoEntregado: Number(d.envios_no_entregado ?? 0),
    motociclistasDisponibles: Number(d.motociclistas_disponibles ?? 0),
    motociclistasSuspendidos: Number(d.motociclistas_suspendidos ?? 0),
    reembolsosFallidos: Number(d.reembolsos_fallidos ?? 0),
    tareasSalientesFallidas: Number(d.tareas_salientes_fallidas ?? 0),
  });
}

export async function listarEnviosAdmin(params?: {
  estado?: EstadoEnvioAdmin | null;
  busqueda?: string | null;
  soloIncidencias?: boolean;
  limite?: number;
  offset?: number;
  ciudadId?: string | null;
}): Promise<Result<ListadoEnviosAdminData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_listar_envios', {
    p_estado: params?.estado ?? undefined,
    p_busqueda: params?.busqueda?.trim() || undefined,
    p_solo_incidencias: Boolean(params?.soloIncidencias),
    p_limite: params?.limite ?? 50,
    p_offset: params?.offset ?? 0,
    p_ciudad_id: params?.ciudadId || undefined,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar los envíos.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const items: EnvioListadoAdminItem[] = asArray(d.items).map((item) => ({
    id: String(item.id ?? ''),
    estado: item.estado as EstadoEnvioAdmin,
    tipoCliente: item.tipo_cliente as 'comercio' | 'particular',
    clienteId: String(item.cliente_id ?? ''),
    clienteNombre: String(item.cliente_nombre ?? ''),
    comercioNombre: typeof item.comercio_nombre === 'string' ? item.comercio_nombre : null,
    motociclistaId: typeof item.motociclista_id === 'string' ? item.motociclista_id : null,
    motociclistaNombre:
      typeof item.motociclista_nombre === 'string' ? item.motociclista_nombre : null,
    origenDireccion: String(item.origen_direccion ?? ''),
    destinoDireccion: String(item.destino_direccion ?? ''),
    destinatarioNombre: String(item.destinatario_nombre ?? ''),
    descripcionPaquete: String(item.descripcion_paquete ?? ''),
    precioCentavos: Number(item.precio_centavos ?? 0),
    cargoCancelacionCentavos: Number(item.cargo_cancelacion_centavos ?? 0),
    enFranjaCritica: Boolean(item.en_franja_critica),
    pinBloqueado: Boolean(item.pin_bloqueado),
    tieneReembolsoFallido: Boolean(item.tiene_reembolso_fallido),
    tieneTareaFallida: Boolean(item.tiene_tarea_fallida),
    buscandoDesde: typeof item.buscando_desde === 'string' ? item.buscando_desde : null,
    aceptadoEn: typeof item.aceptado_en === 'string' ? item.aceptado_en : null,
    retiradoEn: typeof item.retirado_en === 'string' ? item.retirado_en : null,
    finalizadoEn: typeof item.finalizado_en === 'string' ? item.finalizado_en : null,
    creadoEn: String(item.creado_en ?? ''),
    ciudadCodigo: typeof item.ciudad_codigo === 'string' ? item.ciudad_codigo : null,
    ciudadNombre: typeof item.ciudad_nombre === 'string' ? item.ciudad_nombre : null,
  }));

  return ok({
    total: Number(d.total ?? items.length),
    limite: Number(d.limite ?? params?.limite ?? 50),
    offset: Number(d.offset ?? params?.offset ?? 0),
    items,
  });
}

export async function obtenerDetalleEnvioAdmin(
  envioId: string
): Promise<Result<DetalleEnvioAdmin>> {
  const id = envioId.trim();
  if (!id) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_obtener_detalle_envio', {
    p_envio_id: id,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar el detalle del envío.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const e = asRecord(d.envio) ?? {};
  const pin = asRecord(d.pin_estado) ?? {};

  return ok({
    envio: {
      id: String(e.id ?? id),
      estado: e.estado as EstadoEnvioAdmin,
      tipoCliente: e.tipo_cliente as 'comercio' | 'particular',
      clienteId: String(e.cliente_id ?? ''),
      clienteNombre: String(e.cliente_nombre ?? ''),
      clienteTelefono: typeof e.cliente_telefono === 'string' ? e.cliente_telefono : null,
      comercioNombre: typeof e.comercio_nombre === 'string' ? e.comercio_nombre : null,
      motociclistaId: typeof e.motociclista_id === 'string' ? e.motociclista_id : null,
      motociclistaNombre:
        typeof e.motociclista_nombre === 'string' ? e.motociclista_nombre : null,
      motociclistaTelefono:
        typeof e.motociclista_telefono === 'string' ? e.motociclista_telefono : null,
      origenDireccion: String(e.origen_direccion ?? ''),
      destinoDireccion: String(e.destino_direccion ?? ''),
      distanciaM: Number(e.distancia_m ?? 0),
      duracionSeg: Number(e.duracion_seg ?? 0),
      descripcionPaquete: String(e.descripcion_paquete ?? ''),
      destinatarioNombre: String(e.destinatario_nombre ?? ''),
      destinatarioTelefono: String(e.destinatario_telefono ?? ''),
      precioBaseCentavos: Number(e.precio_base_centavos ?? 0),
      recargoCentavos: Number(e.recargo_centavos ?? 0),
      precioCentavos: Number(e.precio_centavos ?? 0),
      comisionCentavos: Number(e.comision_centavos ?? 0),
      gananciaMotociclistaCentavos: Number(e.ganancia_motociclista_centavos ?? 0),
      cargoCancelacionCentavos: Number(e.cargo_cancelacion_centavos ?? 0),
      enFranjaCritica: Boolean(e.en_franja_critica),
      buscandoDesde: typeof e.buscando_desde === 'string' ? e.buscando_desde : null,
      aceptadoEn: typeof e.aceptado_en === 'string' ? e.aceptado_en : null,
      retiradoEn: typeof e.retirado_en === 'string' ? e.retirado_en : null,
      finalizadoEn: typeof e.finalizado_en === 'string' ? e.finalizado_en : null,
      creadoEn: String(e.creado_en ?? ''),
    },
    pinEstado: {
      intentosFallidos: Number(pin.intentos_fallidos ?? 0),
      maxIntentosPin: Number(pin.max_intentos_pin ?? 5),
      pinBloqueado: Boolean(pin.pin_bloqueado),
    },
    eventos: asArray(d.eventos).map((ev) => ({
      id: String(ev.id ?? ''),
      estadoAnterior: (ev.estado_anterior as EstadoEnvioAdmin | null) ?? null,
      estadoNuevo: ev.estado_nuevo as EstadoEnvioAdmin,
      actorId: typeof ev.actor_id === 'string' ? ev.actor_id : null,
      actorRol: (ev.actor_rol as RolUsuarioAdmin | null) ?? null,
      motivo: typeof ev.motivo === 'string' ? ev.motivo : null,
      creadoEn: String(ev.creado_en ?? ''),
    })),
    ofertas: asArray(d.ofertas).map((o) => ({
      id: String(o.id ?? ''),
      motociclistaId: String(o.motociclista_id ?? ''),
      motociclistaNombre: String(o.motociclista_nombre ?? ''),
      estado: String(o.estado ?? ''),
      distanciaAlOrigenM: Number(o.distancia_al_origen_m ?? 0),
      radioAplicadoM: Number(o.radio_aplicado_m ?? 0),
      creadoEn: String(o.creado_en ?? ''),
    })),
    pagos: asArray(d.pagos).map((pg) => ({
      id: String(pg.id ?? ''),
      mpPaymentId: String(pg.mp_payment_id ?? ''),
      mpPreferenceId: typeof pg.mp_preference_id === 'string' ? pg.mp_preference_id : null,
      estado: String(pg.estado ?? ''),
      estadoDetalle: typeof pg.estado_detalle === 'string' ? pg.estado_detalle : null,
      montoCentavos: Number(pg.monto_centavos ?? 0),
      moneda: String(pg.moneda ?? 'ARS'),
      esTardio: Boolean(pg.es_tardio),
      esDuplicado: Boolean(pg.es_duplicado),
      esMontoDivergente: Boolean(pg.es_monto_divergente),
      creadoEn: String(pg.creado_en ?? ''),
    })),
    reembolsos: asArray(d.reembolsos).map((r) => ({
      id: String(r.id ?? ''),
      pagoId: String(r.pago_id ?? ''),
      motivo: String(r.motivo ?? ''),
      montoCentavos: Number(r.monto_centavos ?? 0),
      estado: String(r.estado ?? ''),
      idempotencyKey: String(r.idempotency_key ?? ''),
      mpRefundId: typeof r.mp_refund_id === 'string' ? r.mp_refund_id : null,
      errorDetalle: typeof r.error_detalle === 'string' ? r.error_detalle : null,
      intentos: Number(r.intentos ?? 0),
      creadoEn: String(r.creado_en ?? ''),
      actualizadoEn: String(r.actualizado_en ?? ''),
    })),
    movimientos: asArray(d.movimientos).map((m) => ({
      id: String(m.id ?? ''),
      perfilId: typeof m.perfil_id === 'string' ? m.perfil_id : null,
      tipo: String(m.tipo ?? ''),
      sentido: m.sentido as SentidoMovimientoAdmin,
      montoCentavos: Number(m.monto_centavos ?? 0),
      nota: typeof m.nota === 'string' ? m.nota : null,
      creadoEn: String(m.creado_en ?? ''),
    })),
    tareasSalientes: asArray(d.tareas_salientes).map((ts) => ({
      id: String(ts.id ?? ''),
      tipo: String(ts.tipo ?? ''),
      estado: String(ts.estado ?? ''),
      intentos: Number(ts.intentos ?? 0),
      maxIntentos: Number(ts.max_intentos ?? 5),
      ultimoError: typeof ts.ultimo_error === 'string' ? ts.ultimo_error : null,
      disponibleEn: String(ts.disponible_en ?? ''),
      procesadaEn: typeof ts.procesada_en === 'string' ? ts.procesada_en : null,
      creadoEn: String(ts.creado_en ?? ''),
    })),
  });
}

export async function listarMotociclistasAdmin(params?: {
  filtro?: FiltroMotociclistasAdmin;
  busqueda?: string | null;
  limite?: number;
  offset?: number;
}): Promise<Result<ListadoMotociclistasAdminData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_listar_motociclistas', {
    p_filtro: params?.filtro ?? 'todos',
    p_busqueda: params?.busqueda?.trim() || undefined,
    p_limite: params?.limite ?? 50,
    p_offset: params?.offset ?? 0,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar los motociclistas.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const items: MotociclistaListadoAdminItem[] = asArray(d.items).map((item) => ({
    perfilId: String(item.perfil_id ?? ''),
    nombre: String(item.nombre ?? ''),
    disponible: Boolean(item.disponible),
    datosPrivadosCompletos: Boolean(item.datos_privados_completos),
    suspendidoAdmin: Boolean(item.suspendido_admin),
    suspendidoHasta: typeof item.suspendido_hasta === 'string' ? item.suspendido_hasta : null,
    ultimaSuspensionFin:
      typeof item.ultima_suspension_fin === 'string' ? item.ultima_suspension_fin : null,
    dniEnmascarado: typeof item.dni_enmascarado === 'string' ? item.dni_enmascarado : null,
    envioActivoId: typeof item.envio_activo_id === 'string' ? item.envio_activo_id : null,
    envioActivoEstado: (item.envio_activo_estado as EstadoEnvioAdmin | null) ?? null,
    cancelacionesRecientes: Number(item.cancelaciones_recientes ?? 0),
    creadoEn: String(item.creado_en ?? ''),
  }));

  return ok({
    total: Number(d.total ?? items.length),
    limite: Number(d.limite ?? params?.limite ?? 50),
    offset: Number(d.offset ?? params?.offset ?? 0),
    items,
  });
}

export async function obtenerDetalleMotociclistaAdmin(
  perfilId: string
): Promise<Result<MotociclistaDetalleAdmin>> {
  const id = perfilId.trim();
  if (!id) {
    return err('MOTOCICLISTA_NO_ENCONTRADO', 'No encontramos ese motociclista.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_obtener_motociclista_detalle', {
    p_perfil_id: id,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar el perfil del motociclista.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const ea = asRecord(d.envio_activo);

  return ok({
    perfilId: String(d.perfil_id ?? id),
    nombre: String(d.nombre ?? ''),
    telefono: typeof d.telefono === 'string' ? d.telefono : null,
    disponible: Boolean(d.disponible),
    datosPrivadosCompletos: Boolean(d.datos_privados_completos),
    suspendidoAdmin: Boolean(d.suspendido_admin),
    suspendidoHasta: typeof d.suspendido_hasta === 'string' ? d.suspendido_hasta : null,
    ultimaSuspensionFin:
      typeof d.ultima_suspension_fin === 'string' ? d.ultima_suspension_fin : null,
    dniNumero: typeof d.dni_numero === 'string' ? d.dni_numero : null,
    dniFotoPath: typeof d.dni_foto_path === 'string' ? d.dni_foto_path : null,
    cvuCbu: typeof d.cvu_cbu === 'string' ? d.cvu_cbu : null,
    envioActivo: ea
      ? {
          id: String(ea.id ?? ''),
          estado: ea.estado as EstadoEnvioAdmin,
          origenDireccion: String(ea.origen_direccion ?? ''),
          destinoDireccion: String(ea.destino_direccion ?? ''),
        }
      : null,
    cancelacionesRecientes: Number(d.cancelaciones_recientes ?? 0),
    saldoPendienteCentavos: Number(d.saldo_pendiente_centavos ?? 0),
    historialReciente: asArray(d.historial_reciente).map((h) => ({
      id: String(h.id ?? ''),
      estado: h.estado as EstadoEnvioAdmin,
      origenDireccion: String(h.origen_direccion ?? ''),
      destinoDireccion: String(h.destino_direccion ?? ''),
      gananciaMotociclistaCentavos: Number(h.ganancia_motociclista_centavos ?? 0),
      creadoEn: String(h.creado_en ?? ''),
      finalizadoEn: typeof h.finalizado_en === 'string' ? h.finalizado_en : null,
    })),
  });
}

export async function listarLiquidacionesMotociclistasAdmin(params?: {
  periodoDesde?: string | null;
  periodoHasta?: string | null;
  soloPendientes?: boolean;
}): Promise<Result<ListadoLiquidacionesMotociclistasData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_listar_liquidaciones_motociclistas', {
    p_periodo_desde: params?.periodoDesde || undefined,
    p_periodo_hasta: params?.periodoHasta || undefined,
    p_solo_pendientes: Boolean(params?.soloPendientes),
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar las liquidaciones.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const items: LiquidacionMotociclistaItem[] = asArray(d.items).map((item) => ({
    perfilId: String(item.perfil_id ?? ''),
    nombre: String(item.nombre ?? ''),
    netoCentavos: Number(item.neto_centavos ?? 0),
    cantidadViajes: Number(item.cantidad_viajes ?? 0),
    cantidadMovimientos: Number(item.cantidad_movimientos ?? 0),
    liquidacionId: typeof item.liquidacion_id === 'string' ? item.liquidacion_id : null,
    transferido: Boolean(item.transferido),
    transferidoEn: typeof item.transferido_en === 'string' ? item.transferido_en : null,
    referencia: typeof item.referencia === 'string' ? item.referencia : null,
    nota: typeof item.nota === 'string' ? item.nota : null,
  }));

  return ok({
    periodoDesde: String(d.periodo_desde ?? ''),
    periodoHasta: String(d.periodo_hasta ?? ''),
    items,
  });
}

export async function listarCuentasCorrientesComerciosAdmin(params?: {
  mesInicio?: string | null;
  estado?: EstadoLiquidacionComercioAdmin | null;
}): Promise<Result<ListadoCuentasCorrientesData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_listar_cuentas_corrientes_comercios', {
    p_mes_inicio: params?.mesInicio || undefined,
    p_estado: params?.estado ?? undefined,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar las cuentas corrientes.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const items: CuentaCorrienteComercioItem[] = asArray(d.items).map((item) => ({
    perfilId: String(item.perfil_id ?? ''),
    nombreComercio: String(item.nombre_comercio ?? ''),
    cuit: String(item.cuit ?? ''),
    contactoNombre: String(item.contacto_nombre ?? ''),
    netoCentavos: Number(item.neto_centavos ?? 0),
    cantidadEnvios: Number(item.cantidad_envios ?? 0),
    cantidadMovimientos: Number(item.cantidad_movimientos ?? 0),
    liquidacionId: typeof item.liquidacion_id === 'string' ? item.liquidacion_id : null,
    estado: (item.estado as EstadoLiquidacionComercioAdmin) ?? 'pendiente',
    facturadoEn: typeof item.facturado_en === 'string' ? item.facturado_en : null,
    pagadoEn: typeof item.pagado_en === 'string' ? item.pagado_en : null,
    referencia: typeof item.referencia === 'string' ? item.referencia : null,
    nota: typeof item.nota === 'string' ? item.nota : null,
  }));

  return ok({
    mesInicio: String(d.mes_inicio ?? ''),
    mesFin: String(d.mes_fin ?? ''),
    esCerrado: Boolean(d.es_cerrado),
    items,
  });
}

export async function listarMovimientosAdmin(params?: {
  perfilId?: string | null;
  tipo?: string | null;
  limite?: number;
  offset?: number;
}): Promise<Result<ListadoMovimientosAdminData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_listar_movimientos', {
    p_perfil_id: params?.perfilId || undefined,
    p_tipo: params?.tipo || undefined,
    p_limite: params?.limite ?? 50,
    p_offset: params?.offset ?? 0,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar los movimientos.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const items: MovimientoAdminItem[] = asArray(d.items).map((item) => ({
    id: String(item.id ?? ''),
    envioId: typeof item.envio_id === 'string' ? item.envio_id : null,
    perfilId: typeof item.perfil_id === 'string' ? item.perfil_id : null,
    perfilNombre: typeof item.perfil_nombre === 'string' ? item.perfil_nombre : null,
    perfilRol: (item.perfil_rol as RolUsuarioAdmin | null) ?? null,
    tipo: String(item.tipo ?? ''),
    sentido: item.sentido as SentidoMovimientoAdmin,
    montoCentavos: Number(item.monto_centavos ?? 0),
    nota: typeof item.nota === 'string' ? item.nota : null,
    creadoEn: String(item.creado_en ?? ''),
  }));

  return ok({
    total: Number(d.total ?? items.length),
    limite: Number(d.limite ?? params?.limite ?? 50),
    offset: Number(d.offset ?? params?.offset ?? 0),
    items,
  });
}

export async function listarReembolsosAdmin(params?: {
  estado?: string | null;
  limite?: number;
  offset?: number;
}): Promise<Result<ListadoReembolsosAdminData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_listar_reembolsos', {
    p_estado: params?.estado || undefined,
    p_limite: params?.limite ?? 50,
    p_offset: params?.offset ?? 0,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar los reembolsos.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const items: ReembolsoAdminItem[] = asArray(d.items).map((item) => ({
    id: String(item.id ?? ''),
    envioId: String(item.envio_id ?? ''),
    pagoId: String(item.pago_id ?? ''),
    clienteNombre: String(item.cliente_nombre ?? ''),
    motivo: String(item.motivo ?? ''),
    montoCentavos: Number(item.monto_centavos ?? 0),
    estado: String(item.estado ?? ''),
    idempotencyKey: String(item.idempotency_key ?? ''),
    mpRefundId: typeof item.mp_refund_id === 'string' ? item.mp_refund_id : null,
    errorDetalle: typeof item.error_detalle === 'string' ? item.error_detalle : null,
    intentos: Number(item.intentos ?? 0),
    creadoEn: String(item.creado_en ?? ''),
    actualizadoEn: String(item.actualizado_en ?? ''),
  }));

  return ok({
    total: Number(d.total ?? items.length),
    limite: Number(d.limite ?? params?.limite ?? 50),
    offset: Number(d.offset ?? params?.offset ?? 0),
    items,
  });
}

function parsearFranjas(value: unknown): FranjaCriticaConfig[] {
  return Array.isArray(value)
    ? value
        .filter((f): f is Record<string, unknown> => Boolean(asRecord(f)))
        .map((f) => ({
          dias: Array.isArray(f.dias) ? f.dias.map((n) => Number(n)) : [],
          desde: String(f.desde ?? ''),
          hasta: String(f.hasta ?? ''),
        }))
    : [];
}

export async function obtenerConfigAdmin(): Promise<Result<ConfigAdminData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_obtener_config');
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar la configuración.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  return ok({
    radioInicialM: Number(d.radio_inicial_m ?? 0),
    radioPasoM: Number(d.radio_paso_m ?? 0),
    radioPasoMinutos: Number(d.radio_paso_minutos ?? 0),
    expiracionBuscandoMinutos: Number(d.expiracion_buscando_minutos ?? 0),
    expiracionPendientePagoMinutos: Number(d.expiracion_pendiente_pago_minutos ?? 0),
    suspensionUmbralCancelaciones: Number(d.suspension_umbral_cancelaciones ?? 0),
    suspensionVentanaDias: Number(d.suspension_ventana_dias ?? 0),
    suspensionDuracionHoras: Number(d.suspension_duracion_horas ?? 0),
    maxIntentosPin: Number(d.max_intentos_pin ?? 0),
    ubicacionFrescuraSeg: Number(d.ubicacion_frescura_seg ?? 0),
    usarGoogleMaps: Boolean(d.usar_google_maps),
    respaldoAlLimiteGratis: d.respaldo_al_limite_gratis !== false,
    costoMpPorcentaje: Number(d.costo_mp_porcentaje ?? 0),
    ccTopeGeneralCentavos: Number(d.cc_tope_general_centavos ?? 5000000),
    ccDiaVencimiento: Number(d.cc_dia_vencimiento ?? 10),
    ccUmbralAvisoPct: Number(d.cc_umbral_aviso_pct ?? 80),
    actualizadoEn: String(d.actualizado_en ?? ''),
  });
}

export async function obtenerUsoGoogleMapsAdmin(
  mes?: string
): Promise<Result<UsoGoogleMapsAdminData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_obtener_uso_google_maps', {
    p_mes: mes?.trim() || undefined,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar el uso de Google Maps.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const servicios = asArray(d.servicios).map((item) => ({
    servicio: String(item.servicio ?? 'maps_js') as ServicioGoogleMapsAdmin,
    usos: Number(item.usos ?? 0),
    umbral: Number(item.umbral ?? 9500),
    avisoEnviadoAt: typeof item.aviso_enviado_at === 'string' ? item.aviso_enviado_at : null,
    enRespaldo: Boolean(item.en_respaldo),
  }));

  return ok({
    mes: String(d.mes ?? ''),
    usarGoogleMaps: Boolean(d.usar_google_maps),
    respaldoAlLimiteGratis: d.respaldo_al_limite_gratis !== false,
    servicios,
  });
}

export function parsearCiudadAdmin(c: Record<string, unknown>): CiudadAdmin {
  return {
    id: String(c.id ?? ''),
    codigo: String(c.codigo ?? ''),
    nombre: String(c.nombre ?? ''),
    provincia: String(c.provincia ?? ''),
    activa: Boolean(c.activa),
    centroLat: Number(c.centro_lat ?? 0),
    centroLng: Number(c.centro_lng ?? 0),
    zoom: Number(c.zoom ?? 14),
    tarifaPorKmCentavos: Number(c.tarifa_por_km_centavos ?? 0),
    precioMinimoCentavos: Number(c.precio_minimo_centavos ?? 0),
    porcentajeComision: Number(c.porcentaje_comision ?? 0),
    recargoFranjaCentavos: Number(c.recargo_franja_centavos ?? 0),
    cargoCancelacionCentavos: Number(c.cargo_cancelacion_centavos ?? 0),
    franjasCriticas: parsearFranjas(c.franjas_criticas),
    zonaServicioGeojson: c.zona_servicio_geojson as PolygonGeoJson,
    zonaAreaKm2: Number(c.zona_area_km2 ?? 0),
    actualizadoEn: String(c.actualizado_en ?? ''),
  };
}

export async function listarCiudadesAdmin(): Promise<Result<CiudadAdmin[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_listar_ciudades');
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const root = asRecord(data);
  if (!root || root.ok !== true) {
    const e = asRecord(root?.error);
    return err(String(e?.code ?? 'RPC_ERROR'), String(e?.message ?? 'No pudimos cargar las ciudades.'));
  }
  const items = Array.isArray(root.data) ? root.data : [];
  return ok(
    items
      .filter((c): c is Record<string, unknown> => Boolean(asRecord(c)))
      .map(parsearCiudadAdmin)
  );
}

export async function listarCuentasAjusteAdmin(): Promise<Result<CuentaAjusteAdmin[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_listar_cuentas_ajuste');
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parseAdminRpcPayload(data, 'No pudimos cargar las cuentas para ajustes.');
  if (!parsed.ok) return parsed;

  const items: CuentaAjusteAdmin[] = asArray(parsed.data.items).map((item) => ({
    perfilId: String(item.perfil_id ?? ''),
    nombre: String(item.nombre ?? ''),
    rol: item.rol === 'comercio' ? 'comercio' : 'motociclista',
    nombreComercio: typeof item.nombre_comercio === 'string' ? item.nombre_comercio : null,
    cuit: typeof item.cuit === 'string' ? item.cuit : null,
  }));

  return ok(items);
}

/** F-19: devoluciones y contracargos hechos por fuera de la app, por pago del envío. */
export type DevolucionMpPagoAdmin = {
  mpOrderId: string | null;
  montoDevueltoExternoCentavos: number;
  contracargoEn: string | null;
};

export async function obtenerDevolucionesMpPagosEnvio(
  envioId: string
): Promise<Record<string, DevolucionMpPagoAdmin>> {
  if (!envioId) return {};
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('pagos')
    .select('id, mp_order_id, monto_devuelto_externo_centavos, contracargo_en')
    .eq('envio_id', envioId);
  if (error || !data) return {};
  const out: Record<string, DevolucionMpPagoAdmin> = {};
  for (const p of data) {
    out[p.id] = {
      mpOrderId: p.mp_order_id,
      montoDevueltoExternoCentavos: Number(p.monto_devuelto_externo_centavos ?? 0),
      contracargoEn: p.contracargo_en,
    };
  }
  return out;
}
