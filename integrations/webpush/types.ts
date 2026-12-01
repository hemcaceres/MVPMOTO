export type WebPushMode = 'stub' | 'live';

export type WebPushErrorCode =
  | 'WEBPUSH_CONFIG_INVALIDA'
  | 'WEBPUSH_STUB_BLOQUEADO_PRODUCCION'
  | 'WEBPUSH_ENDPOINT_NO_PERMITIDO'
  | 'WEBPUSH_SUSCRIPCION_INVALIDA'
  | 'WEBPUSH_TRANSITORIO'
  | 'WEBPUSH_ERROR';

export class WebPushError extends Error {
  readonly code: WebPushErrorCode;
  readonly statusCode: number | null;
  readonly transient: boolean;
  readonly gone: boolean;

  constructor(
    code: WebPushErrorCode,
    message: string,
    options?: {
      statusCode?: number | null;
      transient?: boolean;
      gone?: boolean;
    }
  ) {
    super(message);
    this.name = 'WebPushError';
    this.code = code;
    this.statusCode = options?.statusCode ?? null;
    this.transient = options?.transient ?? false;
    this.gone = options?.gone ?? false;
  }
}

export type SuscripcionPushTarget = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type PushNotificationPayload = {
  evento: string;
  titulo: string;
  cuerpo: string;
  url: string;
  envio_id?: string;
  oferta_id?: string;
  reembolso_id?: string;
  distancia_al_origen_m?: number;
};

export type EnviarWebPushResult = {
  ok: true;
  statusCode: number;
  mode: WebPushMode;
};
