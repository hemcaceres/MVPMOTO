-- 0020_liquidacion_e_historial_rpcs.sql
-- F-07 T-002:
-- 1. public.liquidar_envio(p_envio_id uuid) solo service_role (idempotente, FOR UPDATE,
--    ON CONFLICT ... WHERE (tipo <> 'ajuste') DO NOTHING, omite montos <= 0).
-- 2. Integración transaccional en entregar_envio, no_entregar_envio y cancelar_envio_cliente
--    (solo rama aceptado) partiendo del cuerpo exacto de 0018.
-- 3. Cuatro RPCs SECURITY DEFINER de lectura (GRANT EXECUTE TO authenticated):
--    obtener_historial_cliente, obtener_comprobante_envio, obtener_gasto_mensual_comercio
--    y obtener_ganancias_motociclista.

-- 1. liquidar_envio(p_envio_id uuid) -> solo service_role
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
      on conflict (envio_id, tipo, perfil_id) where (tipo <> 'ajuste') do nothing;
      get diagnostics v_row_count = row_count;
      v_insertados := v_insertados + v_row_count;
    end if;

    if v_envio.comision_centavos > 0 then
      insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
      values (v_envio.id, null, 'comision', 'haber', v_envio.comision_centavos, v_ts)
      on conflict (envio_id, tipo, perfil_id) where (tipo <> 'ajuste') do nothing;
      get diagnostics v_row_count = row_count;
      v_insertados := v_insertados + v_row_count;
    end if;

    if v_envio.tipo_cliente = 'comercio' and v_envio.precio_centavos > 0 then
      insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
      values (v_envio.id, v_envio.cliente_id, 'cargo_cuenta_corriente', 'debe', v_envio.precio_centavos, v_ts)
      on conflict (envio_id, tipo, perfil_id) where (tipo <> 'ajuste') do nothing;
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
        on conflict (envio_id, tipo, perfil_id) where (tipo <> 'ajuste') do nothing;
        get diagnostics v_row_count = row_count;
        v_insertados := v_insertados + v_row_count;

        if v_envio.tipo_cliente = 'comercio' then
          insert into public.movimientos (envio_id, perfil_id, tipo, sentido, monto_centavos, creado_en)
          values (v_envio.id, v_envio.cliente_id, 'cargo_cuenta_corriente', 'debe', v_envio.cargo_cancelacion_centavos, v_ts)
          on conflict (envio_id, tipo, perfil_id) where (tipo <> 'ajuste') do nothing;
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

-- 2. Integración transaccional sobre base exacta de 0018
create or replace function public.entregar_envio(
  p_envio_id uuid,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_pin text := trim(coalesce(p_pin, ''));
  v_envio public.envios%rowtype;
  v_pin_row public.envio_pines%rowtype;
  v_max_intentos integer := 5;
  v_nuevos_intentos integer;
  v_restantes integer;
  v_ahora timestamptz := now();
  v_evento_id uuid;
  v_liq jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para entregar el envío.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden entregar envíos.')
    );
  end if;

  if p_envio_id is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ENVIO_NO_ENCONTRADO', 'message', 'No encontramos ese envío.')
    );
  end if;

  if v_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PIN_FORMATO_INVALIDO', 'message', 'Ingresá los 4 dígitos del PIN.')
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

  if v_envio.estado <> 'retirado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Tenés que retirar el paquete antes de entregarlo.')
    );
  end if;

  select * into v_pin_row
  from public.envio_pines
  where envio_id = p_envio_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'No encontramos el PIN de este envío.')
    );
  end if;

  select coalesce(max_intentos_pin, 5) into v_max_intentos
  from public.config
  where id = 1;

  if v_pin_row.intentos_fallidos >= v_max_intentos then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'PIN_BLOQUEADO', 'message', 'Llamá al cliente o marcá ''No pude entregar''.'),
      'data', jsonb_build_object(
        'intentos_fallidos', v_pin_row.intentos_fallidos,
        'intentos_restantes', 0,
        'max_intentos', v_max_intentos,
        'pin_bloqueado', true
      )
    );
  end if;

  if extensions.crypt(v_pin, v_pin_row.pin_hash) <> v_pin_row.pin_hash then
    v_nuevos_intentos := v_pin_row.intentos_fallidos + 1;
    v_restantes := greatest(0, v_max_intentos - v_nuevos_intentos);

    update public.envio_pines
    set intentos_fallidos = v_nuevos_intentos,
        actualizado_en = v_ahora
    where envio_id = p_envio_id;

    if v_nuevos_intentos >= v_max_intentos then
      perform public._encolar_tarea_saliente(
        'push_cliente',
        p_envio_id,
        v_envio.cliente_id,
        null,
        null,
        jsonb_build_object(
          'evento', 'pin_bloqueado',
          'titulo', 'PIN bloqueado en tu envío',
          'cuerpo', 'Se alcanzó el máximo de intentos de PIN. Revisá tu envío.',
          'url', '/cliente/envios/' || p_envio_id::text,
          'envio_id', p_envio_id
        ),
        'push_cliente:pin_bloqueado:' || p_envio_id::text,
        5
      );

      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object('code', 'PIN_BLOQUEADO', 'message', 'Llamá al cliente o marcá ''No pude entregar''.'),
        'data', jsonb_build_object(
          'intentos_fallidos', v_nuevos_intentos,
          'intentos_restantes', 0,
          'max_intentos', v_max_intentos,
          'pin_bloqueado', true
        )
      );
    end if;

    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'PIN_INCORRECTO',
        'message',
          case
            when v_restantes = 1 then 'PIN incorrecto. Te queda 1 intento.'
            else 'PIN incorrecto. Te quedan ' || v_restantes || ' intentos.'
          end
      ),
      'data', jsonb_build_object(
        'intentos_fallidos', v_nuevos_intentos,
        'intentos_restantes', v_restantes,
        'max_intentos', v_max_intentos,
        'pin_bloqueado', false
      )
    );
  end if;

  update public.envios
  set estado = 'entregado',
      finalizado_en = v_ahora,
      actualizado_en = v_ahora
  where id = p_envio_id
    and estado = 'retirado';

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'No pudimos confirmar la entrega.')
    );
  end if;

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol)
  values (p_envio_id, 'retirado', 'entregado', v_uid, 'motociclista')
  returning id into v_evento_id;

  v_liq := public.liquidar_envio(p_envio_id);
  if coalesce((v_liq->>'ok')::boolean, false) is false then
    raise exception 'Error al liquidar el envío %: %',
      p_envio_id,
      coalesce(v_liq->'error'->>'message', 'error desconocido')
      using errcode = 'P0001';
  end if;

  perform public._encolar_tarea_saliente(
    'push_cliente',
    p_envio_id,
    v_envio.cliente_id,
    null,
    null,
    jsonb_build_object(
      'evento', 'envio_entregado',
      'titulo', '¡Envío entregado!',
      'cuerpo', 'Tu envío fue entregado con éxito.',
      'url', '/cliente/envios/' || p_envio_id::text,
      'envio_id', p_envio_id
    ),
    'push_cliente:entregado:' || v_evento_id::text,
    5
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', 'entregado',
      'finalizado_en', v_ahora,
      'ganancia_motociclista_centavos', v_envio.ganancia_motociclista_centavos,
      'recargo_centavos', v_envio.recargo_centavos,
      'precio_centavos', v_envio.precio_centavos,
      'en_franja_critica', v_envio.en_franja_critica,
      'origen_direccion', v_envio.origen_direccion,
      'destino_direccion', v_envio.destino_direccion,
      'descripcion_paquete', v_envio.descripcion_paquete
    )
  );
end;
$$;

create or replace function public.no_entregar_envio(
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
  v_envio public.envios%rowtype;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_ahora timestamptz := now();
  v_evento_id uuid;
  v_liq jsonb;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para continuar.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden marcar un envío como no entregado.')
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

  if v_envio.motociclista_id is distinct from v_uid then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Este envío no está asignado a tu cuenta.')
    );
  end if;

  if v_envio.estado <> 'retirado' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'Solo podés marcar como no entregado un envío retirado.')
    );
  end if;

  update public.envios
  set estado = 'no_entregado',
      finalizado_en = v_ahora,
      actualizado_en = v_ahora
  where id = p_envio_id
    and estado = 'retirado';

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'ESTADO_INVALIDO', 'message', 'No pudimos registrar el cierre del envío.')
    );
  end if;

  insert into public.envio_eventos (envio_id, estado_anterior, estado_nuevo, actor_id, actor_rol, motivo)
  values (p_envio_id, 'retirado', 'no_entregado', v_uid, 'motociclista', v_motivo)
  returning id into v_evento_id;

  v_liq := public.liquidar_envio(p_envio_id);
  if coalesce((v_liq->>'ok')::boolean, false) is false then
    raise exception 'Error al liquidar el envío %: %',
      p_envio_id,
      coalesce(v_liq->'error'->>'message', 'error desconocido')
      using errcode = 'P0001';
  end if;

  perform public._encolar_tarea_saliente(
    'push_cliente',
    p_envio_id,
    v_envio.cliente_id,
    null,
    null,
    jsonb_build_object(
      'evento', 'envio_no_entregado',
      'titulo', 'Envío no entregado',
      'cuerpo', 'El motociclista no pudo entregar el paquete. Revisá el detalle.',
      'url', '/cliente/envios/' || p_envio_id::text,
      'envio_id', p_envio_id
    ),
    'push_cliente:no_entregado:' || v_evento_id::text,
    5
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'envio_id', p_envio_id,
      'estado', 'no_entregado',
      'finalizado_en', v_ahora,
      'origen_direccion', v_envio.origen_direccion,
      'origen_lat', extensions.ST_Y(v_envio.origen_punto::extensions.geometry),
      'origen_lng', extensions.ST_X(v_envio.origen_punto::extensions.geometry),
      'destino_direccion', v_envio.destino_direccion,
      'ganancia_motociclista_centavos', v_envio.ganancia_motociclista_centavos,
      'recargo_centavos', v_envio.recargo_centavos,
      'en_franja_critica', v_envio.en_franja_critica
    )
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

revoke all on function public.entregar_envio(uuid, text) from public, anon;
grant execute on function public.entregar_envio(uuid, text) to authenticated;

revoke all on function public.no_entregar_envio(uuid, text) from public, anon;
grant execute on function public.no_entregar_envio(uuid, text) to authenticated;

revoke all on function public.cancelar_envio_cliente(uuid, boolean, text) from public, anon;
grant execute on function public.cancelar_envio_cliente(uuid, boolean, text) to authenticated;

-- 3. Cuatro RPCs SECURITY DEFINER de lectura (GRANT EXECUTE TO authenticated)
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
        e.estado in ('entregado', 'no_entregado')
        or (
          e.estado = 'cancelado'
          and e.motociclista_id is not null
          and coalesce(ev_canc.estado_anterior = 'aceptado', false)
          and e.cargo_cancelacion_centavos > 0
        )
      ) as tiene_comprobante,
      case
        when e.estado = 'cancelado' then
          case
            when e.motociclista_id is not null and coalesce(ev_canc.estado_anterior = 'aceptado', false)
              then e.cargo_cancelacion_centavos
            else 0
          end
        else e.precio_centavos
      end as importe_centavos
    from public.envios e
    left join lateral (
      select ev.estado_anterior
      from public.envio_eventos ev
      where ev.envio_id = e.id
        and ev.estado_nuevo = 'cancelado'
      order by ev.creado_en desc, ev.id desc
      limit 1
    ) ev_canc on e.estado = 'cancelado'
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
  v_ultimo_estado_anterior public.estado_envio;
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

  if v_envio.estado in ('entregado', 'no_entregado') then
    v_habilitado := true;
  elsif v_envio.estado = 'cancelado'
    and v_envio.motociclista_id is not null
    and v_envio.cargo_cancelacion_centavos > 0 then
    select ev.estado_anterior into v_ultimo_estado_anterior
    from public.envio_eventos ev
    where ev.envio_id = p_envio_id
      and ev.estado_nuevo = 'cancelado'
    order by ev.creado_en desc, ev.id desc
    limit 1;

    if v_ultimo_estado_anterior = 'aceptado' then
      v_habilitado := true;
      v_es_cancelacion := true;
    end if;
  end if;

  if not v_habilitado then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'COMPROBANTE_NO_DISPONIBLE',
        'message', 'El comprobante solo está disponible para envíos entregados, no entregados o cancelados con cargo.'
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
      'numero_comprobante', 'MM-' || upper(left(replace(v_envio.id::text, '-', ''), 8)),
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
  v_meses jsonb := '[]'::jsonb;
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

  with movs_mes as (
    select
      date_trunc('month', m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date as mes_inicio,
      sum(
        case
          when m.sentido = 'debe' then m.monto_centavos
          else -m.monto_centavos
        end
      )::bigint as total_centavos,
      count(distinct m.envio_id) filter (where m.tipo = 'cargo_cuenta_corriente')::integer as cantidad_envios,
      count(*)::integer as cantidad_movimientos
    from public.movimientos m
    where m.perfil_id = v_uid
      and m.tipo in ('cargo_cuenta_corriente', 'ajuste')
    group by 1
  ),
  liqs_mes as (
    select
      lower(l.periodo) as mes_inicio,
      l.facturado_en,
      l.pagado_en,
      l.referencia
    from public.liquidaciones l
    where l.perfil_id = v_uid
      and l.tipo = 'comercio'
  ),
  combinado as (
    select
      coalesce(mm.mes_inicio, lm.mes_inicio) as mes_inicio,
      coalesce(mm.total_centavos, 0)::bigint as total_centavos,
      coalesce(mm.cantidad_envios, 0)::integer as cantidad_envios,
      coalesce(mm.cantidad_movimientos, 0)::integer as cantidad_movimientos,
      case
        when lm.pagado_en is not null then 'pagado'
        when lm.facturado_en is not null then 'facturado'
        else 'pendiente'
      end as estado,
      lm.facturado_en,
      lm.pagado_en,
      lm.referencia
    from movs_mes mm
    full outer join liqs_mes lm on lm.mes_inicio = mm.mes_inicio
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'mes_inicio', to_char(c.mes_inicio, 'YYYY-MM-DD'),
          'mes_fin', to_char((c.mes_inicio + interval '1 month')::date, 'YYYY-MM-DD'),
          'total_centavos', c.total_centavos,
          'cantidad_envios', c.cantidad_envios,
          'cantidad_movimientos', c.cantidad_movimientos,
          'estado', c.estado,
          'facturado_en', c.facturado_en,
          'pagado_en', c.pagado_en,
          'referencia', c.referencia,
          'es_mes_actual', (c.mes_inicio = v_mes_actual)
        )
        order by c.mes_inicio desc
      ),
      '[]'::jsonb
    )
  into v_meses
  from combinado c;

  select
    coalesce((item->>'total_centavos')::bigint, 0),
    coalesce((item->>'cantidad_envios')::integer, 0),
    coalesce(item->>'estado', 'pendiente')
  into v_actual_centavos, v_actual_envios, v_actual_estado
  from jsonb_array_elements(v_meses) item
  where item->>'mes_inicio' = to_char(v_mes_actual, 'YYYY-MM-DD')
  limit 1;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'mes_actual_inicio', to_char(v_mes_actual, 'YYYY-MM-DD'),
      'mes_actual_centavos', coalesce(v_actual_centavos, 0),
      'mes_actual_envios', coalesce(v_actual_envios, 0),
      'mes_actual_estado', coalesce(v_actual_estado, 'pendiente'),
      'meses', v_meses
    )
  );
end;
$$;

revoke all on function public.obtener_gasto_mensual_comercio() from public, anon;
grant execute on function public.obtener_gasto_mensual_comercio() to authenticated;

create or replace function public.obtener_ganancias_motociclista(
  p_limite_viajes integer default 50,
  p_offset_viajes integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_rol public.rol_usuario;
  v_limite integer := least(greatest(coalesce(p_limite_viajes, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset_viajes, 0), 0);
  v_hoy_ba date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_semana_actual_ba date := date_trunc('week', now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_hoy_centavos bigint := 0;
  v_semana_centavos bigint := 0;
  v_pendiente_centavos bigint := 0;
  v_transferido_centavos bigint := 0;
  v_por_dia jsonb := '[]'::jsonb;
  v_por_semana jsonb := '[]'::jsonb;
  v_viajes jsonb := '[]'::jsonb;
  v_total_viajes bigint := 0;
begin
  if v_uid is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTENTICADO', 'message', 'Tenés que ingresar para ver tus ganancias.')
    );
  end if;

  select rol into v_rol from public.perfiles where id = v_uid;
  if v_rol is distinct from 'motociclista' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'NO_AUTORIZADO', 'message', 'Solo los motociclistas pueden consultar sus ganancias.')
    );
  end if;

  with movs as (
    select
      m.id,
      m.envio_id,
      m.tipo,
      m.sentido,
      m.monto_centavos,
      case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end as signed_centavos,
      m.nota,
      m.creado_en,
      (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date as fecha_ba,
      date_trunc('week', m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date as semana_ba,
      (l.id is not null) as transferido,
      l.transferido_en
    from public.movimientos m
    left join public.liquidaciones l
      on l.perfil_id = v_uid
      and l.tipo = 'motociclista'
      and l.transferido_en is not null
      and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ l.periodo
    where m.perfil_id = v_uid
      and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
  )
  select
    coalesce(sum(signed_centavos) filter (where fecha_ba = v_hoy_ba), 0)::bigint,
    coalesce(sum(signed_centavos) filter (where semana_ba = v_semana_actual_ba), 0)::bigint,
    coalesce(sum(signed_centavos) filter (where not transferido), 0)::bigint,
    coalesce(sum(signed_centavos) filter (where transferido), 0)::bigint,
    (count(*) filter (where tipo <> 'ajuste'))::bigint
  into
    v_hoy_centavos,
    v_semana_centavos,
    v_pendiente_centavos,
    v_transferido_centavos,
    v_total_viajes
  from movs;

  with movs as (
    select
      m.id,
      m.envio_id,
      m.tipo,
      m.sentido,
      case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end as signed_centavos,
      (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date as fecha_ba,
      (l.id is not null) as transferido
    from public.movimientos m
    left join public.liquidaciones l
      on l.perfil_id = v_uid
      and l.tipo = 'motociclista'
      and l.transferido_en is not null
      and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ l.periodo
    where m.perfil_id = v_uid
      and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
  ),
  dias as (
    select
      fecha_ba,
      sum(signed_centavos)::bigint as total_centavos,
      coalesce(sum(signed_centavos) filter (where not transferido), 0)::bigint as pendiente_centavos,
      coalesce(sum(signed_centavos) filter (where transferido), 0)::bigint as transferido_centavos,
      count(*) filter (where tipo <> 'ajuste')::integer as cantidad_viajes
    from movs
    group by fecha_ba
    order by fecha_ba desc
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'fecha', to_char(d.fecha_ba, 'YYYY-MM-DD'),
        'total_centavos', d.total_centavos,
        'pendiente_centavos', d.pendiente_centavos,
        'transferido_centavos', d.transferido_centavos,
        'cantidad_viajes', d.cantidad_viajes
      )
      order by d.fecha_ba desc
    ),
    '[]'::jsonb
  )
  into v_por_dia
  from dias d;

  with movs as (
    select
      m.tipo,
      case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end as signed_centavos,
      date_trunc('week', m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date as semana_ba,
      (l.id is not null) as transferido
    from public.movimientos m
    left join public.liquidaciones l
      on l.perfil_id = v_uid
      and l.tipo = 'motociclista'
      and l.transferido_en is not null
      and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ l.periodo
    where m.perfil_id = v_uid
      and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
  ),
  semanas as (
    select
      semana_ba,
      sum(signed_centavos)::bigint as total_centavos,
      coalesce(sum(signed_centavos) filter (where not transferido), 0)::bigint as pendiente_centavos,
      coalesce(sum(signed_centavos) filter (where transferido), 0)::bigint as transferido_centavos,
      count(*) filter (where tipo <> 'ajuste')::integer as cantidad_viajes
    from movs
    group by semana_ba
    order by semana_ba desc
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'semana_inicio', to_char(s.semana_ba, 'YYYY-MM-DD'),
        'semana_fin', to_char((s.semana_ba + 6), 'YYYY-MM-DD'),
        'total_centavos', s.total_centavos,
        'pendiente_centavos', s.pendiente_centavos,
        'transferido_centavos', s.transferido_centavos,
        'cantidad_viajes', s.cantidad_viajes
      )
      order by s.semana_ba desc
    ),
    '[]'::jsonb
  )
  into v_por_semana
  from semanas s;

  with viajes_pag as (
    select
      m.id as movimiento_id,
      m.envio_id,
      m.tipo,
      m.sentido,
      m.monto_centavos,
      case when m.sentido = 'haber' then m.monto_centavos else -m.monto_centavos end as signed_centavos,
      m.nota,
      m.creado_en,
      (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date as fecha_ba,
      (l.id is not null) as transferido,
      l.transferido_en,
      e.estado as estado_envio,
      e.origen_direccion,
      e.destino_direccion,
      e.recargo_centavos,
      e.en_franja_critica
    from public.movimientos m
    left join public.envios e on e.id = m.envio_id
    left join public.liquidaciones l
      on l.perfil_id = v_uid
      and l.tipo = 'motociclista'
      and l.transferido_en is not null
      and (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <@ l.periodo
    where m.perfil_id = v_uid
      and m.tipo in ('ganancia_motociclista', 'cargo_cancelacion', 'ajuste')
    order by m.creado_en desc, m.id desc
    limit v_limite
    offset v_offset
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'movimiento_id', v.movimiento_id,
        'envio_id', v.envio_id,
        'tipo', v.tipo,
        'sentido', v.sentido,
        'monto_centavos', v.monto_centavos,
        'signed_centavos', v.signed_centavos,
        'nota', v.nota,
        'creado_en', v.creado_en,
        'fecha_ba', to_char(v.fecha_ba, 'YYYY-MM-DD'),
        'transferido', v.transferido,
        'transferido_en', v.transferido_en,
        'estado_envio', v.estado_envio,
        'origen_direccion', v.origen_direccion,
        'destino_direccion', v.destino_direccion,
        'recargo_centavos', v.recargo_centavos,
        'en_franja_critica', v.en_franja_critica
      )
      order by v.creado_en desc, v.movimiento_id desc
    ),
    '[]'::jsonb
  )
  into v_viajes
  from viajes_pag v;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'hoy_fecha_ba', to_char(v_hoy_ba, 'YYYY-MM-DD'),
      'semana_actual_inicio_ba', to_char(v_semana_actual_ba, 'YYYY-MM-DD'),
      'hoy_centavos', v_hoy_centavos,
      'semana_actual_centavos', v_semana_centavos,
      'pendiente_centavos', v_pendiente_centavos,
      'transferido_centavos', v_transferido_centavos,
      'por_dia', v_por_dia,
      'por_semana', v_por_semana,
      'total_viajes', v_total_viajes,
      'limite_viajes', v_limite,
      'offset_viajes', v_offset,
      'viajes', v_viajes
    )
  );
end;
$$;

revoke all on function public.obtener_ganancias_motociclista(integer, integer) from public, anon;
grant execute on function public.obtener_ganancias_motociclista(integer, integer) to authenticated;
