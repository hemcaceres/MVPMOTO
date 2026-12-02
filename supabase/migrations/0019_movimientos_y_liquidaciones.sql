-- 0019_movimientos_y_liquidaciones.sql
-- F-07 T-001:
-- 1. Tabla public.movimientos estrictamente append-only (sin ON DELETE CASCADE,
--    constraint movimientos_coherencia_tipo, índice único parcial NULLS NOT DISTINCT
--    WHERE tipo <> 'ajuste', RLS solo SELECT y trigger BEFORE UPDATE OR DELETE ERRCODE 42501).
-- 2. Tabla public.liquidaciones (coherencia comercio/motociclista, validación de período
--    cerrado en America/Argentina/Buenos_Aires para transferido_en/facturado_en/pagado_en,
--    EXCLUDE USING gist con opclasses calificadas de extensions y RLS solo SELECT).
-- 3. Preserva intacto GRANT SELECT por columna de 0015 en public.envios.

create table if not exists public.movimientos (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid references public.envios(id) on delete restrict,
  perfil_id uuid references public.perfiles(id) on delete restrict,
  tipo text not null check (tipo in (
    'ganancia_motociclista',
    'comision',
    'cargo_cuenta_corriente',
    'cargo_cancelacion',
    'ajuste'
  )),
  sentido text not null check (sentido in ('debe', 'haber')),
  monto_centavos bigint not null check (monto_centavos > 0),
  nota text,
  creado_en timestamptz not null default now(),
  constraint movimientos_coherencia_tipo check (
    (tipo = 'comision' and perfil_id is null and envio_id is not null and sentido = 'haber')
    or (tipo in ('ganancia_motociclista', 'cargo_cancelacion') and perfil_id is not null and envio_id is not null and sentido = 'haber')
    or (tipo = 'cargo_cuenta_corriente' and perfil_id is not null and envio_id is not null and sentido = 'debe')
    or (tipo = 'ajuste' and char_length(trim(coalesce(nota, ''))) > 0)
  )
);

create unique index if not exists uq_movimientos_envio_tipo_perfil
  on public.movimientos (envio_id, tipo, perfil_id) nulls not distinct
  where tipo <> 'ajuste';

create index if not exists idx_movimientos_perfil_creado
  on public.movimientos (perfil_id, creado_en desc)
  where perfil_id is not null;

create index if not exists idx_movimientos_envio
  on public.movimientos (envio_id)
  where envio_id is not null;

create index if not exists idx_movimientos_tipo_creado
  on public.movimientos (tipo, creado_en desc);

create or replace function public.bloquear_mutacion_movimientos()
returns trigger
language plpgsql
as $$
begin
  raise exception 'public.movimientos es append-only; no se permite modificar ni eliminar asientos.'
    using errcode = '42501';
end;
$$;

revoke execute on function public.bloquear_mutacion_movimientos() from public, anon, authenticated;

drop trigger if exists trg_movimientos_append_only on public.movimientos;
create trigger trg_movimientos_append_only
  before update or delete on public.movimientos
  for each row
  execute function public.bloquear_mutacion_movimientos();

drop trigger if exists trg_movimientos_no_truncate on public.movimientos;
create trigger trg_movimientos_no_truncate
  before truncate on public.movimientos
  for each statement
  execute function public.bloquear_mutacion_movimientos();

revoke all on table public.movimientos from public, anon, authenticated;
grant select on table public.movimientos to authenticated;

alter table public.movimientos enable row level security;

drop policy if exists "movimientos_select_propio_o_admin" on public.movimientos;
create policy "movimientos_select_propio_o_admin"
  on public.movimientos for select
  to authenticated
  using (
    public.es_admin()
    or (perfil_id is not null and perfil_id = auth.uid())
  );

-- 2. Tabla public.liquidaciones
create table if not exists public.liquidaciones (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfiles(id) on delete restrict,
  tipo text not null check (tipo in ('comercio', 'motociclista')),
  periodo daterange not null check (
    not isempty(periodo)
    and lower_inc(periodo)
    and not upper_inc(periodo)
    and not lower_inf(periodo)
    and not upper_inf(periodo)
  ),
  monto_centavos bigint not null check (monto_centavos >= 0),
  transferido_en timestamptz,
  facturado_en timestamptz,
  pagado_en timestamptz,
  referencia text,
  nota text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint liquidaciones_coherencia_tipo check (
    (
      tipo = 'comercio'
      and transferido_en is null
      and lower(periodo) = date_trunc('month', lower(periodo))::date
      and upper(periodo) = (lower(periodo) + interval '1 month')::date
    )
    or (
      tipo = 'motociclista'
      and facturado_en is null
      and pagado_en is null
    )
  ),
  constraint liquidaciones_sin_superposicion exclude using gist (
    perfil_id extensions.gist_uuid_ops with =,
    tipo extensions.gist_text_ops with =,
    periodo with &&
  )
);

create index if not exists idx_liquidaciones_perfil_tipo
  on public.liquidaciones (perfil_id, tipo, creado_en desc);

create or replace function public.validar_y_actualizar_liquidacion()
returns trigger
language plpgsql
as $$
declare
  v_cierre timestamptz;
begin
  v_cierre := (upper(new.periodo)::timestamp at time zone 'America/Argentina/Buenos_Aires');

  if new.transferido_en is not null and new.transferido_en < v_cierre then
    raise exception 'transferido_en no puede ser anterior al cierre del período en America/Argentina/Buenos_Aires.'
      using errcode = '22023';
  end if;

  if new.facturado_en is not null and new.facturado_en < v_cierre then
    raise exception 'facturado_en no puede ser anterior al cierre del período en America/Argentina/Buenos_Aires.'
      using errcode = '22023';
  end if;

  if new.pagado_en is not null and new.pagado_en < v_cierre then
    raise exception 'pagado_en no puede ser anterior al cierre del período en America/Argentina/Buenos_Aires.'
      using errcode = '22023';
  end if;

  new.actualizado_en := now();
  return new;
end;
$$;

revoke execute on function public.validar_y_actualizar_liquidacion() from public, anon, authenticated;

drop trigger if exists trg_liquidaciones_validar_y_actualizar on public.liquidaciones;
create trigger trg_liquidaciones_validar_y_actualizar
  before insert or update on public.liquidaciones
  for each row
  execute function public.validar_y_actualizar_liquidacion();

revoke all on table public.liquidaciones from public, anon, authenticated;
grant select on table public.liquidaciones to authenticated;

alter table public.liquidaciones enable row level security;

drop policy if exists "liquidaciones_select_propio_o_admin" on public.liquidaciones;
create policy "liquidaciones_select_propio_o_admin"
  on public.liquidaciones for select
  to authenticated
  using (
    public.es_admin()
    or perfil_id = auth.uid()
  );
