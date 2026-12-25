-- 0040_f19_devoluciones_envios.sql
-- F-19: devoluciones y contracargos de pagos de envíos sueltos hechos por fuera de la app,
-- cancelación automática si el envío sigue «Buscando», avisos al Admin y al cliente,
-- marca de última revisión en Mercado Pago y tarea diaria que vuelve a consultar los pagos
-- aprobados de los últimos 90 días (REV-F18-O02). Sólo aditiva.

-- 1. Columnas nuevas
alter table public.pagos
  add column if not exists monto_devuelto_externo_centavos bigint not null default 0,
  add column if not exists devuelto_externo_en timestamptz,
  add column if not exists contracargo_en timestamptz,
  add column if not exists revisado_mp_en timestamptz;

alter table public.pagos
  drop constraint if exists pagos_monto_devuelto_externo_check;
alter table public.pagos
  add constraint pagos_monto_devuelto_externo_check
  check (monto_devuelto_externo_centavos >= 0 and monto_devuelto_externo_centavos <= monto_centavos);

alter table public.pagos_cuenta_corriente
  add column if not exists revisado_mp_en timestamptz;

-- 2. Registro de la devolución de un pago de envío suelto
create or replace function public._registrar_devolucion_pago_envio(
  p_pago_id uuid,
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
  v_pago public.pagos%rowtype;
  v_envio public.envios%rowtype;
  v_ahora timestamptz := now();
  v_es_contracargo boolean := coalesce(p_contracargo, false);
  v_por_app bigint := 0;
  v_neto bigint;
  v_objetivo bigint;
  v_delta bigint;
  v_cancelado boolean := false;
  v_total boolean;
  v_numero text;
  v_cliente text;
  v_admin_id uuid;
  v_titulo_cliente text;
  v_cuerpo_cliente text;
  v_motivo text;
begin
  select * into v_pago
  from public.pagos
  where id = p_pago_id
  for update;

  if not found or v_pago.estado <> 'approved' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PAGO_NO_APROBADO', 'message', 'El pago del envío no estaba aprobado.')
    );
  end if;

  -- Lo que devolvió la propia app (o tiene en curso) no es una devolución hecha por fuera.
  select coalesce(sum(r.monto_centavos), 0) into v_por_app
  from public.reembolsos r
  where r.pago_id = v_pago.id
    and r.estado in ('pendiente', 'procesando', 'aprobado');

  v_neto := greatest(v_pago.monto_centavos - v_por_app, 0);

  if v_es_contracargo then
    -- P-01 de F-18 aplicado igual: el contracargo se toma por todo lo que quedaba cobrado.
    v_objetivo := v_neto;
  else
    v_objetivo := least(greatest(coalesce(p_monto_devuelto_total_centavos, 0) - v_por_app, 0), v_neto);
  end if;

  v_delta := v_objetivo - coalesce(v_pago.monto_devuelto_externo_centavos, 0);

  select * into v_envio
  from public.envios
  where id = v_pago.envio_id
  for update;

  if v_delta <= 0 then
    if v_es_contracargo and v_pago.contracargo_en is null and v_objetivo > 0 then
      update public.pagos
      set contracargo_en = v_ahora
      where id = v_pago.id;
    end if;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'pago_id', v_pago.id,
        'envio_id', v_pago.envio_id,
        'estado_envio', v_envio.estado,
        'idempotente', true,
        'resultado', 'devolucion_ya_registrada',
        'monto_devuelto_externo_centavos', v_pago.monto_devuelto_externo_centavos
      )
    );
  end if;

  update public.pagos
  set monto_devuelto_externo_centavos = v_objetivo,
      devuelto_externo_en = v_ahora,
      contracargo_en = case when v_es_contracargo then coalesce(contracargo_en, v_ahora) else contracargo_en end,
      payload_resumen = coalesce(p_payload_resumen, payload_resumen)
  where id = v_pago.id
  returning * into v_pago;

  v_total := v_objetivo >= v_neto;

  -- P-01 de F-19: sin motociclista todavía, el envío se cancela solo (no se intenta otra devolución).
  if v_envio.estado = 'buscando' and v_total
     and v_pago.es_tardio = false and v_pago.es_duplicado = false and v_pago.es_monto_divergente = false then
    v_motivo := case when v_es_contracargo
      then 'Cancelado automáticamente: contracargo del pago en Mercado Pago'
      else 'Cancelado automáticamente: Mercado Pago devolvió el pago'
    end;

    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = v_envio.id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (v_envio.id, 'buscando', 'cancelado', null, null, v_motivo);

    update public.ofertas
    set estado = 'expirada',
        actualizado_en = v_ahora
    where envio_id = v_envio.id
      and estado = 'pendiente';

    v_cancelado := true;
  end if;

  -- Mismo número de comprobante que muestra la app (F-12/F-14)
  v_numero := 'ME-' || coalesce((select c.codigo from public.ciudades c where c.id = v_envio.ciudad_id), 'XXX')
    || '-' || upper(left(replace(v_envio.id::text, '-', ''), 8));

  select coalesce(c.nombre_comercio, p.nombre, 'Cliente')
  into v_cliente
  from public.perfiles p
  left join public.comercios c on c.perfil_id = p.id
  where p.id = v_envio.cliente_id;

  v_titulo_cliente := case when v_es_contracargo
    then 'Pago desconocido con la tarjeta'
    else 'Mercado Pago te devolvió un pago'
  end;
  v_cuerpo_cliente := case when v_es_contracargo
    then format('El pago de %s del envío %s fue desconocido con la tarjeta (contracargo).', public._formatear_ars_centavos(v_pago.monto_centavos), v_numero)
    else format('Mercado Pago te devolvió %s del envío %s.', public._formatear_ars_centavos(v_delta), v_numero)
  end || case when v_cancelado then ' Cancelamos el envío porque ya no estaba pagado.' else '' end;

  if v_envio.cliente_id is not null then
    perform public._encolar_tarea_saliente(
      'aviso_cuenta_corriente',
      v_envio.id,
      v_envio.cliente_id,
      null,
      null,
      jsonb_build_object(
        'evento', case when v_es_contracargo then 'envio_contracargo' else 'envio_devolucion' end,
        'canal', 'push_y_email',
        'titulo', v_titulo_cliente,
        'cuerpo', v_cuerpo_cliente,
        'url', '/cliente/envios/' || v_envio.id::text,
        'email_asunto', v_titulo_cliente || ' — motoEnvios',
        'email_pie', 'Podés ver el detalle del envío en motoEnvios.'
      ),
      'envio_devolucion:' || v_pago.id::text || ':' || v_objetivo::text,
      5
    );
  end if;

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
        'evento', case when v_es_contracargo then 'envio_contracargo_admin' else 'envio_devolucion_admin' end,
        'canal', 'push_y_email',
        'titulo', format('%s: envío %s', case when v_es_contracargo then 'Contracargo' else 'Pago devuelto' end, v_numero),
        'cuerpo', format(
          'Mercado Pago %s %s del envío %s de %s.%s',
          case when v_es_contracargo then 'contracargó' else 'devolvió' end,
          public._formatear_ars_centavos(v_delta),
          v_numero,
          coalesce(v_cliente, 'Cliente'),
          case
            when v_cancelado then ' El envío no tenía motociclista y se canceló solo.'
            when v_envio.estado in ('pendiente_pago', 'buscando') then ' El envío sigue igual. Revisá si lo querés cancelar.'
            when v_envio.estado = 'cancelado' then ' El envío ya estaba cancelado.'
            else ' El envío sigue igual y al motociclista se le paga como siempre.'
          end
        ),
        'url', '/admin/envios/' || v_envio.id::text,
        'email_asunto', format('%s del envío %s — motoEnvios', case when v_es_contracargo then 'Contracargo' else 'Pago devuelto' end, v_numero),
        'email_pie', 'Podés ver el detalle del envío en el panel de motoEnvios.'
      ),
      'envio_devolucion_admin:' || v_pago.id::text || ':' || v_admin_id::text || ':' || v_objetivo::text,
      5
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'pago_id', v_pago.id,
      'envio_id', v_envio.id,
      'estado_envio', case when v_cancelado then 'cancelado' else v_envio.estado::text end,
      'idempotente', false,
      'resultado', case when v_es_contracargo then 'contracargo' else 'devuelto' end,
      'monto_devuelto_externo_centavos', v_objetivo,
      'devolucion_centavos', v_delta,
      'cancelado', v_cancelado
    )
  );
end;
$$;

revoke all on function public._registrar_devolucion_pago_envio(uuid, bigint, boolean, jsonb) from public, anon, authenticated;

-- 3. Webhook de envíos sueltos: deja de descartar devoluciones y contracargos de un pago aprobado
drop function if exists public.procesar_pago_mercadopago(uuid, text, text, text, text, bigint, text, jsonb);

create or replace function public.procesar_pago_mercadopago(
  p_envio_id uuid,
  p_mp_payment_id text,
  p_mp_preference_id text,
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
  v_envio public.envios%rowtype;
  v_pago_existente public.pagos%rowtype;
  v_pago_id uuid;
  v_reembolso_id uuid;
  v_mp_payment_id text := trim(coalesce(p_mp_payment_id, ''));
  v_estado text := lower(trim(coalesce(p_estado, '')));
  v_moneda text := upper(trim(coalesce(p_moneda, 'ARS')));
  v_es_monto_divergente boolean := false;
  v_es_tardio boolean := false;
  v_es_duplicado boolean := false;
  v_ya_tuvo_aprobado boolean := false;
  v_resultado text;
  v_estado_final public.estado_envio;
  v_motivo_reembolso text;
  v_trae_devolucion boolean := coalesce(p_monto_devuelto_centavos, 0) > 0
    or coalesce(p_contracargo, false)
    or lower(trim(coalesce(p_estado, ''))) in ('refunded', 'charged_back');
  v_dev jsonb;
begin
  if p_envio_id is null or char_length(v_mp_payment_id) = 0 or char_length(v_estado) = 0 or p_monto_centavos is null or p_monto_centavos <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Faltan datos válidos del pago.')
    );
  end if;

  select * into v_envio
  from public.envios
  where id = p_envio_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos el envío del pago.')
    );
  end if;

  select * into v_pago_existente
  from public.pagos
  where mp_payment_id = v_mp_payment_id
  for update;

  -- F-19: un pago ya aprobado cuya Order aparece devuelta o en contracargo
  if found and v_pago_existente.estado = 'approved' and v_trae_devolucion then
    v_dev := public._registrar_devolucion_pago_envio(
      v_pago_existente.id,
      case when lower(trim(coalesce(p_estado, ''))) = 'refunded' and coalesce(p_monto_devuelto_centavos, 0) <= 0
        then v_pago_existente.monto_centavos
        else coalesce(p_monto_devuelto_centavos, 0)
      end,
      coalesce(p_contracargo, false) or lower(trim(coalesce(p_estado, ''))) = 'charged_back',
      p_payload_resumen
    );
    if coalesce((v_dev->>'ok')::boolean, false) is false then
      return v_dev;
    end if;
    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'pago_id', v_pago_existente.id,
        'idempotente', coalesce((v_dev->'data'->>'idempotente')::boolean, false),
        'estado_envio', coalesce(v_dev->'data'->>'estado_envio', v_envio.estado::text),
        'resultado', coalesce(v_dev->'data'->>'resultado', 'duplicado_idempotente'),
        'reembolso_id', null
      )
    );
  end if;

  if found and (v_pago_existente.estado = v_estado or v_pago_existente.estado = 'approved') then
    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'pago_id', v_pago_existente.id,
        'idempotente', true,
        'estado_envio', v_envio.estado,
        'resultado', 'duplicado_idempotente',
        'reembolso_id', null
      )
    );
  end if;

  if v_estado <> 'approved' then
    if v_pago_existente.id is not null then
      update public.pagos
      set mp_preference_id = coalesce(nullif(p_mp_preference_id, ''), mp_preference_id),
          estado = v_estado,
          estado_detalle = p_estado_detalle,
          monto_centavos = p_monto_centavos,
          moneda = v_moneda,
          payload_resumen = coalesce(p_payload_resumen, payload_resumen),
          actualizado_en = now()
      where id = v_pago_existente.id
      returning id into v_pago_id;
    else
      insert into public.pagos (
        envio_id,
        mp_payment_id,
        mp_preference_id,
        estado,
        estado_detalle,
        monto_centavos,
        moneda,
        payload_resumen
      )
      values (
        p_envio_id,
        v_mp_payment_id,
        p_mp_preference_id,
        v_estado,
        p_estado_detalle,
        p_monto_centavos,
        v_moneda,
        p_payload_resumen
      )
      returning id into v_pago_id;
    end if;

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', p_envio_id,
        'pago_id', v_pago_id,
        'idempotente', false,
        'estado_envio', v_envio.estado,
        'resultado', 'pago_no_aprobado',
        'reembolso_id', null
      )
    );
  end if;

  select exists (
    select 1
    from public.pagos
    where envio_id = p_envio_id
      and estado = 'approved'
      and es_monto_divergente = false
      and es_tardio = false
      and es_duplicado = false
      and (v_pago_existente.id is null or id <> v_pago_existente.id)
  ) into v_ya_tuvo_aprobado;

  v_es_monto_divergente := (p_monto_centavos <> v_envio.precio_centavos or v_moneda <> 'ARS');
  v_es_tardio := (v_envio.estado = 'cancelado');
  v_es_duplicado := (v_ya_tuvo_aprobado or v_envio.estado in ('buscando', 'aceptado', 'retirado', 'entregado', 'no_entregado'));

  if v_pago_existente.id is not null then
    update public.pagos
    set mp_preference_id = coalesce(nullif(p_mp_preference_id, ''), mp_preference_id),
        estado = v_estado,
        estado_detalle = p_estado_detalle,
        monto_centavos = p_monto_centavos,
        moneda = v_moneda,
        es_tardio = v_es_tardio,
        es_duplicado = v_es_duplicado,
        es_monto_divergente = v_es_monto_divergente,
        payload_resumen = coalesce(p_payload_resumen, payload_resumen),
        actualizado_en = now()
    where id = v_pago_existente.id
    returning id into v_pago_id;
  else
    insert into public.pagos (
      envio_id,
      mp_payment_id,
      mp_preference_id,
      estado,
      estado_detalle,
      monto_centavos,
      moneda,
      es_tardio,
      es_duplicado,
      es_monto_divergente,
      payload_resumen
    )
    values (
      p_envio_id,
      v_mp_payment_id,
      p_mp_preference_id,
      v_estado,
      p_estado_detalle,
      p_monto_centavos,
      v_moneda,
      v_es_tardio,
      v_es_duplicado,
      v_es_monto_divergente,
      p_payload_resumen
    )
    returning id into v_pago_id;
  end if;

  if v_es_monto_divergente then
    v_motivo_reembolso := 'monto_divergente';
    v_resultado := 'monto_divergente';
    v_estado_final := v_envio.estado;
  elsif v_es_tardio then
    v_motivo_reembolso := 'pago_tardio';
    v_resultado := 'pago_tardio';
    v_estado_final := v_envio.estado;
  elsif v_es_duplicado then
    v_motivo_reembolso := 'pago_duplicado';
    v_resultado := 'pago_duplicado';
    v_estado_final := v_envio.estado;
  else
    perform public._confirmar_envio_interno(p_envio_id, v_envio.cliente_id, v_envio.tipo_cliente, 'pendiente_pago');
    v_resultado := 'confirmado';
    v_estado_final := 'buscando';
  end if;

  if v_motivo_reembolso is not null then
    insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
    values (p_envio_id, v_pago_id, v_motivo_reembolso, p_monto_centavos, 'pendiente', 'reembolso:' || v_pago_id::text || ':' || v_motivo_reembolso)
    on conflict (pago_id, motivo) do nothing
    returning id into v_reembolso_id;

    if v_reembolso_id is not null then
      perform public._encolar_tarea_saliente(
        'reembolso',
        p_envio_id,
        null,
        v_reembolso_id,
        null,
        jsonb_build_object('reembolso_id', v_reembolso_id, 'envio_id', p_envio_id, 'motivo', v_motivo_reembolso),
        'reembolso:' || v_reembolso_id::text,
        8
      );
    end if;
  end if;

  -- F-19: si el primer aviso aprobado ya trae una devolución o un contracargo, se registra ahora
  if v_resultado = 'confirmado' and v_trae_devolucion then
    v_dev := public._registrar_devolucion_pago_envio(
      v_pago_id,
      coalesce(p_monto_devuelto_centavos, 0),
      coalesce(p_contracargo, false),
      p_payload_resumen
    );
    if coalesce((v_dev->>'ok')::boolean, false) and not coalesce((v_dev->'data'->>'idempotente')::boolean, true) then
      v_resultado := v_dev->'data'->>'resultado';
      v_estado_final := (v_dev->'data'->>'estado_envio')::public.estado_envio;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'pago_id', v_pago_id,
      'idempotente', false,
      'estado_envio', v_estado_final,
      'resultado', v_resultado,
      'reembolso_id', v_reembolso_id
    )
  );
end;
$$;

revoke all on function public.procesar_pago_mercadopago(uuid, text, text, text, text, bigint, text, jsonb, bigint, boolean) from public, anon, authenticated;

-- 4. Tarea diaria (REV-F18-O02): llama al endpoint de revisión de pagos con el mismo secreto del despachador
create or replace function public.disparar_revision_pagos_mp()
returns boolean
language plpgsql
security definer
set search_path = public, private, net, extensions
as $$
declare
  v_cfg private.despacho_config%rowtype;
  v_url text;
begin
  select * into v_cfg
  from private.despacho_config
  where id = 1;

  if not found then
    return false;
  end if;

  v_url := regexp_replace(v_cfg.dispatch_url, '/api/tareas/despachar/?$', '/api/tareas/revisar-pagos-mp');
  if v_url = v_cfg.dispatch_url then
    return false;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-dispatch-secret', v_cfg.dispatch_secret
    ),
    body := jsonb_build_object('source', 'pg_cron', 'triggered_at', now()),
    timeout_milliseconds := 60000
  );

  return true;
end;
$$;

revoke all on function public.disparar_revision_pagos_mp() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'revision_pagos_mp_diaria') then
      perform cron.unschedule('revision_pagos_mp_diaria');
    end if;
    perform cron.schedule(
      'revision_pagos_mp_diaria',
      '30 9 * * *',
      $job$select public.disparar_revision_pagos_mp();$job$
    );
  end if;
end;
$$;
