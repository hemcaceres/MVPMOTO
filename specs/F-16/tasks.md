# F-16 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01..P-07 registradas en la spec y `DEC-26` aprobada. | Todas | PR de spec aprobado. | Respuestas registradas 2026-12-20; falta aprobación del PR #74 |
| T-002 | Migración `0033`: datos de cobro, historial de cambios, pagos (cortes) sin doble pago, RPCs de saldo, detalle, cerrar/confirmar/anular pago, conciliación y vista del Motociclista, con permisos. | AC-001..AC-006 | Pruebas técnicas en CI con datos representativos. | Pendiente |
| T-003 | Pantalla de datos de cobro en `/motociclista/cuenta`. | AC-001 | E2E `390×844` y captura. | Pendiente |
| T-004 | «Pagos a motociclistas»: saldo sin pagar, detalle por día, conciliación, botón «Cerrar y pagar», número de operación, anulación y CSV en `/admin/liquidaciones`. | AC-002..AC-005 | E2E `1280×800` y `390×844`, capturas. | Pendiente |
| T-005 | Saldo sin pagar y pagos recibidos en `/motociclista/ganancias`, y aviso de pago por push/mail. | AC-006 | E2E y captura; push en producción. | Pendiente |
| T-006 | Guía «cómo pagar a los motociclistas» en `docs/` y CI `pr-checks` en verde. | AC-007 | Enlace al run. | Pendiente |
| T-007 | Migración en Supabase remoto, despliegue manual en Amplify y prueba en producción con datos de prueba (el agente maneja la app en el navegador de `@hemcaceres`). | AC-001..AC-006 | Capturas en `artifacts/` y `evidence.md`. | Pendiente |
| T-008 | Revisión independiente por otro agente, correcciones y confirmación. | AC-001..AC-007 | Dictamen en `evidence.md` y en el PR. | Pendiente |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003..T-005; T-003..T-006 condicionan T-007; T-007 condiciona T-008.
