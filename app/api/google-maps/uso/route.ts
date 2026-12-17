import { NextResponse } from 'next/server';
import { registrarUsoServicioGoogleMaps } from '@/lib/google-maps/uso';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { ok: false, error: { code: 'NO_AUTENTICADO', message: 'Tenés que ingresar para continuar.' } },
      { status: 401 }
    );
  }

  let body: { servicio?: unknown } = {};
  try {
    body = (await request.json()) as { servicio?: unknown };
  } catch {
    body = {};
  }

  const servicio = typeof body.servicio === 'string' ? body.servicio.trim() : 'maps_js';
  if (servicio !== 'maps_js') {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'SERVICIO_NO_PERMITIDO',
          message: 'Solo se puede registrar carga de mapa JS desde el navegador.',
        },
      },
      { status: 400 }
    );
  }

  const registro = await registrarUsoServicioGoogleMaps('maps_js', 1);
  if (!registro) {
    return NextResponse.json(
      { ok: false, error: { code: 'RPC_ERROR', message: 'No pudimos registrar el uso del mapa.' } },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    data: {
      mes: registro.mes,
      servicio: registro.servicio,
      usos: registro.usos,
      umbral: registro.umbral,
      enRespaldo: registro.enRespaldo,
    },
  });
}
