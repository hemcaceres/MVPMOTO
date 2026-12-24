-- 0036_ocultar_precio_a_motociclista.sql
-- ERR-F16-04 (REV-F16-O01, decisión P-06 de F-16): el Motociclista ve sólo su parte.
-- Hasta acá, authenticated tenía SELECT por columna (0015) sobre el precio y la
-- comisión de public.envios, y la política envios_select_dueno_asignado_o_admin
-- deja leer la fila al Motociclista asignado en aceptado/retirado. Con su sesión,
-- la API (REST o Realtime) le devolvía precio_centavos y comision_centavos.
--
-- Se quita SELECT de esas columnas a authenticated. El Cliente las sigue viendo
-- por las RPCs SECURITY DEFINER (obtener_envio_cliente, historial, comprobante)
-- y por consultas del servidor que comprueban cliente_id antes de leer.
-- La ganancia del Motociclista (ganancia_motociclista_centavos) y el cargo de
-- cancelación siguen visibles. El «Plus» (recargo) se sigue mostrando al
-- Motociclista por sus RPCs, como hasta ahora.

revoke select (
  precio_base_centavos,
  recargo_centavos,
  precio_centavos,
  comision_centavos
) on table public.envios from authenticated;
