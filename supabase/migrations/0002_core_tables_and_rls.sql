-- 0002_core_tables_and_rls.sql
-- Tablas núcleo de cuentas, configuración, ubicaciones, bucket privado y políticas RLS estrictas.

create table if not exists public.config (
  id smallint primary key default 1 check (id = 1),
  tarifa_por_km_centavos bigint not null check (tarifa_por_km_centavos > 0),
  precio_minimo_centavos bigint not null check (precio_minimo_centavos > 0),
  porcentaje_comision numeric(5,2) not null check (porcentaje_comision >= 0 and porcentaje_comision <= 100),
  recargo_franja_centavos bigint not null check (recargo_franja_centavos >= 0),
  cargo_cancelacion_centavos bigint not null check (cargo_cancelacion_centavos >= 0),
  franjas_criticas jsonb not null default '[]'::jsonb,
  radio_inicial_m integer not null check (radio_inicial_m > 0),
  radio_paso_m integer not null check (radio_paso_m > 0),
  radio_paso_minutos integer not null check (radio_paso_minutos > 0),
  expiracion_buscando_minutos integer not null check (expiracion_buscando_minutos > 0),
  expiracion_pendiente_pago_minutos integer not null check (expiracion_pendiente_pago_minutos > 0),
  suspension_umbral_cancelaciones integer not null check (suspension_umbral_cancelaciones > 0),
  suspension_ventana_dias integer not null check (suspension_ventana_dias > 0),
  suspension_duracion_horas integer not null check (suspension_duracion_horas > 0),
  max_intentos_pin integer not null check (max_intentos_pin > 0),
  zona_servicio extensions.geography(Polygon, 4326) not null,
  actualizado_en timestamptz not null default now(),
  constraint config_cargo_cancelacion_le_minimo check (cargo_cancelacion_centavos <= precio_minimo_centavos)
);

-- Valores semilla iniciales (DEC-08) editables por Admin, con polígono inicial de Puerto Iguazú
insert into public.config (
  id,
  tarifa_por_km_centavos,
  precio_minimo_centavos,
  porcentaje_comision,
  recargo_franja_centavos,
  cargo_cancelacion_centavos,
  franjas_criticas,
  radio_inicial_m,
  radio_paso_m,
  radio_paso_minutos,
  expiracion_buscando_minutos,
  expiracion_pendiente_pago_minutos,
  suspension_umbral_cancelaciones,
  suspension_ventana_dias,
  suspension_duracion_horas,
  max_intentos_pin,
  zona_servicio
)
values (
  1,
  120000,
  250000,
  15.00,
  80000,
  100000,
  '[
    {"dias": [1,2,3,4,5], "desde": "20:00", "hasta": "23:59"},
    {"dias": [6,0], "desde": "00:00", "hasta": "23:59"}
  ]'::jsonb,
  2000,
  1000,
  3,
  10,
  30,
  3,
  7,
  24,
  5,
  extensions.ST_GeogFromText(
    'SRID=4326;POLYGON((-54.600 -25.580, -54.600 -25.635, -54.530 -25.635, -54.530 -25.580, -54.600 -25.580))'
  )
)
on conflict (id) do nothing;

create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  rol public.rol_usuario not null,
  nombre text not null check (char_length(trim(nombre)) > 0),
  telefono text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.comercios (
  perfil_id uuid primary key references public.perfiles(id) on delete cascade,
  nombre_comercio text not null check (char_length(trim(nombre_comercio)) > 0),
  direccion text not null check (char_length(trim(direccion)) > 0),
  origen_punto extensions.geography(Point, 4326),
  cuit text not null check (cuit ~ '^[0-9]{11}$'),
  condicion_iva text not null check (char_length(trim(condicion_iva)) > 0),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.motociclistas (
  perfil_id uuid primary key references public.perfiles(id) on delete cascade,
  disponible boolean not null default false,
  datos_privados_completos boolean not null default false,
  suspendido_admin boolean not null default false,
  suspendido_hasta timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.motociclistas_privado (
  perfil_id uuid primary key references public.motociclistas(perfil_id) on delete cascade,
  dni_numero text not null check (dni_numero ~ '^[0-9]{7,9}$'),
  dni_foto_path text not null check (char_length(trim(dni_foto_path)) > 0),
  cvu_cbu text not null check (cvu_cbu ~ '^[0-9]{22}$'),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.ubicaciones (
  motociclista_id uuid primary key references public.motociclistas(perfil_id) on delete cascade,
  punto extensions.geography(Point, 4326) not null,
  rumbo smallint check (rumbo is null or (rumbo >= 0 and rumbo <= 360)),
  actualizado_en timestamptz not null default now()
);

create index if not exists idx_ubicaciones_punto_gist
  on public.ubicaciones using gist (punto);

create index if not exists idx_ubicaciones_actualizado_en
  on public.ubicaciones (actualizado_en desc);

-- Función auxiliar estable sin recursión RLS para verificar si el usuario actual es admin
create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.perfiles
    where id = auth.uid()
      and rol = 'admin'
  );
$$;

-- Trigger de protección anti-escalada de rol en perfiles
create or replace function public.proteger_rol_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.es_admin() then
    if new.rol is distinct from old.rol then
      raise exception 'No tenés permiso para modificar el rol.'
        using errcode = '42501';
    end if;
  end if;
  new.actualizado_en := now();
  return new;
end;
$$;

drop trigger if exists trg_proteger_rol_perfil on public.perfiles;
create trigger trg_proteger_rol_perfil
  before update on public.perfiles
  for each row
  execute function public.proteger_rol_perfil();

-- Habilitar RLS en todas las tablas
alter table public.config enable row level security;
alter table public.perfiles enable row level security;
alter table public.comercios enable row level security;
alter table public.motociclistas enable row level security;
alter table public.motociclistas_privado enable row level security;
alter table public.ubicaciones enable row level security;

-- Políticas para config
create policy "config_select_autenticados"
  on public.config for select
  to authenticated
  using (true);

create policy "config_update_solo_admin"
  on public.config for update
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

-- Políticas para perfiles (INSERT bloqueado directo; solo vía RPCs security definer)
create policy "perfiles_select_propio_o_admin"
  on public.perfiles for select
  to authenticated
  using (id = auth.uid() or public.es_admin());

create policy "perfiles_update_propio_sin_escalar_o_admin"
  on public.perfiles for update
  to authenticated
  using (id = auth.uid() or public.es_admin())
  with check (
    public.es_admin()
    or (
      id = auth.uid()
      and rol = (select p.rol from public.perfiles p where p.id = auth.uid())
    )
  );

-- Políticas para comercios
create policy "comercios_select_propio_o_admin"
  on public.comercios for select
  to authenticated
  using (perfil_id = auth.uid() or public.es_admin());

create policy "comercios_update_propio_o_admin"
  on public.comercios for update
  to authenticated
  using (perfil_id = auth.uid() or public.es_admin())
  with check (perfil_id = auth.uid() or public.es_admin());

-- Políticas para motociclistas
create policy "motociclistas_select_propio_o_admin"
  on public.motociclistas for select
  to authenticated
  using (perfil_id = auth.uid() or public.es_admin());

create policy "motociclistas_update_propio_o_admin"
  on public.motociclistas for update
  to authenticated
  using (perfil_id = auth.uid() or public.es_admin())
  with check (perfil_id = auth.uid() or public.es_admin());

-- Políticas estrictas para motociclistas_privado (AD-8)
create policy "motociclistas_privado_select_propio_o_admin"
  on public.motociclistas_privado for select
  to authenticated
  using (perfil_id = auth.uid() or public.es_admin());

create policy "motociclistas_privado_update_propio_o_admin"
  on public.motociclistas_privado for update
  to authenticated
  using (perfil_id = auth.uid() or public.es_admin())
  with check (perfil_id = auth.uid() or public.es_admin());

-- Políticas para ubicaciones
create policy "ubicaciones_select_propio_o_admin"
  on public.ubicaciones for select
  to authenticated
  using (motociclista_id = auth.uid() or public.es_admin());

create policy "ubicaciones_upsert_propio"
  on public.ubicaciones for insert
  to authenticated
  with check (motociclista_id = auth.uid());

create policy "ubicaciones_update_propio"
  on public.ubicaciones for update
  to authenticated
  using (motociclista_id = auth.uid())
  with check (motociclista_id = auth.uid());

-- Bucket privado dni-documentos (AD-8)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'dni-documentos',
  'dni-documentos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false;

create policy "dni_documentos_insert_propio_prefijo"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'dni-documentos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "dni_documentos_select_solo_admin"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'dni-documentos'
    and public.es_admin()
  );

create policy "dni_documentos_delete_solo_admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'dni-documentos'
    and public.es_admin()
  );
