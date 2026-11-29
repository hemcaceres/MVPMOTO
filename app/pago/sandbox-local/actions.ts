'use server';

import crypto from 'node:crypto';
import { headers } from 'next/headers';
import {
  construirStubPaymentId,
  firmarWebhookMp,
  getMpWebhookSecret,
  isMpStubAllowed,
} from '@/integrations/mercadopago';
import { err, ok, type Result } from '@/lib/result';
import { obtenerEnvioParaSandboxLocal } from '@/modules/pagos/queries';

async function resolveInternalOrigin(): Promise<string> {
  const reqHeaders = await headers();
  const host = reqHeaders.get('x-forwarded-host') ?? reqHeaders.get('host');
  if (host) {
    const proto = reqHeaders.get('x-forwarded-proto') ?? 'http';
    return `${proto}://${host}`;
  }
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured && (configured.startsWith('http://') || configured.startsWith('https://'))) {
    return configured.replace(/\/$/, '');
  }
  return 'http://127.0.0.1:3000';
}

export async function simularPagoSandboxAction(input: {
  envioId: string;
  resultado: 'approved' | 'rejected';
}): Promise<Result<{ redirectTo: string }>> {
  if (!isMpStubAllowed()) {
    return err('MP_STUB_BLOQUEADO', 'El simulador de pago no está habilitado.');
  }

  const envioId = input.envioId.trim();
  if (!envioId) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const envio = await obtenerEnvioParaSandboxLocal(envioId);
  if (!envio) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos ese envío.');
  }

  const mpPaymentId = construirStubPaymentId({
    envioId: envio.id,
    estado: input.resultado,
    montoCentavos: envio.precioCentavos,
  });
  const xRequestId = crypto.randomUUID();
  const secret = getMpWebhookSecret();
  const firma = firmarWebhookMp({
    dataId: mpPaymentId,
    xRequestId,
    secret,
  });

  const origin = await resolveInternalOrigin();
  const response = await fetch(`${origin}/api/mercadopago`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-signature': firma.xSignature,
      'x-request-id': firma.xRequestId,
    },
    body: JSON.stringify({
      type: 'payment',
      action: 'payment.created',
      data: { id: mpPaymentId },
    }),
    cache: 'no-store',
  });

  if (!response.ok) {
    return err('MP_ERROR', 'No pudimos procesar la notificación de pago. Intentá otra vez.');
  }

  return ok({
    redirectTo: `/cliente/envios/${envio.id}?pago=retorno`,
  });
}
