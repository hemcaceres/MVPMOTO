# F-14 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Migración `0030` con el prefijo decidido en las dos funciones de comprobante y prueba técnica del número. | AC-001 | Prueba en CI y consulta antes/después en `evidence.md`. | Pendiente |
| T-002 | Causa del error `#418` en `/motociclista` reproducida con build de producción y corregida, con prueba que falle si vuelve a aparecer. | AC-002 | Reproducción y prueba en `evidence.md`. | Pendiente |
| T-003 | `app/favicon.ico` generado del `icon.svg`. | AC-003 | Respuesta `200` en build local. | Pendiente |
| T-004 | Regresión: CI `pr-checks` en verde. | AC-004 | Enlace al run. | Pendiente |
| T-005 | Migración aplicada en Supabase remoto y despliegue manual en Amplify confirmado por `@hemcaceres`. | AC-001..AC-003 | Consulta remota, `curl -I` y capturas `ac00x-*` en `artifacts/`. | Pendiente |
| T-006 | Revisión independiente `P-06` por otro agente, correcciones `P-07` y confirmación del resultado vigente. | AC-001..AC-004 | Dictamen en `evidence.md` y en el PR. | Pendiente |

Dependencias: la aprobación del contrato y la decisión del prefijo condicionan T-001. T-001..T-003 condicionan T-004; T-004 condiciona T-005; T-005 condiciona T-006.
