-- 0016_err_f03_01_obtener_ofertas_cercanas.sql
-- Remediación ERR-F03-01 (Issue #11 punto 4):
-- 1. En public.obtener_ofertas_cercanas(), valida v_uid y public.motociclista_elegible(v_uid)
--    ANTES de disparar generación de ofertas, evitando que anon, comercio, particular o
--    motociclista no elegible disparen escrituras en public.ofertas.
-- 2. Acota la generación disparada por obtener_ofertas_cercanas() únicamente al motociclista v_uid
--    mediante public.generar_ofertas_para_motociclista(uuid), manteniendo public.generar_ofertas(uuid)
--    intacto para _confirmar_envio_interno y pg_cron.
-- 3. Aplica REVOKE ALL/EXECUTE FROM PUBLIC, anon, authenticated sobre la función auxiliar interna
--    y conserva REVOKE ALL FROM PUBLIC, anon + GRANT EXECUTE TO authenticated únicamente en
--    public.obtener_ofertas_cercanas().

create or replace function public.generar_ofertas_para_motociclista(
  p_motociclista_id uuid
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
  if p_motociclista_id is null or not public.motociclista_elegible(p_motociclista_id) then
    return 0;
  end if;

  select * into v_cfg from public.config where id = 1;
  if not found then
    return 0;
  end if;

  -- Expirar ofertas pendientes propias de envíos vencidos o fuera de 'buscando'
  update public.ofertas o
  set estado = 'expirada',
      actualizado_en = v_ahora
  from public.envios e
  where o.envio_id = e.id
    and o.motociclista_id = p_motociclista_id
    and o.estado = 'pendiente'
    and (
      e.estado <> 'buscando'
      or e.buscando_desde is null
      or v_ahora > e.buscando_desde + make_interval(mins => v_cfg.expiracion_buscando_minutos)
    );

  -- Insertar nuevas ofertas deduplicadas únicamente para p_motociclista_id dentro del radio vigente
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
  join public.ubicaciones u on u.motociclista_id = p_motociclista_id
  where e.estado = 'buscando'
    and e.buscando_desde is not null
    and v_ahora <= e.buscando_desde + make_interval(mins => v_cfg.expiracion_buscando_minutos)
    and extensions.ST_DWithin(
      u.punto,
      e.origen_punto,
      public.radio_busqueda_vigente_m(e.buscando_desde, v_ahora)
    )
    and not exists (
      select 1
      from public.envio_eventos ev
      where ev.envio_id = e.id
        and ev.actor_id = p_motociclista_id
        and ev.estado_anterior = 'aceptado'
        and ev.estado_nuevo = 'buscando'
        and ev.actor_rol = 'motociclista'
    )
  on conflict (envio_id, motociclista_id) do nothing;

  get diagnostics v_insertadas = row_count;
  return v_insertadas;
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

revoke all on function public.generar_ofertas_para_motociclista(uuid) from public, anon, authenticated;
revoke execute on function public.generar_ofertas_para_motociclista(uuid) from public, anon, authenticated;

revoke all on function public.obtener_ofertas_cercanas() from public, anon;
grant execute on function public.obtener_ofertas_cercanas() to authenticated;
