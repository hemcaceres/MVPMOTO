import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { formatearCsvPagos } from '@/modules/pagos-motociclista/validation';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 });
  }

  const { data: perfil } = await supabase
    .from('perfiles')
    .select('rol')
    .eq('id', user.id)
    .maybeSingle();

  if (!perfil || perfil.rol !== 'admin') {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 403 });
  }

  const desde = request.nextUrl.searchParams.get('desde')?.trim() ?? '';
  const hasta = request.nextUrl.searchParams.get('hasta')?.trim() ?? '';

  if (!DATE_RE.test(desde) || !DATE_RE.test(hasta) || hasta < desde) {
    return NextResponse.json(
      { error: 'Indicá parámetros desde y hasta con formato YYYY-MM-DD válidos.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc('admin_exportar_pagos_motociclistas', {
    p_desde: desde,
    p_hasta: hasta,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const root = data && typeof data === 'object' && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : null;
  if (!root || root.ok !== true) {
    const rpcErr =
      root?.error && typeof root.error === 'object' && !Array.isArray(root.error)
        ? (root.error as Record<string, unknown>)
        : null;
    return NextResponse.json(
      { error: typeof rpcErr?.message === 'string' ? rpcErr.message : 'Error al exportar pagos.' },
      { status: 400 }
    );
  }

  const payload =
    root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : {};
  const rawItems = Array.isArray(payload.items) ? payload.items : [];

  const rows = rawItems
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .map((item) => ({
      nombre: String(item.nombre ?? ''),
      titularNombre: String(item.titular_nombre ?? ''),
      destinoTipo: String(item.destino_tipo ?? ''),
      destinoValor: String(item.destino_valor ?? ''),
      cuilCuit: typeof item.cuil_cuit === 'string' ? item.cuil_cuit : null,
      montoCentavos: Number(item.monto_centavos ?? 0),
      estado: String(item.estado ?? ''),
      fecha: String(item.fecha ?? ''),
      referenciaOperacion:
        typeof item.referencia_operacion === 'string' ? item.referencia_operacion : null,
    }));

  const csv = formatearCsvPagos(rows);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="pagos-motociclistas-${desde}-a-${hasta}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
