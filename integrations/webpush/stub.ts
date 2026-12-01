import {
  WebPushError,
  type EnviarWebPushResult,
  type PushNotificationPayload,
  type SuscripcionPushTarget,
} from './types';

export const STUB_WEBPUSH_HOST = 'push.stub.motomandado.test';

export function enviarWebPushStub(
  target: SuscripcionPushTarget,
  payload: PushNotificationPayload
): EnviarWebPushResult {
  void payload;
  let parsed: URL;
  try {
    parsed = new URL(target.endpoint);
  } catch {
    throw new WebPushError('WEBPUSH_ENDPOINT_NO_PERMITIDO', 'Endpoint push inválido.', {
      statusCode: 400,
    });
  }

  if (parsed.protocol !== 'https:') {
    throw new WebPushError('WEBPUSH_ENDPOINT_NO_PERMITIDO', 'El endpoint push debe usar HTTPS.', {
      statusCode: 400,
    });
  }

  if (parsed.hostname.toLowerCase() === STUB_WEBPUSH_HOST) {
    const firstSegment = parsed.pathname.split('/').filter(Boolean)[0] ?? 'ok';
    if (firstSegment === '404') {
      throw new WebPushError('WEBPUSH_SUSCRIPCION_INVALIDA', 'Suscripción push no encontrada (404 stub).', {
        statusCode: 404,
        transient: false,
        gone: true,
      });
    }
    if (firstSegment === '410') {
      throw new WebPushError('WEBPUSH_SUSCRIPCION_INVALIDA', 'Suscripción push expirada (410 stub).', {
        statusCode: 410,
        transient: false,
        gone: true,
      });
    }
    if (firstSegment === '429') {
      throw new WebPushError('WEBPUSH_TRANSITORIO', 'Rate limit en servicio push (429 stub).', {
        statusCode: 429,
        transient: true,
        gone: false,
      });
    }
    if (firstSegment === '500') {
      throw new WebPushError('WEBPUSH_TRANSITORIO', 'Error interno en servicio push (500 stub).', {
        statusCode: 500,
        transient: true,
        gone: false,
      });
    }
    if (firstSegment === '400') {
      throw new WebPushError('WEBPUSH_ERROR', 'Solicitud push inválida (400 stub).', {
        statusCode: 400,
        transient: false,
        gone: false,
      });
    }
  }

  return {
    ok: true,
    statusCode: 201,
    mode: 'stub',
  };
}
