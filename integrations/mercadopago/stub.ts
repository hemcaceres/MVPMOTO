import {
  MpError,
  type CrearCobroMpInput,
  type CrearCobroMpResult,
  type EjecutarReembolsoMpInput,
  type EjecutarReembolsoMpResult,
  type PagoMpDetalle,
} from './types';
import { pagoCcIdDesdeReferencia } from './referencia';

/**
 * Formato determinista para pagos stub locales:
 * stub_pay__<envioId>__<estado>__<montoCentavos>__<nonce>
 */
export function construirStubPaymentId(params: {
  envioId: string;
  estado: string;
  montoCentavos: number;
  nonce?: string;
}): string {
  const nonce = params.nonce ?? String(Date.now());
  return `stub_pay__${params.envioId}__${params.estado}__${params.montoCentavos}__${nonce}`;
}

export function crearCobroMpStub(input: CrearCobroMpInput): CrearCobroMpResult {
  const orderId = `stub_order_${input.envioId}`;
  const pagoCcId = pagoCcIdDesdeReferencia(input.envioId);
  const sandboxPath = pagoCcId
    ? `/pago/sandbox-local?pagoCcId=${encodeURIComponent(pagoCcId)}&orderId=${encodeURIComponent(orderId)}`
    : `/pago/sandbox-local?envioId=${encodeURIComponent(input.envioId)}&orderId=${encodeURIComponent(orderId)}`;

  return {
    orderId,
    checkoutUrl: sandboxPath,
    mode: 'stub',
  };
}

/**
 * En `stub` la notificación trae como `data.id` un id determinista `stub_pay__…` que hace de
 * Order y de transacción de pago a la vez.
 */
export function obtenerCobroMpStub(mpPaymentId: string): PagoMpDetalle {
  if (mpPaymentId.startsWith('stub_transient_')) {
    throw new MpError('MP_TRANSITORIO', 'Error transitorio simulado al consultar Mercado Pago.', true);
  }

  const parts = mpPaymentId.split('__');
  if (parts.length < 5 || parts[0] !== 'stub_pay') {
    throw new MpError('MP_ERROR', `Pago stub no reconocido: ${mpPaymentId}`, false);
  }

  const [, envioId, estado, montoRaw] = parts;
  const montoCentavos = Number(montoRaw);
  if (!envioId || !estado || !Number.isFinite(montoCentavos) || montoCentavos <= 0) {
    throw new MpError('MP_ERROR', `Datos inválidos en pago stub: ${mpPaymentId}`, false);
  }

  return {
    mpPaymentId,
    mpOrderId: mpPaymentId,
    envioId,
    estado,
    estadoDetalle: estado === 'approved' ? 'accredited' : 'cc_rejected_other_reason',
    montoCentavos: Math.round(montoCentavos),
    moneda: 'ARS',
    payloadResumen: {
      source: 'stub',
      mp_order_id: mpPaymentId,
      id: mpPaymentId,
      status: estado,
      external_reference: envioId,
      transaction_amount: Math.round(montoCentavos) / 100,
      currency_id: 'ARS',
    },
  };
}

export function ejecutarReembolsoMpStub(input: EjecutarReembolsoMpInput): EjecutarReembolsoMpResult {
  if (input.mpPaymentId.includes('__refund_transient__')) {
    throw new MpError(
      'MP_TRANSITORIO',
      'Error transitorio simulado al ejecutar reembolso en Mercado Pago.',
      true
    );
  }
  if (input.mpPaymentId.includes('__refund_rejected__')) {
    throw new MpError(
      'MP_RECHAZADO',
      'Reembolso rechazado por Mercado Pago (simulado).',
      false
    );
  }
  if (input.mpPaymentId.includes('__refund_fail__')) {
    throw new MpError(
      'MP_ERROR',
      'Error definitivo simulado al ejecutar reembolso en Mercado Pago.',
      false
    );
  }
  if (input.mpPaymentId.includes('__refund_in_process__')) {
    return {
      mpRefundId: `stub_ref_${input.mpPaymentId}_${input.idempotencyKey.slice(-8)}`,
      estado: 'in_process',
      montoCentavos: input.montoCentavos ?? null,
    };
  }
  if (input.mpPaymentId.includes('__refund_cancelled__')) {
    return {
      mpRefundId: `stub_ref_${input.mpPaymentId}_${input.idempotencyKey.slice(-8)}`,
      estado: 'cancelled',
      montoCentavos: input.montoCentavos ?? null,
    };
  }
  if (input.mpPaymentId.includes('__refund_empty_status__')) {
    return {
      mpRefundId: `stub_ref_${input.mpPaymentId}_${input.idempotencyKey.slice(-8)}`,
      estado: '',
      montoCentavos: input.montoCentavos ?? null,
    };
  }

  return {
    mpRefundId: `stub_ref_${input.mpPaymentId}_${input.idempotencyKey.slice(-8)}`,
    estado: 'approved',
    montoCentavos: input.montoCentavos ?? null,
  };
}
