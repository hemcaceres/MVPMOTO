-- 0012_pagos_expiracion_y_cancelaciones_rpcs.sql
-- RPCs F-05: _confirmar_envio_interno, procesar_pago_mercadopago, expirar_envios (+ job pg_cron),
-- crear_envio (habilita Particular en pendiente_pago + revalidación completa PRECIO_CAMBIO),
-- cancelar_envio_cliente, cancelar_envio_motociclista (locks ordenados, reinicio buscando_desde,
-- exclusión DEC-09 #4, suspensión 3/7d/24h DEC-11), actualización de lecturas y aceptar_envio, y grants 0008.

create or replace function public._confirmar_envio_interno(
  p_envio_id uuid,
  p_actor_id uuid,
  p_actor_rol public.rol_usuario,
  p_estado_anterior public.estado_envio default null
)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_bytes bytea;
  v_val integer;
  v_pin text;
  v_pin_hash text;
begin
  -- Rejection sampling para PIN uniforme de 4 dígitos (0000..9999)
  loop
    v_bytes := extensions.gen_random_bytes(2);
    v_val := (get_byte(v_bytes, 0) * 256) + get_byte(v_bytes, 1);
    exit when v_val < 60000;
  end loop;

  v_pin := lpad((v_val % 10000)::text, 4, '0');
  v_pin_hash := extensions.crypt(v_pin, extensions.gen_salt('bf'));

  update public.envios
  set estado = 'buscando',
      buscando_desde = coalesce(buscando_desde, now()),
      actualizado_en = now()
  where id = p_envio_id;

  insert into public.envio_pines (envio_id, pin_visible, pin_hash, intentos_fallidos)
  values (p_envio_id, v_pin, v_pin_hash, 0);

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
  values (p_envio_id, p_estado_anterior, 'buscando', p_actor_id, p_actor_rol);

  perform public.generar_ofertas(p_envio_id);

  return v_pin;
end;
$$;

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
  v_cfg public.config%rowtype;
  v_cot public.cotizaciones%rowtype;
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

  select * into v_cfg from public.config where id = 1;

  if not extensions.ST_Covers(v_cfg.zona_servicio, v_cot.origen_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ORIGEN_FUERA_DE_ZONA', 'message', 'Por ahora llegamos solo dentro de Puerto Iguazú.')
    );
  end if;

  if not extensions.ST_Covers(v_cfg.zona_servicio, v_cot.destino_punto) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DESTINO_FUERA_DE_ZONA', 'message', 'Por ahora llegamos solo dentro de Puerto Iguazú.')
    );
  end if;

  v_nuevo_precio := public.calcular_precio(v_cot.distancia_m, v_ahora);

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

  update public.cotizaciones
  set consumida_en = v_ahora
  where id = v_cot.id;

  v_estado_inicial := case when v_rol = 'particular' then 'pendiente_pago'::public.estado_envio else 'buscando'::public.estado_envio end;

  insert into public.envios (
    cliente_id,
    tipo_cliente,
    estado,
    origen_direccion,
    origen_punto,
    destino_direccion,
    destino_punto,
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
    v_uid,
    v_rol,
    v_estado_inicial,
    v_cot.origen_direccion,
    v_cot.origen_punto,
    v_cot.destino_direccion,
    v_cot.destino_punto,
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
    case when v_rol = 'comercio' then v_ahora else null end
  )
  returning id into v_envio_id;

  if v_rol = 'particular' then
    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
    values (v_envio_id, null, 'pendiente_pago', v_uid, v_rol);

    return jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'envio_id', v_envio_id,
        'estado', 'pendiente_pago',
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

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', v_envio_id,
      'estado', 'buscando',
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

create or replace function public.procesar_pago_mercadopago(
  p_envio_id uuid,
  p_mp_payment_id text,
  p_mp_preference_id text,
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
begin
  if p_envio_id is null or char_length(v_mp_payment_id) = 0 or char_length(v_estado) = 0 or p_monto_centavos is null or p_monto_centavos <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Faltan datos válidos del pago.')
    );
  end if;

  -- Lock sobre envios para serializar contra expirar_envios() y webhooks concurrentes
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

  -- Idempotencia por mp_payment_id: solo es no-op si ya estaba en el mismo estado o en estado approved
  select * into v_pago_existente
  from public.pagos
  where mp_payment_id = v_mp_payment_id
  for update;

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

  -- Solo considerar pagos aprobados válidos (no divergentes, no tardíos, no duplicados) para pago_duplicado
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
    insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
    values (p_envio_id, v_pago_id, 'monto_divergente', p_monto_centavos, 'pendiente', 'reembolso:' || v_pago_id::text || ':monto_divergente')
    on conflict (pago_id, motivo) do nothing
    returning id into v_reembolso_id;

    v_resultado := 'monto_divergente';
    v_estado_final := v_envio.estado;
  elsif v_es_tardio then
    insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
    values (p_envio_id, v_pago_id, 'pago_tardio', p_monto_centavos, 'pendiente', 'reembolso:' || v_pago_id::text || ':pago_tardio')
    on conflict (pago_id, motivo) do nothing
    returning id into v_reembolso_id;

    v_resultado := 'pago_tardio';
    v_estado_final := v_envio.estado;
  elsif v_es_duplicado then
    insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
    values (p_envio_id, v_pago_id, 'pago_duplicado', p_monto_centavos, 'pendiente', 'reembolso:' || v_pago_id::text || ':pago_duplicado')
    on conflict (pago_id, motivo) do nothing
    returning id into v_reembolso_id;

    v_resultado := 'pago_duplicado';
    v_estado_final := v_envio.estado;
  else
    perform public._confirmar_envio_interno(p_envio_id, v_envio.cliente_id, v_envio.tipo_cliente, 'pendiente_pago');
    v_resultado := 'confirmado';
    v_estado_final := 'buscando';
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
  v_exp_buscando integer := 0;
  v_exp_pendiente integer := 0;
begin
  select * into v_cfg from public.config where id = 1;
  if not found then
    return jsonb_build_object('expirados_buscando', 0, 'expirados_pendiente_pago', 0);
  end if;

  -- Expirar envíos en buscando (10 min por defecto)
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

      if v_row.tipo_cliente = 'particular' then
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
          insert into public.reembolsos (envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key)
          values (
            v_row.id,
            v_pago.id,
            'expiracion',
            v_pago.monto_centavos,
            'pendiente',
            'reembolso:' || v_pago.id::text || ':expiracion'
          )
          on conflict (pago_id, motivo) do nothing;
        end if;
      end if;

      v_exp_buscando := v_exp_buscando + 1;
    end if;
  end loop;

  -- Expirar envíos en pendiente_pago (30 min por defecto)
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
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para cancelar un envío.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol not in ('comercio', 'particular') then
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

    if v_envio.tipo_cliente = 'particular' then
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
        on conflict (pago_id, motivo) do nothing;
        v_reembolso_encolado := true;
      end if;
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

    -- Se conserva motociclista_id para imputación posterior en F-07 (AD-4);
    -- el índice parcial uq_envios_motociclista_activo libera al motociclista al salir de aceptado/retirado.
    update public.envios
    set estado = 'cancelado',
        finalizado_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_envio_id;

    insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
    values (p_envio_id, 'aceptado', 'cancelado', v_uid, v_rol, v_motivo);

    v_cargo_aplicado := v_envio.cargo_cancelacion_centavos;

    if v_envio.tipo_cliente = 'particular' then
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
          on conflict (pago_id, motivo) do nothing;
          v_reembolso_encolado := true;
        end if;
      end if;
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

create or replace function public.cancelar_envio_motociclista(
  p_envio_id uuid,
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
  v_cfg public.config%rowtype;
  v_moto public.motociclistas%rowtype;
  v_envio public.envios%rowtype;
  v_ahora timestamptz := now();
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_ventana_inicio timestamptz;
  v_corte timestamptz;
  v_cancelaciones integer := 0;
  v_suspendido boolean := false;
  v_suspendido_hasta timestamptz := null;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para cancelar el envío.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden usar esta acción.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  -- Lock 1: motociclistas -> Lock 2: envios (mismo orden que aceptar_envio para evitar deadlocks)
  select * into v_moto
  from public.motociclistas
  where perfil_id = v_uid
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'No encontramos tu perfil de motociclista.')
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

  if v_envio.motociclista_id is distinct from v_uid then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Este envío no está asignado a tu cuenta.')
    );
  end if;

  if v_envio.estado <> 'aceptado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Solo podés cancelar un envío antes de retirar el paquete.')
    );
  end if;

  -- Vuelve a buscando reiniciando buscando_desde (DEC-09 #4) y conservando PIN (AD-8)
  update public.envios
  set estado = 'buscando',
      motociclista_id = null,
      aceptado_en = null,
      buscando_desde = v_ahora,
      actualizado_en = v_ahora
  where id = p_envio_id;

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
  values (p_envio_id, 'aceptado', 'buscando', v_uid, 'motociclista', v_motivo);

  -- Marcar oferta del cancelador como expirada y limpiar tomada_por_otro (respetando pasada)
  update public.ofertas
  set estado = 'expirada',
      actualizado_en = v_ahora
  where envio_id = p_envio_id
    and motociclista_id = v_uid;

  delete from public.ofertas
  where envio_id = p_envio_id
    and motociclista_id <> v_uid
    and estado = 'tomada_por_otro';

  -- Conteo de cancelaciones en ventana de 7 días posteriores a la última suspensión (DEC-11)
  select * into v_cfg from public.config where id = 1;
  v_ventana_inicio := v_ahora - make_interval(days => v_cfg.suspension_ventana_dias);
  v_corte := greatest(
    v_ventana_inicio,
    coalesce(v_moto.ultima_suspension_fin, '-infinity'::timestamptz),
    coalesce(v_moto.suspendido_hasta, '-infinity'::timestamptz)
  );

  select count(*)::integer into v_cancelaciones
  from public.envio_eventos ev
  where ev.actor_id = v_uid
    and ev.estado_anterior = 'aceptado'
    and ev.estado_nuevo = 'buscando'
    and ev.actor_rol = 'motociclista'
    and ev.creado_en > v_corte;

  if v_cancelaciones >= v_cfg.suspension_umbral_cancelaciones then
    v_suspendido_hasta := v_ahora + make_interval(hours => v_cfg.suspension_duracion_horas);
    update public.motociclistas
    set suspendido_hasta = v_suspendido_hasta,
        ultima_suspension_fin = v_suspendido_hasta,
        disponible = false,
        actualizado_en = v_ahora
    where perfil_id = v_uid;
    v_suspendido := true;
  end if;

  -- Re-generar ofertas (el cancelador queda excluido por idx_envio_eventos_moto_cancelaciones_recientes)
  perform public.generar_ofertas(p_envio_id);

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', 'buscando',
      'buscando_desde', v_ahora,
      'suspendido', v_suspendido,
      'suspendido_hasta', v_suspendido_hasta,
      'cancelaciones_recientes', v_cancelaciones
    )
  );
end;
$$;

-- Actualizar aceptar_envio para devolver ENVIO_EXPIRADO cuando estado = 'cancelado'
create or replace function public.aceptar_envio(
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
  v_cfg public.config%rowtype;
  v_moto public.motociclistas%rowtype;
  v_ubi public.ubicaciones%rowtype;
  v_envio public.envios%rowtype;
  v_ahora timestamptz := now();
  v_radio_vigente integer;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para aceptar un envío.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_INCOMPLETOS', 'message', 'Falta el envío a aceptar.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden aceptar envíos.')
    );
  end if;

  select * into v_cfg from public.config where id = 1;

  -- Lock 1: fila del motociclista
  select * into v_moto
  from public.motociclistas
  where perfil_id = v_uid
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'No encontramos tu perfil de motociclista.')
    );
  end if;

  if not v_moto.datos_privados_completos
     or not exists (select 1 from public.motociclistas_privado where perfil_id = v_uid) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'DATOS_PRIVADOS_INCOMPLETOS', 'message', 'Completá tus datos privados antes de aceptar envíos.')
    );
  end if;

  if v_moto.suspendido_admin then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SUSPENDIDO_ADMIN', 'message', 'Tu cuenta está suspendida por administración.')
    );
  end if;

  if v_moto.suspendido_hasta is not null and v_moto.suspendido_hasta > v_ahora then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'SUSPENDIDO_TEMPORAL', 'message', 'Tu cuenta está suspendida temporalmente.'),
      'data', jsonb_build_object('suspendido_hasta', v_moto.suspendido_hasta)
    );
  end if;

  if not v_moto.disponible then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_DISPONIBLE', 'message', 'Activá tu disponibilidad para aceptar envíos.')
    );
  end if;

  if exists (
    select 1
    from public.envios
    where motociclista_id = v_uid
      and estado in ('aceptado', 'retirado')
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'YA_TIENE_ENVIO_ACTIVO', 'message', 'Ya tenés un envío en curso.')
    );
  end if;

  select * into v_ubi
  from public.ubicaciones
  where motociclista_id = v_uid;

  if not found or v_ubi.actualizado_en < v_ahora - make_interval(secs => v_cfg.ubicacion_frescura_seg) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'UBICACION_VENCIDA', 'message', 'Actualizá tu ubicación antes de aceptar el envío.')
    );
  end if;

  if not public.motociclista_elegible(v_uid) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ELEGIBLE', 'message', 'No estás habilitado para aceptar este envío.')
    );
  end if;

  -- Lock 2: fila del envío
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

  if v_envio.estado = 'cancelado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_EXPIRADO', 'message', 'Esta oferta ya venció.')
    );
  end if;

  if v_envio.estado <> 'buscando' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_YA_TOMADO', 'message', 'Ya la tomó otro.')
    );
  end if;

  if v_envio.buscando_desde is null
     or v_ahora > v_envio.buscando_desde + make_interval(mins => v_cfg.expiracion_buscando_minutos) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_EXPIRADO', 'message', 'Esta oferta ya venció.')
    );
  end if;

  if exists (
    select 1
    from public.envio_eventos ev
    where ev.envio_id = p_envio_id
      and ev.actor_id = v_uid
      and ev.estado_anterior = 'aceptado'
      and ev.estado_nuevo = 'buscando'
      and ev.actor_rol = 'motociclista'
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'MOTOCICLISTA_NO_ELEGIBLE', 'message', 'No podés volver a tomar un envío que cancelaste.')
    );
  end if;

  v_radio_vigente := public.radio_busqueda_vigente_m(v_envio.buscando_desde, v_ahora);
  if not extensions.ST_DWithin(v_ubi.punto, v_envio.origen_punto, v_radio_vigente) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'FUERA_DE_RADIO', 'message', 'El envío quedó fuera de tu radio actual.')
    );
  end if;

  begin
    update public.envios
    set estado = 'aceptado',
        motociclista_id = v_uid,
        aceptado_en = v_ahora,
        actualizado_en = v_ahora
    where id = p_envio_id;
  exception
    when unique_violation then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'YA_TIENE_ENVIO_ACTIVO', 'message', 'Ya tenés un envío en curso.')
      );
  end;

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
  values (p_envio_id, 'buscando', 'aceptado', v_uid, 'motociclista');

  insert into public.ofertas (
    envio_id,
    motociclista_id,
    estado,
    distancia_al_origen_m,
    radio_aplicado_m
  )
  values (
    p_envio_id,
    v_uid,
    'aceptada',
    round(extensions.ST_Distance(v_ubi.punto, v_envio.origen_punto))::integer,
    v_radio_vigente
  )
  on conflict (envio_id, motociclista_id) do update
  set estado = 'aceptada',
      actualizado_en = v_ahora;

  update public.ofertas
  set estado = 'tomada_por_otro',
      actualizado_en = v_ahora
  where envio_id = p_envio_id
    and motociclista_id <> v_uid
    and estado = 'pendiente';

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', 'aceptado',
      'aceptado_en', v_ahora
    )
  );
end;
$$;

-- Excluir pendiente_pago de destinos recientes del cliente
create or replace function public.obtener_destinos_recientes_cliente(
  p_limite integer default 5
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(t), '[]'::jsonb)
  into v_items
  from (
    select distinct on (destino_direccion)
      destino_direccion as direccion,
      extensions.ST_Y(destino_punto::extensions.geometry) as lat,
      extensions.ST_X(destino_punto::extensions.geometry) as lng,
      creado_en
    from public.envios
    where cliente_id = v_uid
      and estado <> 'pendiente_pago'
    order by destino_direccion, creado_en desc
    limit greatest(1, least(coalesce(p_limite, 5), 10))
  ) t;

  return v_items;
end;
$$;

-- Actualizar lecturas del cliente con cargo_cancelacion, reembolso y pago
create or replace function public.obtener_seguimiento_vivo_cliente(
  p_envio_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
  v_activo boolean;
begin
  if v_uid is null or p_envio_id is null then
    return null;
  end if;

  select
    e.id,
    e.estado,
    e.motociclista_id,
    e.aceptado_en,
    e.retirado_en,
    e.finalizado_en,
    e.cargo_cancelacion_centavos,
    pm.nombre as motociclista_nombre,
    pm.telefono as motociclista_telefono,
    case when u.punto is not null then extensions.ST_Y(u.punto::extensions.geometry) else null end as motociclista_lat,
    case when u.punto is not null then extensions.ST_X(u.punto::extensions.geometry) else null end as motociclista_lng,
    u.rumbo as motociclista_rumbo,
    u.actualizado_en as motociclista_actualizado_en,
    coalesce(ep.intentos_fallidos >= c.max_intentos_pin, false) as pin_bloqueado,
    r.estado as reembolso_estado,
    r.monto_centavos as reembolso_monto_centavos,
    r.motivo as reembolso_motivo,
    pg.estado as ultimo_pago_estado
  into v_row
  from public.envios e
  left join public.perfiles pm on pm.id = e.motociclista_id
  left join public.ubicaciones u on u.motociclista_id = e.motociclista_id
  left join public.envio_pines ep on ep.envio_id = e.id
  left join lateral (
    select estado, monto_centavos, motivo
    from public.reembolsos
    where envio_id = e.id
    order by creado_en desc
    limit 1
  ) r on true
  left join lateral (
    select estado
    from public.pagos
    where envio_id = e.id
    order by creado_en desc
    limit 1
  ) pg on true
  cross join public.config c
  where c.id = 1
    and e.id = p_envio_id
    and e.cliente_id = v_uid;

  if not found then
    return null;
  end if;

  v_activo := v_row.estado in ('aceptado', 'retirado');

  return jsonb_build_object(
    'envio_id', v_row.id,
    'estado', v_row.estado,
    'motociclista_nombre', case when v_row.motociclista_id is not null then v_row.motociclista_nombre else null end,
    'aceptado_en', v_row.aceptado_en,
    'retirado_en', v_row.retirado_en,
    'finalizado_en', v_row.finalizado_en,
    'cargo_cancelacion_centavos', v_row.cargo_cancelacion_centavos,
    'pin_bloqueado', v_row.pin_bloqueado,
    'motociclista_id', case when v_activo then v_row.motociclista_id else null end,
    'motociclista_telefono', case when v_activo then v_row.motociclista_telefono else null end,
    'motociclista_lat', case when v_activo then v_row.motociclista_lat else null end,
    'motociclista_lng', case when v_activo then v_row.motociclista_lng else null end,
    'motociclista_rumbo', case when v_activo then v_row.motociclista_rumbo else null end,
    'motociclista_actualizado_en', case when v_activo then v_row.motociclista_actualizado_en else null end,
    'reembolso_estado', v_row.reembolso_estado,
    'reembolso_monto_centavos', v_row.reembolso_monto_centavos,
    'reembolso_motivo', v_row.reembolso_motivo,
    'ultimo_pago_estado', v_row.ultimo_pago_estado
  );
end;
$$;

create or replace function public.obtener_envio_cliente(
  p_envio_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
  v_activo boolean;
begin
  if v_uid is null or p_envio_id is null then
    return null;
  end if;

  select
    e.id,
    e.cliente_id,
    e.tipo_cliente,
    e.estado,
    e.motociclista_id,
    e.origen_direccion,
    extensions.ST_Y(e.origen_punto::extensions.geometry) as origen_lat,
    extensions.ST_X(e.origen_punto::extensions.geometry) as origen_lng,
    e.destino_direccion,
    extensions.ST_Y(e.destino_punto::extensions.geometry) as destino_lat,
    extensions.ST_X(e.destino_punto::extensions.geometry) as destino_lng,
    e.distancia_m,
    e.duracion_seg,
    e.ruta_geojson,
    e.descripcion_paquete,
    e.destinatario_nombre,
    e.destinatario_telefono,
    e.precio_base_centavos,
    e.recargo_centavos,
    e.precio_centavos,
    e.cargo_cancelacion_centavos,
    e.en_franja_critica,
    e.mp_preference_id,
    e.buscando_desde,
    e.aceptado_en,
    e.retirado_en,
    e.finalizado_en,
    e.creado_en,
    case when e.estado in ('pendiente_pago', 'entregado', 'no_entregado', 'cancelado') then null else ep.pin_visible end as pin_visible,
    coalesce(ep.intentos_fallidos >= c.max_intentos_pin, false) as pin_bloqueado,
    case when e.motociclista_id is not null then pm.nombre else null end as motociclista_nombre,
    pm.telefono as motociclista_telefono,
    case when u.punto is not null then extensions.ST_Y(u.punto::extensions.geometry) else null end as motociclista_lat,
    case when u.punto is not null then extensions.ST_X(u.punto::extensions.geometry) else null end as motociclista_lng,
    u.rumbo as motociclista_rumbo,
    u.actualizado_en as motociclista_actualizado_en,
    r.estado as reembolso_estado,
    r.monto_centavos as reembolso_monto_centavos,
    r.motivo as reembolso_motivo,
    pg.estado as ultimo_pago_estado
  into v_row
  from public.envios e
  left join public.envio_pines ep on ep.envio_id = e.id
  left join public.perfiles pm on pm.id = e.motociclista_id
  left join public.ubicaciones u on u.motociclista_id = e.motociclista_id
  left join lateral (
    select estado, monto_centavos, motivo
    from public.reembolsos
    where envio_id = e.id
    order by creado_en desc
    limit 1
  ) r on true
  left join lateral (
    select estado
    from public.pagos
    where envio_id = e.id
    order by creado_en desc
    limit 1
  ) pg on true
  cross join public.config c
  where c.id = 1
    and e.id = p_envio_id
    and e.cliente_id = v_uid;

  if not found then
    return null;
  end if;

  v_activo := v_row.estado in ('aceptado', 'retirado');

  return jsonb_build_object(
    'id', v_row.id,
    'tipo_cliente', v_row.tipo_cliente,
    'estado', v_row.estado,
    'origen_direccion', v_row.origen_direccion,
    'origen_lat', v_row.origen_lat,
    'origen_lng', v_row.origen_lng,
    'destino_direccion', v_row.destino_direccion,
    'destino_lat', v_row.destino_lat,
    'destino_lng', v_row.destino_lng,
    'distancia_m', v_row.distancia_m,
    'duracion_seg', v_row.duracion_seg,
    'ruta_geojson', v_row.ruta_geojson,
    'descripcion_paquete', v_row.descripcion_paquete,
    'destinatario_nombre', v_row.destinatario_nombre,
    'destinatario_telefono', v_row.destinatario_telefono,
    'precio_base_centavos', v_row.precio_base_centavos,
    'recargo_centavos', v_row.recargo_centavos,
    'precio_centavos', v_row.precio_centavos,
    'cargo_cancelacion_centavos', v_row.cargo_cancelacion_centavos,
    'en_franja_critica', v_row.en_franja_critica,
    'mp_preference_id', v_row.mp_preference_id,
    'buscando_desde', v_row.buscando_desde,
    'aceptado_en', v_row.aceptado_en,
    'retirado_en', v_row.retirado_en,
    'finalizado_en', v_row.finalizado_en,
    'creado_en', v_row.creado_en,
    'pin_visible', v_row.pin_visible,
    'pin_bloqueado', v_row.pin_bloqueado,
    'motociclista_nombre', v_row.motociclista_nombre,
    'motociclista_id', case when v_activo then v_row.motociclista_id else null end,
    'motociclista_telefono', case when v_activo then v_row.motociclista_telefono else null end,
    'motociclista_lat', case when v_activo then v_row.motociclista_lat else null end,
    'motociclista_lng', case when v_activo then v_row.motociclista_lng else null end,
    'motociclista_rumbo', case when v_activo then v_row.motociclista_rumbo else null end,
    'motociclista_actualizado_en', case when v_activo then v_row.motociclista_actualizado_en else null end,
    'reembolso_estado', v_row.reembolso_estado,
    'reembolso_monto_centavos', v_row.reembolso_monto_centavos,
    'reembolso_motivo', v_row.reembolso_motivo,
    'ultimo_pago_estado', v_row.ultimo_pago_estado
  );
end;
$$;

-- Permisos 0008
revoke all on function public._confirmar_envio_interno(uuid, uuid, public.rol_usuario, public.estado_envio) from public, anon, authenticated;
revoke all on function public.procesar_pago_mercadopago(uuid, text, text, text, text, bigint, text, jsonb) from public, anon, authenticated;
revoke all on function public.expirar_envios() from public, anon, authenticated;

revoke all on function public.crear_envio(uuid, text, text, text) from public, anon;
grant execute on function public.crear_envio(uuid, text, text, text) to authenticated;

revoke all on function public.cancelar_envio_cliente(uuid, boolean, text) from public, anon;
grant execute on function public.cancelar_envio_cliente(uuid, boolean, text) to authenticated;

revoke all on function public.cancelar_envio_motociclista(uuid, text) from public, anon;
grant execute on function public.cancelar_envio_motociclista(uuid, text) to authenticated;

revoke all on function public.aceptar_envio(uuid) from public, anon;
grant execute on function public.aceptar_envio(uuid) to authenticated;

revoke all on function public.obtener_destinos_recientes_cliente(integer) from public, anon;
grant execute on function public.obtener_destinos_recientes_cliente(integer) to authenticated;

revoke all on function public.obtener_seguimiento_vivo_cliente(uuid) from public, anon;
grant execute on function public.obtener_seguimiento_vivo_cliente(uuid) to authenticated;

revoke all on function public.obtener_envio_cliente(uuid) from public, anon;
grant execute on function public.obtener_envio_cliente(uuid) to authenticated;

-- Job pg_cron unificado cada 1 minuto: expirar_envios() antes de generar_ofertas(null)
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'generar_ofertas_cada_minuto'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'generar_ofertas_cada_minuto',
    '* * * * *',
    $cron$select public.expirar_envios(); select public.generar_ofertas(null);$cron$
  );
end;
$$;
