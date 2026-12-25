export type MpMode = 'stub' | 'live';

export type MpErrorCode =
  | 'MP_CONFIG_INVALIDA'
  | 'MP_STUB_BLOQUEADO_PRODUCCION'
  | 'MP_FIRMA_INVALIDA'
  | 'MP_FIRMA_EXPIRADA'
  | 'MP_TRANSITORIO'
  | 'MP_RECHAZADO'
  | 'MP_ERROR';

export class MpError extends Error {
  readonly code: MpErrorCode;
  readonly transient: boolean;

  constructor(code: MpErrorCode, message: string, transient = false) {
    super(message);
    this.name = 'MpError';
    this.code = code;
    this.transient = transient;
  }
}

export type CrearCobroMpInput = {
  envioId: string;
  titulo: string;
  precioCentavos: number;
  payerEmail?: string;
  backUrls: {
    success: string;
    failure: string;
    pending: string;
  };
  /** Minutos que le quedan al Envío para pagarse; se envía como `expiration_time` ISO 8601. */
  expiracionMinutos: number;
  /** Clave única por intento (`X-Idempotency-Key`). */
  idempotencyKey: string;
};

export type CrearCobroMpResult = {
  /** Id de la Order de Mercado Pago (o del cobro simulado en `stub`). */
  orderId: string;
  /** URL a la que se redirige al pagador. */
  checkoutUrl: string;
  mode: MpMode;
};

export type PagoMpDetalle = {
  /** Id de la transacción de pago dentro de la Order. */
  mpPaymentId: string;
  /** Id de la Order. */
  mpOrderId: string;
  envioId: string | null;
  /** Estado del pago en el vocabulario de `procesar_pago_mercadopago` (`approved`, `rejected`, ...). */
  estado: string;
  estadoDetalle: string | null;
  montoCentavos: number;
  moneda: string;
  /** F-18: total ya devuelto al pagador (reembolsos acreditados de esta transacción). */
  montoDevueltoCentavos?: number;
  /** F-18: la Order o la transacción está en contracargo (`charged_back`). */
  contracargo?: boolean;
  payloadResumen: Record<string, unknown>;
};

export type EjecutarReembolsoMpInput = {
  mpOrderId: string;
  mpPaymentId: string;
  /** Monto a devolver. Si es igual a `montoPagoCentavos` (o falta) se pide reembolso total. */
  montoCentavos?: number;
  montoPagoCentavos?: number;
  idempotencyKey: string;
};

export type EjecutarReembolsoMpResult = {
  mpRefundId: string;
  estado: string;
  montoCentavos: number | null;
};

export type FirmarWebhookMpInput = {
  dataId: string;
  xRequestId: string;
  secret: string;
  ts?: number;
};

export type FirmarWebhookMpResult = {
  xSignature: string;
  xRequestId: string;
  ts: number;
  v1: string;
};

export type VerificarWebhookMpInput = {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secret: string;
  nowSeconds?: number;
  maxSkewSeconds?: number;
};

export type VerificarWebhookMpResult =
  | { ok: true; ts: number }
  | { ok: false; code: 'MP_FIRMA_INVALIDA' | 'MP_FIRMA_EXPIRADA'; message: string };
