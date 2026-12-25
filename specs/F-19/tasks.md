# F-19 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01 y P-02 registradas y spec aprobada. | Todas | PR de spec aprobado. | Hecha 2026-12-25: spec aprobada por `@hemcaceres` (PR #105) |
| T-002 | Migración `0040`: devolución y contracargo de envíos sueltos, cancelación si está «Buscando», avisos, tarea diaria. | AC-001..AC-004 | Pruebas técnicas `tests/f19-*.test.ts` + `f13`/`f16`/`f17`/`f18` en verde. | Hecha 2026-12-25: CI verde en PR #106 |
| T-003 | Endpoint de revisión diaria, botón del Admin, textos del detalle del envío y de «Pagos recientes». | AC-001..AC-005 | Unitarias + E2E `390×844` con captura. | Hecha 2026-12-25: E2E `tests/e2e/f19.spec.ts` verde en CI; captura [ac005-pagos-recientes-390.png](artifacts/ac005-pagos-recientes-390.png) |
| T-004 | CI `pr-checks` en verde. | AC-006 | Enlace al run. | Hecha 2026-12-25: PR #106 `341b441` en verde |
| T-005 | Migración en remoto, despliegue en Amplify y prueba en sandbox con devolución desde el panel de Mercado Pago. | AC-004 | `evidence.md`. | Hecha 2026-12-25: migración en remoto, Amplify impl. 27, revisión diaria real (7 pagos, 0 errores) y prueba simulada revertida; aviso real pendiente de la cuenta definitiva |
| T-006 | Revisión independiente por otro agente. | AC-001..AC-006 | Dictamen en `evidence.md`. | Hecha 2026-12-25: «Aprobado» (PR #108) |
| T-007 | Corregir `REV-F19-O01`: un reembolso de la app descuenta lo que Mercado Pago ya devolvió por fuera (migración `0041`). | AC-002, AC-003 | Prueba técnica + CI + remoto. | Hecha 2026-12-25: PR #110 en verde y fusionado, `0041` en remoto, Amplify implementación 28 |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003; T-002..T-004 condicionan T-005; T-005 condiciona T-006.
