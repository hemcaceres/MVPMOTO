-- F-18: devoluciones y contracargos de pagos de cuenta corriente (REV-F17-O05)
-- y «Pagar mi cuenta» sólo sobre lo ya terminado (REV-F17-O03).
-- Sólo aditiva: tipo de asiento nuevo, columnas nuevas y funciones redefinidas.

-- 1. Pagos de cuenta corriente: total devuelto acumulado y fechas
alter table public.pagos_cuenta_corriente
  add column if not exists monto_devuelto_centavos bigint not null default 0,
  add column if not exists devuelto_en timestamptz,
  add column if not exists contracargo_en timestamptz;

alter table public.pagos_cuenta_corriente
  drop constraint if exists pagos_cc_monto_devuelto_valido;

alter table public.pagos_cuenta_corriente
  add constraint pagos_cc_monto_devuelto_valido
  check (monto_devuelto_centavos >= 0 and monto_devuelto_centavos <= monto_centavos);

-- 2. Asiento nuevo en el libro: devolución o contracargo de un pago de cuenta corriente (debe)
alter table public.movimientos
  drop constraint if exists movimientos_tipo_check;

alter table public.movimientos
  add constraint movimientos_tipo_check check (tipo in (
    'ganancia_motociclista',
    'comision',
    'cargo_cuenta_corriente',
    'cargo_cancelacion',
    'pago_cuenta_corriente',
    'devolucion_pago_cuenta_corriente',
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
    or (tipo = 'devolucion_pago_cuenta_corriente' and perfil_id is not null and envio_id is null and sentido = 'debe' and pago_cuenta_corriente_id is not null)
    or (tipo = 'ajuste' and char_length(trim(coalesce(nota, ''))) > 0)
  );

-- Un pago puede tener varias devoluciones parciales: la unicidad 1:1 queda sólo para el asiento del pago
drop index if exists public.uq_movimientos_pago_cc;
create unique index uq_movimientos_pago_cc
  on public.movimientos (pago_cuenta_corriente_id)
  where (pago_cuenta_corriente_id is not null and tipo = 'pago_cuenta_corriente');

-- Las devoluciones no tienen envío: quedan fuera de la unicidad por envío
drop index if exists public.uq_movimientos_envio_tipo_perfil;
create unique index uq_movimientos_envio_tipo_perfil
  on public.movimientos (envio_id, tipo, perfil_id) nulls not distinct
  where (tipo not in ('ajuste', 'pago_cuenta_corriente', 'devolucion_pago_cuenta_corriente'));

-- 3. liquidar_envio (base exacta de 0034) con el índice nuevo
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
      on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente', 'devolucion_pago_cuenta_corriente')) do nothing;
      get diagnostics v_row_count = row_count;
      v_insertados := v_insertados + v_row_count;
    end if;

    if v_envio.comision_centavos > 0 then
      insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
      values (v_envio.id, null, 'comision', 'haber', v_envio.comision_centavos, v_ts)
      on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente', 'devolucion_pago_cuenta_corriente')) do nothing;
      get diagnostics v_row_count = row_count;
      v_insertados := v_insertados + v_row_count;
    end if;

    if v_envio.tipo_cliente = 'comercio'
       and v_envio.modalidad_pago = 'cuenta_corriente'
       and v_envio.precio_centavos > 0 then
      insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
      values (v_envio.id, v_envio.cliente_id, 'cargo_cuenta_corriente', 'debe', v_envio.precio_centavos, v_ts)
      on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente', 'devolucion_pago_cuenta_corriente')) do nothing;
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
        on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente', 'devolucion_pago_cuenta_corriente')) do nothing;
        get diagnostics v_row_count = row_count;
        v_insertados := v_insertados + v_row_count;

        if v_envio.tipo_cliente = 'comercio'
           and v_envio.modalidad_pago = 'cuenta_corriente' then
          insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
          values (v_envio.id, v_envio.cliente_id, 'cargo_cuenta_corriente', 'debe', v_envio.cargo_cancelacion_centavos, v_ts)
          on conflict (envio_id, tipo, perfil_id) where (tipo not in ('ajuste', 'pago_cuenta_corriente', 'devolucion_pago_cuenta_corriente')) do nothing;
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
-- 4. Saldo de la cuenta corriente: los pagos netos descuentan lo devuelto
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
  v_devuelto_total bigint := 0;
  v_ultima_devolucion_en timestamptz := null;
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

  -- F-18: los pagos netos descuentan lo que Mercado Pago devolvió o contracargó.
  select
    coalesce(sum(m.monto_centavos) filter (where m.tipo = 'pago_cuenta_corriente' and m.sentido = 'haber'), 0)::bigint
      - coalesce(sum(m.monto_centavos) filter (where m.tipo = 'devolucion_pago_cuenta_corriente' and m.sentido = 'debe'), 0)::bigint,
    max(m.creado_en) filter (where m.tipo = 'pago_cuenta_corriente'),
    coalesce(sum(m.monto_centavos) filter (where m.tipo = 'devolucion_pago_cuenta_corriente' and m.sentido = 'debe'), 0)::bigint,
    max(m.creado_en) filter (where m.tipo = 'devolucion_pago_cuenta_corriente')
  into v_pagos_en_libro, v_ultimo_pago_en, v_devuelto_total, v_ultima_devolucion_en
  from public.movimientos m
  where m.perfil_id = p_perfil_id
    and m.tipo in ('pago_cuenta_corriente', 'devolucion_pago_cuenta_corriente');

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
    'devuelto_centavos', v_devuelto_total,
    'ultima_devolucion_en', v_ultima_devolucion_en,
    'meses', v_meses
  );
end;
$$;

revoke all on function public._calcular_cuenta_corriente_comercio(uuid, timestamptz) from public, anon, authenticated;
-- 5. «Pagar mi cuenta» sólo sobre lo ya terminado (REV-F17-O03)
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
  -- F-18 (REV-F17-O03): sólo se paga lo ya terminado; los envíos en curso se pagan cuando terminan.
  v_saldo := coalesce((v_calc->>'saldo_movimientos_centavos')::bigint, 0);

  if v_saldo <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SIN_SALDO_DEUDOR', 'message', 'No tenés envíos terminados pendientes de pago en este momento.')
    );
  end if;

  if p_monto_centavos > v_saldo then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MONTO_EXCEDE_SALDO', 'message', format('El monto no puede superar lo que debés por envíos terminados (%s).', public._formatear_ars_centavos(v_saldo)))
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
      'saldo_deudor_centavos', coalesce((v_calc->>'saldo_deudor_centavos')::bigint, 0),
      'saldo_pagable_centavos', v_saldo,
      'estado', v_pago.estado,
      'creado_en', v_pago.creado_en
    )
  );
end;
$$;

revoke all on function public.crear_intento_pago_cuenta_corriente(bigint) from public, anon;
grant execute on function public.crear_intento_pago_cuenta_corriente(bigint) to authenticated;
-- 6. Registrar la devolución o el contracargo de un pago de cuenta corriente ya acreditado
create or replace function public._registrar_devolucion_pago_cc(
  p_pago_cc_id uuid,
  p_monto_devuelto_total_centavos bigint,
  p_contracargo boolean default false,
  p_payload_resumen jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_pago public.pagos_cuenta_corriente%rowtype;
  v_com public.comercios%rowtype;
  v_ahora timestamptz := now();
  v_objetivo bigint;
  v_delta bigint;
  v_calc jsonb;
  v_mes jsonb;
  v_vencido bigint;
  v_deuda bigint;
  v_pausada boolean := false;
  v_admin_id uuid;
  v_es_contracargo boolean := coalesce(p_contracargo, false);
  v_que text;
  v_que_admin text;
begin
  select * into v_pago
  from public.pagos_cuenta_corriente
  where id = p_pago_cc_id
  for update;

  if not found or v_pago.estado <> 'aprobado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PAGO_NO_ACREDITADO', 'message', 'El pago de cuenta corriente no estaba acreditado.')
    );
  end if;

  v_objetivo := least(greatest(coalesce(p_monto_devuelto_total_centavos, 0), 0), v_pago.monto_centavos);
  v_delta := v_objetivo - coalesce(v_pago.monto_devuelto_centavos, 0);

  if v_delta <= 0 then
    if v_es_contracargo and v_pago.contracargo_en is null then
      update public.pagos_cuenta_corriente
      set contracargo_en = v_ahora
      where id = v_pago.id;
    end if;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'pago_cc_id', v_pago.id,
        'perfil_id', v_pago.perfil_id,
        'estado', v_pago.estado,
        'idempotente', true,
        'resultado', 'devolucion_ya_registrada',
        'monto_devuelto_centavos', v_pago.monto_devuelto_centavos
      )
    );
  end if;

  update public.pagos_cuenta_corriente
  set monto_devuelto_centavos = v_objetivo,
      devuelto_en = v_ahora,
      contracargo_en = case when v_es_contracargo then coalesce(contracargo_en, v_ahora) else contracargo_en end,
      payload_resumen = coalesce(p_payload_resumen, payload_resumen)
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
    'devolucion_pago_cuenta_corriente',
    'debe',
    v_delta,
    case when v_es_contracargo
      then 'Contracargo de pago de cuenta corriente (Mercado Pago)'
      else 'Devolución de pago de cuenta corriente (Mercado Pago)'
    end || coalesce(' — Order ' || v_pago.mp_order_id, ''),
    v_pago.id,
    v_ahora
  );

  -- Los meses que dejan de estar cubiertos vuelven a no pagados
  v_calc := public._calcular_cuenta_corriente_comercio(v_pago.perfil_id, v_ahora);
  for v_mes in
    select value from jsonb_array_elements(coalesce(v_calc->'meses', '[]'::jsonb))
  loop
    if coalesce((v_mes->>'pendiente_centavos')::bigint, 0) > 0
       and (v_mes->>'pagado_en') is not null then
      update public.liquidaciones
      set pagado_en = null
      where perfil_id = v_pago.perfil_id
        and tipo = 'comercio'
        and periodo = daterange((v_mes->>'mes_inicio')::date, (v_mes->>'mes_fin')::date, '[)')
        and imputado_en_movimientos = true;
    end if;
  end loop;

  -- Si con la deuda nueva hay saldo vencido, la cuenta corriente se pausa en el momento
  select * into v_com
  from public.comercios
  where perfil_id = v_pago.perfil_id
  for update;

  v_calc := public._calcular_cuenta_corriente_comercio(v_pago.perfil_id, v_ahora);
  v_vencido := coalesce((v_calc->>'saldo_vencido_centavos')::bigint, 0);
  v_deuda := coalesce((v_calc->>'saldo_deudor_centavos')::bigint, 0);

  if v_com.perfil_id is not null and v_com.cuenta_corriente_estado = 'habilitada' and v_vencido > 0 then
    update public.comercios
    set cuenta_corriente_estado = 'pausada_vencimiento',
        cuenta_corriente_motivo = 'Pausada automáticamente por saldo vencido: Mercado Pago devolvió un pago',
        cuenta_corriente_actualizada_en = v_ahora
    where perfil_id = v_pago.perfil_id;
    v_pausada := true;
  end if;

  perform public._evaluar_alertas_tope_comercio(v_pago.perfil_id, v_ahora, false, false);

  v_que := case when v_es_contracargo
    then format('Tu pago de %s fue desconocido con la tarjeta (contracargo) y se descuentan %s', public._formatear_ars_centavos(v_pago.monto_centavos), public._formatear_ars_centavos(v_delta))
    else format('Mercado Pago te devolvió %s de tu pago de %s', public._formatear_ars_centavos(v_delta), public._formatear_ars_centavos(v_pago.monto_centavos))
  end;

  perform public._encolar_tarea_saliente(
    'aviso_cuenta_corriente',
    null,
    v_pago.perfil_id,
    null,
    null,
    jsonb_build_object(
      'evento', case when v_es_contracargo then 'cc_contracargo' else 'cc_devolucion' end,
      'canal', 'push_y_email',
      'titulo', 'Tu deuda de cuenta corriente cambió',
      'cuerpo', format(
        '%s. Ese monto vuelve a tu cuenta corriente: ahora debés %s.%s',
        v_que,
        public._formatear_ars_centavos(v_deuda),
        case when v_pausada then ' Tu cuenta corriente quedó pausada por saldo vencido.' else '' end
      ),
      'url', '/cliente/gasto',
      'email_asunto', 'Tu deuda de cuenta corriente cambió — motoEnvios'
    ),
    'cc_devolucion:' || v_pago.id::text || ':' || v_objetivo::text,
    5
  );

  select nombre_comercio into v_que_admin from public.comercios where perfil_id = v_pago.perfil_id;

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
        'evento', case when v_es_contracargo then 'cc_contracargo_admin' else 'cc_devolucion_admin' end,
        'canal', 'push_y_email',
        'titulo', format('%s: %s', case when v_es_contracargo then 'Contracargo' else 'Pago devuelto' end, coalesce(v_que_admin, 'Comercio')),
        'cuerpo', format(
          'Mercado Pago %s %s de un pago de cuenta corriente de %s. Se sumó otra vez a su deuda (ahora %s).%s',
          case when v_es_contracargo then 'contracargó' else 'devolvió' end,
          public._formatear_ars_centavos(v_delta),
          coalesce(v_que_admin, 'Comercio'),
          public._formatear_ars_centavos(v_deuda),
          case when v_pausada then ' Su cuenta corriente quedó pausada por saldo vencido.' else '' end
        ),
        'url', '/admin/liquidaciones?tab=comercios',
        'email_asunto', format('%s de %s — motoEnvios', case when v_es_contracargo then 'Contracargo' else 'Pago devuelto' end, coalesce(v_que_admin, 'Comercio'))
      ),
      'cc_devolucion_admin:' || v_pago.id::text || ':' || v_admin_id::text || ':' || v_objetivo::text,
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
      'resultado', case when v_es_contracargo then 'contracargo' else 'devuelto' end,
      'monto_devuelto_centavos', v_objetivo,
      'devolucion_centavos', v_delta,
      'saldo_deudor_centavos', v_deuda,
      'pausada', v_pausada
    )
  );
end;
$$;

revoke all on function public._registrar_devolucion_pago_cc(uuid, bigint, boolean, jsonb) from public, anon, authenticated;

-- 7. Webhook de cuenta corriente: deja de descartar devoluciones y contracargos de un pago acreditado
drop function if exists public.procesar_pago_cuenta_corriente_mp(uuid, text, text, text, text, bigint, text, jsonb);

create or replace function public.procesar_pago_cuenta_corriente_mp(
  p_pago_cc_id uuid,
  p_mp_payment_id text,
  p_mp_order_id text,
  p_estado text,
  p_estado_detalle text,
  p_monto_centavos bigint,
  p_moneda text default 'ARS',
  p_payload_resumen jsonb default null,
  p_monto_devuelto_centavos bigint default 0,
  p_contracargo boolean default false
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

  -- F-18: un pago ya acreditado que Mercado Pago devolvió (total o parcial) o contracargó
  -- vuelve a sumar a la deuda por la diferencia nueva.
  if v_pago.estado = 'aprobado'
     and (coalesce(p_contracargo, false)
          or v_estado = 'refunded'
          or coalesce(p_monto_devuelto_centavos, 0) > coalesce(v_pago.monto_devuelto_centavos, 0)) then
    return public._registrar_devolucion_pago_cc(
      v_pago.id,
      case
        when coalesce(p_contracargo, false) then v_pago.monto_centavos
        when v_estado = 'refunded' and coalesce(p_monto_devuelto_centavos, 0) <= 0 then v_pago.monto_centavos
        else coalesce(p_monto_devuelto_centavos, 0)
      end,
      coalesce(p_contracargo, false),
      p_payload_resumen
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
  on conflict (pago_cuenta_corriente_id) where (pago_cuenta_corriente_id is not null and tipo = 'pago_cuenta_corriente') do nothing;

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

revoke all on function public.procesar_pago_cuenta_corriente_mp(uuid, text, text, text, text, bigint, text, jsonb, bigint, boolean) from public, anon, authenticated;
grant execute on function public.procesar_pago_cuenta_corriente_mp(uuid, text, text, text, text, bigint, text, jsonb, bigint, boolean) to service_role;