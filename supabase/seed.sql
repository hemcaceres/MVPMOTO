-- seed.sql — Datos 100% sintéticos para entorno local de desarrollo y pruebas.
-- Nunca incluir datos personales reales ni credenciales de producción.

do $$
declare
  v_admin_id uuid := '00000000-0000-4000-8000-000000000001';
  v_comercio_id uuid := '00000000-0000-4000-8000-000000000002';
  v_particular_id uuid := '00000000-0000-4000-8000-000000000003';
  v_moto_id uuid := '00000000-0000-4000-8000-000000000004';
  v_moto2_id uuid := '00000000-0000-4000-8000-000000000005';
  v_pw text := extensions.crypt('TestPassword123!', extensions.gen_salt('bf'));
begin
  insert into auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change
  )
  values
    (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@motomandado.test', v_pw, now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
    (v_comercio_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'comercio@motomandado.test', v_pw, now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
    (v_particular_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'particular@motomandado.test', v_pw, now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
    (v_moto_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'moto1@motomandado.test', v_pw, now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
    (v_moto2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'moto2@motomandado.test', v_pw, now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
  on conflict (id) do nothing;

  insert into auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  )
  values
    (v_admin_id, v_admin_id, 'admin@motomandado.test', jsonb_build_object('sub', v_admin_id::text, 'email', 'admin@motomandado.test'), 'email', now(), now(), now()),
    (v_comercio_id, v_comercio_id, 'comercio@motomandado.test', jsonb_build_object('sub', v_comercio_id::text, 'email', 'comercio@motomandado.test'), 'email', now(), now(), now()),
    (v_particular_id, v_particular_id, 'particular@motomandado.test', jsonb_build_object('sub', v_particular_id::text, 'email', 'particular@motomandado.test'), 'email', now(), now(), now()),
    (v_moto_id, v_moto_id, 'moto1@motomandado.test', jsonb_build_object('sub', v_moto_id::text, 'email', 'moto1@motomandado.test'), 'email', now(), now(), now()),
    (v_moto2_id, v_moto2_id, 'moto2@motomandado.test', jsonb_build_object('sub', v_moto2_id::text, 'email', 'moto2@motomandado.test'), 'email', now(), now(), now())
  on conflict (provider, provider_id) do nothing;

  -- Perfiles sintéticos (incluye primer Admin por seed — DEC-11)
  insert into public.perfiles (id, rol, nombre, telefono)
  values
    (v_admin_id, 'admin', 'Admin Prueba', '+5493757000001'),
    (v_comercio_id, 'comercio', 'Comercio Prueba', '+5493757000002'),
    (v_particular_id, 'particular', 'Particular Prueba', '+5493757000003'),
    (v_moto_id, 'motociclista', 'Motociclista Prueba 1', '+5493757000004'),
    (v_moto2_id, 'motociclista', 'Motociclista Prueba 2', '+5493757000005')
  on conflict (id) do nothing;

  insert into public.comercios (perfil_id, nombre_comercio, direccion, origen_punto, cuit, condicion_iva, cuenta_corriente_estado)
  values (
    v_comercio_id,
    'Farmacia Iguazú Prueba',
    'Av. Victoria Aguirre 100, Puerto Iguazú',
    extensions.ST_GeogFromText('SRID=4326;POINT(-54.5735 -25.5991)'),
    '20000000001',
    'Responsable Inscripto',
    'habilitada'
  )
  on conflict (perfil_id) do nothing;

  insert into public.motociclistas (perfil_id, disponible, datos_privados_completos)
  values
    (v_moto_id, true, true),
    (v_moto2_id, false, true)
  on conflict (perfil_id) do nothing;

  insert into public.motociclistas_privado (perfil_id, dni_numero, dni_foto_path, cvu_cbu)
  values
    (v_moto_id, '00000000', v_moto_id::text || '/dni-frente.png', '0000000000000000000000'),
    (v_moto2_id, '00000001', v_moto2_id::text || '/dni-frente.png', '0000000000000000000001')
  on conflict (perfil_id) do nothing;

  insert into public.ubicaciones (motociclista_id, punto, rumbo)
  values (
    v_moto_id,
    extensions.ST_GeogFromText('SRID=4326;POINT(-54.5740 -25.6000)'),
    90
  )
  on conflict (motociclista_id) do nothing;
end
$$;
