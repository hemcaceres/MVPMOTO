'use server';

import { revalidatePath } from 'next/cache';
import crypto from 'node:crypto';
import { crearCobroMp, MpError } from '@/integrations/mercadopago';
import { AppConfigError, resolveAppBaseUrl } from '@/lib/config/app-env';
import { dispararDespachoInmediato } from '@/lib/despacho/trigger';
import { err, ok, type Result } from '@/lib/result';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { mapearCodigoErrorPago, parsearRespuestaPagoRpc } from './errors';
import { procesarOrderMp } from './webhook';
import type {
  CancelarEnvioClienteResult,
  CancelarEnvioMotociclistaResult,
  CobroPagoEnvio,
} from './types';
import { MARCA } from '@/lib/marca';

export async function crearCobroPagoEnvioAction(
  envioId: string
): Promise<Result<CobroPagoEnvio>> {
  const id = envioId.trim();
  if (!id) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return err('NO_AUTENTICADO', 'Tenés que ingresar para pagar el envío.');
  }

  // ERR-F16-04: el precio ya no es legible con la sesión del usuario (0036); se lee en el
  // servidor y sólo para el Envío propio (filtro por cliente_id).
  const { data: envio, error: envioErr } = await createAdminClient()
    .from('envios')
    .select('id, cliente_id, tipo_cliente, modalidad_pago, estado, precio_centavos, creado_en, descripcion_paquete')
    .eq('id', id)
    .eq('cliente_id', user.id)
    .maybeSingle();

  if (envioErr || !envio) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  if (envio.modalidad_pago !== 'mercado_pago') {
    return err('NO_AUTORIZADO', 'Solo los envíos con pago por Mercado Pago usan este cobro.');
  }

  if (envio.estado !== 'pendiente_pago') {
    return err('ESTADO_INVALIDO', 'Este envío ya no está pendiente de pago.');
  }

  const { data: cfg } = await supabase
    .from('config')
    .select('expiracion_pendiente_pago_minutos')
    .eq('id', 1)
    .single();

  const minutosExp = cfg?.expiracion_pendiente_pago_minutos ?? 30;
  const expiraMs = new Date(envio.creado_en).getTime() + minutosExp * 60_000;
  if (expiraMs <= Date.now()) {
    return err('ENVIO_EXPIRADO', 'El tiempo para pagar este envío ya venció.');
  }

  const expirationDateTo = new Date(expiraMs).toISOString();

  try {
    const baseUrl = resolveAppBaseUrl();
    const retornoUrl = `${baseUrl}/cliente/envios/${id}?pago=retorno`;
    const cobro = await crearCobroMp({
      envioId: id,
      titulo: `${MARCA} — ${envio.descripcion_paquete}`.slice(0, 120),
      precioCentavos: envio.precio_centavos,
      payerEmail: user.email ?? undefined,
      backUrls: {
        success: retornoUrl,
        failure: retornoUrl,
        pending: retornoUrl,
      },
      expiracionMinutos: (expiraMs - Date.now()) / 60_000,
      // Una Order por intento: si el Particular vuelve a tocar «Pagar», se crea otra.
      idempotencyKey: crypto.randomUUID(),
    });

    const admin = createAdminClient();
    await admin
      .from('envios')
      .update({ mp_order_id: cobro.orderId })
      .eq('id', id)
      .eq('estado', 'pendiente_pago');

    return ok({
      envioId: id,
      orderId: cobro.orderId,
      checkoutUrl: cobro.checkoutUrl,
      mode: cobro.mode,
      precioCentavos: envio.precio_centavos,
      expiraEn: expirationDateTo,
    });
  } catch (error) {
    if (error instanceof MpError) {
      return err(error.code, mapearCodigoErrorPago(error.code, error.message));
    }
    if (error instanceof AppConfigError) {
      return err('MP_CONFIG_INVALIDA', mapearCodigoErrorPago('MP_CONFIG_INVALIDA', error.message));
    }
    return err('MP_ERROR', 'No pudimos iniciar el pago con Mercado Pago. Intentá otra vez.');
  }
}

export type CancelarEnvioClienteActionResult = Result<CancelarEnvioClienteResult> & {
  cargoCancelacionCentavos?: number;
};

export async function cancelarEnvioClienteAction(input: {
  envioId: string;
  aceptarCargo?: boolean;
  motivo?: string | null;
}): Promise<CancelarEnvioClienteActionResult> {
  const envioId = input.envioId.trim();
  if (!envioId) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('cancelar_envio_cliente', {
    p_envio_id: envioId,
    p_aceptar_cargo: Boolean(input.aceptarCargo),
    p_motivo: input.motivo?.trim() || undefined,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos cancelar el envío. Intentá otra vez.');
  }

  const parsed = parsearRespuestaPagoRpc(data, 'No pudimos cancelar el envío. Intentá otra vez.');
  if (!parsed.ok) {
    const cargo =
      parsed.data && typeof parsed.data.cargo_cancelacion_centavos === 'number'
        ? Number(parsed.data.cargo_cancelacion_centavos)
        : undefined;

    return {
      ...err<CancelarEnvioClienteResult>(parsed.code, parsed.message),
      cargoCancelacionCentavos: cargo,
    };
  }

  const d = parsed.data;
  revalidatePath('/cliente');
  revalidatePath(`/cliente/envios/${envioId}`);
  revalidatePath('/motociclista');
  dispararDespachoInmediato('cancelar_envio_cliente');

  return ok({
    envioId: String(d.envio_id ?? envioId),
    estado: 'cancelado',
    cargoAplicadoCentavos: Number(d.cargo_aplicado_centavos ?? 0),
    reembolsoEncolado: Boolean(d.reembolso_encolado),
    reembolsoMontoCentavos: Number(d.reembolso_monto_centavos ?? 0),
  });
}

export async function cancelarEnvioMotociclistaAction(input: {
  envioId: string;
  motivo: string;
}): Promise<Result<CancelarEnvioMotociclistaResult>> {
  const envioId = input.envioId.trim();
  if (!envioId) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const motivo = input.motivo?.trim() ?? '';
  if (!motivo) {
    return err('MOTIVO_REQUERIDO', 'Elegí un motivo antes de soltar el envío.');
  }
  if (motivo.length > 220) {
    return err('MOTIVO_DEMASIADO_LARGO', 'El motivo no puede superar los 220 caracteres.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('cancelar_envio_motociclista', {
    p_envio_id: envioId,
    p_motivo: motivo,
  });

  if (error) {
    return err('RPC_ERROR', 'No pudimos cancelar el envío. Intentá otra vez.');
  }

  const parsed = parsearRespuestaPagoRpc(data, 'No pudimos cancelar el envío. Intentá otra vez.');
  if (!parsed.ok) {
    return err(parsed.code, parsed.message);
  }

  const d = parsed.data;
  revalidatePath('/motociclista');
  revalidatePath(`/cliente/envios/${envioId}`);
  dispararDespachoInmediato('cancelar_envio_motociclista');

  return ok({
    envioId: String(d.envio_id ?? envioId),
    estado: 'buscando',
    buscandoDesde: String(d.buscando_desde ?? ''),
    suspendido: Boolean(d.suspendido),
    suspendidoHasta: typeof d.suspendido_hasta === 'string' ? d.suspendido_hasta : null,
    cancelacionesRecientes: Number(d.cancelaciones_recientes ?? 0),
  });
}

/**
 * F-13: conciliación al volver del checkout. Si el aviso (webhook) de Mercado Pago
 * no llegó, consulta la Order del envío en Mercado Pago y registra el pago igual
 * que el webhook. Sólo para el dueño del envío y sólo mientras está pendiente de pago.
 */
export async function conciliarPagoEnvioAction(
  envioId: string
): Promise<Result<{ estado: string }>> {
  const id = envioId.trim();
  if (!id) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return err('NO_AUTENTICADO', 'Tenés que ingresar para ver el envío.');
  }

  const { data: envio } = await supabase
    .from('envios')
    .select('id, estado, mp_order_id')
    .eq('id', id)
    .eq('cliente_id', user.id)
    .maybeSingle();

  if (!envio) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  // `cancelado` cubre el pago tardío: el Envío venció mientras el cliente pagaba. La RPC lo
  // registra como tardío y encola el reembolso total, igual que si hubiera llegado el aviso.
  if (
    (envio.estado !== 'pendiente_pago' && envio.estado !== 'cancelado') ||
    !envio.mp_order_id
  ) {
    return ok({ estado: envio.estado });
  }

  const res = await procesarOrderMp(envio.mp_order_id);
  if (res.ok && res.data?.estadoEnvio) {
    revalidatePath(`/cliente/envios/${id}`);
    return ok({ estado: res.data.estadoEnvio });
  }
  return ok({ estado: envio.estado });
}
