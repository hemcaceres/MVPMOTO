import { err, ok, type Result } from '@/lib/result';
import { createClient } from '@/lib/supabase/server';
import { procesarOrderMp } from '@/modules/pagos/webhook';
import type {
  CuentaCorrienteAdminEstadoItem,
  EstadoCuentaCorriente,
  FiltroCuentasComerciosAdmin,
  ListadoEstadoCuentasComerciosAdmin,
  PagoCcSandboxLocal,
  ResumenCuentaCorrienteComercio,
} from './types';

export function parsearEstadoCuentaCorriente(val: unknown): EstadoCuentaCorriente {
  if (val === 'habilitada' || val === 'pausada_manual' || val === 'pausada_vencimiento') {
    return val;
  }
  return 'pausada_manual';
}

export function parsearResumenCuentaCorriente(
  obj: Record<string, unknown>
): ResumenCuentaCorrienteComercio {
  return {
    perfilId: String(obj.perfil_id ?? ''),
    estado: parsearEstadoCuentaCorriente(obj.estado),
    motivo: typeof obj.motivo === 'string' ? obj.motivo : null,
    actualizadaEn: typeof obj.actualizada_en === 'string' ? obj.actualizada_en : null,
    topePropioCentavos:
      typeof obj.tope_propio_centavos === 'number' ? obj.tope_propio_centavos : null,
    topeGeneralCentavos: Number(obj.tope_general_centavos ?? 5000000),
    topeCentavos: Number(obj.tope_centavos ?? 5000000),
    diaVencimiento: Number(obj.dia_vencimiento ?? 10),
    umbralAvisoPct: Number(obj.umbral_aviso_pct ?? 80),
    saldoMovimientosCentavos: Number(obj.saldo_movimientos_centavos ?? 0),
    saldoEnCursoCentavos: Number(obj.saldo_en_curso_centavos ?? 0),
    enviosEnCurso: Number(obj.envios_en_curso ?? 0),
    saldoDeudorCentavos: Number(obj.saldo_deudor_centavos ?? 0),
    saldoAFavorCentavos: Number(obj.saldo_a_favor_centavos ?? 0),
    disponibleCentavos: Number(obj.disponible_centavos ?? 0),
    porcentajeUsado: Number(obj.porcentaje_usado ?? 0),
    saldoCerradoPendienteCentavos: Number(obj.saldo_cerrado_pendiente_centavos ?? 0),
    saldoVencidoCentavos: Number(obj.saldo_vencido_centavos ?? 0),
    tieneVencido: Boolean(obj.tiene_vencido),
    primerMesVencido:
      typeof obj.primer_mes_vencido === 'string' ? obj.primer_mes_vencido : null,
    ultimoPagoEn: typeof obj.ultimo_pago_en === 'string' ? obj.ultimo_pago_en : null,
    devueltoCentavos: Number(obj.devuelto_centavos ?? 0),
    ultimaDevolucionEn:
      typeof obj.ultima_devolucion_en === 'string' ? obj.ultima_devolucion_en : null,
  };
}

export function parsearRpcCcPayload(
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

export async function obtenerResumenCuentaCorrienteComercio(): Promise<
  Result<ResumenCuentaCorrienteComercio>
> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('obtener_resumen_cuenta_corriente_comercio');
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parsearRpcCcPayload(data, 'No pudimos cargar tu cuenta corriente.');
  if (!parsed.ok) return parsed;
  return ok(parsearResumenCuentaCorriente(parsed.data));
}

export async function obtenerPagoCcParaSandboxLocal(
  pagoCcId: string
): Promise<PagoCcSandboxLocal | null> {
  const id = pagoCcId.trim();
  if (!id) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('pagos_cuenta_corriente')
    .select('id, estado, monto_centavos, mp_order_id')
    .eq('id', id)
    .eq('perfil_id', user.id)
    .maybeSingle();

  if (error || !data) return null;
  return {
    id: data.id,
    estado: data.estado,
    montoCentavos: Number(data.monto_centavos),
    mpOrderId: data.mp_order_id,
  };
}

/**
 * Concilia un pago de cuenta corriente pendiente contra Mercado Pago sin llamar `revalidatePath`,
 * para poder invocarse de forma segura durante el render de un Server Component.
 */
export async function conciliarPagoCuentaCorrienteEnServidor(
  pagoCcId: string
): Promise<Result<{ estado: string; cambio: boolean }>> {
  const id = pagoCcId.trim();
  if (!id) {
    return err('PAGO_NO_ENCONTRADO', 'No encontramos ese pago.');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return err('NO_AUTENTICADO', 'Tenés que ingresar para consultar tu pago.');
  }

  const { data: pago } = await supabase
    .from('pagos_cuenta_corriente')
    .select('id, estado, mp_order_id')
    .eq('id', id)
    .eq('perfil_id', user.id)
    .maybeSingle();

  if (!pago) {
    return err('PAGO_NO_ENCONTRADO', 'No encontramos ese pago.');
  }

  if (pago.estado !== 'pendiente' || !pago.mp_order_id) {
    return ok({ estado: pago.estado, cambio: false });
  }

  const res = await procesarOrderMp(pago.mp_order_id);
  if (res.ok && res.data?.estadoEnvio) {
    return ok({
      estado: res.data.estadoEnvio,
      cambio: res.data.estadoEnvio !== pago.estado,
    });
  }
  return ok({ estado: pago.estado, cambio: false });
}

export async function listarEstadoCuentasComerciosAdmin(
  filtro: FiltroCuentasComerciosAdmin = 'todos'
): Promise<Result<ListadoEstadoCuentasComerciosAdmin>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_listar_estado_cuentas_comercios', {
    p_filtro: filtro,
  });
  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }
  const parsed = parsearRpcCcPayload(data, 'No pudimos cargar las cuentas corrientes.');
  if (!parsed.ok) return parsed;

  const d = parsed.data;
  const rawItems = Array.isArray(d.items) ? d.items : [];
  const items: CuentaCorrienteAdminEstadoItem[] = rawItems
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      perfilId: String(item.perfil_id ?? ''),
      nombreComercio: String(item.nombre_comercio ?? ''),
      cuit: String(item.cuit ?? ''),
      contactoNombre: String(item.contacto_nombre ?? ''),
      estado: parsearEstadoCuentaCorriente(item.estado),
      motivo: typeof item.motivo === 'string' ? item.motivo : null,
      actualizadaEn: typeof item.actualizada_en === 'string' ? item.actualizada_en : null,
      topePropioCentavos:
        typeof item.tope_propio_centavos === 'number' ? item.tope_propio_centavos : null,
      topeGeneralCentavos: Number(item.tope_general_centavos ?? 5000000),
      topeCentavos: Number(item.tope_centavos ?? 5000000),
      saldoMovimientosCentavos: Number(item.saldo_movimientos_centavos ?? 0),
      saldoEnCursoCentavos: Number(item.saldo_en_curso_centavos ?? 0),
      enviosEnCurso: Number(item.envios_en_curso ?? 0),
      saldoDeudorCentavos: Number(item.saldo_deudor_centavos ?? 0),
      saldoAFavorCentavos: Number(item.saldo_a_favor_centavos ?? 0),
      disponibleCentavos: Number(item.disponible_centavos ?? 0),
      porcentajeUsado: Number(item.porcentaje_usado ?? 0),
      saldoCerradoPendienteCentavos: Number(item.saldo_cerrado_pendiente_centavos ?? 0),
      saldoVencidoCentavos: Number(item.saldo_vencido_centavos ?? 0),
      tieneVencido: Boolean(item.tiene_vencido),
      ultimoPagoEn: typeof item.ultimo_pago_en === 'string' ? item.ultimo_pago_en : null,
    }));

  return ok({
    filtro: d.filtro === 'alerta' ? 'alerta' : 'todos',
    ccTopeGeneralCentavos: Number(d.cc_tope_general_centavos ?? 5000000),
    ccDiaVencimiento: Number(d.cc_dia_vencimiento ?? 10),
    ccUmbralAvisoPct: Number(d.cc_umbral_aviso_pct ?? 80),
    items,
  });
}
