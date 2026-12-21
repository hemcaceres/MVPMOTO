import { err, ok, type Result } from '@/lib/result';
import { createClient } from '@/lib/supabase/server';
import type {
  AsientoSaldoAdminItem,
  DatosCobroMotociclistaData,
  DatosCobroResumen,
  DetalleSaldoMotociclistaAdminData,
  EstadoConciliacionEnvio,
  EstadoPagoMotociclista,
  PagoExportRow,
  PagoMotociclistaAdminResumen,
  PagoMotociclistaItem,
  PagosMotociclistaData,
  ReembolsoPostPagoAviso,
  SaldoMotociclistaAdminItem,
  SaldosMotociclistasAdminData,
  ViajePagoMotociclistaItem,
} from './types';
import type { TipoDestinoCobro } from './validation';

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

function parseRpcPayload(
  raw: unknown,
  fallbackMessage: string
): Result<Record<string, unknown>> {
  const root = asRecord(raw);
  if (!root) {
    return err('RPC_ERROR', fallbackMessage);
  }
  if (root.ok !== true) {
    const e = asRecord(root.error);
    return err(
      typeof e?.code === 'string' ? e.code : 'RPC_ERROR',
      typeof e?.message === 'string' ? e.message : fallbackMessage
    );
  }
  const data = asRecord(root.data);
  if (!data) {
    return err('RPC_ERROR', fallbackMessage);
  }
  return ok(data);
}

function parseDatosCobro(raw: unknown): DatosCobroResumen {
  const d = asRecord(raw) ?? {};
  const tipo = d.tipo === 'cbu' || d.tipo === 'cvu' || d.tipo === 'alias' ? d.tipo : null;
  return {
    completos: Boolean(d.completos),
    tipo,
    cvuCbu: typeof d.cvu_cbu === 'string' ? d.cvu_cbu : null,
    alias: typeof d.alias === 'string' ? d.alias : null,
    titularNombre: typeof d.titular_nombre === 'string' ? d.titular_nombre : null,
    cuilCuit: typeof d.cuil_cuit === 'string' ? d.cuil_cuit : null,
  };
}

function parseViajeMoto(item: Record<string, unknown>): ViajePagoMotociclistaItem {
  return {
    fecha: String(item.fecha ?? ''),
    diaBa: String(item.dia_ba ?? ''),
    numeroComprobante:
      typeof item.numero_comprobante === 'string' ? item.numero_comprobante : null,
    tipo: String(item.tipo ?? ''),
    estadoFinal: String(item.estado_final ?? ''),
    montoCentavos: Number(item.monto_centavos ?? 0),
    plusCentavos: Number(item.plus_centavos ?? 0),
    esAjuste: Boolean(item.es_ajuste),
    nota: typeof item.nota === 'string' ? item.nota : null,
  };
}

/**
 * Obtiene los datos de cobro del Motociclista autenticado y su historial de cambios enmascarado.
 */
export async function obtenerDatosCobroMotociclista(): Promise<
  Result<DatosCobroMotociclistaData>
> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_datos_cobro');
  if (error) return err(error.code || 'RPC_ERROR', error.message);

  const parsed = parseRpcPayload(data, 'No pudimos cargar tus datos de cobro.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const base = parseDatosCobro(d);
  return ok({
    ...base,
    actualizadoEn: typeof d.actualizado_en === 'string' ? d.actualizado_en : null,
    historial: asArray(d.historial).map((h) => ({
      id: String(h.id ?? ''),
      cambios: asRecord(h.cambios) ?? {},
      creadoEn: String(h.creado_en ?? ''),
    })),
  });
}

/**
 * Obtiene saldo sin pagar y pagos recibidos del Motociclista autenticado (P-06 estricto).
 */
export async function obtenerPagosMotociclista(
  limit = 50,
  offset = 0
): Promise<Result<PagosMotociclistaData>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_pagos_motociclista', {
    p_limit: limit,
    p_offset: offset,
  });
  if (error) return err(error.code || 'RPC_ERROR', error.message);

  const parsed = parseRpcPayload(data, 'No pudimos cargar tus pagos.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const pagos: PagoMotociclistaItem[] = asArray(d.pagos).map((pg) => ({
    id: String(pg.id ?? ''),
    estado: pg.estado === 'pagado' ? 'pagado' : 'por_transferir',
    montoCentavos: Number(pg.monto_centavos ?? 0),
    hasta: typeof pg.hasta === 'string' ? pg.hasta : null,
    creadoEn: String(pg.creado_en ?? ''),
    pagadoEn: typeof pg.pagado_en === 'string' ? pg.pagado_en : null,
    referenciaOperacion:
      typeof pg.referencia_operacion === 'string' ? pg.referencia_operacion : null,
    viajes: asArray(pg.viajes).map(parseViajeMoto),
  }));

  return ok({
    saldoSinPagarCentavos: Number(d.saldo_sin_pagar_centavos ?? 0),
    porTransferirCentavos: Number(d.por_transferir_centavos ?? 0),
    pagadoCentavos: Number(d.pagado_centavos ?? 0),
    viajesSinPagar: asArray(d.viajes_sin_pagar).map(parseViajeMoto),
    totalPagos: Number(d.total_pagos ?? pagos.length),
    pagos,
  });
}

/**
 * Lista motociclistas con saldo sin pagar != 0, pagos por transferir o reembolsos post-pago (Admin).
 */
export async function obtenerSaldosMotociclistasAdmin(): Promise<
  Result<SaldosMotociclistasAdminData>
> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_saldos_motociclistas');
  if (error) return err(error.code || 'RPC_ERROR', error.message);

  const parsed = parseRpcPayload(data, 'No pudimos cargar los saldos de motociclistas.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const items: SaldoMotociclistaAdminItem[] = asArray(d.items).map((item) => ({
    perfilId: String(item.perfil_id ?? ''),
    nombre: String(item.nombre ?? ''),
    cantidadViajes: Number(item.cantidad_viajes ?? 0),
    saldoSinPagarCentavos: Number(item.saldo_sin_pagar_centavos ?? 0),
    cobradoCentavos: Number(item.cobrado_centavos ?? 0),
    comisionCentavos: Number(item.comision_centavos ?? 0),
    costoMpCentavos: Number(item.costo_mp_centavos ?? 0),
    netoPlataformaCentavos: Number(item.neto_plataforma_centavos ?? 0),
    desdeEn: typeof item.desde_en === 'string' ? item.desde_en : null,
    ultimoViajeEn: typeof item.ultimo_viaje_en === 'string' ? item.ultimo_viaje_en : null,
    trabajandoAhora: Boolean(item.trabajando_ahora),
    datosCobro: parseDatosCobro(item.datos_cobro),
    ultimoCambioDatosEn:
      typeof item.ultimo_cambio_datos_en === 'string' ? item.ultimo_cambio_datos_en : null,
    enviosARevisar: Number(item.envios_a_revisar ?? 0),
    reembolsosPostPagoCount: Number(item.reembolsos_post_pago_count ?? 0),
    pagosPorTransferirCount: Number(item.pagos_por_transferir_count ?? 0),
  }));

  return ok({
    costoMpPorcentaje: Number(d.costo_mp_porcentaje ?? 0),
    items,
  });
}

/**
 * Obtiene el detalle de saldo sin pagar, conciliación y pagos recientes de un motociclista (Admin).
 */
export async function obtenerDetalleSaldoMotociclistaAdmin(
  perfilId: string,
  hastaIso?: string | null
): Promise<Result<DetalleSaldoMotociclistaAdminData>> {
  const id = perfilId.trim();
  if (!id) {
    return err('MOTOCICLISTA_NO_ENCONTRADO', 'No encontramos ese motociclista.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_detalle_saldo_motociclista', {
    p_perfil_id: id,
    p_hasta: hastaIso?.trim() || undefined,
  });
  if (error) return err(error.code || 'RPC_ERROR', error.message);

  const parsed = parseRpcPayload(data, 'No pudimos cargar el detalle de pagos.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const tot = asRecord(d.totales) ?? {};

  const asientos: AsientoSaldoAdminItem[] = asArray(d.asientos).map((a) => ({
    envioId: typeof a.envio_id === 'string' ? a.envio_id : null,
    movimientoId: typeof a.movimiento_id === 'string' ? a.movimiento_id : null,
    fecha: String(a.fecha ?? ''),
    diaBa: String(a.dia_ba ?? ''),
    numeroComprobante:
      typeof a.numero_comprobante === 'string' ? a.numero_comprobante : null,
    ciudadNombre: typeof a.ciudad_nombre === 'string' ? a.ciudad_nombre : null,
    estadoFinal: String(a.estado_final ?? ''),
    tipoCliente: typeof a.tipo_cliente === 'string' ? a.tipo_cliente : null,
    cobradoCentavos: Number(a.cobrado_centavos ?? 0),
    comisionCentavos: Number(a.comision_centavos ?? 0),
    motoCentavos: Number(a.moto_centavos ?? 0),
    plusCentavos: Number(a.plus_centavos ?? 0),
    cargoCancelacionCentavos: Number(a.cargo_cancelacion_centavos ?? 0),
    ajusteCentavos: Number(a.ajuste_centavos ?? 0),
    totalMotoCentavos: Number(a.total_moto_centavos ?? 0),
    costoMpCentavos: Number(a.costo_mp_centavos ?? 0),
    netoPlataformaCentavos: Number(a.neto_plataforma_centavos ?? 0),
    conciliacionEstado:
      typeof a.conciliacion_estado === 'string'
        ? (a.conciliacion_estado as EstadoConciliacionEnvio)
        : null,
    reembolsoCentavos: Number(a.reembolso_centavos ?? 0),
    esAjusteSinEnvio: Boolean(a.es_ajuste_sin_envio),
    nota: typeof a.nota === 'string' ? a.nota : null,
  }));

  const reembolsosPostPago: ReembolsoPostPagoAviso[] = asArray(d.reembolsos_post_pago).map(
    (r) => ({
      pagoId: String(r.pago_id ?? ''),
      pagoReferencia: typeof r.pago_referencia === 'string' ? r.pago_referencia : null,
      pagoPagadoEn: typeof r.pago_pagado_en === 'string' ? r.pago_pagado_en : null,
      envioId: String(r.envio_id ?? ''),
      numeroComprobante: String(r.numero_comprobante ?? ''),
      reembolsoId: String(r.reembolso_id ?? ''),
      reembolsoEstado: String(r.reembolso_estado ?? ''),
      reembolsoMontoCentavos: Number(r.reembolso_monto_centavos ?? 0),
      reembolsoCreadoEn: String(r.reembolso_creado_en ?? ''),
      motivo: String(r.motivo ?? ''),
    })
  );

  const pagos: PagoMotociclistaAdminResumen[] = asArray(d.pagos).map((pg) => ({
    id: String(pg.id ?? ''),
    montoCentavos: Number(pg.monto_centavos ?? 0),
    hasta: typeof pg.hasta === 'string' ? pg.hasta : null,
    creadoEn: String(pg.creado_en ?? ''),
    destinoTipo: (pg.destino_tipo as TipoDestinoCobro) ?? 'alias',
    destinoCvuCbu: typeof pg.destino_cvu_cbu === 'string' ? pg.destino_cvu_cbu : null,
    destinoAlias: typeof pg.destino_alias === 'string' ? pg.destino_alias : null,
    destinoTitular: String(pg.destino_titular ?? ''),
    destinoCuilCuit: typeof pg.destino_cuil_cuit === 'string' ? pg.destino_cuil_cuit : null,
    estado: (pg.estado as EstadoPagoMotociclista) ?? 'por_transferir',
    referenciaOperacion:
      typeof pg.referencia_operacion === 'string' ? pg.referencia_operacion : null,
    pagadoEn: typeof pg.pagado_en === 'string' ? pg.pagado_en : null,
    anuladoEn: typeof pg.anulado_en === 'string' ? pg.anulado_en : null,
    motivoAnulacion: typeof pg.motivo_anulacion === 'string' ? pg.motivo_anulacion : null,
    avisoCambioDatosEn:
      typeof pg.aviso_cambio_datos_en === 'string' ? pg.aviso_cambio_datos_en : null,
    cantidadViajes: Number(pg.cantidad_viajes ?? 0),
    cantidadMovimientos:
      typeof pg.cantidad_movimientos === 'number' ? pg.cantidad_movimientos : undefined,
    reembolsosPostPagoCount: Number(pg.reembolsos_post_pago_count ?? 0),
  }));

  return ok({
    perfilId: String(d.perfil_id ?? id),
    nombre: String(d.nombre ?? ''),
    hasta: String(d.hasta ?? ''),
    corteGeneradoEn: String(d.corte_generado_en ?? d.hasta ?? ''),
    datosCobro: parseDatosCobro(d.datos_cobro),
    ultimoCambioDatosEn:
      typeof d.ultimo_cambio_datos_en === 'string' ? d.ultimo_cambio_datos_en : null,
    asientos,
    totales: {
      cantidadViajes: Number(tot.cantidad_viajes ?? 0),
      cobradoCentavos: Number(tot.cobrado_centavos ?? 0),
      comisionCentavos: Number(tot.comision_centavos ?? 0),
      saldoSinPagarCentavos: Number(tot.saldo_sin_pagar_centavos ?? 0),
      plusCentavos: Number(tot.plus_centavos ?? 0),
      cargoCancelacionCentavos: Number(tot.cargo_cancelacion_centavos ?? 0),
      ajusteCentavos: Number(tot.ajuste_centavos ?? 0),
      costoMpCentavos: Number(tot.costo_mp_centavos ?? 0),
      netoPlataformaCentavos: Number(tot.neto_plataforma_centavos ?? 0),
      costoMpPorcentaje: Number(tot.costo_mp_porcentaje ?? 0),
      enviosARevisar: Number(tot.envios_a_revisar ?? 0),
    },
    reembolsosPostPago,
    pagos,
  });
}

/**
 * Obtiene filas exportables de pagos en un rango de fechas (Admin, sin DNI).
 */
export async function exportarPagosMotociclistasAdmin(
  desde: string,
  hasta: string
): Promise<Result<PagoExportRow[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_exportar_pagos_motociclistas', {
    p_desde: desde,
    p_hasta: hasta,
  });
  if (error) return err(error.code || 'RPC_ERROR', error.message);

  const parsed = parseRpcPayload(data, 'No pudimos exportar los pagos.');
  if (!parsed.ok) return parsed;

  return ok(
    asArray(parsed.data.items).map((item) => ({
      id: String(item.id ?? ''),
      nombre: String(item.nombre ?? ''),
      titularNombre: String(item.titular_nombre ?? ''),
      destinoTipo: String(item.destino_tipo ?? ''),
      destinoValor: String(item.destino_valor ?? ''),
      cuilCuit: typeof item.cuil_cuit === 'string' ? item.cuil_cuit : null,
      montoCentavos: Number(item.monto_centavos ?? 0),
      estado: String(item.estado ?? ''),
      fecha: String(item.fecha ?? ''),
      referenciaOperacion:
        typeof item.referencia_operacion === 'string' ? item.referencia_operacion : null,
    }))
  );
}
