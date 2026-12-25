# F-19 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01 y P-02 registradas y spec aprobada. | Todas | PR de spec aprobado. | Hecha 2026-12-25: spec aprobada por `@hemcaceres` (PR #105) |
| T-002 | Migración `0040`: devolución y contracargo de envíos sueltos, cancelación si está «Buscando», avisos, tarea diaria. | AC-001..AC-004 | Pruebas técnicas `tests/f19-*.test.ts` + `f13`/`f16`/`f17`/`f18` en verde. | En curso 2026-12-25: código en PR de implementación; esperan CI |
| T-003 | Endpoint de revisión diaria, botón del Admin, textos del detalle del envío y de «Pagos recientes». | AC-001..AC-005 | Unitarias + E2E `390×844` con captura. | En curso 2026-12-25: E2E `tests/e2e/f19.spec.ts` en CI |
| T-004 | CI `pr-checks` en verde. | AC-006 | Enlace al run. | Pendiente |
| T-005 | Migración en remoto, despliegue en Amplify y prueba en sandbox con devolución desde el panel de Mercado Pago. | AC-004 | `evidence.md`. | Pendiente |
| T-006 | Revisión independiente por otro agente. | AC-001..AC-006 | Dictamen en `evidence.md`. | Pendiente |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003; T-002..T-004 condicionan T-005; T-005 condiciona T-006.
