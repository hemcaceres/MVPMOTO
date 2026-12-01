-- 0017_outbox_y_suscripciones_push.sql
-- Esquema F-06:
-- 1. public.tareas_salientes (outbox transaccional con lease 120 s, idempotencia y RLS admin-only SELECT).
-- 2. public.suscripciones_push (REVOKE ALL para PUBLIC/anon/authenticated; acceso solo vía RPCs SECURITY DEFINER).
-- 3. private.despacho_config (esquema privado para pg_cron -> pg_net sin secretos en git ni seed.sql).
-- 4. Ampliación no destructiva de public.reembolsos.estado agregando 'fallido'.

-- 1. Outbox transaccional public.tareas_salientes
create table if not exists public.tareas_salientes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('push_cliente', 'push_oferta', 'push_motociclista', 'reembolso')),
  envio_id uuid references public.envios(id) on delete cascade,
  destinatario_id uuid references public.perfiles(id) on delete cascade,
  reembolso_id uuid references public.reembolsos(id) on delete cascade,
  oferta_id uuid references public.ofertas(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb check (
    not (
      payload ?| array[
        'pin',
        'pin_visible',
        'telefono',
        'destinatario_telefono',
        'motociclista_telefono',
        'dni_numero',
        'cvu_cbu'
      ]
    )
  ),
  clave_idempotencia text not null check (char_length(trim(clave_idempotencia)) > 0),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'procesando', 'hecha', 'fallida')),
  intentos integer not null default 0 check (intentos >= 0),
  max_intentos integer not null default 5 check (max_intentos > 0),
  disponible_en timestamptz not null default now(),
  bloqueada_hasta timestamptz,
  ultimo_error text,
  procesada_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint uq_tareas_salientes_clave_idempotencia unique (clave_idempotencia)
);

create index if not exists idx_tareas_salientes_pendientes
  on public.tareas_salientes (disponible_en asc, creado_en asc)
  where estado = 'pendiente';

create index if not exists idx_tareas_salientes_lease_vencido
  on public.tareas_salientes (bloqueada_hasta asc)
  where estado = 'procesando';

create index if not exists idx_tareas_salientes_envio
  on public.tareas_salientes (envio_id, creado_en desc)
  where envio_id is not null;

create index if not exists idx_tareas_salientes_reembolso
  on public.tareas_salientes (reembolso_id)
  where reembolso_id is not null;

create or replace function public.actualizar_timestamp_tareas_salientes()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

drop trigger if exists trg_tareas_salientes_actualizado_en on public.tareas_salientes;
create trigger trg_tareas_salientes_actualizado_en
  before update on public.tareas_salientes
  for each row
  execute function public.actualizar_timestamp_tareas_salientes();

alter table public.tareas_salientes enable row level security;

drop policy if exists "tareas_salientes_select_admin" on public.tareas_salientes;
create policy "tareas_salientes_select_admin"
  on public.tareas_salientes for select
  to authenticated
  using (public.es_admin());

-- 2. Suscripciones Web Push (sin exposición directa de p256dh/auth por PostgREST)
create table if not exists public.suscripciones_push (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfiles(id) on delete cascade,
  endpoint text not null check (endpoint ~ '^https://'),
  p256dh text not null check (char_length(trim(p256dh)) > 0),
  auth text not null check (char_length(trim(auth)) > 0),
  user_agent text,
  activa boolean not null default true,
  fallos_consecutivos integer not null default 0 check (fallos_consecutivos >= 0),
  ultimo_envio_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint uq_suscripciones_push_endpoint unique (endpoint)
);

create index if not exists idx_suscripciones_push_perfil_activa
  on public.suscripciones_push (perfil_id)
  where activa = true;

create or replace function public.actualizar_timestamp_suscripciones_push()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

drop trigger if exists trg_suscripciones_push_actualizado_en on public.suscripciones_push;
create trigger trg_suscripciones_push_actualizado_en
  before update on public.suscripciones_push
  for each row
  execute function public.actualizar_timestamp_suscripciones_push();

alter table public.suscripciones_push enable row level security;
revoke all on table public.suscripciones_push from public, anon, authenticated;

-- 3. Configuración privada de despacho para pg_cron -> pg_net (fuera de public/PostgREST)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.despacho_config (
  id smallint primary key default 1 check (id = 1),
  dispatch_url text not null check (dispatch_url ~ '^https?://'),
  dispatch_secret text not null check (char_length(trim(dispatch_secret)) > 0),
  actualizado_en timestamptz not null default now()
);

alter table private.despacho_config enable row level security;
revoke all on table private.despacho_config from public, anon, authenticated;

-- 4. Ampliar CHECK de public.reembolsos.estado agregando 'fallido'
alter table public.reembolsos
  drop constraint if exists reembolsos_estado_check;

alter table public.reembolsos
  add constraint reembolsos_estado_check
  check (estado in ('pendiente', 'procesando', 'aprobado', 'rechazado', 'fallido'));

-- Grants 0008/0014 para funciones de trigger
revoke execute on function public.actualizar_timestamp_tareas_salientes() from public, anon, authenticated;
revoke execute on function public.actualizar_timestamp_suscripciones_push() from public, anon, authenticated;
