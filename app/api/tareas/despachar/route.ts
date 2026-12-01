import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { despacharOutbox } from '@/modules/despacho';

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const expectedSecret = process.env.DISPATCH_SECRET?.trim();
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: { code: 'CONFIG_ERROR', message: 'DISPATCH_SECRET no configurado.' } },
      { status: 500 }
    );
  }

  const providedSecret = request.headers.get('x-dispatch-secret')?.trim();
  if (!providedSecret || !secretsMatch(providedSecret, expectedSecret)) {
    return NextResponse.json(
      { ok: false, error: { code: 'UNAUTHORIZED', message: 'Secreto de despacho inválido.' } },
      { status: 401 }
    );
  }

  try {
    const resumen = await despacharOutbox();
    return NextResponse.json({
      ok: true,
      data: resumen,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error al despachar outbox.';
    return NextResponse.json(
      { ok: false, error: { code: 'DISPATCH_ERROR', message } },
      { status: 500 }
    );
  }
}
