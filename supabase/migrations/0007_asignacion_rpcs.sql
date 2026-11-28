-- 0007_asignacion_rpcs.sql
-- RPCs security definer para elegibilidad, radio dinámico, ofertas cercanas,
-- disponibilidad/ubicación viva, aceptación atómica, estado del motociclista y reflejo en cliente.

create or replace function public.motociclista_elegible(
  p_motociclista_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1
    from public.perfiles p
    join public.motociclistas m on m.perfil_id = p.id
    join public.motociclistas_privado mp on mp.perfil_id = m.perfil_id
    join public.ubicaciones u on u.motociclista_id = m.perfil_id
    cross join public.config c
    where c.id = 1
      and p.id = p_motociclista_id
      and p.rol = 'motociclista'
      and m.datos_privados_completos = true
      and m.suspendido_admin = false
      and (m.suspendido_hasta is null or m.suspendido_hasta <= now())
      and m.disponible = true
      and u.actualizado_en >= now() - make_interval(secs => c.ubicacion_frescura_seg)
      and not exists (
        select 1
        from public.envios e
        where e.motociclista_id = m.perfil_id
          and e.estado in ('aceptado', 'retirado')
      )
  );
$$;

create or replace function public.radio_busqueda_vigente_m(
  p_buscando_desde timestamptz,
  p_momento timestamptz default now()
)
returns integer
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    case
      when p_buscando_desde is null then c.radio_inicial_m
      else
        c.radio_inicial_m
        + greatest(
            0,
            floor(
              extract(epoch from (coalesce(p_momento, now()) - p_buscando_desde))
              / (c.radio_paso_minutos * 60.0)
            )::integer
          ) * c.radio_paso_m
    end
  from public.config c
  where c.id = 1;
$$;

create or replace function public.generar_ofertas(
  p_envio_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.config%rowtype;
  v_ahora timestamptz := now();
  v_insertadas integer := 0;
begin
  select * into v_cfg from public.config where id = 1;
  if not found then
    return 0;
  end if;

  -- Expirar ofertas pendientes de envíos vencidos o fuera de 'buscando'
  update public.ofertas o
  set estado = 'expirada',
      actualizado_en = v_ahora
  from public.envios e
  where o.envio_id = e.id
    and (p_envio_id is null or o.envio_id = p_envio_id)
    and o.estado = 'pendiente'
    and (
      e.estado <> 'buscando'
      or e.buscando_desde is null
      or v_ahora > e.buscando_desde + make_interval(mins => v_cfg.expiracion_buscando_minutos)
    );

  -- Insertar nuevas ofertas deduplicadas dentro del radio vigente
  insert into public.ofertas (
    envio_id,
    motociclista_id,
    estado,
    distancia_al_origen_m,
    radio_aplicado_m
  )
  select
    e.id,
    u.motociclista_id,
    'pendiente',
    round(extensions.ST_Distance(u.punto, e.origen_punto))::integer,
    public.radio_busqueda_vigente_m(e.buscando_desde, v_ahora)
  from public.envios e
  join public.ubicaciones u on true
  where (p_envio_id is null or e.id = p_envio_id)
    and e.estado = 'buscando'
    and e.buscando_desde is not null
    and v_ahora <= e.buscando_desde + make_interval(mins => v_cfg.expiracion_buscando_minutos)
    and public.motociclista_elegible(u.motociclista_id)
    and extensions.ST_DWithin(
      u.punto,
      e.origen_punto,
      public.radio_busqueda_vigente_m(e.buscando_desde, v_ahora)
    )
    and not exists (
      select 1
      from public.envio_eventos ev
      where ev.envio_id = e.id
        and ev.actor_id = u.motociclista_id
        and ev.estado_anterior = 'aceptado'
        and ev.estado_nuevo = 'buscando'
        and ev.actor_rol = 'motociclista'
    )
  on conflict (envio_id, motociclista_id) do nothing;

  get diagnostics v_insertadas = row_count;
  return v_insertadas;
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

  perform public.generar_ofertas(p_envio_id);

  return v_pin;
end;
$$;

create or replace function public.actualizar_disponibilidad_y_ubicacion(
  p_disponible boolean,
  p_lat double precision default null,
  p_lng double precision default null,
  p_rumbo smallint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_moto public.motociclistas%rowtype;
  v_cfg public.config%rowtype;
  v_punto extensions.geography(Point, 4326);
  v_en_zona boolean := false;
  v_ahora timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para cambiar tu disponibilidad.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden operar disponibilidad.')
    );
  end if;

  select * into v_moto from public.motociclistas where perfil_id = v_uid;
  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'No encontramos tu perfil de motociclista.')
    );
  end if;

  if coalesce(p_disponible, false) = false then
    update public.motociclistas
    set disponible = false,
        actualizado_en = v_ahora
    where perfil_id = v_uid;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'disponible', false,
        'datos_privados_completos', v_moto.datos_privados_completos,
        'suspendido_admin', v_moto.suspendido_admin,
        'suspendido_hasta', v_moto.suspendido_hasta,
        'en_zona', null
      )
    );
  end if;

  if not v_moto.datos_privados_completos
     or not exists (select 1 from public.motociclistas_privado where perfil_id = v_uid) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_PRIVADOS_INCOMPLETOS', 'message', 'Completá tus datos privados antes de conectarte.')
    );
  end if;

  if v_moto.suspendido_admin then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SUSPENDIDO_ADMIN', 'message', 'Tu cuenta está suspendida por administración.')
    );
  end if;

  if v_moto.suspendido_hasta is not null and v_moto.suspendido_hasta > v_ahora then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SUSPENDIDO_TEMPORAL', 'message', 'Tu cuenta está suspendida temporalmente.'),
      'data', jsonb_build_object('suspendido_hasta', v_moto.suspendido_hasta)
    );
  end if;

  if p_lat is null or p_lng is null
     or p_lat < -90 or p_lat > 90
     or p_lng < -180 or p_lng > 180
     or (p_rumbo is not null and (p_rumbo < 0 or p_rumbo > 360)) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COORDENADAS_INVALIDAS', 'message', 'No pudimos validar tu ubicación actual.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;
  v_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography;
  v_en_zona := extensions.ST_Covers(v_cfg.zona_servicio, v_punto);

  insert into public.ubicaciones (motociclista_id, punto, rumbo, actualizado_en)
  values (v_uid, v_punto, p_rumbo, v_ahora)
  on conflict (motociclista_id) do update
  set punto = excluded.punto,
      rumbo = excluded.rumbo,
      actualizado_en = v_ahora;

  update public.motociclistas
  set disponible = true,
      actualizado_en = v_ahora
  where perfil_id = v_uid;

  perform public.generar_ofertas(null);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'disponible', true,
      'datos_privados_completos', v_moto.datos_privados_completos,
      'suspendido_admin', v_moto.suspendido_admin,
      'suspendido_hasta', v_moto.suspendido_hasta,
      'lat', p_lat,
      'lng', p_lng,
      'en_zona', v_en_zona,
      'actualizado_en', v_ahora
    )
  );
end;
$$;

create or replace function public.reportar_ubicacion_motociclista(
  p_lat double precision,
  p_lng double precision,
  p_rumbo smallint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_moto public.motociclistas%rowtype;
  v_tiene_activo boolean;
  v_cfg public.config%rowtype;
  v_punto extensions.geography(Point, 4326);
  v_en_zona boolean := false;
  v_ahora timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para reportar ubicación.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden reportar ubicación.')
    );
  end if;

  select * into v_moto from public.motociclistas where perfil_id = v_uid;
  select exists (
    select 1
    from public.envios
    where motociclista_id = v_uid
      and estado in ('aceptado', 'retirado')
  ) into v_tiene_activo;

  if not found or (not v_moto.disponible and not v_tiene_activo) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_DISPONIBLE', 'message', 'Activá tu disponibilidad antes de reportar ubicación.')
    );
  end if;

  if p_lat is null or p_lng is null
     or p_lat < -90 or p_lat > 90
     or p_lng < -180 or p_lng > 180
     or (p_rumbo is not null and (p_rumbo < 0 or p_rumbo > 360)) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COORDENADAS_INVALIDAS', 'message', 'No pudimos validar tu ubicación actual.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;
  v_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography;
  v_en_zona := extensions.ST_Covers(v_cfg.zona_servicio, v_punto);

  insert into public.ubicaciones (motociclista_id, punto, rumbo, actualizado_en)
  values (v_uid, v_punto, p_rumbo, v_ahora)
  on conflict (motociclista_id) do update
  set punto = excluded.punto,
      rumbo = excluded.rumbo,
      actualizado_en = v_ahora;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'lat', p_lat,
      'lng', p_lng,
      'en_zona', v_en_zona,
      'actualizado_en', v_ahora
    )
  );
end;
$$;

create or replace function public.obtener_ofertas_cercanas()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_cfg public.config%rowtype;
  v_ahora timestamptz := now();
  v_items jsonb;
begin
  perform public.generar_ofertas(null);

  if v_uid is null or not public.motociclista_elegible(v_uid) then
    return '[]'::jsonb;
  end if;

  select * into v_cfg from public.config where id = 1;

  select coalesce(jsonb_agg(t), '[]'::jsonb)
  into v_items
  from (
    select
      o.id as oferta_id,
      e.id as envio_id,
      e.origen_direccion,
      extensions.ST_Y(e.origen_punto::extensions.geometry) as origen_lat,
      extensions.ST_X(e.origen_punto::extensions.geometry) as origen_lng,
      e.destino_direccion,
      extensions.ST_Y(e.destino_punto::extensions.geometry) as destino_lat,
      extensions.ST_X(e.destino_punto::extensions.geometry) as destino_lng,
      o.distancia_al_origen_m,
      e.distancia_m as distancia_envio_m,
      e.duracion_seg,
      e.ganancia_motociclista_centavos,
      e.recargo_centavos,
      e.en_franja_critica,
      e.descripcion_paquete,
      e.buscando_desde,
      public.radio_busqueda_vigente_m(e.buscando_desde, v_ahora) as radio_vigente_m
    from public.ofertas o
    join public.envios e on e.id = o.envio_id
    where o.motociclista_id = v_uid
      and o.estado = 'pendiente'
      and e.estado = 'buscando'
      and e.buscando_desde is not null
      and v_ahora <= e.buscando_desde + make_interval(mins => v_cfg.expiracion_buscando_minutos)
      and not exists (
        select 1
        from public.envio_eventos ev
        where ev.envio_id = e.id
          and ev.actor_id = v_uid
          and ev.estado_anterior = 'aceptado'
          and ev.estado_nuevo = 'buscando'
          and ev.actor_rol = 'motociclista'
      )
    order by o.creado_en asc
  ) t;

  return v_items;
end;
$$;

create or replace function public.pasar_oferta(
  p_envio_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_estado text;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para operar ofertas.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden pasar ofertas.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Falta el envío de la oferta.')
    );
  end if;

  update public.ofertas
  set estado = 'pasada',
      actualizado_en = now()
  where envio_id = p_envio_id
    and motociclista_id = v_uid
    and estado = 'pendiente'
  returning estado into v_estado;

  if not found then
    select estado into v_estado
    from public.ofertas
    where envio_id = p_envio_id
      and motociclista_id = v_uid;

    if not found then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'OFERTA_NO_ENCONTRADA', 'message', 'No encontramos esa oferta.')
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', v_estado
    )
  );
end;
$$;

create or replace function public.aceptar_envio(
  p_envio_id uuid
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
  v_moto public.motociclistas%rowtype;
  v_ubi public.ubicaciones%rowtype;
  v_envio public.envios%rowtype;
  v_ahora timestamptz := now();
  v_radio_vigente integer;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para aceptar un envío.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Falta el envío a aceptar.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden aceptar envíos.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;

  -- Lock 1: fila del motociclista para serializar aceptación por motociclista
  select * into v_moto
  from public.motociclistas
  where perfil_id = v_uid
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'No encontramos tu perfil de motociclista.')
    );
  end if;

  if not v_moto.datos_privados_completos
     or not exists (select 1 from public.motociclistas_privado where perfil_id = v_uid) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_PRIVADOS_INCOMPLETOS', 'message', 'Completá tus datos privados antes de aceptar envíos.')
    );
  end if;

  if v_moto.suspendido_admin then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SUSPENDIDO_ADMIN', 'message', 'Tu cuenta está suspendida por administración.')
    );
  end if;

  if v_moto.suspendido_hasta is not null and v_moto.suspendido_hasta > v_ahora then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SUSPENDIDO_TEMPORAL', 'message', 'Tu cuenta está suspendida temporalmente.'),
      'data', jsonb_build_object('suspendido_hasta', v_moto.suspendido_hasta)
    );
  end if;

  if not v_moto.disponible then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_DISPONIBLE', 'message', 'Activá tu disponibilidad para aceptar envíos.')
    );
  end if;

  if exists (
    select 1
    from public.envios
    where motociclista_id = v_uid
      and estado in ('aceptado', 'retirado')
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'YA_TIENE_ENVIO_ACTIVO', 'message', 'Ya tenés un envío en curso.')
    );
  end if;

  select * into v_ubi
  from public.ubicaciones
  where motociclista_id = v_uid;

  if not found or v_ubi.actualizado_en < v_ahora - make_interval(secs => v_cfg.ubicacion_frescura_seg) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'UBICACION_VENCIDA', 'message', 'Actualizá tu ubicación antes de aceptar el envío.')
    );
  end if;

  if not public.motociclista_elegible(v_uid) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ELEGIBLE', 'message', 'No estás habilitado para aceptar este envío.')
    );
  end if;

  -- Lock 2: fila del envío para serializar "primero que acepta gana"
  select * into v_envio
  from public.envios
  where id = p_envio_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  if v_envio.estado <> 'buscando' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_YA_TOMADO', 'message', 'Ya la tomó otro.')
    );
  end if;

  if v_envio.buscando_desde is null
     or v_ahora > v_envio.buscando_desde + make_interval(mins => v_cfg.expiracion_buscando_minutos) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_EXPIRADO', 'message', 'Esta oferta ya venció.')
    );
  end if;

  if exists (
    select 1
    from public.envio_eventos ev
    where ev.envio_id = p_envio_id
      and ev.actor_id = v_uid
      and ev.estado_anterior = 'aceptado'
      and ev.estado_nuevo = 'buscando'
      and ev.actor_rol = 'motociclista'
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ELEGIBLE', 'message', 'No podés volver a tomar un envío que cancelaste.')
    );
  end if;

  v_radio_vigente := public.radio_busqueda_vigente_m(v_envio.buscando_desde, v_ahora);
  if not extensions.ST_DWithin(v_ubi.punto, v_envio.origen_punto, v_radio_vigente) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'FUERA_DE_RADIO', 'message', 'El envío quedó fuera de tu radio actual.')
    );
  end if;

  begin
    update public.envios
    set estado = 'aceptado',
        motociclista_id = v_uid,
        aceptado_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_envio_id;
  exception
    when unique_violation then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'YA_TIENE_ENVIO_ACTIVO', 'message', 'Ya tenés un envío en curso.')
      );
  end;

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
  values (p_envio_id, 'buscando', 'aceptado', v_uid, 'motociclista');

  insert into public.ofertas (
    envio_id,
    motociclista_id,
    estado,
    distancia_al_origen_m,
    radio_aplicado_m
  )
  values (
    p_envio_id,
    v_uid,
    'aceptada',
    round(extensions.ST_Distance(v_ubi.punto, v_envio.origen_punto))::integer,
    v_radio_vigente
  )
  on conflict (envio_id, motociclista_id) do update
  set estado = 'aceptada',
      actualizado_en = v_ahora;

  update public.ofertas
  set estado = 'tomada_por_otro',
      actualizado_en = v_ahora
  where envio_id = p_envio_id
    and motociclista_id <> v_uid
    and estado = 'pendiente';

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', 'aceptado',
      'aceptado_en', v_ahora
    )
  );
end;
$$;

create or replace function public.obtener_estado_motociclista()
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
    m.perfil_id,
    p.nombre,
    m.disponible,
    m.datos_privados_completos,
    m.suspendido_admin,
    m.suspendido_hasta,
    case when u.punto is not null then extensions.ST_Y(u.punto::extensions.geometry) else null end as lat,
    case when u.punto is not null then extensions.ST_X(u.punto::extensions.geometry) else null end as lng,
    u.actualizado_en as ubicacion_actualizada_en,
    case when u.punto is not null then extensions.ST_Covers(c.zona_servicio, u.punto) else null end as en_zona,
    public.motociclista_elegible(m.perfil_id) as elegible
  into v_row
  from public.motociclistas m
  join public.perfiles p on p.id = m.perfil_id
  left join public.ubicaciones u on u.motociclista_id = m.perfil_id
  cross join public.config c
  where c.id = 1
    and m.perfil_id = v_uid
    and p.rol = 'motociclista';

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'perfil_id', v_row.perfil_id,
    'nombre', v_row.nombre,
    'disponible', v_row.disponible,
    'datos_privados_completos', v_row.datos_privados_completos,
    'suspendido_admin', v_row.suspendido_admin,
    'suspendido_hasta', v_row.suspendido_hasta,
    'lat', v_row.lat,
    'lng', v_row.lng,
    'ubicacion_actualizada_en', v_row.ubicacion_actualizada_en,
    'en_zona', v_row.en_zona,
    'elegible', v_row.elegible
  );
end;
$$;

create or replace function public.obtener_envio_activo_motociclista()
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
    e.id,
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
    e.ganancia_motociclista_centavos,
    e.recargo_centavos,
    e.en_franja_critica,
    e.aceptado_en,
    e.retirado_en,
    pc.nombre as cliente_nombre,
    e.destinatario_nombre
  into v_row
  from public.envios e
  join public.perfiles pc on pc.id = e.cliente_id
  where e.motociclista_id = v_uid
    and e.estado in ('aceptado', 'retirado')
  order by e.aceptado_en desc nulls last
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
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
    'ganancia_motociclista_centavos', v_row.ganancia_motociclista_centavos,
    'recargo_centavos', v_row.recargo_centavos,
    'en_franja_critica', v_row.en_franja_critica,
    'aceptado_en', v_row.aceptado_en,
    'retirado_en', v_row.retirado_en,
    'cliente_nombre', v_row.cliente_nombre,
    'destinatario_nombre', v_row.destinatario_nombre
  );
end;
$$;

-- Actualizar obtener_envio_cliente para devolver motociclista_nombre al Cliente dueño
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
    ep.pin_visible,
    case when e.motociclista_id is not null then pm.nombre else null end as motociclista_nombre
  into v_row
  from public.envios e
  left join public.envio_pines ep on ep.envio_id = e.id
  left join public.perfiles pm on pm.id = e.motociclista_id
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
    'pin_visible', v_row.pin_visible,
    'motociclista_nombre', v_row.motociclista_nombre
  );
end;
$$;

-- Permisos de ejecución (generar_ofertas y _confirmar_envio_interno sin GRANT a authenticated)
revoke all on function public.motociclista_elegible(uuid) from public;
revoke all on function public.radio_busqueda_vigente_m(timestamptz, timestamptz) from public;
revoke all on function public.generar_ofertas(uuid) from public;
revoke all on function public._confirmar_envio_interno(uuid, uuid, public.rol_usuario, public.estado_envio) from public;
revoke all on function public.actualizar_disponibilidad_y_ubicacion(boolean, double precision, double precision, smallint) from public;
revoke all on function public.reportar_ubicacion_motociclista(double precision, double precision, smallint) from public;
revoke all on function public.obtener_ofertas_cercanas() from public;
revoke all on function public.pasar_oferta(uuid) from public;
revoke all on function public.aceptar_envio(uuid) from public;
revoke all on function public.obtener_estado_motociclista() from public;
revoke all on function public.obtener_envio_activo_motociclista() from public;
revoke all on function public.obtener_envio_cliente(uuid) from public;

grant execute on function public.motociclista_elegible(uuid) to authenticated;
grant execute on function public.radio_busqueda_vigente_m(timestamptz, timestamptz) to authenticated;
grant execute on function public.actualizar_disponibilidad_y_ubicacion(boolean, double precision, double precision, smallint) to authenticated;
grant execute on function public.reportar_ubicacion_motociclista(double precision, double precision, smallint) to authenticated;
grant execute on function public.obtener_ofertas_cercanas() to authenticated;
grant execute on function public.pasar_oferta(uuid) to authenticated;
grant execute on function public.aceptar_envio(uuid) to authenticated;
grant execute on function public.obtener_estado_motociclista() to authenticated;
grant execute on function public.obtener_envio_activo_motociclista() to authenticated;
grant execute on function public.obtener_envio_cliente(uuid) to authenticated;

-- Job pg_cron idempotente cada 1 minuto
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'generar_ofertas_cada_minuto'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'generar_ofertas_cada_minuto',
    '* * * * *',
    $cron$select public.generar_ofertas(null);$cron$
  );
end;
$$;
