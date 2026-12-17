-- 0032_f15_google_maps.sql
-- F-15: Todo Google Maps en el piloto (DEC-25)
-- 1. Ajustes en public.config: usar_google_maps (default false) y respaldo_al_limite_gratis (default true).
-- 2. Tabla public.google_maps_uso_mensual + RPCs atómicas para contar uso, consultar estado y encolar push_admin al llegar a 9500.
-- 3. Columnas origen_place_id / destino_place_id en envios y cotizaciones; origen_place_id y origen_coords_actualizadas_at en comercios.
-- 4. Permitir null en origen_punto, destino_punto y ruta_geojson de envios y cotizaciones (borrado a los 30 días).
-- 5. Función public.limpiar_coordenadas_antiguas(integer) y job pg_cron diario.
-- 6. Actualización de RPCs (cotizar_envio, crear_envio, actualizar_origen_comercio, obtener_origen_comercio, obtener_destinos_recientes_cliente, admin_obtener_config, admin_actualizar_config).

-- 1. Configuración global de Google Maps
alter table public.config
  add column if not exists usar_google_maps boolean not null default false,
  add column if not exists respaldo_al_limite_gratis boolean not null default true;

-- 2. Ampliar tipo de tareas_salientes para avisos push a administradores
alter table public.tareas_salientes
  drop constraint if exists tareas_salientes_tipo_check;

alter table public.tareas_salientes
  add constraint tareas_salientes_tipo_check
  check (tipo in ('push_cliente', 'push_oferta', 'push_motociclista', 'push_admin', 'reembolso'));

-- 3. Tabla de uso mensual por servicio de Google Maps
create table if not exists public.google_maps_uso_mensual (
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  servicio text not null check (servicio in ('maps_js', 'autocomplete', 'place_details', 'routes')),
  usos integer not null default 0 check (usos >= 0),
  umbral integer not null default 9500 check (umbral > 0),
  aviso_enviado_at timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  primary key (mes, servicio)
);

alter table public.google_maps_uso_mensual enable row level security;
revoke all on table public.google_maps_uso_mensual from public, anon, authenticated;

create or replace function public._mes_calendario_actual()
returns text
language sql
stable
set search_path = public, extensions
as $$
  select to_char(timezone('America/Argentina/Buenos_Aires', now()), 'YYYY-MM');
$$;

-- Consulta estado de un servicio sin incrementar (solo service_role)
create or replace function public.consultar_servicio_google_maps(
  p_servicio text,
  p_mes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_mes text := coalesce(nullif(trim(p_mes), ''), public._mes_calendario_actual());
  v_cfg public.config%rowtype;
  v_usos integer := 0;
  v_umbral integer := 9500;
  v_aviso timestamptz := null;
  v_en_respaldo boolean;
  v_debe_usar_google boolean;
begin
  if p_servicio not in ('maps_js', 'autocomplete', 'place_details', 'routes') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SERVICIO_INVALIDO', 'message', 'Servicio de Google Maps inválido.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;

  select g.usos, g.umbral, g.aviso_enviado_at
  into v_usos, v_umbral, v_aviso
  from public.google_maps_uso_mensual g
  where g.mes = v_mes
    and g.servicio = p_servicio;

  v_usos := coalesce(v_usos, 0);
  v_umbral := coalesce(v_umbral, 9500);

  v_en_respaldo := (not coalesce(v_cfg.usar_google_maps, false))
    or (coalesce(v_cfg.respaldo_al_limite_gratis, true) and v_usos >= v_umbral);
  v_debe_usar_google := not v_en_respaldo;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'mes', v_mes,
      'servicio', p_servicio,
      'usos', v_usos,
      'umbral', v_umbral,
      'aviso_enviado_at', v_aviso,
      'usar_google_maps', coalesce(v_cfg.usar_google_maps, false),
      'respaldo_al_limite_gratis', coalesce(v_cfg.respaldo_al_limite_gratis, true),
      'en_respaldo', v_en_respaldo,
      'debe_usar_google', v_debe_usar_google
    )
  );
end;
$$;

revoke all on function public.consultar_servicio_google_maps(text, text) from public, anon, authenticated;
grant execute on function public.consultar_servicio_google_maps(text, text) to service_role;

-- Incremento atómico de uso mensual; al cruzar umbral marca aviso_enviado_at una única vez y encola push_admin
create or replace function public.registrar_uso_google_maps(
  p_servicio text,
  p_cantidad integer default 1,
  p_mes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_mes text := coalesce(nullif(trim(p_mes), ''), public._mes_calendario_actual());
  v_cantidad integer := greatest(1, coalesce(p_cantidad, 1));
  v_row public.google_maps_uso_mensual%rowtype;
  v_cfg public.config%rowtype;
  v_aviso_marcado timestamptz;
  v_debe_avisar boolean := false;
  v_en_respaldo boolean;
  v_admin_id uuid;
  v_etiqueta_servicio text;
  v_cuerpo_aviso text;
begin
  if p_servicio not in ('maps_js', 'autocomplete', 'place_details', 'routes') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SERVICIO_INVALIDO', 'message', 'Servicio de Google Maps inválido.')
    );
  end if;

  if v_mes !~ '^\d{4}-\d{2}$' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MES_INVALIDO', 'message', 'Formato de mes inválido (YYYY-MM).')
    );
  end if;

  insert into public.google_maps_uso_mensual (mes, servicio, usos)
  values (v_mes, p_servicio, v_cantidad)
  on conflict (mes, servicio) do update
    set usos = public.google_maps_uso_mensual.usos + excluded.usos,
        actualizado_en = now()
  returning * into v_row;

  if v_row.usos >= v_row.umbral and v_row.aviso_enviado_at is null then
    update public.google_maps_uso_mensual
    set aviso_enviado_at = now(),
        actualizado_en = now()
    where mes = v_mes
      and servicio = p_servicio
      and aviso_enviado_at is null
    returning aviso_enviado_at into v_aviso_marcado;

    if found then
      v_debe_avisar := true;
      v_row.aviso_enviado_at := v_aviso_marcado;
    end if;
  end if;

  select * into v_cfg from public.config where id = 1;
  v_en_respaldo := (not coalesce(v_cfg.usar_google_maps, false))
    or (coalesce(v_cfg.respaldo_al_limite_gratis, true) and v_row.usos >= v_row.umbral);

  if v_debe_avisar then
    v_etiqueta_servicio := case p_servicio
      when 'maps_js' then 'Mapas (Maps JavaScript)'
      when 'autocomplete' then 'Buscador (Autocomplete)'
      when 'place_details' then 'Detalle de lugar (Place Details)'
      when 'routes' then 'Rutas (Routes API)'
      else p_servicio
    end;

    v_cuerpo_aviso := case
      when coalesce(v_cfg.respaldo_al_limite_gratis, true) then
        format(
          'Se llegó al límite gratis de %s (%s/%s en %s). Pasó automáticamente a OpenStreetMap. Tenés que decidir si querés seguir así o habilitar el uso pago.',
          v_etiqueta_servicio, v_row.usos, v_row.umbral, v_mes
        )
      else
        format(
          'Se llegó al límite gratis de %s (%s/%s en %s). Google sigue activo en modo pago. Tenés que decidir si activás el respaldo automático.',
          v_etiqueta_servicio, v_row.usos, v_row.umbral, v_mes
        )
    end;

    for v_admin_id in
      select id from public.perfiles where rol = 'admin'
    loop
      perform public._encolar_tarea_saliente(
        'push_admin',
        null,
        v_admin_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'google_maps_limite',
          'titulo', 'motoEnvios — Límite gratis de Google Maps',
          'cuerpo', v_cuerpo_aviso,
          'url', '/admin/configuracion',
          'servicio', p_servicio,
          'mes', v_mes,
          'usos', v_row.usos,
          'umbral', v_row.umbral
        ),
        'push_admin:gmaps_limite:' || v_mes || ':' || p_servicio || ':' || v_admin_id::text,
        5
      );
    end loop;
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'mes', v_row.mes,
      'servicio', v_row.servicio,
      'usos', v_row.usos,
      'umbral', v_row.umbral,
      'aviso_enviado_at', v_row.aviso_enviado_at,
      'alcanzo_limite', v_row.usos >= v_row.umbral,
      'debe_avisar', v_debe_avisar,
      'usar_google_maps', coalesce(v_cfg.usar_google_maps, false),
      'respaldo_al_limite_gratis', coalesce(v_cfg.respaldo_al_limite_gratis, true),
      'en_respaldo', v_en_respaldo
    )
  );
end;
$$;

revoke all on function public.registrar_uso_google_maps(text, integer, text) from public, anon, authenticated;
grant execute on function public.registrar_uso_google_maps(text, integer, text) to service_role;

-- Emails de administradores para envío de avisos por Brevo (solo service_role)
create or replace function public.obtener_emails_admin()
returns table (perfil_id uuid, nombre text, email text)
language sql
stable
security definer
set search_path = public, auth, extensions
as $$
  select p.id as perfil_id, p.nombre, u.email::text as email
  from public.perfiles p
  join auth.users u on u.id = p.id
  where p.rol = 'admin'
    and u.email is not null
    and char_length(trim(u.email)) > 0;
$$;

revoke all on function public.obtener_emails_admin() from public, anon, authenticated;
grant execute on function public.obtener_emails_admin() to service_role;

-- Estado público (sin secretos) para usuarios autenticados (frontend mapa / buscador)
create or replace function public.obtener_estado_google_maps()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_mes text := public._mes_calendario_actual();
  v_cfg public.config%rowtype;
  v_maps_usos integer := 0;
  v_maps_umbral integer := 9500;
  v_maps_respaldo boolean;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para continuar.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;

  select g.usos, g.umbral
  into v_maps_usos, v_maps_umbral
  from public.google_maps_uso_mensual g
  where g.mes = v_mes
    and g.servicio = 'maps_js';

  v_maps_usos := coalesce(v_maps_usos, 0);
  v_maps_umbral := coalesce(v_maps_umbral, 9500);

  v_maps_respaldo := (not coalesce(v_cfg.usar_google_maps, false))
    or (coalesce(v_cfg.respaldo_al_limite_gratis, true) and v_maps_usos >= v_maps_umbral);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'mes', v_mes,
      'usar_google_maps', coalesce(v_cfg.usar_google_maps, false),
      'respaldo_al_limite_gratis', coalesce(v_cfg.respaldo_al_limite_gratis, true),
      'maps_js_usos', v_maps_usos,
      'maps_js_umbral', v_maps_umbral,
      'maps_js_en_respaldo', v_maps_respaldo
    )
  );
end;
$$;

revoke all on function public.obtener_estado_google_maps() from public, anon;
grant execute on function public.obtener_estado_google_maps() to authenticated;

-- Consulta de uso mensual para el panel de Administrador
create or replace function public.admin_obtener_uso_google_maps(
  p_mes text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_mes text := coalesce(nullif(trim(p_mes), ''), public._mes_calendario_actual());
  v_cfg public.config%rowtype;
  v_servicios jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para continuar.')
    );
  end if;

  if not public.es_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar el uso de Google Maps.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;

  select jsonb_agg(
    jsonb_build_object(
      'servicio', s.servicio,
      'usos', coalesce(g.usos, 0),
      'umbral', coalesce(g.umbral, 9500),
      'aviso_enviado_at', g.aviso_enviado_at,
      'en_respaldo', (not coalesce(v_cfg.usar_google_maps, false))
        or (coalesce(v_cfg.respaldo_al_limite_gratis, true) and coalesce(g.usos, 0) >= coalesce(g.umbral, 9500))
    )
    order by s.orden
  )
  into v_servicios
  from (
    values
      ('maps_js', 1),
      ('autocomplete', 2),
      ('place_details', 3),
      ('routes', 4)
  ) as s(servicio, orden)
  left join public.google_maps_uso_mensual g
    on g.mes = v_mes
   and g.servicio = s.servicio;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'mes', v_mes,
      'usar_google_maps', coalesce(v_cfg.usar_google_maps, false),
      'respaldo_al_limite_gratis', coalesce(v_cfg.respaldo_al_limite_gratis, true),
      'servicios', coalesce(v_servicios, '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function public.admin_obtener_uso_google_maps(text) from public, anon;
grant execute on function public.admin_obtener_uso_google_maps(text) to authenticated;

-- 4. Columnas place_id y nulabilidad de coordenadas/ruta en cotizaciones, envios y comercios
alter table public.cotizaciones
  alter column origen_punto drop not null,
  alter column destino_punto drop not null,
  alter column ruta_geojson drop not null,
  add column if not exists origen_place_id text,
  add column if not exists destino_place_id text;

alter table public.envios
  alter column origen_punto drop not null,
  alter column destino_punto drop not null,
  alter column ruta_geojson drop not null,
  add column if not exists origen_place_id text,
  add column if not exists destino_place_id text;

-- DEC-07 / 0015: public.envios tiene GRANT SELECT por columna para authenticated
grant select (origen_place_id, destino_place_id) on table public.envios to authenticated;

alter table public.comercios
  add column if not exists origen_place_id text,
  add column if not exists origen_coords_actualizadas_at timestamptz;

-- 5. Función y tarea diaria (pg_cron) de borrado de coordenadas/ruta > 30 días
create or replace function public.limpiar_coordenadas_antiguas(
  p_dias integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_dias integer := greatest(1, coalesce(p_dias, 30));
  v_corte timestamptz := now() - make_interval(days => v_dias);
  v_envios_limpiados integer := 0;
  v_cotizaciones_limpiadas integer := 0;
begin
  update public.envios
  set
    origen_punto = null,
    destino_punto = null,
    ruta_geojson = null
  where estado in ('entregado', 'no_entregado', 'cancelado')
    and coalesce(finalizado_en, actualizado_en, creado_en) < v_corte
    and (
      origen_punto is not null
      or destino_punto is not null
      or ruta_geojson is not null
    );

  get diagnostics v_envios_limpiados = row_count;

  update public.cotizaciones
  set
    origen_punto = null,
    destino_punto = null,
    ruta_geojson = null
  where expira_en < v_corte
    and (
      origen_punto is not null
      or destino_punto is not null
      or ruta_geojson is not null
    );

  get diagnostics v_cotizaciones_limpiadas = row_count;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'dias', v_dias,
      'corte', v_corte,
      'envios_limpiados', v_envios_limpiados,
      'cotizaciones_limpiadas', v_cotizaciones_limpiadas
    )
  );
end;
$$;

revoke all on function public.limpiar_coordenadas_antiguas(integer) from public, anon, authenticated;
grant execute on function public.limpiar_coordenadas_antiguas(integer) to service_role;

do $$
declare
  v_job_id bigint;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    select jobid into v_job_id
    from cron.job
    where jobname = 'limpiar_coordenadas_antiguas_diario';

    if v_job_id is not null then
      perform cron.unschedule(v_job_id);
    end if;

    perform cron.schedule(
      'limpiar_coordenadas_antiguas_diario',
      '0 3 * * *',
      'select public.limpiar_coordenadas_antiguas(30);'
    );
  end if;
end $$;

-- 6. Actualizar RPCs de envios y comercios para conservar place_id y origen_coords_actualizadas_at

drop function if exists public.actualizar_origen_comercio(text, double precision, double precision);

create or replace function public.actualizar_origen_comercio(
  p_direccion text,
  p_lat double precision,
  p_lng double precision,
  p_place_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_direccion text := trim(coalesce(p_direccion, ''));
  v_place_id text := nullif(trim(coalesce(p_place_id, '')), '');
  v_punto extensions.geography(Point, 4326);
  v_ahora timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para actualizar el origen.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol <> 'comercio' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los comercios pueden guardar un origen fijo.')
    );
  end if;

  if char_length(v_direccion) = 0 then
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

  v_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography;

  update public.comercios
  set
    direccion = v_direccion,
    origen_punto = v_punto,
    origen_place_id = v_place_id,
    origen_coords_actualizadas_at = v_ahora,
    actualizado_en = v_ahora
  where perfil_id = v_uid;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMERCIO_NO_ENCONTRADO', 'message', 'No encontramos los datos del comercio.')
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'direccion', v_direccion,
      'lat', p_lat,
      'lng', p_lng,
      'place_id', v_place_id,
      'coords_actualizadas_at', v_ahora
    )
  );
end;
$$;

revoke all on function public.actualizar_origen_comercio(text, double precision, double precision, text) from public, anon;
grant execute on function public.actualizar_origen_comercio(text, double precision, double precision, text) to authenticated;

create or replace function public.obtener_origen_comercio()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return null;
  end if;

  return (
    select jsonb_build_object(
      'nombre_comercio', c.nombre_comercio,
      'direccion', c.direccion,
      'lat', case when c.origen_punto is not null then extensions.ST_Y(c.origen_punto::extensions.geometry) else null end,
      'lng', case when c.origen_punto is not null then extensions.ST_X(c.origen_punto::extensions.geometry) else null end,
      'place_id', c.origen_place_id,
      'coords_actualizadas_at', c.origen_coords_actualizadas_at
    )
    from public.comercios c
    where c.perfil_id = v_uid
  );
end;
$$;

revoke all on function public.obtener_origen_comercio() from public, anon;
grant execute on function public.obtener_origen_comercio() to authenticated;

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
      destino_place_id as place_id,
      creado_en
    from public.envios
    where cliente_id = v_uid
      and estado <> 'pendiente_pago'
      and (destino_punto is not null or destino_place_id is not null)
    order by destino_direccion, creado_en desc
    limit greatest(1, least(coalesce(p_limite, 5), 10))
  ) t;

  return v_items;
end;
$$;

revoke all on function public.obtener_destinos_recientes_cliente(integer) from public, anon;
grant execute on function public.obtener_destinos_recientes_cliente(integer) to authenticated;

-- Actualizar cotizar_envio y crear_envio para guardar origen_place_id / destino_place_id
drop function if exists public.cotizar_envio(uuid, text, double precision, double precision, text, double precision, double precision, integer, integer, jsonb);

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
  p_ruta_geojson jsonb,
  p_origen_place_id text default null,
  p_destino_place_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rol public.rol_usuario;
  v_ciudad public.ciudades%rowtype;
  v_origen_dir text := trim(coalesce(p_origen_direccion, ''));
  v_destino_dir text := trim(coalesce(p_destino_direccion, ''));
  v_origen_place_id text := nullif(trim(coalesce(p_origen_place_id, '')), '');
  v_destino_place_id text := nullif(trim(coalesce(p_destino_place_id, '')), '');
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

  v_origen_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_origen_lng, p_origen_lat), 4326)::extensions.geography;
  v_destino_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_destino_lng, p_destino_lat), 4326)::extensions.geography;

  v_ciudad := public.ciudad_activa_de_punto(v_origen_punto);
  if v_ciudad.id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ORIGEN_FUERA_DE_ZONA', 'message', 'Todavía no llegamos a tu zona.')
    );
  end if;

  if not extensions.ST_Covers(v_ciudad.zona_servicio, v_destino_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DESTINO_FUERA_DE_ZONA', 'message', format('El destino tiene que estar dentro de %s. Por ahora no hacemos envíos entre ciudades.', v_ciudad.nombre))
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

  v_precio := public.calcular_precio_ciudad(v_ciudad.id, p_distancia_m, now());
  v_expira := now() + interval '10 minutes';

  insert into public.cotizaciones (
    ciudad_id,
    cliente_id,
    origen_direccion,
    origen_punto,
    origen_place_id,
    destino_direccion,
    destino_punto,
    destino_place_id,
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
    v_ciudad.id,
    p_cliente_id,
    v_origen_dir,
    v_origen_punto,
    v_origen_place_id,
    v_destino_dir,
    v_destino_punto,
    v_destino_place_id,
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
      'origen_place_id', v_origen_place_id,
      'destino_direccion', v_destino_dir,
      'destino_lat', p_destino_lat,
      'destino_lng', p_destino_lng,
      'destino_place_id', v_destino_place_id,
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

revoke all on function public.cotizar_envio(uuid, text, double precision, double precision, text, double precision, double precision, integer, integer, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.cotizar_envio(uuid, text, double precision, double precision, text, double precision, double precision, integer, integer, jsonb, text, text) to service_role;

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
  v_ciudad public.ciudades%rowtype;
  v_cot public.cotizaciones%rowtype;
  v_desc text := trim(coalesce(p_descripcion_paquete, ''));
  v_dest_nombre text := trim(coalesce(p_destinatario_nombre, ''));
  v_dest_tel text := trim(coalesce(p_destinatario_telefono, ''));
  v_nuevo_precio jsonb;
  v_envio_id uuid;
  v_pin text;
  v_ahora timestamptz := now();
  v_estado_inicial public.estado_envio;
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

  select * into v_ciudad from public.ciudades where id = v_cot.ciudad_id;

  if v_ciudad.id is null or not v_ciudad.activa
     or not extensions.ST_Covers(v_ciudad.zona_servicio, v_cot.origen_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ORIGEN_FUERA_DE_ZONA', 'message', 'Todavía no llegamos a tu zona.')
    );
  end if;

  if not extensions.ST_Covers(v_ciudad.zona_servicio, v_cot.destino_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DESTINO_FUERA_DE_ZONA', 'message', format('El destino tiene que estar dentro de %s. Por ahora no hacemos envíos entre ciudades.', v_ciudad.nombre))
    );
  end if;

  v_nuevo_precio := public.calcular_precio_ciudad(v_ciudad.id, v_cot.distancia_m, v_ahora);

  if (v_nuevo_precio->>'precio_centavos')::bigint <> v_cot.precio_centavos
     or (v_nuevo_precio->>'recargo_centavos')::bigint <> v_cot.recargo_centavos
     or (v_nuevo_precio->>'comision_centavos')::bigint <> v_cot.comision_centavos
     or (v_nuevo_precio->>'ganancia_motociclista_centavos')::bigint <> v_cot.ganancia_motociclista_centavos
     or (v_nuevo_precio->>'cargo_cancelacion_centavos')::bigint <> v_cot.cargo_cancelacion_centavos then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PRECIO_CAMBIO', 'message', 'El precio cambió. Revisalo antes de pedir.'),
      'data', v_nuevo_precio
    );
  end if;

  update public.cotizaciones
  set consumida_en = v_ahora
  where id = v_cot.id;

  v_estado_inicial := case when v_rol = 'particular' then 'pendiente_pago'::public.estado_envio else 'buscando'::public.estado_envio end;

  insert into public.envios (
    ciudad_id,
    cliente_id,
    tipo_cliente,
    estado,
    origen_direccion,
    origen_punto,
    origen_place_id,
    destino_direccion,
    destino_punto,
    destino_place_id,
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
    v_cot.ciudad_id,
    v_uid,
    v_rol,
    v_estado_inicial,
    v_cot.origen_direccion,
    v_cot.origen_punto,
    v_cot.origen_place_id,
    v_cot.destino_direccion,
    v_cot.destino_punto,
    v_cot.destino_place_id,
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
    case when v_estado_inicial = 'buscando' then v_ahora else null end
  )
  returning id into v_envio_id;

  v_pin := lpad(((floor(random() * 10000))::integer)::text, 4, '0');

  insert into public.envio_pines (envio_id, pin_hash, pin_visible)
  values (v_envio_id, extensions.crypt(v_pin, extensions.gen_salt('bf')), v_pin);

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
  values (
    v_envio_id,
    null,
    v_estado_inicial,
    v_uid,
    v_rol,
    case when v_estado_inicial = 'pendiente_pago' then 'Envío creado pendiente de pago' else 'Envío confirmado por comercio' end
  );

  if v_estado_inicial = 'buscando' then
    perform public.generar_ofertas(v_envio_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', v_envio_id,
      'estado', v_estado_inicial,
      'pin_visible', case when v_estado_inicial = 'buscando' then v_pin else null end,
      'precio_centavos', v_cot.precio_centavos,
      'recargo_centavos', v_cot.recargo_centavos,
      'en_franja_critica', v_cot.en_franja_critica,
      'buscando_desde', case when v_estado_inicial = 'buscando' then v_ahora else null end,
      'creado_en', v_ahora
    )
  );
end;
$$;

-- 7. Actualizar admin_obtener_config y admin_actualizar_config con flags de Google Maps
create or replace function public.admin_obtener_config()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_cfg public.config%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para continuar.')
    );
  end if;

  if not public.es_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar la configuración administrativa.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;
  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'CONFIG_NO_ENCONTRADA', 'message', 'No encontramos la configuración del sistema.')
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'radio_inicial_m', v_cfg.radio_inicial_m,
      'radio_paso_m', v_cfg.radio_paso_m,
      'radio_paso_minutos', v_cfg.radio_paso_minutos,
      'expiracion_buscando_minutos', v_cfg.expiracion_buscando_minutos,
      'expiracion_pendiente_pago_minutos', v_cfg.expiracion_pendiente_pago_minutos,
      'suspension_umbral_cancelaciones', v_cfg.suspension_umbral_cancelaciones,
      'suspension_ventana_dias', v_cfg.suspension_ventana_dias,
      'suspension_duracion_horas', v_cfg.suspension_duracion_horas,
      'max_intentos_pin', v_cfg.max_intentos_pin,
      'ubicacion_frescura_seg', v_cfg.ubicacion_frescura_seg,
      'usar_google_maps', coalesce(v_cfg.usar_google_maps, false),
      'respaldo_al_limite_gratis', coalesce(v_cfg.respaldo_al_limite_gratis, true),
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

drop function if exists public.admin_actualizar_config(integer, integer, integer, integer, integer, integer, integer, integer, integer, integer);

create or replace function public.admin_actualizar_config(
  p_radio_inicial_m integer,
  p_radio_paso_m integer,
  p_radio_paso_minutos integer,
  p_expiracion_buscando_minutos integer,
  p_expiracion_pendiente_pago_minutos integer,
  p_suspension_umbral_cancelaciones integer,
  p_suspension_ventana_dias integer,
  p_suspension_duracion_horas integer,
  p_max_intentos_pin integer,
  p_ubicacion_frescura_seg integer,
  p_usar_google_maps boolean default null,
  p_respaldo_al_limite_gratis boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_cfg public.config%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para continuar.')
    );
  end if;

  if not public.es_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede actualizar la configuración.')
    );
  end if;

  if p_radio_inicial_m is null or p_radio_inicial_m <= 0
     or p_radio_paso_m is null or p_radio_paso_m <= 0
     or p_radio_paso_minutos is null or p_radio_paso_minutos <= 0
     or p_expiracion_buscando_minutos is null or p_expiracion_buscando_minutos <= 0
     or p_expiracion_pendiente_pago_minutos is null or p_expiracion_pendiente_pago_minutos <= 0
     or p_suspension_umbral_cancelaciones is null or p_suspension_umbral_cancelaciones <= 0
     or p_suspension_ventana_dias is null or p_suspension_ventana_dias <= 0
     or p_suspension_duracion_horas is null or p_suspension_duracion_horas <= 0
     or p_max_intentos_pin is null or p_max_intentos_pin <= 0
     or p_ubicacion_frescura_seg is null or p_ubicacion_frescura_seg <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PARAMETROS_INVALIDOS', 'message', 'Todos los parámetros deben ser números mayores a cero.')
    );
  end if;

  update public.config
    set
      radio_inicial_m = p_radio_inicial_m,
      radio_paso_m = p_radio_paso_m,
      radio_paso_minutos = p_radio_paso_minutos,
      expiracion_buscando_minutos = p_expiracion_buscando_minutos,
      expiracion_pendiente_pago_minutos = p_expiracion_pendiente_pago_minutos,
      suspension_umbral_cancelaciones = p_suspension_umbral_cancelaciones,
      suspension_ventana_dias = p_suspension_ventana_dias,
      suspension_duracion_horas = p_suspension_duracion_horas,
      max_intentos_pin = p_max_intentos_pin,
      ubicacion_frescura_seg = p_ubicacion_frescura_seg,
      usar_google_maps = coalesce(p_usar_google_maps, usar_google_maps),
      respaldo_al_limite_gratis = coalesce(p_respaldo_al_limite_gratis, respaldo_al_limite_gratis)
    where id = 1
    returning * into v_cfg;

  perform public._registrar_admin_auditoria(
    v_uid,
    'actualizar_config',
    'config',
    null,
    'Actualización de reglas generales de configuración',
    jsonb_build_object(
      'radio_inicial_m', v_cfg.radio_inicial_m,
      'expiracion_buscando_minutos', v_cfg.expiracion_buscando_minutos,
      'max_intentos_pin', v_cfg.max_intentos_pin,
      'usar_google_maps', v_cfg.usar_google_maps,
      'respaldo_al_limite_gratis', v_cfg.respaldo_al_limite_gratis
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'usar_google_maps', v_cfg.usar_google_maps,
      'respaldo_al_limite_gratis', v_cfg.respaldo_al_limite_gratis,
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

revoke all on function public.admin_actualizar_config(integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, boolean, boolean) from public, anon;
grant execute on function public.admin_actualizar_config(integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, boolean, boolean) to authenticated;

-- RPC dedicada para alternar los flags de Google Maps desde el panel Admin
create or replace function public.admin_actualizar_google_maps_config(
  p_usar_google_maps boolean,
  p_respaldo_al_limite_gratis boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_cfg public.config%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para continuar.')
    );
  end if;

  if not public.es_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede actualizar la configuración.')
    );
  end if;

  if p_usar_google_maps is null or p_respaldo_al_limite_gratis is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PARAMETROS_INVALIDOS', 'message', 'Indicá ambos ajustes de Google Maps.')
    );
  end if;

  update public.config
  set
    usar_google_maps = p_usar_google_maps,
    respaldo_al_limite_gratis = p_respaldo_al_limite_gratis
  where id = 1
  returning * into v_cfg;

  perform public._registrar_admin_auditoria(
    v_uid,
    'actualizar_google_maps_config',
    'config',
    null,
    'Actualización de ajustes de Google Maps',
    jsonb_build_object(
      'usar_google_maps', v_cfg.usar_google_maps,
      'respaldo_al_limite_gratis', v_cfg.respaldo_al_limite_gratis
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'usar_google_maps', v_cfg.usar_google_maps,
      'respaldo_al_limite_gratis', v_cfg.respaldo_al_limite_gratis,
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

revoke all on function public.admin_actualizar_google_maps_config(boolean, boolean) from public, anon;
grant execute on function public.admin_actualizar_google_maps_config(boolean, boolean) to authenticated;
