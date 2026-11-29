import { NextResponse } from 'next/server';
import { procesarWebhookMercadoPago } from '@/modules/pagos/webhook';

export async function POST(request: Request) {
  const xSignature = request.headers.get('x-signature');
  const xRequestId = request.headers.get('x-request-id');
  const rawBody = await request.text();

  const result = await procesarWebhookMercadoPago({
    xSignature,
    xRequestId,
    rawBody,
  });

  return NextResponse.json(
    {
      ok: result.ok,
      ignored: result.ignored ?? false,
      code: result.code,
      message: result.message,
      data: result.data,
    },
    { status: result.status }
  );
}
