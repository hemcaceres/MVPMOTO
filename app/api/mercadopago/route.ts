import { NextResponse } from 'next/server';
import { procesarWebhookMercadoPago } from '@/modules/pagos/webhook';

export async function POST(request: Request) {
  const url = new URL(request.url);
  const queryDataId = url.searchParams.get('data.id') ?? url.searchParams.get('id');
  const xSignature = request.headers.get('x-signature');
  const xRequestId = request.headers.get('x-request-id');
  const rawBody = await request.text();

  const result = await procesarWebhookMercadoPago({
    xSignature,
    xRequestId,
    rawBody,
    queryDataId,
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
