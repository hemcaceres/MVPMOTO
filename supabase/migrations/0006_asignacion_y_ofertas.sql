-- 0006_asignacion_y_ofertas.sql
-- Endurecimiento VER-001/VER-003, bloqueo de escritura directa en ubicaciones,
-- frescura de ubicación en config, tabla public.ofertas + Realtime e índice DEC-09 #4.

-- 1. Endurecimiento VER-001 en public.motociclistas
drop policy if exists "motociclistas_update_propio_o_admin" on public.motociclistas;
drop policy if exists "motociclistas_update_solo_admin" on public.motociclistas;

create policy "motociclistas_update_solo_admin"
  on public.motociclistas for update
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

create or replace function public.proteger_motociclista()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user = 'authenticated' and not public.es_admin() then
    if new.datos_privados_completos is distinct from old.datos_privados_completos
       or new.suspendido_admin is distinct from old.suspendido_admin
       or new.suspendido_hasta is distinct from old.suspendido_hasta then
      raise exception 'No tenés permiso para modificar estos datos.'
        using errcode = '42501';
    end if;
  end if;
  new.actualizado_en := now();
  return new;
end;
$$;

drop trigger if exists trg_proteger_motociclista on public.motociclistas;
create trigger trg_proteger_motociclista
  before update on public.motociclistas
  for each row
  execute function public.proteger_motociclista();

-- 2. Mejora VER-003 en registrar_motociclista: rechazar '..' en p_dni_foto_path
create or replace function public.registrar_motociclista(
  p_nombre text,
  p_telefono text,
  p_dni_numero text,
  p_dni_foto_path text,
  p_cvu_cbu text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_dni text := regexp_replace(coalesce(p_dni_numero, ''), '\D', '', 'g');
  v_cvu text := regexp_replace(coalesce(p_cvu_cbu, ''), '\D', '', 'g');
  v_path text := trim(coalesce(p_dni_foto_path, ''));
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar antes de completar tu cuenta.')
    );
  end if;

  if exists (select 1 from public.perfiles where id = v_uid) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PERFIL_YA_EXISTE', 'message', 'Tu cuenta ya está registrada.')
    );
  end if;

  if char_length(trim(coalesce(p_nombre, ''))) = 0
     or char_length(trim(coalesce(p_telefono, ''))) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Completá tu nombre y teléfono.')
    );
  end if;

  if v_dni !~ '^[0-9]{7,9}$' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DNI_INVALIDO', 'message', 'Ingresá un número de DNI válido (7 a 9 dígitos).')
    );
  end if;

  if v_cvu !~ '^[0-9]{22}$' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'CVU_INVALIDO', 'message', 'El CVU o CBU debe tener exactamente 22 dígitos.')
    );
  end if;

  if v_path = '' or position(v_uid::text || '/' in v_path) <> 1 or position('..' in v_path) > 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'FOTO_DNI_INVALIDA', 'message', 'Tenés que subir la foto de tu DNI antes de continuar.')
    );
  end if;

  insert into public.perfiles (id, rol, nombre, telefono)
  values (v_uid, 'motociclista', trim(p_nombre), trim(p_telefono));

  insert into public.motociclistas (perfil_id, disponible, datos_privados_completos)
  values (v_uid, false, true);

  insert into public.motociclistas_privado (perfil_id, dni_numero, dni_foto_path, cvu_cbu)
  values (v_uid, v_dni, v_path, v_cvu);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'perfil_id', v_uid,
      'rol', 'motociclista',
      'datos_privados_completos', true
    )
  );
end;
$$;

revoke all on function public.registrar_motociclista(text, text, text, text, text) from public;
grant execute on function public.registrar_motociclista(text, text, text, text, text) to authenticated;

-- 3. Endurecer public.ubicaciones: eliminar escritura directa, solo lectura propia/admin
drop policy if exists "ubicaciones_upsert_propio" on public.ubicaciones;
drop policy if exists "ubicaciones_update_propio" on public.ubicaciones;

-- 4. Frescura de ubicación en config (DEC-11)
alter table public.config
  add column if not exists ubicacion_frescura_seg integer not null default 180
  check (ubicacion_frescura_seg > 0);

-- 5. Tabla public.ofertas con RLS estricta + Realtime
create table if not exists public.ofertas (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references public.envios(id) on delete cascade,
  motociclista_id uuid not null references public.motociclistas(perfil_id) on delete cascade,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'pasada', 'aceptada', 'expirada', 'tomada_por_otro')),
  distancia_al_origen_m integer not null check (distancia_al_origen_m >= 0),
  radio_aplicado_m integer not null check (radio_aplicado_m > 0),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint uq_ofertas_envio_motociclista unique (envio_id, motociclista_id)
);

create index if not exists idx_ofertas_motociclista_creado
  on public.ofertas (motociclista_id, creado_en desc);

create or replace function public.actualizar_timestamp_ofertas()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

drop trigger if exists trg_ofertas_actualizado_en on public.ofertas;
create trigger trg_ofertas_actualizado_en
  before update on public.ofertas
  for each row
  execute function public.actualizar_timestamp_ofertas();

alter table public.ofertas enable row level security;

create policy "ofertas_select_propio_o_admin"
  on public.ofertas for select
  to authenticated
  using (motociclista_id = auth.uid() or public.es_admin());

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ofertas'
  ) then
    alter publication supabase_realtime add table public.ofertas;
  end if;
end;
$$;

-- 6. Índice parcial para exclusión DEC-09 #4 en envio_eventos
create index if not exists idx_envio_eventos_cancelacion_moto
  on public.envio_eventos (envio_id, actor_id)
  where estado_anterior = 'aceptado'
    and estado_nuevo = 'buscando'
    and actor_rol = 'motociclista';
