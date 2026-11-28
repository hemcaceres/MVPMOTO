import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const expectedSecret = process.env.DISPATCH_SECRET;
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: { code: 'CONFIG_ERROR', message: 'DISPATCH_SECRET no configurado.' } },
      { status: 500 }
    );
  }

  const providedSecret = request.headers.get('x-dispatch-secret');
  if (!providedSecret || providedSecret !== expectedSecret) {
    return NextResponse.json(
      { ok: false, error: { code: 'UNAUTHORIZED', message: 'Secreto de despacho inválido.' } },
      { status: 401 }
    );
  }

  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    payload = null;
  }

  return NextResponse.json({
    ok: true,
    data: {
      service: 'dispatch-health',
      receivedAt: new Date().toISOString(),
      payload,
    },
  });
}
