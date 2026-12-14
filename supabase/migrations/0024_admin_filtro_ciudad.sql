-- 0024_admin_filtro_ciudad.sql
-- F-12 (punto 8 del alcance): filtro por ciudad en el panel de Administrador.
-- Un solo tipo de Administrador ve todas las ciudades (P-4); sin filtro, todo sigue igual.
-- Copias de 0022 con un parámetro nuevo p_ciudad_id (null = todas las ciudades):
--   * admin_obtener_resumen_operativo: los contadores de envíos, reembolsos fallidos y
--     tareas fallidas se limitan a la ciudad. Los contadores de Motociclistas no, porque
--     las motos no tienen ciudad fija (P-5).
--   * admin_listar_envios: filtra por ciudad y devuelve ciudad_codigo y ciudad_nombre.
-- Las liquidaciones no se filtran: son por persona y por semana y suman todas las ciudades.

drop function if exists public.admin_obtener_resumen_operativo();
drop function if exists public.admin_listar_envios(public.estado_envio, text, boolean, integer, integer);

create or replace function public.admin_obtener_resumen_operativo(
  p_ciudad_id uuid default null
)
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
  from public.envios
  where p_ciudad_id is null or ciudad_id = p_ciudad_id;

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
  from public.reembolsos r
  where r.estado = 'fallido'
    and (
      p_ciudad_id is null
      or exists (select 1 from public.envios e where e.id = r.envio_id and e.ciudad_id = p_ciudad_id)
    );

  select count(*)::integer into v_tareas_fallidas
  from public.tareas_salientes ts
  where ts.estado = 'fallida'
    and (
      p_ciudad_id is null
      or exists (select 1 from public.envios e where e.id = ts.envio_id and e.ciudad_id = p_ciudad_id)
    );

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

revoke all on function public.admin_obtener_resumen_operativo(uuid) from public, anon;
grant execute on function public.admin_obtener_resumen_operativo(uuid) to authenticated;

create or replace function public.admin_listar_envios(
  p_estado public.estado_envio default null,
  p_busqueda text default null,
  p_solo_incidencias boolean default false,
  p_limite integer default 50,
  p_offset integer default 0,
  p_ciudad_id uuid default null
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
      ci.codigo as ciudad_codigo,
      ci.nombre as ciudad_nombre,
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
    left join public.ciudades ci on ci.id = e.ciudad_id
    where (p_estado is null or e.estado = p_estado)
      and (p_ciudad_id is null or e.ciudad_id = p_ciudad_id)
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
      ci.codigo as ciudad_codigo,
      ci.nombre as ciudad_nombre,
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
    left join public.ciudades ci on ci.id = e.ciudad_id
    where (p_estado is null or e.estado = p_estado)
      and (p_ciudad_id is null or e.ciudad_id = p_ciudad_id)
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
        'creado_en', b.creado_en,
        'ciudad_codigo', b.ciudad_codigo,
        'ciudad_nombre', b.ciudad_nombre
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

revoke all on function public.admin_listar_envios(public.estado_envio, text, boolean, integer, integer, uuid) from public, anon;
grant execute on function public.admin_listar_envios(public.estado_envio, text, boolean, integer, integer, uuid) to authenticated;
