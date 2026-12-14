# F-14 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Migración `0030` con el prefijo `ME-` en `obtener_comprobante_envio` y prueba técnica del número. | AC-001 | Prueba en CI y consulta antes/después en `evidence.md`. | Hecha 2026-12-14: `0030_prefijo_comprobante.sql`, aserción en `tests/f07-liquidacion.test.ts` (OK), CI verde y aplicada en remoto (`ME-694091DC`) |
| T-002 | Causa del error `#418` en `/motociclista` reproducida con build de producción y corregida, con prueba que falle si vuelve a aparecer. | AC-002 | Reproducción y prueba en `evidence.md`. | Hecha localmente 2026-12-14: causa `navigator.onLine` leído en el render (Node 22 define `navigator`); `lib/conexion/use-navegador-sin-conexion.ts`; E2E F-03/F-04 fallan antes y pasan después |
| T-003 | `app/favicon.ico` generado del `icon.svg`. | AC-003 | Respuesta `200` en build local. | Hecha localmente 2026-12-14: `200` `image/x-icon` con `next start` |
| T-004 | Regresión: CI `pr-checks` en verde. | AC-004 | Enlace al run. | Hecha 2026-12-14: verde sobre `90bac1e` (PR #53) |
| T-005 | Migración aplicada en Supabase remoto y despliegue manual en Amplify confirmado por `@hemcaceres`. | AC-001..AC-003 | Consulta remota, `curl -I` y capturas `ac00x-*` en `artifacts/`. | Hecha 2026-12-14: `0030` en remoto, implementación 7 de Amplify, capturas de AC-001 y AC-003; la comprobación de AC-002 en producción pasa a `T-006` |
| T-006 | Revisión independiente `P-06` por otro agente, correcciones `P-07` y confirmación del resultado vigente. | AC-001..AC-004 | Dictamen en `evidence.md` y en el PR. | Hecha 2026-12-14: dictamen «Aprobado con observaciones» (`REV-F14-O01`..`O03`, ninguna bloquea); AC-002 comprobado en producción sin errores de consola |

Dependencias: la aprobación del contrato y la decisión del prefijo condicionan T-001. T-001..T-003 condicionan T-004; T-004 condiciona T-005; T-005 condiciona T-006.
