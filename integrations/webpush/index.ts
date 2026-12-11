import { AppConfigError, getAppEnv, type AppEnv } from '@/lib/config/app-env';
import { enviarWebPushLive, validarEndpointWebPushLive } from './client';
import { enviarWebPushStub, STUB_WEBPUSH_HOST } from './stub';
import {
  WebPushError,
  type EnviarWebPushResult,
  type PushNotificationPayload,
  type SuscripcionPushTarget,
  type WebPushMode,
} from './types';

export { STUB_WEBPUSH_HOST, WebPushError, validarEndpointWebPushLive };
export type {
  EnviarWebPushResult,
  PushNotificationPayload,
  SuscripcionPushTarget,
  WebPushErrorCode,
  WebPushMode,
} from './types';

/**
 * Fail-closed: exige WEBPUSH_MODE explícito ('stub' | 'live') y doble candado para 'stub'
 * (WEBPUSH_ALLOW_STUB=true y APP_ENV distinto de 'production'; ver lib/config/app-env).
 */
export function getWebPushMode(): WebPushMode {
  const rawMode = (process.env.WEBPUSH_MODE ?? '').trim();
  if (rawMode !== 'stub' && rawMode !== 'live') {
    throw new WebPushError(
      'WEBPUSH_CONFIG_INVALIDA',
      'WEBPUSH_MODE debe configurarse explícitamente como "stub" o "live".'
    );
  }

  let appEnv: AppEnv;
  try {
    appEnv = getAppEnv();
  } catch (error) {
    throw new WebPushError(
      'WEBPUSH_CONFIG_INVALIDA',
      error instanceof AppConfigError ? error.message : 'APP_ENV inválido.'
    );
  }

  if (
    rawMode === 'stub' &&
    (process.env.WEBPUSH_ALLOW_STUB !== 'true' || appEnv === 'production')
  ) {
    throw new WebPushError(
      'WEBPUSH_STUB_BLOQUEADO_PRODUCCION',
      'WEBPUSH_MODE=stub requiere WEBPUSH_ALLOW_STUB=true y está bloqueado cuando APP_ENV=production.'
    );
  }

  return rawMode;
}

export function getVapidConfig(): {
  subject: string;
  publicKey: string;
  privateKey: string;
} {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? '').trim();
  const subject = (process.env.VAPID_SUBJECT ?? '').trim() || 'mailto:soporte@motomandado.test';

  if (!publicKey || !privateKey) {
    throw new WebPushError(
      'WEBPUSH_CONFIG_INVALIDA',
      'Faltan NEXT_PUBLIC_VAPID_PUBLIC_KEY o VAPID_PRIVATE_KEY para modo live.'
    );
  }

  return { subject, publicKey, privateKey };
}

export async function enviarWebPush(
  target: SuscripcionPushTarget,
  payload: PushNotificationPayload,
  timeoutMs = 5000
): Promise<EnviarWebPushResult> {
  const mode = getWebPushMode();
  if (mode === 'stub') {
    return enviarWebPushStub(target, payload);
  }
  const vapid = getVapidConfig();
  return enviarWebPushLive(target, payload, vapid, timeoutMs);
}
