import { AppConfigError, getAppEnv, type AppEnv } from '@/lib/config/app-env';
import {
  crearCobroMpLive,
  ejecutarReembolsoMpLive,
  obtenerCobroMpLive,
} from './client';
import { firmarWebhookMp, parsearXSignature, verificarWebhookMp } from './signature';
import {
  construirStubPaymentId,
  crearCobroMpStub,
  ejecutarReembolsoMpStub,
  obtenerCobroMpStub,
} from './stub';
import {
  MpError,
  type CrearCobroMpInput,
  type CrearCobroMpResult,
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
  CrearCobroMpInput,
  CrearCobroMpResult,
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

export async function crearCobroMp(input: CrearCobroMpInput): Promise<CrearCobroMpResult> {
  const mode = getMpMode();
  if (mode === 'stub') {
    return crearCobroMpStub(input);
  }
  return crearCobroMpLive(input, getMpAccessToken());
}

/**
 * Consulta autoritativa del cobro (la Order) que avisa el webhook.
 * Devuelve `null` si la Order todavía no tiene una transacción de pago.
 */
export async function obtenerCobroMp(mpOrderId: string): Promise<PagoMpDetalle | null> {
  const mode = getMpMode();
  if (mode === 'stub') {
    return obtenerCobroMpStub(mpOrderId);
  }
  return obtenerCobroMpLive(mpOrderId, getMpAccessToken());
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
