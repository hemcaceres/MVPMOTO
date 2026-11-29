-- 0011_pagos_y_reembolsos.sql
-- Tablas public.pagos y public.reembolsos con idempotencia y RLS estricta (solo SELECT dueño/admin),
-- columnas envios.mp_preference_id y motociclistas.ultima_suspension_fin (protegida en trigger),
-- e índices parciales para pendiente_pago y cancelaciones recientes de motociclistas.

create table if not exists public.pagos (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references public.envios(id) on delete cascade,
  mp_payment_id text not null check (char_length(trim(mp_payment_id)) > 0),
  mp_preference_id text,
  estado text not null check (char_length(trim(estado)) > 0),
  estado_detalle text,
  monto_centavos bigint not null check (monto_centavos > 0),
  moneda text not null default 'ARS' check (char_length(trim(moneda)) > 0),
  es_tardio boolean not null default false,
  es_duplicado boolean not null default false,
  es_monto_divergente boolean not null default false,
  payload_resumen jsonb,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint uq_pagos_mp_payment_id unique (mp_payment_id)
);

create index if not exists idx_pagos_envio_creado
  on public.pagos (envio_id, creado_en desc);

create table if not exists public.reembolsos (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references public.envios(id) on delete cascade,
  pago_id uuid not null references public.pagos(id) on delete cascade,
  motivo text not null check (
    motivo in (
      'expiracion',
      'cancelacion_buscando',
      'cancelacion_aceptado',
      'pago_tardio',
      'pago_duplicado',
      'monto_divergente',
      'admin'
    )
  ),
  monto_centavos bigint not null check (monto_centavos > 0),
  estado text not null default 'pendiente' check (
    estado in ('pendiente', 'procesando', 'aprobado', 'rechazado')
  ),
  idempotency_key text not null check (char_length(trim(idempotency_key)) > 0),
  mp_refund_id text,
  error_detalle text,
  intentos integer not null default 0 check (intentos >= 0),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint uq_reembolsos_idempotency_key unique (idempotency_key),
  constraint uq_reembolsos_pago_motivo unique (pago_id, motivo)
);

create index if not exists idx_reembolsos_envio_creado
  on public.reembolsos (envio_id, creado_en desc);

create index if not exists idx_reembolsos_estado_pendiente
  on public.reembolsos (estado, creado_en asc)
  where estado = 'pendiente';

create or replace function public.actualizar_timestamp_pagos()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

drop trigger if exists trg_pagos_actualizado_en on public.pagos;
create trigger trg_pagos_actualizado_en
  before update on public.pagos
  for each row
  execute function public.actualizar_timestamp_pagos();

create or replace function public.actualizar_timestamp_reembolsos()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

drop trigger if exists trg_reembolsos_actualizado_en on public.reembolsos;
create trigger trg_reembolsos_actualizado_en
  before update on public.reembolsos
  for each row
  execute function public.actualizar_timestamp_reembolsos();

-- Columnas adicionales en envios y motociclistas
alter table public.envios
  add column if not exists mp_preference_id text;

alter table public.motociclistas
  add column if not exists ultima_suspension_fin timestamptz;

-- Endurecer trg_proteger_motociclista para proteger ultima_suspension_fin (DEC-11)
create or replace function public.proteger_motociclista()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user = 'authenticated' and not public.es_admin() then
    if new.datos_privados_completos is distinct from old.datos_privados_completos
       or new.suspendido_admin is distinct from old.suspendido_admin
       or new.suspendido_hasta is distinct from old.suspendido_hasta
       or new.ultima_suspension_fin is distinct from old.ultima_suspension_fin then
      raise exception 'No tenés permiso para modificar estos datos.'
        using errcode = '42501';
    end if;
  end if;
  new.actualizado_en := now();
  return new;
end;
$$;

-- Índices parciales para pendiente_pago y cancelaciones recientes de motociclistas
create index if not exists idx_envios_estado_pendiente_pago
  on public.envios (estado, creado_en)
  where estado = 'pendiente_pago';

create index if not exists idx_envio_eventos_moto_cancelaciones_recientes
  on public.envio_eventos (actor_id, creado_en desc)
  where estado_anterior = 'aceptado'
    and estado_nuevo = 'buscando'
    and actor_rol = 'motociclista';

-- RLS estricta en pagos y reembolsos: 0 políticas de escritura directa; SELECT solo dueño o admin
alter table public.pagos enable row level security;
alter table public.reembolsos enable row level security;

drop policy if exists "pagos_select_dueno_o_admin" on public.pagos;
create policy "pagos_select_dueno_o_admin"
  on public.pagos for select
  to authenticated
  using (
    public.es_admin()
    or exists (
      select 1
      from public.envios e
      where e.id = pagos.envio_id
        and e.cliente_id = auth.uid()
    )
  );

drop policy if exists "reembolsos_select_dueno_o_admin" on public.reembolsos;
create policy "reembolsos_select_dueno_o_admin"
  on public.reembolsos for select
  to authenticated
  using (
    public.es_admin()
    or exists (
      select 1
      from public.envios e
      where e.id = reembolsos.envio_id
        and e.cliente_id = auth.uid()
    )
  );

-- Grants 0008 para funciones de trigger
revoke execute on function public.actualizar_timestamp_pagos() from public, anon, authenticated;
revoke execute on function public.actualizar_timestamp_reembolsos() from public, anon, authenticated;
revoke execute on function public.proteger_motociclista() from public, anon, authenticated;
