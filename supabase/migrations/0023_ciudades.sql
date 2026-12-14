-- 0023_ciudades.sql
-- F-12: varias ciudades (DEC-22).
-- 1. Tabla public.ciudades con código de 3 letras, Zona de servicio, centro de mapa, estado y tarifas propias.
-- 2. Puerto Iguazú (IGU) se crea desde la configuración actual (mismo polígono y tarifas): sin cambio de comportamiento.
-- 3. ciudad_id en cotizaciones y envíos; los existentes quedan en Puerto Iguazú.
-- 4. Cotización y creación resuelven la ciudad por el Origen; Destino en la misma ciudad.
-- 5. Ofertas sólo de la ciudad donde está el Motociclista (trigger en public.ofertas).
-- 6. RPC de Administrador para listar, crear, editar, pausar y redibujar ciudades; config queda con las reglas generales.
-- No destructiva: las columnas de tarifas y zona de public.config se conservan sin uso.

create table if not exists public.ciudades (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Z]{3}$'),
  nombre text not null check (char_length(trim(nombre)) between 1 and 80),
  provincia text not null check (char_length(trim(provincia)) between 1 and 80),
  zona_servicio extensions.geography(Polygon, 4326) not null,
  centro_lat double precision not null check (centro_lat between -90 and 90),
  centro_lng double precision not null check (centro_lng between -180 and 180),
  zoom integer not null default 14 check (zoom between 5 and 18),
  activa boolean not null default false,
  tarifa_por_km_centavos bigint not null check (tarifa_por_km_centavos > 0),
  precio_minimo_centavos bigint not null check (precio_minimo_centavos > 0),
  porcentaje_comision numeric(5,2) not null check (porcentaje_comision >= 0 and porcentaje_comision <= 100),
  recargo_franja_centavos bigint not null check (recargo_franja_centavos >= 0),
  cargo_cancelacion_centavos bigint not null check (cargo_cancelacion_centavos >= 0),
  franjas_criticas jsonb not null default '[]'::jsonb,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint ciudades_cargo_cancelacion_le_minimo check (cargo_cancelacion_centavos <= precio_minimo_centavos)
);

create index if not exists idx_ciudades_zona_gist on public.ciudades using gist (zona_servicio);

drop trigger if exists trg_ciudades_validar_franjas on public.ciudades;
create trigger trg_ciudades_validar_franjas
  before insert or update of franjas_criticas on public.ciudades
  for each row execute function public.validar_config_franjas_criticas();

create or replace function public._ciudades_tocar_actualizado()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  if tg_op = 'UPDATE' and new.codigo is distinct from old.codigo then
    raise exception 'El código de la ciudad no se puede cambiar.' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ciudades_actualizado on public.ciudades;
create trigger trg_ciudades_actualizado
  before update on public.ciudades
  for each row execute function public._ciudades_tocar_actualizado();

alter table public.ciudades enable row level security;

drop policy if exists "ciudades_select_activas_o_admin" on public.ciudades;
create policy "ciudades_select_activas_o_admin"
  on public.ciudades for select
  to authenticated
  using (activa or public.es_admin());

revoke all on table public.ciudades from anon;
revoke insert, update, delete on table public.ciudades from authenticated;
grant select on table public.ciudades to authenticated;

-- Puerto Iguazú desde la configuración vigente
insert into public.ciudades (
  codigo, nombre, provincia, zona_servicio, centro_lat, centro_lng, zoom, activa,
  tarifa_por_km_centavos, precio_minimo_centavos, porcentaje_comision,
  recargo_franja_centavos, cargo_cancelacion_centavos, franjas_criticas
)
select
  'IGU', 'Puerto Iguazú', 'Misiones', c.zona_servicio, -25.5991, -54.5735, 14, true,
  c.tarifa_por_km_centavos, c.precio_minimo_centavos, c.porcentaje_comision,
  c.recargo_franja_centavos, c.cargo_cancelacion_centavos, c.franjas_criticas
from public.config c
where c.id = 1
on conflict (codigo) do nothing;

comment on column public.config.tarifa_por_km_centavos is 'Sin uso desde F-12: las tarifas viven en public.ciudades.';
comment on column public.config.precio_minimo_centavos is 'Sin uso desde F-12: las tarifas viven en public.ciudades.';
comment on column public.config.porcentaje_comision is 'Sin uso desde F-12: las tarifas viven en public.ciudades.';
comment on column public.config.recargo_franja_centavos is 'Sin uso desde F-12: las tarifas viven en public.ciudades.';
comment on column public.config.cargo_cancelacion_centavos is 'Sin uso desde F-12: las tarifas viven en public.ciudades.';
comment on column public.config.franjas_criticas is 'Sin uso desde F-12: las franjas viven en public.ciudades.';
comment on column public.config.zona_servicio is 'Sin uso desde F-12: cada ciudad tiene su zona en public.ciudades.';

-- Ciudad activa que cubre un punto (fila nula si ninguna)
create or replace function public.ciudad_activa_de_punto(
  p_punto extensions.geography
)
returns public.ciudades
language sql
stable
security definer
set search_path = public, extensions
as $$
  select c.*
  from public.ciudades c
  where c.activa
    and extensions.ST_Covers(c.zona_servicio, p_punto)
  order by c.creado_en, c.codigo
  limit 1;
$$;

revoke all on function public.ciudad_activa_de_punto(extensions.geography) from public, anon, authenticated;

-- Ciudad por defecto para datos sin ciudad (la más antigua: Puerto Iguazú)
create or replace function public._ciudad_por_defecto()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.ciudades order by creado_en, codigo limit 1;
$$;

revoke all on function public._ciudad_por_defecto() from public, anon, authenticated;

-- ciudad_id en cotizaciones y envíos
alter table public.cotizaciones add column if not exists ciudad_id uuid references public.ciudades(id);
alter table public.envios add column if not exists ciudad_id uuid references public.ciudades(id);

update public.cotizaciones set ciudad_id = public._ciudad_por_defecto() where ciudad_id is null;
update public.envios set ciudad_id = public._ciudad_por_defecto() where ciudad_id is null;

create or replace function public._asignar_ciudad_por_origen()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.ciudad_id is null then
    select c.id into new.ciudad_id
    from public.ciudades c
    where extensions.ST_Covers(c.zona_servicio, new.origen_punto)
    order by c.activa desc, c.creado_en, c.codigo
    limit 1;

    if new.ciudad_id is null then
      new.ciudad_id := public._ciudad_por_defecto();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_cotizaciones_ciudad on public.cotizaciones;
create trigger trg_cotizaciones_ciudad
  before insert on public.cotizaciones
  for each row execute function public._asignar_ciudad_por_origen();

drop trigger if exists trg_envios_ciudad on public.envios;
create trigger trg_envios_ciudad
  before insert on public.envios
  for each row execute function public._asignar_ciudad_por_origen();

alter table public.cotizaciones alter column ciudad_id set not null;
alter table public.envios alter column ciudad_id set not null;

create index if not exists idx_envios_ciudad on public.envios (ciudad_id);

-- public.envios usa permisos por columna (0015): la ciudad es visible como el resto de las columnas.
grant select (ciudad_id) on table public.envios to authenticated;

-- Precio con las tarifas de una ciudad
create or replace function public.calcular_precio_ciudad(
  p_ciudad_id uuid,
  p_distancia_m integer,
  p_momento timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_c public.ciudades%rowtype;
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

  select * into v_c from public.ciudades where id = p_ciudad_id;
  if not found then
    raise exception 'Ciudad no encontrada.'
      using errcode = 'P0002';
  end if;

  v_precio_distancia := round((p_distancia_m::numeric / 1000.0) * v_c.tarifa_por_km_centavos)::bigint;
  v_precio_base := greatest(v_c.precio_minimo_centavos, v_precio_distancia);
  v_en_franja := public.esta_en_franja_critica(v_c.franjas_criticas, coalesce(p_momento, now()));
  v_recargo := case when v_en_franja then v_c.recargo_franja_centavos else 0 end;
  v_precio := v_precio_base + v_recargo;
  v_comision := round((v_precio_base::numeric * v_c.porcentaje_comision) / 100.0)::bigint;
  v_ganancia := (v_precio_base - v_comision) + v_recargo;
  v_cargo_cancelacion := least(v_c.cargo_cancelacion_centavos, v_precio_base);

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

revoke all on function public.calcular_precio_ciudad(uuid, integer, timestamptz) from public, anon, authenticated;

-- Compatibilidad: calcular_precio sin ciudad usa la ciudad por defecto (Puerto Iguazú)
create or replace function public.calcular_precio(
  p_distancia_m integer,
  p_momento timestamptz default now()
)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select public.calcular_precio_ciudad(public._ciudad_por_defecto(), p_distancia_m, p_momento);
$$;

-- Ofertas: sólo de la ciudad donde está el Motociclista
create or replace function public.motociclista_en_ciudad_del_envio(
  p_motociclista_id uuid,
  p_envio_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1
    from public.envios e
    join public.ciudades c on c.id = e.ciudad_id
    join public.ubicaciones u on u.motociclista_id = p_motociclista_id
    where e.id = p_envio_id
      and u.punto is not null
      and extensions.ST_Covers(c.zona_servicio, u.punto)
  );
$$;

revoke all on function public.motociclista_en_ciudad_del_envio(uuid, uuid) from public, anon, authenticated;

create or replace function public._ofertas_misma_ciudad()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.estado = 'pendiente'
     and not public.motociclista_en_ciudad_del_envio(new.motociclista_id, new.envio_id) then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ofertas_misma_ciudad on public.ofertas;
create trigger trg_ofertas_misma_ciudad
  before insert on public.ofertas
  for each row execute function public._ofertas_misma_ciudad();

-- Lista pública de ciudades activas (mensaje de fuera de zona y centro del mapa)
create or replace function public.listar_ciudades_activas()
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'codigo', c.codigo,
    'nombre', c.nombre,
    'provincia', c.provincia,
    'centro_lat', c.centro_lat,
    'centro_lng', c.centro_lng,
    'zoom', c.zoom
  ) order by c.nombre), '[]'::jsonb)
  from public.ciudades c
  where c.activa;
$$;

revoke all on function public.listar_ciudades_activas() from public, anon;
grant execute on function public.listar_ciudades_activas() to authenticated;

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
  v_ciudad public.ciudades%rowtype;
  v_punto extensions.geography(Point, 4326);
  v_en_zona boolean;
begin
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COORDENADAS_INVALIDAS', 'message', 'Las coordenadas no son válidas.')
    );
  end if;

  v_punto := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography;
  v_ciudad := public.ciudad_activa_de_punto(v_punto);
  v_en_zona := v_ciudad.id is not null;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'en_zona', v_en_zona,
      'ciudad', case when v_en_zona then jsonb_build_object('id', v_ciudad.id, 'codigo', v_ciudad.codigo, 'nombre', v_ciudad.nombre, 'provincia', v_ciudad.provincia) else null end
    )
  );
end;
$$;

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
  v_ciudad public.ciudades%rowtype;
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
    v_ciudad.id,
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
    v_ciudad.id,
    v_uid,
    v_rol,
    v_estado_inicial,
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
    case when v_rol = 'comercio' then v_ahora else null end
  )
  returning id into v_envio_id;

  if v_rol = 'particular' then
    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
    values (v_envio_id, null, 'pendiente_pago', v_uid, v_rol);

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', v_envio_id,
        'estado', 'pendiente_pago',
        'pin_visible', null,
        'precio_centavos', v_cot.precio_centavos,
        'recargo_centavos', v_cot.recargo_centavos,
        'en_franja_critica', v_cot.en_franja_critica,
        'buscando_desde', null,
        'creado_en', v_ahora
      )
    );
  end if;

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
      'buscando_desde', v_ahora,
      'creado_en', v_ahora
    )
  );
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
  v_en_zona := (public.ciudad_activa_de_punto(v_punto)).id is not null;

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
  v_en_zona := (public.ciudad_activa_de_punto(v_punto)).id is not null;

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
    case when u.punto is not null then (public.ciudad_activa_de_punto(u.punto)).id is not null else null end as en_zona,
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

-- ===== Administrador: ciudades =====

create or replace function public._ciudad_json(p_c public.ciudades)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'id', p_c.id,
    'codigo', p_c.codigo,
    'nombre', p_c.nombre,
    'provincia', p_c.provincia,
    'activa', p_c.activa,
    'centro_lat', p_c.centro_lat,
    'centro_lng', p_c.centro_lng,
    'zoom', p_c.zoom,
    'tarifa_por_km_centavos', p_c.tarifa_por_km_centavos,
    'precio_minimo_centavos', p_c.precio_minimo_centavos,
    'porcentaje_comision', p_c.porcentaje_comision,
    'recargo_franja_centavos', p_c.recargo_franja_centavos,
    'cargo_cancelacion_centavos', p_c.cargo_cancelacion_centavos,
    'franjas_criticas', p_c.franjas_criticas,
    'zona_servicio_geojson', extensions.ST_AsGeoJSON(p_c.zona_servicio::extensions.geometry)::jsonb,
    'zona_area_km2', round((extensions.ST_Area(p_c.zona_servicio) / 1000000.0)::numeric, 4),
    'actualizado_en', p_c.actualizado_en
  );
$$;

revoke all on function public._ciudad_json(public.ciudades) from public, anon, authenticated;

create or replace function public._admin_error(p_code text, p_message text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('ok', false, 'error', jsonb_build_object('code', p_code, 'message', p_message));
$$;

-- ¿Se superpone con otra ciudad activa?
create or replace function public._ciudad_superpuesta(p_ciudad_id uuid, p_zona extensions.geography)
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  select c.nombre
  from public.ciudades c
  where c.activa
    and c.id <> p_ciudad_id
    and extensions.ST_Intersects(c.zona_servicio, p_zona)
    and extensions.ST_Area(extensions.ST_Intersection(c.zona_servicio::extensions.geometry, p_zona::extensions.geometry)::extensions.geography) > 1
  order by c.nombre
  limit 1;
$$;

revoke all on function public._ciudad_superpuesta(uuid, extensions.geography) from public, anon, authenticated;

create or replace function public.admin_listar_ciudades()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
begin
  if auth.uid() is null then
    return public._admin_error('NO_AUTENTICADO', 'Tenés que ingresar para continuar.');
  end if;
  if not public.es_admin() then
    return public._admin_error('NO_AUTORIZADO', 'Solo el administrador puede ver las ciudades.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', coalesce((
      select jsonb_agg(public._ciudad_json(c) order by c.nombre)
      from public.ciudades c
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_listar_ciudades() from public, anon;
grant execute on function public.admin_listar_ciudades() to authenticated;

create or replace function public.admin_crear_ciudad(
  p_codigo text,
  p_nombre text,
  p_provincia text,
  p_centro_lat double precision,
  p_centro_lng double precision,
  p_copiar_tarifas_de uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_codigo text := upper(trim(coalesce(p_codigo, '')));
  v_nombre text := trim(coalesce(p_nombre, ''));
  v_provincia text := trim(coalesce(p_provincia, ''));
  v_base public.ciudades%rowtype;
  v_nueva public.ciudades%rowtype;
  v_zona extensions.geography;
begin
  if v_uid is null then
    return public._admin_error('NO_AUTENTICADO', 'Tenés que ingresar para continuar.');
  end if;
  if not public.es_admin() then
    return public._admin_error('NO_AUTORIZADO', 'Solo el administrador puede crear ciudades.');
  end if;

  if v_codigo !~ '^[A-Z]{3}$' then
    return public._admin_error('CODIGO_INVALIDO', 'El código tiene que tener 3 letras, por ejemplo IGU.');
  end if;
  if char_length(v_nombre) = 0 or char_length(v_nombre) > 80
     or char_length(v_provincia) = 0 or char_length(v_provincia) > 80 then
    return public._admin_error('DATOS_INCOMPLETOS', 'Completá el nombre y la provincia.');
  end if;
  if p_centro_lat is null or p_centro_lng is null
     or p_centro_lat < -56 or p_centro_lat > -21
     or p_centro_lng < -74 or p_centro_lng > -53 then
    return public._admin_error('COORDENADAS_INVALIDAS', 'El centro tiene que estar dentro de la Argentina.');
  end if;
  if exists (select 1 from public.ciudades where codigo = v_codigo) then
    return public._admin_error('CODIGO_REPETIDO', 'Ya existe una ciudad con ese código.');
  end if;

  select * into v_base from public.ciudades where id = p_copiar_tarifas_de;
  if not found then
    return public._admin_error('CIUDAD_BASE_NO_ENCONTRADA', 'Elegí de qué ciudad copiar las tarifas.');
  end if;

  -- Zona inicial: un cuadrado de unos 4 km alrededor del centro; se redibuja después.
  v_zona := extensions.ST_MakeEnvelope(
    p_centro_lng - 0.02, p_centro_lat - 0.02,
    p_centro_lng + 0.02, p_centro_lat + 0.02,
    4326
  )::extensions.geography;

  insert into public.ciudades (
    codigo, nombre, provincia, zona_servicio, centro_lat, centro_lng, zoom, activa,
    tarifa_por_km_centavos, precio_minimo_centavos, porcentaje_comision,
    recargo_franja_centavos, cargo_cancelacion_centavos, franjas_criticas
  )
  values (
    v_codigo, v_nombre, v_provincia, v_zona, p_centro_lat, p_centro_lng, 14, false,
    v_base.tarifa_por_km_centavos, v_base.precio_minimo_centavos, v_base.porcentaje_comision,
    v_base.recargo_franja_centavos, v_base.cargo_cancelacion_centavos, v_base.franjas_criticas
  )
  returning * into v_nueva;

  perform public._registrar_admin_auditoria(
    v_uid, 'crear_ciudad', 'ciudades', v_nueva.id,
    'Alta de ciudad ' || v_codigo,
    jsonb_build_object('codigo', v_codigo, 'nombre', v_nombre, 'copiada_de', v_base.codigo)
  );

  return jsonb_build_object('ok', true, 'data', public._ciudad_json(v_nueva));
end;
$$;

revoke all on function public.admin_crear_ciudad(text, text, text, double precision, double precision, uuid) from public, anon;
grant execute on function public.admin_crear_ciudad(text, text, text, double precision, double precision, uuid) to authenticated;

create or replace function public.admin_actualizar_ciudad(
  p_ciudad_id uuid,
  p_nombre text,
  p_provincia text,
  p_centro_lat double precision,
  p_centro_lng double precision,
  p_zoom integer,
  p_tarifa_por_km_centavos bigint,
  p_precio_minimo_centavos bigint,
  p_porcentaje_comision numeric,
  p_recargo_franja_centavos bigint,
  p_cargo_cancelacion_centavos bigint,
  p_franjas_criticas jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.ciudades%rowtype;
begin
  if v_uid is null then
    return public._admin_error('NO_AUTENTICADO', 'Tenés que ingresar para continuar.');
  end if;
  if not public.es_admin() then
    return public._admin_error('NO_AUTORIZADO', 'Solo el administrador puede editar ciudades.');
  end if;

  if char_length(trim(coalesce(p_nombre, ''))) = 0 or char_length(trim(p_nombre)) > 80
     or char_length(trim(coalesce(p_provincia, ''))) = 0 or char_length(trim(p_provincia)) > 80 then
    return public._admin_error('DATOS_INCOMPLETOS', 'Completá el nombre y la provincia.');
  end if;
  if p_centro_lat is null or p_centro_lng is null
     or p_centro_lat < -56 or p_centro_lat > -21
     or p_centro_lng < -74 or p_centro_lng > -53
     or p_zoom is null or p_zoom < 5 or p_zoom > 18 then
    return public._admin_error('COORDENADAS_INVALIDAS', 'El centro tiene que estar dentro de la Argentina y el zoom entre 5 y 18.');
  end if;
  if p_tarifa_por_km_centavos is null or p_tarifa_por_km_centavos <= 0
     or p_precio_minimo_centavos is null or p_precio_minimo_centavos <= 0
     or p_recargo_franja_centavos is null or p_recargo_franja_centavos < 0
     or p_cargo_cancelacion_centavos is null or p_cargo_cancelacion_centavos < 0 then
    return public._admin_error('PARAMETROS_INVALIDOS', 'Las tarifas deben ser mayores a cero (recargo y cargo pueden ser 0).');
  end if;
  if p_porcentaje_comision is null or p_porcentaje_comision < 0 or p_porcentaje_comision > 100 then
    return public._admin_error('COMISION_INVALIDA', 'El porcentaje de comisión debe estar entre 0 y 100.');
  end if;
  if p_cargo_cancelacion_centavos > p_precio_minimo_centavos then
    return public._admin_error('CARGO_SUPERA_MINIMO', 'El cargo por cancelación no puede superar el precio mínimo.');
  end if;

  begin
    update public.ciudades
    set nombre = trim(p_nombre),
        provincia = trim(p_provincia),
        centro_lat = p_centro_lat,
        centro_lng = p_centro_lng,
        zoom = p_zoom,
        tarifa_por_km_centavos = p_tarifa_por_km_centavos,
        precio_minimo_centavos = p_precio_minimo_centavos,
        porcentaje_comision = round(p_porcentaje_comision, 2),
        recargo_franja_centavos = p_recargo_franja_centavos,
        cargo_cancelacion_centavos = p_cargo_cancelacion_centavos,
        franjas_criticas = coalesce(p_franjas_criticas, '[]'::jsonb)
    where id = p_ciudad_id
    returning * into v_c;
  exception
    when invalid_parameter_value then
      return public._admin_error('FRANJAS_INVALIDAS', sqlerrm);
  end;

  if v_c.id is null then
    return public._admin_error('CIUDAD_NO_ENCONTRADA', 'No encontramos la ciudad.');
  end if;

  perform public._registrar_admin_auditoria(
    v_uid, 'actualizar_ciudad', 'ciudades', v_c.id,
    'Actualización de ciudad ' || v_c.codigo,
    jsonb_build_object(
      'tarifa_por_km_centavos', v_c.tarifa_por_km_centavos,
      'precio_minimo_centavos', v_c.precio_minimo_centavos,
      'porcentaje_comision', v_c.porcentaje_comision,
      'recargo_franja_centavos', v_c.recargo_franja_centavos,
      'cargo_cancelacion_centavos', v_c.cargo_cancelacion_centavos
    )
  );

  return jsonb_build_object('ok', true, 'data', public._ciudad_json(v_c));
end;
$$;

revoke all on function public.admin_actualizar_ciudad(uuid, text, text, double precision, double precision, integer, bigint, bigint, numeric, bigint, bigint, jsonb) from public, anon;
grant execute on function public.admin_actualizar_ciudad(uuid, text, text, double precision, double precision, integer, bigint, bigint, numeric, bigint, bigint, jsonb) to authenticated;

create or replace function public.admin_cambiar_estado_ciudad(
  p_ciudad_id uuid,
  p_activa boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.ciudades%rowtype;
  v_otra text;
begin
  if v_uid is null then
    return public._admin_error('NO_AUTENTICADO', 'Tenés que ingresar para continuar.');
  end if;
  if not public.es_admin() then
    return public._admin_error('NO_AUTORIZADO', 'Solo el administrador puede activar o pausar ciudades.');
  end if;
  if p_activa is null then
    return public._admin_error('PARAMETROS_INVALIDOS', 'Indicá si la ciudad queda activa o pausada.');
  end if;

  select * into v_c from public.ciudades where id = p_ciudad_id for update;
  if not found then
    return public._admin_error('CIUDAD_NO_ENCONTRADA', 'No encontramos la ciudad.');
  end if;

  if p_activa then
    v_otra := public._ciudad_superpuesta(v_c.id, v_c.zona_servicio);
    if v_otra is not null then
      return public._admin_error('ZONA_SUPERPUESTA', format('La zona se superpone con %s. Redibujala antes de activarla.', v_otra));
    end if;
  end if;

  update public.ciudades set activa = p_activa where id = v_c.id returning * into v_c;

  perform public._registrar_admin_auditoria(
    v_uid, case when p_activa then 'activar_ciudad' else 'pausar_ciudad' end, 'ciudades', v_c.id,
    case when p_activa then 'Ciudad activada ' else 'Ciudad pausada ' end || v_c.codigo,
    jsonb_build_object('activa', p_activa)
  );

  return jsonb_build_object('ok', true, 'data', public._ciudad_json(v_c));
end;
$$;

revoke all on function public.admin_cambiar_estado_ciudad(uuid, boolean) from public, anon;
grant execute on function public.admin_cambiar_estado_ciudad(uuid, boolean) to authenticated;

create or replace function public.admin_actualizar_zona_ciudad(
  p_ciudad_id uuid,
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
  v_c public.ciudades%rowtype;
  v_otra text;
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

  select * into v_c from public.ciudades where id = p_ciudad_id for update;
  if not found then
    return public._admin_error('CIUDAD_NO_ENCONTRADA', 'No encontramos la ciudad.');
  end if;

  if v_c.activa then
    v_otra := public._ciudad_superpuesta(v_c.id, v_geog);
    if v_otra is not null then
      return public._admin_error('ZONA_SUPERPUESTA', format('La zona se superpone con %s.', v_otra));
    end if;
  end if;

  update public.ciudades
  set zona_servicio = v_geog
  where id = v_c.id;

  perform public._registrar_admin_auditoria(
    v_uid,
    'actualizar_zona_ciudad',
    'ciudades',
    v_c.id,
    'Actualización de la zona de ' || v_c.codigo,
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

revoke all on function public.admin_actualizar_zona_ciudad(uuid, jsonb) from public, anon;
grant execute on function public.admin_actualizar_zona_ciudad(uuid, jsonb) to authenticated;

-- ===== Configuración: sólo reglas generales (las tarifas y la zona pasan a cada ciudad) =====

drop function if exists public.admin_actualizar_zona_servicio(jsonb);
drop function if exists public.admin_actualizar_config(bigint, bigint, numeric, bigint, bigint, jsonb, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer);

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
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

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
      ubicacion_frescura_seg = p_ubicacion_frescura_seg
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
      'max_intentos_pin', v_cfg.max_intentos_pin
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

revoke all on function public.admin_actualizar_config(integer, integer, integer, integer, integer, integer, integer, integer, integer, integer) from public, anon;
grant execute on function public.admin_actualizar_config(integer, integer, integer, integer, integer, integer, integer, integer, integer, integer) to authenticated;

-- Prueba de punto contra la zona guardada de una ciudad (editor del panel)
create or replace function public.admin_punto_en_ciudad(
  p_ciudad_id uuid,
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
  v_zona extensions.geography;
begin
  if auth.uid() is null then
    return public._admin_error('NO_AUTENTICADO', 'Tenés que ingresar para continuar.');
  end if;
  if not public.es_admin() then
    return public._admin_error('NO_AUTORIZADO', 'Solo el administrador puede probar zonas.');
  end if;
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    return public._admin_error('COORDENADAS_INVALIDAS', 'Las coordenadas no son válidas.');
  end if;

  select zona_servicio into v_zona from public.ciudades where id = p_ciudad_id;
  if v_zona is null then
    return public._admin_error('CIUDAD_NO_ENCONTRADA', 'No encontramos la ciudad.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'en_zona',
      extensions.ST_Covers(v_zona, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography)
    )
  );
end;
$$;

revoke all on function public.admin_punto_en_ciudad(uuid, double precision, double precision) from public, anon;
grant execute on function public.admin_punto_en_ciudad(uuid, double precision, double precision) to authenticated;

-- Funciones internas y de trigger: sin EXECUTE para clientes
revoke all on function public._ciudades_tocar_actualizado() from public, anon, authenticated;
revoke all on function public._asignar_ciudad_por_origen() from public, anon, authenticated;
revoke all on function public._ofertas_misma_ciudad() from public, anon, authenticated;
revoke all on function public._admin_error(text, text) from public, anon, authenticated;
