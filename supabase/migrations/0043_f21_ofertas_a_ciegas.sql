-- 0043_f21_ofertas_a_ciegas.sql
-- F-21 — Ofertas a ciegas:
-- 1. public.obtener_ofertas_cercanas() devuelve EXCLUSIVAMENTE oferta_id, envio_id y vence_en.
-- 2. public.generar_ofertas(uuid) deja de incluir distancia_al_origen_m en el payload de push_oferta.
-- 3. public.obtener_envio_activo_motociclista() deja de devolver ganancia_motociclista_centavos,
--    recargo_centavos y en_franja_critica (entregar_envio sigue devolviéndolos al cerrar con PIN).
-- 4. public.cancelar_envio_motociclista(uuid, text) exige motivo obligatorio (MOTIVO_REQUERIDO).
-- 5. Revoca SELECT directo a public, anon y authenticated de envios.ganancia_motociclista_centavos,
--    envios.en_franja_critica (REV-F21-01) y de ofertas.distancia_al_origen_m /
--    ofertas.radio_aplicado_m (patrón 0015, 0036 y 0038).
--    Nota para futuras migraciones: al tener SELECT por columna en public.ofertas, cualquier
--    ADD COLUMN sobre public.ofertas requiere GRANT SELECT (<col>) TO authenticated si debe ser
--    legible por clientes.

-- 1. Permisos por columna en public.envios (ya tiene SELECT por columna desde 0015)
revoke select (
  ganancia_motociclista_centavos,
  en_franja_critica
) on table public.envios from public, anon, authenticated;

-- 2. Permisos por columna en public.ofertas (pasa a SELECT por columna sin distancia ni radio)
revoke select on table public.ofertas from public, anon, authenticated;

grant select (
  id,
  envio_id,
  motociclista_id,
  estado,
  creado_en,
  actualizado_en
) on table public.ofertas to authenticated;

-- 3. public.generar_ofertas(uuid): quitar distancia_al_origen_m del payload push_oferta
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

  with nuevas as (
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
    on conflict (envio_id, motociclista_id) do nothing
    returning id, envio_id, motociclista_id
  ),
  encoladas as (
    select public._encolar_tarea_saliente(
      'push_oferta',
      n.envio_id,
      n.motociclista_id,
      null,
      n.id,
      jsonb_build_object(
        'evento', 'nueva_oferta',
        'titulo', '¡Nueva oferta cerca tuyo!',
        'cuerpo', 'Tenés un envío disponible para aceptar.',
        'url', '/motociclista',
        'envio_id', n.envio_id,
        'oferta_id', n.id
      ),
      'push_oferta:' || n.id::text,
      3
    )
    from nuevas n
  )
  select count(*)::integer into v_insertadas from encoladas;

  return v_insertadas;
end;
$$;

revoke all on function public.generar_ofertas(uuid) from public, anon, authenticated;

-- 4. public.obtener_ofertas_cercanas(): sólo oferta_id, envio_id y vence_en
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
  if v_uid is null or not public.motociclista_elegible(v_uid) then
    return '[]'::jsonb;
  end if;

  perform public.generar_ofertas_para_motociclista(v_uid);

  select * into v_cfg from public.config where id = 1;

  select coalesce(jsonb_agg(t), '[]'::jsonb)
  into v_items
  from (
    select
      o.id as oferta_id,
      e.id as envio_id,
      e.buscando_desde + make_interval(mins => v_cfg.expiracion_buscando_minutos) as vence_en
    from public.ofertas o
    join public.envios e on e.id = o.envio_id
    where o.motociclista_id = v_uid
      and o.estado = 'pendiente'
      and public.motociclista_en_ciudad_del_envio(v_uid, e.id)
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

revoke all on function public.obtener_ofertas_cercanas() from public, anon;
grant execute on function public.obtener_ofertas_cercanas() to authenticated;

-- 5. public.obtener_envio_activo_motociclista(): sin ganancia ni Plus mientras está activo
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
  v_intentos integer;
  v_max_intentos integer;
  v_result jsonb;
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
    e.aceptado_en,
    e.retirado_en,
    pc.nombre as cliente_nombre,
    pc.telefono as cliente_telefono,
    co.nombre_comercio as comercio_nombre,
    e.destinatario_nombre,
    e.destinatario_telefono,
    coalesce(ep.intentos_fallidos, 0) as pin_intentos_fallidos,
    c.max_intentos_pin as pin_max_intentos
  into v_row
  from public.envios e
  join public.perfiles pc on pc.id = e.cliente_id
  left join public.comercios co on co.perfil_id = e.cliente_id
  left join public.envio_pines ep on ep.envio_id = e.id
  cross join public.config c
  where c.id = 1
    and e.motociclista_id = v_uid
    and e.estado in ('aceptado', 'retirado')
  order by e.aceptado_en desc nulls last
  limit 1;

  if not found then
    return null;
  end if;

  v_intentos := v_row.pin_intentos_fallidos;
  v_max_intentos := coalesce(v_row.pin_max_intentos, 5);

  v_result := jsonb_build_object(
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
    'aceptado_en', v_row.aceptado_en,
    'retirado_en', v_row.retirado_en,
    'cliente_nombre', v_row.cliente_nombre,
    'comercio_nombre', v_row.comercio_nombre,
    'cliente_telefono', v_row.cliente_telefono,
    'destinatario_nombre', v_row.destinatario_nombre,
    'pin_intentos_fallidos', v_intentos,
    'pin_max_intentos', v_max_intentos,
    'pin_intentos_restantes', greatest(0, v_max_intentos - v_intentos),
    'pin_bloqueado', v_intentos >= v_max_intentos
  );

  if v_row.estado = 'retirado' then
    v_result := v_result || jsonb_build_object('destinatario_telefono', v_row.destinatario_telefono);
  end if;

  return v_result;
end;
$$;

revoke all on function public.obtener_envio_activo_motociclista() from public, anon;
grant execute on function public.obtener_envio_activo_motociclista() to authenticated;

-- 6. public.cancelar_envio_motociclista(uuid, text): motivo obligatorio
create or replace function public.cancelar_envio_motociclista(
  p_envio_id uuid,
  p_motivo text default null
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
  v_envio public.envios%rowtype;
  v_ahora timestamptz := now();
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_ventana_inicio timestamptz;
  v_corte timestamptz;
  v_cancelaciones integer := 0;
  v_suspendido boolean := false;
  v_suspendido_hasta timestamptz := null;
  v_evento_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para cancelar el envío.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden usar esta acción.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  if v_motivo is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTIVO_REQUERIDO', 'message', 'Elegí un motivo antes de soltar el envío.')
    );
  end if;

  if length(v_motivo) > 220 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTIVO_DEMASIADO_LARGO', 'message', 'El motivo no puede superar los 220 caracteres.')
    );
  end if;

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

  if v_envio.motociclista_id is distinct from v_uid then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Este envío no está asignado a tu cuenta.')
    );
  end if;

  if v_envio.estado <> 'aceptado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Solo podés cancelar un envío antes de retirar el paquete.')
    );
  end if;

  update public.envios
  set estado = 'buscando',
      motociclista_id = null,
      aceptado_en = null,
      buscando_desde = v_ahora,
      actualizado_en = v_ahora
  where id = p_envio_id;

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
  values (p_envio_id, 'aceptado', 'buscando', v_uid, 'motociclista', v_motivo)
  returning id into v_evento_id;

  perform public._encolar_tarea_saliente(
    'push_cliente',
    p_envio_id,
    v_envio.cliente_id,
    null,
    null,
    jsonb_build_object(
      'evento', 'moto_cancelo',
      'titulo', 'Buscamos otra moto',
      'cuerpo', 'El motociclista canceló antes de retirar. Ya estamos buscando otro.',
      'url', '/cliente/envios/' || p_envio_id::text,
      'envio_id', p_envio_id
    ),
    'push_cliente:moto_cancelo:' || v_evento_id::text,
    5
  );

  update public.ofertas
  set estado = 'expirada',
      actualizado_en = v_ahora
  where envio_id = p_envio_id
    and motociclista_id = v_uid;

  delete from public.ofertas
  where envio_id = p_envio_id
    and motociclista_id <> v_uid
    and estado = 'tomada_por_otro';

  select * into v_cfg from public.config where id = 1;
  v_ventana_inicio := v_ahora - make_interval(days => v_cfg.suspension_ventana_dias);
  v_corte := greatest(
    v_ventana_inicio,
    coalesce(v_moto.ultima_suspension_fin, '-infinity'::timestamptz),
    coalesce(v_moto.suspendido_hasta, '-infinity'::timestamptz)
  );

  select count(*)::integer into v_cancelaciones
  from public.envio_eventos ev
  where ev.actor_id = v_uid
    and ev.estado_anterior = 'aceptado'
    and ev.estado_nuevo = 'buscando'
    and ev.actor_rol = 'motociclista'
    and ev.creado_en > v_corte;

  if v_cancelaciones >= v_cfg.suspension_umbral_cancelaciones then
    v_suspendido_hasta := v_ahora + make_interval(hours => v_cfg.suspension_duracion_horas);
    update public.motociclistas
    set suspendido_hasta = v_suspendido_hasta,
        ultima_suspension_fin = v_suspendido_hasta,
        disponible = false,
        actualizado_en = v_ahora
    where perfil_id = v_uid;
    v_suspendido := true;
  end if;

  perform public.generar_ofertas(p_envio_id);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', 'buscando',
      'buscando_desde', v_ahora,
      'suspendido', v_suspendido,
      'suspendido_hasta', v_suspendido_hasta,
      'cancelaciones_recientes', v_cancelaciones
    )
  );
end;
$$;

revoke all on function public.cancelar_envio_motociclista(uuid, text) from public, anon;
grant execute on function public.cancelar_envio_motociclista(uuid, text) to authenticated;
