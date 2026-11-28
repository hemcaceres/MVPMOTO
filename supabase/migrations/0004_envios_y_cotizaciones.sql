-- 0004_envios_y_cotizaciones.sql
-- Tablas de cotizaciones, envíos, PINes y eventos de envío con RLS estricta.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.cotizaciones (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.perfiles(id) on delete cascade,
  origen_direccion text not null check (char_length(trim(origen_direccion)) > 0),
  origen_punto extensions.geography(Point, 4326) not null,
  destino_direccion text not null check (char_length(trim(destino_direccion)) > 0),
  destino_punto extensions.geography(Point, 4326) not null,
  distancia_m integer not null check (distancia_m > 0),
  duracion_seg integer not null check (duracion_seg >= 0),
  ruta_geojson jsonb not null,
  precio_base_centavos bigint not null check (precio_base_centavos > 0),
  recargo_centavos bigint not null check (recargo_centavos >= 0),
  precio_centavos bigint not null check (precio_centavos > 0),
  comision_centavos bigint not null check (comision_centavos >= 0),
  ganancia_motociclista_centavos bigint not null check (ganancia_motociclista_centavos >= 0),
  cargo_cancelacion_centavos bigint not null check (cargo_cancelacion_centavos >= 0),
  en_franja_critica boolean not null default false,
  expira_en timestamptz not null default (now() + interval '10 minutes'),
  consumida_en timestamptz,
  creado_en timestamptz not null default now(),
  constraint cotizaciones_precio_total_valido check (precio_centavos = precio_base_centavos + recargo_centavos),
  constraint cotizaciones_cargo_le_base check (cargo_cancelacion_centavos <= precio_base_centavos)
);

create table if not exists public.envios (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.perfiles(id),
  tipo_cliente public.rol_usuario not null check (tipo_cliente in ('comercio', 'particular')),
  motociclista_id uuid references public.motociclistas(perfil_id),
  estado public.estado_envio not null,
  origen_direccion text not null check (char_length(trim(origen_direccion)) > 0),
  origen_punto extensions.geography(Point, 4326) not null,
  destino_direccion text not null check (char_length(trim(destino_direccion)) > 0),
  destino_punto extensions.geography(Point, 4326) not null,
  distancia_m integer not null check (distancia_m > 0),
  duracion_seg integer not null check (duracion_seg >= 0),
  ruta_geojson jsonb not null,
  descripcion_paquete text not null check (char_length(trim(descripcion_paquete)) > 0),
  destinatario_nombre text not null check (char_length(trim(destinatario_nombre)) > 0),
  destinatario_telefono text not null check (char_length(trim(destinatario_telefono)) > 0),
  precio_base_centavos bigint not null check (precio_base_centavos > 0),
  recargo_centavos bigint not null check (recargo_centavos >= 0),
  precio_centavos bigint not null check (precio_centavos > 0),
  comision_centavos bigint not null check (comision_centavos >= 0),
  ganancia_motociclista_centavos bigint not null check (ganancia_motociclista_centavos >= 0),
  cargo_cancelacion_centavos bigint not null check (cargo_cancelacion_centavos >= 0),
  en_franja_critica boolean not null default false,
  buscando_desde timestamptz,
  aceptado_en timestamptz,
  retirado_en timestamptz,
  finalizado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint envios_precio_total_valido check (precio_centavos = precio_base_centavos + recargo_centavos),
  constraint envios_cargo_cancelacion_le_base check (cargo_cancelacion_centavos <= precio_base_centavos)
);

create table if not exists public.envio_pines (
  envio_id uuid primary key references public.envios(id) on delete cascade,
  pin_visible text not null check (pin_visible ~ '^[0-9]{4}$'),
  pin_hash text not null check (char_length(trim(pin_hash)) > 0),
  intentos_fallidos integer not null default 0 check (intentos_fallidos >= 0),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.envio_eventos (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references public.envios(id) on delete cascade,
  estado_anterior public.estado_envio,
  estado_nuevo public.estado_envio not null,
  actor_id uuid references public.perfiles(id),
  actor_rol public.rol_usuario,
  motivo text,
  creado_en timestamptz not null default now()
);

-- Índices
create index if not exists idx_cotizaciones_cliente_expira
  on public.cotizaciones (cliente_id, expira_en desc);

create index if not exists idx_envios_cliente_creado
  on public.envios (cliente_id, creado_en desc);

create index if not exists idx_envios_estado_buscando
  on public.envios (estado, buscando_desde)
  where estado = 'buscando';

create index if not exists idx_envios_origen_gist
  on public.envios using gist (origen_punto);

create unique index if not exists uq_envios_motociclista_activo
  on public.envios (motociclista_id)
  where estado in ('aceptado', 'retirado');

create index if not exists idx_envio_eventos_envio_creado
  on public.envio_eventos (envio_id, creado_en asc);

-- Trigger de actualización de timestamp en envios
create or replace function public.actualizar_timestamp_envios()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

drop trigger if exists trg_envios_actualizado_en on public.envios;
create trigger trg_envios_actualizado_en
  before update on public.envios
  for each row
  execute function public.actualizar_timestamp_envios();

-- RLS estricta: habilitada en las 4 tablas, CERO políticas INSERT/UPDATE/DELETE directas
alter table public.cotizaciones enable row level security;
alter table public.envios enable row level security;
alter table public.envio_pines enable row level security;
alter table public.envio_eventos enable row level security;

create policy "cotizaciones_select_dueno_o_admin"
  on public.cotizaciones for select
  to authenticated
  using (cliente_id = auth.uid() or public.es_admin());

create policy "envios_select_dueno_asignado_o_admin"
  on public.envios for select
  to authenticated
  using (
    cliente_id = auth.uid()
    or motociclista_id = auth.uid()
    or public.es_admin()
  );

-- envio_pines: ÚNICAMENTE el Cliente dueño del envío (ni admin, ni motociclista, ni terceros)
create policy "envio_pines_select_solo_cliente_dueno"
  on public.envio_pines for select
  to authenticated
  using (
    exists (
      select 1
      from public.envios e
      where e.id = envio_pines.envio_id
        and e.cliente_id = auth.uid()
    )
  );

create policy "envio_eventos_select_dueno_asignado_o_admin"
  on public.envio_eventos for select
  to authenticated
  using (
    exists (
      select 1
      from public.envios e
      where e.id = envio_eventos.envio_id
        and (
          e.cliente_id = auth.uid()
          or e.motociclista_id = auth.uid()
          or public.es_admin()
        )
    )
  );
