-- 0033_pagos_motociclistas.sql
-- F-16 (DEC-26): Pagos a motociclistas con cobro centralizado en Mercado Pago.
-- 1. config.costo_mp_porcentaje (informativo para neto de motoEnvios).
-- 2. motociclistas_privado: alias, titular_nombre, cuil_cuit; cvu_cbu pasa a nullable (permite solo alias).
-- 3. motociclistas_datos_cobro_historial (append-only, valores anteriores enmascarados).
-- 4. pagos_motociclista y pagos_motociclista_movimientos (índice único parcial WHERE activo).
-- 5. Ampliación de tareas_salientes.tipo con 'pago_motociclista_confirmado'.
-- 6. RPCs: actualizar_datos_cobro, obtener_datos_cobro, obtener_pagos_motociclista,
--    admin_actualizar_costo_mp, admin_saldos_motociclistas, admin_detalle_saldo_motociclista,
--    admin_cerrar_pago_motociclista, admin_confirmar_pago_motociclista,
--    admin_anular_pago_motociclista, admin_exportar_pagos_motociclistas y obtener_email_perfil.

-- 1. Costo estimado de cobro Mercado Pago (%) en config (solo informativo)
alter table public.config
  add column if not exists costo_mp_porcentaje numeric(5,2) not null default 0
  check (costo_mp_porcentaje >= 0 and costo_mp_porcentaje <= 100);

-- 2. Datos de cobro extendidos en motociclistas_privado
alter table public.motociclistas_privado
  alter column cvu_cbu drop not null;

alter table public.motociclistas_privado
  drop constraint if exists motociclistas_privado_cvu_cbu_check;

alter table public.motociclistas_privado
  add constraint motociclistas_privado_cvu_cbu_check
  check (cvu_cbu is null or cvu_cbu ~ '^[0-9]{22}$');

alter table public.motociclistas_privado
  add column if not exists alias text,
  add column if not exists titular_nombre text,
  add column if not exists cuil_cuit text;

alter table public.motociclistas_privado
  drop constraint if exists motociclistas_privado_alias_check,
  add constraint motociclistas_privado_alias_check
  check (alias is null or alias ~ '^[a-zA-Z0-9.-]{6,20}$');

alter table public.motociclistas_privado
  drop constraint if exists motociclistas_privado_cuil_cuit_check,
  add constraint motociclistas_privado_cuil_cuit_check
  check (cuil_cuit is null or cuil_cuit ~ '^[0-9]{11}$');

-- 3. Ampliar tipo de tareas_salientes para aviso de pago confirmado al motociclista
alter table public.tareas_salientes
  drop constraint if exists tareas_salientes_tipo_check;

alter table public.tareas_salientes
  add constraint tareas_salientes_tipo_check
  check (tipo in ('push_cliente', 'push_oferta', 'push_motociclista', 'push_admin', 'reembolso', 'pago_motociclista_confirmado'));

-- 4. Helpers internos de validación y enmascarado
create or replace function public._validar_cvu_cbu(p_valor text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := trim(coalesce(p_valor, ''));
  w1 int[] := array[7, 1, 3, 9, 7, 1, 3];
  w2 int[] := array[3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];
  s1 int := 0;
  s2 int := 0;
  dv1 int;
  dv2 int;
  i int;
begin
  if v !~ '^[0-9]{22}$' then
    return false;
  end if;

  for i in 1..7 loop
    s1 := s1 + substr(v, i, 1)::int * w1[i];
  end loop;
  dv1 := (10 - (s1 % 10)) % 10;
  if dv1 <> substr(v, 8, 1)::int then
    return false;
  end if;

  for i in 1..13 loop
    s2 := s2 + substr(v, 8 + i, 1)::int * w2[i];
  end loop;
  dv2 := (10 - (s2 % 10)) % 10;
  if dv2 <> substr(v, 22, 1)::int then
    return false;
  end if;

  return true;
end;
$$;

revoke all on function public._validar_cvu_cbu(text) from public, anon, authenticated;

create or replace function public._validar_cuil_cuit(p_valor text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := regexp_replace(coalesce(p_valor, ''), '[^0-9]', '', 'g');
  w int[] := array[5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  s int := 0;
  resto int;
  dv int;
  i int;
begin
  if v !~ '^[0-9]{11}$' then
    return false;
  end if;

  for i in 1..10 loop
    s := s + substr(v, i, 1)::int * w[i];
  end loop;
  resto := s % 11;
  if resto = 0 then
    dv := 0;
  elsif resto = 1 then
    return false;
  else
    dv := 11 - resto;
  end if;

  return dv = substr(v, 11, 1)::int;
end;
$$;

revoke all on function public._validar_cuil_cuit(text) from public, anon, authenticated;

create or replace function public._enmascarar_dato_cobro(p_valor text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_valor is null or char_length(trim(p_valor)) = 0 then null
    when char_length(trim(p_valor)) <= 4 then repeat('*', char_length(trim(p_valor)))
    else '****' || right(trim(p_valor), 4)
  end;
$$;

revoke all on function public._enmascarar_dato_cobro(text) from public, anon, authenticated;

-- 5. Historial append-only de cambios de datos de cobro
create table if not exists public.motociclistas_datos_cobro_historial (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.motociclistas(perfil_id) on delete cascade,
  cambios jsonb not null check (jsonb_typeof(cambios) = 'object'),
  creado_en timestamptz not null default now()
);

create index if not exists idx_moto_datos_cobro_hist_perfil
  on public.motociclistas_datos_cobro_historial (perfil_id, creado_en desc);

create or replace function public.bloquear_mutacion_datos_cobro_historial()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'public.motociclistas_datos_cobro_historial es append-only.'
    using errcode = '42501';
end;
$$;

revoke all on function public.bloquear_mutacion_datos_cobro_historial() from public, anon, authenticated;

drop trigger if exists trg_moto_datos_cobro_hist_append_only on public.motociclistas_datos_cobro_historial;
create trigger trg_moto_datos_cobro_hist_append_only
  before update or delete on public.motociclistas_datos_cobro_historial
  for each row
  execute function public.bloquear_mutacion_datos_cobro_historial();

drop trigger if exists trg_moto_datos_cobro_hist_no_truncate on public.motociclistas_datos_cobro_historial;
create trigger trg_moto_datos_cobro_hist_no_truncate
  before truncate on public.motociclistas_datos_cobro_historial
  for each statement
  execute function public.bloquear_mutacion_datos_cobro_historial();

revoke all on table public.motociclistas_datos_cobro_historial from public, anon, authenticated;
grant select on table public.motociclistas_datos_cobro_historial to authenticated;

alter table public.motociclistas_datos_cobro_historial enable row level security;

drop policy if exists "moto_datos_cobro_hist_select" on public.motociclistas_datos_cobro_historial;
create policy "moto_datos_cobro_hist_select"
  on public.motociclistas_datos_cobro_historial for select
  to authenticated
  using (public.es_admin() or perfil_id = auth.uid());

-- 6. Tablas de cortes/pagos a motociclistas
create table if not exists public.pagos_motociclista (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfiles(id) on delete restrict,
  monto_centavos bigint not null check (monto_centavos > 0),
  hasta timestamptz,
  creado_en timestamptz not null default now(),
  creado_por uuid not null references public.perfiles(id) on delete restrict,
  destino_tipo text not null check (destino_tipo in ('cbu', 'cvu', 'alias')),
  destino_cvu_cbu text check (destino_cvu_cbu is null or destino_cvu_cbu ~ '^[0-9]{22}$'),
  destino_alias text check (destino_alias is null or destino_alias ~ '^[a-zA-Z0-9.-]{6,20}$'),
  destino_titular text not null check (char_length(trim(destino_titular)) > 0),
  destino_cuil_cuit text check (destino_cuil_cuit is null or destino_cuil_cuit ~ '^[0-9]{11}$'),
  estado text not null default 'por_transferir' check (estado in ('por_transferir', 'pagado', 'anulado')),
  referencia_operacion text,
  pagado_en timestamptz,
  pagado_por uuid references public.perfiles(id) on delete restrict,
  anulado_en timestamptz,
  anulado_por uuid references public.perfiles(id) on delete restrict,
  motivo_anulacion text,
  aviso_cambio_datos_en timestamptz,
  constraint pagos_motociclista_destino_check check (
    (destino_tipo in ('cbu', 'cvu') and destino_cvu_cbu is not null)
    or (destino_tipo = 'alias' and destino_alias is not null)
  ),
  constraint pagos_motociclista_pagado_check check (
    estado <> 'pagado' or (pagado_en is not null and char_length(trim(coalesce(referencia_operacion, ''))) > 0)
  ),
  constraint pagos_motociclista_anulado_check check (
    estado <> 'anulado' or (anulado_en is not null and char_length(trim(coalesce(motivo_anulacion, ''))) > 0)
  )
);

create index if not exists idx_pagos_motociclista_perfil_creado
  on public.pagos_motociclista (perfil_id, creado_en desc);

create index if not exists idx_pagos_motociclista_estado
  on public.pagos_motociclista (estado, creado_en desc);

revoke all on table public.pagos_motociclista from public, anon, authenticated;
grant select on table public.pagos_motociclista to authenticated;

alter table public.pagos_motociclista enable row level security;

drop policy if exists "pagos_motociclista_select" on public.pagos_motociclista;
create policy "pagos_motociclista_select"
  on public.pagos_motociclista for select
  to authenticated
  using (public.es_admin() or perfil_id = auth.uid());

create table if not exists public.pagos_motociclista_movimientos (
  pago_id uuid not null references public.pagos_motociclista(id) on delete cascade,
  movimiento_id uuid not null references public.movimientos(id) on delete restrict,
  activo boolean not null default true,
  primary key (pago_id, movimiento_id)
);

create unique index if not exists uq_pagos_moto_mov_activo
  on public.pagos_motociclista_movimientos (movimiento_id)
  where activo;

create index if not exists idx_pagos_moto_mov_pago
  on public.pagos_motociclista_movimientos (pago_id);

revoke all on table public.pagos_motociclista_movimientos from public, anon, authenticated;
grant select on table public.pagos_motociclista_movimientos to authenticated;

alter table public.pagos_motociclista_movimientos enable row level security;

drop policy if exists "pagos_motociclista_mov_select" on public.pagos_motociclista_movimientos;
create policy "pagos_motociclista_mov_select"
  on public.pagos_motociclista_movimientos for select
  to authenticated
  using (
    public.es_admin()
    or exists (
      select 1 from public.pagos_motociclista p
      where p.id = pago_id
        and p.perfil_id = auth.uid()
    )
  );

-- 7. RPC obtener_email_perfil (solo service_role, para fallback email del outbox)
create or replace function public.obtener_email_perfil(p_perfil_id uuid)
returns table (perfil_id uuid, nombre text, email text)
language sql
stable
security definer
set search_path = public, auth, extensions
as $$
  select p.id as perfil_id, p.nombre, u.email::text as email
  from public.perfiles p
  join auth.users u on u.id = p.id
  where p.id = p_perfil_id
    and u.email is not null
    and char_length(trim(u.email)) > 0
  limit 1;
$$;

revoke all on function public.obtener_email_perfil(uuid) from public, anon, authenticated;
grant execute on function public.obtener_email_perfil(uuid) to service_role;

-- 8. Actualizar admin_obtener_config para incluir costo_mp_porcentaje (misma firma)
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
      'usar_google_maps', coalesce(v_cfg.usar_google_maps, false),
      'respaldo_al_limite_gratis', coalesce(v_cfg.respaldo_al_limite_gratis, true),
      'costo_mp_porcentaje', coalesce(v_cfg.costo_mp_porcentaje, 0),
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

revoke all on function public.admin_obtener_config() from public, anon;
grant execute on function public.admin_obtener_config() to authenticated;

-- 9. RPC admin_actualizar_costo_mp(p_porcentaje)
create or replace function public.admin_actualizar_costo_mp(
  p_porcentaje numeric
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede actualizar el costo de Mercado Pago.')
    );
  end if;

  if p_porcentaje is null or p_porcentaje < 0 or p_porcentaje > 100 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PARAMETROS_INVALIDOS', 'message', 'El porcentaje de costo de Mercado Pago debe estar entre 0 y 100.')
    );
  end if;

  update public.config
  set costo_mp_porcentaje = round(p_porcentaje, 2)
  where id = 1
  returning * into v_cfg;

  perform public._registrar_admin_auditoria(
    v_uid,
    'actualizar_costo_mp',
    'config',
    null,
    'Actualización del porcentaje estimado de costo de Mercado Pago',
    jsonb_build_object('costo_mp_porcentaje', v_cfg.costo_mp_porcentaje)
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'costo_mp_porcentaje', v_cfg.costo_mp_porcentaje,
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

revoke all on function public.admin_actualizar_costo_mp(numeric) from public, anon;
grant execute on function public.admin_actualizar_costo_mp(numeric) to authenticated;

-- 10. RPCs Motociclista: obtener_datos_cobro y actualizar_datos_cobro
create or replace function public.obtener_datos_cobro()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_priv public.motociclistas_privado%rowtype;
  v_tipo text;
  v_historial jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para ver tus datos de cobro.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden consultar sus datos de cobro.')
    );
  end if;

  select * into v_priv from public.motociclistas_privado where perfil_id = v_uid;

  if not found then
    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'completos', false,
        'tipo', null,
        'cvu_cbu', null,
        'alias', null,
        'titular_nombre', null,
        'cuil_cuit', null,
        'actualizado_en', null,
        'historial', '[]'::jsonb
      )
    );
  end if;

  v_tipo := case
    when v_priv.cvu_cbu is not null and left(v_priv.cvu_cbu, 3) = '000' then 'cvu'
    when v_priv.cvu_cbu is not null then 'cbu'
    when v_priv.alias is not null then 'alias'
    else null
  end;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', h.id,
      'cambios', h.cambios,
      'creado_en', h.creado_en
    ) order by h.creado_en desc
  ), '[]'::jsonb)
  into v_historial
  from (
    select id, cambios, creado_en
    from public.motociclistas_datos_cobro_historial
    where perfil_id = v_uid
    order by creado_en desc
    limit 20
  ) h;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'completos', (v_priv.cvu_cbu is not null or v_priv.alias is not null) and char_length(trim(coalesce(v_priv.titular_nombre, ''))) > 0,
      'tipo', v_tipo,
      'cvu_cbu', v_priv.cvu_cbu,
      'alias', v_priv.alias,
      'titular_nombre', v_priv.titular_nombre,
      'cuil_cuit', v_priv.cuil_cuit,
      'actualizado_en', v_priv.actualizado_en,
      'historial', v_historial
    )
  );
end;
$$;

revoke all on function public.obtener_datos_cobro() from public, anon;
grant execute on function public.obtener_datos_cobro() to authenticated;

create or replace function public.actualizar_datos_cobro(
  p_cvu_cbu text,
  p_alias text,
  p_titular_nombre text,
  p_cuil_cuit text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_priv public.motociclistas_privado%rowtype;
  v_cvu_cbu text := nullif(regexp_replace(trim(coalesce(p_cvu_cbu, '')), '\s+', '', 'g'), '');
  v_alias text := nullif(trim(coalesce(p_alias, '')), '');
  v_titular text := nullif(trim(coalesce(p_titular_nombre, '')), '');
  v_cuil text := nullif(regexp_replace(trim(coalesce(p_cuil_cuit, '')), '[^0-9]', '', 'g'), '');
  v_tipo text;
  v_cambios jsonb := '{}'::jsonb;
  v_ahora timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para guardar tus datos de cobro.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el motociclista puede editar sus datos de cobro.')
    );
  end if;

  if v_cvu_cbu is null and v_alias is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Ingresá un CBU/CVU o un alias para poder cobrar.')
    );
  end if;

  if v_titular is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'TITULAR_OBLIGATORIO', 'message', 'Ingresá el nombre del titular de la cuenta.')
    );
  end if;

  if v_cvu_cbu is not null and not public._validar_cvu_cbu(v_cvu_cbu) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'CVU_CBU_INVALIDO', 'message', 'El CBU/CVU ingresado no es válido (debe tener 22 dígitos y verificadores correctos).')
    );
  end if;

  if v_alias is not null and v_alias !~ '^[a-zA-Z0-9.-]{6,20}$' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ALIAS_INVALIDO', 'message', 'El alias debe tener entre 6 y 20 caracteres (letras, números, punto o guion).')
    );
  end if;

  if v_cuil is not null and not public._validar_cuil_cuit(v_cuil) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'CUIL_CUIT_INVALIDO', 'message', 'El CUIL/CUIT ingresado no es válido (11 dígitos con verificador correcto).')
    );
  end if;

  select * into v_priv
  from public.motociclistas_privado
  where perfil_id = v_uid
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_PRIVADOS_NO_ENCONTRADOS', 'message', 'Primero completá tu alta de motociclista con DNI.')
    );
  end if;

  if v_priv.cvu_cbu is distinct from v_cvu_cbu then
    v_cambios := v_cambios || jsonb_build_object(
      'cvu_cbu_anterior', public._enmascarar_dato_cobro(v_priv.cvu_cbu),
      'cvu_cbu_nuevo', public._enmascarar_dato_cobro(v_cvu_cbu)
    );
  end if;

  if v_priv.alias is distinct from v_alias then
    v_cambios := v_cambios || jsonb_build_object(
      'alias_anterior', public._enmascarar_dato_cobro(v_priv.alias),
      'alias_nuevo', public._enmascarar_dato_cobro(v_alias)
    );
  end if;

  if v_priv.titular_nombre is distinct from v_titular then
    v_cambios := v_cambios || jsonb_build_object(
      'titular_anterior', public._enmascarar_dato_cobro(v_priv.titular_nombre),
      'titular_nuevo_presente', true
    );
  end if;

  if v_priv.cuil_cuit is distinct from v_cuil then
    v_cambios := v_cambios || jsonb_build_object(
      'cuil_cuit_anterior', public._enmascarar_dato_cobro(v_priv.cuil_cuit),
      'cuil_cuit_nuevo', public._enmascarar_dato_cobro(v_cuil)
    );
  end if;

  update public.motociclistas_privado
  set
    cvu_cbu = v_cvu_cbu,
    alias = v_alias,
    titular_nombre = v_titular,
    cuil_cuit = v_cuil,
    actualizado_en = v_ahora
  where perfil_id = v_uid;

  if v_cambios <> '{}'::jsonb then
    v_cambios := v_cambios || jsonb_build_object('fecha', v_ahora);
    insert into public.motociclistas_datos_cobro_historial (perfil_id, cambios, creado_en)
    values (v_uid, v_cambios, v_ahora);
  end if;

  v_tipo := case
    when v_cvu_cbu is not null and left(v_cvu_cbu, 3) = '000' then 'cvu'
    when v_cvu_cbu is not null then 'cbu'
    else 'alias'
  end;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'completos', true,
      'tipo', v_tipo,
      'cvu_cbu', v_cvu_cbu,
      'alias', v_alias,
      'titular_nombre', v_titular,
      'cuil_cuit', v_cuil,
      'cambio_registrado', v_cambios <> '{}'::jsonb,
      'actualizado_en', v_ahora
    )
  );
end;
$$;

revoke all on function public.actualizar_datos_cobro(text, text, text, text) from public, anon;
grant execute on function public.actualizar_datos_cobro(text, text, text, text) to authenticated;

-- 11. RPC Admin: admin_saldos_motociclistas()
create or replace function public.admin_saldos_motociclistas()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_costo_mp_pct numeric(5,2) := 0;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede ver saldos de motociclistas.')
    );
  end if;

  select coalesce(costo_mp_porcentaje, 0) into v_costo_mp_pct
  from public.config where id = 1;

  with movs_sin_pagar as (
    select
      m.id,
      m.perfil_id,
      m.envio_id,
      m.tipo,
      m.sentido,
      m.monto_centavos,
      m.creado_en,
      case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end as signed_centavos
    from public.movimientos m
    where m.perfil_id is not null
      and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
      and exists (
        select 1
        from public.motociclistas mc
        where mc.perfil_id = m.perfil_id
      )
      and not exists (
        select 1
        from public.pagos_motociclista_movimientos pm
        where pm.movimiento_id = m.id
          and pm.activo = true
      )
      and not exists (
        select 1
        from public.liquidaciones l
        where l.perfil_id = m.perfil_id
          and l.tipo = 'motociclista'
          and l.transferido_en is not null
          and l.periodo @> (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date
      )
  ),
  envios_unicos as (
    select
      ms.perfil_id,
      ms.envio_id,
      sum(ms.signed_centavos)::bigint as moto_envio_centavos,
      e.tipo_cliente,
      e.estado as estado_final,
      e.precio_centavos,
      e.cargo_cancelacion_centavos,
      e.comision_centavos,
      coalesce(e.finalizado_en, max(ms.creado_en)) as fecha_ref,
      case
        when e.estado = 'cancelado' then coalesce(e.cargo_cancelacion_centavos, 0)
        else coalesce(e.precio_centavos, 0)
      end as cobrado_centavos,
      case
        when e.estado = 'cancelado' then 0::bigint
        else coalesce(e.comision_centavos, 0)
      end as comision_envio_centavos,
      e.cliente_id
    from movs_sin_pagar ms
    join public.envios e on e.id = ms.envio_id
    where ms.envio_id is not null
    group by
      ms.perfil_id, ms.envio_id, e.tipo_cliente, e.estado,
      e.precio_centavos, e.cargo_cancelacion_centavos, e.comision_centavos,
      e.finalizado_en, e.cliente_id
  ),
  envios_conciliados as (
    select
      eu.*,
      round(eu.cobrado_centavos * (v_costo_mp_pct / 100.0))::bigint as costo_mp_centavos,
      case
        when eu.tipo_cliente = 'comercio' then
          case
            when exists (
              select 1 from public.liquidaciones l
              where l.perfil_id = eu.cliente_id
                and l.tipo = 'comercio'
                and l.periodo @> (eu.fecha_ref at time zone 'America/Argentina/Buenos_Aires')::date
                and l.pagado_en is not null
            ) then 'cc_pagado'
            when exists (
              select 1 from public.liquidaciones l
              where l.perfil_id = eu.cliente_id
                and l.tipo = 'comercio'
                and l.periodo @> (eu.fecha_ref at time zone 'America/Argentina/Buenos_Aires')::date
                and l.facturado_en is not null
            ) then 'cc_facturado'
            else 'cc_pendiente'
          end
        else
          coalesce((
            select
              case
                when coalesce(rem.total_rem, 0) >= pg.monto_centavos then 'reembolso_total'
                when coalesce(rem.total_rem, 0) > 0 then 'reembolso_parcial'
                else 'cobrado'
              end
            from public.pagos pg
            left join lateral (
              select sum(r.monto_centavos)::bigint as total_rem
              from public.reembolsos r
              where r.pago_id = pg.id
                and r.estado = 'aprobado'
            ) rem on true
            where pg.envio_id = eu.envio_id
              and pg.estado = 'approved'
              and pg.es_tardio = false
              and pg.es_duplicado = false
              and pg.es_monto_divergente = false
            order by pg.creado_en desc
            limit 1
          ), 'sin_cobro_confirmado')
      end as conciliacion_estado
    from envios_unicos eu
  ),
  agg_movs as (
    select
      perfil_id,
      sum(signed_centavos)::bigint as saldo_sin_pagar_centavos,
      count(distinct envio_id) filter (where envio_id is not null)::int as cantidad_viajes,
      min(creado_en) as desde_en,
      max(creado_en) filter (where envio_id is not null) as ultimo_viaje_en
    from movs_sin_pagar
    group by perfil_id
  ),
  agg_envios as (
    select
      perfil_id,
      coalesce(sum(cobrado_centavos), 0)::bigint as cobrado_centavos,
      coalesce(sum(comision_envio_centavos), 0)::bigint as comision_centavos,
      coalesce(sum(costo_mp_centavos), 0)::bigint as costo_mp_centavos,
      coalesce(sum(cobrado_centavos - moto_envio_centavos - costo_mp_centavos), 0)::bigint as neto_plataforma_centavos,
      count(*) filter (where conciliacion_estado in ('reembolso_parcial', 'reembolso_total', 'sin_cobro_confirmado'))::int as envios_a_revisar
    from envios_conciliados
    group by perfil_id
  ),
  agg_pagos_pend as (
    select
      perfil_id,
      count(*)::int as pagos_por_transferir_count
    from public.pagos_motociclista
    where estado = 'por_transferir'
    group by perfil_id
  ),
  agg_rem_post as (
    select
      pm.perfil_id,
      count(distinct r.id)::int as reembolsos_post_pago_count
    from public.pagos_motociclista pm
    join public.pagos_motociclista_movimientos pmm on pmm.pago_id = pm.id and pmm.activo = true
    join public.movimientos m on m.id = pmm.movimiento_id and m.envio_id is not null
    join public.reembolsos r on r.envio_id = m.envio_id
      and r.estado in ('aprobado', 'pendiente', 'procesando')
      and r.creado_en > pm.pagado_en
    where pm.estado = 'pagado'
      and pm.pagado_en is not null
    group by pm.perfil_id
  ),
  perfiles_relevantes as (
    select perfil_id from agg_movs where saldo_sin_pagar_centavos <> 0
    union
    select perfil_id from agg_pagos_pend
    union
    select perfil_id from agg_rem_post
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'perfil_id', p.id,
      'nombre', p.nombre,
      'cantidad_viajes', coalesce(am.cantidad_viajes, 0),
      'saldo_sin_pagar_centavos', coalesce(am.saldo_sin_pagar_centavos, 0),
      'cobrado_centavos', coalesce(ae.cobrado_centavos, 0),
      'comision_centavos', coalesce(ae.comision_centavos, 0),
      'costo_mp_centavos', coalesce(ae.costo_mp_centavos, 0),
      'neto_plataforma_centavos', coalesce(ae.neto_plataforma_centavos, 0),
      'desde_en', am.desde_en,
      'ultimo_viaje_en', am.ultimo_viaje_en,
      'trabajando_ahora', (
        coalesce(mt.disponible, false)
        or exists (
          select 1 from public.envios e2
          where e2.motociclista_id = p.id
            and e2.estado in ('aceptado', 'retirado')
        )
      ),
      'datos_cobro', jsonb_build_object(
        'completos', (mp.cvu_cbu is not null or mp.alias is not null) and char_length(trim(coalesce(mp.titular_nombre, ''))) > 0,
        'tipo', case
          when mp.cvu_cbu is not null and left(mp.cvu_cbu, 3) = '000' then 'cvu'
          when mp.cvu_cbu is not null then 'cbu'
          when mp.alias is not null then 'alias'
          else null
        end,
        'cvu_cbu', mp.cvu_cbu,
        'alias', mp.alias,
        'titular_nombre', mp.titular_nombre,
        'cuil_cuit', mp.cuil_cuit
      ),
      'ultimo_cambio_datos_en', (
        select case
          when max(h.creado_en) is not null
            and (
              select max(pm.pagado_en)
              from public.pagos_motociclista pm
              where pm.perfil_id = p.id
                and pm.estado = 'pagado'
            ) is distinct from max(h.creado_en)
            and max(h.creado_en) > coalesce((
              select max(pm.pagado_en)
              from public.pagos_motociclista pm
              where pm.perfil_id = p.id
                and pm.estado = 'pagado'
            ), '-infinity'::timestamptz)
          then max(h.creado_en)
          else null
        end
        from public.motociclistas_datos_cobro_historial h
        where h.perfil_id = p.id
      ),
      'envios_a_revisar', coalesce(ae.envios_a_revisar, 0),
      'reembolsos_post_pago_count', coalesce(arp.reembolsos_post_pago_count, 0),
      'pagos_por_transferir_count', coalesce(app.pagos_por_transferir_count, 0)
    )
    order by coalesce(am.saldo_sin_pagar_centavos, 0) desc, p.nombre asc
  ), '[]'::jsonb)
  into v_items
  from perfiles_relevantes pr
  join public.perfiles p on p.id = pr.perfil_id
  join public.motociclistas mt on mt.perfil_id = p.id
  left join public.motociclistas_privado mp on mp.perfil_id = p.id
  left join agg_movs am on am.perfil_id = p.id
  left join agg_envios ae on ae.perfil_id = p.id
  left join agg_pagos_pend app on app.perfil_id = p.id
  left join agg_rem_post arp on arp.perfil_id = p.id;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'costo_mp_porcentaje', v_costo_mp_pct,
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_saldos_motociclistas() from public, anon;
grant execute on function public.admin_saldos_motociclistas() to authenticated;

-- 12. RPC Admin: admin_detalle_saldo_motociclista(p_perfil_id, p_hasta)
create or replace function public.admin_detalle_saldo_motociclista(
  p_perfil_id uuid,
  p_hasta timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_corte timestamptz := coalesce(p_hasta, now());
  v_costo_mp_pct numeric(5,2) := 0;
  v_perfil record;
  v_priv public.motociclistas_privado%rowtype;
  v_ultimo_cambio timestamptz;
  v_asientos jsonb := '[]'::jsonb;
  v_totales jsonb;
  v_reembolsos_post_pago jsonb := '[]'::jsonb;
  v_pagos_recientes jsonb := '[]'::jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede ver el detalle de pagos.')
    );
  end if;

  select p.id, p.nombre, p.rol
  into v_perfil
  from public.perfiles p
  where p.id = p_perfil_id
    and p.rol = 'motociclista'
    and exists (
      select 1 from public.motociclistas mc where mc.perfil_id = p.id
    );

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos ese motociclista.')
    );
  end if;

  select coalesce(costo_mp_porcentaje, 0) into v_costo_mp_pct
  from public.config where id = 1;

  select * into v_priv from public.motociclistas_privado where perfil_id = p_perfil_id;

  select case
    when max(h.creado_en) is not null
      and max(h.creado_en) > coalesce((
        select max(pm.pagado_en)
        from public.pagos_motociclista pm
        where pm.perfil_id = p_perfil_id
          and pm.estado = 'pagado'
      ), '-infinity'::timestamptz)
    then max(h.creado_en)
    else null
  end
  into v_ultimo_cambio
  from public.motociclistas_datos_cobro_historial h
  where h.perfil_id = p_perfil_id;

  with movs_sin_pagar as (
    select
      m.id,
      m.envio_id,
      m.tipo,
      m.sentido,
      m.monto_centavos,
      m.nota,
      m.creado_en,
      case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end as signed_centavos
    from public.movimientos m
    where m.perfil_id = p_perfil_id
      and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
      and m.creado_en <= v_corte
      and not exists (
        select 1
        from public.pagos_motociclista_movimientos pm
        where pm.movimiento_id = m.id
          and pm.activo = true
      )
      and not exists (
        select 1
        from public.liquidaciones l
        where l.perfil_id = m.perfil_id
          and l.tipo = 'motociclista'
          and l.transferido_en is not null
          and l.periodo @> (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date
      )
  ),
  por_envio as (
    select
      ms.envio_id,
      min(ms.creado_en) as fecha,
      to_char(timezone('America/Argentina/Buenos_Aires', coalesce(e.finalizado_en, min(ms.creado_en))), 'YYYY-MM-DD') as dia_ba,
      'ME-' || upper(left(replace(e.id::text, '-', ''), 8)) as numero_comprobante,
      c.nombre as ciudad_nombre,
      e.estado::text as estado_final,
      e.tipo_cliente::text as tipo_cliente,
      e.cliente_id,
      case when e.estado = 'cancelado' then coalesce(e.cargo_cancelacion_centavos, 0) else coalesce(e.precio_centavos, 0) end::bigint as cobrado_centavos,
      case when e.estado = 'cancelado' then 0::bigint else coalesce(e.comision_centavos, 0) end::bigint as comision_centavos,
      coalesce(sum(ms.signed_centavos) filter (where ms.tipo = 'ganancia_motociclista'), 0)::bigint as moto_centavos,
      case when e.estado = 'cancelado' then 0::bigint else coalesce(e.recargo_centavos, 0) end::bigint as plus_centavos,
      coalesce(sum(ms.signed_centavos) filter (where ms.tipo = 'cargo_cancelacion'), 0)::bigint as cargo_cancelacion_centavos,
      coalesce(sum(ms.signed_centavos) filter (where ms.tipo = 'ajuste'), 0)::bigint as ajuste_centavos,
      coalesce(sum(ms.signed_centavos), 0)::bigint as total_moto_centavos,
      string_agg(distinct nullif(trim(coalesce(ms.nota, '')), ''), ' · ') as nota,
      coalesce(e.finalizado_en, max(ms.creado_en)) as fecha_ref
    from movs_sin_pagar ms
    join public.envios e on e.id = ms.envio_id
    left join public.ciudades c on c.id = e.ciudad_id
    where ms.envio_id is not null
    group by
      ms.envio_id, e.id, c.nombre, e.estado, e.tipo_cliente, e.cliente_id,
      e.precio_centavos, e.cargo_cancelacion_centavos, e.comision_centavos,
      e.recargo_centavos, e.finalizado_en
  ),
  por_envio_conciliado as (
    select
      pe.*,
      round(pe.cobrado_centavos * (v_costo_mp_pct / 100.0))::bigint as costo_mp_centavos,
      (pe.cobrado_centavos - pe.total_moto_centavos - round(pe.cobrado_centavos * (v_costo_mp_pct / 100.0))::bigint) as neto_plataforma_centavos,
      case
        when pe.tipo_cliente = 'comercio' then
          case
            when exists (
              select 1 from public.liquidaciones l
              where l.perfil_id = pe.cliente_id
                and l.tipo = 'comercio'
                and l.periodo @> (pe.fecha_ref at time zone 'America/Argentina/Buenos_Aires')::date
                and l.pagado_en is not null
            ) then 'cc_pagado'
            when exists (
              select 1 from public.liquidaciones l
              where l.perfil_id = pe.cliente_id
                and l.tipo = 'comercio'
                and l.periodo @> (pe.fecha_ref at time zone 'America/Argentina/Buenos_Aires')::date
                and l.facturado_en is not null
            ) then 'cc_facturado'
            else 'cc_pendiente'
          end
        else
          coalesce((
            select
              case
                when coalesce(rem.total_rem, 0) >= pg.monto_centavos then 'reembolso_total'
                when coalesce(rem.total_rem, 0) > 0 then 'reembolso_parcial'
                else 'cobrado'
              end
            from public.pagos pg
            left join lateral (
              select sum(r.monto_centavos)::bigint as total_rem
              from public.reembolsos r
              where r.pago_id = pg.id
                and r.estado = 'aprobado'
            ) rem on true
            where pg.envio_id = pe.envio_id
              and pg.estado = 'approved'
              and pg.es_tardio = false
              and pg.es_duplicado = false
              and pg.es_monto_divergente = false
            order by pg.creado_en desc
            limit 1
          ), 'sin_cobro_confirmado')
      end as conciliacion_estado,
      coalesce((
        select sum(r.monto_centavos)::bigint
        from public.reembolsos r
        join public.pagos pg on pg.id = r.pago_id
        where r.envio_id = pe.envio_id
          and r.estado = 'aprobado'
          and pg.es_tardio = false
          and pg.es_duplicado = false
          and pg.es_monto_divergente = false
      ), 0)::bigint as reembolso_centavos
    from por_envio pe
  ),
  ajustes_sueltos as (
    select
      null::uuid as envio_id,
      ms.id as movimiento_id,
      ms.creado_en as fecha,
      to_char(timezone('America/Argentina/Buenos_Aires', ms.creado_en), 'YYYY-MM-DD') as dia_ba,
      null::text as numero_comprobante,
      null::text as ciudad_nombre,
      'ajuste'::text as estado_final,
      null::text as tipo_cliente,
      0::bigint as cobrado_centavos,
      0::bigint as comision_centavos,
      0::bigint as moto_centavos,
      0::bigint as plus_centavos,
      0::bigint as cargo_cancelacion_centavos,
      ms.signed_centavos::bigint as ajuste_centavos,
      ms.signed_centavos::bigint as total_moto_centavos,
      0::bigint as costo_mp_centavos,
      (-ms.signed_centavos)::bigint as neto_plataforma_centavos,
      null::text as conciliacion_estado,
      0::bigint as reembolso_centavos,
      true as es_ajuste_sin_envio,
      ms.nota
    from movs_sin_pagar ms
    where ms.envio_id is null
  ),
  filas as (
    select
      envio_id,
      null::uuid as movimiento_id,
      fecha,
      dia_ba,
      numero_comprobante,
      ciudad_nombre,
      estado_final,
      tipo_cliente,
      cobrado_centavos,
      comision_centavos,
      moto_centavos,
      plus_centavos,
      cargo_cancelacion_centavos,
      ajuste_centavos,
      total_moto_centavos,
      costo_mp_centavos,
      neto_plataforma_centavos,
      conciliacion_estado,
      reembolso_centavos,
      false as es_ajuste_sin_envio,
      nota
    from por_envio_conciliado
    union all
    select
      envio_id,
      movimiento_id,
      fecha,
      dia_ba,
      numero_comprobante,
      ciudad_nombre,
      estado_final,
      tipo_cliente,
      cobrado_centavos,
      comision_centavos,
      moto_centavos,
      plus_centavos,
      cargo_cancelacion_centavos,
      ajuste_centavos,
      total_moto_centavos,
      costo_mp_centavos,
      neto_plataforma_centavos,
      conciliacion_estado,
      reembolso_centavos,
      es_ajuste_sin_envio,
      nota
    from ajustes_sueltos
  )
  select
    coalesce(jsonb_agg(
      jsonb_build_object(
        'envio_id', f.envio_id,
        'movimiento_id', f.movimiento_id,
        'fecha', f.fecha,
        'dia_ba', f.dia_ba,
        'numero_comprobante', f.numero_comprobante,
        'ciudad_nombre', f.ciudad_nombre,
        'estado_final', f.estado_final,
        'tipo_cliente', f.tipo_cliente,
        'cobrado_centavos', f.cobrado_centavos,
        'comision_centavos', f.comision_centavos,
        'moto_centavos', f.moto_centavos,
        'plus_centavos', f.plus_centavos,
        'cargo_cancelacion_centavos', f.cargo_cancelacion_centavos,
        'ajuste_centavos', f.ajuste_centavos,
        'total_moto_centavos', f.total_moto_centavos,
        'costo_mp_centavos', f.costo_mp_centavos,
        'neto_plataforma_centavos', f.neto_plataforma_centavos,
        'conciliacion_estado', f.conciliacion_estado,
        'reembolso_centavos', f.reembolso_centavos,
        'es_ajuste_sin_envio', f.es_ajuste_sin_envio,
        'nota', f.nota
      ) order by f.dia_ba desc, f.fecha desc
    ), '[]'::jsonb),
    jsonb_build_object(
      'cantidad_viajes', count(*) filter (where not f.es_ajuste_sin_envio)::int,
      'cobrado_centavos', coalesce(sum(f.cobrado_centavos), 0)::bigint,
      'comision_centavos', coalesce(sum(f.comision_centavos), 0)::bigint,
      'saldo_sin_pagar_centavos', coalesce(sum(f.total_moto_centavos), 0)::bigint,
      'plus_centavos', coalesce(sum(f.plus_centavos), 0)::bigint,
      'cargo_cancelacion_centavos', coalesce(sum(f.cargo_cancelacion_centavos), 0)::bigint,
      'ajuste_centavos', coalesce(sum(f.ajuste_centavos), 0)::bigint,
      'costo_mp_centavos', coalesce(sum(f.costo_mp_centavos), 0)::bigint,
      'neto_plataforma_centavos', coalesce(sum(f.neto_plataforma_centavos), 0)::bigint,
      'costo_mp_porcentaje', v_costo_mp_pct,
      'envios_a_revisar', count(*) filter (
        where not f.es_ajuste_sin_envio
          and f.conciliacion_estado in ('reembolso_parcial', 'reembolso_total', 'sin_cobro_confirmado')
      )::int
    )
  into v_asientos, v_totales
  from filas f;

  -- Reembolsos posteriores a un pago ya confirmado
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'pago_id', rp.pago_id,
      'pago_referencia', rp.referencia_operacion,
      'pago_pagado_en', rp.pagado_en,
      'envio_id', rp.envio_id,
      'numero_comprobante', 'ME-' || upper(left(replace(rp.envio_id::text, '-', ''), 8)),
      'reembolso_id', rp.reembolso_id,
      'reembolso_estado', rp.reembolso_estado,
      'reembolso_monto_centavos', rp.reembolso_monto_centavos,
      'reembolso_creado_en', rp.reembolso_creado_en,
      'motivo', rp.motivo
    ) order by rp.reembolso_creado_en desc
  ), '[]'::jsonb)
  into v_reembolsos_post_pago
  from (
    select distinct on (r.id)
      pm.id as pago_id,
      pm.referencia_operacion,
      pm.pagado_en,
      m.envio_id,
      r.id as reembolso_id,
      r.estado as reembolso_estado,
      r.monto_centavos as reembolso_monto_centavos,
      r.creado_en as reembolso_creado_en,
      r.motivo
    from public.pagos_motociclista pm
    join public.pagos_motociclista_movimientos pmm on pmm.pago_id = pm.id and pmm.activo = true
    join public.movimientos m on m.id = pmm.movimiento_id and m.envio_id is not null
    join public.reembolsos r on r.envio_id = m.envio_id
      and r.estado in ('aprobado', 'pendiente', 'procesando')
      and r.creado_en > pm.pagado_en
    where pm.perfil_id = p_perfil_id
      and pm.estado = 'pagado'
      and pm.pagado_en is not null
    order by r.id, r.creado_en desc
  ) rp;

  -- Pagos recientes (por_transferir, pagado, anulado) con sus viajes
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', pg.id,
      'monto_centavos', pg.monto_centavos,
      'hasta', pg.hasta,
      'creado_en', pg.creado_en,
      'destino_tipo', pg.destino_tipo,
      'destino_cvu_cbu', pg.destino_cvu_cbu,
      'destino_alias', pg.destino_alias,
      'destino_titular', pg.destino_titular,
      'destino_cuil_cuit', pg.destino_cuil_cuit,
      'estado', pg.estado,
      'referencia_operacion', pg.referencia_operacion,
      'pagado_en', pg.pagado_en,
      'anulado_en', pg.anulado_en,
      'motivo_anulacion', pg.motivo_anulacion,
      'aviso_cambio_datos_en', pg.aviso_cambio_datos_en,
      'cantidad_viajes', (
        select count(distinct m2.envio_id)::int
        from public.pagos_motociclista_movimientos pmm2
        join public.movimientos m2 on m2.id = pmm2.movimiento_id
        where pmm2.pago_id = pg.id and m2.envio_id is not null
      ),
      'cantidad_movimientos', (
        select count(distinct pmm2.movimiento_id)::int
        from public.pagos_motociclista_movimientos pmm2
        where pmm2.pago_id = pg.id
      ),
      'reembolsos_post_pago_count', (
        select count(distinct r2.id)::int
        from public.pagos_motociclista_movimientos pmm2
        join public.movimientos m2 on m2.id = pmm2.movimiento_id and m2.envio_id is not null
        join public.reembolsos r2 on r2.envio_id = m2.envio_id
          and r2.estado in ('aprobado', 'pendiente', 'procesando')
          and r2.creado_en > pg.pagado_en
        where pg.estado = 'pagado' and pg.pagado_en is not null and pmm2.pago_id = pg.id and pmm2.activo = true
      )
    ) order by pg.creado_en desc
  ), '[]'::jsonb)
  into v_pagos_recientes
  from (
    select * from public.pagos_motociclista
    where perfil_id = p_perfil_id
    order by creado_en desc
    limit 30
  ) pg;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'perfil_id', v_perfil.id,
      'nombre', v_perfil.nombre,
      'hasta', v_corte,
      'corte_generado_en', v_corte,
      'datos_cobro', jsonb_build_object(
        'completos', (v_priv.cvu_cbu is not null or v_priv.alias is not null) and char_length(trim(coalesce(v_priv.titular_nombre, ''))) > 0,
        'tipo', case
          when v_priv.cvu_cbu is not null and left(v_priv.cvu_cbu, 3) = '000' then 'cvu'
          when v_priv.cvu_cbu is not null then 'cbu'
          when v_priv.alias is not null then 'alias'
          else null
        end,
        'cvu_cbu', v_priv.cvu_cbu,
        'alias', v_priv.alias,
        'titular_nombre', v_priv.titular_nombre,
        'cuil_cuit', v_priv.cuil_cuit
      ),
      'ultimo_cambio_datos_en', v_ultimo_cambio,
      'asientos', v_asientos,
      'totales', v_totales,
      'reembolsos_post_pago', v_reembolsos_post_pago,
      'pagos', v_pagos_recientes
    )
  );
end;
$$;

revoke all on function public.admin_detalle_saldo_motociclista(uuid, timestamptz) from public, anon;
grant execute on function public.admin_detalle_saldo_motociclista(uuid, timestamptz) to authenticated;

-- 13. RPC Admin: admin_cerrar_pago_motociclista(p_perfil_id, p_hasta, p_monto_esperado_centavos)
drop function if exists public.admin_cerrar_pago_motociclista(uuid, timestamptz);

create or replace function public.admin_cerrar_pago_motociclista(
  p_perfil_id uuid,
  p_hasta timestamptz default null,
  p_monto_esperado_centavos bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_corte timestamptz := coalesce(p_hasta, now());
  v_priv public.motociclistas_privado%rowtype;
  v_ultimo_cambio timestamptz;
  v_destino_tipo text;
  v_titular text;
  v_mov_ids uuid[];
  v_saldo bigint := 0;
  v_pago public.pagos_motociclista%rowtype;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede cerrar pagos a motociclistas.')
    );
  end if;

  if p_perfil_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'Indicá el motociclista.')
    );
  end if;

  if not exists (
    select 1
    from public.motociclistas mc
    join public.perfiles p on p.id = mc.perfil_id
    where mc.perfil_id = p_perfil_id
      and p.rol = 'motociclista'
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos ese motociclista.')
    );
  end if;

  -- Serializa cortes concurrentes para el mismo motociclista
  perform pg_advisory_xact_lock(hashtext('pago_moto:' || p_perfil_id::text));

  select * into v_priv
  from public.motociclistas_privado
  where perfil_id = p_perfil_id;

  v_titular := nullif(trim(coalesce(v_priv.titular_nombre, '')), '');

  if not found or (v_priv.cvu_cbu is null and v_priv.alias is null) or v_titular is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SIN_DATOS_COBRO', 'message', 'El motociclista está sin datos de cobro completos (CBU/CVU o alias y titular).')
    );
  end if;

  v_destino_tipo := case
    when v_priv.cvu_cbu is not null and left(v_priv.cvu_cbu, 3) = '000' then 'cvu'
    when v_priv.cvu_cbu is not null then 'cbu'
    else 'alias'
  end;

  select
    array_agg(m.id),
    coalesce(sum(case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end), 0)::bigint
  into v_mov_ids, v_saldo
  from public.movimientos m
  where m.perfil_id = p_perfil_id
    and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
    and m.creado_en <= v_corte
    and not exists (
      select 1
      from public.pagos_motociclista_movimientos pm
      where pm.movimiento_id = m.id
        and pm.activo = true
    )
    and not exists (
      select 1
      from public.liquidaciones l
      where l.perfil_id = m.perfil_id
        and l.tipo = 'motociclista'
        and l.transferido_en is not null
        and l.periodo @> (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date
    );

  if v_mov_ids is null or array_length(v_mov_ids, 1) is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SALDO_NO_POSITIVO', 'message', 'No hay movimientos sin pagar para cerrar hasta esa fecha.')
    );
  end if;

  if v_saldo < 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SALDO_NO_POSITIVO', 'message', 'No se puede pagar: saldo a favor de motoEnvios.')
    );
  end if;

  if v_saldo = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SALDO_NO_POSITIVO', 'message', 'El saldo sin pagar es cero.')
    );
  end if;

  if p_monto_esperado_centavos is not null and v_saldo <> p_monto_esperado_centavos then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MONTO_CAMBIO', 'message', 'El saldo cambió desde que abriste el detalle. Actualizá la vista antes de cerrar el pago.')
    );
  end if;

  select case
    when max(h.creado_en) is not null
      and max(h.creado_en) > coalesce((
        select max(pm.pagado_en)
        from public.pagos_motociclista pm
        where pm.perfil_id = p_perfil_id
          and pm.estado = 'pagado'
      ), '-infinity'::timestamptz)
    then max(h.creado_en)
    else null
  end
  into v_ultimo_cambio
  from public.motociclistas_datos_cobro_historial h
  where h.perfil_id = p_perfil_id;

  insert into public.pagos_motociclista (
    perfil_id,
    monto_centavos,
    hasta,
    creado_por,
    destino_tipo,
    destino_cvu_cbu,
    destino_alias,
    destino_titular,
    destino_cuil_cuit,
    estado,
    aviso_cambio_datos_en
  )
  values (
    p_perfil_id,
    v_saldo,
    v_corte,
    v_uid,
    v_destino_tipo,
    v_priv.cvu_cbu,
    v_priv.alias,
    v_titular,
    v_priv.cuil_cuit,
    'por_transferir',
    v_ultimo_cambio
  )
  returning * into v_pago;

  insert into public.pagos_motociclista_movimientos (pago_id, movimiento_id, activo)
  select v_pago.id, unnest(v_mov_ids), true;

  perform public._registrar_admin_auditoria(
    v_uid,
    'cerrar_pago_motociclista',
    'pagos_motociclista',
    v_pago.id,
    'Cierre de pago a motociclista',
    jsonb_build_object(
      'perfil_id', p_perfil_id,
      'monto_centavos', v_pago.monto_centavos,
      'hasta', v_corte,
      'destino_tipo', v_pago.destino_tipo,
      'cantidad_movimientos', array_length(v_mov_ids, 1)
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_pago.id,
      'perfil_id', v_pago.perfil_id,
      'monto_centavos', v_pago.monto_centavos,
      'hasta', v_pago.hasta,
      'creado_en', v_pago.creado_en,
      'destino_tipo', v_pago.destino_tipo,
      'destino_cvu_cbu', v_pago.destino_cvu_cbu,
      'destino_alias', v_pago.destino_alias,
      'destino_titular', v_pago.destino_titular,
      'destino_cuil_cuit', v_pago.destino_cuil_cuit,
      'estado', v_pago.estado,
      'aviso_cambio_datos_en', v_pago.aviso_cambio_datos_en,
      'cantidad_movimientos', array_length(v_mov_ids, 1)
    )
  );
end;
$$;

revoke all on function public.admin_cerrar_pago_motociclista(uuid, timestamptz, bigint) from public, anon;
grant execute on function public.admin_cerrar_pago_motociclista(uuid, timestamptz, bigint) to authenticated;

-- 14. RPC Admin: admin_confirmar_pago_motociclista(p_pago_id, p_referencia)
create or replace function public.admin_confirmar_pago_motociclista(
  p_pago_id uuid,
  p_referencia text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_ref text := nullif(trim(coalesce(p_referencia, '')), '');
  v_pago public.pagos_motociclista%rowtype;
  v_ahora timestamptz := now();
  v_monto_texto text;
  v_hasta_texto text;
  v_cuerpo text;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede confirmar pagos.')
    );
  end if;

  if v_ref is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'REFERENCIA_OBLIGATORIA', 'message', 'Ingresá el número de operación de la transferencia.')
    );
  end if;

  select * into v_pago
  from public.pagos_motociclista
  where id = p_pago_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PAGO_NO_ENCONTRADO', 'message', 'No encontramos ese pago.')
    );
  end if;

  if v_pago.estado <> 'por_transferir' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Solo podés confirmar pagos que están por transferir.')
    );
  end if;

  update public.pagos_motociclista
  set
    estado = 'pagado',
    referencia_operacion = v_ref,
    pagado_en = v_ahora,
    pagado_por = v_uid
  where id = p_pago_id
  returning * into v_pago;

  perform public._registrar_admin_auditoria(
    v_uid,
    'confirmar_pago_motociclista',
    'pagos_motociclista',
    v_pago.id,
    'Confirmación de transferencia a motociclista',
    jsonb_build_object(
      'perfil_id', v_pago.perfil_id,
      'monto_centavos', v_pago.monto_centavos,
      'referencia_operacion', v_ref
    )
  );

  -- Mensaje: "Te pagamos $X por tus viajes hasta el DD/MM/AAAA a las HH:MM." (hora Buenos Aires)
  v_monto_texto := '$' || replace(to_char(v_pago.monto_centavos / 100.0, 'FM999G999G999D00'), ',', '.');
  if (v_pago.monto_centavos % 100) = 0 then
    v_monto_texto := '$' || replace(to_char(v_pago.monto_centavos / 100, 'FM999G999G999'), ',', '.');
  end if;
  v_hasta_texto := to_char(timezone('America/Argentina/Buenos_Aires', coalesce(v_pago.hasta, v_pago.creado_en)), 'DD/MM/YYYY "a las" HH24:MI');
  v_cuerpo := format('Te pagamos %s por tus viajes hasta el %s.', v_monto_texto, v_hasta_texto);

  perform public._encolar_tarea_saliente(
    'pago_motociclista_confirmado',
    null,
    v_pago.perfil_id,
    null,
    null,
    jsonb_build_object(
      'evento', 'pago_motociclista_confirmado',
      'titulo', 'motoEnvios — Pago confirmado',
      'cuerpo', v_cuerpo,
      'url', '/motociclista/ganancias',
      'pago_id', v_pago.id,
      'monto_centavos', v_pago.monto_centavos,
      'referencia_operacion', v_ref
    ),
    'pago_motociclista_confirmado:' || v_pago.id::text,
    5
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_pago.id,
      'perfil_id', v_pago.perfil_id,
      'monto_centavos', v_pago.monto_centavos,
      'estado', v_pago.estado,
      'referencia_operacion', v_pago.referencia_operacion,
      'pagado_en', v_pago.pagado_en
    )
  );
end;
$$;

revoke all on function public.admin_confirmar_pago_motociclista(uuid, text) from public, anon;
grant execute on function public.admin_confirmar_pago_motociclista(uuid, text) to authenticated;

-- 15. RPC Admin: admin_anular_pago_motociclista(p_pago_id, p_motivo)
create or replace function public.admin_anular_pago_motociclista(
  p_pago_id uuid,
  p_motivo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_pago public.pagos_motociclista%rowtype;
  v_ahora timestamptz := now();
  v_liberados int := 0;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede anular pagos.')
    );
  end if;

  if v_motivo is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTIVO_OBLIGATORIO', 'message', 'Ingresá un motivo para anular el pago.')
    );
  end if;

  select * into v_pago
  from public.pagos_motociclista
  where id = p_pago_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PAGO_NO_ENCONTRADO', 'message', 'No encontramos ese pago.')
    );
  end if;

  if v_pago.estado = 'pagado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PAGO_YA_PAGADO', 'message', 'No podés anular un pago ya confirmado como pagado.')
    );
  end if;

  if v_pago.estado <> 'por_transferir' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Este pago ya fue anulado.')
    );
  end if;

  update public.pagos_motociclista
  set
    estado = 'anulado',
    anulado_en = v_ahora,
    anulado_por = v_uid,
    motivo_anulacion = v_motivo
  where id = p_pago_id
  returning * into v_pago;

  update public.pagos_motociclista_movimientos
  set activo = false
  where pago_id = p_pago_id
    and activo = true;
  get diagnostics v_liberados = row_count;

  perform public._registrar_admin_auditoria(
    v_uid,
    'anular_pago_motociclista',
    'pagos_motociclista',
    v_pago.id,
    v_motivo,
    jsonb_build_object(
      'perfil_id', v_pago.perfil_id,
      'monto_centavos', v_pago.monto_centavos,
      'movimientos_liberados', v_liberados
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_pago.id,
      'estado', v_pago.estado,
      'anulado_en', v_pago.anulado_en,
      'motivo_anulacion', v_pago.motivo_anulacion,
      'movimientos_liberados', v_liberados
    )
  );
end;
$$;

revoke all on function public.admin_anular_pago_motociclista(uuid, text) from public, anon;
grant execute on function public.admin_anular_pago_motociclista(uuid, text) to authenticated;

-- 16. RPC Admin: admin_exportar_pagos_motociclistas(p_desde, p_hasta) — SIN DNI
create or replace function public.admin_exportar_pagos_motociclistas(
  p_desde date,
  p_hasta date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_inicio timestamptz;
  v_fin timestamptz;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede exportar pagos.')
    );
  end if;

  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'RANGO_INVALIDO', 'message', 'Indicá un rango de fechas válido.')
    );
  end if;

  v_inicio := (p_desde::timestamp at time zone 'America/Argentina/Buenos_Aires');
  v_fin := ((p_hasta + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires');

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', pg.id,
      'nombre', p.nombre,
      'titular_nombre', pg.destino_titular,
      'destino_tipo', pg.destino_tipo,
      'destino_valor', coalesce(pg.destino_cvu_cbu, pg.destino_alias, ''),
      'cuil_cuit', pg.destino_cuil_cuit,
      'monto_centavos', pg.monto_centavos,
      'estado', pg.estado,
      'fecha', coalesce(pg.pagado_en, pg.creado_en),
      'referencia_operacion', pg.referencia_operacion
    ) order by coalesce(pg.pagado_en, pg.creado_en) desc
  ), '[]'::jsonb)
  into v_items
  from public.pagos_motociclista pg
  join public.perfiles p on p.id = pg.perfil_id
  where coalesce(pg.pagado_en, pg.creado_en) >= v_inicio
    and coalesce(pg.pagado_en, pg.creado_en) < v_fin;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'desde', p_desde,
      'hasta', p_hasta,
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_exportar_pagos_motociclistas(date, date) from public, anon;
grant execute on function public.admin_exportar_pagos_motociclistas(date, date) to authenticated;

-- 17. RPC Motociclista: obtener_pagos_motociclista(p_limit, p_offset) — P-06 estricto
-- PROHIBIDO devolver: cobrado_centavos, comision_centavos, costo_mp_centavos,
-- neto_plataforma_centavos, teléfonos, PIN ni datos del cliente.
create or replace function public.obtener_pagos_motociclista(
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_saldo_sin_pagar bigint := 0;
  v_por_transferir bigint := 0;
  v_pagado bigint := 0;
  v_viajes_sin_pagar jsonb := '[]'::jsonb;
  v_pagos jsonb := '[]'::jsonb;
  v_total_pagos int := 0;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para ver tus pagos.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden consultar sus pagos.')
    );
  end if;

  select coalesce(sum(case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end), 0)::bigint
  into v_saldo_sin_pagar
  from public.movimientos m
  where m.perfil_id = v_uid
    and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
    and not exists (
      select 1
      from public.pagos_motociclista_movimientos pm
      where pm.movimiento_id = m.id
        and pm.activo = true
    )
    and not exists (
      select 1
      from public.liquidaciones l
      where l.perfil_id = m.perfil_id
        and l.tipo = 'motociclista'
        and l.transferido_en is not null
        and l.periodo @> (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date
    );

  select
    coalesce(sum(monto_centavos) filter (where estado = 'por_transferir'), 0)::bigint,
    coalesce(sum(monto_centavos) filter (where estado = 'pagado'), 0)::bigint,
    count(*) filter (where estado in ('por_transferir', 'pagado'))::int
  into v_por_transferir, v_pagado, v_total_pagos
  from public.pagos_motociclista
  where perfil_id = v_uid;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'fecha', m.creado_en,
      'dia_ba', to_char(timezone('America/Argentina/Buenos_Aires', m.creado_en), 'YYYY-MM-DD'),
      'numero_comprobante', case when e.id is not null then 'ME-' || upper(left(replace(e.id::text, '-', ''), 8)) else null end,
      'tipo', m.tipo,
      'estado_final', coalesce(e.estado::text, 'ajuste'),
      'monto_centavos', (case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end)::bigint,
      'plus_centavos', case when m.tipo = 'ganancia_motociclista' and e.id is not null then coalesce(e.recargo_centavos, 0)::bigint else 0::bigint end,
      'es_ajuste', (m.tipo = 'ajuste'),
      'nota', case when m.tipo = 'ajuste' then m.nota else null end
    ) order by m.creado_en desc
  ), '[]'::jsonb)
  into v_viajes_sin_pagar
  from (
    select m.*
    from public.movimientos m
    where m.perfil_id = v_uid
      and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
      and not exists (
        select 1
        from public.pagos_motociclista_movimientos pm
        where pm.movimiento_id = m.id
          and pm.activo = true
      )
      and not exists (
        select 1
        from public.liquidaciones l
        where l.perfil_id = m.perfil_id
          and l.tipo = 'motociclista'
          and l.transferido_en is not null
          and l.periodo @> (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date
      )
    order by m.creado_en desc
    limit 100
  ) m
  left join public.envios e on e.id = m.envio_id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', pg.id,
      'estado', pg.estado,
      'monto_centavos', pg.monto_centavos,
      'hasta', pg.hasta,
      'creado_en', pg.creado_en,
      'pagado_en', pg.pagado_en,
      'referencia_operacion', pg.referencia_operacion,
      'viajes', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'fecha', m2.creado_en,
            'dia_ba', to_char(timezone('America/Argentina/Buenos_Aires', m2.creado_en), 'YYYY-MM-DD'),
            'numero_comprobante', case when e2.id is not null then 'ME-' || upper(left(replace(e2.id::text, '-', ''), 8)) else null end,
            'tipo', m2.tipo,
            'estado_final', coalesce(e2.estado::text, 'ajuste'),
            'monto_centavos', (case when m2.sentido = 'haber' then m2.monto_centavos else -m2.monto_centavos end)::bigint,
            'plus_centavos', case when m2.tipo = 'ganancia_motociclista' and e2.id is not null then coalesce(e2.recargo_centavos, 0)::bigint else 0::bigint end,
            'es_ajuste', (m2.tipo = 'ajuste'),
            'nota', case when m2.tipo = 'ajuste' then m2.nota else null end
          ) order by m2.creado_en desc
        )
        from public.pagos_motociclista_movimientos pmm2
        join public.movimientos m2 on m2.id = pmm2.movimiento_id
        left join public.envios e2 on e2.id = m2.envio_id
        where pmm2.pago_id = pg.id
      ), '[]'::jsonb)
    ) order by coalesce(pg.pagado_en, pg.creado_en) desc
  ), '[]'::jsonb)
  into v_pagos
  from (
    select *
    from public.pagos_motociclista
    where perfil_id = v_uid
      and estado in ('por_transferir', 'pagado')
    order by coalesce(pagado_en, creado_en) desc
    limit v_limit offset v_offset
  ) pg;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'saldo_sin_pagar_centavos', v_saldo_sin_pagar,
      'por_transferir_centavos', v_por_transferir,
      'pagado_centavos', v_pagado,
      'viajes_sin_pagar', v_viajes_sin_pagar,
      'total_pagos', v_total_pagos,
      'pagos', v_pagos
    )
  );
end;
$$;

revoke all on function public.obtener_pagos_motociclista(integer, integer) from public, anon;
grant execute on function public.obtener_pagos_motociclista(integer, integer) to authenticated;
