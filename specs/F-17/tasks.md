# F-17 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01..P-06 registradas y spec aprobada. | Todas | PR de spec aprobado. | Hecha 2026-12-20: spec aprobada por `@hemcaceres` (PR #76) |
| T-002 | Migración `0034`: tope, estado, saldo deudor con envíos en curso, `crear_envio` con tope y bloqueo, pagos de cuenta corriente, vencimientos y avisos programados, permisos. | AC-001..AC-006 | `npx supabase db reset`, `tests/f17-cuenta-corriente.test.ts` (8/8 OK, incluye `REV-F17-02`, `04`, `05`, `07`), `f16`/`f08`/`f07` OK y `npm run test:rls` OK. Ver [evidence.md](evidence.md). | Hecha (local) 2026-12-22 |
| T-003 | Pedido del Comercio con aviso y pago por envío cuando corresponde. | AC-001, AC-002 | `tests/e2e/f17.spec.ts` `390×844` OK; capturas [ac002-confirmar-pausada-390.png](artifacts/ac002-confirmar-pausada-390.png) y [ac002-pago-por-envio-390.png](artifacts/ac002-pago-por-envio-390.png). | Hecha (local) 2026-12-22 |
| T-004 | «Gasto» e inicio del Comercio: saldo, tope y «Pagar mi cuenta» con Mercado Pago. | AC-003, AC-004 | `tests/e2e/f17.spec.ts` `390×844` OK (`1 passed (6.8s)`, incluye retorno SSR directo `REV-F17-01` y UI `saldoAFavorCentavos` `REV-F17-05`); captura [ac003-pagar-cuenta-390.png](artifacts/ac003-pagar-cuenta-390.png). | Hecha (local; sandbox real en T-007) 2026-12-22 |
| T-005 | Panel de Admin: tope, pausa, reactivación, filtro y tope general en Configuración. | AC-006 | `tests/e2e/f17.spec.ts` `1280×800` OK (incluye `saldoAFavorCentavos` `REV-F17-05`); captura limpia [ac006-admin-cuentas-1280.png](artifacts/ac006-admin-cuentas-1280.png) (`REV-F17-06` cerrado). | Hecha (local) 2026-12-22 |
| T-006 | CI `pr-checks` en verde. | AC-007 | Step F-17 agregado en `.github/workflows/pr-checks.yml`; pruebas locales en verde (excepto `f09-bundle-secrets` y `f10-marca` por ENOENT Windows). Falta push/PR. | En progreso (falta CI en PR) 2026-12-22 |
| T-007 | Migración en remoto, despliegue en Amplify y prueba en producción y sandbox de Mercado Pago (el agente maneja la app en el navegador de `@hemcaceres`). | AC-001..AC-006 | Capturas en `artifacts/` y `evidence.md`. | Pendiente |
| T-008 | Revisión independiente por otro agente, correcciones y confirmación. | AC-001..AC-007 | Dictamen `P-06` Ronda 3 (`APROBADA (alcance local)`, `REV-F17-01`..`07` cerrados) en [evidence.md](evidence.md); pendiente revisión en PR por `@hemcaceres` y confirmación post-`T-007`. | En progreso (alcance local aprobado; falta PR y T-007) 2026-12-22 |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003..T-005; T-003..T-006 condicionan T-007; T-007 condiciona T-008.
