import MercadoPagoConfig, {
  MPConnectionError,
  MPRateLimitError,
  MPServerError,
  Payment,
  PaymentRefund,
  Preference,
} from 'mercadopago';
import {
  MpError,
  type CrearPreferenciaMpInput,
  type CrearPreferenciaMpResult,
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

export async function crearPreferenciaMpLive(
  input: CrearPreferenciaMpInput,
  accessToken: string
): Promise<CrearPreferenciaMpResult> {
  const client = createMpClient(accessToken);
  const preference = new Preference(client);

  try {
    const res = await preference.create({
      body: {
        items: [
          {
            id: input.envioId,
            title: input.titulo,
            quantity: 1,
            currency_id: 'ARS',
            unit_price: Number((input.precioCentavos / 100).toFixed(2)),
          },
        ],
        external_reference: input.envioId,
        payer: input.payerEmail ? { email: input.payerEmail } : undefined,
        back_urls: input.backUrls,
        auto_return: 'approved',
        notification_url: input.notificationUrl,
        expires: true,
        expiration_date_to: input.expirationDateTo,
      },
    });

    if (!res.id || !res.init_point) {
      throw new MpError('MP_ERROR', 'Mercado Pago no devolvió una preferencia válida.');
    }

    return {
      preferenceId: res.id,
      initPoint: res.init_point,
      sandboxInitPoint: res.sandbox_init_point ?? res.init_point,
      mode: 'live',
    };
  } catch (error) {
    if (error instanceof MpError) throw error;
    throw new MpError(
      esErrorTransitorioMp(error) ? 'MP_TRANSITORIO' : 'MP_ERROR',
      'No pudimos iniciar el pago con Mercado Pago.',
      esErrorTransitorioMp(error)
    );
  }
}

export async function obtenerPagoMpLive(
  mpPaymentId: string,
  accessToken: string
): Promise<PagoMpDetalle> {
  const client = createMpClient(accessToken);
  const payment = new Payment(client);

  try {
    const res = await payment.get({ id: mpPaymentId });
    const amountPesos = Number(res.transaction_amount ?? 0);
    const montoCentavos = Math.round(amountPesos * 100);

    return {
      mpPaymentId: String(res.id ?? mpPaymentId),
      mpPreferenceId: null,
      envioId: res.external_reference ?? null,
      estado: String(res.status ?? 'unknown'),
      estadoDetalle: res.status_detail ?? null,
      montoCentavos,
      moneda: String(res.currency_id ?? 'ARS').toUpperCase(),
      payloadResumen: {
        id: res.id,
        order_id: res.order?.id ?? null,
        status: res.status,
        status_detail: res.status_detail,
        external_reference: res.external_reference,
        transaction_amount: res.transaction_amount,
        currency_id: res.currency_id,
      },
    };
  } catch (error) {
    if (error instanceof MpError) throw error;
    throw new MpError(
      esErrorTransitorioMp(error) ? 'MP_TRANSITORIO' : 'MP_ERROR',
      'No pudimos consultar el estado del pago en Mercado Pago.',
      esErrorTransitorioMp(error)
    );
  }
}

export async function ejecutarReembolsoMpLive(
  input: EjecutarReembolsoMpInput,
  accessToken: string
): Promise<EjecutarReembolsoMpResult> {
  const client = createMpClient(accessToken);
  const refund = new PaymentRefund(client);

  try {
    const res = await refund.create({
      payment_id: input.mpPaymentId,
      body: input.montoCentavos
        ? { amount: Number((input.montoCentavos / 100).toFixed(2)) }
        : undefined,
      requestOptions: {
        idempotencyKey: input.idempotencyKey,
      },
    });

    return {
      mpRefundId: String(res.id ?? ''),
      estado: typeof res.status === 'string' ? res.status.trim() : '',
      montoCentavos:
        typeof res.amount === 'number' ? Math.round(res.amount * 100) : (input.montoCentavos ?? null),
    };
  } catch (error) {
    if (error instanceof MpError) throw error;
    throw new MpError(
      esErrorTransitorioMp(error) ? 'MP_TRANSITORIO' : 'MP_ERROR',
      conDetalle('No pudimos ejecutar el reembolso en Mercado Pago.', detalleErrorMp(error)),
      esErrorTransitorioMp(error)
    );
  }
}
