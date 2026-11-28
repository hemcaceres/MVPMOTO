-- 0003_auth_and_profile_rpcs.sql
-- RPCs security definer para alta de cuentas sin permitir registro como admin.

create or replace function public.registrar_comercio(
  p_nombre text,
  p_telefono text,
  p_nombre_comercio text,
  p_direccion text,
  p_cuit text,
  p_condicion_iva text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cuit text := regexp_replace(coalesce(p_cuit, ''), '\D', '', 'g');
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
     or char_length(trim(coalesce(p_nombre_comercio, ''))) = 0
     or char_length(trim(coalesce(p_direccion, ''))) = 0
     or char_length(trim(coalesce(p_condicion_iva, ''))) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Completá todos los datos obligatorios del comercio.')
    );
  end if;

  if v_cuit !~ '^[0-9]{11}$' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'CUIT_INVALIDO', 'message', 'El CUIT debe tener 11 números.')
    );
  end if;

  insert into public.perfiles (id, rol, nombre, telefono)
  values (v_uid, 'comercio', trim(p_nombre), nullif(trim(coalesce(p_telefono, '')), ''));

  insert into public.comercios (perfil_id, nombre_comercio, direccion, cuit, condicion_iva)
  values (v_uid, trim(p_nombre_comercio), trim(p_direccion), v_cuit, trim(p_condicion_iva));

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object('perfil_id', v_uid, 'rol', 'comercio')
  );
end;
$$;

create or replace function public.registrar_particular(
  p_nombre text,
  p_telefono text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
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
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Completá tu nombre y teléfono de contacto.')
    );
  end if;

  insert into public.perfiles (id, rol, nombre, telefono)
  values (v_uid, 'particular', trim(p_nombre), trim(p_telefono));

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object('perfil_id', v_uid, 'rol', 'particular')
  );
end;
$$;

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

  if v_path = '' or position(v_uid::text || '/' in v_path) <> 1 then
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

revoke all on function public.registrar_comercio(text, text, text, text, text, text) from public;
revoke all on function public.registrar_particular(text, text) from public;
revoke all on function public.registrar_motociclista(text, text, text, text, text) from public;

grant execute on function public.registrar_comercio(text, text, text, text, text, text) to authenticated;
grant execute on function public.registrar_particular(text, text) to authenticated;
grant execute on function public.registrar_motociclista(text, text, text, text, text) to authenticated;
