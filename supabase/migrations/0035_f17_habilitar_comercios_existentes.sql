-- 0035_f17_habilitar_comercios_existentes.sql
-- REV-F17-P83-01: decisión de @hemcaceres (2026-12-22) de habilitar en la migración la cuenta corriente
-- de los Comercios que ya existían antes de F-17.
-- 0034 agrega cuenta_corriente_estado con default 'pausada_manual' (P-03, pensado para Comercios nuevos),
-- y eso también dejaba pausados a los existentes.
-- Sólo toca las filas presentes al aplicar esta migración y que nadie modificó todavía
-- (cuenta_corriente_actualizada_en nulo). Un Comercio que se dé de alta después sigue arrancando pausado,
-- y no se pisa una pausa que el Admin haya puesto desde el panel.

update public.comercios
set cuenta_corriente_estado = 'habilitada',
    cuenta_corriente_motivo = 'Habilitada por migración 0035: Comercio existente antes de F-17 (REV-F17-P83-01)',
    cuenta_corriente_actualizada_en = now()
where cuenta_corriente_estado = 'pausada_manual'
  and cuenta_corriente_actualizada_en is null;
