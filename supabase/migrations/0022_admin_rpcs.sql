-- 0022_admin_rpcs.sql
-- F-08 T-001 (RPCs administrativas SECURITY DEFINER + coherencia F-07 VER-F08-03):
-- Todas las RPCs admin validan auth.uid() IS NOT NULL AND public.es_admin(),
-- registran auditoría en public.admin_auditoria (sin PII en detalle),
-- y tienen REVOKE ALL FROM PUBLIC, anon / GRANT EXECUTE TO authenticated (0014).

-- Helper interno de auditoría (solo llamadas internas desde RPCs SECURITY DEFINER)
create or replace function public._registrar_admin_auditoria(
  p_admin_id uuid,
  p_accion text,
  p_entidad text,
  p_entidad_id uuid default null,
  p_motivo text default null,
  p_detalle jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  insert into public.admin_auditoria (
    admin_id,
    accion,
    entidad,
    entidad_id,
    motivo,
    detalle
  )
  values (
    p_admin_id,
    p_accion,
    p_entidad,
    p_entidad_id,
    nullif(trim(coalesce(p_motivo, '')), ''),
    coalesce(p_detalle, '{}'::jsonb)
  );
end;
$$;

revoke all on function public._registrar_admin_auditoria(uuid, text, text, uuid, text, jsonb) from public, anon, authenticated;

-- 1. Resumen operativo (/admin)
create or replace function public.admin_obtener_resumen_operativo()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_activos integer := 0;
  v_pendiente_pago integer := 0;
  v_buscando integer := 0;
  v_aceptado integer := 0;
  v_retirado integer := 0;
  v_no_entregado integer := 0;
  v_motos_disponibles integer := 0;
  v_motos_suspendidas integer := 0;
  v_reembolsos_fallidos integer := 0;
  v_tareas_fallidas integer := 0;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar el resumen operativo.')
    );
  end if;

  select
    count(*) filter (where estado in ('buscando', 'aceptado', 'retirado'))::integer,
    count(*) filter (where estado = 'pendiente_pago')::integer,
    count(*) filter (where estado = 'buscando')::integer,
    count(*) filter (where estado = 'aceptado')::integer,
    count(*) filter (where estado = 'retirado')::integer,
    count(*) filter (where estado = 'no_entregado')::integer
  into
    v_activos,
    v_pendiente_pago,
    v_buscando,
    v_aceptado,
    v_retirado,
    v_no_entregado
  from public.envios;

  select
    count(*) filter (
      where disponible = true
        and datos_privados_completos = true
        and suspendido_admin = false
        and (suspendido_hasta is null or suspendido_hasta <= now())
    )::integer,
    count(*) filter (
      where suspendido_admin = true
        or (suspendido_hasta is not null and suspendido_hasta > now())
    )::integer
  into
    v_motos_disponibles,
    v_motos_suspendidas
  from public.motociclistas;

  select count(*)::integer into v_reembolsos_fallidos
  from public.reembolsos
  where estado = 'fallido';

  select count(*)::integer into v_tareas_fallidas
  from public.tareas_salientes
  where estado = 'fallida';

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envios_activos', v_activos,
      'envios_pendiente_pago', v_pendiente_pago,
      'envios_buscando', v_buscando,
      'envios_aceptado', v_aceptado,
      'envios_retirado', v_retirado,
      'envios_no_entregado', v_no_entregado,
      'motociclistas_disponibles', v_motos_disponibles,
      'motociclistas_suspendidos', v_motos_suspendidas,
      'reembolsos_fallidos', v_reembolsos_fallidos,
      'tareas_salientes_fallidas', v_tareas_fallidas
    )
  );
end;
$$;

revoke all on function public.admin_obtener_resumen_operativo() from public, anon;
grant execute on function public.admin_obtener_resumen_operativo() to authenticated;

-- 2. Listado operativo de envíos (sin teléfonos masivos)
create or replace function public.admin_listar_envios(
  p_estado public.estado_envio default null,
  p_busqueda text default null,
  p_solo_incidencias boolean default false,
  p_limite integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_busqueda text := nullif(trim(coalesce(p_busqueda, '')), '');
  v_max_pin integer := 5;
  v_total bigint := 0;
  v_items jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede listar los envíos.')
    );
  end if;

  select max_intentos_pin into v_max_pin from public.config where id = 1;
  v_max_pin := coalesce(v_max_pin, 5);

  with base as (
    select
      e.id,
      e.estado,
      e.tipo_cliente,
      e.cliente_id,
      pc.nombre as cliente_nombre,
      co.nombre_comercio as comercio_nombre,
      e.motociclista_id,
      pm.nombre as motociclista_nombre,
      e.origen_direccion,
      e.destino_direccion,
      e.destinatario_nombre,
      e.descripcion_paquete,
      e.precio_centavos,
      e.cargo_cancelacion_centavos,
      e.en_franja_critica,
      e.buscando_desde,
      e.aceptado_en,
      e.retirado_en,
      e.finalizado_en,
      e.creado_en,
      (coalesce(ep.intentos_fallidos, 0) >= v_max_pin) as pin_bloqueado,
      exists (
        select 1 from public.reembolsos r
        where r.envio_id = e.id and r.estado = 'fallido'
      ) as tiene_reembolso_fallido,
      exists (
        select 1 from public.tareas_salientes ts
        where ts.envio_id = e.id and ts.estado = 'fallida'
      ) as tiene_tarea_fallida
    from public.envios e
    join public.perfiles pc on pc.id = e.cliente_id
    left join public.comercios co on co.perfil_id = e.cliente_id
    left join public.perfiles pm on pm.id = e.motociclista_id
    left join public.envio_pines ep on ep.envio_id = e.id
    where (p_estado is null or e.estado = p_estado)
      and (
        coalesce(p_solo_incidencias, false) = false
        or e.estado = 'no_entregado'
        or coalesce(ep.intentos_fallidos, 0) >= v_max_pin
        or exists (select 1 from public.reembolsos r where r.envio_id = e.id and r.estado = 'fallido')
        or exists (select 1 from public.tareas_salientes ts where ts.envio_id = e.id and ts.estado = 'fallida')
      )
      and (
        v_busqueda is null
        or e.id::text ilike '%' || v_busqueda || '%'
        or pc.nombre ilike '%' || v_busqueda || '%'
        or coalesce(co.nombre_comercio, '') ilike '%' || v_busqueda || '%'
        or coalesce(pm.nombre, '') ilike '%' || v_busqueda || '%'
        or e.destinatario_nombre ilike '%' || v_busqueda || '%'
        or e.origen_direccion ilike '%' || v_busqueda || '%'
        or e.destino_direccion ilike '%' || v_busqueda || '%'
        or e.descripcion_paquete ilike '%' || v_busqueda || '%'
      )
  )
  select count(*) into v_total from base;

  with base as (
    select
      e.id,
      e.estado,
      e.tipo_cliente,
      e.cliente_id,
      pc.nombre as cliente_nombre,
      co.nombre_comercio as comercio_nombre,
      e.motociclista_id,
      pm.nombre as motociclista_nombre,
      e.origen_direccion,
      e.destino_direccion,
      e.destinatario_nombre,
      e.descripcion_paquete,
      e.precio_centavos,
      e.cargo_cancelacion_centavos,
      e.en_franja_critica,
      e.buscando_desde,
      e.aceptado_en,
      e.retirado_en,
      e.finalizado_en,
      e.creado_en,
      (coalesce(ep.intentos_fallidos, 0) >= v_max_pin) as pin_bloqueado,
      exists (
        select 1 from public.reembolsos r
        where r.envio_id = e.id and r.estado = 'fallido'
      ) as tiene_reembolso_fallido,
      exists (
        select 1 from public.tareas_salientes ts
        where ts.envio_id = e.id and ts.estado = 'fallida'
      ) as tiene_tarea_fallida
    from public.envios e
    join public.perfiles pc on pc.id = e.cliente_id
    left join public.comercios co on co.perfil_id = e.cliente_id
    left join public.perfiles pm on pm.id = e.motociclista_id
    left join public.envio_pines ep on ep.envio_id = e.id
    where (p_estado is null or e.estado = p_estado)
      and (
        coalesce(p_solo_incidencias, false) = false
        or e.estado = 'no_entregado'
        or coalesce(ep.intentos_fallidos, 0) >= v_max_pin
        or exists (select 1 from public.reembolsos r where r.envio_id = e.id and r.estado = 'fallido')
        or exists (select 1 from public.tareas_salientes ts where ts.envio_id = e.id and ts.estado = 'fallida')
      )
      and (
        v_busqueda is null
        or e.id::text ilike '%' || v_busqueda || '%'
        or pc.nombre ilike '%' || v_busqueda || '%'
        or coalesce(co.nombre_comercio, '') ilike '%' || v_busqueda || '%'
        or coalesce(pm.nombre, '') ilike '%' || v_busqueda || '%'
        or e.destinatario_nombre ilike '%' || v_busqueda || '%'
        or e.origen_direccion ilike '%' || v_busqueda || '%'
        or e.destino_direccion ilike '%' || v_busqueda || '%'
        or e.descripcion_paquete ilike '%' || v_busqueda || '%'
      )
    order by e.creado_en desc, e.id desc
    limit v_limite
    offset v_offset
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'estado', b.estado,
        'tipo_cliente', b.tipo_cliente,
        'cliente_id', b.cliente_id,
        'cliente_nombre', b.cliente_nombre,
        'comercio_nombre', b.comercio_nombre,
        'motociclista_id', b.motociclista_id,
        'motociclista_nombre', b.motociclista_nombre,
        'origen_direccion', b.origen_direccion,
        'destino_direccion', b.destino_direccion,
        'destinatario_nombre', b.destinatario_nombre,
        'descripcion_paquete', b.descripcion_paquete,
        'precio_centavos', b.precio_centavos,
        'cargo_cancelacion_centavos', b.cargo_cancelacion_centavos,
        'en_franja_critica', b.en_franja_critica,
        'pin_bloqueado', b.pin_bloqueado,
        'tiene_reembolso_fallido', b.tiene_reembolso_fallido,
        'tiene_tarea_fallida', b.tiene_tarea_fallida,
        'buscando_desde', b.buscando_desde,
        'aceptado_en', b.aceptado_en,
        'retirado_en', b.retirado_en,
        'finalizado_en', b.finalizado_en,
        'creado_en', b.creado_en
      )
      order by b.creado_en desc, b.id desc
    ),
    '[]'::jsonb
  )
  into v_items
  from base b;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'total', v_total,
      'limite', v_limite,
      'offset', v_offset,
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_listar_envios(public.estado_envio, text, boolean, integer, integer) from public, anon;
grant execute on function public.admin_listar_envios(public.estado_envio, text, boolean, integer, integer) to authenticated;

-- 3. Detalle completo de envío (incluye teléfonos y estado PIN sin secretos, auditado)
create or replace function public.admin_obtener_detalle_envio(
  p_envio_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_envio public.envios%rowtype;
  v_cliente_nombre text;
  v_cliente_telefono text;
  v_comercio_nombre text;
  v_moto_nombre text;
  v_moto_telefono text;
  v_max_pin integer := 5;
  v_intentos_pin integer := 0;
  v_eventos jsonb := '[]'::jsonb;
  v_ofertas jsonb := '[]'::jsonb;
  v_pagos jsonb := '[]'::jsonb;
  v_reembolsos jsonb := '[]'::jsonb;
  v_movimientos jsonb := '[]'::jsonb;
  v_tareas jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar el detalle completo de un envío.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  select * into v_envio from public.envios where id = p_envio_id;
  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  select nombre, telefono into v_cliente_nombre, v_cliente_telefono
  from public.perfiles where id = v_envio.cliente_id;

  select nombre_comercio into v_comercio_nombre
  from public.comercios where perfil_id = v_envio.cliente_id;

  if v_envio.motociclista_id is not null then
    select nombre, telefono into v_moto_nombre, v_moto_telefono
    from public.perfiles where id = v_envio.motociclista_id;
  end if;

  select max_intentos_pin into v_max_pin from public.config where id = 1;
  v_max_pin := coalesce(v_max_pin, 5);

  select coalesce(intentos_fallidos, 0) into v_intentos_pin
  from public.envio_pines where envio_id = p_envio_id;
  v_intentos_pin := coalesce(v_intentos_pin, 0);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', ev.id,
        'estado_anterior', ev.estado_anterior,
        'estado_nuevo', ev.estado_nuevo,
        'actor_id', ev.actor_id,
        'actor_rol', ev.actor_rol,
        'motivo', ev.motivo,
        'creado_en', ev.creado_en
      )
      order by ev.creado_en asc, ev.id asc
    ),
    '[]'::jsonb
  )
  into v_eventos
  from public.envio_eventos ev
  where ev.envio_id = p_envio_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'motociclista_id', o.motociclista_id,
        'motociclista_nombre', p.nombre,
        'estado', o.estado,
        'distancia_al_origen_m', o.distancia_al_origen_m,
        'radio_aplicado_m', o.radio_aplicado_m,
        'creado_en', o.creado_en
      )
      order by o.creado_en desc, o.id desc
    ),
    '[]'::jsonb
  )
  into v_ofertas
  from public.ofertas o
  join public.perfiles p on p.id = o.motociclista_id
  where o.envio_id = p_envio_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', pg.id,
        'mp_payment_id', pg.mp_payment_id,
        'mp_preference_id', pg.mp_preference_id,
        'estado', pg.estado,
        'estado_detalle', pg.estado_detalle,
        'monto_centavos', pg.monto_centavos,
        'moneda', pg.moneda,
        'es_tardio', pg.es_tardio,
        'es_duplicado', pg.es_duplicado,
        'es_monto_divergente', pg.es_monto_divergente,
        'creado_en', pg.creado_en
      )
      order by pg.creado_en desc, pg.id desc
    ),
    '[]'::jsonb
  )
  into v_pagos
  from public.pagos pg
  where pg.envio_id = p_envio_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'pago_id', r.pago_id,
        'motivo', r.motivo,
        'monto_centavos', r.monto_centavos,
        'estado', r.estado,
        'idempotency_key', r.idempotency_key,
        'mp_refund_id', r.mp_refund_id,
        'error_detalle', r.error_detalle,
        'intentos', r.intentos,
        'creado_en', r.creado_en,
        'actualizado_en', r.actualizado_en
      )
      order by r.creado_en desc, r.id desc
    ),
    '[]'::jsonb
  )
  into v_reembolsos
  from public.reembolsos r
  where r.envio_id = p_envio_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'perfil_id', m.perfil_id,
        'tipo', m.tipo,
        'sentido', m.sentido,
        'monto_centavos', m.monto_centavos,
        'nota', m.nota,
        'creado_en', m.creado_en
      )
      order by m.creado_en asc, m.id asc
    ),
    '[]'::jsonb
  )
  into v_movimientos
  from public.movimientos m
  where m.envio_id = p_envio_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', ts.id,
        'tipo', ts.tipo,
        'estado', ts.estado,
        'intentos', ts.intentos,
        'max_intentos', ts.max_intentos,
        'ultimo_error', ts.ultimo_error,
        'disponible_en', ts.disponible_en,
        'procesada_en', ts.procesada_en,
        'creado_en', ts.creado_en
      )
      order by ts.creado_en desc, ts.id desc
    ),
    '[]'::jsonb
  )
  into v_tareas
  from public.tareas_salientes ts
  where ts.envio_id = p_envio_id;

  perform public._registrar_admin_auditoria(
    v_uid,
    'leer_detalle_envio',
    'envio',
    p_envio_id,
    'Consulta operativa de detalle de envío',
    jsonb_build_object('estado_envio', v_envio.estado, 'incluye_telefonos', true)
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio', jsonb_build_object(
        'id', v_envio.id,
        'estado', v_envio.estado,
        'tipo_cliente', v_envio.tipo_cliente,
        'cliente_id', v_envio.cliente_id,
        'cliente_nombre', coalesce(v_cliente_nombre, ''),
        'cliente_telefono', v_cliente_telefono,
        'comercio_nombre', v_comercio_nombre,
        'motociclista_id', v_envio.motociclista_id,
        'motociclista_nombre', v_moto_nombre,
        'motociclista_telefono', v_moto_telefono,
        'origen_direccion', v_envio.origen_direccion,
        'destino_direccion', v_envio.destino_direccion,
        'distancia_m', v_envio.distancia_m,
        'duracion_seg', v_envio.duracion_seg,
        'descripcion_paquete', v_envio.descripcion_paquete,
        'destinatario_nombre', v_envio.destinatario_nombre,
        'destinatario_telefono', v_envio.destinatario_telefono,
        'precio_base_centavos', v_envio.precio_base_centavos,
        'recargo_centavos', v_envio.recargo_centavos,
        'precio_centavos', v_envio.precio_centavos,
        'comision_centavos', v_envio.comision_centavos,
        'ganancia_motociclista_centavos', v_envio.ganancia_motociclista_centavos,
        'cargo_cancelacion_centavos', v_envio.cargo_cancelacion_centavos,
        'en_franja_critica', v_envio.en_franja_critica,
        'buscando_desde', v_envio.buscando_desde,
        'aceptado_en', v_envio.aceptado_en,
        'retirado_en', v_envio.retirado_en,
        'finalizado_en', v_envio.finalizado_en,
        'creado_en', v_envio.creado_en
      ),
      'pin_estado', jsonb_build_object(
        'intentos_fallidos', v_intentos_pin,
        'max_intentos_pin', v_max_pin,
        'pin_bloqueado', (v_intentos_pin >= v_max_pin)
      ),
      'eventos', v_eventos,
      'ofertas', v_ofertas,
      'pagos', v_pagos,
      'reembolsos', v_reembolsos,
      'movimientos', v_movimientos,
      'tareas_salientes', v_tareas
    )
  );
end;
$$;

revoke all on function public.admin_obtener_detalle_envio(uuid) from public, anon;
grant execute on function public.admin_obtener_detalle_envio(uuid) to authenticated;

-- 4. forzar_estado_admin (DEC-09 #3)
create or replace function public.forzar_estado_admin(
  p_envio_id uuid,
  p_estado_destino public.estado_envio,
  p_motivo text,
  p_liquidar boolean,
  p_reembolsar boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_envio public.envios%rowtype;
  v_moto_anterior uuid;
  v_pago public.pagos%rowtype;
  v_monto_reembolso bigint := 0;
  v_reembolso_id uuid := null;
  v_liq jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede forzar el estado de un envío.')
    );
  end if;

  if v_motivo = '' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTIVO_OBLIGATORIO', 'message', 'Ingresá un motivo para justificar el cambio de estado.')
    );
  end if;

  if p_liquidar is null or p_reembolsar is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'FLAGS_OBLIGATORIOS', 'message', 'Indicá explícitamente si corresponde liquidar y/o reembolsar.')
    );
  end if;

  if p_envio_id is null or p_estado_destino is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'Falta el envío o el estado de destino.')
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

  if v_envio.estado in ('entregado', 'no_entregado', 'cancelado') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'ENVIO_YA_FINALIZADO',
        'message', 'El envío ya está en estado final. Usá un ajuste manual en movimientos si necesitás corregir saldos.'
      )
    );
  end if;

  if p_estado_destino = v_envio.estado or p_estado_destino in ('pendiente_pago', 'aceptado', 'retirado') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'TRANSICION_NO_PERMITIDA', 'message', 'Esa transición de estado no está permitida.')
    );
  end if;

  -- Rama 1: aceptado -> buscando
  if p_estado_destino = 'buscando' then
    if v_envio.estado <> 'aceptado' then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'TRANSICION_NO_PERMITIDA', 'message', 'Solo se puede devolver a buscando un envío en estado aceptado.')
      );
    end if;

    if p_liquidar then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'LIQUIDACION_NO_APLICABLE', 'message', 'No se puede liquidar un envío que vuelve a buscando.')
      );
    end if;

    if p_reembolsar then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'REEMBOLSO_NO_APLICABLE', 'message', 'No se puede reembolsar un envío que vuelve a buscando.')
      );
    end if;

    v_moto_anterior := v_envio.motociclista_id;

    update public.envios
    set
      estado = 'buscando',
      motociclista_id = null,
      aceptado_en = null,
      buscando_desde = now()
    where id = p_envio_id;

    if v_moto_anterior is not null then
      update public.ofertas
      set estado = 'expirada'
      where envio_id = p_envio_id
        and motociclista_id = v_moto_anterior
        and estado = 'aceptada';
    end if;

    delete from public.ofertas
    where envio_id = p_envio_id
      and estado = 'tomada_por_otro';

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, v_envio.estado, 'buscando', v_uid, 'admin', v_motivo);

    perform public.generar_ofertas(p_envio_id);

    perform public._encolar_tarea_saliente(
      'push_cliente',
      p_envio_id,
      v_envio.cliente_id,
      null,
      null,
      jsonb_build_object(
        'titulo', 'Buscamos otro motociclista',
        'cuerpo', 'Reasignamos tu envío y ya estamos buscando un nuevo motociclista.',
        'url', '/cliente/envios/' || p_envio_id::text,
        'estado', 'buscando'
      ),
      'push_cliente:' || p_envio_id::text || ':admin_buscando:' || extract(epoch from clock_timestamp())::text,
      3
    );

    if v_moto_anterior is not null then
      perform public._encolar_tarea_saliente(
        'push_motociclista',
        p_envio_id,
        v_moto_anterior,
        null,
        null,
        jsonb_build_object(
          'titulo', 'Envío reasignado por administración',
          'cuerpo', 'El envío fue devuelto a búsqueda por el equipo de soporte.',
          'url', '/motociclista',
          'estado', 'buscando'
        ),
        'push_moto:' || p_envio_id::text || ':admin_buscando:' || v_moto_anterior::text || ':' || extract(epoch from clock_timestamp())::text,
        3
      );
    end if;

  -- Rama 2: aceptado/retirado -> entregado/no_entregado
  elsif p_estado_destino in ('entregado', 'no_entregado') then
    if v_envio.estado not in ('aceptado', 'retirado') then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'TRANSICION_NO_PERMITIDA', 'message', 'Solo podés finalizar envíos que estén aceptados o retirados.')
      );
    end if;

    if p_reembolsar then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'REEMBOLSO_NO_APLICABLE', 'message', 'No corresponde reembolso al finalizar como entregado o no entregado.')
      );
    end if;

    update public.envios
    set
      estado = p_estado_destino,
      finalizado_en = now()
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, v_envio.estado, p_estado_destino, v_uid, 'admin', v_motivo);

    if p_liquidar then
      v_liq := public.liquidar_envio(p_envio_id);
      if coalesce((v_liq->>'ok')::boolean, false) is not true then
        raise exception 'No se pudo liquidar el envío: %', coalesce(v_liq->'error'->>'message', 'error desconocido')
          using errcode = 'P0001';
      end if;
    end if;

    perform public._encolar_tarea_saliente(
      'push_cliente',
      p_envio_id,
      v_envio.cliente_id,
      null,
      null,
      jsonb_build_object(
        'titulo', case when p_estado_destino = 'entregado' then 'Envío entregado' else 'Envío marcado como no entregado' end,
        'cuerpo', 'El estado de tu envío fue actualizado por administración.',
        'url', '/cliente/envios/' || p_envio_id::text,
        'estado', p_estado_destino
      ),
      'push_cliente:' || p_envio_id::text || ':admin_' || p_estado_destino::text,
      3
    );

    if v_envio.motociclista_id is not null then
      perform public._encolar_tarea_saliente(
        'push_motociclista',
        p_envio_id,
        v_envio.motociclista_id,
        null,
        null,
        jsonb_build_object(
          'titulo', case when p_estado_destino = 'entregado' then 'Envío cerrado como entregado' else 'Envío cerrado como no entregado' end,
          'cuerpo', 'Administración cerró el envío en curso.',
          'url', '/motociclista',
          'estado', p_estado_destino
        ),
        'push_moto:' || p_envio_id::text || ':admin_' || p_estado_destino::text,
        3
      );
    end if;

  -- Rama 3: pendiente_pago/buscando/aceptado/retirado -> cancelado
  elsif p_estado_destino = 'cancelado' then
    if v_envio.estado in ('pendiente_pago', 'buscando', 'retirado') and p_liquidar then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'LIQUIDACION_NO_APLICABLE', 'message', 'Solo se puede liquidar cargo de cancelación desde estado aceptado.')
      );
    end if;

    if p_reembolsar then
      if v_envio.tipo_cliente <> 'particular' then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'REEMBOLSO_NO_APLICABLE', 'message', 'Solo los envíos de particulares admiten reembolso por Mercado Pago.')
        );
      end if;

      select * into v_pago
      from public.pagos
      where envio_id = p_envio_id
        and estado = 'approved'
        and es_duplicado = false
        and es_tardio = false
        and es_monto_divergente = false
      order by creado_en asc, id asc
      limit 1;

      if not found then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'PAGO_NO_ENCONTRADO', 'message', 'No hay un pago aprobado para reembolsar en este envío.')
        );
      end if;

      if exists (select 1 from public.reembolsos r where r.pago_id = v_pago.id) then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'REEMBOLSO_YA_EXISTENTE', 'message', 'Ya existe un reembolso previo registrado para este pago.')
        );
      end if;

      if v_envio.estado = 'aceptado' and p_liquidar then
        v_monto_reembolso := greatest(0, v_envio.precio_centavos - v_envio.cargo_cancelacion_centavos);
      else
        v_monto_reembolso := v_envio.precio_centavos;
      end if;

      if v_monto_reembolso <= 0 then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'REEMBOLSO_SIN_MONTO', 'message', 'El monto resultante a reembolsar es cero o negativo.')
        );
      end if;

      insert into public.reembolsos (
        envio_id,
        pago_id,
        motivo,
        monto_centavos,
        estado,
        idempotency_key
      )
      values (
        p_envio_id,
        v_pago.id,
        'admin',
        v_monto_reembolso,
        'pendiente',
        'reembolso:' || v_pago.id::text || ':admin'
      )
      returning id into v_reembolso_id;

      perform public._encolar_tarea_saliente(
        'reembolso',
        p_envio_id,
        v_envio.cliente_id,
        v_reembolso_id,
        null,
        jsonb_build_object(
          'reembolso_id', v_reembolso_id,
          'envio_id', p_envio_id,
          'motivo', 'admin'
        ),
        'reembolso:' || v_reembolso_id::text || ':intento:0',
        5
      );
    end if;

    if v_envio.estado = 'buscando' then
      update public.ofertas
      set estado = 'expirada'
      where envio_id = p_envio_id
        and estado = 'pendiente';
    end if;

    update public.envios
    set
      estado = 'cancelado',
      finalizado_en = now()
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, v_envio.estado, 'cancelado', v_uid, 'admin', v_motivo);

    if v_envio.estado = 'aceptado' and p_liquidar then
      v_liq := public.liquidar_envio(p_envio_id);
      if coalesce((v_liq->>'ok')::boolean, false) is not true then
        raise exception 'No se pudo liquidar el cargo de cancelación: %', coalesce(v_liq->'error'->>'message', 'error desconocido')
          using errcode = 'P0001';
      end if;
    end if;

    if v_envio.estado <> 'pendiente_pago' then
      perform public._encolar_tarea_saliente(
        'push_cliente',
        p_envio_id,
        v_envio.cliente_id,
        null,
        null,
        jsonb_build_object(
          'titulo', 'Envío cancelado',
          'cuerpo', 'Tu envío fue cancelado por administración.',
          'url', '/cliente/envios/' || p_envio_id::text,
          'estado', 'cancelado'
        ),
        'push_cliente:' || p_envio_id::text || ':admin_cancelado',
        3
      );

      if v_envio.motociclista_id is not null then
        perform public._encolar_tarea_saliente(
          'push_motociclista',
          p_envio_id,
          v_envio.motociclista_id,
          null,
          null,
          jsonb_build_object(
            'titulo', 'Envío cancelado por administración',
            'cuerpo', 'El envío asignado fue cancelado.',
            'url', '/motociclista',
            'estado', 'cancelado'
          ),
          'push_moto:' || p_envio_id::text || ':admin_cancelado',
          3
        );
      end if;
    end if;
  end if;

  perform public._registrar_admin_auditoria(
    v_uid,
    'forzar_estado_envio',
    'envio',
    p_envio_id,
    v_motivo,
    jsonb_build_object(
      'estado_anterior', v_envio.estado,
      'estado_nuevo', p_estado_destino,
      'liquidar', p_liquidar,
      'reembolsar', p_reembolsar,
      'reembolso_id', v_reembolso_id
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado_anterior', v_envio.estado,
      'estado_nuevo', p_estado_destino,
      'liquidado', p_liquidar,
      'reembolso_id', v_reembolso_id,
      'monto_reembolso_centavos', case when v_reembolso_id is not null then v_monto_reembolso else null end
    )
  );
end;
$$;

revoke all on function public.forzar_estado_admin(uuid, public.estado_envio, text, boolean, boolean) from public, anon;
grant execute on function public.forzar_estado_admin(uuid, public.estado_envio, text, boolean, boolean) to authenticated;

-- 5. Coherencia F-07 / VER-F08-03: obtener_historial_cliente y obtener_comprobante_envio
create or replace function public.obtener_historial_cliente(
  p_limite integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para ver tus envíos.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is null or v_rol not in ('comercio', 'particular') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los clientes pueden consultar su historial.')
    );
  end if;

  select count(*) into v_total
  from public.envios e
  where e.cliente_id = v_uid
    and e.estado <> 'pendiente_pago'
    and not (e.estado = 'cancelado' and e.buscando_desde is null);

  with base as (
    select
      e.id,
      e.estado,
      e.tipo_cliente,
      e.origen_direccion,
      e.destino_direccion,
      e.distancia_m,
      e.duracion_seg,
      e.descripcion_paquete,
      e.destinatario_nombre,
      e.precio_base_centavos,
      e.recargo_centavos,
      e.precio_centavos,
      e.cargo_cancelacion_centavos,
      e.en_franja_critica,
      e.buscando_desde,
      e.aceptado_en,
      e.retirado_en,
      e.finalizado_en,
      e.creado_en,
      (
        (
          e.tipo_cliente = 'comercio'
          and e.estado in ('entregado', 'no_entregado', 'cancelado')
          and exists (
            select 1 from public.movimientos m
            where m.envio_id = e.id and m.tipo = 'cargo_cuenta_corriente'
          )
        )
        or (
          e.tipo_cliente = 'particular'
          and e.estado in ('entregado', 'no_entregado')
          and exists (
            select 1 from public.pagos p
            where p.envio_id = e.id
              and p.estado = 'approved'
              and p.es_duplicado = false
              and p.es_tardio = false
              and p.es_monto_divergente = false
          )
        )
        or (
          e.tipo_cliente = 'particular'
          and e.estado = 'cancelado'
          and exists (
            select 1 from public.movimientos m
            where m.envio_id = e.id and m.tipo = 'cargo_cancelacion'
          )
        )
      ) as tiene_comprobante,
      case
        when e.tipo_cliente = 'comercio' then
          coalesce(
            (
              select m.monto_centavos
              from public.movimientos m
              where m.envio_id = e.id and m.tipo = 'cargo_cuenta_corriente'
              limit 1
            ),
            case
              when e.estado in ('entregado', 'no_entregado', 'cancelado') then 0
              else e.precio_centavos
            end
          )
        when e.tipo_cliente = 'particular' and e.estado = 'cancelado' then
          case
            when exists (
              select 1 from public.movimientos m
              where m.envio_id = e.id and m.tipo = 'cargo_cancelacion'
            ) then e.cargo_cancelacion_centavos
            else 0
          end
        else e.precio_centavos
      end as importe_centavos
    from public.envios e
    where e.cliente_id = v_uid
      and e.estado <> 'pendiente_pago'
      and not (e.estado = 'cancelado' and e.buscando_desde is null)
    order by e.creado_en desc, e.id desc
    limit v_limite
    offset v_offset
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'estado', b.estado,
        'tipo_cliente', b.tipo_cliente,
        'origen_direccion', b.origen_direccion,
        'destino_direccion', b.destino_direccion,
        'distancia_m', b.distancia_m,
        'duracion_seg', b.duracion_seg,
        'descripcion_paquete', b.descripcion_paquete,
        'destinatario_nombre', b.destinatario_nombre,
        'precio_base_centavos', b.precio_base_centavos,
        'recargo_centavos', b.recargo_centavos,
        'precio_centavos', b.precio_centavos,
        'cargo_cancelacion_centavos', b.cargo_cancelacion_centavos,
        'importe_centavos', b.importe_centavos,
        'en_franja_critica', b.en_franja_critica,
        'tiene_comprobante', b.tiene_comprobante,
        'buscando_desde', b.buscando_desde,
        'aceptado_en', b.aceptado_en,
        'retirado_en', b.retirado_en,
        'finalizado_en', b.finalizado_en,
        'creado_en', b.creado_en
      )
      order by b.creado_en desc, b.id desc
    ),
    '[]'::jsonb
  )
  into v_items
  from base b;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'total', v_total,
      'limite', v_limite,
      'offset', v_offset,
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.obtener_historial_cliente(integer, integer) from public, anon;
grant execute on function public.obtener_historial_cliente(integer, integer) to authenticated;

create or replace function public.obtener_comprobante_envio(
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
  v_habilitado boolean := false;
  v_cliente_nombre text;
  v_comercio jsonb := null;
  v_es_cancelacion boolean := false;
  v_importe_total bigint := 0;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para ver el comprobante.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is null or v_rol not in ('comercio', 'particular') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los clientes pueden descargar comprobantes.')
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
    and cliente_id = v_uid;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  if v_envio.tipo_cliente = 'comercio' then
    if v_envio.estado in ('entregado', 'no_entregado', 'cancelado')
      and exists (
        select 1 from public.movimientos m
        where m.envio_id = p_envio_id and m.tipo = 'cargo_cuenta_corriente'
      ) then
      v_habilitado := true;
      v_es_cancelacion := (v_envio.estado = 'cancelado');
    end if;
  elsif v_envio.tipo_cliente = 'particular' then
    if v_envio.estado in ('entregado', 'no_entregado')
      and exists (
        select 1 from public.pagos p
        where p.envio_id = p_envio_id
          and p.estado = 'approved'
          and p.es_duplicado = false
          and p.es_tardio = false
          and p.es_monto_divergente = false
      ) then
      v_habilitado := true;
      v_es_cancelacion := false;
    elsif v_envio.estado = 'cancelado'
      and exists (
        select 1 from public.movimientos m
        where m.envio_id = p_envio_id and m.tipo = 'cargo_cancelacion'
      ) then
      v_habilitado := true;
      v_es_cancelacion := true;
    end if;
  end if;

  if not v_habilitado then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'COMPROBANTE_NO_DISPONIBLE',
        'message', 'El comprobante solo está disponible para envíos con cargo o pago confirmado.'
      )
    );
  end if;

  select nombre into v_cliente_nombre
  from public.perfiles
  where id = v_uid;

  if v_envio.tipo_cliente = 'comercio' then
    select jsonb_build_object(
      'nombre_comercio', c.nombre_comercio,
      'cuit', c.cuit,
      'condicion_iva', c.condicion_iva,
      'direccion', c.direccion
    )
    into v_comercio
    from public.comercios c
    where c.perfil_id = v_uid;
  end if;

  v_importe_total := case
    when v_es_cancelacion then v_envio.cargo_cancelacion_centavos
    else v_envio.precio_centavos
  end;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', v_envio.id,
      'numero_comprobante', 'MM-' || upper(left(replace(v_envio.id::text, '-', ''), 8)),
      'leyenda', 'Comprobante no fiscal — No válido como factura',
      'estado', v_envio.estado,
      'tipo_cliente', v_envio.tipo_cliente,
      'cliente_nombre', coalesce(v_cliente_nombre, ''),
      'comercio', v_comercio,
      'origen_direccion', v_envio.origen_direccion,
      'destino_direccion', v_envio.destino_direccion,
      'distancia_m', v_envio.distancia_m,
      'duracion_seg', v_envio.duracion_seg,
      'descripcion_paquete', v_envio.descripcion_paquete,
      'destinatario_nombre', v_envio.destinatario_nombre,
      'en_franja_critica', v_envio.en_franja_critica,
      'precio_base_centavos', v_envio.precio_base_centavos,
      'recargo_centavos', v_envio.recargo_centavos,
      'precio_centavos', v_envio.precio_centavos,
      'cargo_cancelacion_centavos', v_envio.cargo_cancelacion_centavos,
      'importe_total_centavos', v_importe_total,
      'es_cargo_cancelacion', v_es_cancelacion,
      'creado_en', v_envio.creado_en,
      'finalizado_en', v_envio.finalizado_en,
      'emitido_en', coalesce(v_envio.finalizado_en, v_envio.creado_en)
    )
  );
end;
$$;

revoke all on function public.obtener_comprobante_envio(uuid) from public, anon;
grant execute on function public.obtener_comprobante_envio(uuid) to authenticated;

-- 6. Motociclistas: listado, detalle privado auditado, lectura DNI y suspensiones
create or replace function public.admin_listar_motociclistas(
  p_filtro text default 'todos',
  p_busqueda text default null,
  p_limite integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_filtro text := coalesce(nullif(trim(p_filtro), ''), 'todos');
  v_busqueda text := nullif(trim(coalesce(p_busqueda, '')), '');
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_ventana_dias integer := 7;
  v_total bigint := 0;
  v_items jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede listar motociclistas.')
    );
  end if;

  select suspension_ventana_dias into v_ventana_dias from public.config where id = 1;
  v_ventana_dias := coalesce(v_ventana_dias, 7);

  with base as (
    select
      m.perfil_id,
      p.nombre,
      m.disponible,
      m.datos_privados_completos,
      m.suspendido_admin,
      m.suspendido_hasta,
      m.ultima_suspension_fin,
      m.creado_en,
      case
        when mp.dni_numero is not null then '***' || right(mp.dni_numero, 3)
        else null
      end as dni_enmascarado,
      ea.id as envio_activo_id,
      ea.estado as envio_activo_estado,
      (
        select count(*)::integer
        from public.envio_eventos ev
        where ev.actor_id = m.perfil_id
          and ev.actor_rol = 'motociclista'
          and ev.estado_anterior = 'aceptado'
          and ev.estado_nuevo = 'buscando'
          and ev.creado_en >= greatest(
            now() - make_interval(days => v_ventana_dias),
            coalesce(m.ultima_suspension_fin, '-infinity'::timestamptz)
          )
      ) as cancelaciones_recientes
    from public.motociclistas m
    join public.perfiles p on p.id = m.perfil_id
    left join public.motociclistas_privado mp on mp.perfil_id = m.perfil_id
    left join lateral (
      select e.id, e.estado
      from public.envios e
      where e.motociclista_id = m.perfil_id
        and e.estado in ('aceptado', 'retirado')
      limit 1
    ) ea on true
    where (
      v_filtro = 'todos'
      or (
        v_filtro = 'disponibles'
        and m.disponible = true
        and m.datos_privados_completos = true
        and m.suspendido_admin = false
        and (m.suspendido_hasta is null or m.suspendido_hasta <= now())
      )
      or (
        v_filtro = 'suspendidos'
        and (m.suspendido_admin = true or (m.suspendido_hasta is not null and m.suspendido_hasta > now()))
      )
      or (
        v_filtro = 'con_envio_activo'
        and ea.id is not null
      )
    )
    and (
      v_busqueda is null
      or p.nombre ilike '%' || v_busqueda || '%'
      or m.perfil_id::text ilike '%' || v_busqueda || '%'
    )
  )
  select count(*) into v_total from base;

  with base as (
    select
      m.perfil_id,
      p.nombre,
      m.disponible,
      m.datos_privados_completos,
      m.suspendido_admin,
      m.suspendido_hasta,
      m.ultima_suspension_fin,
      m.creado_en,
      case
        when mp.dni_numero is not null then '***' || right(mp.dni_numero, 3)
        else null
      end as dni_enmascarado,
      ea.id as envio_activo_id,
      ea.estado as envio_activo_estado,
      (
        select count(*)::integer
        from public.envio_eventos ev
        where ev.actor_id = m.perfil_id
          and ev.actor_rol = 'motociclista'
          and ev.estado_anterior = 'aceptado'
          and ev.estado_nuevo = 'buscando'
          and ev.creado_en >= greatest(
            now() - make_interval(days => v_ventana_dias),
            coalesce(m.ultima_suspension_fin, '-infinity'::timestamptz)
          )
      ) as cancelaciones_recientes
    from public.motociclistas m
    join public.perfiles p on p.id = m.perfil_id
    left join public.motociclistas_privado mp on mp.perfil_id = m.perfil_id
    left join lateral (
      select e.id, e.estado
      from public.envios e
      where e.motociclista_id = m.perfil_id
        and e.estado in ('aceptado', 'retirado')
      limit 1
    ) ea on true
    where (
      v_filtro = 'todos'
      or (
        v_filtro = 'disponibles'
        and m.disponible = true
        and m.datos_privados_completos = true
        and m.suspendido_admin = false
        and (m.suspendido_hasta is null or m.suspendido_hasta <= now())
      )
      or (
        v_filtro = 'suspendidos'
        and (m.suspendido_admin = true or (m.suspendido_hasta is not null and m.suspendido_hasta > now()))
      )
      or (
        v_filtro = 'con_envio_activo'
        and ea.id is not null
      )
    )
    and (
      v_busqueda is null
      or p.nombre ilike '%' || v_busqueda || '%'
      or m.perfil_id::text ilike '%' || v_busqueda || '%'
    )
    order by p.nombre asc, m.perfil_id asc
    limit v_limite
    offset v_offset
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'perfil_id', b.perfil_id,
        'nombre', b.nombre,
        'disponible', b.disponible,
        'datos_privados_completos', b.datos_privados_completos,
        'suspendido_admin', b.suspendido_admin,
        'suspendido_hasta', b.suspendido_hasta,
        'ultima_suspension_fin', b.ultima_suspension_fin,
        'dni_enmascarado', b.dni_enmascarado,
        'envio_activo_id', b.envio_activo_id,
        'envio_activo_estado', b.envio_activo_estado,
        'cancelaciones_recientes', b.cancelaciones_recientes,
        'creado_en', b.creado_en
      )
      order by b.nombre asc, b.perfil_id asc
    ),
    '[]'::jsonb
  )
  into v_items
  from base b;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'total', v_total,
      'limite', v_limite,
      'offset', v_offset,
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_listar_motociclistas(text, text, integer, integer) from public, anon;
grant execute on function public.admin_listar_motociclistas(text, text, integer, integer) to authenticated;

create or replace function public.admin_obtener_motociclista_detalle(
  p_perfil_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_moto public.motociclistas%rowtype;
  v_nombre text;
  v_telefono text;
  v_priv public.motociclistas_privado%rowtype;
  v_ventana_dias integer := 7;
  v_cancelaciones integer := 0;
  v_envio_activo jsonb := null;
  v_saldo_pendiente bigint := 0;
  v_historial jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar los datos privados de un motociclista.')
    );
  end if;

  if p_perfil_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos ese motociclista.')
    );
  end if;

  select * into v_moto from public.motociclistas where perfil_id = p_perfil_id;
  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos ese motociclista.')
    );
  end if;

  select nombre, telefono into v_nombre, v_telefono
  from public.perfiles where id = p_perfil_id;

  select * into v_priv
  from public.motociclistas_privado where perfil_id = p_perfil_id;

  select suspension_ventana_dias into v_ventana_dias from public.config where id = 1;
  v_ventana_dias := coalesce(v_ventana_dias, 7);

  select count(*)::integer into v_cancelaciones
  from public.envio_eventos ev
  where ev.actor_id = p_perfil_id
    and ev.actor_rol = 'motociclista'
    and ev.estado_anterior = 'aceptado'
    and ev.estado_nuevo = 'buscando'
    and ev.creado_en >= greatest(
      now() - make_interval(days => v_ventana_dias),
      coalesce(v_moto.ultima_suspension_fin, '-infinity'::timestamptz)
    );

  select jsonb_build_object('id', e.id, 'estado', e.estado, 'origen_direccion', e.origen_direccion, 'destino_direccion', e.destino_direccion)
  into v_envio_activo
  from public.envios e
  where e.motociclista_id = p_perfil_id
    and e.estado in ('aceptado', 'retirado')
  limit 1;

  select coalesce(
    sum(case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end),
    0
  )::bigint
  into v_saldo_pendiente
  from public.movimientos m
  where m.perfil_id = p_perfil_id
    and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
    and not exists (
      select 1
      from public.liquidaciones l
      where l.perfil_id = p_perfil_id
        and l.tipo = 'motociclista'
        and l.transferido_en is not null
        and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ l.periodo
    );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'estado', e.estado,
        'origen_direccion', e.origen_direccion,
        'destino_direccion', e.destino_direccion,
        'ganancia_motociclista_centavos', e.ganancia_motociclista_centavos,
        'creado_en', e.creado_en,
        'finalizado_en', e.finalizado_en
      )
      order by e.creado_en desc
    ),
    '[]'::jsonb
  )
  into v_historial
  from (
    select id, estado, origen_direccion, destino_direccion, ganancia_motociclista_centavos, creado_en, finalizado_en
    from public.envios
    where motociclista_id = p_perfil_id
    order by creado_en desc
    limit 10
  ) e;

  perform public._registrar_admin_auditoria(
    v_uid,
    'leer_detalle_motociclista',
    'motociclista',
    p_perfil_id,
    'Revisión de perfil privado de motociclista',
    jsonb_build_object('incluye_datos_privados', true)
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'perfil_id', v_moto.perfil_id,
      'nombre', coalesce(v_nombre, ''),
      'telefono', v_telefono,
      'disponible', v_moto.disponible,
      'datos_privados_completos', v_moto.datos_privados_completos,
      'suspendido_admin', v_moto.suspendido_admin,
      'suspendido_hasta', v_moto.suspendido_hasta,
      'ultima_suspension_fin', v_moto.ultima_suspension_fin,
      'dni_numero', v_priv.dni_numero,
      'dni_foto_path', v_priv.dni_foto_path,
      'cvu_cbu', v_priv.cvu_cbu,
      'envio_activo', v_envio_activo,
      'cancelaciones_recientes', v_cancelaciones,
      'saldo_pendiente_centavos', v_saldo_pendiente,
      'historial_reciente', v_historial
    )
  );
end;
$$;

revoke all on function public.admin_obtener_motociclista_detalle(uuid) from public, anon;
grant execute on function public.admin_obtener_motociclista_detalle(uuid) to authenticated;

create or replace function public.admin_registrar_lectura_dni(
  p_perfil_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_path text;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede acceder a fotos de DNI.')
    );
  end if;

  if p_perfil_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos ese motociclista.')
    );
  end if;

  select dni_foto_path into v_path
  from public.motociclistas_privado
  where perfil_id = p_perfil_id;

  if not found or v_path is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'FOTO_DNI_NO_ENCONTRADA', 'message', 'El motociclista no tiene foto de DNI registrada.')
    );
  end if;

  perform public._registrar_admin_auditoria(
    v_uid,
    'leer_foto_dni',
    'motociclista',
    p_perfil_id,
    'Solicitud de visualización temporal de foto de DNI',
    '{}'::jsonb
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'perfil_id', p_perfil_id,
      'dni_foto_path', v_path
    )
  );
end;
$$;

revoke all on function public.admin_registrar_lectura_dni(uuid) from public, anon;
grant execute on function public.admin_registrar_lectura_dni(uuid) to authenticated;

create or replace function public.admin_actualizar_suspension_motociclista(
  p_perfil_id uuid,
  p_suspendido_admin boolean,
  p_levantar_suspension_temporal boolean default false,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_moto public.motociclistas%rowtype;
  v_envio_activo_id uuid;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede suspender o reactivar motociclistas.')
    );
  end if;

  if p_perfil_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos ese motociclista.')
    );
  end if;

  if p_suspendido_admin is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Indicá si querés suspender o reactivar al motociclista.')
    );
  end if;

  if v_motivo = '' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTIVO_OBLIGATORIO', 'message', 'Ingresá un motivo para registrar la acción.')
    );
  end if;

  select * into v_moto
  from public.motociclistas
  where perfil_id = p_perfil_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos ese motociclista.')
    );
  end if;

  select id into v_envio_activo_id
  from public.envios
  where motociclista_id = p_perfil_id
    and estado in ('aceptado', 'retirado')
  limit 1;

  if p_suspendido_admin then
    update public.motociclistas
    set
      suspendido_admin = true,
      disponible = false
    where perfil_id = p_perfil_id
    returning * into v_moto;

    update public.ofertas
    set estado = 'expirada'
    where motociclista_id = p_perfil_id
      and estado = 'pendiente';
  else
    update public.motociclistas
    set
      suspendido_admin = false,
      suspendido_hasta = case when coalesce(p_levantar_suspension_temporal, false) then null else suspendido_hasta end,
      ultima_suspension_fin = case when coalesce(p_levantar_suspension_temporal, false) then now() else ultima_suspension_fin end
    where perfil_id = p_perfil_id
    returning * into v_moto;
  end if;

  perform public._registrar_admin_auditoria(
    v_uid,
    case when p_suspendido_admin then 'suspender_motociclista' else 'reactivar_motociclista' end,
    'motociclista',
    p_perfil_id,
    v_motivo,
    jsonb_build_object(
      'suspendido_admin', v_moto.suspendido_admin,
      'levantar_suspension_temporal', coalesce(p_levantar_suspension_temporal, false),
      'tiene_envio_activo', (v_envio_activo_id is not null)
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'perfil_id', v_moto.perfil_id,
      'suspendido_admin', v_moto.suspendido_admin,
      'suspendido_hasta', v_moto.suspendido_hasta,
      'ultima_suspension_fin', v_moto.ultima_suspension_fin,
      'disponible', v_moto.disponible,
      'tiene_envio_activo', (v_envio_activo_id is not null),
      'envio_activo_id', v_envio_activo_id
    )
  );
end;
$$;

revoke all on function public.admin_actualizar_suspension_motociclista(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.admin_actualizar_suspension_motociclista(uuid, boolean, boolean, text) to authenticated;

-- 7. Liquidaciones de motociclistas y cuentas corrientes de comercios
create or replace function public.admin_listar_liquidaciones_motociclistas(
  p_periodo_desde date default null,
  p_periodo_hasta date default null,
  p_solo_pendientes boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_hoy_ba date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_semana_actual_ba date := date_trunc('week', now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_desde date := coalesce(p_periodo_desde, v_semana_actual_ba - 7);
  v_hasta date := coalesce(p_periodo_hasta, v_semana_actual_ba);
  v_rango daterange;
  v_items jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar liquidaciones.')
    );
  end if;

  if v_desde >= v_hasta then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PERIODO_INVALIDO', 'message', 'La fecha desde debe ser anterior a la fecha hasta.')
    );
  end if;

  if v_hasta > v_hoy_ba then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PERIODO_NO_CERRADO', 'message', 'Solo se pueden liquidar períodos cerrados hasta el día anterior en Buenos Aires.')
    );
  end if;

  v_rango := daterange(v_desde, v_hasta, '[)');

  with resumen as (
    select
      m.perfil_id,
      p.nombre,
      coalesce(sum(case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end), 0)::bigint as neto_centavos,
      count(*) filter (where m.tipo <> 'ajuste')::integer as cantidad_viajes,
      count(*)::integer as cantidad_movimientos
    from public.movimientos m
    join public.perfiles p on p.id = m.perfil_id
    where p.rol = 'motociclista'
      and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
      and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ v_rango
    group by m.perfil_id, p.nombre
  ),
  liqs as (
    select distinct on (l.perfil_id)
      l.perfil_id,
      l.id as liquidacion_id,
      l.periodo,
      l.monto_centavos,
      l.transferido_en,
      l.referencia,
      l.nota
    from public.liquidaciones l
    where l.tipo = 'motociclista'
      and l.periodo && v_rango
    order by l.perfil_id, l.creado_en desc
  ),
  combinado as (
    select
      coalesce(r.perfil_id, l.perfil_id) as perfil_id,
      coalesce(r.nombre, p.nombre) as nombre,
      coalesce(r.neto_centavos, 0)::bigint as neto_centavos,
      coalesce(r.cantidad_viajes, 0)::integer as cantidad_viajes,
      coalesce(r.cantidad_movimientos, 0)::integer as cantidad_movimientos,
      l.liquidacion_id,
      (l.transferido_en is not null) as transferido,
      l.transferido_en,
      l.referencia,
      l.nota
    from resumen r
    full outer join liqs l on l.perfil_id = r.perfil_id
    left join public.perfiles p on p.id = coalesce(r.perfil_id, l.perfil_id)
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'perfil_id', c.perfil_id,
        'nombre', c.nombre,
        'neto_centavos', c.neto_centavos,
        'cantidad_viajes', c.cantidad_viajes,
        'cantidad_movimientos', c.cantidad_movimientos,
        'liquidacion_id', c.liquidacion_id,
        'transferido', c.transferido,
        'transferido_en', c.transferido_en,
        'referencia', c.referencia,
        'nota', c.nota
      )
      order by c.transferido asc, c.neto_centavos desc, c.nombre asc
    ),
    '[]'::jsonb
  )
  into v_items
  from combinado c
  where coalesce(p_solo_pendientes, false) = false or c.transferido = false;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'periodo_desde', to_char(v_desde, 'YYYY-MM-DD'),
      'periodo_hasta', to_char(v_hasta, 'YYYY-MM-DD'),
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_listar_liquidaciones_motociclistas(date, date, boolean) from public, anon;
grant execute on function public.admin_listar_liquidaciones_motociclistas(date, date, boolean) to authenticated;

create or replace function public.admin_marcar_liquidacion_motociclista_transferida(
  p_perfil_id uuid,
  p_periodo_desde date,
  p_periodo_hasta date,
  p_referencia text default null,
  p_nota text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_hoy_ba date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_rango daterange;
  v_monto bigint := 0;
  v_liq_id uuid;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede registrar transferencias.')
    );
  end if;

  if p_perfil_id is null or p_periodo_desde is null or p_periodo_hasta is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Indicá el motociclista y el período cerrado a liquidar.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = p_perfil_id;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos ese motociclista.')
    );
  end if;

  if p_periodo_desde >= p_periodo_hasta then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PERIODO_INVALIDO', 'message', 'La fecha desde debe ser anterior a la fecha hasta.')
    );
  end if;

  if p_periodo_hasta > v_hoy_ba then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PERIODO_NO_CERRADO', 'message', 'No podés marcar como transferido un período que aún no cerró en Buenos Aires.')
    );
  end if;

  v_rango := daterange(p_periodo_desde, p_periodo_hasta, '[)');

  select coalesce(
    sum(case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end),
    0
  )::bigint
  into v_monto
  from public.movimientos m
  where m.perfil_id = p_perfil_id
    and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
    and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ v_rango;

  if v_monto <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SALDO_NO_POSITIVO', 'message', 'El saldo neto del período debe ser mayor a cero para transferir.')
    );
  end if;

  begin
    insert into public.liquidaciones (
      perfil_id,
      tipo,
      periodo,
      monto_centavos,
      transferido_en,
      referencia,
      nota
    )
    values (
      p_perfil_id,
      'motociclista',
      v_rango,
      v_monto,
      now(),
      nullif(trim(coalesce(p_referencia, '')), ''),
      nullif(trim(coalesce(p_nota, '')), '')
    )
    returning id into v_liq_id;
  exception
    when exclusion_violation then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'PERIODO_SUPERPUESTO', 'message', 'Ya existe una liquidación registrada que se superpone con ese período.')
      );
  end;

  perform public._registrar_admin_auditoria(
    v_uid,
    'marcar_liquidacion_motociclista_transferida',
    'liquidacion',
    v_liq_id,
    coalesce(nullif(trim(coalesce(p_nota, '')), ''), 'Transferencia de ganancias a motociclista'),
    jsonb_build_object(
      'perfil_id', p_perfil_id,
      'periodo_desde', to_char(p_periodo_desde, 'YYYY-MM-DD'),
      'periodo_hasta', to_char(p_periodo_hasta, 'YYYY-MM-DD'),
      'monto_centavos', v_monto
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'liquidacion_id', v_liq_id,
      'perfil_id', p_perfil_id,
      'monto_centavos', v_monto,
      'periodo_desde', to_char(p_periodo_desde, 'YYYY-MM-DD'),
      'periodo_hasta', to_char(p_periodo_hasta, 'YYYY-MM-DD')
    )
  );
end;
$$;

revoke all on function public.admin_marcar_liquidacion_motociclista_transferida(uuid, date, date, text, text) from public, anon;
grant execute on function public.admin_marcar_liquidacion_motociclista_transferida(uuid, date, date, text, text) to authenticated;

create or replace function public.admin_listar_cuentas_corrientes_comercios(
  p_mes_inicio date default null,
  p_estado text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_mes_actual date := date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_mes date := date_trunc('month', coalesce(p_mes_inicio, (v_mes_actual - interval '1 month')::date))::date;
  v_mes_fin date := (v_mes + interval '1 month')::date;
  v_rango daterange := daterange(v_mes, v_mes_fin, '[)');
  v_es_cerrado boolean := (v_mes < v_mes_actual);
  v_items jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar cuentas corrientes.')
    );
  end if;

  with movs as (
    select
      m.perfil_id,
      coalesce(sum(case when m.sentido = 'debe' then m.monto_centavos else -m.monto_centavos end), 0)::bigint as neto_centavos,
      count(distinct m.envio_id) filter (where m.tipo = 'cargo_cuenta_corriente')::integer as cantidad_envios,
      count(*)::integer as cantidad_movimientos
    from public.movimientos m
    where m.tipo in ('cargo_cuenta_corriente', 'ajuste')
      and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ v_rango
    group by m.perfil_id
  ),
  combinado as (
    select
      c.perfil_id,
      c.nombre_comercio,
      c.cuit,
      p.nombre as contacto_nombre,
      coalesce(mv.neto_centavos, 0)::bigint as neto_centavos,
      coalesce(mv.cantidad_envios, 0)::integer as cantidad_envios,
      coalesce(mv.cantidad_movimientos, 0)::integer as cantidad_movimientos,
      l.id as liquidacion_id,
      case
        when l.pagado_en is not null then 'pagado'
        when l.facturado_en is not null then 'facturado'
        else 'pendiente'
      end as estado,
      l.facturado_en,
      l.pagado_en,
      l.referencia,
      l.nota
    from public.comercios c
    join public.perfiles p on p.id = c.perfil_id
    left join movs mv on mv.perfil_id = c.perfil_id
    left join public.liquidaciones l
      on l.perfil_id = c.perfil_id
      and l.tipo = 'comercio'
      and l.periodo = v_rango
    where coalesce(mv.cantidad_movimientos, 0) > 0 or l.id is not null
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'perfil_id', cb.perfil_id,
        'nombre_comercio', cb.nombre_comercio,
        'cuit', cb.cuit,
        'contacto_nombre', cb.contacto_nombre,
        'neto_centavos', cb.neto_centavos,
        'cantidad_envios', cb.cantidad_envios,
        'cantidad_movimientos', cb.cantidad_movimientos,
        'liquidacion_id', cb.liquidacion_id,
        'estado', cb.estado,
        'facturado_en', cb.facturado_en,
        'pagado_en', cb.pagado_en,
        'referencia', cb.referencia,
        'nota', cb.nota
      )
      order by cb.neto_centavos desc, cb.nombre_comercio asc
    ),
    '[]'::jsonb
  )
  into v_items
  from combinado cb
  where nullif(trim(coalesce(p_estado, '')), '') is null or cb.estado = trim(p_estado);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'mes_inicio', to_char(v_mes, 'YYYY-MM-DD'),
      'mes_fin', to_char(v_mes_fin, 'YYYY-MM-DD'),
      'es_cerrado', v_es_cerrado,
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_listar_cuentas_corrientes_comercios(date, text) from public, anon;
grant execute on function public.admin_listar_cuentas_corrientes_comercios(date, text) to authenticated;

create or replace function public.admin_actualizar_liquidacion_comercio(
  p_perfil_id uuid,
  p_mes_inicio date,
  p_accion text,
  p_referencia text default null,
  p_nota text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_mes_actual date := date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_mes date;
  v_rango daterange;
  v_monto bigint := 0;
  v_liq public.liquidaciones%rowtype;
  v_accion text := lower(trim(coalesce(p_accion, '')));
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede gestionar cuentas corrientes.')
    );
  end if;

  if p_perfil_id is null or p_mes_inicio is null or v_accion not in ('facturar', 'pagar') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Indicá comercio, mes y acción válida (facturar o pagar).')
    );
  end if;

  select rol into v_rol from public.perfiles where id = p_perfil_id;
  if v_rol is distinct from 'comercio' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMERCIO_NO_ENCONTRADO', 'message', 'No encontramos ese comercio.')
    );
  end if;

  v_mes := date_trunc('month', p_mes_inicio)::date;
  if p_mes_inicio <> v_mes then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PERIODO_INVALIDO', 'message', 'El mes debe indicarse con el primer día del mes calendario.')
    );
  end if;

  if v_mes >= v_mes_actual then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PERIODO_NO_CERRADO', 'message', 'Solo podés facturar o cobrar meses calendario cerrados en Buenos Aires.')
    );
  end if;

  v_rango := daterange(v_mes, (v_mes + interval '1 month')::date, '[)');

  if v_accion = 'facturar' then
    if exists (
      select 1 from public.liquidaciones
      where perfil_id = p_perfil_id and tipo = 'comercio' and periodo = v_rango
    ) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'LIQUIDACION_YA_EXISTE', 'message', 'Ese mes ya fue facturado para este comercio.')
      );
    end if;

    select coalesce(
      sum(case when m.sentido = 'debe' then m.monto_centavos else -m.monto_centavos end),
      0
    )::bigint
    into v_monto
    from public.movimientos m
    where m.perfil_id = p_perfil_id
      and m.tipo in ('cargo_cuenta_corriente', 'ajuste')
      and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ v_rango;

    if v_monto <= 0 then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'SALDO_NO_POSITIVO', 'message', 'El saldo neto del mes debe ser mayor a cero para facturar.')
      );
    end if;

    begin
      insert into public.liquidaciones (
        perfil_id,
        tipo,
        periodo,
        monto_centavos,
        facturado_en,
        referencia,
        nota
      )
      values (
        p_perfil_id,
        'comercio',
        v_rango,
        v_monto,
        now(),
        nullif(trim(coalesce(p_referencia, '')), ''),
        nullif(trim(coalesce(p_nota, '')), '')
      )
      returning * into v_liq;
    exception
      when exclusion_violation then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'LIQUIDACION_YA_EXISTE', 'message', 'Ya existe una liquidación registrada para ese comercio y período.')
        );
    end;
  else
    select * into v_liq
    from public.liquidaciones
    where perfil_id = p_perfil_id
      and tipo = 'comercio'
      and periodo = v_rango
    for update;

    if not found or v_liq.facturado_en is null then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'REQUIERE_FACTURADO_PREVIO', 'message', 'Tenés que marcar el período como facturado antes de registrar el pago.')
      );
    end if;

    if v_liq.pagado_en is not null then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'LIQUIDACION_YA_PAGADA', 'message', 'Ese período ya fue marcado como pagado.')
      );
    end if;

    update public.liquidaciones
    set
      pagado_en = now(),
      referencia = coalesce(nullif(trim(coalesce(p_referencia, '')), ''), referencia),
      nota = coalesce(nullif(trim(coalesce(p_nota, '')), ''), nota)
    where id = v_liq.id
    returning * into v_liq;
  end if;

  perform public._registrar_admin_auditoria(
    v_uid,
    case when v_accion = 'facturar' then 'facturar_cuenta_corriente' else 'pagar_cuenta_corriente' end,
    'liquidacion',
    v_liq.id,
    coalesce(nullif(trim(coalesce(p_nota, '')), ''), 'Actualización de cuenta corriente comercial'),
    jsonb_build_object(
      'perfil_id', p_perfil_id,
      'mes_inicio', to_char(v_mes, 'YYYY-MM-DD'),
      'accion', v_accion,
      'monto_centavos', v_liq.monto_centavos
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'liquidacion_id', v_liq.id,
      'perfil_id', v_liq.perfil_id,
      'mes_inicio', to_char(v_mes, 'YYYY-MM-DD'),
      'monto_centavos', v_liq.monto_centavos,
      'estado', case when v_liq.pagado_en is not null then 'pagado' else 'facturado' end,
      'facturado_en', v_liq.facturado_en,
      'pagado_en', v_liq.pagado_en,
      'referencia', v_liq.referencia
    )
  );
end;
$$;

revoke all on function public.admin_actualizar_liquidacion_comercio(uuid, date, text, text, text) from public, anon;
grant execute on function public.admin_actualizar_liquidacion_comercio(uuid, date, text, text, text) to authenticated;

-- 8. Movimientos y ajustes manuales append-only
create or replace function public.admin_listar_movimientos(
  p_perfil_id uuid default null,
  p_tipo text default null,
  p_limite integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_tipo text := nullif(trim(coalesce(p_tipo, '')), '');
  v_total bigint := 0;
  v_items jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar el libro de movimientos.')
    );
  end if;

  select count(*) into v_total
  from public.movimientos m
  where (p_perfil_id is null or m.perfil_id = p_perfil_id)
    and (v_tipo is null or m.tipo = v_tipo);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'envio_id', b.envio_id,
        'perfil_id', b.perfil_id,
        'perfil_nombre', b.perfil_nombre,
        'perfil_rol', b.perfil_rol,
        'tipo', b.tipo,
        'sentido', b.sentido,
        'monto_centavos', b.monto_centavos,
        'nota', b.nota,
        'creado_en', b.creado_en
      )
      order by b.creado_en desc, b.id desc
    ),
    '[]'::jsonb
  )
  into v_items
  from (
    select
      m.id,
      m.envio_id,
      m.perfil_id,
      p.nombre as perfil_nombre,
      p.rol as perfil_rol,
      m.tipo,
      m.sentido,
      m.monto_centavos,
      m.nota,
      m.creado_en
    from public.movimientos m
    left join public.perfiles p on p.id = m.perfil_id
    where (p_perfil_id is null or m.perfil_id = p_perfil_id)
      and (v_tipo is null or m.tipo = v_tipo)
    order by m.creado_en desc, m.id desc
    limit v_limite
    offset v_offset
  ) b;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'total', v_total,
      'limite', v_limite,
      'offset', v_offset,
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_listar_movimientos(uuid, text, integer, integer) from public, anon;
grant execute on function public.admin_listar_movimientos(uuid, text, integer, integer) to authenticated;

create or replace function public.admin_crear_ajuste_movimiento(
  p_perfil_id uuid,
  p_sentido text,
  p_monto_centavos bigint,
  p_nota text,
  p_envio_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_sentido text := lower(trim(coalesce(p_sentido, '')));
  v_nota text := trim(coalesce(p_nota, ''));
  v_mov public.movimientos%rowtype;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede registrar ajustes manuales.')
    );
  end if;

  if p_perfil_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Seleccioná un comercio o motociclista.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = p_perfil_id;
  if v_rol is null or v_rol not in ('comercio', 'motociclista') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ROL_NO_ELEGIBLE', 'message', 'Solo podés registrar ajustes para comercios o motociclistas.')
    );
  end if;

  if v_sentido not in ('debe', 'haber') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SENTIDO_INVALIDO', 'message', 'El sentido del ajuste debe ser debe o haber.')
    );
  end if;

  if p_monto_centavos is null or p_monto_centavos <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MONTO_INVALIDO', 'message', 'El monto del ajuste debe ser mayor a cero.')
    );
  end if;

  if v_nota = '' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NOTA_OBLIGATORIA', 'message', 'Ingresá una nota explicando el motivo del ajuste.')
    );
  end if;

  if p_envio_id is not null and not exists (select 1 from public.envios where id = p_envio_id) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'El envío asociado al ajuste no existe.')
    );
  end if;

  insert into public.movimientos (
    envio_id,
    perfil_id,
    tipo,
    sentido,
    monto_centavos,
    nota,
    creado_en
  )
  values (
    p_envio_id,
    p_perfil_id,
    'ajuste',
    v_sentido,
    p_monto_centavos,
    v_nota,
    now()
  )
  returning * into v_mov;

  perform public._registrar_admin_auditoria(
    v_uid,
    'crear_ajuste_movimiento',
    'movimiento',
    v_mov.id,
    v_nota,
    jsonb_build_object(
      'perfil_id', p_perfil_id,
      'perfil_rol', v_rol,
      'sentido', v_sentido,
      'monto_centavos', p_monto_centavos,
      'envio_id', p_envio_id
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_mov.id,
      'envio_id', v_mov.envio_id,
      'perfil_id', v_mov.perfil_id,
      'tipo', v_mov.tipo,
      'sentido', v_mov.sentido,
      'monto_centavos', v_mov.monto_centavos,
      'nota', v_mov.nota,
      'creado_en', v_mov.creado_en
    )
  );
end;
$$;

revoke all on function public.admin_crear_ajuste_movimiento(uuid, text, bigint, text, uuid) from public, anon;
grant execute on function public.admin_crear_ajuste_movimiento(uuid, text, bigint, text, uuid) to authenticated;

-- 9. Reembolsos: listado y reintento manual de 'fallido' conservando idempotency_key
create or replace function public.admin_listar_reembolsos(
  p_estado text default null,
  p_limite integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_estado text := nullif(trim(coalesce(p_estado, '')), '');
  v_total bigint := 0;
  v_items jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar los reembolsos.')
    );
  end if;

  select count(*) into v_total
  from public.reembolsos r
  where v_estado is null or r.estado = v_estado;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'envio_id', b.envio_id,
        'pago_id', b.pago_id,
        'cliente_nombre', b.cliente_nombre,
        'motivo', b.motivo,
        'monto_centavos', b.monto_centavos,
        'estado', b.estado,
        'idempotency_key', b.idempotency_key,
        'mp_refund_id', b.mp_refund_id,
        'error_detalle', b.error_detalle,
        'intentos', b.intentos,
        'creado_en', b.creado_en,
        'actualizado_en', b.actualizado_en
      )
      order by case when b.estado = 'fallido' then 0 else 1 end, b.creado_en desc, b.id desc
    ),
    '[]'::jsonb
  )
  into v_items
  from (
    select
      r.id,
      r.envio_id,
      r.pago_id,
      p.nombre as cliente_nombre,
      r.motivo,
      r.monto_centavos,
      r.estado,
      r.idempotency_key,
      r.mp_refund_id,
      r.error_detalle,
      r.intentos,
      r.creado_en,
      r.actualizado_en
    from public.reembolsos r
    join public.envios e on e.id = r.envio_id
    join public.perfiles p on p.id = e.cliente_id
    where v_estado is null or r.estado = v_estado
    order by case when r.estado = 'fallido' then 0 else 1 end, r.creado_en desc, r.id desc
    limit v_limite
    offset v_offset
  ) b;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'total', v_total,
      'limite', v_limite,
      'offset', v_offset,
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_listar_reembolsos(text, integer, integer) from public, anon;
grant execute on function public.admin_listar_reembolsos(text, integer, integer) to authenticated;

create or replace function public.admin_reintentar_reembolso(
  p_reembolso_id uuid,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_reembolso public.reembolsos%rowtype;
  v_envio_cliente uuid;
  v_count_tareas integer := 0;
  v_tarea_id uuid;
  v_motivo text := coalesce(nullif(trim(coalesce(p_motivo, '')), ''), 'Reintento manual de reembolso fallido');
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede reintentar reembolsos.')
    );
  end if;

  if p_reembolso_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'REEMBOLSO_NO_ENCONTRADO', 'message', 'No encontramos ese reembolso.')
    );
  end if;

  select * into v_reembolso
  from public.reembolsos
  where id = p_reembolso_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'REEMBOLSO_NO_ENCONTRADO', 'message', 'No encontramos ese reembolso.')
    );
  end if;

  if v_reembolso.estado <> 'fallido' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Solo se pueden reintentar reembolsos en estado fallido.')
    );
  end if;

  if exists (
    select 1 from public.tareas_salientes
    where reembolso_id = v_reembolso.id
      and tipo = 'reembolso'
      and estado in ('pendiente', 'procesando')
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'REINTENTO_EN_CURSO', 'message', 'Ya hay un reintento activo en curso para este reembolso.')
    );
  end if;

  select cliente_id into v_envio_cliente
  from public.envios where id = v_reembolso.envio_id;

  -- Preserva intacta reembolsos.idempotency_key
  update public.reembolsos
  set
    estado = 'pendiente',
    error_detalle = null
  where id = v_reembolso.id;

  select count(*)::integer into v_count_tareas
  from public.tareas_salientes
  where reembolso_id = v_reembolso.id
    and tipo = 'reembolso';

  v_tarea_id := public._encolar_tarea_saliente(
    'reembolso',
    v_reembolso.envio_id,
    v_envio_cliente,
    v_reembolso.id,
    null,
    jsonb_build_object(
      'reembolso_id', v_reembolso.id,
      'envio_id', v_reembolso.envio_id,
      'reintento', true
    ),
    'reembolso:' || v_reembolso.id::text || ':reintento:' || v_count_tareas::text,
    5
  );

  perform public._registrar_admin_auditoria(
    v_uid,
    'reintentar_reembolso',
    'reembolso',
    v_reembolso.id,
    v_motivo,
    jsonb_build_object(
      'envio_id', v_reembolso.envio_id,
      'tarea_id', v_tarea_id,
      'idempotency_key', v_reembolso.idempotency_key
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'reembolso_id', v_reembolso.id,
      'estado', 'pendiente',
      'idempotency_key', v_reembolso.idempotency_key,
      'tarea_id', v_tarea_id
    )
  );
end;
$$;

revoke all on function public.admin_reintentar_reembolso(uuid, text) from public, anon;
grant execute on function public.admin_reintentar_reembolso(uuid, text) to authenticated;

-- 10. Configuración dinámica y Zona de servicio (DEC-08, DEC-10)
create or replace function public.admin_obtener_config()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_cfg public.config%rowtype;
  v_geojson jsonb;
  v_area_km2 numeric;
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

  v_geojson := extensions.ST_AsGeoJSON(v_cfg.zona_servicio::extensions.geometry)::jsonb;
  v_area_km2 := round((extensions.ST_Area(v_cfg.zona_servicio) / 1000000.0)::numeric, 4);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'tarifa_por_km_centavos', v_cfg.tarifa_por_km_centavos,
      'precio_minimo_centavos', v_cfg.precio_minimo_centavos,
      'porcentaje_comision', v_cfg.porcentaje_comision,
      'recargo_franja_centavos', v_cfg.recargo_franja_centavos,
      'cargo_cancelacion_centavos', v_cfg.cargo_cancelacion_centavos,
      'franjas_criticas', v_cfg.franjas_criticas,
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
      'zona_servicio_geojson', v_geojson,
      'zona_area_km2', v_area_km2,
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

revoke all on function public.admin_obtener_config() from public, anon;
grant execute on function public.admin_obtener_config() to authenticated;

create or replace function public.admin_actualizar_config(
  p_tarifa_por_km_centavos bigint,
  p_precio_minimo_centavos bigint,
  p_porcentaje_comision numeric,
  p_recargo_franja_centavos bigint,
  p_cargo_cancelacion_centavos bigint,
  p_franjas_criticas jsonb,
  p_radio_inicial_m integer,
  p_radio_paso_m integer,
  p_radio_paso_minutos integer,
  p_expiracion_buscando_minutos integer,
  p_expiracion_pendiente_pago_minutos integer,
  p_suspension_umbral_cancelaciones integer,
  p_suspension_ventana_dias integer,
  p_suspension_duracion_horas integer,
  p_max_intentos_pin integer,
  p_ubicacion_frescura_seg integer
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

  if p_tarifa_por_km_centavos is null or p_tarifa_por_km_centavos <= 0
     or p_precio_minimo_centavos is null or p_precio_minimo_centavos <= 0
     or p_recargo_franja_centavos is null or p_recargo_franja_centavos < 0
     or p_cargo_cancelacion_centavos is null or p_cargo_cancelacion_centavos < 0
     or p_radio_inicial_m is null or p_radio_inicial_m <= 0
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
      'error', jsonb_build_object('code', 'PARAMETROS_INVALIDOS', 'message', 'Todos los parámetros numéricos deben ser válidos y mayores a cero (recargo y cargo >= 0).')
    );
  end if;

  if p_porcentaje_comision is null or p_porcentaje_comision < 0 or p_porcentaje_comision > 100 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMISION_INVALIDA', 'message', 'El porcentaje de comisión debe estar entre 0 y 100.')
    );
  end if;

  if p_cargo_cancelacion_centavos > p_precio_minimo_centavos then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'CARGO_SUPERA_MINIMO', 'message', 'El cargo por cancelación no puede superar el precio mínimo.')
    );
  end if;

  begin
    update public.config
    set
      tarifa_por_km_centavos = p_tarifa_por_km_centavos,
      precio_minimo_centavos = p_precio_minimo_centavos,
      porcentaje_comision = round(p_porcentaje_comision, 2),
      recargo_franja_centavos = p_recargo_franja_centavos,
      cargo_cancelacion_centavos = p_cargo_cancelacion_centavos,
      franjas_criticas = coalesce(p_franjas_criticas, '[]'::jsonb),
      radio_inicial_m = p_radio_inicial_m,
      radio_paso_m = p_radio_paso_m,
      radio_paso_minutos = p_radio_paso_minutos,
      expiracion_buscando_minutos = p_expiracion_buscando_minutos,
      expiracion_pendiente_pago_minutos = p_expiracion_pendiente_pago_minutos,
      suspension_umbral_cancelaciones = p_suspension_umbral_cancelaciones,
      suspension_ventana_dias = p_suspension_ventana_dias,
      suspension_duracion_horas = p_suspension_duracion_horas,
      max_intentos_pin = p_max_intentos_pin,
      ubicacion_frescura_seg = p_ubicacion_frescura_seg
    where id = 1
    returning * into v_cfg;
  exception
    when invalid_parameter_value then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'FRANJAS_INVALIDAS', 'message', sqlerrm)
      );
  end;

  perform public._registrar_admin_auditoria(
    v_uid,
    'actualizar_config',
    'config',
    null,
    'Actualización de parámetros de configuración',
    jsonb_build_object(
      'tarifa_por_km_centavos', v_cfg.tarifa_por_km_centavos,
      'precio_minimo_centavos', v_cfg.precio_minimo_centavos,
      'porcentaje_comision', v_cfg.porcentaje_comision,
      'recargo_franja_centavos', v_cfg.recargo_franja_centavos,
      'cargo_cancelacion_centavos', v_cfg.cargo_cancelacion_centavos
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

revoke all on function public.admin_actualizar_config(bigint, bigint, numeric, bigint, bigint, jsonb, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer) from public, anon;
grant execute on function public.admin_actualizar_config(bigint, bigint, numeric, bigint, bigint, jsonb, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer) to authenticated;

create or replace function public.admin_actualizar_zona_servicio(
  p_geojson jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_geom extensions.geometry;
  v_geog extensions.geography;
  v_area_m2 double precision;
  v_area_km2 numeric;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede actualizar la zona de servicio.')
    );
  end if;

  if p_geojson is null
     or jsonb_typeof(p_geojson) <> 'object'
     or p_geojson->>'type' <> 'Polygon'
     or jsonb_typeof(p_geojson->'coordinates') <> 'array'
     or jsonb_array_length(p_geojson->'coordinates') <> 1
     or jsonb_typeof(p_geojson->'coordinates'->0) <> 'array'
     or jsonb_array_length(p_geojson->'coordinates'->0) < 4
     or jsonb_array_length(p_geojson->'coordinates'->0) > 500 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ZONA_INVALIDA', 'message', 'La zona debe ser un Polygon GeoJSON simple válido de entre 4 y 500 vértices.')
    );
  end if;

  begin
    v_geom := extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON(p_geojson::text), 4326);
  exception
    when others then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'ZONA_INVALIDA', 'message', 'No pudimos interpretar el polígono GeoJSON.')
      );
  end;

  if v_geom is null
     or extensions.ST_GeometryType(v_geom) <> 'ST_Polygon'
     or not extensions.ST_IsValid(v_geom)
     or extensions.ST_XMin(v_geom) < -180
     or extensions.ST_XMax(v_geom) > 180
     or extensions.ST_YMin(v_geom) < -90
     or extensions.ST_YMax(v_geom) > 90 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ZONA_INVALIDA', 'message', 'El polígono es inválido, se auto-intersecta o tiene coordenadas fuera de WGS84.')
    );
  end if;

  begin
    v_geom := extensions.ST_ForcePolygonCCW(v_geom);
    v_geog := v_geom::extensions.geography;
    v_area_m2 := extensions.ST_Area(v_geog);
  exception
    when others then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'ZONA_INVALIDA', 'message', 'El polígono contiene coordenadas inválidas para WGS84.')
      );
  end;

  if v_area_m2 < 10000 or v_area_m2 > 5000000000 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ZONA_AREA_FUERA_DE_RANGO', 'message', 'El área de la zona debe estar entre 10.000 m² y 5.000 km².')
    );
  end if;

  v_area_km2 := round((v_area_m2 / 1000000.0)::numeric, 4);

  update public.config
  set zona_servicio = v_geog
  where id = 1;

  perform public._registrar_admin_auditoria(
    v_uid,
    'actualizar_zona_servicio',
    'config',
    null,
    'Actualización de polígono de zona de servicio',
    jsonb_build_object('area_km2', v_area_km2)
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'zona_servicio_geojson', extensions.ST_AsGeoJSON(v_geog::extensions.geometry)::jsonb,
      'zona_area_km2', v_area_km2
    )
  );
end;
$$;

revoke all on function public.admin_actualizar_zona_servicio(jsonb) from public, anon;
grant execute on function public.admin_actualizar_zona_servicio(jsonb) to authenticated;

create or replace function public.admin_listar_cuentas_ajuste()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede listar las cuentas de ajuste.')
    );
  end if;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  into v_items
  from (
    select
      p.id as perfil_id,
      p.nombre,
      p.rol::text as rol,
      c.nombre_comercio,
      c.cuit
    from public.perfiles p
    left join public.comercios c on c.perfil_id = p.id
    where p.rol in ('comercio', 'motociclista')
    order by p.rol::text asc, coalesce(c.nombre_comercio, p.nombre) asc, p.nombre asc
  ) t;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_listar_cuentas_ajuste() from public, anon;
grant execute on function public.admin_listar_cuentas_ajuste() to authenticated;
