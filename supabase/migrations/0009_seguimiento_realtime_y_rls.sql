-- 0009_seguimiento_realtime_y_rls.sql
-- Publicación Realtime de envios y ubicaciones (REPLICA IDENTITY DEFAULT),
-- lectura de ubicación del motociclista para el cliente durante envío activo (DEC-07)
-- y restricción de lectura del motociclista en envios a estados aceptado/retirado.

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'envios'
  ) then
    alter publication supabase_realtime add table public.envios;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ubicaciones'
  ) then
    alter publication supabase_realtime add table public.ubicaciones;
  end if;
end;
$$;

drop policy if exists "ubicaciones_select_cliente_envio_activo" on public.ubicaciones;
create policy "ubicaciones_select_cliente_envio_activo"
  on public.ubicaciones for select
  to authenticated
  using (
    exists (
      select 1
      from public.envios e
      where e.motociclista_id = ubicaciones.motociclista_id
        and e.cliente_id = auth.uid()
        and e.estado in ('aceptado', 'retirado')
    )
  );

drop policy if exists "envios_select_dueno_asignado_o_admin" on public.envios;
create policy "envios_select_dueno_asignado_o_admin"
  on public.envios for select
  to authenticated
  using (
    cliente_id = auth.uid()
    or (motociclista_id = auth.uid() and estado in ('aceptado', 'retirado'))
    or public.es_admin()
  );
