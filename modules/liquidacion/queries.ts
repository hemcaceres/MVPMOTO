import { err, ok, type Result } from '@/lib/result';
import { createClient } from '@/lib/supabase/server';
import { parsearResumenCuentaCorriente } from '@/modules/cuenta-corriente/queries';
import type {
  ComprobanteComercioInfo,
  ComprobanteEnvio,
  EnvioHistorialItem,
  EstadoEnvioLiquidacion,
  EstadoLiquidacionComercio,
  GananciaPorDiaItem,
  GananciaPorSemanaItem,
  GananciasMotociclistaData,
  GastoMensualComercioData,
  GastoMensualItem,
  HistorialClienteData,
  PagoCuentaCorrienteItem,
  RolClienteLiquidacion,
  SentidoMovimiento,
  TipoMovimiento,
  ViajeGananciaItem,
} from './types';

function parseRpcPayload(
  raw: unknown,
  fallbackMessage: string
): Result<Record<string, unknown>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return err('RPC_ERROR', fallbackMessage);
  }
  const obj = raw as Record<string, unknown>;
  if (obj.ok !== true) {
    const rpcErr =
      obj.error && typeof obj.error === 'object' && !Array.isArray(obj.error)
        ? (obj.error as Record<string, unknown>)
        : null;
    return err(
      typeof rpcErr?.code === 'string' ? rpcErr.code : 'RPC_ERROR',
      typeof rpcErr?.message === 'string' ? rpcErr.message : fallbackMessage
    );
  }
  if (!obj.data || typeof obj.data !== 'object' || Array.isArray(obj.data)) {
    return err('RPC_ERROR', fallbackMessage);
  }
  return ok(obj.data as Record<string, unknown>);
}

export async function obtenerHistorialCliente(
  limite = 50,
  offset = 0
): Promise<Result<HistorialClienteData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_historial_cliente', {
    p_limite: limite,
    p_offset: offset,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcPayload(data, 'No pudimos cargar el historial de envíos.');
  if (!parsed.ok) return parsed;

  const payload = parsed.data;
  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const items: EnvioHistorialItem[] = rawItems
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: String(item.id ?? ''),
      estado: item.estado as EstadoEnvioLiquidacion,
      tipoCliente: item.tipo_cliente as RolClienteLiquidacion,
      origenDireccion: String(item.origen_direccion ?? ''),
      destinoDireccion: String(item.destino_direccion ?? ''),
      distanciaM: Number(item.distancia_m ?? 0),
      duracionSeg: Number(item.duracion_seg ?? 0),
      descripcionPaquete: String(item.descripcion_paquete ?? ''),
      destinatarioNombre: String(item.destinatario_nombre ?? ''),
      precioBaseCentavos: Number(item.precio_base_centavos ?? 0),
      recargoCentavos: Number(item.recargo_centavos ?? 0),
      precioCentavos: Number(item.precio_centavos ?? 0),
      cargoCancelacionCentavos: Number(item.cargo_cancelacion_centavos ?? 0),
      importeCentavos: Number(item.importe_centavos ?? 0),
      enFranjaCritica: Boolean(item.en_franja_critica),
      tieneComprobante: Boolean(item.tiene_comprobante),
      buscandoDesde: typeof item.buscando_desde === 'string' ? item.buscando_desde : null,
      aceptadoEn: typeof item.aceptado_en === 'string' ? item.aceptado_en : null,
      retiradoEn: typeof item.retirado_en === 'string' ? item.retirado_en : null,
      finalizadoEn: typeof item.finalizado_en === 'string' ? item.finalizado_en : null,
      creadoEn: String(item.creado_en ?? ''),
    }));

  return ok({
    total: Number(payload.total ?? items.length),
    limite: Number(payload.limite ?? limite),
    offset: Number(payload.offset ?? offset),
    items,
  });
}

export async function obtenerComprobanteEnvio(
  envioId: string
): Promise<Result<ComprobanteEnvio>> {
  if (!envioId) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_comprobante_envio', {
    p_envio_id: envioId,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcPayload(data, 'No pudimos cargar el comprobante.');
  if (!parsed.ok) return parsed;

  const row = parsed.data;
  const rawComercio =
    row.comercio && typeof row.comercio === 'object' && !Array.isArray(row.comercio)
      ? (row.comercio as Record<string, unknown>)
      : null;

  const comercio: ComprobanteComercioInfo | null = rawComercio
    ? {
        nombreComercio: String(rawComercio.nombre_comercio ?? ''),
        cuit: String(rawComercio.cuit ?? ''),
        condicionIva: String(rawComercio.condicion_iva ?? ''),
        direccion: String(rawComercio.direccion ?? ''),
      }
    : null;

  return ok({
    envioId: String(row.envio_id ?? envioId),
    numeroComprobante: String(row.numero_comprobante ?? ''),
    leyenda: String(row.leyenda ?? 'Comprobante no fiscal — No válido como factura'),
    estado: row.estado as EstadoEnvioLiquidacion,
    tipoCliente: row.tipo_cliente as RolClienteLiquidacion,
    clienteNombre: String(row.cliente_nombre ?? ''),
    comercio,
    origenDireccion: String(row.origen_direccion ?? ''),
    destinoDireccion: String(row.destino_direccion ?? ''),
    distanciaM: Number(row.distancia_m ?? 0),
    duracionSeg: Number(row.duracion_seg ?? 0),
    descripcionPaquete: String(row.descripcion_paquete ?? ''),
    destinatarioNombre: String(row.destinatario_nombre ?? ''),
    enFranjaCritica: Boolean(row.en_franja_critica),
    precioBaseCentavos: Number(row.precio_base_centavos ?? 0),
    recargoCentavos: Number(row.recargo_centavos ?? 0),
    precioCentavos: Number(row.precio_centavos ?? 0),
    cargoCancelacionCentavos: Number(row.cargo_cancelacion_centavos ?? 0),
    importeTotalCentavos: Number(row.importe_total_centavos ?? 0),
    esCargoCancelacion: Boolean(row.es_cargo_cancelacion),
    creadoEn: String(row.creado_en ?? ''),
    finalizadoEn: typeof row.finalizado_en === 'string' ? row.finalizado_en : null,
    emitidoEn: String(row.emitido_en ?? ''),
  });
}

export async function obtenerGastoMensualComercio(): Promise<Result<GastoMensualComercioData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_gasto_mensual_comercio');

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcPayload(data, 'No pudimos cargar tu gasto mensual.');
  if (!parsed.ok) return parsed;

  const payload = parsed.data;
  const rawMeses = Array.isArray(payload.meses) ? payload.meses : [];
  const meses: GastoMensualItem[] = rawMeses
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      mesInicio: String(item.mes_inicio ?? ''),
      mesFin: String(item.mes_fin ?? ''),
      totalCentavos: Number(item.total_centavos ?? 0),
      pagadoCentavos: typeof item.pagado_centavos === 'number' ? item.pagado_centavos : 0,
      pendienteCentavos:
        typeof item.pendiente_centavos === 'number' ? item.pendiente_centavos : 0,
      cantidadEnvios: Number(item.cantidad_envios ?? 0),
      cantidadMovimientos: Number(item.cantidad_movimientos ?? 0),
      estado: (item.estado as EstadoLiquidacionComercio) ?? 'pendiente',
      facturadoEn: typeof item.facturado_en === 'string' ? item.facturado_en : null,
      pagadoEn: typeof item.pagado_en === 'string' ? item.pagado_en : null,
      referencia: typeof item.referencia === 'string' ? item.referencia : null,
      esMesActual: Boolean(item.es_mes_actual),
      esCerrado: typeof item.es_cerrado === 'boolean' ? item.es_cerrado : undefined,
      fechaVencimiento:
        typeof item.fecha_vencimiento === 'string' ? item.fecha_vencimiento : null,
      vencido: Boolean(item.vencido),
    }));

  const rawCc =
    payload.cuenta_corriente &&
    typeof payload.cuenta_corriente === 'object' &&
    !Array.isArray(payload.cuenta_corriente)
      ? (payload.cuenta_corriente as Record<string, unknown>)
      : null;

  const rawPagos = Array.isArray(payload.pagos_recientes) ? payload.pagos_recientes : [];
  const pagosRecientes: PagoCuentaCorrienteItem[] = rawPagos
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: String(item.id ?? ''),
      montoCentavos: Number(item.monto_centavos ?? 0),
      estado:
        item.estado === 'aprobado' ||
        item.estado === 'rechazado' ||
        item.estado === 'cancelado'
          ? item.estado
          : 'pendiente',
      estadoDetalle: typeof item.estado_detalle === 'string' ? item.estado_detalle : null,
      mpOrderId: typeof item.mp_order_id === 'string' ? item.mp_order_id : null,
      acreditadoEn: typeof item.acreditado_en === 'string' ? item.acreditado_en : null,
      creadoEn: String(item.creado_en ?? ''),
      montoDevueltoCentavos: 0,
      contracargo: false,
    }));

  // F-19 (REV-F18-O03): devoluciones y contracargos de cada pago reciente (RLS: sólo los propios).
  const idsPagos = pagosRecientes.map((p) => p.id).filter(Boolean);
  if (idsPagos.length > 0) {
    const { data: devs } = await supabase
      .from('pagos_cuenta_corriente')
      .select('id, monto_devuelto_centavos, contracargo_en')
      .in('id', idsPagos);
    const porId = new Map((devs ?? []).map((d) => [d.id, d]));
    for (const p of pagosRecientes) {
      const d = porId.get(p.id);
      if (!d) continue;
      p.montoDevueltoCentavos = Number(d.monto_devuelto_centavos ?? 0);
      p.contracargo = Boolean(d.contracargo_en);
    }
  }

  return ok({
    mesActualInicio: String(payload.mes_actual_inicio ?? ''),
    mesActualCentavos: Number(payload.mes_actual_centavos ?? 0),
    mesActualEnvios: Number(payload.mes_actual_envios ?? 0),
    mesActualEstado: (payload.mes_actual_estado as EstadoLiquidacionComercio) ?? 'pendiente',
    meses,
    cuentaCorriente: rawCc ? parsearResumenCuentaCorriente(rawCc) : null,
    pagosRecientes,
  });
}

export async function obtenerGananciasMotociclista(
  limiteViajes = 50,
  offsetViajes = 0
): Promise<Result<GananciasMotociclistaData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_ganancias_motociclista', {
    p_limite_viajes: limiteViajes,
    p_offset_viajes: offsetViajes,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcPayload(data, 'No pudimos cargar tus ganancias.');
  if (!parsed.ok) return parsed;

  const payload = parsed.data;
  const rawPorDia = Array.isArray(payload.por_dia) ? payload.por_dia : [];
  const rawPorSemana = Array.isArray(payload.por_semana) ? payload.por_semana : [];
  const rawViajes = Array.isArray(payload.viajes) ? payload.viajes : [];

  const porDia: GananciaPorDiaItem[] = rawPorDia
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      fecha: String(item.fecha ?? ''),
      totalCentavos: Number(item.total_centavos ?? 0),
      pendienteCentavos: Number(item.pendiente_centavos ?? 0),
      transferidoCentavos: Number(item.transferido_centavos ?? 0),
      cantidadViajes: Number(item.cantidad_viajes ?? 0),
    }));

  const porSemana: GananciaPorSemanaItem[] = rawPorSemana
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      semanaInicio: String(item.semana_inicio ?? ''),
      semanaFin: String(item.semana_fin ?? ''),
      totalCentavos: Number(item.total_centavos ?? 0),
      pendienteCentavos: Number(item.pendiente_centavos ?? 0),
      transferidoCentavos: Number(item.transferido_centavos ?? 0),
      cantidadViajes: Number(item.cantidad_viajes ?? 0),
    }));

  const viajes: ViajeGananciaItem[] = rawViajes
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      movimientoId: String(item.movimiento_id ?? ''),
      envioId: typeof item.envio_id === 'string' ? item.envio_id : null,
      tipo: item.tipo as TipoMovimiento,
      sentido: item.sentido as SentidoMovimiento,
      montoCentavos: Number(item.monto_centavos ?? 0),
      signedCentavos: Number(item.signed_centavos ?? 0),
      nota: typeof item.nota === 'string' ? item.nota : null,
      creadoEn: String(item.creado_en ?? ''),
      fechaBa: String(item.fecha_ba ?? ''),
      transferido: Boolean(item.transferido),
      transferidoEn: typeof item.transferido_en === 'string' ? item.transferido_en : null,
      estadoEnvio: (item.estado_envio as EstadoEnvioLiquidacion | null) ?? null,
      origenDireccion: typeof item.origen_direccion === 'string' ? item.origen_direccion : null,
      destinoDireccion: typeof item.destino_direccion === 'string' ? item.destino_direccion : null,
      recargoCentavos: typeof item.recargo_centavos === 'number' ? item.recargo_centavos : null,
      enFranjaCritica:
        typeof item.en_franja_critica === 'boolean' ? item.en_franja_critica : null,
    }));

  return ok({
    hoyFechaBa: String(payload.hoy_fecha_ba ?? ''),
    semanaActualInicioBa: String(payload.semana_actual_inicio_ba ?? ''),
    hoyCentavos: Number(payload.hoy_centavos ?? 0),
    semanaActualCentavos: Number(payload.semana_actual_centavos ?? 0),
    pendienteCentavos: Number(payload.pendiente_centavos ?? 0),
    transferidoCentavos: Number(payload.transferido_centavos ?? 0),
    porDia,
    porSemana,
    totalViajes: Number(payload.total_viajes ?? viajes.length),
    limiteViajes: Number(payload.limite_viajes ?? limiteViajes),
    offsetViajes: Number(payload.offset_viajes ?? offsetViajes),
    viajes,
  });
}
