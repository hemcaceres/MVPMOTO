# F-18 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01..P-03 registradas y spec aprobada. | Todas | PR de spec aprobado. | Hecha 2026-12-25: spec aprobada por `@hemcaceres` (PR #99) |
| T-002 | Migración `0039`: asientos de devolución y contracargo, total devuelto, webhook que no descarta devoluciones, tope de «Pagar mi cuenta». | AC-001..AC-004 | Pruebas técnicas nuevas en `tests/f18-*.test.ts` + `f17`/`f16` en verde. | En progreso 2026-12-25: migración `0039` y prueba SQL local OK; falta CI |
| T-003 | Lectura de devoluciones y contracargos de la Order, avisos al Admin y al Comercio, textos en «Gasto» y panel. | AC-001..AC-004 | Pruebas unitarias + E2E `390×844` con captura. | En progreso 2026-12-25: código listo, unitarias OK; E2E en CI |
| T-004 | CI `pr-checks` en verde. | AC-005 | Enlace al run. | Pendiente |
| T-005 | Migración en remoto, despliegue en Amplify y prueba en sandbox con devolución desde el panel de Mercado Pago. | AC-001, AC-004 | Capturas en `artifacts/` y `evidence.md`. | Pendiente |
| T-006 | Revisión independiente por otro agente. | AC-001..AC-005 | Dictamen en `evidence.md`. | Pendiente |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003; T-002..T-004 condicionan T-005; T-005 condiciona T-006.
