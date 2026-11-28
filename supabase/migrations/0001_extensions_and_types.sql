-- 0001_extensions_and_types.sql
-- Extensiones requeridas en el esquema extensions y enums de dominio.

create schema if not exists extensions;

create extension if not exists postgis with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema extensions;

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'rol_usuario'
  ) then
    create type public.rol_usuario as enum (
      'comercio',
      'particular',
      'motociclista',
      'admin'
    );
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'estado_envio'
  ) then
    create type public.estado_envio as enum (
      'pendiente_pago',
      'buscando',
      'aceptado',
      'retirado',
      'entregado',
      'no_entregado',
      'cancelado'
    );
  end if;
end
$$;
