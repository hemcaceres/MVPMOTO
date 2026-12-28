-- 0042_f20_calificaciones_ranking.sql
-- F-20: Puntuación y ranking de motociclistas.
-- Sólo aditiva sobre el esquema existente. No modifica ofertas (F-03) ni privacidad de precio/comisión (ERR-F16-04).

-- 1. Tabla public.calificaciones
create table if not exists public.calificaciones (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null unique references public.envios(id) on delete cascade,
  cliente_id uuid not null references public.perfiles(id),
  motociclista_id uuid not null references public.perfiles(id),
  ciudad_id uuid references public.ciudades(id),
  estrellas smallint not null check (estrellas between 1 and 5),
  motivos text[] not null default '{}'::text[],
  comentario text check (comentario is null or char_length(comentario) <= 200),
  comentario_oculto boolean not null default false,
  comentario_oculto_en timestamptz,
  comentario_oculto_por uuid references public.perfiles(id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint calificaciones_motivos_validos check (
    motivos <@ array['llego_tarde', 'mal_trato', 'paquete_danado', 'no_siguio_indicaciones', 'otro']::text[]
  ),
  constraint calificaciones_motivos_solo_bajas check (
    estrellas <= 3 or cardinality(motivos) = 0
  )
);

create index if not exists idx_calificaciones_moto_actualizado
  on public.calificaciones (motociclista_id, actualizado_en desc);

create index if not exists idx_calificaciones_ciudad_moto
  on public.calificaciones (ciudad_id, motociclista_id);

create index if not exists idx_calificaciones_cliente_envio
  on public.calificaciones (cliente_id, envio_id);

-- 2. Tabla public.calificacion_advertencias
create table if not exists public.calificacion_advertencias (
  id uuid primary key default gen_random_uuid(),
  motociclista_id uuid not null references public.perfiles(id),
  nivel text not null check (nivel in ('primera', 'segunda', 'manual')),
  promedio_30d numeric(3,2),
  cantidad_30d integer not null default 0 check (cantidad_30d >= 0),
  motivos_principales text[] not null default '{}'::text[],
  mensaje text not null check (char_length(trim(mensaje)) > 0),
  enviada_por uuid references public.perfiles(id),
  enviada_en timestamptz not null default now(),
  resuelta_en timestamptz
);

create index if not exists idx_calif_adv_moto_enviada
  on public.calificacion_advertencias (motociclista_id, enviada_en desc);

-- 3. RLS estricto: ninguna escritura directa desde anon/authenticated
alter table public.calificaciones enable row level security;
revoke all on table public.calificaciones from public, anon, authenticated;
grant select on table public.calificaciones to authenticated;

drop policy if exists "calificaciones_select_propio_o_admin" on public.calificaciones;
create policy "calificaciones_select_propio_o_admin"
  on public.calificaciones for select
  to authenticated
  using (cliente_id = auth.uid() or public.es_admin());

alter table public.calificacion_advertencias enable row level security;
revoke all on table public.calificacion_advertencias from public, anon, authenticated;
grant select on table public.calificacion_advertencias to authenticated;

drop policy if exists "calificacion_advertencias_select_propio_o_admin" on public.calificacion_advertencias;
create policy "calificacion_advertencias_select_propio_o_admin"
  on public.calificacion_advertencias for select
  to authenticated
  using (motociclista_id = auth.uid() or public.es_admin());

-- 4. Helpers internos
create or replace function public._nombre_corto_motociclista(p_nombre text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_limpio text := trim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_partes text[];
begin
  if v_limpio = '' then
    return 'Motociclista';
  end if;
  v_partes := string_to_array(v_limpio, ' ');
  if array_length(v_partes, 1) >= 2 then
    return v_partes[1] || ' ' || upper(left(v_partes[array_length(v_partes, 1)], 1)) || '.';
  end if;
  return v_partes[1];
end;
$$;

revoke all on function public._nombre_corto_motociclista(text) from public, anon, authenticated;

create or replace function public._motivo_calificacion_consejo(p_motivo text)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_motivo
    when 'llego_tarde' then 'llegadas tarde (salí con margen y avisá si hay demoras)'
    when 'mal_trato' then 'mal trato (mantené un trato cordial en el retiro y la entrega)'
    when 'paquete_danado' then 'paquete dañado (asegurá y protegé bien cada envío)'
    when 'no_siguio_indicaciones' then 'no seguir indicaciones (leé las observaciones antes de retirar y entregar)'
    else 'otros motivos (revisá los comentarios de tus últimos envíos)'
  end;
$$;

revoke all on function public._motivo_calificacion_consejo(text) from public, anon, authenticated;

create or replace function public._numero_envio_corto(p_envio_id uuid, p_ciudad_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select 'ME-'
    || coalesce((select c.codigo from public.ciudades c where c.id = p_ciudad_id), 'XXX')
    || '-'
    || upper(left(replace(p_envio_id::text, '-', ''), 8));
$$;

revoke all on function public._numero_envio_corto(uuid, uuid) from public, anon, authenticated;

-- 5. Evaluación interna de calificaciones bajas (usada al calificar y por pg_cron diario)
create or replace function public._evaluar_calificaciones_bajas(
  p_motociclista_id uuid default null,
  p_ahora timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ahora timestamptz := coalesce(p_ahora, now());
  v_desde timestamptz := v_ahora - interval '30 days';
  v_moto record;
  v_cantidad_30d integer;
  v_promedio_30d numeric(3,2);
  v_motivos text[];
  v_consejos text;
  v_primera public.calificacion_advertencias%rowtype;
  v_tiene_segunda boolean;
  v_adv_id uuid;
  v_admin_id uuid;
  v_mensaje text;
  v_nombre_corto text;
  v_resueltas integer := 0;
  v_primeras integer := 0;
  v_segundas integer := 0;
  v_avisos_admin integer := 0;
begin
  for v_moto in
    select distinct c.motociclista_id
    from public.calificaciones c
    where (p_motociclista_id is null or c.motociclista_id = p_motociclista_id)
  loop
    select
      count(*)::integer,
      round(avg(c.estrellas)::numeric, 2)::numeric(3,2)
    into v_cantidad_30d, v_promedio_30d
    from public.calificaciones c
    where c.motociclista_id = v_moto.motociclista_id
      and c.actualizado_en >= v_desde
      and c.actualizado_en <= v_ahora;

    -- Si mejoró (>= 5 puntuaciones y promedio >= 3.5), cerrar advertencias activas
    if coalesce(v_cantidad_30d, 0) >= 5 and v_promedio_30d >= 3.5 then
      update public.calificacion_advertencias
      set resuelta_en = v_ahora
      where motociclista_id = v_moto.motociclista_id
        and nivel in ('primera', 'segunda')
        and resuelta_en is null;
      if found then
        v_resueltas := v_resueltas + 1;
      end if;
      continue;
    end if;

    -- Sólo actuar si tiene >= 5 puntuaciones y promedio < 3.5 en los últimos 30 días
    if coalesce(v_cantidad_30d, 0) < 5 or v_promedio_30d >= 3.5 then
      continue;
    end if;

    select coalesce(array_agg(m.motivo order by m.cnt desc, m.motivo asc), '{}'::text[])
    into v_motivos
    from (
      select unnest(c.motivos) as motivo, count(*) as cnt
      from public.calificaciones c
      where c.motociclista_id = v_moto.motociclista_id
        and c.actualizado_en >= v_desde
        and c.actualizado_en <= v_ahora
        and c.estrellas <= 3
        and cardinality(c.motivos) > 0
      group by 1
      order by count(*) desc, 1 asc
      limit 3
    ) m;

    if cardinality(v_motivos) > 0 then
      select string_agg(public._motivo_calificacion_consejo(x), '; ')
      into v_consejos
      from unnest(v_motivos) as x;
    else
      v_consejos := null;
    end if;

    select * into v_primera
    from public.calificacion_advertencias
    where motociclista_id = v_moto.motociclista_id
      and nivel = 'primera'
      and resuelta_en is null
    order by enviada_en desc
    limit 1;

    if not found then
      v_mensaje := format(
        'Tu calificación está bajando, tenés que mejorar. En los últimos 30 días promediás %s con %s puntuaciones.',
        replace(to_char(v_promedio_30d, 'FM90.00'), '.', ','),
        v_cantidad_30d
      );
      if v_consejos is not null then
        v_mensaje := v_mensaje || ' Motivos principales y consejos: ' || v_consejos || '.';
      end if;

      insert into public.calificacion_advertencias (
        motociclista_id,
        nivel,
        promedio_30d,
        cantidad_30d,
        motivos_principales,
        mensaje,
        enviada_en
      )
      values (
        v_moto.motociclista_id,
        'primera',
        v_promedio_30d,
        v_cantidad_30d,
        coalesce(v_motivos, '{}'::text[]),
        v_mensaje,
        v_ahora
      )
      returning id into v_adv_id;

      v_primeras := v_primeras + 1;

      -- Aviso por email + push al motociclista (sin datos sensibles ni quién puntuó)
      perform public._encolar_tarea_saliente(
        'aviso_cuenta_corriente',
        null,
        v_moto.motociclista_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'calificacion_advertencia_primera',
          'canal', 'push_y_email',
          'titulo', 'Tu calificación está bajando, tenés que mejorar',
          'cuerpo', v_mensaje,
          'url', '/motociclista/ranking',
          'email_asunto', 'Tu calificación está bajando — motoEnvios',
          'email_pie', 'Podés ver tu puesto y tus comentarios en motoEnvios.'
        ),
        'calif_adv_primera:' || v_adv_id::text,
        5
      );

      select public._nombre_corto_motociclista(p.nombre)
      into v_nombre_corto
      from public.perfiles p
      where p.id = v_moto.motociclista_id;

      -- Aviso al Admin una sola vez por episodio activo
      for v_admin_id in
        select id from public.perfiles where rol = 'admin'
      loop
        perform public._encolar_tarea_saliente(
          'aviso_cuenta_corriente',
          null,
          v_admin_id,
          null,
          null,
          jsonb_build_object(
            'evento', 'calificacion_promedio_bajo_admin',
            'canal', 'push_y_email',
            'titulo', 'Calificación promedio baja en 30 días',
            'cuerpo', format(
              '%s promedia %s con %s puntuaciones en los últimos 30 días. Se le envió la primera advertencia; no se suspendió automáticamente.',
              coalesce(v_nombre_corto, 'Un motociclista'),
              replace(to_char(v_promedio_30d, 'FM90.00'), '.', ','),
              v_cantidad_30d
            ),
            'url', '/admin/ranking',
            'email_asunto', 'Promedio bajo de motociclista — motoEnvios',
            'email_pie', 'Podés revisar el detalle y decidir acciones en el panel de motoEnvios.'
          ),
          'calif_baja_30d:' || v_adv_id::text || ':' || v_admin_id::text,
          5
        );
        v_avisos_admin := v_avisos_admin + 1;
      end loop;

    elsif v_primera.enviada_en <= v_ahora - interval '14 days' then
      select exists (
        select 1
        from public.calificacion_advertencias
        where motociclista_id = v_moto.motociclista_id
          and nivel = 'segunda'
          and resuelta_en is null
          and enviada_en >= v_primera.enviada_en
      ) into v_tiene_segunda;

      if not v_tiene_segunda then
        v_mensaje := format(
          'Pasaron 14 días desde la primera advertencia y tu calificación sigue en %s con %s puntuaciones en los últimos 30 días. Si no mejorás, se te puede dar de baja.',
          replace(to_char(v_promedio_30d, 'FM90.00'), '.', ','),
          v_cantidad_30d
        );
        if v_consejos is not null then
          v_mensaje := v_mensaje || ' Motivos principales y consejos: ' || v_consejos || '.';
        end if;

        insert into public.calificacion_advertencias (
          motociclista_id,
          nivel,
          promedio_30d,
          cantidad_30d,
          motivos_principales,
          mensaje,
          enviada_en
        )
        values (
          v_moto.motociclista_id,
          'segunda',
          v_promedio_30d,
          v_cantidad_30d,
          coalesce(v_motivos, '{}'::text[]),
          v_mensaje,
          v_ahora
        )
        returning id into v_adv_id;

        v_segundas := v_segundas + 1;

        perform public._encolar_tarea_saliente(
          'aviso_cuenta_corriente',
          null,
          v_moto.motociclista_id,
          null,
          null,
          jsonb_build_object(
            'evento', 'calificacion_advertencia_segunda',
            'canal', 'push_y_email',
            'titulo', 'Segunda advertencia sobre tu calificación',
            'cuerpo', v_mensaje,
            'url', '/motociclista/ranking',
            'email_asunto', 'Segunda advertencia de calificación — motoEnvios',
            'email_pie', 'Podés ver tu puesto y tus comentarios en motoEnvios.'
          ),
          'calif_adv_segunda:' || v_adv_id::text,
          5
        );
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'resueltas', v_resueltas,
      'primeras', v_primeras,
      'segundas', v_segundas,
      'avisos_admin', v_avisos_admin
    )
  );
end;
$$;

revoke all on function public._evaluar_calificaciones_bajas(uuid, timestamptz) from public, anon, authenticated;

-- 6. Función diaria para pg_cron
create or replace function public.evaluar_calificaciones_diaria()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  return public._evaluar_calificaciones_bajas(null, now());
end;
$$;

revoke all on function public.evaluar_calificaciones_diaria() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'evaluar_calificaciones_diaria') then
      perform cron.unschedule('evaluar_calificaciones_diaria');
    end if;
    perform cron.schedule(
      'evaluar_calificaciones_diaria',
      '0 10 * * *',
      $job$select public.evaluar_calificaciones_diaria();$job$
    );
  end if;
end;
$$;

-- 7. RPC 1: calificar_envio
create or replace function public.calificar_envio(
  p_envio_id uuid,
  p_estrellas integer,
  p_comentario text default null,
  p_motivos text[] default '{}'::text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_envio public.envios%rowtype;
  v_comentario text := nullif(trim(coalesce(p_comentario, '')), '');
  v_motivos text[] := '{}'::text[];
  v_validos text[] := array['llego_tarde', 'mal_trato', 'paquete_danado', 'no_siguio_indicaciones', 'otro'];
  v_motivo text;
  v_calif public.calificaciones%rowtype;
  v_admin_id uuid;
  v_numero text;
  v_nombre_corto text;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Iniciá sesión para puntuar el envío.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos el envío.')
    );
  end if;

  if p_estrellas is null or p_estrellas < 1 or p_estrellas > 5 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTRELLAS_INVALIDAS', 'message', 'Elegí entre 1 y 5 estrellas.')
    );
  end if;

  if v_comentario is not null and char_length(v_comentario) > 200 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMENTARIO_LARGO', 'message', 'El comentario no puede superar los 200 caracteres.')
    );
  end if;

  select * into v_envio
  from public.envios
  where id = p_envio_id;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos el envío.')
    );
  end if;

  if v_envio.cliente_id <> v_uid then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Sólo el cliente que pidió el envío puede puntuarlo.')
    );
  end if;

  if v_envio.estado <> 'entregado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENTREGADO', 'message', 'Sólo podés puntuar envíos entregados.')
    );
  end if;

  if v_envio.motociclista_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SIN_MOTOCICLISTA', 'message', 'Este envío no tiene un motociclista asignado.')
    );
  end if;

  if now() - coalesce(v_envio.finalizado_en, v_envio.actualizado_en) > interval '7 days' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PLAZO_VENCIDO', 'message', 'Ya pasaron los 7 días para puntuar este envío.')
    );
  end if;

  if p_estrellas <= 3 and p_motivos is not null then
    foreach v_motivo in array p_motivos loop
      if v_motivo is null or not (v_motivo = any(v_validos)) then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'MOTIVO_INVALIDO', 'message', 'El motivo seleccionado no es válido.')
        );
      end if;
      if not (v_motivo = any(v_motivos)) then
        v_motivos := array_append(v_motivos, v_motivo);
      end if;
    end loop;
  end if;

  insert into public.calificaciones (
    envio_id,
    cliente_id,
    motociclista_id,
    ciudad_id,
    estrellas,
    motivos,
    comentario,
    creado_en,
    actualizado_en
  )
  values (
    v_envio.id,
    v_uid,
    v_envio.motociclista_id,
    v_envio.ciudad_id,
    p_estrellas::smallint,
    v_motivos,
    v_comentario,
    now(),
    now()
  )
  on conflict (envio_id) do update
  set estrellas = excluded.estrellas,
      motivos = excluded.motivos,
      comentario = excluded.comentario,
      actualizado_en = now()
  returning * into v_calif;

  if p_estrellas <= 2 then
    v_numero := public._numero_envio_corto(v_envio.id, v_envio.ciudad_id);
    select public._nombre_corto_motociclista(p.nombre)
    into v_nombre_corto
    from public.perfiles p
    where p.id = v_envio.motociclista_id;

    for v_admin_id in
      select id from public.perfiles where rol = 'admin'
    loop
      perform public._encolar_tarea_saliente(
        'aviso_cuenta_corriente',
        v_envio.id,
        v_admin_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'calificacion_baja_admin',
          'canal', 'push_y_email',
          'titulo', format('Calificación baja (%s ★): %s', p_estrellas, v_numero),
          'cuerpo', format(
            '%s recibió %s estrella(s) en el envío %s. No se suspendió automáticamente.',
            coalesce(v_nombre_corto, 'Un motociclista'),
            p_estrellas,
            v_numero
          ),
          'url', '/admin/ranking',
          'email_asunto', format('Calificación baja en envío %s — motoEnvios', v_numero),
          'email_pie', 'Podés revisar el detalle en el panel de motoEnvios.'
        ),
        'calif_baja:' || v_calif.id::text || ':' || v_admin_id::text,
        5
      );
    end loop;
  end if;

  perform public._evaluar_calificaciones_bajas(v_envio.motociclista_id, now());

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_calif.id,
      'envio_id', v_calif.envio_id,
      'motociclista_id', v_calif.motociclista_id,
      'estrellas', v_calif.estrellas,
      'motivos', v_calif.motivos,
      'comentario', v_calif.comentario,
      'creado_en', v_calif.creado_en,
      'actualizado_en', v_calif.actualizado_en
    )
  );
end;
$$;

revoke all on function public.calificar_envio(uuid, integer, text, text[]) from public, anon;
grant execute on function public.calificar_envio(uuid, integer, text, text[]) to authenticated;

-- 8. RPC 2: obtener_resumen_calificacion_motociclista
create or replace function public.obtener_resumen_calificacion_motociclista(
  p_motociclista_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cantidad integer := 0;
  v_promedio numeric := null;
  v_es_nuevo boolean := true;
begin
  if auth.uid() is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Iniciá sesión para ver la calificación.')
    );
  end if;

  if p_motociclista_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos al motociclista.')
    );
  end if;

  select
    count(*)::integer,
    round(avg(c.estrellas)::numeric, 1)
  into v_cantidad, v_promedio
  from public.calificaciones c
  where c.motociclista_id = p_motociclista_id;

  v_cantidad := coalesce(v_cantidad, 0);
  v_es_nuevo := v_cantidad < 5;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'motociclista_id', p_motociclista_id,
      'cantidad', v_cantidad,
      'promedio', case when v_es_nuevo then null else v_promedio end,
      'es_nuevo', v_es_nuevo
    )
  );
end;
$$;

revoke all on function public.obtener_resumen_calificacion_motociclista(uuid) from public, anon;
grant execute on function public.obtener_resumen_calificacion_motociclista(uuid) to authenticated;

-- 9. RPC 3: obtener_ranking_motociclistas (público para usuarios autenticados, sin cliente_id/envio_id/email)
create or replace function public.obtener_ranking_motociclistas(
  p_ciudad_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_data jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Iniciá sesión para ver el ranking.')
    );
  end if;

  with ciudades_base as (
    select c.id, c.nombre, c.codigo
    from public.ciudades c
    where (p_ciudad_id is null or c.id = p_ciudad_id)
      and (
        c.activa = true
        or exists (select 1 from public.calificaciones cal where cal.ciudad_id = c.id)
        or exists (select 1 from public.envios e where e.ciudad_id = c.id and e.motociclista_id is not null)
      )
  ),
  motos_ciudad as (
    select distinct cb.id as ciudad_id, x.motociclista_id
    from ciudades_base cb
    join (
      select ciudad_id, motociclista_id from public.calificaciones where ciudad_id is not null
      union
      select ciudad_id, motociclista_id from public.envios where motociclista_id is not null and estado = 'entregado'
    ) x on x.ciudad_id = cb.id
  ),
  stats as (
    select
      mc.ciudad_id,
      mc.motociclista_id,
      public._nombre_corto_motociclista(p.nombre) as nombre_corto,
      count(cal.id)::integer as cantidad,
      round(avg(cal.estrellas)::numeric, 1) as promedio_raw,
      (count(cal.id) < 5) as es_nuevo
    from motos_ciudad mc
    join public.perfiles p on p.id = mc.motociclista_id
    left join public.calificaciones cal
      on cal.motociclista_id = mc.motociclista_id
     and cal.ciudad_id = mc.ciudad_id
    group by mc.ciudad_id, mc.motociclista_id, p.nombre
  ),
  rankeados_ord as (
    select
      s.*,
      row_number() over (
        partition by s.ciudad_id
        order by s.promedio_raw desc nulls last, s.cantidad desc, s.nombre_corto asc
      )::integer as puesto
    from stats s
    where s.es_nuevo = false
  ),
  comentarios_pub as (
    select
      cal.ciudad_id,
      cal.motociclista_id,
      jsonb_agg(
        jsonb_build_object(
          'id', cal.id,
          'estrellas', cal.estrellas,
          'comentario', cal.comentario,
          'creado_en', cal.creado_en
        )
        order by cal.creado_en desc
      ) as comentarios
    from public.calificaciones cal
    where cal.comentario is not null
      and trim(cal.comentario) <> ''
      and cal.comentario_oculto = false
      and cal.ciudad_id is not null
    group by cal.ciudad_id, cal.motociclista_id
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'ciudad_id', cb.id,
      'ciudad_nombre', cb.nombre,
      'ciudad_codigo', cb.codigo,
      'rankeados', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'motociclista_id', r.motociclista_id,
            'nombre_corto', r.nombre_corto,
            'promedio', r.promedio_raw,
            'cantidad', r.cantidad,
            'es_nuevo', false,
            'puesto', r.puesto,
            'comentarios', coalesce(cp.comentarios, '[]'::jsonb)
          )
          order by r.puesto asc
        )
        from rankeados_ord r
        left join comentarios_pub cp
          on cp.ciudad_id = r.ciudad_id
         and cp.motociclista_id = r.motociclista_id
        where r.ciudad_id = cb.id
      ), '[]'::jsonb),
      'nuevos', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'motociclista_id', n.motociclista_id,
            'nombre_corto', n.nombre_corto,
            'promedio', null,
            'cantidad', n.cantidad,
            'es_nuevo', true,
            'puesto', null,
            'comentarios', coalesce(cp.comentarios, '[]'::jsonb)
          )
          order by n.cantidad desc, n.nombre_corto asc
        )
        from stats n
        left join comentarios_pub cp
          on cp.ciudad_id = n.ciudad_id
         and cp.motociclista_id = n.motociclista_id
        where n.ciudad_id = cb.id
          and n.es_nuevo = true
      ), '[]'::jsonb)
    )
    order by cb.nombre asc
  ), '[]'::jsonb)
  into v_data
  from ciudades_base cb;

  return jsonb_build_object('ok', true, 'data', v_data);
end;
$$;

revoke all on function public.obtener_ranking_motociclistas(uuid) from public, anon;
grant execute on function public.obtener_ranking_motociclistas(uuid) to authenticated;

-- 10. RPC 4: obtener_mi_calificacion_motociclista
create or replace function public.obtener_mi_calificacion_motociclista()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_ciudad_id uuid;
  v_ciudad_nombre text;
  v_cantidad integer := 0;
  v_promedio numeric := null;
  v_es_nuevo boolean := true;
  v_puesto integer := null;
  v_total_rankeados integer := 0;
  v_comentarios jsonb := '[]'::jsonb;
  v_advertencias jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Iniciá sesión para ver tu calificación.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Esta vista es sólo para motociclistas.')
    );
  end if;

  -- Ciudad principal del motociclista (la de su calificación o envío más reciente)
  select x.ciudad_id, c.nombre
  into v_ciudad_id, v_ciudad_nombre
  from (
    select cal.ciudad_id, cal.actualizado_en as ts from public.calificaciones cal where cal.motociclista_id = v_uid and cal.ciudad_id is not null
    union all
    select e.ciudad_id, e.actualizado_en as ts from public.envios e where e.motociclista_id = v_uid and e.ciudad_id is not null
  ) x
  join public.ciudades c on c.id = x.ciudad_id
  order by x.ts desc
  limit 1;

  select
    count(*)::integer,
    round(avg(c.estrellas)::numeric, 1)
  into v_cantidad, v_promedio
  from public.calificaciones c
  where c.motociclista_id = v_uid;

  v_cantidad := coalesce(v_cantidad, 0);
  v_es_nuevo := v_cantidad < 5;

  if v_ciudad_id is not null then
    with rank_ciudad as (
      select
        cal.motociclista_id,
        public._nombre_corto_motociclista(p.nombre) as nombre_corto,
        count(*)::integer as cantidad,
        round(avg(cal.estrellas)::numeric, 1) as promedio_raw
      from public.calificaciones cal
      join public.perfiles p on p.id = cal.motociclista_id
      where cal.ciudad_id = v_ciudad_id
      group by cal.motociclista_id, p.nombre
      having count(*) >= 5
    ),
    ord as (
      select
        motociclista_id,
        row_number() over (order by promedio_raw desc, cantidad desc, nombre_corto asc)::integer as puesto
      from rank_ciudad
    )
    select
      count(*)::integer,
      max(case when motociclista_id = v_uid then puesto else null end)
    into v_total_rankeados, v_puesto
    from ord;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'estrellas', c.estrellas,
      'comentario', c.comentario,
      'creado_en', c.creado_en
    )
    order by c.creado_en desc
  ), '[]'::jsonb)
  into v_comentarios
  from public.calificaciones c
  where c.motociclista_id = v_uid
    and c.comentario is not null
    and trim(c.comentario) <> ''
    and c.comentario_oculto = false;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'nivel', a.nivel,
      'promedio_30d', a.promedio_30d,
      'cantidad_30d', a.cantidad_30d,
      'motivos_principales', a.motivos_principales,
      'mensaje', a.mensaje,
      'enviada_en', a.enviada_en,
      'resuelta_en', a.resuelta_en
    )
    order by a.enviada_en desc
  ), '[]'::jsonb)
  into v_advertencias
  from public.calificacion_advertencias a
  where a.motociclista_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'motociclista_id', v_uid,
      'ciudad_id', v_ciudad_id,
      'ciudad_nombre', v_ciudad_nombre,
      'puesto', v_puesto,
      'total_rankeados', coalesce(v_total_rankeados, 0),
      'promedio', case when v_es_nuevo then null else v_promedio end,
      'cantidad', v_cantidad,
      'es_nuevo', v_es_nuevo,
      'comentarios', v_comentarios,
      'advertencias', v_advertencias
    )
  );
end;
$$;

revoke all on function public.obtener_mi_calificacion_motociclista() from public, anon;
grant execute on function public.obtener_mi_calificacion_motociclista() to authenticated;

-- 11. RPC 5: obtener_mis_calificaciones_cliente
create or replace function public.obtener_mis_calificaciones_cliente(
  p_envio_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_data jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Iniciá sesión para ver tus calificaciones.')
    );
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'envio_id', c.envio_id,
      'motociclista_id', c.motociclista_id,
      'estrellas', c.estrellas,
      'motivos', c.motivos,
      'comentario', c.comentario,
      'creado_en', c.creado_en,
      'actualizado_en', c.actualizado_en
    )
    order by c.actualizado_en desc
  ), '[]'::jsonb)
  into v_data
  from public.calificaciones c
  where c.cliente_id = v_uid
    and (p_envio_ids is null or c.envio_id = any(p_envio_ids));

  return jsonb_build_object('ok', true, 'data', v_data);
end;
$$;

revoke all on function public.obtener_mis_calificaciones_cliente(uuid[]) from public, anon;
grant execute on function public.obtener_mis_calificaciones_cliente(uuid[]) to authenticated;

-- 12. RPC 6: obtener_ranking_admin
create or replace function public.obtener_ranking_admin(
  p_ciudad_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_data jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Iniciá sesión para continuar.')
    );
  end if;

  if not public.es_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Sólo el Administrador puede ver este detalle.')
    );
  end if;

  with ciudades_base as (
    select c.id, c.nombre, c.codigo
    from public.ciudades c
    where (p_ciudad_id is null or c.id = p_ciudad_id)
      and (
        c.activa = true
        or exists (select 1 from public.calificaciones cal where cal.ciudad_id = c.id)
        or exists (select 1 from public.envios e where e.ciudad_id = c.id and e.motociclista_id is not null)
      )
  ),
  motos_ciudad as (
    select distinct cb.id as ciudad_id, x.motociclista_id
    from ciudades_base cb
    join (
      select ciudad_id, motociclista_id from public.calificaciones where ciudad_id is not null
      union
      select ciudad_id, motociclista_id from public.envios where motociclista_id is not null and estado = 'entregado'
    ) x on x.ciudad_id = cb.id
  ),
  stats as (
    select
      mc.ciudad_id,
      mc.motociclista_id,
      public._nombre_corto_motociclista(p.nombre) as nombre_corto,
      count(cal.id)::integer as cantidad,
      round(avg(cal.estrellas)::numeric, 1) as promedio_raw,
      (count(cal.id) < 5) as es_nuevo,
      count(cal.id) filter (where cal.actualizado_en >= now() - interval '30 days')::integer as cantidad_30d,
      round(avg(cal.estrellas) filter (where cal.actualizado_en >= now() - interval '30 days')::numeric, 2) as promedio_30d
    from motos_ciudad mc
    join public.perfiles p on p.id = mc.motociclista_id
    left join public.calificaciones cal
      on cal.motociclista_id = mc.motociclista_id
     and cal.ciudad_id = mc.ciudad_id
    group by mc.ciudad_id, mc.motociclista_id, p.nombre
  ),
  rankeados_ord as (
    select
      s.*,
      row_number() over (
        partition by s.ciudad_id
        order by s.promedio_raw desc nulls last, s.cantidad desc, s.nombre_corto asc
      )::integer as puesto
    from stats s
    where s.es_nuevo = false
  ),
  califs_admin as (
    select
      cal.ciudad_id,
      cal.motociclista_id,
      jsonb_agg(
        jsonb_build_object(
          'id', cal.id,
          'envio_id', cal.envio_id,
          'envio_numero', public._numero_envio_corto(cal.envio_id, cal.ciudad_id),
          'cliente_id', cal.cliente_id,
          'cliente_nombre', coalesce(com.nombre_comercio, cli.nombre, 'Cliente'),
          'estrellas', cal.estrellas,
          'motivos', cal.motivos,
          'comentario', cal.comentario,
          'comentario_oculto', cal.comentario_oculto,
          'creado_en', cal.creado_en,
          'actualizado_en', cal.actualizado_en
        )
        order by cal.creado_en desc
      ) as calificaciones
    from public.calificaciones cal
    left join public.perfiles cli on cli.id = cal.cliente_id
    left join public.comercios com on com.perfil_id = cal.cliente_id
    where cal.ciudad_id is not null
    group by cal.ciudad_id, cal.motociclista_id
  ),
  advs_admin as (
    select
      a.motociclista_id,
      jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'nivel', a.nivel,
          'promedio_30d', a.promedio_30d,
          'cantidad_30d', a.cantidad_30d,
          'motivos_principales', a.motivos_principales,
          'mensaje', a.mensaje,
          'enviada_por', a.enviada_por,
          'enviada_en', a.enviada_en,
          'resuelta_en', a.resuelta_en
        )
        order by a.enviada_en desc
      ) as advertencias
    from public.calificacion_advertencias a
    group by a.motociclista_id
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'ciudad_id', cb.id,
      'ciudad_nombre', cb.nombre,
      'ciudad_codigo', cb.codigo,
      'rankeados', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'motociclista_id', r.motociclista_id,
            'nombre_corto', r.nombre_corto,
            'promedio', r.promedio_raw,
            'cantidad', r.cantidad,
            'es_nuevo', false,
            'puesto', r.puesto,
            'promedio_30d', r.promedio_30d,
            'cantidad_30d', r.cantidad_30d,
            'calificaciones', coalesce(ca.calificaciones, '[]'::jsonb),
            'advertencias', coalesce(aa.advertencias, '[]'::jsonb)
          )
          order by r.puesto asc
        )
        from rankeados_ord r
        left join califs_admin ca
          on ca.ciudad_id = r.ciudad_id
         and ca.motociclista_id = r.motociclista_id
        left join advs_admin aa
          on aa.motociclista_id = r.motociclista_id
        where r.ciudad_id = cb.id
      ), '[]'::jsonb),
      'nuevos', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'motociclista_id', n.motociclista_id,
            'nombre_corto', n.nombre_corto,
            'promedio', null,
            'cantidad', n.cantidad,
            'es_nuevo', true,
            'puesto', null,
            'promedio_30d', n.promedio_30d,
            'cantidad_30d', n.cantidad_30d,
            'calificaciones', coalesce(ca.calificaciones, '[]'::jsonb),
            'advertencias', coalesce(aa.advertencias, '[]'::jsonb)
          )
          order by n.cantidad desc, n.nombre_corto asc
        )
        from stats n
        left join califs_admin ca
          on ca.ciudad_id = n.ciudad_id
         and ca.motociclista_id = n.motociclista_id
        left join advs_admin aa
          on aa.motociclista_id = n.motociclista_id
        where n.ciudad_id = cb.id
          and n.es_nuevo = true
      ), '[]'::jsonb)
    )
    order by cb.nombre asc
  ), '[]'::jsonb)
  into v_data
  from ciudades_base cb;

  return jsonb_build_object('ok', true, 'data', v_data);
end;
$$;

revoke all on function public.obtener_ranking_admin(uuid) from public, anon;
grant execute on function public.obtener_ranking_admin(uuid) to authenticated;

-- 13. RPC 7: ocultar_comentario_calificacion
create or replace function public.ocultar_comentario_calificacion(
  p_calificacion_id uuid,
  p_oculto boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_calif public.calificaciones%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Iniciá sesión para continuar.')
    );
  end if;

  if not public.es_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Sólo el Administrador puede ocultar comentarios.')
    );
  end if;

  update public.calificaciones
  set comentario_oculto = coalesce(p_oculto, true),
      comentario_oculto_en = case when coalesce(p_oculto, true) then now() else null end,
      comentario_oculto_por = case when coalesce(p_oculto, true) then v_uid else null end
  where id = p_calificacion_id
  returning * into v_calif;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'CALIFICACION_NO_ENCONTRADA', 'message', 'No encontramos esa calificación.')
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_calif.id,
      'comentario_oculto', v_calif.comentario_oculto,
      'comentario_oculto_en', v_calif.comentario_oculto_en,
      'comentario_oculto_por', v_calif.comentario_oculto_por
    )
  );
end;
$$;

revoke all on function public.ocultar_comentario_calificacion(uuid, boolean) from public, anon;
grant execute on function public.ocultar_comentario_calificacion(uuid, boolean) to authenticated;

-- 14. RPC 8: enviar_advertencia_calificacion_admin
create or replace function public.enviar_advertencia_calificacion_admin(
  p_motociclista_id uuid,
  p_mensaje text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_existe boolean;
  v_cantidad_30d integer := 0;
  v_promedio_30d numeric(3,2);
  v_motivos text[];
  v_consejos text;
  v_mensaje text := nullif(trim(coalesce(p_mensaje, '')), '');
  v_adv public.calificacion_advertencias%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Iniciá sesión para continuar.')
    );
  end if;

  if not public.es_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Sólo el Administrador puede enviar advertencias.')
    );
  end if;

  select exists (
    select 1 from public.perfiles where id = p_motociclista_id and rol = 'motociclista'
  ) into v_existe;

  if not v_existe then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ENCONTRADO', 'message', 'No encontramos al motociclista.')
    );
  end if;

  select
    count(*)::integer,
    round(avg(c.estrellas)::numeric, 2)::numeric(3,2)
  into v_cantidad_30d, v_promedio_30d
  from public.calificaciones c
  where c.motociclista_id = p_motociclista_id
    and c.actualizado_en >= now() - interval '30 days';

  select coalesce(array_agg(m.motivo order by m.cnt desc, m.motivo asc), '{}'::text[])
  into v_motivos
  from (
    select unnest(c.motivos) as motivo, count(*) as cnt
    from public.calificaciones c
    where c.motociclista_id = p_motociclista_id
      and c.actualizado_en >= now() - interval '30 days'
      and c.estrellas <= 3
      and cardinality(c.motivos) > 0
    group by 1
    order by count(*) desc, 1 asc
    limit 3
  ) m;

  if v_mensaje is null then
    v_mensaje := 'Tu calificación está bajando, tenés que mejorar.';
    if cardinality(v_motivos) > 0 then
      select string_agg(public._motivo_calificacion_consejo(x), '; ')
      into v_consejos
      from unnest(v_motivos) as x;
      if v_consejos is not null then
        v_mensaje := v_mensaje || ' Motivos principales y consejos: ' || v_consejos || '.';
      end if;
    end if;
  end if;

  insert into public.calificacion_advertencias (
    motociclista_id,
    nivel,
    promedio_30d,
    cantidad_30d,
    motivos_principales,
    mensaje,
    enviada_por,
    enviada_en
  )
  values (
    p_motociclista_id,
    'manual',
    v_promedio_30d,
    coalesce(v_cantidad_30d, 0),
    coalesce(v_motivos, '{}'::text[]),
    v_mensaje,
    v_uid,
    now()
  )
  returning * into v_adv;

  perform public._encolar_tarea_saliente(
    'aviso_cuenta_corriente',
    null,
    p_motociclista_id,
    null,
    null,
    jsonb_build_object(
      'evento', 'calificacion_advertencia_manual',
      'canal', 'push_y_email',
      'titulo', 'Advertencia sobre tu calificación',
      'cuerpo', v_mensaje,
      'url', '/motociclista/ranking',
      'email_asunto', 'Advertencia sobre tu calificación — motoEnvios',
      'email_pie', 'Podés ver tu puesto y tus comentarios en motoEnvios.'
    ),
    'calif_adv_manual:' || v_adv.id::text,
    5
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_adv.id,
      'motociclista_id', v_adv.motociclista_id,
      'nivel', v_adv.nivel,
      'promedio_30d', v_adv.promedio_30d,
      'cantidad_30d', v_adv.cantidad_30d,
      'motivos_principales', v_adv.motivos_principales,
      'mensaje', v_adv.mensaje,
      'enviada_por', v_adv.enviada_por,
      'enviada_en', v_adv.enviada_en,
      'resuelta_en', v_adv.resuelta_en
    )
  );
end;
$$;

revoke all on function public.enviar_advertencia_calificacion_admin(uuid, text) from public, anon;
grant execute on function public.enviar_advertencia_calificacion_admin(uuid, text) to authenticated;
