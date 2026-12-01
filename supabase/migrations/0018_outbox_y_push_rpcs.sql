-- 0018_outbox_y_push_rpcs.sql
-- RPCs F-06:
-- 1. _encolar_tarea_saliente + integración transaccional en AD-1 y generar_ofertas (sin push en generar_ofertas_para_motociclista, sin tareas en expirar pendiente_pago, cero PIN/teléfonos en payload).
-- 2. Backfill idempotente de reembolsos pendientes previos.
-- 3. RPCs service_role-only de outbox, reconciliación de reembolsos, limpieza 404/410 y private.despacho_config.
-- 4. RPCs authenticated de suscripciones_push (anti-SSRF, reasignación de endpoint, sin exponer claves).
-- 5. Extensión de pg_cron generar_ofertas_cada_minuto con disparar_despachador_outbox().

create or replace function public._encolar_tarea_saliente(
  p_tipo text,
  p_envio_id uuid,
  p_destinatario_id uuid,
  p_reembolso_id uuid,
  p_oferta_id uuid,
  p_payload jsonb,
  p_clave_idempotencia text,
  p_max_intentos integer default 5
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_tarea_id uuid;
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
begin
  if trim(coalesce(p_clave_idempotencia, '')) = '' then
    return null;
  end if;

  if v_payload ?| array[
    'pin',
    'pin_visible',
    'telefono',
    'destinatario_telefono',
    'motociclista_telefono',
    'dni_numero',
    'cvu_cbu'
  ] then
    raise exception 'Payload de tarea saliente contiene claves sensibles prohibidas.'
      using errcode = '22023';
  end if;

  insert into public.tareas_salientes (
    tipo,
    envio_id,
    destinatario_id,
    reembolso_id,
    oferta_id,
    payload,
    clave_idempotencia,
    max_intentos
  )
  values (
    p_tipo,
    p_envio_id,
    p_destinatario_id,
    p_reembolso_id,
    p_oferta_id,
    v_payload,
    trim(p_clave_idempotencia),
    greatest(1, coalesce(p_max_intentos, 5))
  )
  on conflict (clave_idempotencia) do nothing
  returning id into v_tarea_id;

  return v_tarea_id;
end;
$$;

-- 1. Encolado en generar_ofertas(p_envio_id) -> push_oferta (max_intentos = 3)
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
    returning id, envio_id, motociclista_id, distancia_al_origen_m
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
        'oferta_id', n.id,
        'distancia_al_origen_m', n.distancia_al_origen_m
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

-- 2. _confirmar_envio_interno: encola push_cliente cuando viene de pendiente_pago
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
  v_cliente_id uuid;
begin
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
  where id = p_envio_id
  returning cliente_id into v_cliente_id;

  insert into public.envio_pines (envio_id, pin_visible, pin_hash, intentos_fallidos)
  values (p_envio_id, v_pin, v_pin_hash, 0);

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
  values (p_envio_id, p_estado_anterior, 'buscando', p_actor_id, p_actor_rol);

  if p_estado_anterior = 'pendiente_pago' and v_cliente_id is not null then
    perform public._encolar_tarea_saliente(
      'push_cliente',
      p_envio_id,
      v_cliente_id,
      null,
      null,
      jsonb_build_object(
        'evento', 'pago_confirmado',
        'titulo', '¡Pago acreditado!',
        'cuerpo', 'Ya estamos buscando una moto para tu envío.',
        'url', '/cliente/envios/' || p_envio_id::text,
        'envio_id', p_envio_id
      ),
      'push_cliente:confirmado:' || p_envio_id::text,
      5
    );
  end if;

  perform public.generar_ofertas(p_envio_id);

  return v_pin;
end;
$$;

-- 3. aceptar_envio: encola push_cliente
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
  v_evento_id uuid;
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

  if v_envio.estado = 'cancelado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_EXPIRADO', 'message', 'Esta oferta ya venció.')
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
  values (p_envio_id, 'buscando', 'aceptado', v_uid, 'motociclista')
  returning id into v_evento_id;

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

  perform public._encolar_tarea_saliente(
    'push_cliente',
    p_envio_id,
    v_envio.cliente_id,
    null,
    null,
    jsonb_build_object(
      'evento', 'envio_aceptado',
      'titulo', '¡Moto asignada!',
      'cuerpo', 'Un motociclista aceptó tu envío y va hacia el origen.',
      'url', '/cliente/envios/' || p_envio_id::text,
      'envio_id', p_envio_id
    ),
    'push_cliente:aceptado:' || v_evento_id::text,
    5
  );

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

-- 4. retirar_envio: encola push_cliente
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
  v_evento_id uuid;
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
  values (p_envio_id, 'aceptado', 'retirado', v_uid, 'motociclista')
  returning id into v_evento_id;

  perform public._encolar_tarea_saliente(
    'push_cliente',
    p_envio_id,
    v_envio.cliente_id,
    null,
    null,
    jsonb_build_object(
      'evento', 'envio_retirado',
      'titulo', 'Paquete retirado',
      'cuerpo', 'El motociclista ya retiró el paquete y va hacia destino.',
      'url', '/cliente/envios/' || p_envio_id::text,
      'envio_id', p_envio_id
    ),
    'push_cliente:retirado:' || v_evento_id::text,
    5
  );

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

-- 5. entregar_envio: encola push_cliente en PIN_BLOQUEADO y en entrega exitosa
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
  v_evento_id uuid;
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
      perform public._encolar_tarea_saliente(
        'push_cliente',
        p_envio_id,
        v_envio.cliente_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'pin_bloqueado',
          'titulo', 'PIN bloqueado en tu envío',
          'cuerpo', 'Se alcanzó el máximo de intentos de PIN. Revisá tu envío.',
          'url', '/cliente/envios/' || p_envio_id::text,
          'envio_id', p_envio_id
        ),
        'push_cliente:pin_bloqueado:' || p_envio_id::text,
        5
      );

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
  values (p_envio_id, 'retirado', 'entregado', v_uid, 'motociclista')
  returning id into v_evento_id;

  perform public._encolar_tarea_saliente(
    'push_cliente',
    p_envio_id,
    v_envio.cliente_id,
    null,
    null,
    jsonb_build_object(
      'evento', 'envio_entregado',
      'titulo', '¡Envío entregado!',
      'cuerpo', 'Tu envío fue entregado con éxito.',
      'url', '/cliente/envios/' || p_envio_id::text,
      'envio_id', p_envio_id
    ),
    'push_cliente:entregado:' || v_evento_id::text,
    5
  );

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

-- 6. no_entregar_envio: encola push_cliente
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
  v_evento_id uuid;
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
  values (p_envio_id, 'retirado', 'no_entregado', v_uid, 'motociclista', v_motivo)
  returning id into v_evento_id;

  perform public._encolar_tarea_saliente(
    'push_cliente',
    p_envio_id,
    v_envio.cliente_id,
    null,
    null,
    jsonb_build_object(
      'evento', 'envio_no_entregado',
      'titulo', 'Envío no entregado',
      'cuerpo', 'El motociclista no pudo entregar el paquete. Revisá el detalle.',
      'url', '/cliente/envios/' || p_envio_id::text,
      'envio_id', p_envio_id
    ),
    'push_cliente:no_entregado:' || v_evento_id::text,
    5
  );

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

-- 7. procesar_pago_mercadopago: encola reembolso al insertar en public.reembolsos
create or replace function public.procesar_pago_mercadopago(
  p_envio_id uuid,
  p_mp_payment_id text,
  p_mp_preference_id text,
  p_estado text,
  p_estado_detalle text,
  p_monto_centavos bigint,
  p_moneda text default 'ARS',
  p_payload_resumen jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_envio public.envios%rowtype;
  v_pago_existente public.pagos%rowtype;
  v_pago_id uuid;
  v_reembolso_id uuid;
  v_mp_payment_id text := trim(coalesce(p_mp_payment_id, ''));
  v_estado text := lower(trim(coalesce(p_estado, '')));
  v_moneda text := upper(trim(coalesce(p_moneda, 'ARS')));
  v_es_monto_divergente boolean := false;
  v_es_tardio boolean := false;
  v_es_duplicado boolean := false;
  v_ya_tuvo_aprobado boolean := false;
  v_resultado text;
  v_estado_final public.estado_envio;
  v_motivo_reembolso text;
begin
  if p_envio_id is null or char_length(v_mp_payment_id) = 0 or char_length(v_estado) = 0 or p_monto_centavos is null or p_monto_centavos <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Faltan datos válidos del pago.')
    );
  end if;

  select * into v_envio
  from public.envios
  where id = p_envio_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos el envío del pago.')
    );
  end if;

  select * into v_pago_existente
  from public.pagos
  where mp_payment_id = v_mp_payment_id
  for update;

  if found and (v_pago_existente.estado = v_estado or v_pago_existente.estado = 'approved') then
    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'pago_id', v_pago_existente.id,
        'idempotente', true,
        'estado_envio', v_envio.estado,
        'resultado', 'duplicado_idempotente',
        'reembolso_id', null
      )
    );
  end if;

  if v_estado <> 'approved' then
    if v_pago_existente.id is not null then
      update public.pagos
      set mp_preference_id = coalesce(nullif(p_mp_preference_id, ''), mp_preference_id),
          estado = v_estado,
          estado_detalle = p_estado_detalle,
          monto_centavos = p_monto_centavos,
          moneda = v_moneda,
          payload_resumen = coalesce(p_payload_resumen, payload_resumen),
          actualizado_en = now()
      where id = v_pago_existente.id
      returning id into v_pago_id;
    else
      insert into public.pagos (
        envio_id,
        mp_payment_id,
        mp_preference_id,
        estado,
        estado_detalle,
        monto_centavos,
        moneda,
        payload_resumen
      )
      values (
        p_envio_id,
        v_mp_payment_id,
        p_mp_preference_id,
        v_estado,
        p_estado_detalle,
        p_monto_centavos,
        v_moneda,
        p_payload_resumen
      )
      returning id into v_pago_id;
    end if;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'pago_id', v_pago_id,
        'idempotente', false,
        'estado_envio', v_envio.estado,
        'resultado', 'pago_no_aprobado',
        'reembolso_id', null
      )
    );
  end if;

  select exists (
    select 1
    from public.pagos
    where envio_id = p_envio_id
      and estado = 'approved'
      and es_monto_divergente = false
      and es_tardio = false
      and es_duplicado = false
      and (v_pago_existente.id is null or id <> v_pago_existente.id)
  ) into v_ya_tuvo_aprobado;

  v_es_monto_divergente := (p_monto_centavos <> v_envio.precio_centavos or v_moneda <> 'ARS');
  v_es_tardio := (v_envio.estado = 'cancelado');
  v_es_duplicado := (v_ya_tuvo_aprobado or v_envio.estado in ('buscando', 'aceptado', 'retirado', 'entregado', 'no_entregado'));

  if v_pago_existente.id is not null then
    update public.pagos
    set mp_preference_id = coalesce(nullif(p_mp_preference_id, ''), mp_preference_id),
        estado = v_estado,
        estado_detalle = p_estado_detalle,
        monto_centavos = p_monto_centavos,
        moneda = v_moneda,
        es_tardio = v_es_tardio,
        es_duplicado = v_es_duplicado,
        es_monto_divergente = v_es_monto_divergente,
        payload_resumen = coalesce(p_payload_resumen, payload_resumen),
        actualizado_en = now()
    where id = v_pago_existente.id
    returning id into v_pago_id;
  else
    insert into public.pagos (
      envio_id,
      mp_payment_id,
      mp_preference_id,
      estado,
      estado_detalle,
      monto_centavos,
      moneda,
      es_tardio,
      es_duplicado,
      es_monto_divergente,
      payload_resumen
    )
    values (
      p_envio_id,
      v_mp_payment_id,
      p_mp_preference_id,
      v_estado,
      p_estado_detalle,
      p_monto_centavos,
      v_moneda,
      v_es_tardio,
      v_es_duplicado,
      v_es_monto_divergente,
      p_payload_resumen
    )
    returning id into v_pago_id;
  end if;

  if v_es_monto_divergente then
    v_motivo_reembolso := 'monto_divergente';
    v_resultado := 'monto_divergente';
    v_estado_final := v_envio.estado;
  elsif v_es_tardio then
    v_motivo_reembolso := 'pago_tardio';
    v_resultado := 'pago_tardio';
    v_estado_final := v_envio.estado;
  elsif v_es_duplicado then
    v_motivo_reembolso := 'pago_duplicado';
    v_resultado := 'pago_duplicado';
    v_estado_final := v_envio.estado;
  else
    perform public._confirmar_envio_interno(p_envio_id, v_envio.cliente_id, v_envio.tipo_cliente, 'pendiente_pago');
    v_resultado := 'confirmado';
    v_estado_final := 'buscando';
  end if;

  if v_motivo_reembolso is not null then
    insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
    values (p_envio_id, v_pago_id, v_motivo_reembolso, p_monto_centavos, 'pendiente', 'reembolso:' || v_pago_id::text || ':' || v_motivo_reembolso)
    on conflict (pago_id, motivo) do nothing
    returning id into v_reembolso_id;

    if v_reembolso_id is not null then
      perform public._encolar_tarea_saliente(
        'reembolso',
        p_envio_id,
        null,
        v_reembolso_id,
        null,
        jsonb_build_object('reembolso_id', v_reembolso_id, 'envio_id', p_envio_id, 'motivo', v_motivo_reembolso),
        'reembolso:' || v_reembolso_id::text,
        8
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'pago_id', v_pago_id,
      'idempotente', false,
      'estado_envio', v_estado_final,
      'resultado', v_resultado,
      'reembolso_id', v_reembolso_id
    )
  );
end;
$$;

-- 8. expirar_envios: encola push_cliente y reembolso solo en buscando (nunca en pendiente_pago)
create or replace function public.expirar_envios()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.config%rowtype;
  v_ahora timestamptz := now();
  v_row public.envios%rowtype;
  v_pago public.pagos%rowtype;
  v_reembolso_id uuid;
  v_exp_buscando integer := 0;
  v_exp_pendiente integer := 0;
begin
  select * into v_cfg from public.config where id = 1;
  if not found then
    return jsonb_build_object('expirados_buscando', 0, 'expirados_pendiente_pago', 0);
  end if;

  for v_row in
    select *
    from public.envios
    where estado = 'buscando'
      and buscando_desde is not null
      and buscando_desde < v_ahora - make_interval(mins => v_cfg.expiracion_buscando_minutos)
    order by id asc
    for update
  loop
    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = v_row.id
      and estado = 'buscando';

    if found then
      insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
      values (v_row.id, 'buscando', 'cancelado', null, null, 'Expiración automática sin motociclista');

      update public.ofertas
      set estado = 'expirada',
          actualizado_en = v_ahora
      where envio_id = v_row.id
        and estado = 'pendiente';

      perform public._encolar_tarea_saliente(
        'push_cliente',
        v_row.id,
        v_row.cliente_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'envio_expirado',
          'titulo', 'No encontramos moto',
          'cuerpo',
            case
              when v_row.tipo_cliente = 'particular' then 'No encontramos moto para tu envío. Vamos a procesar tu devolución.'
              else 'No encontramos moto disponible para tu envío.'
            end,
          'url', '/cliente/envios/' || v_row.id::text,
          'envio_id', v_row.id
        ),
        'push_cliente:expirado:' || v_row.id::text,
        5
      );

      if v_row.tipo_cliente = 'particular' then
        select * into v_pago
        from public.pagos
        where envio_id = v_row.id
          and estado = 'approved'
          and es_tardio = false
          and es_duplicado = false
          and es_monto_divergente = false
        order by creado_en desc
        limit 1;

        if found then
          v_reembolso_id := null;
          insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
          values (
            v_row.id,
            v_pago.id,
            'expiracion',
            v_pago.monto_centavos,
            'pendiente',
            'reembolso:' || v_pago.id::text || ':expiracion'
          )
          on conflict (pago_id, motivo) do nothing
          returning id into v_reembolso_id;

          if v_reembolso_id is not null then
            perform public._encolar_tarea_saliente(
              'reembolso',
              v_row.id,
              null,
              v_reembolso_id,
              null,
              jsonb_build_object('reembolso_id', v_reembolso_id, 'envio_id', v_row.id, 'motivo', 'expiracion'),
              'reembolso:' || v_reembolso_id::text,
              8
            );
          end if;
        end if;
      end if;

      v_exp_buscando := v_exp_buscando + 1;
    end if;
  end loop;

  -- Expirar pendiente_pago sin encolar tareas salientes
  for v_row in
    select *
    from public.envios
    where estado = 'pendiente_pago'
      and creado_en < v_ahora - make_interval(mins => v_cfg.expiracion_pendiente_pago_minutos)
    order by id asc
    for update
  loop
    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = v_row.id
      and estado = 'pendiente_pago';

    if found then
      insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
      values (v_row.id, 'pendiente_pago', 'cancelado', null, null, 'Expiración automática de pago pendiente');

      v_exp_pendiente := v_exp_pendiente + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'expirados_buscando', v_exp_buscando,
    'expirados_pendiente_pago', v_exp_pendiente
  );
end;
$$;

-- 9. cancelar_envio_cliente: encola reembolso y push_motociclista (si estaba aceptado)
create or replace function public.cancelar_envio_cliente(
  p_envio_id uuid,
  p_aceptar_cargo boolean default false,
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
  v_pago public.pagos%rowtype;
  v_ahora timestamptz := now();
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_reembolso_encolado boolean := false;
  v_reembolso_monto bigint := 0;
  v_cargo_aplicado bigint := 0;
  v_reembolso_id uuid;
  v_evento_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para cancelar un envío.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol not in ('comercio', 'particular') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los clientes pueden cancelar sus envíos.')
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

  if v_envio.cliente_id is distinct from v_uid then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Este envío no pertenece a tu cuenta.')
    );
  end if;

  if v_envio.estado = 'pendiente_pago' then
    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, 'pendiente_pago', 'cancelado', v_uid, v_rol, v_motivo);

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'estado', 'cancelado',
        'cargo_aplicado_centavos', 0,
        'reembolso_encolado', false,
        'reembolso_monto_centavos', 0
      )
    );
  elsif v_envio.estado = 'buscando' then
    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, 'buscando', 'cancelado', v_uid, v_rol, v_motivo);

    update public.ofertas
    set estado = 'expirada',
        actualizado_en = v_ahora
    where envio_id = p_envio_id
      and estado = 'pendiente';

    if v_envio.tipo_cliente = 'particular' then
      select * into v_pago
      from public.pagos
      where envio_id = p_envio_id
        and estado = 'approved'
        and es_tardio = false
        and es_duplicado = false
        and es_monto_divergente = false
      order by creado_en desc
      limit 1;

      if found then
        v_reembolso_monto := v_pago.monto_centavos;
        insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
        values (
          p_envio_id,
          v_pago.id,
          'cancelacion_buscando',
          v_reembolso_monto,
          'pendiente',
          'reembolso:' || v_pago.id::text || ':cancelacion_buscando'
        )
        on conflict (pago_id, motivo) do nothing
        returning id into v_reembolso_id;

        if v_reembolso_id is not null then
          perform public._encolar_tarea_saliente(
            'reembolso',
            p_envio_id,
            null,
            v_reembolso_id,
            null,
            jsonb_build_object('reembolso_id', v_reembolso_id, 'envio_id', p_envio_id, 'motivo', 'cancelacion_buscando'),
            'reembolso:' || v_reembolso_id::text,
            8
          );
        end if;
        v_reembolso_encolado := true;
      end if;
    end if;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'estado', 'cancelado',
        'cargo_aplicado_centavos', 0,
        'reembolso_encolado', v_reembolso_encolado,
        'reembolso_monto_centavos', v_reembolso_monto
      )
    );
  elsif v_envio.estado = 'aceptado' then
    if not coalesce(p_aceptar_cargo, false) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'REQUIERE_CONFIRMACION_CARGO',
          'message', 'Si cancelás ahora, se aplica un cargo por cancelación.'
        ),
        'data', jsonb_build_object(
          'cargo_cancelacion_centavos', v_envio.cargo_cancelacion_centavos
        )
      );
    end if;

    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, 'aceptado', 'cancelado', v_uid, v_rol, v_motivo)
    returning id into v_evento_id;

    if v_envio.motociclista_id is not null then
      perform public._encolar_tarea_saliente(
        'push_motociclista',
        p_envio_id,
        v_envio.motociclista_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'envio_cancelado_cliente',
          'titulo', 'Envío cancelado',
          'cuerpo', 'El cliente canceló el envío que habías aceptado.',
          'url', '/motociclista',
          'envio_id', p_envio_id
        ),
        'push_motociclista:cancelado:' || v_evento_id::text,
        5
      );
    end if;

    v_cargo_aplicado := v_envio.cargo_cancelacion_centavos;

    if v_envio.tipo_cliente = 'particular' then
      select * into v_pago
      from public.pagos
      where envio_id = p_envio_id
        and estado = 'approved'
        and es_tardio = false
        and es_duplicado = false
        and es_monto_divergente = false
      order by creado_en desc
      limit 1;

      if found then
        v_reembolso_monto := greatest(0, v_pago.monto_centavos - v_cargo_aplicado);
        if v_reembolso_monto > 0 then
          insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
          values (
            p_envio_id,
            v_pago.id,
            'cancelacion_aceptado',
            v_reembolso_monto,
            'pendiente',
            'reembolso:' || v_pago.id::text || ':cancelacion_aceptado'
          )
          on conflict (pago_id, motivo) do nothing
          returning id into v_reembolso_id;

          if v_reembolso_id is not null then
            perform public._encolar_tarea_saliente(
              'reembolso',
              p_envio_id,
              null,
              v_reembolso_id,
              null,
              jsonb_build_object('reembolso_id', v_reembolso_id, 'envio_id', p_envio_id, 'motivo', 'cancelacion_aceptado'),
              'reembolso:' || v_reembolso_id::text,
              8
            );
          end if;
          v_reembolso_encolado := true;
        end if;
      end if;
    end if;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'estado', 'cancelado',
        'cargo_aplicado_centavos', v_cargo_aplicado,
        'reembolso_encolado', v_reembolso_encolado,
        'reembolso_monto_centavos', v_reembolso_monto
      )
    );
  else
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Ya no podés cancelar este envío.')
    );
  end if;
end;
$$;

-- 10. cancelar_envio_motociclista: encola push_cliente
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
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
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

-- 11. Backfill idempotente de reembolsos pendientes previos sin tarea en outbox
insert into public.tareas_salientes (
  tipo,
  envio_id,
  reembolso_id,
  payload,
  clave_idempotencia,
  max_intentos
)
select
  'reembolso',
  r.envio_id,
  r.id,
  jsonb_build_object('reembolso_id', r.id, 'envio_id', r.envio_id, 'motivo', r.motivo),
  'reembolso:' || r.id::text,
  8
from public.reembolsos r
where r.estado = 'pendiente'
on conflict (clave_idempotencia) do nothing;

-- 12. RPCs service_role-only de outbox y despacho
create or replace function public.tomar_tareas_salientes(
  p_limite integer default 20,
  p_lease_segundos integer default 120
)
returns setof public.tareas_salientes
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ahora timestamptz := now();
  v_limite integer := greatest(1, least(coalesce(p_limite, 20), 100));
  v_lease_seg integer := greatest(60, coalesce(p_lease_segundos, 120));
begin
  return query
  with elegibles as (
    select t.id
    from public.tareas_salientes t
    where (
      t.estado = 'pendiente'
      and t.disponible_en <= v_ahora
    ) or (
      t.estado = 'procesando'
      and t.bloqueada_hasta is not null
      and t.bloqueada_hasta <= v_ahora
    )
    order by
      case when t.tipo = 'reembolso' then 0 else 1 end asc,
      t.disponible_en asc,
      t.creado_en asc
    limit v_limite
    for update skip locked
  )
  update public.tareas_salientes t
  set estado = 'procesando',
      bloqueada_hasta = v_ahora + make_interval(secs => v_lease_seg),
      actualizado_en = v_ahora
  from elegibles e
  where t.id = e.id
  returning t.*;
end;
$$;

create or replace function public.completar_tarea_saliente(
  p_tarea_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ahora timestamptz := now();
begin
  update public.tareas_salientes
  set estado = 'hecha',
      procesada_en = v_ahora,
      bloqueada_hasta = null,
      ultimo_error = null,
      actualizado_en = v_ahora
  where id = p_tarea_id;

  return found;
end;
$$;

create or replace function public.fallar_tarea_saliente(
  p_tarea_id uuid,
  p_error text,
  p_reintentable boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.tareas_salientes%rowtype;
  v_ahora timestamptz := now();
  v_intentos integer;
  v_delay_seg integer;
  v_error text := left(coalesce(nullif(trim(p_error), ''), 'Error en despacho'), 500);
begin
  select * into v_row
  from public.tareas_salientes
  where id = p_tarea_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'estado', null);
  end if;

  v_intentos := v_row.intentos + 1;

  if not coalesce(p_reintentable, true) or v_intentos >= v_row.max_intentos then
    update public.tareas_salientes
    set estado = 'fallida',
        intentos = v_intentos,
        bloqueada_hasta = null,
        ultimo_error = v_error,
        procesada_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_tarea_id;

    return jsonb_build_object(
      'ok', true,
      'estado', 'fallida',
      'intentos', v_intentos,
      'disponible_en', null
    );
  end if;

  v_delay_seg := least(3600, (15 * power(2, v_intentos - 1))::integer);

  update public.tareas_salientes
  set estado = 'pendiente',
      intentos = v_intentos,
      bloqueada_hasta = null,
      disponible_en = v_ahora + make_interval(secs => v_delay_seg),
      ultimo_error = v_error,
      actualizado_en = v_ahora
  where id = p_tarea_id;

  return jsonb_build_object(
    'ok', true,
    'estado', 'pendiente',
    'intentos', v_intentos,
    'disponible_en', v_ahora + make_interval(secs => v_delay_seg)
  );
end;
$$;

create or replace function public.liberar_tareas_salientes(
  p_tarea_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_count integer := 0;
begin
  if p_tarea_ids is null or cardinality(p_tarea_ids) = 0 then
    return 0;
  end if;

  update public.tareas_salientes
  set estado = 'pendiente',
      bloqueada_hasta = null,
      disponible_en = now(),
      actualizado_en = now()
  where id = any(p_tarea_ids)
    and estado = 'procesando';

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.invalidar_suscripcion_push(
  p_suscripcion_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  delete from public.suscripciones_push
  where id = p_suscripcion_id;

  return found;
end;
$$;

create or replace function public.reconciliar_reembolso_despacho(
  p_reembolso_id uuid,
  p_tarea_id uuid,
  p_estado text,
  p_mp_refund_id text default null,
  p_error_detalle text default null,
  p_reintentable boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_reembolso public.reembolsos%rowtype;
  v_cliente_id uuid;
  v_ahora timestamptz := now();
  v_fallo_res jsonb;
  v_estado_tarea text;
  v_error text := left(coalesce(nullif(trim(p_error_detalle), ''), 'Error en reembolso'), 500);
begin
  if p_estado not in ('aprobado', 'rechazado', 'fallido', 'pendiente') then
    return jsonb_build_object('ok', false, 'error', 'ESTADO_INVALIDO');
  end if;

  select * into v_reembolso
  from public.reembolsos
  where id = p_reembolso_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'REEMBOLSO_NO_ENCONTRADO');
  end if;

  if v_reembolso.estado = 'aprobado' and p_estado <> 'aprobado' then
    perform public.completar_tarea_saliente(p_tarea_id);
    return jsonb_build_object(
      'ok', false,
      'error', 'REEMBOLSO_YA_APROBADO',
      'reembolso_estado', 'aprobado',
      'tarea_estado', 'hecha'
    );
  end if;

  if p_estado = 'aprobado' then
    update public.reembolsos
    set estado = 'aprobado',
        mp_refund_id = coalesce(nullif(trim(p_mp_refund_id), ''), mp_refund_id),
        error_detalle = null,
        intentos = intentos + 1,
        actualizado_en = v_ahora
    where id = p_reembolso_id;

    perform public.completar_tarea_saliente(p_tarea_id);

    select cliente_id into v_cliente_id
    from public.envios
    where id = v_reembolso.envio_id;

    if v_cliente_id is not null then
      perform public._encolar_tarea_saliente(
        'push_cliente',
        v_reembolso.envio_id,
        v_cliente_id,
        v_reembolso.id,
        null,
        jsonb_build_object(
          'evento', 'reembolso_aprobado',
          'titulo', 'Devolución aprobada',
          'cuerpo', 'Te devolvimos el importe de tu envío en Mercado Pago.',
          'url', '/cliente/envios/' || v_reembolso.envio_id::text,
          'envio_id', v_reembolso.envio_id,
          'reembolso_id', v_reembolso.id
        ),
        'push_cliente:reembolso_aprobado:' || v_reembolso.id::text,
        5
      );
    end if;

    return jsonb_build_object('ok', true, 'reembolso_estado', 'aprobado', 'tarea_estado', 'hecha');
  end if;

  if p_estado in ('rechazado', 'fallido') or not coalesce(p_reintentable, false) then
    update public.reembolsos
    set estado = case when p_estado = 'rechazado' then 'rechazado' else 'fallido' end,
        error_detalle = v_error,
        intentos = intentos + 1,
        actualizado_en = v_ahora
    where id = p_reembolso_id
      and estado <> 'aprobado';

    v_fallo_res := public.fallar_tarea_saliente(p_tarea_id, v_error, false);

    return jsonb_build_object(
      'ok', true,
      'reembolso_estado', case when p_estado = 'rechazado' then 'rechazado' else 'fallido' end,
      'tarea_estado', coalesce(v_fallo_res->>'estado', 'fallida')
    );
  end if;

  -- Error transitorio reintentable
  v_fallo_res := public.fallar_tarea_saliente(p_tarea_id, v_error, true);
  v_estado_tarea := coalesce(v_fallo_res->>'estado', 'pendiente');

  update public.reembolsos
  set estado = case when v_estado_tarea = 'fallida' then 'fallido' else 'pendiente' end,
      error_detalle = v_error,
      intentos = intentos + 1,
      actualizado_en = v_ahora
  where id = p_reembolso_id
    and estado <> 'aprobado';

  return jsonb_build_object(
    'ok', true,
    'reembolso_estado', case when v_estado_tarea = 'fallida' then 'fallido' else 'pendiente' end,
    'tarea_estado', v_estado_tarea
  );
end;
$$;

create or replace function public.configurar_despacho_interno(
  p_dispatch_url text,
  p_dispatch_secret text
)
returns boolean
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v_url text := trim(coalesce(p_dispatch_url, ''));
  v_secret text := trim(coalesce(p_dispatch_secret, ''));
begin
  if char_length(v_secret) = 0
     or (
       v_url !~ '^https://'
       and v_url !~* '^http://(127\.0\.0\.1|localhost|host\.docker\.internal|kong)(:[0-9]+)?(/|$)'
     ) then
    raise exception 'Configuración de despacho inválida.'
      using errcode = '22023';
  end if;

  insert into private.despacho_config (id, dispatch_url, dispatch_secret, actualizado_en)
  values (1, v_url, v_secret, now())
  on conflict (id) do update
  set dispatch_url = excluded.dispatch_url,
      dispatch_secret = excluded.dispatch_secret,
      actualizado_en = now();

  return true;
end;
$$;

-- 13. RPCs authenticated para suscripciones_push (sin exponer p256dh ni auth)
create or replace function public.registrar_suscripcion_push(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := trim(coalesce(p_endpoint, ''));
  v_p256dh text := trim(coalesce(p_p256dh, ''));
  v_auth text := trim(coalesce(p_auth, ''));
  v_ua text := nullif(left(trim(coalesce(p_user_agent, '')), 300), '');
  v_host text;
  v_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para activar avisos.')
    );
  end if;

  if v_endpoint !~ '^https://[^/@\s]+(/|$)' or char_length(v_p256dh) = 0 or char_length(v_auth) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SUSCRIPCION_INVALIDA', 'message', 'La suscripción push no es válida.')
    );
  end if;

  -- Defensa en profundidad en SQL; la barrera anti-SSRF autoritativa en live es
  -- validarEndpointWebPushLive (allowlist de hosts en integrations/webpush/client.ts).
  v_host := lower(substring(v_endpoint from '^https://([^/:]+)'));
  if v_host is null
     or v_host in ('localhost', '0.0.0.0', '[::1]', '::1')
     or v_host ~ '\.(local|internal|localhost)$'
     or v_host ~ '^127\.'
     or v_host ~ '^10\.'
     or v_host ~ '^192\.168\.'
     or v_host ~ '^169\.254\.'
     or v_host ~ '^172\.(1[6-9]|2[0-9]|3[0-1])\.' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENDPOINT_NO_PERMITIDO', 'message', 'El endpoint push no está permitido.')
    );
  end if;

  insert into public.suscripciones_push (
    perfil_id,
    endpoint,
    p256dh,
    auth,
    user_agent,
    activa,
    fallos_consecutivos,
    actualizado_en
  )
  values (
    v_uid,
    v_endpoint,
    v_p256dh,
    v_auth,
    v_ua,
    true,
    0,
    now()
  )
  on conflict (endpoint) do update
  set perfil_id = v_uid,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent,
      activa = true,
      fallos_consecutivos = 0,
      actualizado_en = now()
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_id,
      'activa', true
    )
  );
end;
$$;

create or replace function public.eliminar_suscripcion_push(
  p_endpoint text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := nullif(trim(coalesce(p_endpoint, '')), '');
  v_count integer := 0;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para desactivar avisos.')
    );
  end if;

  if v_endpoint is not null then
    delete from public.suscripciones_push
    where perfil_id = v_uid
      and endpoint = v_endpoint;
  else
    delete from public.suscripciones_push
    where perfil_id = v_uid;
  end if;

  get diagnostics v_count = row_count;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object('eliminadas', v_count)
  );
end;
$$;

create or replace function public.obtener_estado_push_usuario()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para consultar tus avisos.')
    );
  end if;

  select count(*)::integer into v_count
  from public.suscripciones_push
  where perfil_id = v_uid
    and activa = true;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'activa', v_count > 0,
      'cantidad_dispositivos', v_count
    )
  );
end;
$$;

-- 14. Disparo pg_cron -> pg_net para outbox (solo cuando hay trabajo pendiente o zombis)
create or replace function public.disparar_despachador_outbox()
returns boolean
language plpgsql
security definer
set search_path = public, private, net, extensions
as $$
declare
  v_ahora timestamptz := now();
  v_hay_trabajo boolean := false;
  v_cfg private.despacho_config%rowtype;
begin
  select exists (
    select 1
    from public.tareas_salientes t
    where (
      t.estado = 'pendiente'
      and t.disponible_en <= v_ahora
    ) or (
      t.estado = 'procesando'
      and t.bloqueada_hasta is not null
      and t.bloqueada_hasta <= v_ahora
    )
  ) into v_hay_trabajo;

  if not v_hay_trabajo then
    return false;
  end if;

  select * into v_cfg
  from private.despacho_config
  where id = 1;

  if not found then
    return false;
  end if;

  perform net.http_post(
    url := v_cfg.dispatch_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-dispatch-secret', v_cfg.dispatch_secret
    ),
    body := jsonb_build_object('source', 'pg_cron', 'triggered_at', v_ahora)
  );

  return true;
end;
$$;

-- Extensión del job pg_cron generar_ofertas_cada_minuto (AD-7)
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
    $cron$select public.expirar_envios(); select public.generar_ofertas(null); select public.disparar_despachador_outbox();$cron$
  );
end;
$$;

-- Permisos 0008 / 0014
revoke all on function public._encolar_tarea_saliente(text, uuid, uuid, uuid, uuid, jsonb, text, integer) from public, anon, authenticated;
revoke all on function public.generar_ofertas(uuid) from public, anon, authenticated;
revoke all on function public._confirmar_envio_interno(uuid, uuid, public.rol_usuario, public.estado_envio) from public, anon, authenticated;
revoke all on function public.procesar_pago_mercadopago(uuid, text, text, text, text, bigint, text, jsonb) from public, anon, authenticated;
revoke all on function public.expirar_envios() from public, anon, authenticated;
revoke all on function public.tomar_tareas_salientes(integer, integer) from public, anon, authenticated;
revoke all on function public.completar_tarea_saliente(uuid) from public, anon, authenticated;
revoke all on function public.fallar_tarea_saliente(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.liberar_tareas_salientes(uuid[]) from public, anon, authenticated;
revoke all on function public.invalidar_suscripcion_push(uuid) from public, anon, authenticated;
revoke all on function public.reconciliar_reembolso_despacho(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.configurar_despacho_interno(text, text) from public, anon, authenticated;
revoke all on function public.disparar_despachador_outbox() from public, anon, authenticated;

revoke all on function public.aceptar_envio(uuid) from public, anon;
grant execute on function public.aceptar_envio(uuid) to authenticated;

revoke all on function public.retirar_envio(uuid) from public, anon;
grant execute on function public.retirar_envio(uuid) to authenticated;

revoke all on function public.entregar_envio(uuid, text) from public, anon;
grant execute on function public.entregar_envio(uuid, text) to authenticated;

revoke all on function public.no_entregar_envio(uuid, text) from public, anon;
grant execute on function public.no_entregar_envio(uuid, text) to authenticated;

revoke all on function public.cancelar_envio_cliente(uuid, boolean, text) from public, anon;
grant execute on function public.cancelar_envio_cliente(uuid, boolean, text) to authenticated;

revoke all on function public.cancelar_envio_motociclista(uuid, text) from public, anon;
grant execute on function public.cancelar_envio_motociclista(uuid, text) to authenticated;

revoke all on function public.registrar_suscripcion_push(text, text, text, text) from public, anon;
grant execute on function public.registrar_suscripcion_push(text, text, text, text) to authenticated;

revoke all on function public.eliminar_suscripcion_push(text) from public, anon;
grant execute on function public.eliminar_suscripcion_push(text) to authenticated;

revoke all on function public.obtener_estado_push_usuario() from public, anon;
grant execute on function public.obtener_estado_push_usuario() to authenticated;
