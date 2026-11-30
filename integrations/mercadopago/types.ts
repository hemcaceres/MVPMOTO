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

export type CrearPreferenciaMpInput = {
  envioId: string;
  titulo: string;
  precioCentavos: number;
  payerEmail?: string;
  backUrls: {
    success: string;
    failure: string;
    pending: string;
  };
  notificationUrl?: string;
  expirationDateTo: string;
};

export type CrearPreferenciaMpResult = {
  preferenceId: string;
  initPoint: string;
  sandboxInitPoint: string;
  mode: MpMode;
};

export type PagoMpDetalle = {
  mpPaymentId: string;
  mpPreferenceId: string | null;
  envioId: string | null;
  estado: string;
  estadoDetalle: string | null;
  montoCentavos: number;
  moneda: string;
  payloadResumen: Record<string, unknown>;
};

export type EjecutarReembolsoMpInput = {
  mpPaymentId: string;
  montoCentavos?: number;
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
