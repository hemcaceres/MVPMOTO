-- 0013_err_f02_02_cotizar_envio_server_only.sql
-- Remediación ERR-F02-02 (Issue #11 punto 1 / PR #15 hallazgo 1):
-- Restringe public.cotizar_envio exclusivamente a service_role (servidor)
-- para impedir que clientes authenticated/anon invoquen la RPC directamente
-- manipulando p_distancia_m.

drop function if exists public.cotizar_envio(
  text,
  double precision,
  double precision,
  text,
  double precision,
  double precision,
  integer,
  integer,
  jsonb
);

create or replace function public.cotizar_envio(
  p_cliente_id uuid,
  p_origen_direccion text,
  p_origen_lat double precision,
  p_origen_lng double precision,
  p_destino_direccion text,
  p_destino_lat double precision,
  p_destino_lng double precision,
  p_distancia_m integer,
  p_duracion_seg integer,
  p_ruta_geojson jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rol public.rol_usuario;
  v_cfg public.config%rowtype;
  v_origen_dir text := trim(coalesce(p_origen_direccion, ''));
  v_destino_dir text := trim(coalesce(p_destino_direccion, ''));
  v_origen_punto extensions.geography(Point, 4326);
  v_destino_punto extensions.geography(Point, 4326);
  v_dist_geodesica double precision;
  v_dist_min integer;
  v_precio jsonb;
  v_cot_id uuid;
  v_expira timestamptz;
begin
  if p_cliente_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para cotizar un envío.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = p_cliente_id;
  if v_rol is null or v_rol not in ('comercio', 'particular') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo comercios y particulares pueden cotizar envíos.')
    );
  end if;

  if char_length(v_origen_dir) = 0 or char_length(v_destino_dir) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Completá el origen y el destino del envío.')
    );
  end if;

  if p_origen_lat is null or p_origen_lng is null or p_destino_lat is null or p_destino_lng is null
     or p_origen_lat < -90 or p_origen_lat > 90 or p_origen_lng < -180 or p_origen_lng > 180
     or p_destino_lat < -90 or p_destino_lat > 90 or p_destino_lng < -180 or p_destino_lng > 180 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COORDENADAS_INVALIDAS', 'message', 'Las coordenadas indicadas no son válidas.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;
  v_origen_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_origen_lng, p_origen_lat), 4326)::extensions.geography;
  v_destino_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_destino_lng, p_destino_lat), 4326)::extensions.geography;

  if not extensions.ST_Covers(v_cfg.zona_servicio, v_origen_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ORIGEN_FUERA_DE_ZONA', 'message', 'Por ahora llegamos solo dentro de Puerto Iguazú.')
    );
  end if;

  if not extensions.ST_Covers(v_cfg.zona_servicio, v_destino_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DESTINO_FUERA_DE_ZONA', 'message', 'Por ahora llegamos solo dentro de Puerto Iguazú.')
    );
  end if;

  v_dist_geodesica := extensions.ST_Distance(v_origen_punto, v_destino_punto);
  v_dist_min := greatest(1, floor(v_dist_geodesica * 0.85)::integer);

  if p_distancia_m is null or p_distancia_m < v_dist_min or p_distancia_m > 100000 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DISTANCIA_INVALIDA', 'message', 'No pudimos validar la distancia de la ruta. Revisá los puntos en el mapa.')
    );
  end if;

  if p_duracion_seg is null or p_duracion_seg < 0 or p_ruta_geojson is null or jsonb_typeof(p_ruta_geojson) <> 'object' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'No pudimos calcular el recorrido. Intentá otra vez.')
    );
  end if;

  v_precio := public.calcular_precio(p_distancia_m, now());
  v_expira := now() + interval '10 minutes';

  insert into public.cotizaciones (
    cliente_id,
    origen_direccion,
    origen_punto,
    destino_direccion,
    destino_punto,
    distancia_m,
    duracion_seg,
    ruta_geojson,
    precio_base_centavos,
    recargo_centavos,
    precio_centavos,
    comision_centavos,
    ganancia_motociclista_centavos,
    cargo_cancelacion_centavos,
    en_franja_critica,
    expira_en
  )
  values (
    p_cliente_id,
    v_origen_dir,
    v_origen_punto,
    v_destino_dir,
    v_destino_punto,
    p_distancia_m,
    p_duracion_seg,
    p_ruta_geojson,
    (v_precio->>'precio_base_centavos')::bigint,
    (v_precio->>'recargo_centavos')::bigint,
    (v_precio->>'precio_centavos')::bigint,
    (v_precio->>'comision_centavos')::bigint,
    (v_precio->>'ganancia_motociclista_centavos')::bigint,
    (v_precio->>'cargo_cancelacion_centavos')::bigint,
    (v_precio->>'en_franja_critica')::boolean,
    v_expira
  )
  returning id into v_cot_id;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'cotizacion_id', v_cot_id,
      'origen_direccion', v_origen_dir,
      'origen_lat', p_origen_lat,
      'origen_lng', p_origen_lng,
      'destino_direccion', v_destino_dir,
      'destino_lat', p_destino_lat,
      'destino_lng', p_destino_lng,
      'distancia_m', p_distancia_m,
      'duracion_seg', p_duracion_seg,
      'ruta_geojson', p_ruta_geojson,
      'precio_base_centavos', (v_precio->>'precio_base_centavos')::bigint,
      'recargo_centavos', (v_precio->>'recargo_centavos')::bigint,
      'precio_centavos', (v_precio->>'precio_centavos')::bigint,
      'comision_centavos', (v_precio->>'comision_centavos')::bigint,
      'ganancia_motociclista_centavos', (v_precio->>'ganancia_motociclista_centavos')::bigint,
      'cargo_cancelacion_centavos', (v_precio->>'cargo_cancelacion_centavos')::bigint,
      'en_franja_critica', (v_precio->>'en_franja_critica')::boolean,
      'expira_en', v_expira
    )
  );
end;
$$;

revoke all on function public.cotizar_envio(
  uuid,
  text,
  double precision,
  double precision,
  text,
  double precision,
  double precision,
  integer,
  integer,
  jsonb
) from public, anon, authenticated;

revoke execute on function public.cotizar_envio(
  uuid,
  text,
  double precision,
  double precision,
  text,
  double precision,
  double precision,
  integer,
  integer,
  jsonb
) from public, anon, authenticated;

grant execute on function public.cotizar_envio(
  uuid,
  text,
  double precision,
  double precision,
  text,
  double precision,
  double precision,
  integer,
  integer,
  jsonb
) to service_role;
