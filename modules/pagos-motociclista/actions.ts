'use server';

import { revalidatePath } from 'next/cache';
import { despacharOutbox } from '@/modules/despacho';
import { err, ok, type Result } from '@/lib/result';
import { createClient } from '@/lib/supabase/server';
import type {
  AnularPagoResult,
  CerrarPagoResult,
  ConfirmarPagoResult,
  EstadoPagoMotociclista,
} from './types';
import { validarDatosCobro, type TipoDestinoCobro } from './validation';

function parseRpcPayload(
  raw: unknown,
  fallbackMessage: string
): Result<Record<string, unknown>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return err('RPC_ERROR', fallbackMessage);
  }
  const obj = raw as Record<string, unknown>;
  if (obj.ok !== true) {
    const e =
      obj.error && typeof obj.error === 'object' && !Array.isArray(obj.error)
        ? (obj.error as Record<string, unknown>)
        : null;
    return err(
      typeof e?.code === 'string' ? e.code : 'RPC_ERROR',
      typeof e?.message === 'string' ? e.message : fallbackMessage
    );
  }
  if (!obj.data || typeof obj.data !== 'object' || Array.isArray(obj.data)) {
    return err('RPC_ERROR', fallbackMessage);
  }
  return ok(obj.data as Record<string, unknown>);
}

export async function actualizarDatosCobroAction(input: {
  cvuCbu?: string | null;
  alias?: string | null;
  titularNombre: string;
  cuilCuit?: string | null;
}): Promise<
  Result<{
    completos: boolean;
    tipo: TipoDestinoCobro;
    cvuCbu: string | null;
    alias: string | null;
    titularNombre: string;
    cuilCuit: string | null;
    cambioRegistrado: boolean;
    actualizadoEn: string;
  }>
> {
  const validado = validarDatosCobro(input);
  if (!validado.valido) {
    return err(validado.code, validado.error);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('actualizar_datos_cobro', {
    // PostgREST resuelve la función por los nombres de los argumentos enviados:
    // p_cvu_cbu y p_alias no tienen default en SQL, así que van siempre (null si
    // faltan). Con `undefined` se omitían y fallaba «solo alias» o «solo CBU/CVU».
    p_cvu_cbu: validado.cvuCbu ?? null,
    p_alias: validado.alias ?? null,
    p_titular_nombre: validado.titularNombre,
    p_cuil_cuit: validado.cuilCuit ?? undefined,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcPayload(data, 'No pudimos guardar tus datos de cobro.');
  if (!parsed.ok) return parsed;

  revalidatePath('/motociclista/cuenta');
  revalidatePath('/admin/liquidaciones');

  const d = parsed.data;
  return ok({
    completos: Boolean(d.completos),
    tipo: (d.tipo as TipoDestinoCobro) ?? validado.tipo,
    cvuCbu: typeof d.cvu_cbu === 'string' ? d.cvu_cbu : null,
    alias: typeof d.alias === 'string' ? d.alias : null,
    titularNombre: String(d.titular_nombre ?? validado.titularNombre),
    cuilCuit: typeof d.cuil_cuit === 'string' ? d.cuil_cuit : null,
    cambioRegistrado: Boolean(d.cambio_registrado),
    actualizadoEn: String(d.actualizado_en ?? ''),
  });
}

export async function cerrarPagoMotociclistaAction(input: {
  perfilId: string;
  hastaIso?: string | null;
  montoEsperadoCentavos?: number | null;
}): Promise<Result<CerrarPagoResult>> {
  const perfilId = input.perfilId.trim();
  if (!perfilId) {
    return err('MOTOCICLISTA_NO_ENCONTRADO', 'Indicá el motociclista.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_cerrar_pago_motociclista', {
    p_perfil_id: perfilId,
    p_hasta: input.hastaIso?.trim() || undefined,
    p_monto_esperado_centavos:
      typeof input.montoEsperadoCentavos === 'number'
        ? Math.round(input.montoEsperadoCentavos)
        : undefined,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcPayload(data, 'No pudimos cerrar el pago.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/liquidaciones');
  revalidatePath('/motociclista/ganancias');

  const d = parsed.data;
  return ok({
    id: String(d.id ?? ''),
    perfilId: String(d.perfil_id ?? perfilId),
    montoCentavos: Number(d.monto_centavos ?? 0),
    hasta: typeof d.hasta === 'string' ? d.hasta : null,
    creadoEn: String(d.creado_en ?? ''),
    destinoTipo: (d.destino_tipo as TipoDestinoCobro) ?? 'alias',
    destinoCvuCbu: typeof d.destino_cvu_cbu === 'string' ? d.destino_cvu_cbu : null,
    destinoAlias: typeof d.destino_alias === 'string' ? d.destino_alias : null,
    destinoTitular: String(d.destino_titular ?? ''),
    destinoCuilCuit: typeof d.destino_cuil_cuit === 'string' ? d.destino_cuil_cuit : null,
    estado: (d.estado as EstadoPagoMotociclista) ?? 'por_transferir',
    avisoCambioDatosEn:
      typeof d.aviso_cambio_datos_en === 'string' ? d.aviso_cambio_datos_en : null,
    cantidadMovimientos: Number(d.cantidad_movimientos ?? 0),
  });
}

export async function confirmarPagoMotociclistaAction(input: {
  pagoId: string;
  referenciaOperacion: string;
}): Promise<Result<ConfirmarPagoResult>> {
  const pagoId = input.pagoId.trim();
  const ref = input.referenciaOperacion.trim();
  if (!pagoId) {
    return err('PAGO_NO_ENCONTRADO', 'No encontramos ese pago.');
  }
  if (!ref) {
    return err('REFERENCIA_OBLIGATORIA', 'Ingresá el número de operación de la transferencia.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_confirmar_pago_motociclista', {
    p_pago_id: pagoId,
    p_referencia: ref,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcPayload(data, 'No pudimos confirmar el pago.');
  if (!parsed.ok) return parsed;

  // Disparo best-effort del outbox para enviar push (o mail fallback) inmediatamente
  try {
    await despacharOutbox({ limite: 10 });
  } catch {
    // El pg_cron reintentará el envío en segundo plano si falla el disparo inmediato
  }

  revalidatePath('/admin/liquidaciones');
  revalidatePath('/motociclista/ganancias');

  const d = parsed.data;
  return ok({
    id: String(d.id ?? pagoId),
    perfilId: String(d.perfil_id ?? ''),
    montoCentavos: Number(d.monto_centavos ?? 0),
    estado: (d.estado as EstadoPagoMotociclista) ?? 'pagado',
    referenciaOperacion: String(d.referencia_operacion ?? ref),
    pagadoEn: String(d.pagado_en ?? ''),
  });
}

export async function anularPagoMotociclistaAction(input: {
  pagoId: string;
  motivo: string;
}): Promise<Result<AnularPagoResult>> {
  const pagoId = input.pagoId.trim();
  const motivo = input.motivo.trim();
  if (!pagoId) {
    return err('PAGO_NO_ENCONTRADO', 'No encontramos ese pago.');
  }
  if (!motivo) {
    return err('MOTIVO_OBLIGATORIO', 'Ingresá un motivo para anular el pago.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_anular_pago_motociclista', {
    p_pago_id: pagoId,
    p_motivo: motivo,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcPayload(data, 'No pudimos anular el pago.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/liquidaciones');
  revalidatePath('/motociclista/ganancias');

  const d = parsed.data;
  return ok({
    id: String(d.id ?? pagoId),
    estado: (d.estado as EstadoPagoMotociclista) ?? 'anulado',
    anuladoEn: String(d.anulado_en ?? ''),
    motivoAnulacion: String(d.motivo_anulacion ?? motivo),
    movimientosLiberados: Number(d.movimientos_liberados ?? 0),
  });
}

export async function actualizarCostoMpAction(
  porcentaje: number
): Promise<Result<{ costoMpPorcentaje: number; actualizadoEn: string }>> {
  if (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) {
    return err(
      'PARAMETROS_INVALIDOS',
      'El porcentaje de costo de Mercado Pago debe estar entre 0 y 100.'
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_costo_mp', {
    p_porcentaje: Math.round(porcentaje * 100) / 100,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parseRpcPayload(data, 'No pudimos actualizar el costo de Mercado Pago.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/configuracion');
  revalidatePath('/admin/liquidaciones');

  return ok({
    costoMpPorcentaje: Number(parsed.data.costo_mp_porcentaje ?? porcentaje),
    actualizadoEn: String(parsed.data.actualizado_en ?? ''),
  });
}
