'use server';

import { revalidatePath } from 'next/cache';
import { crearPreferenciaMp, MpError } from '@/integrations/mercadopago';
import { dispararDespachoInmediato } from '@/lib/despacho/trigger';
import { err, ok, type Result } from '@/lib/result';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { mapearCodigoErrorPago, parsearRespuestaPagoRpc } from './errors';
import type {
  CancelarEnvioClienteResult,
  CancelarEnvioMotociclistaResult,
  PreferenciaPagoEnvio,
} from './types';

function resolveAppBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.VERCEL_URL?.trim() ||
    'http://127.0.0.1:3000';
  if (configured.startsWith('http://') || configured.startsWith('https://')) {
    return configured.replace(/\/$/, '');
  }
  return `https://${configured.replace(/\/$/, '')}`;
}

export async function crearPreferenciaPagoEnvioAction(
  envioId: string
): Promise<Result<PreferenciaPagoEnvio>> {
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

  const { data: envio, error: envioErr } = await supabase
    .from('envios')
    .select('id, cliente_id, tipo_cliente, estado, precio_centavos, creado_en, descripcion_paquete')
    .eq('id', id)
    .eq('cliente_id', user.id)
    .maybeSingle();

  if (envioErr || !envio) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  if (envio.tipo_cliente !== 'particular') {
    return err('NO_AUTORIZADO', 'Solo los envíos particulares usan pago con Mercado Pago.');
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
  const baseUrl = resolveAppBaseUrl();
  const retornoUrl = `${baseUrl}/cliente/envios/${id}?pago=retorno`;

  try {
    const pref = await crearPreferenciaMp({
      envioId: id,
      titulo: `motoMandado — ${envio.descripcion_paquete}`.slice(0, 120),
      precioCentavos: envio.precio_centavos,
      payerEmail: user.email ?? undefined,
      backUrls: {
        success: retornoUrl,
        failure: retornoUrl,
        pending: retornoUrl,
      },
      notificationUrl: `${baseUrl}/api/mercadopago`,
      expirationDateTo,
    });

    const admin = createAdminClient();
    await admin
      .from('envios')
      .update({ mp_preference_id: pref.preferenceId })
      .eq('id', id)
      .eq('estado', 'pendiente_pago');

    return ok({
      envioId: id,
      preferenceId: pref.preferenceId,
      initPoint: pref.initPoint,
      sandboxInitPoint: pref.sandboxInitPoint,
      mode: pref.mode,
      precioCentavos: envio.precio_centavos,
      expiraEn: expirationDateTo,
    });
  } catch (error) {
    if (error instanceof MpError) {
      return err(error.code, mapearCodigoErrorPago(error.code, error.message));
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
  motivo?: string | null;
}): Promise<Result<CancelarEnvioMotociclistaResult>> {
  const envioId = input.envioId.trim();
  if (!envioId) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('cancelar_envio_motociclista', {
    p_envio_id: envioId,
    p_motivo: input.motivo?.trim() || undefined,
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
