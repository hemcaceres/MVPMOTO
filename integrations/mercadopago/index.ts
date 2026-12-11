import { AppConfigError, getAppEnv, type AppEnv } from '@/lib/config/app-env';
import {
  crearPreferenciaMpLive,
  ejecutarReembolsoMpLive,
  obtenerPagoMpLive,
} from './client';
import { firmarWebhookMp, parsearXSignature, verificarWebhookMp } from './signature';
import {
  construirStubPaymentId,
  crearPreferenciaMpStub,
  ejecutarReembolsoMpStub,
  obtenerPagoMpStub,
} from './stub';
import {
  MpError,
  type CrearPreferenciaMpInput,
  type CrearPreferenciaMpResult,
  type EjecutarReembolsoMpInput,
  type EjecutarReembolsoMpResult,
  type MpMode,
  type PagoMpDetalle,
} from './types';

export {
  MpError,
  construirStubPaymentId,
  firmarWebhookMp,
  parsearXSignature,
  verificarWebhookMp,
};
export type {
  CrearPreferenciaMpInput,
  CrearPreferenciaMpResult,
  EjecutarReembolsoMpInput,
  EjecutarReembolsoMpResult,
  FirmarWebhookMpInput,
  FirmarWebhookMpResult,
  MpErrorCode,
  MpMode,
  PagoMpDetalle,
  VerificarWebhookMpInput,
  VerificarWebhookMpResult,
} from './types';

/**
 * Fail-closed: exige MP_MODE explícito ('stub' | 'live') y doble candado para 'stub'
 * (MP_ALLOW_STUB=true y APP_ENV distinto de 'production'; ver lib/config/app-env).
 */
export function getMpMode(): MpMode {
  const rawMode = (process.env.MP_MODE ?? '').trim();
  if (rawMode !== 'stub' && rawMode !== 'live') {
    throw new MpError(
      'MP_CONFIG_INVALIDA',
      'MP_MODE debe configurarse explícitamente como "stub" o "live".'
    );
  }

  let appEnv: AppEnv;
  try {
    appEnv = getAppEnv();
  } catch (error) {
    throw new MpError(
      'MP_CONFIG_INVALIDA',
      error instanceof AppConfigError ? error.message : 'APP_ENV inválido.'
    );
  }

  if (
    rawMode === 'stub' &&
    (process.env.MP_ALLOW_STUB !== 'true' || appEnv === 'production')
  ) {
    throw new MpError(
      'MP_STUB_BLOQUEADO_PRODUCCION',
      'MP_MODE=stub requiere MP_ALLOW_STUB=true y está bloqueado cuando APP_ENV=production.'
    );
  }

  return rawMode;
}

export function isMpStubAllowed(): boolean {
  try {
    return getMpMode() === 'stub';
  } catch {
    return false;
  }
}

export function getMpWebhookSecret(): string {
  const secret = (process.env.MP_WEBHOOK_SECRET ?? '').trim();
  if (!secret) {
    throw new MpError('MP_CONFIG_INVALIDA', 'Falta configurar MP_WEBHOOK_SECRET.');
  }
  return secret;
}

function getMpAccessToken(): string {
  const token = (process.env.MP_ACCESS_TOKEN ?? '').trim();
  if (!token) {
    throw new MpError('MP_CONFIG_INVALIDA', 'Falta configurar MP_ACCESS_TOKEN.');
  }
  return token;
}

export async function crearPreferenciaMp(
  input: CrearPreferenciaMpInput
): Promise<CrearPreferenciaMpResult> {
  const mode = getMpMode();
  if (mode === 'stub') {
    return crearPreferenciaMpStub(input);
  }
  return crearPreferenciaMpLive(input, getMpAccessToken());
}

export async function obtenerPagoMp(mpPaymentId: string): Promise<PagoMpDetalle> {
  const mode = getMpMode();
  if (mode === 'stub') {
    return obtenerPagoMpStub(mpPaymentId);
  }
  return obtenerPagoMpLive(mpPaymentId, getMpAccessToken());
}

export async function ejecutarReembolsoMp(
  input: EjecutarReembolsoMpInput
): Promise<EjecutarReembolsoMpResult> {
  const mode = getMpMode();
  if (mode === 'stub') {
    return ejecutarReembolsoMpStub(input);
  }
  return ejecutarReembolsoMpLive(input, getMpAccessToken());
}
