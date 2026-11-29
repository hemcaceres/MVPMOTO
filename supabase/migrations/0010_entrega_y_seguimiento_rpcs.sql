-- 0010_entrega_y_seguimiento_rpcs.sql
-- RPCs security definer para retiro en origen, entrega con PIN (commit en fallo + bloqueo),
-- cierre no_entregado, seguimiento vivo del cliente, actualización de lecturas DEC-07,
-- fix defensivo de FOUND en reportar_ubicacion_motociclista y permisos siguiendo 0008.

create or replace function public.retirar_envio(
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
  v_envio public.envios%rowtype;
  v_ahora timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para retirar el paquete.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden retirar envíos.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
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
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Solo podés retirar un envío que esté aceptado.')
    );
  end if;

  update public.envios
  set estado = 'retirado',
      retirado_en = v_ahora,
      actualizado_en = v_ahora
  where id = p_envio_id
    and estado = 'aceptado';

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'No pudimos registrar el retiro del paquete.')
    );
  end if;

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
  values (p_envio_id, 'aceptado', 'retirado', v_uid, 'motociclista');

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', 'retirado',
      'retirado_en', v_ahora,
      'destinatario_telefono', v_envio.destinatario_telefono
    )
  );
end;
$$;

create or replace function public.entregar_envio(
  p_envio_id uuid,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_pin text := trim(coalesce(p_pin, ''));
  v_envio public.envios%rowtype;
  v_pin_row public.envio_pines%rowtype;
  v_max_intentos integer := 5;
  v_nuevos_intentos integer;
  v_restantes integer;
  v_ahora timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para entregar el envío.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden entregar envíos.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  if v_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PIN_FORMATO_INVALIDO', 'message', 'Ingresá los 4 dígitos del PIN.')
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

  if v_envio.estado <> 'retirado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Tenés que retirar el paquete antes de entregarlo.')
    );
  end if;

  select * into v_pin_row
  from public.envio_pines
  where envio_id = p_envio_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'No encontramos el PIN de este envío.')
    );
  end if;

  select coalesce(max_intentos_pin, 5) into v_max_intentos
  from public.config
  where id = 1;

  if v_pin_row.intentos_fallidos >= v_max_intentos then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PIN_BLOQUEADO', 'message', 'Llamá al cliente o marcá ''No pude entregar''.'),
      'data', jsonb_build_object(
        'intentos_fallidos', v_pin_row.intentos_fallidos,
        'intentos_restantes', 0,
        'max_intentos', v_max_intentos,
        'pin_bloqueado', true
      )
    );
  end if;

  if extensions.crypt(v_pin, v_pin_row.pin_hash) <> v_pin_row.pin_hash then
    v_nuevos_intentos := v_pin_row.intentos_fallidos + 1;
    v_restantes := greatest(0, v_max_intentos - v_nuevos_intentos);

    update public.envio_pines
    set intentos_fallidos = v_nuevos_intentos,
        actualizado_en = v_ahora
    where envio_id = p_envio_id;

    if v_nuevos_intentos >= v_max_intentos then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'PIN_BLOQUEADO', 'message', 'Llamá al cliente o marcá ''No pude entregar''.'),
        'data', jsonb_build_object(
          'intentos_fallidos', v_nuevos_intentos,
          'intentos_restantes', 0,
          'max_intentos', v_max_intentos,
          'pin_bloqueado', true
        )
      );
    end if;

    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'PIN_INCORRECTO',
        'message',
          case
            when v_restantes = 1 then 'PIN incorrecto. Te queda 1 intento.'
            else 'PIN incorrecto. Te quedan ' || v_restantes || ' intentos.'
          end
      ),
      'data', jsonb_build_object(
        'intentos_fallidos', v_nuevos_intentos,
        'intentos_restantes', v_restantes,
        'max_intentos', v_max_intentos,
        'pin_bloqueado', false
      )
    );
  end if;

  update public.envios
  set estado = 'entregado',
      finalizado_en = v_ahora,
      actualizado_en = v_ahora
  where id = p_envio_id
    and estado = 'retirado';

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'No pudimos confirmar la entrega.')
    );
  end if;

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
  values (p_envio_id, 'retirado', 'entregado', v_uid, 'motociclista');

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', 'entregado',
      'finalizado_en', v_ahora,
      'ganancia_motociclista_centavos', v_envio.ganancia_motociclista_centavos,
      'recargo_centavos', v_envio.recargo_centavos,
      'precio_centavos', v_envio.precio_centavos,
      'en_franja_critica', v_envio.en_franja_critica,
      'origen_direccion', v_envio.origen_direccion,
      'destino_direccion', v_envio.destino_direccion,
      'descripcion_paquete', v_envio.descripcion_paquete
    )
  );
end;
$$;

create or replace function public.no_entregar_envio(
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
  v_envio public.envios%rowtype;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_ahora timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para continuar.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden marcar un envío como no entregado.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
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

  if v_envio.estado <> 'retirado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Solo podés marcar como no entregado un envío retirado.')
    );
  end if;

  update public.envios
  set estado = 'no_entregado',
      finalizado_en = v_ahora,
      actualizado_en = v_ahora
  where id = p_envio_id
    and estado = 'retirado';

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'No pudimos registrar el cierre del envío.')
    );
  end if;

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
  values (p_envio_id, 'retirado', 'no_entregado', v_uid, 'motociclista', v_motivo);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', 'no_entregado',
      'finalizado_en', v_ahora,
      'origen_direccion', v_envio.origen_direccion,
      'origen_lat', extensions.ST_Y(v_envio.origen_punto::extensions.geometry),
      'origen_lng', extensions.ST_X(v_envio.origen_punto::extensions.geometry),
      'destino_direccion', v_envio.destino_direccion,
      'ganancia_motociclista_centavos', v_envio.ganancia_motociclista_centavos,
      'recargo_centavos', v_envio.recargo_centavos,
      'en_franja_critica', v_envio.en_franja_critica
    )
  );
end;
$$;

create or replace function public.obtener_seguimiento_vivo_cliente(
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
  v_activo boolean;
begin
  if v_uid is null or p_envio_id is null then
    return null;
  end if;

  select
    e.id,
    e.estado,
    e.motociclista_id,
    e.aceptado_en,
    e.retirado_en,
    e.finalizado_en,
    pm.nombre as motociclista_nombre,
    pm.telefono as motociclista_telefono,
    case when u.punto is not null then extensions.ST_Y(u.punto::extensions.geometry) else null end as motociclista_lat,
    case when u.punto is not null then extensions.ST_X(u.punto::extensions.geometry) else null end as motociclista_lng,
    u.rumbo as motociclista_rumbo,
    u.actualizado_en as motociclista_actualizado_en,
    coalesce(ep.intentos_fallidos >= c.max_intentos_pin, false) as pin_bloqueado
  into v_row
  from public.envios e
  left join public.perfiles pm on pm.id = e.motociclista_id
  left join public.ubicaciones u on u.motociclista_id = e.motociclista_id
  left join public.envio_pines ep on ep.envio_id = e.id
  cross join public.config c
  where c.id = 1
    and e.id = p_envio_id
    and e.cliente_id = v_uid;

  if not found then
    return null;
  end if;

  v_activo := v_row.estado in ('aceptado', 'retirado');

  return jsonb_build_object(
    'envio_id', v_row.id,
    'estado', v_row.estado,
    'motociclista_nombre', case when v_row.motociclista_id is not null then v_row.motociclista_nombre else null end,
    'aceptado_en', v_row.aceptado_en,
    'retirado_en', v_row.retirado_en,
    'finalizado_en', v_row.finalizado_en,
    'pin_bloqueado', v_row.pin_bloqueado,
    'motociclista_id', case when v_activo then v_row.motociclista_id else null end,
    'motociclista_telefono', case when v_activo then v_row.motociclista_telefono else null end,
    'motociclista_lat', case when v_activo then v_row.motociclista_lat else null end,
    'motociclista_lng', case when v_activo then v_row.motociclista_lng else null end,
    'motociclista_rumbo', case when v_activo then v_row.motociclista_rumbo else null end,
    'motociclista_actualizado_en', case when v_activo then v_row.motociclista_actualizado_en else null end
  );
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
  v_activo boolean;
begin
  if v_uid is null or p_envio_id is null then
    return null;
  end if;

  select
    e.id,
    e.cliente_id,
    e.tipo_cliente,
    e.estado,
    e.motociclista_id,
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
    e.aceptado_en,
    e.retirado_en,
    e.finalizado_en,
    e.creado_en,
    case when e.estado in ('entregado', 'no_entregado', 'cancelado') then null else ep.pin_visible end as pin_visible,
    coalesce(ep.intentos_fallidos >= c.max_intentos_pin, false) as pin_bloqueado,
    case when e.motociclista_id is not null then pm.nombre else null end as motociclista_nombre,
    pm.telefono as motociclista_telefono,
    case when u.punto is not null then extensions.ST_Y(u.punto::extensions.geometry) else null end as motociclista_lat,
    case when u.punto is not null then extensions.ST_X(u.punto::extensions.geometry) else null end as motociclista_lng,
    u.rumbo as motociclista_rumbo,
    u.actualizado_en as motociclista_actualizado_en
  into v_row
  from public.envios e
  left join public.envio_pines ep on ep.envio_id = e.id
  left join public.perfiles pm on pm.id = e.motociclista_id
  left join public.ubicaciones u on u.motociclista_id = e.motociclista_id
  cross join public.config c
  where c.id = 1
    and e.id = p_envio_id
    and e.cliente_id = v_uid;

  if not found then
    return null;
  end if;

  v_activo := v_row.estado in ('aceptado', 'retirado');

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
    'aceptado_en', v_row.aceptado_en,
    'retirado_en', v_row.retirado_en,
    'finalizado_en', v_row.finalizado_en,
    'creado_en', v_row.creado_en,
    'pin_visible', v_row.pin_visible,
    'pin_bloqueado', v_row.pin_bloqueado,
    'motociclista_nombre', v_row.motociclista_nombre,
    'motociclista_id', case when v_activo then v_row.motociclista_id else null end,
    'motociclista_telefono', case when v_activo then v_row.motociclista_telefono else null end,
    'motociclista_lat', case when v_activo then v_row.motociclista_lat else null end,
    'motociclista_lng', case when v_activo then v_row.motociclista_lng else null end,
    'motociclista_rumbo', case when v_activo then v_row.motociclista_rumbo else null end,
    'motociclista_actualizado_en', case when v_activo then v_row.motociclista_actualizado_en else null end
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
    e.ganancia_motociclista_centavos,
    e.recargo_centavos,
    e.en_franja_critica,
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
    'ganancia_motociclista_centavos', v_row.ganancia_motociclista_centavos,
    'recargo_centavos', v_row.recargo_centavos,
    'en_franja_critica', v_row.en_franja_critica,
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

  if v_moto.perfil_id is null or (not v_moto.disponible and not v_tiene_activo) then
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

-- Permisos de ejecución siguiendo 0008
revoke all on function public.retirar_envio(uuid) from public, anon;
grant execute on function public.retirar_envio(uuid) to authenticated;

revoke all on function public.entregar_envio(uuid, text) from public, anon;
grant execute on function public.entregar_envio(uuid, text) to authenticated;

revoke all on function public.no_entregar_envio(uuid, text) from public, anon;
grant execute on function public.no_entregar_envio(uuid, text) to authenticated;

revoke all on function public.obtener_seguimiento_vivo_cliente(uuid) from public, anon;
grant execute on function public.obtener_seguimiento_vivo_cliente(uuid) to authenticated;

revoke all on function public.obtener_envio_cliente(uuid) from public, anon;
grant execute on function public.obtener_envio_cliente(uuid) to authenticated;

revoke all on function public.obtener_envio_activo_motociclista() from public, anon;
grant execute on function public.obtener_envio_activo_motociclista() to authenticated;

revoke all on function public.reportar_ubicacion_motociclista(double precision, double precision, smallint) from public, anon;
grant execute on function public.reportar_ubicacion_motociclista(double precision, double precision, smallint) to authenticated;
