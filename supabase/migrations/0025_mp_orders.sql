-- 0025_mp_orders.sql
-- F-13 (DEC-23): cobro con la API de Orders de Mercado Pago.
-- - envios.mp_order_id: id de la Order creada al tocar «Pagar» (la última, si hubo varios intentos).
-- - pagos.mp_order_id: id de la Order a la que pertenece la transacción de pago (pagos.mp_payment_id).
--   Lo usa el despachador para reembolsar con POST /v1/orders/{id}/refund.
-- Las filas anteriores (preferencias) quedan con mp_order_id nulo; no se modifican.

alter table public.envios
  add column if not exists mp_order_id text;

alter table public.pagos
  add column if not exists mp_order_id text;

-- VER-F04-01: envios tiene SELECT por columna; toda columna nueva legible necesita su GRANT.
grant select (mp_order_id) on table public.envios to authenticated;

-- procesar_pago_mercadopago no cambia de firma: el webhook manda el id de la Order dentro de
-- p_payload_resumen (clave mp_order_id) y este trigger lo copia a la columna en el mismo INSERT/UPDATE,
-- así el reembolso que encola la misma función ya ve la Order.
create or replace function public._pagos_copiar_mp_order_id()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.mp_order_id is null
     and new.payload_resumen is not null
     and jsonb_typeof(new.payload_resumen) = 'object'
     and char_length(trim(coalesce(new.payload_resumen->>'mp_order_id', ''))) > 0 then
    new.mp_order_id := trim(new.payload_resumen->>'mp_order_id');
  end if;
  return new;
end;
$$;

revoke all on function public._pagos_copiar_mp_order_id() from public, anon, authenticated;

drop trigger if exists trg_pagos_copiar_mp_order_id on public.pagos;
create trigger trg_pagos_copiar_mp_order_id
  before insert or update of payload_resumen, mp_order_id on public.pagos
  for each row
  execute function public._pagos_copiar_mp_order_id();

create index if not exists idx_pagos_mp_order_id on public.pagos (mp_order_id) where mp_order_id is not null;
