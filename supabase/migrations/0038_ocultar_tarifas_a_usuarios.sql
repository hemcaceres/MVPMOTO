-- 0038_ocultar_tarifas_a_usuarios.sql
-- ERR-F16-04 / REV-ERR-F16-04-O01 (decisión de @hemcaceres, 2026-12-24: «Ocultarlas ahora»).
-- public.config y public.ciudades eran legibles completas por cualquier usuario con sesión,
-- incluidas la tarifa por km, el precio mínimo, el porcentaje de comisión, el recargo, el
-- cargo de cancelación y el costo estimado de Mercado Pago. Con eso, un Motociclista podía
-- deducir el precio del cliente y la comisión a partir de su ganancia y la distancia.
--
-- Se pasa a SELECT por columna para authenticated, sin esas columnas. La app no las lee
-- directo: el Cliente recibe el precio por cotizar_envio/crear_envio y el Admin usa sus RPCs
-- SECURITY DEFINER (admin_obtener_config, admin_listar_ciudades, …), que no cambian.
-- Nota para futuras migraciones: al tener SELECT por columna, cualquier ADD COLUMN sobre
-- public.config o public.ciudades necesita su GRANT SELECT (<col>) si debe ser legible.

revoke select on table public.config from authenticated;
grant select (
  id,
  franjas_criticas,
  radio_inicial_m,
  radio_paso_m,
  radio_paso_minutos,
  expiracion_buscando_minutos,
  expiracion_pendiente_pago_minutos,
  suspension_umbral_cancelaciones,
  suspension_ventana_dias,
  suspension_duracion_horas,
  max_intentos_pin,
  zona_servicio,
  actualizado_en,
  ubicacion_frescura_seg,
  usar_google_maps,
  respaldo_al_limite_gratis,
  cc_tope_general_centavos,
  cc_dia_vencimiento,
  cc_umbral_aviso_pct
) on table public.config to authenticated;

revoke select on table public.ciudades from authenticated;
grant select (
  id,
  codigo,
  nombre,
  provincia,
  zona_servicio,
  centro_lat,
  centro_lng,
  zoom,
  activa,
  franjas_criticas,
  creado_en,
  actualizado_en
) on table public.ciudades to authenticated;
