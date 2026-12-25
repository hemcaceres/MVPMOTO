import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type {
  EnvioSandboxLocal,
  EstadoReembolso,
  MotivoReembolso,
  PagoResumen,
  ReembolsoResumen,
} from './types';

export async function obtenerPagoYReembolsoPorEnvio(envioId: string): Promise<{
  ultimoPago: PagoResumen | null;
  ultimoReembolso: ReembolsoResumen | null;
}> {
  if (!envioId) {
    return { ultimoPago: null, ultimoReembolso: null };
  }

  const supabase = await createClient();

  const [{ data: pagoRow }, { data: reembolsoRow }] = await Promise.all([
    supabase
      .from('pagos')
      .select(
        'id, envio_id, mp_payment_id, mp_preference_id, estado, estado_detalle, monto_centavos, moneda, es_tardio, es_duplicado, es_monto_divergente, creado_en'
      )
      .eq('envio_id', envioId)
      .order('creado_en', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('reembolsos')
      .select('id, envio_id, pago_id, motivo, monto_centavos, estado, creado_en')
      .eq('envio_id', envioId)
      .order('creado_en', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    ultimoPago: pagoRow
      ? {
          id: pagoRow.id,
          envioId: pagoRow.envio_id,
          mpPaymentId: pagoRow.mp_payment_id,
          mpPreferenceId: pagoRow.mp_preference_id,
          estado: pagoRow.estado,
          estadoDetalle: pagoRow.estado_detalle,
          montoCentavos: pagoRow.monto_centavos,
          moneda: pagoRow.moneda,
          esTardio: pagoRow.es_tardio,
          esDuplicado: pagoRow.es_duplicado,
          esMontoDivergente: pagoRow.es_monto_divergente,
          creadoEn: pagoRow.creado_en,
        }
      : null,
    ultimoReembolso: reembolsoRow
      ? {
          id: reembolsoRow.id,
          envioId: reembolsoRow.envio_id,
          pagoId: reembolsoRow.pago_id,
          motivo: reembolsoRow.motivo as MotivoReembolso,
          montoCentavos: reembolsoRow.monto_centavos,
          estado: reembolsoRow.estado as EstadoReembolso,
          creadoEn: reembolsoRow.creado_en,
        }
      : null,
  };
}

export async function obtenerEnvioParaSandboxLocal(
  envioId: string
): Promise<EnvioSandboxLocal | null> {
  if (!envioId) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  // ERR-F16-04: precio leído en el servidor, sólo del Envío propio (filtro por cliente_id).
  const { data, error } = await createAdminClient()
    .from('envios')
    .select('id, estado, precio_centavos, mp_preference_id, tipo_cliente, modalidad_pago')
    .eq('id', envioId)
    .eq('cliente_id', user.id)
    .maybeSingle();

  if (error || !data || data.modalidad_pago !== 'mercado_pago') {
    return null;
  }

  return {
    id: data.id,
    estado: data.estado,
    precioCentavos: data.precio_centavos,
    mpPreferenceId: data.mp_preference_id,
  };
}

/**
 * F-19: lo que Mercado Pago devolvió por fuera de la app de los pagos del envío
 * (RLS: sólo el dueño del envío o el Admin).
 */
export async function obtenerDevolucionMpEnvio(
  envioId: string
): Promise<{ montoDevueltoCentavos: number; contracargo: boolean } | null> {
  if (!envioId) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from('pagos')
    .select('monto_devuelto_externo_centavos, contracargo_en')
    .eq('envio_id', envioId)
    .eq('estado', 'approved');
  let monto = 0;
  let contracargo = false;
  for (const p of data ?? []) {
    monto += Number(p.monto_devuelto_externo_centavos ?? 0);
    if (p.contracargo_en) contracargo = true;
  }
  return monto > 0 || contracargo ? { montoDevueltoCentavos: monto, contracargo } : null;
}
