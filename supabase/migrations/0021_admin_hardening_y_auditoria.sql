-- 0021_admin_hardening_y_auditoria.sql
-- F-08 T-001 (Hardening DB y auditoría):
-- 1. Elimina políticas UPDATE directas de admin sobre public.config y public.motociclistas.
-- 2. Trigger BEFORE UPDATE sobre public.config validando schema JSON de franjas_criticas.
-- 3. Constraint en public.liquidaciones: pagado_en >= facturado_en (y facturado_en NOT NULL).
-- 4. Índice único parcial uq_tareas_salientes_reembolso_activa en public.tareas_salientes.
-- 5. Tabla append-only public.admin_auditoria con RLS solo SELECT admin y trigger anti-UPDATE/DELETE/TRUNCATE (42501).
-- 6. Preserva intactos 0014 (motociclistas_privado / default privileges) y 0015 (GRANT SELECT por columna en envios).

-- 1. Canalizar mutaciones admin de config y motociclistas exclusivamente por RPCs SECURITY DEFINER
drop policy if exists "config_update_solo_admin" on public.config;
drop policy if exists "motociclistas_update_solo_admin" on public.motociclistas;
drop policy if exists "motociclistas_update_propio_o_admin" on public.motociclistas;

-- 2. Trigger BEFORE UPDATE en public.config validando franjas_criticas
create or replace function public.validar_config_franjas_criticas()
returns trigger
language plpgsql
as $$
declare
  v_item jsonb;
  v_dias jsonb;
  v_desde text;
  v_hasta text;
  v_total_dias integer;
  v_dias_validos integer;
  v_dias_unicos integer;
begin
  if new.franjas_criticas is null or jsonb_typeof(new.franjas_criticas) <> 'array' then
    raise exception 'franjas_criticas debe ser un arreglo JSON.'
      using errcode = '22023';
  end if;

  if jsonb_array_length(new.franjas_criticas) > 24 then
    raise exception 'franjas_criticas no puede superar 24 bloques.'
      using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(new.franjas_criticas) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Cada elemento de franjas_criticas debe ser un objeto JSON.'
        using errcode = '22023';
    end if;

    if not (v_item ? 'dias' and v_item ? 'desde' and v_item ? 'hasta') then
      raise exception 'Cada franja crítica debe incluir dias, desde y hasta.'
        using errcode = '22023';
    end if;

    v_dias := v_item->'dias';
    if jsonb_typeof(v_dias) <> 'array' or jsonb_array_length(v_dias) = 0 or jsonb_array_length(v_dias) > 7 then
      raise exception 'dias en franjas_criticas debe tener entre 1 y 7 días.'
        using errcode = '22023';
    end if;

    select
      count(*),
      count(*) filter (where jsonb_typeof(d) = 'number' and d::text ~ '^[0-6]$'),
      count(distinct case when jsonb_typeof(d) = 'number' and d::text ~ '^[0-6]$' then d::text::integer end)
    into v_total_dias, v_dias_validos, v_dias_unicos
    from jsonb_array_elements(v_dias) d;

    if v_dias_validos <> v_total_dias or v_dias_unicos <> v_total_dias then
      raise exception 'dias en franjas_criticas debe contener enteros únicos entre 0 y 6.'
        using errcode = '22023';
    end if;

    if jsonb_typeof(v_item->'desde') <> 'string' or jsonb_typeof(v_item->'hasta') <> 'string' then
      raise exception 'desde y hasta en franjas_criticas deben ser texto HH:MM.'
        using errcode = '22023';
    end if;

    v_desde := v_item->>'desde';
    v_hasta := v_item->>'hasta';

    if v_desde !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or v_hasta !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'desde y hasta en franjas_criticas deben tener formato HH:MM válido.'
        using errcode = '22023';
    end if;

    if v_desde = v_hasta then
      raise exception 'desde y hasta en franjas_criticas no pueden ser iguales.'
        using errcode = '22023';
    end if;
  end loop;

  new.actualizado_en := now();
  return new;
end;
$$;

revoke execute on function public.validar_config_franjas_criticas() from public, anon, authenticated;

drop trigger if exists trg_config_validar_franjas_criticas on public.config;
create trigger trg_config_validar_franjas_criticas
  before update on public.config
  for each row
  execute function public.validar_config_franjas_criticas();

-- 3. Constraint en public.liquidaciones: secuencia estricta Pendiente -> Facturado -> Pagado
alter table public.liquidaciones
  drop constraint if exists liquidaciones_pagado_ge_facturado;

alter table public.liquidaciones
  add constraint liquidaciones_pagado_ge_facturado
  check (
    pagado_en is null
    or (facturado_en is not null and pagado_en >= facturado_en)
  );

-- 4. Índice único parcial en public.tareas_salientes para evitar reintentos paralelos de reembolso
create unique index if not exists uq_tareas_salientes_reembolso_activa
  on public.tareas_salientes (reembolso_id)
  where tipo = 'reembolso' and estado in ('pendiente', 'procesando');

-- 5. Tabla append-only public.admin_auditoria
create table if not exists public.admin_auditoria (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.perfiles(id) on delete restrict,
  accion text not null check (char_length(trim(accion)) > 0),
  entidad text not null check (char_length(trim(entidad)) > 0),
  entidad_id uuid,
  motivo text,
  detalle jsonb not null default '{}'::jsonb check (
    jsonb_typeof(detalle) = 'object'
    and not (
      detalle ?| array[
        'pin',
        'pin_visible',
        'pin_hash',
        'telefono',
        'destinatario_telefono',
        'cliente_telefono',
        'motociclista_telefono',
        'dni_numero',
        'dni_foto_path',
        'cvu_cbu'
      ]
    )
  ),
  creado_en timestamptz not null default now()
);

create index if not exists idx_admin_auditoria_creado_en
  on public.admin_auditoria (creado_en desc);

create index if not exists idx_admin_auditoria_entidad
  on public.admin_auditoria (entidad, entidad_id, creado_en desc);

create index if not exists idx_admin_auditoria_admin_id
  on public.admin_auditoria (admin_id, creado_en desc);

create or replace function public.bloquear_mutacion_admin_auditoria()
returns trigger
language plpgsql
as $$
begin
  raise exception 'public.admin_auditoria es append-only; no se permite modificar ni eliminar registros.'
    using errcode = '42501';
end;
$$;

revoke execute on function public.bloquear_mutacion_admin_auditoria() from public, anon, authenticated;

drop trigger if exists trg_admin_auditoria_append_only on public.admin_auditoria;
create trigger trg_admin_auditoria_append_only
  before update or delete on public.admin_auditoria
  for each row
  execute function public.bloquear_mutacion_admin_auditoria();

drop trigger if exists trg_admin_auditoria_no_truncate on public.admin_auditoria;
create trigger trg_admin_auditoria_no_truncate
  before truncate on public.admin_auditoria
  for each statement
  execute function public.bloquear_mutacion_admin_auditoria();

revoke all on table public.admin_auditoria from public, anon, authenticated;
grant select on table public.admin_auditoria to authenticated;

alter table public.admin_auditoria enable row level security;

drop policy if exists "admin_auditoria_select_solo_admin" on public.admin_auditoria;
create policy "admin_auditoria_select_solo_admin"
  on public.admin_auditoria for select
  to authenticated
  using (public.es_admin());
