-- 0037_entregar_envio_sin_precio.sql
-- ERR-F16-04 / REV-ERR-F16-04-R01: entregar_envio (SECURITY DEFINER, la llama el
-- Motociclista) devolvía precio_centavos en su respuesta. Se redefine igual que en
-- 0020, sin ese campo: el Motociclista ve sólo su ganancia y el Plus.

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
      'en_franja_critica', v_envio.en_franja_critica,
      'origen_direccion', v_envio.origen_direccion,
      'destino_direccion', v_envio.destino_direccion,
      'descripcion_paquete', v_envio.descripcion_paquete
    )
  );
end;
$$;


revoke all on function public.entregar_envio(uuid, text) from public, anon;
grant execute on function public.entregar_envio(uuid, text) to authenticated;
