# F-16 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01..P-07 registradas en la spec y `DEC-26` aprobada. | Todas | PR de spec aprobado. | Hecha 2026-12-20: spec aprobada por `@hemcaceres` (PR #74) |
| T-002 | Migración `0033`: datos de cobro, historial de cambios, pagos (cortes) sin doble pago, RPCs de saldo, detalle, cerrar/confirmar/anular pago, conciliación y vista del Motociclista, con permisos. | AC-001..AC-006 | Corrida 2 (`3920f6c`): `db reset`, `f16-pagos-motociclistas.test.ts` (incluye exclusión de Comercio), `f07`/`f08`/`f13` y `test:rls` (`TRUNCATE ... CASCADE` dispara `ERRCODE_42501`) en verde. Ver [evidence.md](evidence.md). | Hecha (local) 2026-12-21 |
| T-003 | Pantalla de datos de cobro en `/motociclista/cuenta`. | AC-001 | Corrida 2 (`3920f6c`): E2E `390×844` OK y captura [ac001-datos-cobro-390.png](artifacts/ac001-datos-cobro-390.png) con etiquetas legibles en español (sin `snake_case`). | Hecha (local) 2026-12-21 |
| T-004 | «Pagos a motociclistas»: saldo sin pagar, detalle por día, conciliación, botón «Cerrar y pagar», número de operación, anulación y CSV en `/admin/liquidaciones`. | AC-002..AC-005 | Corrida 2 (`3920f6c`): E2E `1280×800` y `390×844` OK con capturas `ac002`/`ac003`/`ac004`; solo motociclistas en «Saldos sin pagar» (0 Comercios). | Hecha (local) 2026-12-21 |
| T-005 | Saldo sin pagar y pagos recibidos en `/motociclista/ganancias`, y aviso de pago por push/mail. | AC-006 | Corrida 2 (`3920f6c`): E2E `390×844` y captura [ac006-ganancias-moto-390.png](artifacts/ac006-ganancias-moto-390.png) con KPIs coherentes (`$ 1.200` / `$ 9.000`) y P-06 estricto OK. Push real pendiente en T-007. | Hecha (local; push prod en T-007) 2026-12-21 |
| T-006 | Guía «cómo pagar a los motociclistas» en `docs/` y CI `pr-checks` en verde. | AC-007 | Guía `docs/pagos-motociclistas.md` creada; local con `APP_ENV=local`: `test:rls`, `f07.spec.ts`, `f08.spec.ts` y `f16.spec.ts` en verde; CI `pr-checks` pendiente de push/PR. | En progreso (falta CI en PR) 2026-12-21 |
| T-007 | Migración en Supabase remoto, despliegue manual en Amplify y prueba en producción con datos de prueba (el agente maneja la app en el navegador de `@hemcaceres`). | AC-001..AC-006 | Capturas en `artifacts/` y `evidence.md`. | Pendiente |
| T-008 | Revisión independiente por otro agente, correcciones y confirmación. | AC-001..AC-007 | Dictamen `P-06` local sobre `aaacdb3`: `APROBADA (alcance local)` (`REV-F16-01..07` cerradas en [evidence.md](evidence.md) §8). Falta confirmación en PR y post-T-007. | En progreso (local APROBADA; falta post-T-007/PR) 2026-12-21 |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003..T-005; T-003..T-006 condicionan T-007; T-007 condiciona T-008.
