import {
  getMpMode,
  getMpWebhookSecret,
  MpError,
  obtenerCobroMp,
  verificarWebhookMp,
} from '@/integrations/mercadopago';
import type { Json } from '@/lib/database.types';
import { dispararDespachoInmediato } from '@/lib/despacho/trigger';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  pagoCcIdDesdeReferencia,
  referenciaPagoCuentaCorriente,
} from '@/integrations/mercadopago/referencia';
import { parsearRespuestaPagoRpc } from './errors';
import type { ProcesarWebhookMpResult } from './types';

const TIPOS_ORDER = new Set(['order', 'orders', 'orders_v2']);

type WebhookBody = {
  type?: unknown;
  topic?: unknown;
  action?: unknown;
  data?: {
    id?: unknown;
  };
  id?: unknown;
};

export async function procesarWebhookMercadoPago(input: {
  xSignature: string | null;
  xRequestId: string | null;
  rawBody: string;
  queryDataId?: string | null;
  nowSeconds?: number;
}): Promise<ProcesarWebhookMpResult> {
  let secret: string;
  try {
    // Fail-closed: validar MP_MODE y MP_WEBHOOK_SECRET antes de operar
    getMpMode();
    secret = getMpWebhookSecret();
  } catch (error) {
    if (error instanceof MpError) {
      return {
        status: 500,
        ok: false,
        code: error.code,
        message: error.message,
      };
    }
    return {
      status: 500,
      ok: false,
      code: 'MP_CONFIG_INVALIDA',
      message: 'Configuración de pagos inválida.',
    };
  }

  let body: WebhookBody;
  try {
    body = JSON.parse(input.rawBody) as WebhookBody;
  } catch {
    return {
      status: 400,
      ok: false,
      code: 'PAYLOAD_INVALIDO',
      message: 'Cuerpo JSON inválido.',
    };
  }

  const bodyDataIdRaw = body?.data?.id ?? body?.id;
  const bodyDataId =
    typeof bodyDataIdRaw === 'string' || typeof bodyDataIdRaw === 'number'
      ? String(bodyDataIdRaw).trim() || null
      : null;

  const queryDataId = input.queryDataId?.trim() || null;
  if (queryDataId && bodyDataId && queryDataId.toLowerCase() !== bodyDataId.toLowerCase()) {
    return {
      status: 401,
      ok: false,
      code: 'MP_FIRMA_INVALIDA',
      message: 'El identificador de la notificación no coincide con la firma.',
    };
  }

  const manifestDataIdRaw = queryDataId ?? bodyDataId;
  const manifestDataId =
    manifestDataIdRaw && /^[a-z0-9]+$/i.test(manifestDataIdRaw)
      ? manifestDataIdRaw.toLowerCase()
      : manifestDataIdRaw;

  const dataId = queryDataId ?? bodyDataId;

  const firma = verificarWebhookMp({
    xSignature: input.xSignature,
    xRequestId: input.xRequestId,
    dataId: manifestDataId,
    secret,
    nowSeconds: input.nowSeconds,
  });

  if (!firma.ok) {
    return {
      status: 401,
      ok: false,
      code: firma.code,
      message: firma.message,
    };
  }

  const eventType =
    typeof body.type === 'string'
      ? body.type.trim().toLowerCase()
      : typeof body.topic === 'string'
        ? body.topic.trim().toLowerCase()
        : '';

  // F-13: la integración usa la API de Orders; sólo se procesan avisos de Orders.
  // Los de tipo `payment` (integración vieja de preferencias) se responden 200 sin efecto.
  if (!TIPOS_ORDER.has(eventType)) {
    return {
      status: 200,
      ok: true,
      ignored: true,
    };
  }

  if (!dataId) {
    return {
      status: 200,
      ok: true,
      ignored: true,
    };
  }

  return procesarOrderMp(dataId);
}

/**
 * F-13: consulta la Order en Mercado Pago (fuente autoritativa) y registra el pago.
 * La usan el webhook y la conciliación al volver del checkout (por si el aviso no llega).
 */
export async function procesarOrderMp(dataId: string): Promise<ProcesarWebhookMpResult> {
  let pago;
  try {
    pago = await obtenerCobroMp(dataId);
  } catch (error) {
    if (error instanceof MpError && error.transient) {
      // DEC-14: HTTP 503 únicamente ante falla transitoria al consultar autoritativamente el pago en MP
      return {
        status: 503,
        ok: false,
        code: error.code,
        message: error.message,
      };
    }
    return {
      status: 200,
      ok: true,
      ignored: true,
      code: error instanceof MpError ? error.code : 'MP_ERROR',
    };
  }

  if (!pago) {
    // La Order todavía no tiene transacción de pago (por ejemplo, recién creada o cancelada).
    return {
      status: 200,
      ok: true,
      ignored: true,
    };
  }

  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const pagoCcId = pagoCcIdDesdeReferencia(pago.envioId);
  if (pagoCcId) {
    const admin = createAdminClient();
    const argsCc = {
      p_pago_cc_id: pagoCcId,
      p_mp_payment_id: pago.mpPaymentId,
      p_mp_order_id: pago.mpOrderId,
      p_estado: pago.estado,
      p_estado_detalle: pago.estadoDetalle ?? '',
      p_monto_centavos: pago.montoCentavos,
      p_moneda: pago.moneda,
      p_payload_resumen: pago.payloadResumen as Json,
      p_monto_devuelto_centavos: pago.montoDevueltoCentavos ?? 0,
      p_contracargo: pago.contracargo ?? false,
    };
    let { data: rpcRes, error: rpcErr } = await admin.rpc('procesar_pago_cuenta_corriente_mp', argsCc);

    // REV-F18-O01: si el primer aviso que llega ya trae una devolución parcial, el pago se
    // acredita y en la misma pasada se registra la devolución (la segunda llamada la toma).
    const resPrimera = rpcRes as { ok?: boolean; data?: { resultado?: string } } | null;
    if (
      !rpcErr &&
      resPrimera?.ok &&
      resPrimera.data?.resultado === 'acreditado' &&
      (pago.montoDevueltoCentavos ?? 0) > 0
    ) {
      ({ data: rpcRes, error: rpcErr } = await admin.rpc('procesar_pago_cuenta_corriente_mp', argsCc));
    }

    if (rpcErr) {
      return {
        status: 500,
        ok: false,
        code: 'RPC_ERROR',
        message: 'Error al registrar el pago de cuenta corriente.',
      };
    }

    const parsed = parsearRespuestaPagoRpc(
      rpcRes,
      'Error al registrar el pago de cuenta corriente.'
    );
    if (!parsed.ok) {
      return {
        status: 200,
        ok: true,
        ignored: true,
        code: parsed.code,
        message: parsed.message,
      };
    }

    const d = parsed.data;
    const idempotente = Boolean(d.idempotente);
    const resultado = String(d.resultado ?? '');
    if (
      !idempotente &&
      (resultado === 'acreditado' || resultado === 'devuelto' || resultado === 'contracargo')
    ) {
      dispararDespachoInmediato('webhook-mercadopago-cc');
    }

    return {
      status: 200,
      ok: true,
      data: {
        envioId: referenciaPagoCuentaCorriente(pagoCcId),
        pagoId: String(d.pago_cc_id ?? pagoCcId),
        idempotente,
        estadoEnvio: String(d.estado ?? ''),
        resultado,
        reembolsoId: null,
      },
    };
  }

  if (!pago.envioId || !UUID_REGEX.test(pago.envioId)) {
    return {
      status: 200,
      ok: true,
      ignored: true,
    };
  }

  const admin = createAdminClient();
  const { data: rpcRes, error: rpcErr } = await admin.rpc('procesar_pago_mercadopago', {
    p_envio_id: pago.envioId,
    p_mp_payment_id: pago.mpPaymentId,
    p_mp_preference_id: '',
    p_estado: pago.estado,
    p_estado_detalle: pago.estadoDetalle ?? '',
    p_monto_centavos: pago.montoCentavos,
    p_moneda: pago.moneda,
    p_payload_resumen: pago.payloadResumen as Json,
    // F-19: devoluciones y contracargos hechos por fuera de la app
    p_monto_devuelto_centavos: pago.montoDevueltoCentavos ?? 0,
    p_contracargo: pago.contracargo ?? false,
  });

  if (rpcErr) {
    return {
      status: 500,
      ok: false,
      code: 'RPC_ERROR',
      message: 'Error al registrar el pago.',
    };
  }

  const parsed = parsearRespuestaPagoRpc(rpcRes, 'Error al registrar el pago.');
  if (!parsed.ok) {
    // Si el envío no existe, respondemos 200 para evitar reintentos infinitos de MP
    return {
      status: 200,
      ok: true,
      ignored: true,
      code: parsed.code,
      message: parsed.message,
    };
  }

  const d = parsed.data;
  const idempotente = Boolean(d.idempotente);
  const resultado = String(d.resultado ?? '');
  const reembolsoId = typeof d.reembolso_id === 'string' ? d.reembolso_id : null;

  if (
    !idempotente &&
    (resultado === 'confirmado' ||
      resultado === 'devuelto' ||
      resultado === 'contracargo' ||
      reembolsoId !== null)
  ) {
    dispararDespachoInmediato('webhook-mercadopago');
  }

  return {
    status: 200,
    ok: true,
    data: {
      envioId: String(d.envio_id ?? pago.envioId),
      pagoId: String(d.pago_id ?? ''),
      idempotente,
      estadoEnvio: String(d.estado_envio ?? ''),
      resultado,
      reembolsoId,
    },
  };
}
