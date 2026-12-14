-- 0030_prefijo_comprobante.sql
-- F-14 T-001 (REV-F10-O05): el número de comprobante pasa de 'MM-' (marca
-- vieja motoMandado) a 'ME-' (motoEnvios, DEC-18). El número no se guarda: se
-- calcula al pedirlo, así que el cambio alcanza también a los comprobantes ya
-- emitidos. Copia de la versión vigente de obtener_comprobante_envio
-- (0022_admin_rpcs.sql) con un único cambio: el prefijo.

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

  if v_envio.tipo_cliente = 'comercio' then
    if v_envio.estado in ('entregado', 'no_entregado', 'cancelado')
      and exists (
        select 1 from public.movimientos m
        where m.envio_id = p_envio_id and m.tipo = 'cargo_cuenta_corriente'
      ) then
      v_habilitado := true;
      v_es_cancelacion := (v_envio.estado = 'cancelado');
    end if;
  elsif v_envio.tipo_cliente = 'particular' then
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
      'numero_comprobante', 'ME-' || upper(left(replace(v_envio.id::text, '-', ''), 8)),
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
