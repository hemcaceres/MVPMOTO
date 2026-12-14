# F-14 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-14`. El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Relevó `REV-F10-O05`..`O07`: el número de comprobante se calcula en `obtener_comprobante_envio` (`0020`) y su versión de Admin (`0022`) con `'MM-' \|\| 8 caracteres del id` y no se guarda; `/motociclista` usa `Date.now()`, `navigator.onLine` y la hora actual en el primer dibujo; no existe `favicon.ico`. Redactó [spec.md](spec.md) (`AC-001`..`AC-004`) y [tasks.md](tasks.md) (`T-001`..`T-006`). Sin código, migración ni despliegue. |
| 2026-12-14 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` eligió el prefijo `ME-` hasta que la app sea multi ciudad; el código de ciudad en el número queda para `F-12` (acordado con su hilo). Registrado en «Preguntas resueltas» 1. |
| 2026-12-14 | Aprobación | Owner | `@hemcaceres` | Aprobó el contrato en conversación y pidió a su agente mergear el PR #50 de spec. Sin implementación ni despliegue. |
