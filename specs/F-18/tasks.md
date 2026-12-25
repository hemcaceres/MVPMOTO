# F-18 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01..P-03 registradas y spec aprobada. | Todas | PR de spec aprobado. | Hecha 2026-12-25: spec aprobada por `@hemcaceres` (PR #99) |
| T-002 | Migración `0039`: asientos de devolución y contracargo, total devuelto, webhook que no descarta devoluciones, tope de «Pagar mi cuenta». | AC-001..AC-004 | Pruebas técnicas nuevas en `tests/f18-*.test.ts` + `f17`/`f16` en verde. | Hecha 2026-12-25: CI verde en PR #100 |
| T-003 | Lectura de devoluciones y contracargos de la Order, avisos al Admin y al Comercio, textos en «Gasto» y panel. | AC-001..AC-004 | Pruebas unitarias + E2E `390×844` con captura. | Hecha 2026-12-25: unitarias y E2E `tests/e2e/f18.spec.ts` verdes en CI |
| T-004 | CI `pr-checks` en verde. | AC-005 | Enlace al run. | Hecha 2026-12-25: PR #100 `225aefd` en verde |
| T-005 | Migración en remoto, despliegue en Amplify y prueba en sandbox con devolución desde el panel de Mercado Pago. | AC-001, AC-004 | `evidence.md`. | Hecha 2026-12-25: migración en remoto, Amplify impl. 25 y prueba con aviso simulado en producción, sin dejar rastros (en el modo de prueba Mercado Pago no avisa las devoluciones) |
| T-006 | Revisión independiente por otro agente. | AC-001..AC-005 | Dictamen en `evidence.md`. | Hecha 2026-12-25: «Aprobado» (PR #102); R01 aceptado por Eric, R02 y O01 resueltos en PR #103 |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003; T-002..T-004 condicionan T-005; T-005 condiciona T-006.
