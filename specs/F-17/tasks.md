# F-17 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01..P-06 registradas y spec aprobada. | Todas | PR de spec aprobado. | Hecha 2026-12-20: spec aprobada por `@hemcaceres` (PR #76) |
| T-002 | Migración `0034`: tope, estado, saldo deudor con envíos en curso, `crear_envio` con tope y bloqueo, pagos de cuenta corriente, vencimientos y avisos programados, permisos. | AC-001..AC-006 | Pruebas técnicas en CI. | Pendiente |
| T-003 | Pedido del Comercio con aviso y pago por envío cuando corresponde. | AC-001, AC-002 | E2E `390×844` y capturas. | Pendiente |
| T-004 | «Gasto» e inicio del Comercio: saldo, tope y «Pagar mi cuenta» con Mercado Pago. | AC-003, AC-004 | E2E y captura. | Pendiente |
| T-005 | Panel de Admin: tope, pausa, reactivación, filtro y tope general en Configuración. | AC-006 | E2E `1280×800` y captura. | Pendiente |
| T-006 | CI `pr-checks` en verde. | AC-007 | Enlace al run. | Pendiente |
| T-007 | Migración en remoto, despliegue en Amplify y prueba en producción y sandbox de Mercado Pago (el agente maneja la app en el navegador de `@hemcaceres`). | AC-001..AC-006 | Capturas en `artifacts/` y `evidence.md`. | Pendiente |
| T-008 | Revisión independiente por otro agente, correcciones y confirmación. | AC-001..AC-007 | Dictamen en `evidence.md` y en el PR. | Pendiente |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003..T-005; T-003..T-006 condicionan T-007; T-007 condiciona T-008.
