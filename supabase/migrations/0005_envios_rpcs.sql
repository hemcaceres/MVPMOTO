-- 0005_envios_rpcs.sql
-- Funciones de cálculo de tarifa/franja crítica y RPCs security definer para cotización y creación de envíos.

create or replace function public.esta_en_franja_critica(
  p_franjas jsonb,
  p_momento timestamptz default now()
)
returns boolean
language plpgsql
immutable
as $$
declare
  v_local timestamp;
  v_dow integer;
  v_prev_dow integer;
  v_hora time;
  v_item jsonb;
  v_desde time;
  v_hasta time;
  v_hoy_match boolean;
  v_ayer_match boolean;
begin
  if p_franjas is null or jsonb_typeof(p_franjas) <> 'array' then
    return false;
  end if;

  v_local := coalesce(p_momento, now()) at time zone 'America/Argentina/Buenos_Aires';
  v_dow := extract(dow from v_local)::integer;
  v_prev_dow := (v_dow + 6) % 7;
  v_hora := date_trunc('minute', v_local)::time;

  for v_item in select value from jsonb_array_elements(p_franjas) loop
    v_desde := (v_item->>'desde')::time;
    v_hasta := (v_item->>'hasta')::time;

    select exists (
      select 1
      from jsonb_array_elements_text(coalesce(v_item->'dias', '[]'::jsonb)) d
      where d::integer = v_dow
    ) into v_hoy_match;

    if v_desde <= v_hasta then
      if v_hoy_match and v_hora >= v_desde and v_hora <= v_hasta then
        return true;
      end if;
    else
      -- Franja que cruza la medianoche (ej: 22:00 a 02:00)
      if v_hoy_match and v_hora >= v_desde then
        return true;
      end if;

      select exists (
        select 1
        from jsonb_array_elements_text(coalesce(v_item->'dias', '[]'::jsonb)) d
        where d::integer = v_prev_dow
      ) into v_ayer_match;

      if v_ayer_match and v_hora <= v_hasta then
        return true;
      end if;
    end if;
  end loop;

  return false;
end;
$$;

create or replace function public.calcular_precio(
  p_distancia_m integer,
  p_momento timestamptz default now()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.config%rowtype;
  v_precio_distancia bigint;
  v_precio_base bigint;
  v_en_franja boolean;
  v_recargo bigint;
  v_precio bigint;
  v_comision bigint;
  v_ganancia bigint;
  v_cargo_cancelacion bigint;
begin
  if p_distancia_m is null or p_distancia_m <= 0 then
    raise exception 'La distancia debe ser mayor a cero.'
      using errcode = '22023';
  end if;

  select * into v_cfg from public.config where id = 1;
  if not found then
    raise exception 'Configuración del sistema no encontrada.'
      using errcode = 'P0002';
  end if;

  v_precio_distancia := round((p_distancia_m::numeric / 1000.0) * v_cfg.tarifa_por_km_centavos)::bigint;
  v_precio_base := greatest(v_cfg.precio_minimo_centavos, v_precio_distancia);
  v_en_franja := public.esta_en_franja_critica(v_cfg.franjas_criticas, coalesce(p_momento, now()));
  v_recargo := case when v_en_franja then v_cfg.recargo_franja_centavos else 0 end;
  v_precio := v_precio_base + v_recargo;
  v_comision := round((v_precio_base::numeric * v_cfg.porcentaje_comision) / 100.0)::bigint;
  v_ganancia := (v_precio_base - v_comision) + v_recargo;
  v_cargo_cancelacion := least(v_cfg.cargo_cancelacion_centavos, v_precio_base);

  return jsonb_build_object(
    'precio_base_centavos', v_precio_base,
    'recargo_centavos', v_recargo,
    'precio_centavos', v_precio,
    'comision_centavos', v_comision,
    'ganancia_motociclista_centavos', v_ganancia,
    'cargo_cancelacion_centavos', v_cargo_cancelacion,
    'en_franja_critica', v_en_franja
  );
end;
$$;

create or replace function public.punto_en_zona_servicio(
  p_lat double precision,
  p_lng double precision
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.config%rowtype;
  v_punto extensions.geography(Point, 4326);
  v_en_zona boolean;
begin
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COORDENADAS_INVALIDAS', 'message', 'Las coordenadas no son válidas.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;
  v_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography;
  v_en_zona := extensions.ST_Covers(v_cfg.zona_servicio, v_punto);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object('en_zona', v_en_zona)
  );
end;
$$;

create or replace function public.actualizar_origen_comercio(
  p_direccion text,
  p_lat double precision,
  p_lng double precision
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_cfg public.config%rowtype;
  v_punto extensions.geography(Point, 4326);
  v_dir text := trim(coalesce(p_direccion, ''));
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para guardar tu origen.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'comercio' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los comercios pueden guardar un origen fijo.')
    );
  end if;

  if char_length(v_dir) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Escribí la dirección de origen.')
    );
  end if;

  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COORDENADAS_INVALIDAS', 'message', 'Las coordenadas del origen no son válidas.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;
  v_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography;

  if not extensions.ST_Covers(v_cfg.zona_servicio, v_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ORIGEN_FUERA_DE_ZONA', 'message', 'Por ahora llegamos solo dentro de Puerto Iguazú.')
    );
  end if;

  update public.comercios
  set direccion = v_dir,
      origen_punto = v_punto,
      actualizado_en = now()
  where perfil_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'direccion', v_dir,
      'lat', p_lat,
      'lng', p_lng
    )
  );
end;
$$;

create or replace function public.cotizar_envio(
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
  v_uid uuid := auth.uid();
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
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para cotizar un envío.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol not in ('comercio', 'particular') then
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
    v_uid,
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

create or replace function public._confirmar_envio_interno(
  p_envio_id uuid,
  p_actor_id uuid,
  p_actor_rol public.rol_usuario,
  p_estado_anterior public.estado_envio default null
)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_bytes bytea;
  v_val integer;
  v_pin text;
  v_pin_hash text;
begin
  -- Rejection sampling para PIN uniforme de 4 dígitos (0000..9999)
  loop
    v_bytes := extensions.gen_random_bytes(2);
    v_val := (get_byte(v_bytes, 0) * 256) + get_byte(v_bytes, 1);
    exit when v_val < 60000;
  end loop;

  v_pin := lpad((v_val % 10000)::text, 4, '0');
  v_pin_hash := extensions.crypt(v_pin, extensions.gen_salt('bf'));

  update public.envios
  set estado = 'buscando',
      buscando_desde = coalesce(buscando_desde, now()),
      actualizado_en = now()
  where id = p_envio_id;

  insert into public.envio_pines (envio_id, pin_visible, pin_hash, intentos_fallidos)
  values (p_envio_id, v_pin, v_pin_hash, 0);

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
  values (p_envio_id, p_estado_anterior, 'buscando', p_actor_id, p_actor_rol);

  return v_pin;
end;
$$;

create or replace function public.crear_envio(
  p_cotizacion_id uuid,
  p_descripcion_paquete text,
  p_destinatario_nombre text,
  p_destinatario_telefono text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_cfg public.config%rowtype;
  v_cot public.cotizaciones%rowtype;
  v_desc text := trim(coalesce(p_descripcion_paquete, ''));
  v_dest_nombre text := trim(coalesce(p_destinatario_nombre, ''));
  v_dest_tel text := trim(coalesce(p_destinatario_telefono, ''));
  v_nuevo_precio jsonb;
  v_envio_id uuid;
  v_pin text;
  v_ahora timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para pedir una moto.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol not in ('comercio', 'particular') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los clientes pueden crear envíos.')
    );
  end if;

  if v_rol = 'particular' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PAGO_NO_DISPONIBLE', 'message', 'El pago para particulares se habilita en la próxima etapa.')
    );
  end if;

  if char_length(v_desc) = 0 or char_length(v_dest_nombre) = 0 or char_length(v_dest_tel) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Completá qué enviás y los datos de quien recibe.')
    );
  end if;

  select * into v_cot
  from public.cotizaciones
  where id = p_cotizacion_id
    and cliente_id = v_uid
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COTIZACION_NO_ENCONTRADA', 'message', 'No encontramos la cotización. Volvé a calcular el envío.')
    );
  end if;

  if v_cot.consumida_en is not null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COTIZACION_YA_USADA', 'message', 'Esta cotización ya fue utilizada. Calculá un nuevo envío.')
    );
  end if;

  if v_cot.expira_en <= v_ahora then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COTIZACION_VENCIDA', 'message', 'La cotización venció. Actualizá el precio antes de pedir.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;

  if not extensions.ST_Covers(v_cfg.zona_servicio, v_cot.origen_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ORIGEN_FUERA_DE_ZONA', 'message', 'Por ahora llegamos solo dentro de Puerto Iguazú.')
    );
  end if;

  if not extensions.ST_Covers(v_cfg.zona_servicio, v_cot.destino_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DESTINO_FUERA_DE_ZONA', 'message', 'Por ahora llegamos solo dentro de Puerto Iguazú.')
    );
  end if;

  v_nuevo_precio := public.calcular_precio(v_cot.distancia_m, v_ahora);

  if (v_nuevo_precio->>'precio_centavos')::bigint <> v_cot.precio_centavos
     or (v_nuevo_precio->>'recargo_centavos')::bigint <> v_cot.recargo_centavos then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PRECIO_CAMBIO', 'message', 'El precio cambió. Revisalo antes de pedir.'),
      'data', v_nuevo_precio
    );
  end if;

  update public.cotizaciones
  set consumida_en = v_ahora
  where id = v_cot.id;

  insert into public.envios (
    cliente_id,
    tipo_cliente,
    estado,
    origen_direccion,
    origen_punto,
    destino_direccion,
    destino_punto,
    distancia_m,
    duracion_seg,
    ruta_geojson,
    descripcion_paquete,
    destinatario_nombre,
    destinatario_telefono,
    precio_base_centavos,
    recargo_centavos,
    precio_centavos,
    comision_centavos,
    ganancia_motociclista_centavos,
    cargo_cancelacion_centavos,
    en_franja_critica,
    buscando_desde
  )
  values (
    v_uid,
    v_rol,
    'buscando',
    v_cot.origen_direccion,
    v_cot.origen_punto,
    v_cot.destino_direccion,
    v_cot.destino_punto,
    v_cot.distancia_m,
    v_cot.duracion_seg,
    v_cot.ruta_geojson,
    v_desc,
    v_dest_nombre,
    v_dest_tel,
    v_cot.precio_base_centavos,
    v_cot.recargo_centavos,
    v_cot.precio_centavos,
    v_cot.comision_centavos,
    v_cot.ganancia_motociclista_centavos,
    v_cot.cargo_cancelacion_centavos,
    v_cot.en_franja_critica,
    v_ahora
  )
  returning id into v_envio_id;

  v_pin := public._confirmar_envio_interno(v_envio_id, v_uid, v_rol, null);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', v_envio_id,
      'estado', 'buscando',
      'pin_visible', v_pin,
      'precio_centavos', v_cot.precio_centavos,
      'recargo_centavos', v_cot.recargo_centavos,
      'en_franja_critica', v_cot.en_franja_critica,
      'buscando_desde', v_ahora
    )
  );
end;
$$;

-- Helpers de lectura para el módulo envios (queries.ts) con extracción de lat/lng
create or replace function public.obtener_origen_comercio()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  if v_uid is null then
    return null;
  end if;

  select
    c.nombre_comercio,
    c.direccion,
    case when c.origen_punto is not null then extensions.ST_Y(c.origen_punto::extensions.geometry) else null end as lat,
    case when c.origen_punto is not null then extensions.ST_X(c.origen_punto::extensions.geometry) else null end as lng
  into v_row
  from public.comercios c
  where c.perfil_id = v_uid;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'nombre_comercio', v_row.nombre_comercio,
    'direccion', v_row.direccion,
    'lat', v_row.lat,
    'lng', v_row.lng
  );
end;
$$;

create or replace function public.obtener_destinos_recientes_cliente(
  p_limite integer default 5
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(t), '[]'::jsonb)
  into v_items
  from (
    select distinct on (destino_direccion)
      destino_direccion as direccion,
      extensions.ST_Y(destino_punto::extensions.geometry) as lat,
      extensions.ST_X(destino_punto::extensions.geometry) as lng,
      creado_en
    from public.envios
    where cliente_id = v_uid
    order by destino_direccion, creado_en desc
    limit greatest(1, least(coalesce(p_limite, 5), 10))
  ) t;

  return v_items;
end;
$$;

create or replace function public.obtener_envio_cliente(
  p_envio_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  if v_uid is null or p_envio_id is null then
    return null;
  end if;

  select
    e.id,
    e.cliente_id,
    e.tipo_cliente,
    e.estado,
    e.origen_direccion,
    extensions.ST_Y(e.origen_punto::extensions.geometry) as origen_lat,
    extensions.ST_X(e.origen_punto::extensions.geometry) as origen_lng,
    e.destino_direccion,
    extensions.ST_Y(e.destino_punto::extensions.geometry) as destino_lat,
    extensions.ST_X(e.destino_punto::extensions.geometry) as destino_lng,
    e.distancia_m,
    e.duracion_seg,
    e.ruta_geojson,
    e.descripcion_paquete,
    e.destinatario_nombre,
    e.destinatario_telefono,
    e.precio_base_centavos,
    e.recargo_centavos,
    e.precio_centavos,
    e.en_franja_critica,
    e.buscando_desde,
    e.creado_en,
    ep.pin_visible
  into v_row
  from public.envios e
  left join public.envio_pines ep on ep.envio_id = e.id
  where e.id = p_envio_id
    and e.cliente_id = v_uid;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'tipo_cliente', v_row.tipo_cliente,
    'estado', v_row.estado,
    'origen_direccion', v_row.origen_direccion,
    'origen_lat', v_row.origen_lat,
    'origen_lng', v_row.origen_lng,
    'destino_direccion', v_row.destino_direccion,
    'destino_lat', v_row.destino_lat,
    'destino_lng', v_row.destino_lng,
    'distancia_m', v_row.distancia_m,
    'duracion_seg', v_row.duracion_seg,
    'ruta_geojson', v_row.ruta_geojson,
    'descripcion_paquete', v_row.descripcion_paquete,
    'destinatario_nombre', v_row.destinatario_nombre,
    'destinatario_telefono', v_row.destinatario_telefono,
    'precio_base_centavos', v_row.precio_base_centavos,
    'recargo_centavos', v_row.recargo_centavos,
    'precio_centavos', v_row.precio_centavos,
    'en_franja_critica', v_row.en_franja_critica,
    'buscando_desde', v_row.buscando_desde,
    'creado_en', v_row.creado_en,
    'pin_visible', v_row.pin_visible
  );
end;
$$;

-- Permisos de ejecución
revoke all on function public.esta_en_franja_critica(jsonb, timestamptz) from public;
revoke all on function public.calcular_precio(integer, timestamptz) from public;
revoke all on function public.punto_en_zona_servicio(double precision, double precision) from public;
revoke all on function public.actualizar_origen_comercio(text, double precision, double precision) from public;
revoke all on function public.cotizar_envio(text, double precision, double precision, text, double precision, double precision, integer, integer, jsonb) from public;
revoke all on function public._confirmar_envio_interno(uuid, uuid, public.rol_usuario, public.estado_envio) from public;
revoke all on function public.crear_envio(uuid, text, text, text) from public;
revoke all on function public.obtener_origen_comercio() from public;
revoke all on function public.obtener_destinos_recientes_cliente(integer) from public;
revoke all on function public.obtener_envio_cliente(uuid) from public;

grant execute on function public.esta_en_franja_critica(jsonb, timestamptz) to authenticated;
grant execute on function public.calcular_precio(integer, timestamptz) to authenticated;
grant execute on function public.punto_en_zona_servicio(double precision, double precision) to authenticated;
grant execute on function public.actualizar_origen_comercio(text, double precision, double precision) to authenticated;
grant execute on function public.cotizar_envio(text, double precision, double precision, text, double precision, double precision, integer, integer, jsonb) to authenticated;
grant execute on function public.crear_envio(uuid, text, text, text) to authenticated;
grant execute on function public.obtener_origen_comercio() to authenticated;
grant execute on function public.obtener_destinos_recientes_cliente(integer) to authenticated;
grant execute on function public.obtener_envio_cliente(uuid) to authenticated;
