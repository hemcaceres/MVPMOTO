import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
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

  const { data, error } = await supabase.rpc('obtener_estado_google_maps');
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: 'RPC_ERROR', message: 'No pudimos consultar el estado de Google Maps.' },
      },
      { status: 500 }
    );
  }

  const payload = data as { ok?: unknown; data?: Record<string, unknown>; error?: unknown };
  if (payload.ok !== true || !payload.data) {
    return NextResponse.json({ ok: false, error: payload.error }, { status: 400 });
  }

  const d = payload.data;
  const usarGoogleMaps = Boolean(d.usar_google_maps);
  const respaldoAlLimiteGratis = Boolean(d.respaldo_al_limite_gratis);
  const mapsJsEnRespaldo = Boolean(d.maps_js_en_respaldo);
  const browserKeyConfigured = Boolean((process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? '').trim());
  const usarGoogleEnMapa = usarGoogleMaps && !mapsJsEnRespaldo && browserKeyConfigured;

  return NextResponse.json({
    ok: true,
    data: {
      mes: String(d.mes ?? ''),
      usarGoogleMaps,
      respaldoAlLimiteGratis,
      mapsJsUsos: Number(d.maps_js_usos ?? 0),
      mapsJsUmbral: Number(d.maps_js_umbral ?? 9500),
      mapsJsEnRespaldo,
      browserKeyConfigured,
      usarGoogleEnMapa,
    },
  });
}
