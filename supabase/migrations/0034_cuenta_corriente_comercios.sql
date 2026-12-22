-- 0034_cuenta_corriente_comercios.sql
-- F-17: Cuenta corriente de Comercios — tope, habilitación, vencimiento, avisos y pago con Mercado Pago.
-- Sólo aditiva sobre el esquema existente.

-- 1. Columnas de configuración general de cuenta corriente en public.config
alter table public.config
  add column if not exists cc_tope_general_centavos bigint not null default 5000000
    check (cc_tope_general_centavos > 0),
  add column if not exists cc_dia_vencimiento smallint not null default 10
    check (cc_dia_vencimiento between 1 and 28),
  add column if not exists cc_umbral_aviso_pct smallint not null default 80
    check (cc_umbral_aviso_pct between 1 and 99);

-- 2. Columnas de cuenta corriente en public.comercios (nuevos arrancan pausados: P-03)
alter table public.comercios
  add column if not exists tope_cuenta_corriente_centavos bigint
    check (tope_cuenta_corriente_centavos is null or tope_cuenta_corriente_centavos > 0),
  add column if not exists cuenta_corriente_estado text not null default 'pausada_manual'
    check (cuenta_corriente_estado in ('habilitada', 'pausada_manual', 'pausada_vencimiento')),
  add column if not exists cuenta_corriente_motivo text,
  add column if not exists cuenta_corriente_actualizada_en timestamptz,
  add column if not exists cc_alerta_80_enviada boolean not null default false,
  add column if not exists cc_alerta_100_enviada boolean not null default false;

-- Trigger de protección: un Comercio no puede auto-habilitarse ni cambiar su tope/flags (AC-006)
create or replace function public.proteger_comercio_cuenta_corriente()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user = 'authenticated' and not public.es_admin() then
    if new.tope_cuenta_corriente_centavos is distinct from old.tope_cuenta_corriente_centavos
       or new.cuenta_corriente_estado is distinct from old.cuenta_corriente_estado
       or new.cuenta_corriente_motivo is distinct from old.cuenta_corriente_motivo
       or new.cuenta_corriente_actualizada_en is distinct from old.cuenta_corriente_actualizada_en
       or new.cc_alerta_80_enviada is distinct from old.cc_alerta_80_enviada
       or new.cc_alerta_100_enviada is distinct from old.cc_alerta_100_enviada then
      raise exception 'No tenés permiso para modificar la configuración de cuenta corriente.'
        using errcode = '42501';
    end if;
  end if;
  new.actualizado_en := now();
  return new;
end;
$$;

revoke execute on function public.proteger_comercio_cuenta_corriente() from public, anon, authenticated;

drop trigger if exists trg_proteger_comercio_cuenta_corriente on public.comercios;
create trigger trg_proteger_comercio_cuenta_corriente
  before update on public.comercios
  for each row
  execute function public.proteger_comercio_cuenta_corriente();

-- 3. Modalidad de pago en public.envios (con GRANT SELECT explícito por columna — 0015 / DEC-07)
alter table public.envios
  add column if not exists modalidad_pago text not null default 'cuenta_corriente'
    check (modalidad_pago in ('cuenta_corriente', 'mercado_pago'));

update public.envios
set modalidad_pago = 'mercado_pago'
where tipo_cliente = 'particular'
  and modalidad_pago <> 'mercado_pago';

grant select (modalidad_pago) on table public.envios to authenticated;

create index if not exists idx_envios_cc_en_curso
  on public.envios (cliente_id)
  where tipo_cliente = 'comercio'
    and modalidad_pago = 'cuenta_corriente'
    and estado in ('buscando', 'aceptado', 'retirado');

-- 4. Tabla de intentos y pagos de cuenta corriente con Mercado Pago
create table if not exists public.pagos_cuenta_corriente (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.comercios(perfil_id) on delete restrict,
  monto_centavos bigint not null check (monto_centavos > 0),
  moneda text not null default 'ARS' check (char_length(trim(moneda)) > 0),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado', 'cancelado')),
  estado_detalle text,
  mp_order_id text,
  mp_payment_id text,
  payload_resumen jsonb,
  acreditado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create unique index if not exists uq_pagos_cc_mp_payment_id
  on public.pagos_cuenta_corriente (mp_payment_id)
  where mp_payment_id is not null;

create index if not exists idx_pagos_cc_perfil_creado
  on public.pagos_cuenta_corriente (perfil_id, creado_en desc);

create index if not exists idx_pagos_cc_mp_order_id
  on public.pagos_cuenta_corriente (mp_order_id)
  where mp_order_id is not null;

create or replace function public.actualizar_timestamp_pagos_cc()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

revoke execute on function public.actualizar_timestamp_pagos_cc() from public, anon, authenticated;

drop trigger if exists trg_pagos_cc_actualizado_en on public.pagos_cuenta_corriente;
create trigger trg_pagos_cc_actualizado_en
  before update on public.pagos_cuenta_corriente
  for each row
  execute function public.actualizar_timestamp_pagos_cc();

revoke all on table public.pagos_cuenta_corriente from public, anon, authenticated;
grant select on table public.pagos_cuenta_corriente to authenticated;

alter table public.pagos_cuenta_corriente enable row level security;

drop policy if exists "pagos_cc_select_propio_o_admin" on public.pagos_cuenta_corriente;
create policy "pagos_cc_select_propio_o_admin"
  on public.pagos_cuenta_corriente for select
  to authenticated
  using (public.es_admin() or perfil_id = auth.uid());

-- 5. Extensión aditiva de movimientos, liquidaciones y tareas_salientes
alter table public.movimientos
  add column if not exists pago_cuenta_corriente_id uuid references public.pagos_cuenta_corriente(id) on delete restrict;

alter table public.movimientos
  drop constraint if exists movimientos_tipo_check;

alter table public.movimientos
  add constraint movimientos_tipo_check check (tipo in (
    'ganancia_motociclista',
    'comision',
    'cargo_cuenta_corriente',
    'cargo_cancelacion',
    'pago_cuenta_corriente',
    'ajuste'
  ));

alter table public.movimientos
  drop constraint if exists movimientos_coherencia_tipo;

alter table public.movimientos
  add constraint movimientos_coherencia_tipo check (
    (tipo = 'comision' and perfil_id is null and envio_id is not null and sentido = 'haber')
    or (tipo in ('ganancia_motociclista', 'cargo_cancelacion') and perfil_id is not null and envio_id is not null and sentido = 'haber')
    or (tipo = 'cargo_cuenta_corriente' and perfil_id is not null and envio_id is not null and sentido = 'debe')
    or (tipo = 'pago_cuenta_corriente' and perfil_id is not null and envio_id is null and sentido = 'haber')
    or (tipo = 'ajuste' and char_length(trim(coalesce(nota, ''))) > 0)
  );

-- Permitir múltiples pagos parciales/sucesivos de cuenta corriente (evitar colisión NULLS NOT DISTINCT)
drop index if exists public.uq_movimientos_envio_tipo_perfil;
create unique index uq_movimientos_envio_tipo_perfil
  on public.movimientos (envio_id, tipo, perfil_id) nulls not distinct
  where tipo not in ('ajuste', 'pago_cuenta_corriente');

-- Idempotencia 1:1 entre pagos_cuenta_corriente y movimientos
create unique index if not exists uq_movimientos_pago_cc
  on public.movimientos (pago_cuenta_corriente_id)
  where pago_cuenta_corriente_id is not null;

-- Flag para distinguir liquidaciones marcadas pagado_en antes de F-17 (sin asiento pago_cuenta_corriente)
alter table public.liquidaciones
  add column if not exists imputado_en_movimientos boolean not null default false;

-- Nuevo tipo de tarea en outbox para avisos de cuenta corriente (push y/o email)
alter table public.tareas_salientes
  drop constraint if exists tareas_salientes_tipo_check;

alter table public.tareas_salientes
  add constraint tareas_salientes_tipo_check check (tipo in (
    'push_cliente',
    'push_oferta',
    'push_motociclista',
    'push_admin',
    'reembolso',
    'pago_motociclista_confirmado',
    'aviso_cuenta_corriente'
  ));

-- 6. Helpers internos de cálculo, sincronización y alertas
create or replace function public._formatear_ars_centavos(p_centavos bigint)
returns text
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v_abs bigint := abs(coalesce(p_centavos, 0));
  v_entero bigint := v_abs / 100;
  v_dec int := (v_abs % 100)::int;
  v_signo text := case when coalesce(p_centavos, 0) < 0 then '-' else '' end;
  v_ent_txt text;
begin
  v_ent_txt := regexp_replace(v_entero::text, '(\d)(?=(\d{3})+$)', '\1.', 'g');
  if v_dec = 0 then
    return v_signo || '$ ' || v_ent_txt;
  end if;
  return v_signo || '$ ' || v_ent_txt || ',' || lpad(v_dec::text, 2, '0');
end;
$$;

revoke all on function public._formatear_ars_centavos(bigint) from public, anon, authenticated;

create or replace function public._calcular_cuenta_corriente_comercio(
  p_perfil_id uuid,
  p_ahora timestamptz default now()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.config%rowtype;
  v_com public.comercios%rowtype;
  v_hoy_ba date := (coalesce(p_ahora, now()) at time zone 'America/Argentina/Buenos_Aires')::date;
  v_mes_actual date := date_trunc('month', (coalesce(p_ahora, now()) at time zone 'America/Argentina/Buenos_Aires'))::date;
  v_tope bigint;
  v_pagos_en_libro bigint := 0;
  v_saldo_en_curso bigint := 0;
  v_envios_en_curso integer := 0;
  v_total_cargos_no_legacy bigint := 0;
  v_saldo_neto_movimientos bigint := 0;
  v_saldo_movimientos bigint := 0;
  v_saldo_deudor bigint := 0;
  v_saldo_a_favor bigint := 0;
  v_disponible bigint := 0;
  v_pct numeric(7,1) := 0;
  v_cerrado_pendiente bigint := 0;
  v_vencido bigint := 0;
  v_primer_mes_vencido text := null;
  v_ultimo_pago_en timestamptz := null;
  v_restante_pago bigint := 0;
  v_rec record;
  v_aplicado bigint;
  v_pendiente_mes bigint;
  v_fecha_venc date;
  v_es_cerrado boolean;
  v_mes_vencido boolean;
  v_estado_mes text;
  v_meses jsonb := '[]'::jsonb;
  v_items_tmp jsonb := '[]'::jsonb;
begin
  select * into v_cfg from public.config where id = 1;
  select * into v_com from public.comercios where perfil_id = p_perfil_id;
  if not found then
    return null;
  end if;

  v_tope := coalesce(v_com.tope_cuenta_corriente_centavos, coalesce(v_cfg.cc_tope_general_centavos, 5000000));

  select
    coalesce(sum(m.monto_centavos), 0)::bigint,
    max(m.creado_en)
  into v_pagos_en_libro, v_ultimo_pago_en
  from public.movimientos m
  where m.perfil_id = p_perfil_id
    and m.tipo = 'pago_cuenta_corriente'
    and m.sentido = 'haber';

  -- Si hubo liquidaciones pagadas legacy sin asiento en movimientos, conservar último pago
  select greatest(v_ultimo_pago_en, max(l.pagado_en))
  into v_ultimo_pago_en
  from public.liquidaciones l
  where l.perfil_id = p_perfil_id
    and l.tipo = 'comercio'
    and l.pagado_en is not null;

  -- Envíos en curso pagados con cuenta corriente
  select
    coalesce(sum(e.precio_centavos), 0)::bigint,
    count(*)::integer
  into v_saldo_en_curso, v_envios_en_curso
  from public.envios e
  where e.cliente_id = p_perfil_id
    and e.tipo_cliente = 'comercio'
    and e.modalidad_pago = 'cuenta_corriente'
    and e.estado in ('buscando', 'aceptado', 'retirado');

  -- Asignación FIFO de pagos_en_libro sobre meses ordenados cronológicamente (excluyendo legacy pagados)
  v_restante_pago := v_pagos_en_libro;

  for v_rec in
    with movs_mes as (
      select
        date_trunc('month', m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date as mes_inicio,
        coalesce(sum(case when m.sentido = 'debe' then m.monto_centavos else -m.monto_centavos end), 0)::bigint as total_centavos,
        count(distinct m.envio_id) filter (where m.tipo = 'cargo_cuenta_corriente')::integer as cantidad_envios,
        count(*)::integer as cantidad_movimientos
      from public.movimientos m
      where m.perfil_id = p_perfil_id
        and m.tipo in ('cargo_cuenta_corriente', 'ajuste')
      group by 1
    ),
    liqs_mes as (
      select
        lower(l.periodo) as mes_inicio,
        l.id as liquidacion_id,
        l.facturado_en,
        l.pagado_en,
        l.referencia,
        l.imputado_en_movimientos
      from public.liquidaciones l
      where l.perfil_id = p_perfil_id
        and l.tipo = 'comercio'
    )
    select
      coalesce(mm.mes_inicio, lm.mes_inicio) as mes_inicio,
      coalesce(mm.total_centavos, 0)::bigint as total_centavos,
      coalesce(mm.cantidad_envios, 0)::integer as cantidad_envios,
      coalesce(mm.cantidad_movimientos, 0)::integer as cantidad_movimientos,
      lm.liquidacion_id,
      lm.facturado_en,
      lm.pagado_en,
      lm.referencia,
      coalesce(lm.imputado_en_movimientos, false) as imputado_en_movimientos
    from movs_mes mm
    full outer join liqs_mes lm on lm.mes_inicio = mm.mes_inicio
    order by coalesce(mm.mes_inicio, lm.mes_inicio) asc
  loop
    v_es_cerrado := (v_rec.mes_inicio < v_mes_actual);
    v_fecha_venc := (
      (v_rec.mes_inicio + interval '1 month')::date
      + (least(greatest(coalesce(v_cfg.cc_dia_vencimiento, 10)::int, 1), 28) - 1)
    )::date;

    if v_rec.pagado_en is not null and not v_rec.imputado_en_movimientos then
      -- Mes ya pagado por flujo legacy (sin asiento pago_cuenta_corriente): no descontar dos veces
      v_aplicado := greatest(0, v_rec.total_centavos);
      v_pendiente_mes := 0;
      v_estado_mes := 'pagado';
    else
      v_total_cargos_no_legacy := v_total_cargos_no_legacy + v_rec.total_centavos;
      if v_rec.total_centavos > 0 then
        v_aplicado := least(v_rec.total_centavos, greatest(0, v_restante_pago));
        v_restante_pago := greatest(0, v_restante_pago - v_aplicado);
        v_pendiente_mes := v_rec.total_centavos - v_aplicado;
      else
        v_aplicado := 0;
        v_pendiente_mes := 0;
      end if;

      if v_rec.pagado_en is not null and v_pendiente_mes = 0 then
        v_estado_mes := 'pagado';
      elsif v_es_cerrado and v_rec.total_centavos > 0 and v_pendiente_mes = 0 then
        v_estado_mes := 'pagado';
      elsif v_rec.facturado_en is not null then
        v_estado_mes := 'facturado';
      else
        v_estado_mes := 'pendiente';
      end if;
    end if;

    v_mes_vencido := (v_es_cerrado and v_pendiente_mes > 0 and v_hoy_ba >= v_fecha_venc);

    if v_es_cerrado and v_pendiente_mes > 0 then
      v_cerrado_pendiente := v_cerrado_pendiente + v_pendiente_mes;
    end if;

    if v_mes_vencido then
      v_vencido := v_vencido + v_pendiente_mes;
      if v_primer_mes_vencido is null then
        v_primer_mes_vencido := to_char(v_rec.mes_inicio, 'YYYY-MM-DD');
      end if;
    end if;

    v_items_tmp := v_items_tmp || jsonb_build_array(
      jsonb_build_object(
        'mes_inicio', to_char(v_rec.mes_inicio, 'YYYY-MM-DD'),
        'mes_fin', to_char((v_rec.mes_inicio + interval '1 month')::date, 'YYYY-MM-DD'),
        'total_centavos', v_rec.total_centavos,
        'pagado_centavos', v_aplicado,
        'pendiente_centavos', v_pendiente_mes,
        'cantidad_envios', v_rec.cantidad_envios,
        'cantidad_movimientos', v_rec.cantidad_movimientos,
        'estado', v_estado_mes,
        'facturado_en', v_rec.facturado_en,
        'pagado_en', v_rec.pagado_en,
        'referencia', v_rec.referencia,
        'es_mes_actual', (v_rec.mes_inicio = v_mes_actual),
        'es_cerrado', v_es_cerrado,
        'fecha_vencimiento', to_char(v_fecha_venc, 'YYYY-MM-DD'),
        'vencido', v_mes_vencido
      )
    );
  end loop;

  -- Orden descendente por mes_inicio
  select coalesce(jsonb_agg(item order by (item->>'mes_inicio') desc), '[]'::jsonb)
  into v_meses
  from jsonb_array_elements(v_items_tmp) item;

  v_saldo_neto_movimientos := v_total_cargos_no_legacy - v_pagos_en_libro;
  v_saldo_movimientos := greatest(0, v_saldo_neto_movimientos);
  v_saldo_deudor := greatest(0, v_saldo_neto_movimientos + v_saldo_en_curso);
  v_saldo_a_favor := greatest(0, -(v_saldo_neto_movimientos + v_saldo_en_curso));
  v_disponible := greatest(0, v_tope - v_saldo_deudor);
  if v_tope > 0 then
    v_pct := round((v_saldo_deudor::numeric * 100.0) / v_tope::numeric, 1);
  end if;

  return jsonb_build_object(
    'perfil_id', p_perfil_id,
    'estado', v_com.cuenta_corriente_estado,
    'motivo', v_com.cuenta_corriente_motivo,
    'actualizada_en', v_com.cuenta_corriente_actualizada_en,
    'tope_propio_centavos', v_com.tope_cuenta_corriente_centavos,
    'tope_general_centavos', coalesce(v_cfg.cc_tope_general_centavos, 5000000),
    'tope_centavos', v_tope,
    'dia_vencimiento', coalesce(v_cfg.cc_dia_vencimiento, 10),
    'umbral_aviso_pct', coalesce(v_cfg.cc_umbral_aviso_pct, 80),
    'saldo_movimientos_centavos', v_saldo_movimientos,
    'saldo_en_curso_centavos', v_saldo_en_curso,
    'envios_en_curso', v_envios_en_curso,
    'saldo_deudor_centavos', v_saldo_deudor,
    'saldo_a_favor_centavos', v_saldo_a_favor,
    'disponible_centavos', v_disponible,
    'porcentaje_usado', v_pct,
    'saldo_cerrado_pendiente_centavos', v_cerrado_pendiente,
    'saldo_vencido_centavos', v_vencido,
    'tiene_vencido', (v_vencido > 0),
    'primer_mes_vencido', v_primer_mes_vencido,
    'ultimo_pago_en', v_ultimo_pago_en,
    'meses', v_meses
  );
end;
$$;

revoke all on function public._calcular_cuenta_corriente_comercio(uuid, timestamptz) from public, anon, authenticated;

create or replace function public._evaluar_alertas_tope_comercio(
  p_perfil_id uuid,
  p_ahora timestamptz default now(),
  p_forzar_tope boolean default false,
  p_permitir_reset boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_com public.comercios%rowtype;
  v_calc jsonb;
  v_saldo bigint;
  v_tope bigint;
  v_pct numeric;
  v_umbral numeric;
  v_nombre_comercio text;
  v_alerta_80 boolean := false;
  v_alerta_100 boolean := false;
  v_admin_id uuid;
  v_cruce_key text;
begin
  select * into v_com
  from public.comercios
  where perfil_id = p_perfil_id
  for update;

  if not found then
    return jsonb_build_object('alerta_80', false, 'alerta_100', false);
  end if;

  v_calc := public._calcular_cuenta_corriente_comercio(p_perfil_id, p_ahora);
  if v_calc is null then
    return jsonb_build_object('alerta_80', false, 'alerta_100', false);
  end if;

  v_saldo := coalesce((v_calc->>'saldo_deudor_centavos')::bigint, 0);
  v_tope := coalesce((v_calc->>'tope_centavos')::bigint, 5000000);
  v_pct := coalesce((v_calc->>'porcentaje_usado')::numeric, 0);
  v_umbral := coalesce((v_calc->>'umbral_aviso_pct')::numeric, 80);
  v_nombre_comercio := v_com.nombre_comercio;

  -- Resetear flags solo cuando baja deuda o sube tope (histéresis al umbral del 80%, REV-F17-P83-04)
  if coalesce(p_permitir_reset, false) and not coalesce(p_forzar_tope, false) then
    if v_pct < v_umbral and v_com.cc_alerta_100_enviada then
      update public.comercios
      set cc_alerta_100_enviada = false
      where perfil_id = p_perfil_id;
      v_com.cc_alerta_100_enviada := false;
    end if;

    if v_pct < v_umbral and v_com.cc_alerta_80_enviada then
      update public.comercios
      set cc_alerta_80_enviada = false
      where perfil_id = p_perfil_id;
      v_com.cc_alerta_80_enviada := false;
    end if;
  end if;

  -- Cruce 100% (tope alcanzado o intento rechazado por tope)
  if (v_saldo >= v_tope or coalesce(p_forzar_tope, false)) and not v_com.cc_alerta_100_enviada then
    update public.comercios
    set cc_alerta_100_enviada = true,
        cc_alerta_80_enviada = true
    where perfil_id = p_perfil_id;

    v_cruce_key := gen_random_uuid()::text;
    v_alerta_100 := true;

    perform public._encolar_tarea_saliente(
      'aviso_cuenta_corriente',
      null,
      p_perfil_id,
      null,
      null,
      jsonb_build_object(
        'evento', 'cc_tope_alcanzado',
        'canal', 'push_y_email',
        'titulo', 'Llegaste al tope de tu cuenta corriente',
        'cuerpo', format('Tu saldo deudor es %s sobre un tope de %s. Pagá tu cuenta para seguir sumando envíos.', public._formatear_ars_centavos(v_saldo), public._formatear_ars_centavos(v_tope)),
        'url', '/cliente/gasto',
        'email_asunto', 'Llegaste al tope de tu cuenta corriente — motoEnvios'
      ),
      'cc_alerta_100:' || p_perfil_id::text || ':' || v_cruce_key,
      5
    );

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
          'evento', 'cc_tope_alcanzado_admin',
          'canal', 'push_y_email',
          'titulo', format('Comercio en tope: %s', v_nombre_comercio),
          'cuerpo', format('%s llegó al tope de su cuenta corriente (%s / %s).', v_nombre_comercio, public._formatear_ars_centavos(v_saldo), public._formatear_ars_centavos(v_tope)),
          'url', '/admin/liquidaciones?tab=comercios&filtroCc=alerta',
          'email_asunto', format('Comercio llegó al tope: %s — motoEnvios', v_nombre_comercio)
        ),
        'cc_alerta_100_admin:' || p_perfil_id::text || ':' || v_admin_id::text || ':' || v_cruce_key,
        5
      );
    end loop;

  elsif v_pct >= v_umbral and not v_com.cc_alerta_80_enviada and not v_com.cc_alerta_100_enviada then
    update public.comercios
    set cc_alerta_80_enviada = true
    where perfil_id = p_perfil_id;

    v_cruce_key := gen_random_uuid()::text;
    v_alerta_80 := true;

    perform public._encolar_tarea_saliente(
      'aviso_cuenta_corriente',
      null,
      p_perfil_id,
      null,
      null,
      jsonb_build_object(
        'evento', 'cc_umbral_80',
        'canal', 'push_y_email',
        'titulo', format('Usaste el %s%% de tu cuenta corriente', trim(to_char(v_pct, 'FM990.0'))),
        'cuerpo', format('Tu saldo deudor es %s de un tope de %s. Pagá cuando quieras para liberar cupo.', public._formatear_ars_centavos(v_saldo), public._formatear_ars_centavos(v_tope)),
        'url', '/cliente/gasto',
        'email_asunto', 'Aviso de saldo de tu cuenta corriente — motoEnvios'
      ),
      'cc_alerta_80:' || p_perfil_id::text || ':' || v_cruce_key,
      5
    );
  end if;

  return jsonb_build_object('alerta_80', v_alerta_80, 'alerta_100', v_alerta_100);
end;
$$;

revoke all on function public._evaluar_alertas_tope_comercio(uuid, timestamptz, boolean, boolean) from public, anon, authenticated;
grant execute on function public._evaluar_alertas_tope_comercio(uuid, timestamptz, boolean, boolean) to service_role;

create or replace function public._sincronizar_liquidaciones_y_estado_cc(
  p_perfil_id uuid,
  p_referencia text default null,
  p_ahora timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_com public.comercios%rowtype;
  v_calc jsonb;
  v_mes jsonb;
  v_mes_inicio date;
  v_mes_fin date;
  v_rango daterange;
  v_cierre timestamptz;
  v_pagado_ts timestamptz;
  v_saldo_vencido bigint;
  v_reactivada boolean := false;
  v_meses_marcados integer := 0;
begin
  select * into v_com
  from public.comercios
  where perfil_id = p_perfil_id
  for update;

  if not found then
    return jsonb_build_object('reactivada', false, 'meses_marcados', 0);
  end if;

  v_calc := public._calcular_cuenta_corriente_comercio(p_perfil_id, p_ahora);
  if v_calc is null then
    return jsonb_build_object('reactivada', false, 'meses_marcados', 0);
  end if;

  -- Marcar como pagados los meses cerrados que quedaron totalmente cubiertos por pagos en movimientos
  for v_mes in
    select value from jsonb_array_elements(coalesce(v_calc->'meses', '[]'::jsonb))
  loop
    if coalesce((v_mes->>'es_cerrado')::boolean, false)
       and coalesce((v_mes->>'total_centavos')::bigint, 0) > 0
       and coalesce((v_mes->>'pendiente_centavos')::bigint, 0) = 0
       and (v_mes->>'pagado_en') is null then
      v_mes_inicio := (v_mes->>'mes_inicio')::date;
      v_mes_fin := (v_mes->>'mes_fin')::date;
      v_rango := daterange(v_mes_inicio, v_mes_fin, '[)');
      v_cierre := (v_mes_fin::timestamp at time zone 'America/Argentina/Buenos_Aires');
      v_pagado_ts := greatest(p_ahora, v_cierre);

      if exists (
        select 1 from public.liquidaciones l
        where l.perfil_id = p_perfil_id
          and l.tipo = 'comercio'
          and l.periodo = v_rango
      ) then
        update public.liquidaciones
        set pagado_en = coalesce(pagado_en, v_pagado_ts),
            imputado_en_movimientos = true,
            referencia = coalesce(nullif(trim(coalesce(referencia, '')), ''), nullif(trim(coalesce(p_referencia, '')), ''))
        where perfil_id = p_perfil_id
          and tipo = 'comercio'
          and periodo = v_rango
          and pagado_en is null;
      else
        insert into public.liquidaciones (
          perfil_id,
          tipo,
          periodo,
          monto_centavos,
          facturado_en,
          pagado_en,
          referencia,
          nota,
          imputado_en_movimientos
        )
        values (
          p_perfil_id,
          'comercio',
          v_rango,
          (v_mes->>'total_centavos')::bigint,
          v_pagado_ts,
          v_pagado_ts,
          nullif(trim(coalesce(p_referencia, '')), ''),
          'Pago acreditado en cuenta corriente',
          true
        );
      end if;

      v_meses_marcados := v_meses_marcados + 1;
    end if;
  end loop;

  v_saldo_vencido := coalesce((v_calc->>'saldo_vencido_centavos')::bigint, 0);

  if v_com.cuenta_corriente_estado = 'pausada_vencimiento' and v_saldo_vencido = 0 then
    update public.comercios
    set cuenta_corriente_estado = 'habilitada',
        cuenta_corriente_motivo = 'Reactivada automáticamente al pagar el saldo vencido',
        cuenta_corriente_actualizada_en = p_ahora
    where perfil_id = p_perfil_id;

    v_reactivada := true;

    perform public._encolar_tarea_saliente(
      'aviso_cuenta_corriente',
      null,
      p_perfil_id,
      null,
      null,
      jsonb_build_object(
        'evento', 'cc_reactivada_pago',
        'canal', 'push_y_email',
        'titulo', 'Tu cuenta corriente volvió a estar activa',
        'cuerpo', 'Acreditamos tu pago del saldo vencido. Ya podés volver a sumar envíos en tu cuenta corriente.',
        'url', '/cliente/gasto',
        'email_asunto', 'Tu cuenta corriente fue reactivada — motoEnvios'
      ),
      'cc_reactivada:' || p_perfil_id::text || ':' || gen_random_uuid()::text,
      5
    );
  end if;

  perform public._evaluar_alertas_tope_comercio(p_perfil_id, p_ahora, false, true);

  return jsonb_build_object(
    'reactivada', v_reactivada,
    'meses_marcados', v_meses_marcados,
    'saldo_vencido_centavos', v_saldo_vencido
  );
end;
$$;

revoke all on function public._sincronizar_liquidaciones_y_estado_cc(uuid, text, timestamptz) from public, anon, authenticated;

-- 7. Actualización de crear_envio sobre base exacta de 0032 (preserva origen_place_id/destino_place_id)
create or replace function public.crear_envio(
  p_cotizacion_id uuid,
  p_descripcion_paquete text,
  p_destinatario_nombre text,
  p_destinatario_telefono text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_ciudad public.ciudades%rowtype;
  v_cot public.cotizaciones%rowtype;
  v_com public.comercios%rowtype;
  v_calc_cc jsonb;
  v_saldo_deudor bigint := 0;
  v_saldo_neto bigint := 0;
  v_tope bigint := 0;
  v_modalidad text := 'mercado_pago';
  v_motivo_pago text := null;
  v_desc text := trim(coalesce(p_descripcion_paquete, ''));
  v_dest_nombre text := trim(coalesce(p_destinatario_nombre, ''));
  v_dest_tel text := trim(coalesce(p_destinatario_telefono, ''));
  v_nuevo_precio jsonb;
  v_envio_id uuid;
  v_pin text;
  v_ahora timestamptz := now();
  v_estado_inicial public.estado_envio;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para pedir una moto.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol not in ('comercio', 'particular') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los clientes pueden crear envíos.')
    );
  end if;

  if char_length(v_desc) = 0 or char_length(v_dest_nombre) = 0 or char_length(v_dest_tel) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Completá qué enviás y los datos de quien recibe.')
    );
  end if;

  select * into v_cot
  from public.cotizaciones
  where id = p_cotizacion_id
    and cliente_id = v_uid
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COTIZACION_NO_ENCONTRADA', 'message', 'No encontramos la cotización. Volvé a calcular el envío.')
    );
  end if;

  if v_cot.consumida_en is not null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COTIZACION_YA_USADA', 'message', 'Esta cotización ya fue utilizada. Calculá un nuevo envío.')
    );
  end if;

  if v_cot.expira_en <= v_ahora then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COTIZACION_VENCIDA', 'message', 'La cotización venció. Actualizá el precio antes de pedir.')
    );
  end if;

  select * into v_ciudad from public.ciudades where id = v_cot.ciudad_id;

  if v_ciudad.id is null or not v_ciudad.activa
     or not extensions.ST_Covers(v_ciudad.zona_servicio, v_cot.origen_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ORIGEN_FUERA_DE_ZONA', 'message', 'Todavía no llegamos a tu zona.')
    );
  end if;

  if not extensions.ST_Covers(v_ciudad.zona_servicio, v_cot.destino_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DESTINO_FUERA_DE_ZONA', 'message', format('El destino tiene que estar dentro de %s. Por ahora no hacemos envíos entre ciudades.', v_ciudad.nombre))
    );
  end if;

  v_nuevo_precio := public.calcular_precio_ciudad(v_ciudad.id, v_cot.distancia_m, v_ahora);

  if (v_nuevo_precio->>'precio_centavos')::bigint <> v_cot.precio_centavos
     or (v_nuevo_precio->>'recargo_centavos')::bigint <> v_cot.recargo_centavos
     or (v_nuevo_precio->>'comision_centavos')::bigint <> v_cot.comision_centavos
     or (v_nuevo_precio->>'ganancia_motociclista_centavos')::bigint <> v_cot.ganancia_motociclista_centavos
     or (v_nuevo_precio->>'cargo_cancelacion_centavos')::bigint <> v_cot.cargo_cancelacion_centavos then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PRECIO_CAMBIO', 'message', 'El precio cambió. Revisalo antes de pedir.'),
      'data', v_nuevo_precio
    );
  end if;

  if v_rol = 'particular' then
    v_modalidad := 'mercado_pago';
    v_estado_inicial := 'pendiente_pago'::public.estado_envio;
  else
    -- Lock por Comercio para serializar pedidos simultáneos contra el tope (AC-001)
    select * into v_com
    from public.comercios
    where perfil_id = v_uid
    for update;

    if not found then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'No encontramos los datos de tu comercio.')
      );
    end if;

    v_calc_cc := public._calcular_cuenta_corriente_comercio(v_uid, v_ahora);
    v_saldo_deudor := coalesce((v_calc_cc->>'saldo_deudor_centavos')::bigint, 0);
    v_saldo_neto := v_saldo_deudor - coalesce((v_calc_cc->>'saldo_a_favor_centavos')::bigint, 0);
    v_tope := coalesce((v_calc_cc->>'tope_centavos')::bigint, 5000000);

    if v_com.cuenta_corriente_estado = 'habilitada'
       and (v_saldo_neto + v_cot.precio_centavos) <= v_tope then
      v_modalidad := 'cuenta_corriente';
      v_estado_inicial := 'buscando'::public.estado_envio;
    else
      v_modalidad := 'mercado_pago';
      v_estado_inicial := 'pendiente_pago'::public.estado_envio;
      if v_com.cuenta_corriente_estado = 'pausada_manual' then
        v_motivo_pago := 'cuenta_pausada_manual';
      elsif v_com.cuenta_corriente_estado = 'pausada_vencimiento' then
        v_motivo_pago := 'cuenta_pausada_vencimiento';
      else
        v_motivo_pago := 'tope_excedido';
      end if;
    end if;
  end if;

  update public.cotizaciones
  set consumida_en = v_ahora
  where id = v_cot.id;

  insert into public.envios (
    ciudad_id,
    cliente_id,
    tipo_cliente,
    modalidad_pago,
    estado,
    origen_direccion,
    origen_punto,
    origen_place_id,
    destino_direccion,
    destino_punto,
    destino_place_id,
    distancia_m,
    duracion_seg,
    ruta_geojson,
    descripcion_paquete,
    destinatario_nombre,
    destinatario_telefono,
    precio_base_centavos,
    recargo_centavos,
    precio_centavos,
    comision_centavos,
    ganancia_motociclista_centavos,
    cargo_cancelacion_centavos,
    en_franja_critica,
    buscando_desde
  )
  values (
    v_cot.ciudad_id,
    v_uid,
    v_rol,
    v_modalidad,
    v_estado_inicial,
    v_cot.origen_direccion,
    v_cot.origen_punto,
    v_cot.origen_place_id,
    v_cot.destino_direccion,
    v_cot.destino_punto,
    v_cot.destino_place_id,
    v_cot.distancia_m,
    v_cot.duracion_seg,
    v_cot.ruta_geojson,
    v_desc,
    v_dest_nombre,
    v_dest_tel,
    v_cot.precio_base_centavos,
    v_cot.recargo_centavos,
    v_cot.precio_centavos,
    v_cot.comision_centavos,
    v_cot.ganancia_motociclista_centavos,
    v_cot.cargo_cancelacion_centavos,
    v_cot.en_franja_critica,
    case when v_estado_inicial = 'buscando' then v_ahora else null end
  )
  returning id into v_envio_id;

  if v_estado_inicial = 'pendiente_pago' then
    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
    values (v_envio_id, null, 'pendiente_pago', v_uid, v_rol);

    if v_rol = 'comercio' and v_motivo_pago = 'tope_excedido' then
      perform public._evaluar_alertas_tope_comercio(v_uid, v_ahora, true);
    end if;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', v_envio_id,
        'estado', 'pendiente_pago',
        'modalidad_pago', v_modalidad,
        'motivo_pago_envio', v_motivo_pago,
        'saldo_deudor_centavos', case when v_rol = 'comercio' then v_saldo_deudor else null end,
        'tope_centavos', case when v_rol = 'comercio' then v_tope else null end,
        'pin_visible', null,
        'precio_centavos', v_cot.precio_centavos,
        'recargo_centavos', v_cot.recargo_centavos,
        'en_franja_critica', v_cot.en_franja_critica,
        'buscando_desde', null,
        'creado_en', v_ahora
      )
    );
  end if;

  v_pin := public._confirmar_envio_interno(v_envio_id, v_uid, v_rol, null);

  if v_rol = 'comercio' then
    perform public._evaluar_alertas_tope_comercio(v_uid, v_ahora, false);
    v_saldo_deudor := greatest(0, v_saldo_neto + v_cot.precio_centavos);
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', v_envio_id,
      'estado', 'buscando',
      'modalidad_pago', v_modalidad,
      'motivo_pago_envio', null,
      'saldo_deudor_centavos', case when v_rol = 'comercio' then v_saldo_deudor else null end,
      'tope_centavos', case when v_rol = 'comercio' then v_tope else null end,
      'pin_visible', v_pin,
      'precio_centavos', v_cot.precio_centavos,
      'recargo_centavos', v_cot.recargo_centavos,
      'en_franja_critica', v_cot.en_franja_critica,
      'buscando_desde', v_ahora,
      'creado_en', v_ahora
    )
  );
end;
$$;

revoke all on function public.crear_envio(uuid, text, text, text) from public, anon;
grant execute on function public.crear_envio(uuid, text, text, text) to authenticated;

-- 8. liquidar_envio: no imputar cargo_cuenta_corriente en envíos pagados con Mercado Pago (AC-002)
create or replace function public.liquidar_envio(
  p_envio_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_envio public.envios%rowtype;
  v_ts timestamptz;
  v_ultimo_estado_anterior public.estado_envio;
  v_insertados integer := 0;
  v_row_count integer := 0;
begin
  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'Falta el envío a liquidar.')
    );
  end if;

  select * into v_envio
  from public.envios
  where id = p_envio_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  v_ts := coalesce(v_envio.finalizado_en, now());

  if v_envio.estado in ('entregado', 'no_entregado') then
    if v_envio.motociclista_id is null then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'El envío finalizado no tiene motociclista asignado.')
      );
    end if;

    if v_envio.ganancia_motociclista_centavos > 0 then
      insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
      values (v_envio.id, v_envio.motociclista_id, 'ganancia_motociclista', 'haber', v_envio.ganancia_motociclista_centavos, v_ts)
      on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente')) do nothing;
      get diagnostics v_row_count = row_count;
      v_insertados := v_insertados + v_row_count;
    end if;

    if v_envio.comision_centavos > 0 then
      insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
      values (v_envio.id, null, 'comision', 'haber', v_envio.comision_centavos, v_ts)
      on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente')) do nothing;
      get diagnostics v_row_count = row_count;
      v_insertados := v_insertados + v_row_count;
    end if;

    if v_envio.tipo_cliente = 'comercio'
       and v_envio.modalidad_pago = 'cuenta_corriente'
       and v_envio.precio_centavos > 0 then
      insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
      values (v_envio.id, v_envio.cliente_id, 'cargo_cuenta_corriente', 'debe', v_envio.precio_centavos, v_ts)
      on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente')) do nothing;
      get diagnostics v_row_count = row_count;
      v_insertados := v_insertados + v_row_count;
    end if;

  elsif v_envio.estado = 'cancelado' then
    if v_envio.motociclista_id is not null then
      select ev.estado_anterior into v_ultimo_estado_anterior
      from public.envio_eventos ev
      where ev.envio_id = p_envio_id
        and ev.estado_nuevo = 'cancelado'
      order by ev.creado_en desc, ev.id desc
      limit 1;

      if v_ultimo_estado_anterior = 'aceptado' and v_envio.cargo_cancelacion_centavos > 0 then
        insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
        values (v_envio.id, v_envio.motociclista_id, 'cargo_cancelacion', 'haber', v_envio.cargo_cancelacion_centavos, v_ts)
        on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente')) do nothing;
        get diagnostics v_row_count = row_count;
        v_insertados := v_insertados + v_row_count;

        if v_envio.tipo_cliente = 'comercio'
           and v_envio.modalidad_pago = 'cuenta_corriente' then
          insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
          values (v_envio.id, v_envio.cliente_id, 'cargo_cuenta_corriente', 'debe', v_envio.cargo_cancelacion_centavos, v_ts)
          on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente')) do nothing;
          get diagnostics v_row_count = row_count;
          v_insertados := v_insertados + v_row_count;
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', v_envio.id,
      'estado', v_envio.estado,
      'movimientos_insertados', v_insertados
    )
  );
end;
$$;

revoke all on function public.liquidar_envio(uuid) from public, anon, authenticated;
grant execute on function public.liquidar_envio(uuid) to service_role;

-- 9. cancelar_envio_cliente y expirar_envios: reembolsos por modalidad_pago = 'mercado_pago'
create or replace function public.cancelar_envio_cliente(
  p_envio_id uuid,
  p_aceptar_cargo boolean default false,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_envio public.envios%rowtype;
  v_pago public.pagos%rowtype;
  v_ahora timestamptz := now();
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_reembolso_encolado boolean := false;
  v_reembolso_monto bigint := 0;
  v_cargo_aplicado bigint := 0;
  v_reembolso_id uuid;
  v_evento_id uuid;
  v_liq jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para cancelar un envío.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is null or v_rol not in ('comercio', 'particular') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los clientes pueden cancelar sus envíos.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  select * into v_envio
  from public.envios
  where id = p_envio_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  if v_envio.cliente_id is distinct from v_uid then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Este envío no pertenece a tu cuenta.')
    );
  end if;

  if v_envio.estado = 'pendiente_pago' then
    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, 'pendiente_pago', 'cancelado', v_uid, v_rol, v_motivo);

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'estado', 'cancelado',
        'cargo_aplicado_centavos', 0,
        'reembolso_encolado', false,
        'reembolso_monto_centavos', 0
      )
    );
  elsif v_envio.estado = 'buscando' then
    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, 'buscando', 'cancelado', v_uid, v_rol, v_motivo);

    update public.ofertas
    set estado = 'expirada',
        actualizado_en = v_ahora
    where envio_id = p_envio_id
      and estado = 'pendiente';

    if v_envio.modalidad_pago = 'mercado_pago' then
      select * into v_pago
      from public.pagos
      where envio_id = p_envio_id
        and estado = 'approved'
        and es_tardio = false
        and es_duplicado = false
        and es_monto_divergente = false
      order by creado_en desc
      limit 1;

      if found then
        v_reembolso_monto := v_pago.monto_centavos;
        insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
        values (
          p_envio_id,
          v_pago.id,
          'cancelacion_buscando',
          v_reembolso_monto,
          'pendiente',
          'reembolso:' || v_pago.id::text || ':cancelacion_buscando'
        )
        on conflict (pago_id, motivo) do nothing
        returning id into v_reembolso_id;

        if v_reembolso_id is not null then
          perform public._encolar_tarea_saliente(
            'reembolso',
            p_envio_id,
            null,
            v_reembolso_id,
            null,
            jsonb_build_object('reembolso_id', v_reembolso_id, 'envio_id', p_envio_id, 'motivo', 'cancelacion_buscando'),
            'reembolso:' || v_reembolso_id::text,
            8
          );
        end if;
        v_reembolso_encolado := true;
      end if;
    elsif v_envio.tipo_cliente = 'comercio' then
      perform public._evaluar_alertas_tope_comercio(v_envio.cliente_id, v_ahora, false, true);
    end if;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'estado', 'cancelado',
        'cargo_aplicado_centavos', 0,
        'reembolso_encolado', v_reembolso_encolado,
        'reembolso_monto_centavos', v_reembolso_monto
      )
    );
  elsif v_envio.estado = 'aceptado' then
    if not coalesce(p_aceptar_cargo, false) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'REQUIERE_CONFIRMACION_CARGO',
          'message', 'Si cancelás ahora, se aplica un cargo por cancelación.'
        ),
        'data', jsonb_build_object(
          'cargo_cancelacion_centavos', v_envio.cargo_cancelacion_centavos
        )
      );
    end if;

    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, 'aceptado', 'cancelado', v_uid, v_rol, v_motivo)
    returning id into v_evento_id;

    v_liq := public.liquidar_envio(p_envio_id);
    if coalesce((v_liq->>'ok')::boolean, false) is false then
      raise exception 'Error al liquidar el envío %: %',
        p_envio_id,
        coalesce(v_liq->'error'->>'message', 'error desconocido')
        using errcode = 'P0001';
    end if;

    if v_envio.motociclista_id is not null then
      perform public._encolar_tarea_saliente(
        'push_motociclista',
        p_envio_id,
        v_envio.motociclista_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'envio_cancelado_cliente',
          'titulo', 'Envío cancelado',
          'cuerpo', 'El cliente canceló el envío que habías aceptado.',
          'url', '/motociclista',
          'envio_id', p_envio_id
        ),
        'push_motociclista:cancelado:' || v_evento_id::text,
        5
      );
    end if;

    v_cargo_aplicado := v_envio.cargo_cancelacion_centavos;

    if v_envio.modalidad_pago = 'mercado_pago' then
      select * into v_pago
      from public.pagos
      where envio_id = p_envio_id
        and estado = 'approved'
        and es_tardio = false
        and es_duplicado = false
        and es_monto_divergente = false
      order by creado_en desc
      limit 1;

      if found then
        v_reembolso_monto := greatest(0, v_pago.monto_centavos - v_cargo_aplicado);
        if v_reembolso_monto > 0 then
          insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
          values (
            p_envio_id,
            v_pago.id,
            'cancelacion_aceptado',
            v_reembolso_monto,
            'pendiente',
            'reembolso:' || v_pago.id::text || ':cancelacion_aceptado'
          )
          on conflict (pago_id, motivo) do nothing
          returning id into v_reembolso_id;

          if v_reembolso_id is not null then
            perform public._encolar_tarea_saliente(
              'reembolso',
              p_envio_id,
              null,
              v_reembolso_id,
              null,
              jsonb_build_object('reembolso_id', v_reembolso_id, 'envio_id', p_envio_id, 'motivo', 'cancelacion_aceptado'),
              'reembolso:' || v_reembolso_id::text,
              8
            );
          end if;
          v_reembolso_encolado := true;
        end if;
      end if;
    elsif v_envio.tipo_cliente = 'comercio' then
      perform public._evaluar_alertas_tope_comercio(v_envio.cliente_id, v_ahora, false, true);
    end if;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'estado', 'cancelado',
        'cargo_aplicado_centavos', v_cargo_aplicado,
        'reembolso_encolado', v_reembolso_encolado,
        'reembolso_monto_centavos', v_reembolso_monto
      )
    );
  else
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Ya no podés cancelar este envío.')
    );
  end if;
end;
$$;

revoke all on function public.cancelar_envio_cliente(uuid, boolean, text) from public, anon;
grant execute on function public.cancelar_envio_cliente(uuid, boolean, text) to authenticated;

create or replace function public.expirar_envios()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.config%rowtype;
  v_ahora timestamptz := now();
  v_row public.envios%rowtype;
  v_pago public.pagos%rowtype;
  v_reembolso_id uuid;
  v_exp_buscando integer := 0;
  v_exp_pendiente integer := 0;
begin
  select * into v_cfg from public.config where id = 1;
  if not found then
    return jsonb_build_object('expirados_buscando', 0, 'expirados_pendiente_pago', 0);
  end if;

  for v_row in
    select *
    from public.envios
    where estado = 'buscando'
      and buscando_desde is not null
      and buscando_desde < v_ahora - make_interval(mins => v_cfg.expiracion_buscando_minutos)
    order by id asc
    for update
  loop
    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = v_row.id
      and estado = 'buscando';

    if found then
      insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
      values (v_row.id, 'buscando', 'cancelado', null, null, 'Expiración automática sin motociclista');

      update public.ofertas
      set estado = 'expirada',
          actualizado_en = v_ahora
      where envio_id = v_row.id
        and estado = 'pendiente';

      perform public._encolar_tarea_saliente(
        'push_cliente',
        v_row.id,
        v_row.cliente_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'envio_expirado',
          'titulo', 'No encontramos moto',
          'cuerpo',
            case
              when v_row.modalidad_pago = 'mercado_pago' then 'No encontramos moto para tu envío. Vamos a procesar tu devolución.'
              else 'No encontramos moto disponible para tu envío.'
            end,
          'url', '/cliente/envios/' || v_row.id::text,
          'envio_id', v_row.id
        ),
        'push_cliente:expirado:' || v_row.id::text,
        5
      );

      if v_row.modalidad_pago = 'mercado_pago' then
        select * into v_pago
        from public.pagos
        where envio_id = v_row.id
          and estado = 'approved'
          and es_tardio = false
          and es_duplicado = false
          and es_monto_divergente = false
        order by creado_en desc
        limit 1;

        if found then
          v_reembolso_id := null;
          insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
          values (
            v_row.id,
            v_pago.id,
            'expiracion',
            v_pago.monto_centavos,
            'pendiente',
            'reembolso:' || v_pago.id::text || ':expiracion'
          )
          on conflict (pago_id, motivo) do nothing
          returning id into v_reembolso_id;

          if v_reembolso_id is not null then
            perform public._encolar_tarea_saliente(
              'reembolso',
              v_row.id,
              null,
              v_reembolso_id,
              null,
              jsonb_build_object('reembolso_id', v_reembolso_id, 'envio_id', v_row.id, 'motivo', 'expiracion'),
              'reembolso:' || v_reembolso_id::text,
              8
            );
          end if;
        end if;
      elsif v_row.tipo_cliente = 'comercio' then
        perform public._evaluar_alertas_tope_comercio(v_row.cliente_id, v_ahora, false, true);
      end if;

      v_exp_buscando := v_exp_buscando + 1;
    end if;
  end loop;

  for v_row in
    select *
    from public.envios
    where estado = 'pendiente_pago'
      and creado_en < v_ahora - make_interval(mins => v_cfg.expiracion_pendiente_pago_minutos)
    order by id asc
    for update
  loop
    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = v_row.id
      and estado = 'pendiente_pago';

    if found then
      insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
      values (v_row.id, 'pendiente_pago', 'cancelado', null, null, 'Expiración automática de pago pendiente');

      v_exp_pendiente := v_exp_pendiente + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'expirados_buscando', v_exp_buscando,
    'expirados_pendiente_pago', v_exp_pendiente
  );
end;
$$;

revoke all on function public.expirar_envios() from public, anon, authenticated;
grant execute on function public.expirar_envios() to service_role;

-- 10. obtener_gasto_mensual_comercio ampliada (mantiene todos los campos existentes de F-07)
create or replace function public.obtener_gasto_mensual_comercio()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_mes_actual date := date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_calc jsonb;
  v_meses jsonb := '[]'::jsonb;
  v_pagos jsonb := '[]'::jsonb;
  v_actual_centavos bigint := 0;
  v_actual_envios integer := 0;
  v_actual_estado text := 'pendiente';
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para ver tu gasto mensual.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'comercio' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Esta sección es exclusiva para comercios.')
    );
  end if;

  v_calc := public._calcular_cuenta_corriente_comercio(v_uid, now());
  if v_calc is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMERCIO_NO_ENCONTRADO', 'message', 'No encontramos los datos de tu comercio.')
    );
  end if;

  v_meses := coalesce(v_calc->'meses', '[]'::jsonb);

  select
    coalesce((item->>'total_centavos')::bigint, 0),
    coalesce((item->>'cantidad_envios')::integer, 0),
    coalesce(item->>'estado', 'pendiente')
  into v_actual_centavos, v_actual_envios, v_actual_estado
  from jsonb_array_elements(v_meses) item
  where item->>'mes_inicio' = to_char(v_mes_actual, 'YYYY-MM-DD')
  limit 1;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', pc.id,
        'monto_centavos', pc.monto_centavos,
        'estado', pc.estado,
        'estado_detalle', pc.estado_detalle,
        'mp_order_id', pc.mp_order_id,
        'acreditado_en', pc.acreditado_en,
        'creado_en', pc.creado_en
      )
      order by pc.creado_en desc
    ),
    '[]'::jsonb
  )
  into v_pagos
  from (
    select * from public.pagos_cuenta_corriente
    where perfil_id = v_uid
    order by creado_en desc
    limit 20
  ) pc;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'mes_actual_inicio', to_char(v_mes_actual, 'YYYY-MM-DD'),
      'mes_actual_centavos', coalesce(v_actual_centavos, 0),
      'mes_actual_envios', coalesce(v_actual_envios, 0),
      'mes_actual_estado', coalesce(v_actual_estado, 'pendiente'),
      'meses', v_meses,
      'cuenta_corriente', v_calc - 'meses',
      'pagos_recientes', v_pagos
    )
  );
end;
$$;

revoke all on function public.obtener_gasto_mensual_comercio() from public, anon;
grant execute on function public.obtener_gasto_mensual_comercio() to authenticated;

-- 11. admin_obtener_config ampliada (preserva firma y campos de 0033)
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
      'cc_tope_general_centavos', coalesce(v_cfg.cc_tope_general_centavos, 5000000),
      'cc_dia_vencimiento', coalesce(v_cfg.cc_dia_vencimiento, 10),
      'cc_umbral_aviso_pct', coalesce(v_cfg.cc_umbral_aviso_pct, 80),
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

revoke all on function public.admin_obtener_config() from public, anon;
grant execute on function public.admin_obtener_config() to authenticated;

-- 12. admin_actualizar_liquidacion_comercio: si paga a mano, registrar asiento pago_cuenta_corriente y sincronizar
create or replace function public.admin_actualizar_liquidacion_comercio(
  p_perfil_id uuid,
  p_mes_inicio date,
  p_accion text,
  p_referencia text default null,
  p_nota text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_mes_actual date := date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_mes date;
  v_rango daterange;
  v_monto bigint := 0;
  v_pendiente_mes bigint := 0;
  v_calc jsonb;
  v_liq public.liquidaciones%rowtype;
  v_accion text := lower(trim(coalesce(p_accion, '')));
  v_ref text := nullif(trim(coalesce(p_referencia, '')), '');
  v_nota text := nullif(trim(coalesce(p_nota, '')), '');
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede gestionar cuentas corrientes.')
    );
  end if;

  if p_perfil_id is null or p_mes_inicio is null or v_accion not in ('facturar', 'pagar') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Indicá comercio, mes y acción válida (facturar o pagar).')
    );
  end if;

  select rol into v_rol from public.perfiles where id = p_perfil_id;
  if v_rol is distinct from 'comercio' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMERCIO_NO_ENCONTRADO', 'message', 'No encontramos ese comercio.')
    );
  end if;

  v_mes := date_trunc('month', p_mes_inicio)::date;
  if p_mes_inicio <> v_mes then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PERIODO_INVALIDO', 'message', 'El mes debe indicarse con el primer día del mes calendario.')
    );
  end if;

  if v_mes >= v_mes_actual then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PERIODO_NO_CERRADO', 'message', 'Solo podés facturar o cobrar meses calendario cerrados en Buenos Aires.')
    );
  end if;

  v_rango := daterange(v_mes, (v_mes + interval '1 month')::date, '[)');

  if v_accion = 'facturar' then
    if exists (
      select 1 from public.liquidaciones
      where perfil_id = p_perfil_id and tipo = 'comercio' and periodo = v_rango
    ) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'LIQUIDACION_YA_EXISTE', 'message', 'Ese mes ya fue facturado para este comercio.')
      );
    end if;

    select coalesce(
      sum(case when m.sentido = 'debe' then m.monto_centavos else -m.monto_centavos end),
      0
    )::bigint
    into v_monto
    from public.movimientos m
    where m.perfil_id = p_perfil_id
      and m.tipo in ('cargo_cuenta_corriente', 'ajuste')
      and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ v_rango;

    if v_monto <= 0 then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'SALDO_NO_POSITIVO', 'message', 'El saldo neto del mes debe ser mayor a cero para facturar.')
      );
    end if;

    begin
      insert into public.liquidaciones (
        perfil_id,
        tipo,
        periodo,
        monto_centavos,
        facturado_en,
        referencia,
        nota
      )
      values (
        p_perfil_id,
        'comercio',
        v_rango,
        v_monto,
        now(),
        v_ref,
        v_nota
      )
      returning * into v_liq;
    exception
      when exclusion_violation then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'LIQUIDACION_YA_EXISTE', 'message', 'Ya existe una liquidación registrada para ese comercio y período.')
        );
    end;
  else
    select * into v_liq
    from public.liquidaciones
    where perfil_id = p_perfil_id
      and tipo = 'comercio'
      and periodo = v_rango
    for update;

    if not found or v_liq.facturado_en is null then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'REQUIERE_FACTURADO_PREVIO', 'message', 'Tenés que marcar el período como facturado antes de registrar el pago.')
      );
    end if;

    if v_liq.pagado_en is not null then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'LIQUIDACION_YA_PAGADA', 'message', 'Ese período ya fue marcado como pagado.')
      );
    end if;

    v_calc := public._calcular_cuenta_corriente_comercio(p_perfil_id, now());

    -- REV-F17-02: los pagos en movimientos se imputan en orden cronológico (FIFO).
    -- Evitar inconsistencia entre liquidaciones.pagado_en y el saldo por mes en /cliente/gasto.
    if exists (
      select 1
      from jsonb_array_elements(coalesce(v_calc->'meses', '[]'::jsonb)) item
      where coalesce((item->>'es_cerrado')::boolean, false)
        and (item->>'mes_inicio') < to_char(v_mes, 'YYYY-MM-DD')
        and coalesce((item->>'pendiente_centavos')::bigint, 0) > 0
    ) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'MES_ANTERIOR_IMPAGO',
          'message', 'Hay un mes cerrado anterior pendiente de pago. Registrá el pago del mes más antiguo primero (los pagos se imputan en orden cronológico).'
        )
      );
    end if;

    select coalesce((item->>'pendiente_centavos')::bigint, 0)
    into v_pendiente_mes
    from jsonb_array_elements(coalesce(v_calc->'meses', '[]'::jsonb)) item
    where item->>'mes_inicio' = to_char(v_mes, 'YYYY-MM-DD')
    limit 1;

    if v_pendiente_mes > 0 then
      insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, nota, creado_en)
      values (
        null,
        p_perfil_id,
        'pago_cuenta_corriente',
        'haber',
        v_pendiente_mes,
        coalesce(v_nota, 'Pago manual registrado por administrador' || coalesce(' — Ref: ' || v_ref, '')),
        now()
      );
    end if;

    update public.liquidaciones
    set
      pagado_en = now(),
      imputado_en_movimientos = true,
      referencia = coalesce(v_ref, referencia),
      nota = coalesce(v_nota, nota)
    where id = v_liq.id
    returning * into v_liq;

    perform public._sincronizar_liquidaciones_y_estado_cc(p_perfil_id, v_ref, now());
  end if;

  perform public._registrar_admin_auditoria(
    v_uid,
    case when v_accion = 'facturar' then 'facturar_cuenta_corriente' else 'pagar_cuenta_corriente' end,
    'liquidacion',
    v_liq.id,
    coalesce(v_nota, 'Actualización de cuenta corriente comercial'),
    jsonb_build_object(
      'perfil_id', p_perfil_id,
      'mes_inicio', to_char(v_mes, 'YYYY-MM-DD'),
      'accion', v_accion,
      'monto_centavos', v_liq.monto_centavos
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'liquidacion_id', v_liq.id,
      'perfil_id', v_liq.perfil_id,
      'mes_inicio', to_char(v_mes, 'YYYY-MM-DD'),
      'monto_centavos', v_liq.monto_centavos,
      'estado', case when v_liq.pagado_en is not null then 'pagado' else 'facturado' end,
      'facturado_en', v_liq.facturado_en,
      'pagado_en', v_liq.pagado_en,
      'referencia', v_liq.referencia
    )
  );
end;
$$;

revoke all on function public.admin_actualizar_liquidacion_comercio(uuid, date, text, text, text) from public, anon;
grant execute on function public.admin_actualizar_liquidacion_comercio(uuid, date, text, text, text) to authenticated;

-- 13. Nuevas RPCs para Comercios (authenticated)
create or replace function public.obtener_resumen_cuenta_corriente_comercio()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_calc jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para ver tu cuenta corriente.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'comercio' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Esta sección es exclusiva para comercios.')
    );
  end if;

  v_calc := public._calcular_cuenta_corriente_comercio(v_uid, now());
  if v_calc is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMERCIO_NO_ENCONTRADO', 'message', 'No encontramos los datos de tu comercio.')
    );
  end if;

  return jsonb_build_object('ok', true, 'data', v_calc - 'meses');
end;
$$;

revoke all on function public.obtener_resumen_cuenta_corriente_comercio() from public, anon;
grant execute on function public.obtener_resumen_cuenta_corriente_comercio() to authenticated;

create or replace function public.crear_intento_pago_cuenta_corriente(
  p_monto_centavos bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_calc jsonb;
  v_saldo bigint;
  v_pendiente_activo bigint := 0;
  v_pago public.pagos_cuenta_corriente%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para pagar tu cuenta corriente.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'comercio' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los comercios pueden pagar su cuenta corriente.')
    );
  end if;

  if p_monto_centavos is null or p_monto_centavos <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MONTO_INVALIDO', 'message', 'Ingresá un monto mayor a cero.')
    );
  end if;

  -- Lock comercio para evitar dos intentos simultáneos sobre un saldo inexistente
  perform 1 from public.comercios where perfil_id = v_uid for update;
  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMERCIO_NO_ENCONTRADO', 'message', 'No encontramos los datos de tu comercio.')
    );
  end if;

  v_calc := public._calcular_cuenta_corriente_comercio(v_uid, now());
  v_saldo := coalesce((v_calc->>'saldo_deudor_centavos')::bigint, 0);

  if v_saldo <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SIN_SALDO_DEUDOR', 'message', 'No tenés saldo pendiente para pagar en este momento.')
    );
  end if;

  if p_monto_centavos > v_saldo then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MONTO_EXCEDE_SALDO', 'message', 'El monto no puede superar tu saldo deudor actual.')
    );
  end if;

  select coalesce(sum(monto_centavos), 0)::bigint
  into v_pendiente_activo
  from public.pagos_cuenta_corriente
  where perfil_id = v_uid
    and estado = 'pendiente'
    and creado_en >= now() - interval '60 minutes';

  if v_pendiente_activo > 0 and p_monto_centavos > greatest(0, v_saldo - v_pendiente_activo) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'PAGO_PENDIENTE_EN_CURSO',
        'message', format(
          'Ya tenés un pago pendiente en curso por %s. Esperá a que se confirme o venza antes de iniciar otro por ese monto.',
          public._formatear_ars_centavos(v_pendiente_activo)
        )
      )
    );
  end if;

  insert into public.pagos_cuenta_corriente (perfil_id, monto_centavos, moneda, estado)
  values (v_uid, p_monto_centavos, 'ARS', 'pendiente')
  returning * into v_pago;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'pago_cc_id', v_pago.id,
      'perfil_id', v_pago.perfil_id,
      'monto_centavos', v_pago.monto_centavos,
      'saldo_deudor_centavos', v_saldo,
      'estado', v_pago.estado,
      'creado_en', v_pago.creado_en
    )
  );
end;
$$;

revoke all on function public.crear_intento_pago_cuenta_corriente(bigint) from public, anon;
grant execute on function public.crear_intento_pago_cuenta_corriente(bigint) to authenticated;

-- 14. Nuevas RPCs de Administrador (authenticated, validadas con es_admin() y auditadas)
create or replace function public.admin_listar_estado_cuentas_comercios(
  p_filtro text default 'todos'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_cfg public.config%rowtype;
  v_filtro text := lower(trim(coalesce(p_filtro, 'todos')));
  v_items jsonb := '[]'::jsonb;
  v_rec record;
  v_calc jsonb;
  v_umbral numeric;
  v_incluir boolean;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede consultar cuentas corrientes.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;
  v_umbral := coalesce(v_cfg.cc_umbral_aviso_pct, 80);

  for v_rec in
    select
      c.perfil_id,
      c.nombre_comercio,
      c.cuit,
      p.nombre as contacto_nombre
    from public.comercios c
    join public.perfiles p on p.id = c.perfil_id
    order by c.nombre_comercio asc
  loop
    v_calc := public._calcular_cuenta_corriente_comercio(v_rec.perfil_id, now());
    if v_calc is null then
      continue;
    end if;

    if v_filtro = 'alerta' then
      v_incluir := (
        coalesce((v_calc->>'porcentaje_usado')::numeric, 0) >= v_umbral
        or coalesce((v_calc->>'tiene_vencido')::boolean, false)
        or (v_calc->>'estado') = 'pausada_vencimiento'
      );
    else
      v_incluir := true;
    end if;

    if v_incluir then
      v_items := v_items || jsonb_build_array(
        jsonb_build_object(
          'perfil_id', v_rec.perfil_id,
          'nombre_comercio', v_rec.nombre_comercio,
          'cuit', v_rec.cuit,
          'contacto_nombre', v_rec.contacto_nombre,
          'estado', v_calc->>'estado',
          'motivo', v_calc->>'motivo',
          'actualizada_en', v_calc->>'actualizada_en',
          'tope_propio_centavos', v_calc->'tope_propio_centavos',
          'tope_general_centavos', v_calc->'tope_general_centavos',
          'tope_centavos', v_calc->'tope_centavos',
          'saldo_movimientos_centavos', v_calc->'saldo_movimientos_centavos',
          'saldo_en_curso_centavos', v_calc->'saldo_en_curso_centavos',
          'envios_en_curso', v_calc->'envios_en_curso',
          'saldo_deudor_centavos', v_calc->'saldo_deudor_centavos',
          'saldo_a_favor_centavos', v_calc->'saldo_a_favor_centavos',
          'disponible_centavos', v_calc->'disponible_centavos',
          'porcentaje_usado', v_calc->'porcentaje_usado',
          'saldo_cerrado_pendiente_centavos', v_calc->'saldo_cerrado_pendiente_centavos',
          'saldo_vencido_centavos', v_calc->'saldo_vencido_centavos',
          'tiene_vencido', v_calc->'tiene_vencido',
          'ultimo_pago_en', v_calc->'ultimo_pago_en'
        )
      );
    end if;
  end loop;

  select coalesce(
    jsonb_agg(item order by coalesce((item->>'porcentaje_usado')::numeric, 0) desc, item->>'nombre_comercio' asc),
    '[]'::jsonb
  )
  into v_items
  from jsonb_array_elements(v_items) item;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'filtro', v_filtro,
      'cc_tope_general_centavos', coalesce(v_cfg.cc_tope_general_centavos, 5000000),
      'cc_dia_vencimiento', coalesce(v_cfg.cc_dia_vencimiento, 10),
      'cc_umbral_aviso_pct', coalesce(v_cfg.cc_umbral_aviso_pct, 80),
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.admin_listar_estado_cuentas_comercios(text) from public, anon;
grant execute on function public.admin_listar_estado_cuentas_comercios(text) to authenticated;

create or replace function public.admin_actualizar_tope_comercio(
  p_perfil_id uuid,
  p_tope_centavos bigint default null,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_com public.comercios%rowtype;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_calc jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede cambiar el tope de cuenta corriente.')
    );
  end if;

  if p_perfil_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Indicá el comercio a actualizar.')
    );
  end if;

  if p_tope_centavos is not null and p_tope_centavos <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MONTO_INVALIDO', 'message', 'El tope debe ser mayor a cero (o vacío para usar el general).')
    );
  end if;

  select * into v_com
  from public.comercios
  where perfil_id = p_perfil_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMERCIO_NO_ENCONTRADO', 'message', 'No encontramos ese comercio.')
    );
  end if;

  update public.comercios
  set tope_cuenta_corriente_centavos = p_tope_centavos
  where perfil_id = p_perfil_id
  returning * into v_com;

  perform public._evaluar_alertas_tope_comercio(p_perfil_id, now(), false, true);
  v_calc := public._calcular_cuenta_corriente_comercio(p_perfil_id, now());

  perform public._registrar_admin_auditoria(
    v_uid,
    'actualizar_tope_cuenta_corriente',
    'comercio',
    p_perfil_id,
    coalesce(v_motivo, case when p_tope_centavos is null then 'Restaurar tope general' else 'Actualización de tope propio' end),
    jsonb_build_object(
      'tope_propio_centavos', p_tope_centavos,
      'tope_efectivo_centavos', v_calc->'tope_centavos'
    )
  );

  return jsonb_build_object('ok', true, 'data', v_calc - 'meses');
end;
$$;

revoke all on function public.admin_actualizar_tope_comercio(uuid, bigint, text) from public, anon;
grant execute on function public.admin_actualizar_tope_comercio(uuid, bigint, text) to authenticated;

create or replace function public.admin_actualizar_estado_cuenta_corriente(
  p_perfil_id uuid,
  p_estado text,
  p_motivo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_com public.comercios%rowtype;
  v_estado text := lower(trim(coalesce(p_estado, '')));
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_ahora timestamptz := now();
  v_estado_anterior text;
  v_calc jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede habilitar o pausar la cuenta corriente.')
    );
  end if;

  if p_perfil_id is null or v_estado not in ('habilitada', 'pausada_manual') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Indicá el comercio y un estado válido (habilitada o pausada_manual).')
    );
  end if;

  if char_length(v_motivo) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTIVO_OBLIGATORIO', 'message', 'Ingresá un motivo para registrar el cambio.')
    );
  end if;

  select * into v_com
  from public.comercios
  where perfil_id = p_perfil_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'COMERCIO_NO_ENCONTRADO', 'message', 'No encontramos ese comercio.')
    );
  end if;

  v_estado_anterior := v_com.cuenta_corriente_estado;

  update public.comercios
  set cuenta_corriente_estado = v_estado,
      cuenta_corriente_motivo = v_motivo,
      cuenta_corriente_actualizada_en = v_ahora
  where perfil_id = p_perfil_id
  returning * into v_com;

  perform public._registrar_admin_auditoria(
    v_uid,
    case when v_estado = 'habilitada' then 'habilitar_cuenta_corriente' else 'pausar_cuenta_corriente' end,
    'comercio',
    p_perfil_id,
    v_motivo,
    jsonb_build_object(
      'estado_anterior', v_estado_anterior,
      'estado_nuevo', v_estado
    )
  );

  perform public._encolar_tarea_saliente(
    'aviso_cuenta_corriente',
    null,
    p_perfil_id,
    null,
    null,
    jsonb_build_object(
      'evento', case when v_estado = 'habilitada' then 'cc_habilitada_admin' else 'cc_pausada_admin' end,
      'canal', 'push_y_email',
      'titulo', case when v_estado = 'habilitada' then 'Tu cuenta corriente está habilitada' else 'Tu cuenta corriente fue pausada' end,
      'cuerpo', case
        when v_estado = 'habilitada' then 'Ya podés pedir envíos sumándolos a tu cuenta corriente. Motivo: ' || v_motivo
        else 'Mientras esté pausada, vas a pagar cada envío con Mercado Pago. Motivo: ' || v_motivo
      end,
      'url', '/cliente/gasto',
      'email_asunto', case
        when v_estado = 'habilitada' then 'Tu cuenta corriente está habilitada — motoEnvios'
        else 'Tu cuenta corriente fue pausada — motoEnvios'
      end
    ),
    'cc_estado_admin:' || p_perfil_id::text || ':' || gen_random_uuid()::text,
    5
  );

  v_calc := public._calcular_cuenta_corriente_comercio(p_perfil_id, v_ahora);
  return jsonb_build_object('ok', true, 'data', v_calc - 'meses');
end;
$$;

revoke all on function public.admin_actualizar_estado_cuenta_corriente(uuid, text, text) from public, anon;
grant execute on function public.admin_actualizar_estado_cuenta_corriente(uuid, text, text) to authenticated;

create or replace function public.admin_actualizar_config_cuenta_corriente(
  p_tope_general_centavos bigint,
  p_dia_vencimiento integer,
  p_umbral_aviso_pct integer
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede cambiar la configuración de cuentas corrientes.')
    );
  end if;

  if p_tope_general_centavos is null or p_tope_general_centavos <= 0
     or p_dia_vencimiento is null or p_dia_vencimiento < 1 or p_dia_vencimiento > 28
     or p_umbral_aviso_pct is null or p_umbral_aviso_pct < 1 or p_umbral_aviso_pct > 99 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PARAMETROS_INVALIDOS', 'message', 'Revisá el tope general (> 0), día de vencimiento (1 a 28) y umbral de aviso (1 a 99%).')
    );
  end if;

  update public.config
  set cc_tope_general_centavos = p_tope_general_centavos,
      cc_dia_vencimiento = p_dia_vencimiento::smallint,
      cc_umbral_aviso_pct = p_umbral_aviso_pct::smallint,
      actualizado_en = now()
  where id = 1
  returning * into v_cfg;

  perform public._registrar_admin_auditoria(
    v_uid,
    'actualizar_config_cuenta_corriente',
    'config',
    null,
    'Actualización de parámetros generales de cuenta corriente',
    jsonb_build_object(
      'cc_tope_general_centavos', v_cfg.cc_tope_general_centavos,
      'cc_dia_vencimiento', v_cfg.cc_dia_vencimiento,
      'cc_umbral_aviso_pct', v_cfg.cc_umbral_aviso_pct
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'cc_tope_general_centavos', v_cfg.cc_tope_general_centavos,
      'cc_dia_vencimiento', v_cfg.cc_dia_vencimiento,
      'cc_umbral_aviso_pct', v_cfg.cc_umbral_aviso_pct,
      'actualizado_en', v_cfg.actualizado_en
    )
  );
end;
$$;

revoke all on function public.admin_actualizar_config_cuenta_corriente(bigint, integer, integer) from public, anon;
grant execute on function public.admin_actualizar_config_cuenta_corriente(bigint, integer, integer) to authenticated;

-- 15. RPCs service_role: webhook MP de cuenta corriente y tareas programadas
create or replace function public.procesar_pago_cuenta_corriente_mp(
  p_pago_cc_id uuid,
  p_mp_payment_id text,
  p_mp_order_id text,
  p_estado text,
  p_estado_detalle text,
  p_monto_centavos bigint,
  p_moneda text default 'ARS',
  p_payload_resumen jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_pago public.pagos_cuenta_corriente%rowtype;
  v_mp_payment_id text := trim(coalesce(p_mp_payment_id, ''));
  v_mp_order_id text := nullif(trim(coalesce(p_mp_order_id, '')), '');
  v_estado text := lower(trim(coalesce(p_estado, '')));
  v_moneda text := upper(trim(coalesce(p_moneda, 'ARS')));
  v_ahora timestamptz := now();
  v_sync jsonb := '{}'::jsonb;
  v_calc jsonb;
  v_admin_id uuid;
  v_nombre_comercio text;
begin
  if p_pago_cc_id is null or char_length(v_mp_payment_id) = 0 or char_length(v_estado) = 0 or p_monto_centavos is null or p_monto_centavos <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Faltan datos válidos del pago de cuenta corriente.')
    );
  end if;

  select * into v_pago
  from public.pagos_cuenta_corriente
  where id = p_pago_cc_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PAGO_NO_ENCONTRADO', 'message', 'No encontramos el intento de pago de cuenta corriente.')
    );
  end if;

  -- Idempotencia: si ya está aprobado o en el mismo estado con el mismo payment_id, no duplicar
  if v_pago.estado = 'aprobado' then
    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'pago_cc_id', v_pago.id,
        'perfil_id', v_pago.perfil_id,
        'estado', v_pago.estado,
        'idempotente', true,
        'resultado', 'duplicado_idempotente'
      )
    );
  end if;

  if v_estado <> 'approved' then
    update public.pagos_cuenta_corriente
    set estado = case
          when v_estado in ('rejected') then 'rechazado'
          when v_estado in ('cancelled', 'canceled', 'expired') then 'cancelado'
          else 'pendiente'
        end,
        estado_detalle = p_estado_detalle,
        mp_order_id = coalesce(v_mp_order_id, mp_order_id),
        mp_payment_id = v_mp_payment_id,
        payload_resumen = coalesce(p_payload_resumen, payload_resumen)
    where id = v_pago.id
    returning * into v_pago;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'pago_cc_id', v_pago.id,
        'perfil_id', v_pago.perfil_id,
        'estado', v_pago.estado,
        'idempotente', false,
        'resultado', 'pago_no_aprobado'
      )
    );
  end if;

  -- Pago aprobado: validar moneda y monto exacto contra el intento creado
  if v_moneda <> 'ARS' or p_monto_centavos <> v_pago.monto_centavos then
    update public.pagos_cuenta_corriente
    set estado = 'rechazado',
        estado_detalle = 'monto_o_moneda_divergente',
        mp_order_id = coalesce(v_mp_order_id, mp_order_id),
        mp_payment_id = v_mp_payment_id,
        payload_resumen = coalesce(p_payload_resumen, payload_resumen)
    where id = v_pago.id
    returning * into v_pago;

    select nombre_comercio into v_nombre_comercio
    from public.comercios
    where perfil_id = v_pago.perfil_id;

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
          'evento', 'cc_pago_divergente_admin',
          'canal', 'push_y_email',
          'titulo', format('Pago divergente de %s', coalesce(v_nombre_comercio, 'Comercio')),
          'cuerpo', format(
            'Mercado Pago aprobó un pago por %s %s pero el intento era por %s ARS. Revisar y conciliar manualmente.',
            public._formatear_ars_centavos(p_monto_centavos),
            v_moneda,
            public._formatear_ars_centavos(v_pago.monto_centavos)
          ),
          'url', '/admin/liquidaciones?tab=comercios',
          'email_asunto', format('Pago CC divergente: %s — motoEnvios', coalesce(v_nombre_comercio, 'Comercio'))
        ),
        'cc_pago_divergente_admin:' || v_pago.id::text || ':' || v_admin_id::text,
        5
      );
    end loop;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'pago_cc_id', v_pago.id,
        'perfil_id', v_pago.perfil_id,
        'estado', v_pago.estado,
        'idempotente', false,
        'resultado', 'monto_divergente'
      )
    );
  end if;

  update public.pagos_cuenta_corriente
  set estado = 'aprobado',
      estado_detalle = p_estado_detalle,
      mp_order_id = coalesce(v_mp_order_id, mp_order_id),
      mp_payment_id = v_mp_payment_id,
      payload_resumen = coalesce(p_payload_resumen, payload_resumen),
      acreditado_en = v_ahora
  where id = v_pago.id
  returning * into v_pago;

  insert into public.movimientos (
    envio_id,
    perfil_id,
    tipo,
    sentido,
    monto_centavos,
    nota,
    pago_cuenta_corriente_id,
    creado_en
  )
  values (
    null,
    v_pago.perfil_id,
    'pago_cuenta_corriente',
    'haber',
    v_pago.monto_centavos,
    'Pago de cuenta corriente con Mercado Pago' || coalesce(' — Order ' || v_pago.mp_order_id, ''),
    v_pago.id,
    v_ahora
  )
  on conflict (pago_cuenta_corriente_id) where pago_cuenta_corriente_id is not null do nothing;

  v_sync := public._sincronizar_liquidaciones_y_estado_cc(
    v_pago.perfil_id,
    coalesce(v_pago.mp_order_id, v_pago.mp_payment_id),
    v_ahora
  );

  v_calc := public._calcular_cuenta_corriente_comercio(v_pago.perfil_id, v_ahora);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'pago_cc_id', v_pago.id,
      'perfil_id', v_pago.perfil_id,
      'estado', 'aprobado',
      'idempotente', false,
      'resultado', 'acreditado',
      'reactivada', coalesce((v_sync->>'reactivada')::boolean, false),
      'meses_marcados', coalesce((v_sync->>'meses_marcados')::integer, 0),
      'saldo_deudor_centavos', coalesce((v_calc->>'saldo_deudor_centavos')::bigint, 0)
    )
  );
end;
$$;

revoke all on function public.procesar_pago_cuenta_corriente_mp(uuid, text, text, text, text, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.procesar_pago_cuenta_corriente_mp(uuid, text, text, text, text, bigint, text, jsonb) to service_role;

create or replace function public.procesar_vencimientos_cuenta_corriente(
  p_ahora timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rec record;
  v_calc jsonb;
  v_vencido bigint;
  v_primer_mes text;
  v_pausadas integer := 0;
  v_admin_id uuid;
begin
  for v_rec in
    select perfil_id, nombre_comercio
    from public.comercios
    where cuenta_corriente_estado = 'habilitada'
    order by perfil_id asc
    for update
  loop
    v_calc := public._calcular_cuenta_corriente_comercio(v_rec.perfil_id, p_ahora);
    if v_calc is null then
      continue;
    end if;

    v_vencido := coalesce((v_calc->>'saldo_vencido_centavos')::bigint, 0);
    v_primer_mes := v_calc->>'primer_mes_vencido';

    if v_vencido > 0 and v_primer_mes is not null then
      update public.comercios
      set cuenta_corriente_estado = 'pausada_vencimiento',
          cuenta_corriente_motivo = 'Pausada automáticamente por saldo vencido',
          cuenta_corriente_actualizada_en = p_ahora
      where perfil_id = v_rec.perfil_id;

      v_pausadas := v_pausadas + 1;

      perform public._encolar_tarea_saliente(
        'aviso_cuenta_corriente',
        null,
        v_rec.perfil_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'cc_vencida',
          'canal', 'push_y_email',
          'titulo', 'Tu cuenta corriente venció y se pausó',
          'cuerpo', format('Tenés un saldo vencido de %s. Pagá tu cuenta desde Gasto para reactivarla.', public._formatear_ars_centavos(v_vencido)),
          'url', '/cliente/gasto',
          'email_asunto', 'Tu cuenta corriente venció — motoEnvios'
        ),
        'cc_vencida:' || v_rec.perfil_id::text || ':' || v_primer_mes,
        5
      );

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
            'evento', 'cc_vencida_admin',
            'canal', 'push_y_email',
            'titulo', format('Cuenta vencida: %s', v_rec.nombre_comercio),
            'cuerpo', format('%s tiene un saldo vencido de %s y su cuenta corriente se pausó automáticamente.', v_rec.nombre_comercio, public._formatear_ars_centavos(v_vencido)),
            'url', '/admin/liquidaciones?tab=comercios&filtroCc=alerta',
            'email_asunto', format('Cuenta corriente vencida: %s — motoEnvios', v_rec.nombre_comercio)
          ),
          'cc_vencida_admin:' || v_rec.perfil_id::text || ':' || v_admin_id::text || ':' || v_primer_mes,
          5
        );
      end loop;
    end if;
  end loop;

  return jsonb_build_object('pausadas', v_pausadas);
end;
$$;

revoke all on function public.procesar_vencimientos_cuenta_corriente(timestamptz) from public, anon, authenticated;
grant execute on function public.procesar_vencimientos_cuenta_corriente(timestamptz) to service_role;

create or replace function public.encolar_resumen_semanal_comercios(
  p_ahora timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hoy_ba date := (coalesce(p_ahora, now()) at time zone 'America/Argentina/Buenos_Aires')::date;
  v_semana_inicio date := date_trunc('week', v_hoy_ba)::date - 7;
  v_semana_fin date := date_trunc('week', v_hoy_ba)::date;
  v_rec record;
  v_calc jsonb;
  v_saldo bigint;
  v_tope bigint;
  v_envios_semana integer;
  v_encolados integer := 0;
  v_tarea_id uuid;
begin
  for v_rec in
    select perfil_id, nombre_comercio
    from public.comercios
    order by perfil_id asc
  loop
    v_calc := public._calcular_cuenta_corriente_comercio(v_rec.perfil_id, p_ahora);
    if v_calc is null then
      continue;
    end if;

    v_saldo := coalesce((v_calc->>'saldo_deudor_centavos')::bigint, 0);
    v_tope := coalesce((v_calc->>'tope_centavos')::bigint, 5000000);

    select count(*)::integer
    into v_envios_semana
    from public.envios e
    where e.cliente_id = v_rec.perfil_id
      and e.tipo_cliente = 'comercio'
      and e.modalidad_pago = 'cuenta_corriente'
      and e.estado in ('buscando', 'aceptado', 'retirado', 'entregado', 'no_entregado')
      and (e.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= v_semana_inicio
      and (e.creado_en at time zone 'America/Argentina/Buenos_Aires')::date < v_semana_fin;

    if v_saldo > 0 or v_envios_semana > 0 then
      v_tarea_id := public._encolar_tarea_saliente(
        'aviso_cuenta_corriente',
        null,
        v_rec.perfil_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'cc_resumen_semanal',
          'canal', 'email',
          'titulo', format('Resumen semanal de %s', v_rec.nombre_comercio),
          'cuerpo', format('En la semana del %s al %s hiciste %s envío(s) en cuenta corriente. Tu saldo deudor actual es %s sobre un tope de %s.', to_char(v_semana_inicio, 'DD/MM'), to_char((v_semana_fin - 1), 'DD/MM'), v_envios_semana, public._formatear_ars_centavos(v_saldo), public._formatear_ars_centavos(v_tope)),
          'url', '/cliente/gasto',
          'email_asunto', 'Resumen semanal de tu cuenta corriente — motoEnvios'
        ),
        'cc_resumen_semanal:' || v_rec.perfil_id::text || ':' || to_char(v_semana_fin, 'YYYY-MM-DD'),
        5
      );
      if v_tarea_id is not null then
        v_encolados := v_encolados + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('encolados', v_encolados);
end;
$$;

revoke all on function public.encolar_resumen_semanal_comercios(timestamptz) from public, anon, authenticated;
grant execute on function public.encolar_resumen_semanal_comercios(timestamptz) to service_role;

create or replace function public.encolar_cierre_mensual_comercios(
  p_ahora timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.config%rowtype;
  v_mes_actual date := date_trunc('month', (coalesce(p_ahora, now()) at time zone 'America/Argentina/Buenos_Aires'))::date;
  v_mes_cerrado date := (v_mes_actual - interval '1 month')::date;
  v_fecha_venc date;
  v_rec record;
  v_calc jsonb;
  v_pendiente_mes bigint;
  v_encolados integer := 0;
  v_tarea_id uuid;
begin
  select * into v_cfg from public.config where id = 1;
  v_fecha_venc := (v_mes_actual + (least(greatest(coalesce(v_cfg.cc_dia_vencimiento, 10)::int, 1), 28) - 1))::date;

  for v_rec in
    select perfil_id, nombre_comercio
    from public.comercios
    order by perfil_id asc
  loop
    v_calc := public._calcular_cuenta_corriente_comercio(v_rec.perfil_id, p_ahora);
    if v_calc is null then
      continue;
    end if;

    select coalesce((item->>'pendiente_centavos')::bigint, 0)
    into v_pendiente_mes
    from jsonb_array_elements(coalesce(v_calc->'meses', '[]'::jsonb)) item
    where item->>'mes_inicio' = to_char(v_mes_cerrado, 'YYYY-MM-DD')
    limit 1;

    if coalesce(v_pendiente_mes, 0) > 0 then
      v_tarea_id := public._encolar_tarea_saliente(
        'aviso_cuenta_corriente',
        null,
        v_rec.perfil_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'cc_cierre_mensual',
          'canal', 'email',
          'titulo', format('Cierre de mes %s', to_char(v_mes_cerrado, 'MM/YYYY')),
          'cuerpo', format('Cerró tu cuenta corriente de %s por %s. Vence el %s. Podés pagarla desde Gasto con Mercado Pago.', to_char(v_mes_cerrado, 'MM/YYYY'), public._formatear_ars_centavos(v_pendiente_mes), to_char(v_fecha_venc, 'DD/MM/YYYY')),
          'url', '/cliente/gasto',
          'email_asunto', format('Cierre de mes %s de tu cuenta corriente — motoEnvios', to_char(v_mes_cerrado, 'MM/YYYY'))
        ),
        'cc_cierre_mensual:' || v_rec.perfil_id::text || ':' || to_char(v_mes_cerrado, 'YYYY-MM-DD'),
        5
      );
      if v_tarea_id is not null then
        v_encolados := v_encolados + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('encolados', v_encolados);
end;
$$;

revoke all on function public.encolar_cierre_mensual_comercios(timestamptz) from public, anon, authenticated;
grant execute on function public.encolar_cierre_mensual_comercios(timestamptz) to service_role;

create or replace function public.ejecutar_tareas_cuenta_corriente(
  p_ahora timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hoy_ba date := (coalesce(p_ahora, now()) at time zone 'America/Argentina/Buenos_Aires')::date;
  v_venc jsonb;
  v_sem jsonb := jsonb_build_object('encolados', 0);
  v_cierre jsonb := jsonb_build_object('encolados', 0);
begin
  v_venc := public.procesar_vencimientos_cuenta_corriente(p_ahora);

  if extract(isodow from v_hoy_ba) = 1 then
    v_sem := public.encolar_resumen_semanal_comercios(p_ahora);
  end if;

  if extract(day from v_hoy_ba) = 1 then
    v_cierre := public.encolar_cierre_mensual_comercios(p_ahora);
  end if;

  perform public.disparar_despachador_outbox();

  return jsonb_build_object(
    'vencimientos', v_venc,
    'resumen_semanal', v_sem,
    'cierre_mensual', v_cierre
  );
end;
$$;

revoke all on function public.ejecutar_tareas_cuenta_corriente(timestamptz) from public, anon, authenticated;
grant execute on function public.ejecutar_tareas_cuenta_corriente(timestamptz) to service_role;

-- 15b. Conciliación F-16 (REV-F17-04): envíos de comercio pagados con Mercado Pago no son cc_pendiente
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
      e.modalidad_pago,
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
      ms.perfil_id, ms.envio_id, e.tipo_cliente, e.modalidad_pago, e.estado,
      e.precio_centavos, e.cargo_cancelacion_centavos, e.comision_centavos,
      e.finalizado_en, e.cliente_id
  ),
  envios_conciliados as (
    select
      eu.*,
      round(eu.cobrado_centavos * (v_costo_mp_pct / 100.0))::bigint as costo_mp_centavos,
      case
        when eu.tipo_cliente = 'comercio' and eu.modalidad_pago = 'cuenta_corriente' then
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
      e.modalidad_pago,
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
      ms.envio_id, e.id, c.nombre, e.estado, e.tipo_cliente, e.modalidad_pago, e.cliente_id,
      e.precio_centavos, e.cargo_cancelacion_centavos, e.comision_centavos,
      e.recargo_centavos, e.finalizado_en
  ),
  por_envio_conciliado as (
    select
      pe.*,
      round(pe.cobrado_centavos * (v_costo_mp_pct / 100.0))::bigint as costo_mp_centavos,
      (pe.cobrado_centavos - pe.total_moto_centavos - round(pe.cobrado_centavos * (v_costo_mp_pct / 100.0))::bigint) as neto_plataforma_centavos,
      case
        when pe.tipo_cliente = 'comercio' and pe.modalidad_pago = 'cuenta_corriente' then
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

-- 15c. Coherencia de comprobante, historial y reembolso admin para envíos MP de Comercio (REV-F17-P83-02, P83-03)
create or replace function public.obtener_comprobante_envio(
  p_envio_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_envio public.envios%rowtype;
  v_habilitado boolean := false;
  v_cliente_nombre text;
  v_comercio jsonb := null;
  v_es_cancelacion boolean := false;
  v_importe_total bigint := 0;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para ver el comprobante.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is null or v_rol not in ('comercio', 'particular') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los clientes pueden descargar comprobantes.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  select * into v_envio
  from public.envios
  where id = p_envio_id
    and cliente_id = v_uid;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  if v_envio.modalidad_pago = 'cuenta_corriente' then
    if v_envio.estado in ('entregado', 'no_entregado', 'cancelado')
      and exists (
        select 1 from public.movimientos m
        where m.envio_id = p_envio_id and m.tipo = 'cargo_cuenta_corriente'
      ) then
      v_habilitado := true;
      v_es_cancelacion := (v_envio.estado = 'cancelado');
    end if;
  elsif v_envio.modalidad_pago = 'mercado_pago' then
    if v_envio.estado in ('entregado', 'no_entregado')
      and exists (
        select 1 from public.pagos p
        where p.envio_id = p_envio_id
          and p.estado = 'approved'
          and p.es_duplicado = false
          and p.es_tardio = false
          and p.es_monto_divergente = false
      ) then
      v_habilitado := true;
      v_es_cancelacion := false;
    elsif v_envio.estado = 'cancelado'
      and exists (
        select 1 from public.movimientos m
        where m.envio_id = p_envio_id and m.tipo = 'cargo_cancelacion'
      ) then
      v_habilitado := true;
      v_es_cancelacion := true;
    end if;
  end if;

  if not v_habilitado then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'COMPROBANTE_NO_DISPONIBLE',
        'message', 'El comprobante solo está disponible para envíos con cargo o pago confirmado.'
      )
    );
  end if;

  select nombre into v_cliente_nombre
  from public.perfiles
  where id = v_uid;

  if v_envio.tipo_cliente = 'comercio' then
    select jsonb_build_object(
      'nombre_comercio', c.nombre_comercio,
      'cuit', c.cuit,
      'condicion_iva', c.condicion_iva,
      'direccion', c.direccion
    )
    into v_comercio
    from public.comercios c
    where c.perfil_id = v_uid;
  end if;

  v_importe_total := case
    when v_es_cancelacion then v_envio.cargo_cancelacion_centavos
    else v_envio.precio_centavos
  end;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', v_envio.id,
      'numero_comprobante', 'ME-' || coalesce((select c.codigo from public.ciudades c where c.id = v_envio.ciudad_id), 'XXX') || '-' || upper(left(replace(v_envio.id::text, '-', ''), 8)),
      'leyenda', 'Comprobante no fiscal — No válido como factura',
      'estado', v_envio.estado,
      'tipo_cliente', v_envio.tipo_cliente,
      'cliente_nombre', coalesce(v_cliente_nombre, ''),
      'comercio', v_comercio,
      'origen_direccion', v_envio.origen_direccion,
      'destino_direccion', v_envio.destino_direccion,
      'distancia_m', v_envio.distancia_m,
      'duracion_seg', v_envio.duracion_seg,
      'descripcion_paquete', v_envio.descripcion_paquete,
      'destinatario_nombre', v_envio.destinatario_nombre,
      'en_franja_critica', v_envio.en_franja_critica,
      'precio_base_centavos', v_envio.precio_base_centavos,
      'recargo_centavos', v_envio.recargo_centavos,
      'precio_centavos', v_envio.precio_centavos,
      'cargo_cancelacion_centavos', v_envio.cargo_cancelacion_centavos,
      'importe_total_centavos', v_importe_total,
      'es_cargo_cancelacion', v_es_cancelacion,
      'creado_en', v_envio.creado_en,
      'finalizado_en', v_envio.finalizado_en,
      'emitido_en', coalesce(v_envio.finalizado_en, v_envio.creado_en)
    )
  );
end;
$$;

revoke all on function public.obtener_comprobante_envio(uuid) from public, anon;
grant execute on function public.obtener_comprobante_envio(uuid) to authenticated;

create or replace function public.obtener_historial_cliente(
  p_limite integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para ver tus envíos.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is null or v_rol not in ('comercio', 'particular') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los clientes pueden consultar su historial.')
    );
  end if;

  select count(*) into v_total
  from public.envios e
  where e.cliente_id = v_uid
    and e.estado <> 'pendiente_pago'
    and not (e.estado = 'cancelado' and e.buscando_desde is null);

  with base as (
    select
      e.id,
      e.estado,
      e.tipo_cliente,
      e.origen_direccion,
      e.destino_direccion,
      e.distancia_m,
      e.duracion_seg,
      e.descripcion_paquete,
      e.destinatario_nombre,
      e.precio_base_centavos,
      e.recargo_centavos,
      e.precio_centavos,
      e.cargo_cancelacion_centavos,
      e.en_franja_critica,
      e.buscando_desde,
      e.aceptado_en,
      e.retirado_en,
      e.finalizado_en,
      e.creado_en,
      (
        (
          e.modalidad_pago = 'cuenta_corriente'
          and e.estado in ('entregado', 'no_entregado', 'cancelado')
          and exists (
            select 1 from public.movimientos m
            where m.envio_id = e.id and m.tipo = 'cargo_cuenta_corriente'
          )
        )
        or (
          e.modalidad_pago = 'mercado_pago'
          and e.estado in ('entregado', 'no_entregado')
          and exists (
            select 1 from public.pagos p
            where p.envio_id = e.id
              and p.estado = 'approved'
              and p.es_duplicado = false
              and p.es_tardio = false
              and p.es_monto_divergente = false
          )
        )
        or (
          e.modalidad_pago = 'mercado_pago'
          and e.estado = 'cancelado'
          and exists (
            select 1 from public.movimientos m
            where m.envio_id = e.id and m.tipo = 'cargo_cancelacion'
          )
        )
      ) as tiene_comprobante,
      case
        when e.modalidad_pago = 'cuenta_corriente' then
          coalesce(
            (
              select m.monto_centavos
              from public.movimientos m
              where m.envio_id = e.id and m.tipo = 'cargo_cuenta_corriente'
              limit 1
            ),
            case
              when e.estado in ('entregado', 'no_entregado', 'cancelado') then 0
              else e.precio_centavos
            end
          )
        when e.modalidad_pago = 'mercado_pago' and e.estado = 'cancelado' then
          case
            when exists (
              select 1 from public.movimientos m
              where m.envio_id = e.id and m.tipo = 'cargo_cancelacion'
            ) then e.cargo_cancelacion_centavos
            else 0
          end
        else e.precio_centavos
      end as importe_centavos
    from public.envios e
    where e.cliente_id = v_uid
      and e.estado <> 'pendiente_pago'
      and not (e.estado = 'cancelado' and e.buscando_desde is null)
    order by e.creado_en desc, e.id desc
    limit v_limite
    offset v_offset
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'estado', b.estado,
        'tipo_cliente', b.tipo_cliente,
        'origen_direccion', b.origen_direccion,
        'destino_direccion', b.destino_direccion,
        'distancia_m', b.distancia_m,
        'duracion_seg', b.duracion_seg,
        'descripcion_paquete', b.descripcion_paquete,
        'destinatario_nombre', b.destinatario_nombre,
        'precio_base_centavos', b.precio_base_centavos,
        'recargo_centavos', b.recargo_centavos,
        'precio_centavos', b.precio_centavos,
        'cargo_cancelacion_centavos', b.cargo_cancelacion_centavos,
        'importe_centavos', b.importe_centavos,
        'en_franja_critica', b.en_franja_critica,
        'tiene_comprobante', b.tiene_comprobante,
        'buscando_desde', b.buscando_desde,
        'aceptado_en', b.aceptado_en,
        'retirado_en', b.retirado_en,
        'finalizado_en', b.finalizado_en,
        'creado_en', b.creado_en
      )
      order by b.creado_en desc, b.id desc
    ),
    '[]'::jsonb
  )
  into v_items
  from base b;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'total', v_total,
      'limite', v_limite,
      'offset', v_offset,
      'items', v_items
    )
  );
end;
$$;

revoke all on function public.obtener_historial_cliente(integer, integer) from public, anon;
grant execute on function public.obtener_historial_cliente(integer, integer) to authenticated;

create or replace function public.forzar_estado_admin(
  p_envio_id uuid,
  p_estado_destino public.estado_envio,
  p_motivo text,
  p_liquidar boolean,
  p_reembolsar boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_envio public.envios%rowtype;
  v_moto_anterior uuid;
  v_pago public.pagos%rowtype;
  v_monto_reembolso bigint := 0;
  v_reembolso_id uuid := null;
  v_liq jsonb;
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
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo el administrador puede forzar el estado de un envío.')
    );
  end if;

  if v_motivo = '' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTIVO_OBLIGATORIO', 'message', 'Ingresá un motivo para justificar el cambio de estado.')
    );
  end if;

  if p_liquidar is null or p_reembolsar is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'FLAGS_OBLIGATORIOS', 'message', 'Indicá explícitamente si corresponde liquidar y/o reembolsar.')
    );
  end if;

  if p_envio_id is null or p_estado_destino is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'Falta el envío o el estado de destino.')
    );
  end if;

  select * into v_envio
  from public.envios
  where id = p_envio_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  if v_envio.estado in ('entregado', 'no_entregado', 'cancelado') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'ENVIO_YA_FINALIZADO',
        'message', 'El envío ya está en estado final. Usá un ajuste manual en movimientos si necesitás corregir saldos.'
      )
    );
  end if;

  if p_estado_destino = v_envio.estado or p_estado_destino in ('pendiente_pago', 'aceptado', 'retirado') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'TRANSICION_NO_PERMITIDA', 'message', 'Esa transición de estado no está permitida.')
    );
  end if;

  -- Rama 1: aceptado -> buscando
  if p_estado_destino = 'buscando' then
    if v_envio.estado <> 'aceptado' then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'TRANSICION_NO_PERMITIDA', 'message', 'Solo se puede devolver a buscando un envío en estado aceptado.')
      );
    end if;

    if p_liquidar then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'LIQUIDACION_NO_APLICABLE', 'message', 'No se puede liquidar un envío que vuelve a buscando.')
      );
    end if;

    if p_reembolsar then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'REEMBOLSO_NO_APLICABLE', 'message', 'No se puede reembolsar un envío que vuelve a buscando.')
      );
    end if;

    v_moto_anterior := v_envio.motociclista_id;

    update public.envios
    set
      estado = 'buscando',
      motociclista_id = null,
      aceptado_en = null,
      buscando_desde = now()
    where id = p_envio_id;

    if v_moto_anterior is not null then
      update public.ofertas
      set estado = 'expirada'
      where envio_id = p_envio_id
        and motociclista_id = v_moto_anterior
        and estado = 'aceptada';
    end if;

    delete from public.ofertas
    where envio_id = p_envio_id
      and estado = 'tomada_por_otro';

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, v_envio.estado, 'buscando', v_uid, 'admin', v_motivo);

    perform public.generar_ofertas(p_envio_id);

    perform public._encolar_tarea_saliente(
      'push_cliente',
      p_envio_id,
      v_envio.cliente_id,
      null,
      null,
      jsonb_build_object(
        'titulo', 'Buscamos otro motociclista',
        'cuerpo', 'Reasignamos tu envío y ya estamos buscando un nuevo motociclista.',
        'url', '/cliente/envios/' || p_envio_id::text,
        'estado', 'buscando'
      ),
      'push_cliente:' || p_envio_id::text || ':admin_buscando:' || extract(epoch from clock_timestamp())::text,
      3
    );

    if v_moto_anterior is not null then
      perform public._encolar_tarea_saliente(
        'push_motociclista',
        p_envio_id,
        v_moto_anterior,
        null,
        null,
        jsonb_build_object(
          'titulo', 'Envío reasignado por administración',
          'cuerpo', 'El envío fue devuelto a búsqueda por el equipo de soporte.',
          'url', '/motociclista',
          'estado', 'buscando'
        ),
        'push_moto:' || p_envio_id::text || ':admin_buscando:' || v_moto_anterior::text || ':' || extract(epoch from clock_timestamp())::text,
        3
      );
    end if;

  -- Rama 2: aceptado/retirado -> entregado/no_entregado
  elsif p_estado_destino in ('entregado', 'no_entregado') then
    if v_envio.estado not in ('aceptado', 'retirado') then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'TRANSICION_NO_PERMITIDA', 'message', 'Solo podés finalizar envíos que estén aceptados o retirados.')
      );
    end if;

    if p_reembolsar then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'REEMBOLSO_NO_APLICABLE', 'message', 'No corresponde reembolso al finalizar como entregado o no entregado.')
      );
    end if;

    update public.envios
    set
      estado = p_estado_destino,
      finalizado_en = now()
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, v_envio.estado, p_estado_destino, v_uid, 'admin', v_motivo);

    if p_liquidar then
      v_liq := public.liquidar_envio(p_envio_id);
      if coalesce((v_liq->>'ok')::boolean, false) is not true then
        raise exception 'No se pudo liquidar el envío: %', coalesce(v_liq->'error'->>'message', 'error desconocido')
          using errcode = 'P0001';
      end if;
    end if;

    perform public._encolar_tarea_saliente(
      'push_cliente',
      p_envio_id,
      v_envio.cliente_id,
      null,
      null,
      jsonb_build_object(
        'titulo', case when p_estado_destino = 'entregado' then 'Envío entregado' else 'Envío marcado como no entregado' end,
        'cuerpo', 'El estado de tu envío fue actualizado por administración.',
        'url', '/cliente/envios/' || p_envio_id::text,
        'estado', p_estado_destino
      ),
      'push_cliente:' || p_envio_id::text || ':admin_' || p_estado_destino::text,
      3
    );

    if v_envio.motociclista_id is not null then
      perform public._encolar_tarea_saliente(
        'push_motociclista',
        p_envio_id,
        v_envio.motociclista_id,
        null,
        null,
        jsonb_build_object(
          'titulo', case when p_estado_destino = 'entregado' then 'Envío cerrado como entregado' else 'Envío cerrado como no entregado' end,
          'cuerpo', 'Administración cerró el envío en curso.',
          'url', '/motociclista',
          'estado', p_estado_destino
        ),
        'push_moto:' || p_envio_id::text || ':admin_' || p_estado_destino::text,
        3
      );
    end if;

  -- Rama 3: pendiente_pago/buscando/aceptado/retirado -> cancelado
  elsif p_estado_destino = 'cancelado' then
    if v_envio.estado in ('pendiente_pago', 'buscando', 'retirado') and p_liquidar then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'LIQUIDACION_NO_APLICABLE', 'message', 'Solo se puede liquidar cargo de cancelación desde estado aceptado.')
      );
    end if;

    if p_reembolsar then
      if v_envio.modalidad_pago <> 'mercado_pago' then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'REEMBOLSO_NO_APLICABLE', 'message', 'Solo los envíos pagados por Mercado Pago admiten reembolso por Mercado Pago.')
        );
      end if;

      select * into v_pago
      from public.pagos
      where envio_id = p_envio_id
        and estado = 'approved'
        and es_duplicado = false
        and es_tardio = false
        and es_monto_divergente = false
      order by creado_en asc, id asc
      limit 1;

      if not found then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'PAGO_NO_ENCONTRADO', 'message', 'No hay un pago aprobado para reembolsar en este envío.')
        );
      end if;

      if exists (select 1 from public.reembolsos r where r.pago_id = v_pago.id) then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'REEMBOLSO_YA_EXISTENTE', 'message', 'Ya existe un reembolso previo registrado para este pago.')
        );
      end if;

      if v_envio.estado = 'aceptado' and p_liquidar then
        v_monto_reembolso := greatest(0, v_envio.precio_centavos - v_envio.cargo_cancelacion_centavos);
      else
        v_monto_reembolso := v_envio.precio_centavos;
      end if;

      if v_monto_reembolso <= 0 then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object('code', 'REEMBOLSO_SIN_MONTO', 'message', 'El monto resultante a reembolsar es cero o negativo.')
        );
      end if;

      insert into public.reembolsos (
        envio_id,
        pago_id,
        motivo,
        monto_centavos,
        estado,
        idempotency_key
      )
      values (
        p_envio_id,
        v_pago.id,
        'admin',
        v_monto_reembolso,
        'pendiente',
        'reembolso:' || v_pago.id::text || ':admin'
      )
      returning id into v_reembolso_id;

      perform public._encolar_tarea_saliente(
        'reembolso',
        p_envio_id,
        v_envio.cliente_id,
        v_reembolso_id,
        null,
        jsonb_build_object(
          'reembolso_id', v_reembolso_id,
          'envio_id', p_envio_id,
          'motivo', 'admin'
        ),
        'reembolso:' || v_reembolso_id::text || ':intento:0',
        5
      );
    end if;

    if v_envio.estado = 'buscando' then
      update public.ofertas
      set estado = 'expirada'
      where envio_id = p_envio_id
        and estado = 'pendiente';
    end if;

    update public.envios
    set
      estado = 'cancelado',
      finalizado_en = now()
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, v_envio.estado, 'cancelado', v_uid, 'admin', v_motivo);

    if v_envio.estado = 'aceptado' and p_liquidar then
      v_liq := public.liquidar_envio(p_envio_id);
      if coalesce((v_liq->>'ok')::boolean, false) is not true then
        raise exception 'No se pudo liquidar el cargo de cancelación: %', coalesce(v_liq->'error'->>'message', 'error desconocido')
          using errcode = 'P0001';
      end if;
    end if;

    if v_envio.estado <> 'pendiente_pago' then
      perform public._encolar_tarea_saliente(
        'push_cliente',
        p_envio_id,
        v_envio.cliente_id,
        null,
        null,
        jsonb_build_object(
          'titulo', 'Envío cancelado',
          'cuerpo', 'Tu envío fue cancelado por administración.',
          'url', '/cliente/envios/' || p_envio_id::text,
          'estado', 'cancelado'
        ),
        'push_cliente:' || p_envio_id::text || ':admin_cancelado',
        3
      );

      if v_envio.motociclista_id is not null then
        perform public._encolar_tarea_saliente(
          'push_motociclista',
          p_envio_id,
          v_envio.motociclista_id,
          null,
          null,
          jsonb_build_object(
            'titulo', 'Envío cancelado por administración',
            'cuerpo', 'El envío asignado fue cancelado.',
            'url', '/motociclista',
            'estado', 'cancelado'
          ),
          'push_moto:' || p_envio_id::text || ':admin_cancelado',
          3
        );
      end if;
    end if;
  end if;

  perform public._registrar_admin_auditoria(
    v_uid,
    'forzar_estado_envio',
    'envio',
    p_envio_id,
    v_motivo,
    jsonb_build_object(
      'estado_anterior', v_envio.estado,
      'estado_nuevo', p_estado_destino,
      'liquidar', p_liquidar,
      'reembolsar', p_reembolsar,
      'reembolso_id', v_reembolso_id
    )
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado_anterior', v_envio.estado,
      'estado_nuevo', p_estado_destino,
      'liquidado', p_liquidar,
      'reembolso_id', v_reembolso_id,
      'monto_reembolso_centavos', case when v_reembolso_id is not null then v_monto_reembolso else null end
    )
  );
end;
$$;

revoke all on function public.forzar_estado_admin(uuid, public.estado_envio, text, boolean, boolean) from public, anon;
grant execute on function public.forzar_estado_admin(uuid, public.estado_envio, text, boolean, boolean) to authenticated;

-- 16. Job pg_cron diario para vencimientos, resumen semanal (lunes) y cierre mensual (día 1)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'cuenta_corriente_diaria') then
      perform cron.unschedule('cuenta_corriente_diaria');
    end if;
    perform cron.schedule(
      'cuenta_corriente_diaria',
      '0 12 * * *',
      $job$select public.ejecutar_tareas_cuenta_corriente();$job$
    );
  end if;
end;
$$;
