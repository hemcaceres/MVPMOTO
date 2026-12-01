import * as webpush from 'web-push';
import {
  WebPushError,
  type EnviarWebPushResult,
  type PushNotificationPayload,
  type SuscripcionPushTarget,
} from './types';

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'api.push.apple.com',
  'push.samsungosp.com',
]);

const ALLOWED_PUSH_SUFFIXES = [
  '.push.apple.com',
  '.notify.windows.com',
  '.push.services.mozilla.com',
  '.push.samsungosp.com',
];

export function validarEndpointWebPushLive(endpoint: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new WebPushError('WEBPUSH_ENDPOINT_NO_PERMITIDO', 'Endpoint push inválido.');
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new WebPushError(
      'WEBPUSH_ENDPOINT_NO_PERMITIDO',
      'El endpoint push debe usar HTTPS sin credenciales.'
    );
  }

  const host = parsed.hostname.toLowerCase();
  const isAllowed =
    ALLOWED_PUSH_EXACT_HOSTS.has(host) ||
    ALLOWED_PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);

  if (!isAllowed) {
    throw new WebPushError(
      'WEBPUSH_ENDPOINT_NO_PERMITIDO',
      `Host push no permitido en modo live: ${host}`
    );
  }

  return parsed;
}

export async function enviarWebPushLive(
  target: SuscripcionPushTarget,
  payload: PushNotificationPayload,
  vapid: {
    subject: string;
    publicKey: string;
    privateKey: string;
  },
  timeoutMs = 5000
): Promise<EnviarWebPushResult> {
  validarEndpointWebPushLive(target.endpoint);

  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  try {
    const res = await webpush.sendNotification(
      {
        endpoint: target.endpoint,
        keys: {
          p256dh: target.p256dh,
          auth: target.auth,
        },
      },
      JSON.stringify(payload),
      {
        timeout: timeoutMs,
        TTL: 300,
      }
    );

    return {
      ok: true,
      statusCode: res.statusCode ?? 201,
      mode: 'live',
    };
  } catch (error) {
    if (error instanceof WebPushError) throw error;

    const statusCode =
      error && typeof error === 'object' && 'statusCode' in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : null;

    if (statusCode === 404 || statusCode === 410) {
      throw new WebPushError(
        'WEBPUSH_SUSCRIPCION_INVALIDA',
        `Suscripción push inválida (${statusCode}).`,
        { statusCode, transient: false, gone: true }
      );
    }

    if (statusCode === 429 || (statusCode !== null && statusCode >= 500)) {
      throw new WebPushError(
        'WEBPUSH_TRANSITORIO',
        `Falla transitoria en proveedor Web Push (${statusCode}).`,
        { statusCode, transient: true, gone: false }
      );
    }

    const msg = error instanceof Error ? error.message : 'Error al enviar Web Push.';
    const isTimeoutOrNetwork =
      msg.toLowerCase().includes('timeout') ||
      msg.toLowerCase().includes('etimedout') ||
      msg.toLowerCase().includes('econnreset');

    throw new WebPushError(
      isTimeoutOrNetwork ? 'WEBPUSH_TRANSITORIO' : 'WEBPUSH_ERROR',
      msg,
      { statusCode, transient: isTimeoutOrNetwork, gone: false }
    );
  }
}
