-- 0015_issue_9_envios_destinatario_telefono.sql
-- Issue #9 p.1 (F-04 / DEC-07):
-- Revoca SELECT completo sobre public.envios para public, anon y authenticated,
-- otorgando SELECT por columna a authenticated excluyendo destinatario_telefono.
-- Así se impide lectura directa (SELECT * / SELECT destinatario_telefono) y su
-- exposición en payloads Realtime para el motociclista en aceptado; las RPCs
-- SECURITY DEFINER siguen devolviendo destinatario_telefono según estado.
-- Nota para futuras migraciones (VER-F04-01): al tener SELECT por columna,
-- cualquier ADD COLUMN sobre public.envios requiere agregar GRANT SELECT (<col>)
-- TO authenticated si debe ser legible por clientes (verificado en tests/rls.test.ts).

revoke select on table public.envios from public, anon, authenticated;

grant select (
  id,
  cliente_id,
  tipo_cliente,
  motociclista_id,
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
  precio_base_centavos,
  recargo_centavos,
  precio_centavos,
  comision_centavos,
  ganancia_motociclista_centavos,
  cargo_cancelacion_centavos,
  en_franja_critica,
  buscando_desde,
  aceptado_en,
  retirado_en,
  finalizado_en,
  creado_en,
  actualizado_en,
  mp_preference_id
) on table public.envios to authenticated;
