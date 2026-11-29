import crypto from 'node:crypto';
import type {
  FirmarWebhookMpInput,
  FirmarWebhookMpResult,
  VerificarWebhookMpInput,
  VerificarWebhookMpResult,
} from './types';

const DEFAULT_MAX_SKEW_SECONDS = 300;

export function parsearXSignature(header: string | null): { ts: number; v1: string } | null {
  if (!header) return null;

  let tsRaw: string | null = null;
  let v1Raw: string | null = null;

  for (const part of header.split(',')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim().toLowerCase();
    const value = part.slice(eqIndex + 1).trim();
    if (key === 'ts') tsRaw = value;
    if (key === 'v1') v1Raw = value;
  }

  if (!tsRaw || !v1Raw || !/^\d+$/.test(tsRaw) || !/^[0-9a-fA-F]+$/.test(v1Raw)) {
    return null;
  }

  const ts = Number(tsRaw);
  if (!Number.isSafeInteger(ts) || ts <= 0) {
    return null;
  }

  return { ts, v1: v1Raw.toLowerCase() };
}

function construirManifest(dataId: string, xRequestId: string, ts: number): string {
  return `id:${dataId};request-id:${xRequestId};ts:${ts};`;
}

export function firmarWebhookMp(input: FirmarWebhookMpInput): FirmarWebhookMpResult {
  const ts = input.ts ?? Math.floor(Date.now() / 1000);
  const manifest = construirManifest(input.dataId, input.xRequestId, ts);
  const v1 = crypto.createHmac('sha256', input.secret).update(manifest).digest('hex');

  return {
    xSignature: `ts=${ts},v1=${v1}`,
    xRequestId: input.xRequestId,
    ts,
    v1,
  };
}

export function verificarWebhookMp(input: VerificarWebhookMpInput): VerificarWebhookMpResult {
  const secret = input.secret.trim();
  if (!secret || !input.xSignature || !input.xRequestId || !input.dataId) {
    return {
      ok: false,
      code: 'MP_FIRMA_INVALIDA',
      message: 'Faltan cabeceras de firma válidas.',
    };
  }

  const parsed = parsearXSignature(input.xSignature);
  if (!parsed) {
    return {
      ok: false,
      code: 'MP_FIRMA_INVALIDA',
      message: 'Formato de firma inválido.',
    };
  }

  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxSkew = input.maxSkewSeconds ?? DEFAULT_MAX_SKEW_SECONDS;
  if (Math.abs(nowSeconds - parsed.ts) > maxSkew) {
    return {
      ok: false,
      code: 'MP_FIRMA_EXPIRADA',
      message: 'La firma del webhook expiró.',
    };
  }

  const manifest = construirManifest(input.dataId, input.xRequestId, parsed.ts);
  const expectedHex = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

  const receivedBuf = Buffer.from(parsed.v1, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  if (receivedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(receivedBuf, expectedBuf)) {
    return {
      ok: false,
      code: 'MP_FIRMA_INVALIDA',
      message: 'La firma del webhook no coincide.',
    };
  }

  return { ok: true, ts: parsed.ts };
}
