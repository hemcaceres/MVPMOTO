-- 0014_err_f01_01_y_permisos_default.sql
-- Remediación ERR-F01-01 (Issue #11 punto 2) + Issue #9 punto 2:
-- 1. Bloquea UPDATE directo desde clientes en public.motociclistas_privado (dni_foto_path, dni_numero, cvu_cbu).
-- 2. Fija privilegios por defecto en esquema public para que nuevas funciones no otorguen EXECUTE
--    automáticamente a PUBLIC, anon ni authenticated.

-- 1. ERR-F01-01: Impedir UPDATE directo de motociclistas_privado desde clientes
drop policy if exists "motociclistas_privado_update_propio_o_admin" on public.motociclistas_privado;

-- 2. Issue #9 punto 2: Revocar EXECUTE por defecto en funciones futuras
-- En PostgreSQL, los privilegios por defecto se combinan (global + por esquema);
-- revocar también en el ámbito global evita que PUBLIC herede EXECUTE implícitamente.
alter default privileges
  revoke execute on functions from public, anon, authenticated;

alter default privileges in schema public
  revoke execute on functions from public, anon, authenticated;
