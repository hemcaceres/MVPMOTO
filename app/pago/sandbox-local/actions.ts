'use server';

import crypto from 'node:crypto';
import {
  construirStubPaymentId,
  firmarWebhookMp,
  getMpWebhookSecret,
  isMpStubAllowed,
} from '@/integrations/mercadopago';
import { referenciaPagoCuentaCorriente } from '@/integrations/mercadopago/referencia';
import { err, ok, type Result } from '@/lib/result';
import { obtenerPagoCcParaSandboxLocal } from '@/modules/cuenta-corriente/queries';
import { obtenerEnvioParaSandboxLocal } from '@/modules/pagos/queries';
import { procesarWebhookMercadoPago } from '@/modules/pagos/webhook';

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

  const result = await procesarWebhookMercadoPago({
    xSignature: firma.xSignature,
    xRequestId: firma.xRequestId,
    rawBody: JSON.stringify({
      type: 'order',
      action: 'order.processed',
      data: { id: mpPaymentId },
    }),
  });

  if (!result.ok || result.status >= 400) {
    return err('MP_ERROR', 'No pudimos procesar la notificación de pago. Intentá otra vez.');
  }

  return ok({
    redirectTo: `/cliente/envios/${envio.id}?pago=retorno`,
  });
}

export async function simularPagoCcSandboxAction(input: {
  pagoCcId: string;
  resultado: 'approved' | 'rejected';
}): Promise<Result<{ redirectTo: string }>> {
  if (!isMpStubAllowed()) {
    return err('MP_STUB_BLOQUEADO', 'El simulador de pago no está habilitado.');
  }

  const pagoCcId = input.pagoCcId.trim();
  if (!pagoCcId) {
    return err('PAGO_NO_ENCONTRADO', 'No encontramos ese pago.');
  }

  const pagoCc = await obtenerPagoCcParaSandboxLocal(pagoCcId);
  if (!pagoCc) {
    return err('PAGO_NO_ENCONTRADO', 'No encontramos ese pago.');
  }

  const mpPaymentId = construirStubPaymentId({
    envioId: referenciaPagoCuentaCorriente(pagoCc.id),
    estado: input.resultado,
    montoCentavos: pagoCc.montoCentavos,
  });
  const xRequestId = crypto.randomUUID();
  const secret = getMpWebhookSecret();
  const firma = firmarWebhookMp({
    dataId: mpPaymentId,
    xRequestId,
    secret,
  });

  const result = await procesarWebhookMercadoPago({
    xSignature: firma.xSignature,
    xRequestId: firma.xRequestId,
    rawBody: JSON.stringify({
      type: 'order',
      action: 'order.processed',
      data: { id: mpPaymentId },
    }),
  });

  if (!result.ok || result.status >= 400) {
    return err('MP_ERROR', 'No pudimos procesar la notificación de pago. Intentá otra vez.');
  }

  return ok({
    redirectTo: `/cliente/gasto?pago=retorno&pagoCcId=${encodeURIComponent(pagoCc.id)}`,
  });
}
