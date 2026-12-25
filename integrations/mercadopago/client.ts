import MercadoPagoConfig, { MPConnectionError, MPRateLimitError, MPServerError, Order } from 'mercadopago';
import type { OrderResponse } from 'mercadopago/dist/clients/order/commonTypes';
import {
  MpError,
  type CrearCobroMpInput,
  type CrearCobroMpResult,
  type EjecutarReembolsoMpInput,
  type EjecutarReembolsoMpResult,
  type PagoMpDetalle,
} from './types';

function createMpClient(accessToken: string): MercadoPagoConfig {
  return new MercadoPagoConfig({
    accessToken,
    options: { timeout: 10000 },
  });
}

/**
 * Resumen corto y sin secretos del error que devolvió Mercado Pago (status y mensaje de la
 * respuesta). El SDK arma sus errores con el cuerpo de la respuesta, nunca con el header
 * Authorization, así que no incluye el access token.
 */
function conDetalle(mensaje: string, detalle: string): string {
  return detalle ? `${mensaje} (${detalle})` : mensaje;
}

export function detalleErrorMp(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const e = error as { status?: unknown; message?: unknown; error?: unknown };
  const partes: string[] = [];
  const status = Number(e.status);
  if (Number.isFinite(status) && status > 0) partes.push(`MP ${status}`);
  const texto = [e.message, e.error].find((v) => typeof v === 'string' && v.trim().length > 0);
  if (typeof texto === 'string') partes.push(texto.trim());
  return partes.join(': ').replace(/\s+/g, ' ').slice(0, 160);
}

function esErrorTransitorioMp(error: unknown): boolean {
  if (
    error instanceof MPServerError ||
    error instanceof MPConnectionError ||
    error instanceof MPRateLimitError
  ) {
    return true;
  }
  if (error && typeof error === 'object' && 'status' in error) {
    const status = Number((error as { status?: unknown }).status);
    if (status === 429 || status >= 500) {
      return true;
    }
  }
  return false;
}

/** Centavos a string decimal con dos decimales, como pide la API de Orders. */
export function centavosAMontoMp(centavos: number): string {
  return (Math.round(centavos) / 100).toFixed(2);
}

function montoMpACentavos(valor: unknown): number | null {
  if (typeof valor !== 'string' && typeof valor !== 'number') return null;
  const n = Number(valor);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** Duración ISO 8601 en minutos enteros (mínimo 1), para `expiration_time`. */
export function duracionIsoMinutos(minutos: number): string {
  return `PT${Math.max(1, Math.ceil(minutos))}M`;
}

/** Cuerpo de `POST /v1/orders` para Checkout Pro (F-13, `type: online`, `processing_mode: manual`). */
export function construirCuerpoOrderMp(input: CrearCobroMpInput) {
  const monto = centavosAMontoMp(input.precioCentavos);
  return {
    type: 'online',
    processing_mode: 'manual',
    total_amount: monto,
    external_reference: input.envioId,
    expiration_time: duracionIsoMinutos(input.expiracionMinutos),
    payer: input.payerEmail ? { email: input.payerEmail } : undefined,
    items: [{ title: input.titulo, unit_price: monto, quantity: 1 }],
    config: {
      online: {
        success_url: input.backUrls.success,
        failure_url: input.backUrls.failure,
        pending_url: input.backUrls.pending,
        auto_return: 'approved' as const,
        // Por defecto MP cierra la Order ante el primer rechazo; se permite reintentar en el checkout.
        retries: { allowed: true },
      },
    },
  };
}

/**
 * Traduce una Order al detalle de pago que entiende `procesar_pago_mercadopago`.
 * Devuelve `null` si la Order todavía no tiene una transacción de pago (nada que registrar).
 * El estado sale de la transacción de pago (`approved`, `rejected`, `pending`, `in_process`,
 * `cancelled`, `refunded`, ...), que usa el mismo vocabulario que la API de pagos.
 */
/**
 * La API de Orders informa el pago con estados propios (`processed`, `failed`, ...).
 * El resto de la app (RPC procesar_pago_mercadopago, pantallas) usa los de la API de pagos.
 */
export function normalizarEstadoPagoOrderMp(estado: unknown): string {
  const e = typeof estado === 'string' ? estado.trim().toLowerCase() : '';
  if (!e) return 'unknown';
  if (e === 'processed' || e === 'accredited' || e === 'approved') return 'approved';
  if (e === 'failed' || e === 'rejected') return 'rejected';
  if (e === 'canceled' || e === 'cancelled' || e === 'expired') return 'cancelled';
  if (e === 'refunded') return 'refunded';
  if (e === 'created' || e === 'processing' || e === 'action_required' || e === 'at_terminal') {
    return 'pending';
  }
  return e;
}

export function pagoDesdeOrderMp(
  order: Omit<OrderResponse, 'api_response'>,
  orderIdPedido: string
): PagoMpDetalle | null {
  const pagos = order.transactions?.payments ?? [];
  const pago = pagos[pagos.length - 1];
  if (!pago?.id) return null;

  const orderId = String(order.id ?? orderIdPedido);
  // F-18: tras una devolución `paid_amount` puede venir en 0; se usa el primer monto positivo.
  const montoCentavos =
    [pago.paid_amount, pago.amount, order.total_amount]
      .map((v) => montoMpACentavos(v))
      .find((v): v is number => v !== null && v > 0) ?? 0;
  const estado = normalizarEstadoPagoOrderMp(pago.status ?? order.status);
  const montoDevueltoCentavos = montoDevueltoDesdeOrderMp(order, String(pago.id), estado, montoCentavos);
  const contracargo =
    String(order.status ?? '').trim().toLowerCase() === 'charged_back' ||
    String(pago.status ?? '').trim().toLowerCase() === 'charged_back';

  return {
    mpPaymentId: String(pago.id),
    mpOrderId: orderId,
    envioId: order.external_reference ?? null,
    estado,
    estadoDetalle: pago.status_detail ?? order.status_detail ?? null,
    montoCentavos,
    moneda: String(order.currency ?? 'ARS').toUpperCase(),
    montoDevueltoCentavos,
    contracargo,
    payloadResumen: {
      // `mp_order_id` lo copia a la columna pagos.mp_order_id un trigger (migración 0025).
      mp_order_id: orderId,
      order_status: order.status ?? null,
      order_status_detail: order.status_detail ?? null,
      payment_id: pago.id,
      status: pago.status ?? null,
      status_detail: pago.status_detail ?? null,
      external_reference: order.external_reference ?? null,
      total_amount: order.total_amount ?? null,
      paid_amount: pago.paid_amount ?? null,
      currency: order.currency ?? null,
      refunded_amount_centavos: montoDevueltoCentavos,
      charged_back: contracargo,
    },
  };
}

/**
 * F-18: total devuelto de la transacción, sumando los reembolsos acreditados de la Order.
 * Si la Order figura `refunded` y no trae el detalle de los reembolsos, se toma todo lo pagado.
 */
export function montoDevueltoDesdeOrderMp(
  order: Omit<OrderResponse, 'api_response'>,
  mpPaymentId: string,
  estado: string,
  montoPagadoCentavos: number
): number {
  const refunds = order.transactions?.refunds ?? [];
  let total = 0;
  for (const r of refunds) {
    if (r.transaction_id && r.transaction_id !== mpPaymentId) continue;
    if (normalizarEstadoReembolsoMp(r.status) !== 'approved') continue;
    total += montoMpACentavos(r.amount) ?? 0;
  }
  if (estado === 'refunded' && total <= 0) total = montoPagadoCentavos;
  return Math.max(0, Math.min(total, montoPagadoCentavos));
}

function errorMp(error: unknown, mensaje: string): MpError {
  if (error instanceof MpError) return error;
  const transitorio = esErrorTransitorioMp(error);
  return new MpError(
    transitorio ? 'MP_TRANSITORIO' : 'MP_ERROR',
    conDetalle(mensaje, detalleErrorMp(error)),
    transitorio
  );
}

export async function crearCobroMpLive(
  input: CrearCobroMpInput,
  accessToken: string
): Promise<CrearCobroMpResult> {
  const order = new Order(createMpClient(accessToken));

  try {
    const res = await order.create({
      body: construirCuerpoOrderMp(input) as Parameters<Order['create']>[0]['body'],
      requestOptions: { idempotencyKey: input.idempotencyKey },
    });

    if (!res.id || !res.checkout_url) {
      throw new MpError('MP_ERROR', 'Mercado Pago no devolvió una orden de pago válida.');
    }

    return { orderId: res.id, checkoutUrl: res.checkout_url, mode: 'live' };
  } catch (error) {
    const e = errorMp(error, 'No pudimos iniciar el pago con Mercado Pago.');
    // El mensaje visible lo arma la acción; el detalle queda para el log del servidor.
    throw new MpError(e.code, 'No pudimos iniciar el pago con Mercado Pago.', e.transient);
  }
}

export async function obtenerCobroMpLive(
  mpOrderId: string,
  accessToken: string
): Promise<PagoMpDetalle | null> {
  const order = new Order(createMpClient(accessToken));

  try {
    const res = await order.get({ id: mpOrderId });
    return pagoDesdeOrderMp(res, mpOrderId);
  } catch (error) {
    throw errorMp(error, 'No pudimos consultar el estado del pago en Mercado Pago.');
  }
}

/**
 * Cuerpo del reembolso: total (sin cuerpo) si devuelve todo lo pagado;
 * parcial indicando la transacción y el monto en otro caso.
 */
export function construirCuerpoReembolsoMp(input: EjecutarReembolsoMpInput) {
  const esTotal =
    input.montoCentavos === undefined ||
    (input.montoPagoCentavos !== undefined && input.montoCentavos >= input.montoPagoCentavos);
  if (esTotal) return undefined;
  return {
    transactions: [{ id: input.mpPaymentId, amount: centavosAMontoMp(input.montoCentavos!) }],
  };
}

/**
 * Lleva el estado del reembolso de la Order al vocabulario del despachador
 * (`approved` terminal OK, `rejected`/`cancelled` terminal de rechazo, el resto transitorio).
 */
export function normalizarEstadoReembolsoMp(estado: unknown): string {
  const e = typeof estado === 'string' ? estado.trim().toLowerCase() : '';
  if (e === 'processed' || e === 'refunded' || e === 'accredited') return 'approved';
  if (e === 'failed') return 'rejected';
  if (e === 'canceled') return 'cancelled';
  return e;
}

export async function ejecutarReembolsoMpLive(
  input: EjecutarReembolsoMpInput,
  accessToken: string
): Promise<EjecutarReembolsoMpResult> {
  const order = new Order(createMpClient(accessToken));

  try {
    const res = await order.refund({
      id: input.mpOrderId,
      body: construirCuerpoReembolsoMp(input),
      requestOptions: { idempotencyKey: input.idempotencyKey },
    });

    const refunds = res.transactions?.refunds ?? [];
    const propios = refunds.filter((r) => !r.transaction_id || r.transaction_id === input.mpPaymentId);
    const refund = propios[propios.length - 1] ?? refunds[refunds.length - 1];

    return {
      mpRefundId: String(refund?.id ?? ''),
      estado: normalizarEstadoReembolsoMp(refund?.status),
      montoCentavos: montoMpACentavos(refund?.amount) ?? input.montoCentavos ?? null,
    };
  } catch (error) {
    throw errorMp(error, 'No pudimos ejecutar el reembolso en Mercado Pago.');
  }
}
