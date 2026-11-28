-- 0008_hardening_rpc_grants_y_triggers.sql
-- Remediación de revisión PR #4:
-- 1. public.proteger_motociclista() pasa a SECURITY INVOKER para que current_user = 'authenticated'
--    evalúe correctamente bajo PostgREST mientras las RPCs SECURITY DEFINER operan como postgres.
-- 2. Revoca EXECUTE de public, anon, authenticated en funciones internas y triggers.
-- 3. Revoca EXECUTE de public, anon (y asegura GRANT EXECUTE TO authenticated) en RPCs de usuario y helpers RLS.

-- 1. Trigger proteger_motociclista() como SECURITY INVOKER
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
       or new.suspendido_hasta is distinct from old.suspendido_hasta then
      raise exception 'No tenés permiso para modificar estos datos.'
        using errcode = '42501';
    end if;
  end if;
  new.actualizado_en := now();
  return new;
end;
$$;

-- 2. Funciones internas y triggers: sin EXECUTE para public, anon ni authenticated
revoke execute on function public._confirmar_envio_interno(uuid, uuid, public.rol_usuario, public.estado_envio) from public, anon, authenticated;
revoke execute on function public.generar_ofertas(uuid) from public, anon, authenticated;
revoke execute on function public.motociclista_elegible(uuid) from public, anon, authenticated;
revoke execute on function public.radio_busqueda_vigente_m(timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.proteger_motociclista() from public, anon, authenticated;
revoke execute on function public.proteger_rol_perfil() from public, anon, authenticated;
revoke execute on function public.actualizar_timestamp_envios() from public, anon, authenticated;
revoke execute on function public.actualizar_timestamp_ofertas() from public, anon, authenticated;

-- 3. RPCs de usuario y helpers RLS: sin EXECUTE para public ni anon; habilitado para authenticated
revoke execute on function public.es_admin() from public, anon;
grant execute on function public.es_admin() to authenticated;

revoke execute on function public.registrar_comercio(text, text, text, text, text, text) from public, anon;
grant execute on function public.registrar_comercio(text, text, text, text, text, text) to authenticated;

revoke execute on function public.registrar_particular(text, text) from public, anon;
grant execute on function public.registrar_particular(text, text) to authenticated;

revoke execute on function public.registrar_motociclista(text, text, text, text, text) from public, anon;
grant execute on function public.registrar_motociclista(text, text, text, text, text) to authenticated;

revoke execute on function public.esta_en_franja_critica(jsonb, timestamptz) from public, anon;
grant execute on function public.esta_en_franja_critica(jsonb, timestamptz) to authenticated;

revoke execute on function public.calcular_precio(integer, timestamptz) from public, anon;
grant execute on function public.calcular_precio(integer, timestamptz) to authenticated;

revoke execute on function public.punto_en_zona_servicio(double precision, double precision) from public, anon;
grant execute on function public.punto_en_zona_servicio(double precision, double precision) to authenticated;

revoke execute on function public.actualizar_origen_comercio(text, double precision, double precision) from public, anon;
grant execute on function public.actualizar_origen_comercio(text, double precision, double precision) to authenticated;

revoke execute on function public.cotizar_envio(text, double precision, double precision, text, double precision, double precision, integer, integer, jsonb) from public, anon;
grant execute on function public.cotizar_envio(text, double precision, double precision, text, double precision, double precision, integer, integer, jsonb) to authenticated;

revoke execute on function public.crear_envio(uuid, text, text, text) from public, anon;
grant execute on function public.crear_envio(uuid, text, text, text) to authenticated;

revoke execute on function public.obtener_origen_comercio() from public, anon;
grant execute on function public.obtener_origen_comercio() to authenticated;

revoke execute on function public.obtener_destinos_recientes_cliente(integer) from public, anon;
grant execute on function public.obtener_destinos_recientes_cliente(integer) to authenticated;

revoke execute on function public.obtener_envio_cliente(uuid) from public, anon;
grant execute on function public.obtener_envio_cliente(uuid) to authenticated;

revoke execute on function public.actualizar_disponibilidad_y_ubicacion(boolean, double precision, double precision, smallint) from public, anon;
grant execute on function public.actualizar_disponibilidad_y_ubicacion(boolean, double precision, double precision, smallint) to authenticated;

revoke execute on function public.reportar_ubicacion_motociclista(double precision, double precision, smallint) from public, anon;
grant execute on function public.reportar_ubicacion_motociclista(double precision, double precision, smallint) to authenticated;

revoke execute on function public.obtener_ofertas_cercanas() from public, anon;
grant execute on function public.obtener_ofertas_cercanas() to authenticated;

revoke execute on function public.pasar_oferta(uuid) from public, anon;
grant execute on function public.pasar_oferta(uuid) to authenticated;

revoke execute on function public.aceptar_envio(uuid) from public, anon;
grant execute on function public.aceptar_envio(uuid) to authenticated;

revoke execute on function public.obtener_estado_motociclista() from public, anon;
grant execute on function public.obtener_estado_motociclista() to authenticated;

revoke execute on function public.obtener_envio_activo_motociclista() from public, anon;
grant execute on function public.obtener_envio_activo_motociclista() to authenticated;
