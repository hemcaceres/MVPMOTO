'use server';

import { revalidatePath } from 'next/cache';
import crypto from 'node:crypto';
import { crearCobroMp, MpError } from '@/integrations/mercadopago';
import { AppConfigError, resolveAppBaseUrl } from '@/lib/config/app-env';
import { dispararDespachoInmediato } from '@/lib/despacho/trigger';
import { MARCA } from '@/lib/marca';
import { err, ok, type Result } from '@/lib/result';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { mapearCodigoErrorPago } from '@/modules/pagos/errors';
import { referenciaPagoCuentaCorriente } from '@/integrations/mercadopago/referencia';
import {
  conciliarPagoCuentaCorrienteEnServidor,
  parsearResumenCuentaCorriente,
  parsearRpcCcPayload,
} from './queries';
import type {
  CobroCuentaCorrienteResult,
  ConfigCuentaCorrienteAdmin,
  ResumenCuentaCorrienteComercio,
} from './types';

export async function iniciarPagoCuentaCorrienteAction(
  montoCentavos: number
): Promise<Result<CobroCuentaCorrienteResult>> {
  const monto = Math.round(Number(montoCentavos));
  if (!Number.isFinite(monto) || monto <= 0) {
    return err('MONTO_INVALIDO', 'Ingresá un monto mayor a cero.');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return err('NO_AUTENTICADO', 'Tenés que ingresar para pagar tu cuenta corriente.');
  }

  const hace60Min = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: pendientesPrevios } = await supabase
    .from('pagos_cuenta_corriente')
    .select('id')
    .eq('perfil_id', user.id)
    .eq('estado', 'pendiente')
    .not('mp_order_id', 'is', null)
    .gte('creado_en', hace60Min)
    .limit(5);

  if (pendientesPrevios && pendientesPrevios.length > 0) {
    for (const prev of pendientesPrevios) {
      await conciliarPagoCuentaCorrienteEnServidor(prev.id).catch(() => undefined);
    }
  }

  const { data: intentoRaw, error: intentoErr } = await supabase.rpc(
    'crear_intento_pago_cuenta_corriente',
    { p_monto_centavos: monto }
  );

  if (intentoErr) {
    return err('RPC_ERROR', 'No pudimos iniciar el pago de tu cuenta corriente.');
  }

  const parsed = parsearRpcCcPayload(
    intentoRaw,
    'No pudimos iniciar el pago de tu cuenta corriente.'
  );
  if (!parsed.ok) {
    return parsed;
  }

  const pagoCcId = String(parsed.data.pago_cc_id ?? '');
  if (!pagoCcId) {
    return err('RPC_ERROR', 'No pudimos generar la referencia de pago.');
  }

  try {
    const baseUrl = resolveAppBaseUrl();
    const retornoUrl = `${baseUrl}/cliente/gasto?pago=retorno&pagoCcId=${encodeURIComponent(pagoCcId)}`;
    const cobro = await crearCobroMp({
      envioId: referenciaPagoCuentaCorriente(pagoCcId),
      titulo: `${MARCA} — Pago de cuenta corriente`.slice(0, 120),
      precioCentavos: monto,
      payerEmail: user.email ?? undefined,
      backUrls: {
        success: retornoUrl,
        failure: retornoUrl,
        pending: retornoUrl,
      },
      expiracionMinutos: 60,
      idempotencyKey: crypto.randomUUID(),
    });

    const admin = createAdminClient();
    await admin
      .from('pagos_cuenta_corriente')
      .update({ mp_order_id: cobro.orderId })
      .eq('id', pagoCcId)
      .eq('estado', 'pendiente');

    revalidatePath('/cliente/gasto');

    return ok({
      pagoCcId,
      orderId: cobro.orderId,
      checkoutUrl: cobro.checkoutUrl,
      mode: cobro.mode,
      montoCentavos: monto,
    });
  } catch (error) {
    const admin = createAdminClient();
    await admin
      .from('pagos_cuenta_corriente')
      .update({ estado: 'cancelado', estado_detalle: 'error_creacion_order' })
      .eq('id', pagoCcId)
      .eq('estado', 'pendiente');

    if (error instanceof MpError) {
      return err(error.code, mapearCodigoErrorPago(error.code, error.message));
    }
    if (error instanceof AppConfigError) {
      return err('MP_CONFIG_INVALIDA', mapearCodigoErrorPago('MP_CONFIG_INVALIDA', error.message));
    }
    return err('MP_ERROR', 'No pudimos iniciar el pago con Mercado Pago. Intentá otra vez.');
  }
}

export async function conciliarPagoCuentaCorrienteAction(
  pagoCcId: string
): Promise<Result<{ estado: string }>> {
  const res = await conciliarPagoCuentaCorrienteEnServidor(pagoCcId);
  if (!res.ok) return res;
  if (res.data.cambio) {
    revalidatePath('/cliente');
    revalidatePath('/cliente/gasto');
  }
  return ok({ estado: res.data.estado });
}

export async function adminActualizarTopeComercioAction(input: {
  perfilId: string;
  topeCentavos: number | null;
  motivo?: string | null;
}): Promise<Result<ResumenCuentaCorrienteComercio>> {
  const perfilId = input.perfilId.trim();
  if (!perfilId) {
    return err('DATOS_INCOMPLETOS', 'Indicá el comercio a actualizar.');
  }
  const tope =
    input.topeCentavos === null
      ? null
      : Number.isFinite(input.topeCentavos)
        ? Math.round(input.topeCentavos)
        : Number.NaN;
  if (tope !== null && (Number.isNaN(tope) || tope <= 0)) {
    return err('MONTO_INVALIDO', 'El tope debe ser mayor a cero (o vacío para usar el general).');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_tope_comercio', {
    p_perfil_id: perfilId,
    p_tope_centavos: tope === null ? undefined : tope,
    p_motivo: input.motivo?.trim() || undefined,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parsearRpcCcPayload(data, 'No pudimos actualizar el tope.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/liquidaciones');
  revalidatePath('/cliente');
  revalidatePath('/cliente/gasto');
  dispararDespachoInmediato('admin_actualizar_tope_comercio');

  return ok(parsearResumenCuentaCorriente(parsed.data));
}

export async function adminActualizarEstadoCuentaCorrienteAction(input: {
  perfilId: string;
  estado: 'habilitada' | 'pausada_manual';
  motivo: string;
}): Promise<Result<ResumenCuentaCorrienteComercio>> {
  const perfilId = input.perfilId.trim();
  const motivo = input.motivo.trim();
  if (!perfilId) {
    return err('DATOS_INCOMPLETOS', 'Indicá el comercio a actualizar.');
  }
  if (!motivo) {
    return err('MOTIVO_OBLIGATORIO', 'Ingresá un motivo para registrar el cambio.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_estado_cuenta_corriente', {
    p_perfil_id: perfilId,
    p_estado: input.estado,
    p_motivo: motivo,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parsearRpcCcPayload(data, 'No pudimos actualizar el estado de la cuenta corriente.');
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/liquidaciones');
  revalidatePath('/cliente');
  revalidatePath('/cliente/gasto');
  dispararDespachoInmediato('admin_actualizar_estado_cuenta_corriente');

  return ok(parsearResumenCuentaCorriente(parsed.data));
}

export async function adminActualizarConfigCuentaCorrienteAction(input: {
  ccTopeGeneralCentavos: number;
  ccDiaVencimiento: number;
  ccUmbralAvisoPct: number;
}): Promise<Result<ConfigCuentaCorrienteAdmin>> {
  const tope = Math.round(Number(input.ccTopeGeneralCentavos));
  const dia = Math.round(Number(input.ccDiaVencimiento));
  const umbral = Math.round(Number(input.ccUmbralAvisoPct));

  if (
    !Number.isFinite(tope) ||
    tope <= 0 ||
    !Number.isFinite(dia) ||
    dia < 1 ||
    dia > 28 ||
    !Number.isFinite(umbral) ||
    umbral < 1 ||
    umbral > 99
  ) {
    return err(
      'PARAMETROS_INVALIDOS',
      'Revisá el tope general (> 0), día de vencimiento (1 a 28) y umbral de aviso (1 a 99%).'
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_actualizar_config_cuenta_corriente', {
    p_tope_general_centavos: tope,
    p_dia_vencimiento: dia,
    p_umbral_aviso_pct: umbral,
  });

  if (error) {
    return err(error.code || 'RPC_ERROR', error.message);
  }

  const parsed = parsearRpcCcPayload(
    data,
    'No pudimos guardar la configuración de cuenta corriente.'
  );
  if (!parsed.ok) return parsed;

  revalidatePath('/admin/configuracion');
  revalidatePath('/admin/liquidaciones');

  return ok({
    ccTopeGeneralCentavos: Number(parsed.data.cc_tope_general_centavos ?? tope),
    ccDiaVencimiento: Number(parsed.data.cc_dia_vencimiento ?? dia),
    ccUmbralAvisoPct: Number(parsed.data.cc_umbral_aviso_pct ?? umbral),
    actualizadoEn: String(parsed.data.actualizado_en ?? ''),
  });
}
