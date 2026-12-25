-- REV-F19-O01: si Mercado Pago ya devolvió una parte del pago por fuera de la app
-- (o hubo un contracargo), un reembolso nuevo de la app pide solo lo que falta.
--
-- Antes, al cancelar un envío con una devolución parcial previa, la app pedía
-- devolver el total (o el total menos el cargo). Mercado Pago lo rechaza porque
-- supera lo que queda del pago, y el reembolso quedaba fallido.
--
-- Un trigger BEFORE INSERT en public.reembolsos ajusta el monto en todos los
-- caminos que crean reembolsos (cancelación en «Buscando» o «Aceptado»,
-- expiración, pago tardío/duplicado/divergente y el Admin):
--   monto nuevo = monto pedido - devuelto por fuera,
--   con tope en lo que queda del pago (cobrado - devuelto por fuera - otros
--   reembolsos de la app pendientes, en proceso o aprobados).
-- Con contracargo no queda nada para devolver.
-- Si no queda nada: en los caminos automáticos el reembolso no se crea (la
-- cancelación sigue); si lo pide el Admin, se le explica con un error.

create or replace function public._ajustar_reembolso_por_devolucion_externa()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago record;
  v_otros bigint;
  v_disponible bigint;
  v_nuevo bigint;
begin
  select monto_centavos, monto_devuelto_externo_centavos, contracargo_en
  into v_pago
  from public.pagos
  where id = new.pago_id
  for update;

  if not found
     or (coalesce(v_pago.monto_devuelto_externo_centavos, 0) = 0 and v_pago.contracargo_en is null) then
    return new;
  end if;

  if v_pago.contracargo_en is not null then
    v_nuevo := 0;
  else
    select coalesce(sum(r.monto_centavos), 0)
    into v_otros
    from public.reembolsos r
    where r.pago_id = new.pago_id
      and r.estado in ('pendiente', 'procesando', 'aprobado');

    v_disponible := v_pago.monto_centavos - v_pago.monto_devuelto_externo_centavos - v_otros;
    v_nuevo := least(new.monto_centavos - v_pago.monto_devuelto_externo_centavos, v_disponible);
  end if;

  if v_nuevo <= 0 then
    if new.motivo = 'admin' then
      raise exception 'Mercado Pago ya devolvió este pago por fuera de la app y no queda nada para devolver. Cancelá el envío sin reembolso.'
        using errcode = 'P0001';
    end if;
    return null;
  end if;

  new.monto_centavos := v_nuevo;
  return new;
end;
$$;

revoke execute on function public._ajustar_reembolso_por_devolucion_externa() from public, anon, authenticated;

drop trigger if exists trg_reembolsos_descuenta_devolucion_externa on public.reembolsos;
create trigger trg_reembolsos_descuenta_devolucion_externa
  before insert on public.reembolsos
  for each row
  execute function public._ajustar_reembolso_por_devolucion_externa();
