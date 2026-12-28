# F-20 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01..P-04, decisión de quién construye y spec aprobada. | Todas | PR de spec aprobado. | Hecha 2026-12-27: spec aprobada por `@hemcaceres` (PR #112); quién construye, sin confirmar |
| T-002 | Migración `0042`: tabla `calificaciones`, RPC para puntuar, RLS, promedio por motociclista, motivos, avisos al Admin y advertencias al motociclista. | AC-001..AC-004, AC-006, AC-007 | Pruebas técnicas `tests/f20-*.test.ts`. | Hecha 2026-12-28 (migración `0042`, `modules/calificaciones/*`, `lib/database.types.ts`, `tests/f20-calificaciones.test.ts` en verde 2x consecutivas sin reset y `rls`) |
| T-003 | Pantallas: puntuar (cliente), promedio del motociclista asignado, pantalla «Ranking» para todos los roles y su versión del Admin. | AC-001, AC-003..AC-005 | E2E `390×844` con capturas en `artifacts/`. | Hecha 2026-12-28 (UI por rol, fix Realtime `REV-F20-01`, `typecheck`/`lint`/`build` y E2E Playwright `1 passed` con 5 capturas en `specs/F-20/artifacts/`) |
| T-004 | CI `pr-checks` en verde. | AC-008 | Enlace al run. | Pendiente |
| T-005 | Migración en remoto, despliegue en Amplify y prueba en producción con `@hemcaceres`. | AC-001..AC-007 | `evidence.md`. | Pendiente |
| T-006 | Revisión independiente por otro agente. | AC-001..AC-008 | Dictamen en `evidence.md`. | Alcance local aprobado con observaciones 2026-12-28 (Ronda 2 `P-06` de `verifier`; `REV-F20-01..04` cerrados, `REV-F20-05/06` menores; cierre final sujeto a T-004/T-005) |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003; T-002..T-004 condicionan T-005; T-005 condiciona T-006.
