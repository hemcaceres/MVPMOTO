# F-21 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01..P-05 registradas y spec aprobada. | Todas | PR de spec aprobado. | Hecha 2026-12-27: spec aprobada por `@hemcaceres` (PR #113) |
| T-002 | Migración `0043`: oferta sin datos del viaje, push sin distancia, envío activo sin ganancia, lecturas directas bloqueadas, motivo obligatorio al soltar. | AC-002, AC-003, AC-005 | Pruebas técnicas `tests/f21-ofertas-ciegas.test.ts` + `f03`/`f04`/`f05`/`f06`/`f12`/`rls`/`f16` en verde (commit `a5cfd30` + `f06-outbox` re-verificado tras merge `274eab2`). | Hecha (alcance local) |
| T-003 | Pantallas del motociclista (oferta a ciegas, envío activo sin ganancia, aviso y motivos al soltar) y texto de la landing. | AC-001, AC-003..AC-006 | `typecheck`, `lint`, `build`, `tests/e2e/f21.spec.ts` (390×844) + `f03`/`f04` en verde; 4 capturas en `artifacts/`; texto local de `landing/src/index.html` verificado. Pendiente captura publicada en `https://motoenvios.com.ar` (AC-006). | Hecha (alcance local; AC-006 publicada pendiente) |
| T-004 | CI `pr-checks` en verde. | AC-007 | Run `52336541286` en verde sobre `4c4feb5` (pendiente re-run tras `REV-F21-R01`). | En curso |
| T-005 | Migración en remoto, despliegue en Amplify, umbral de suspensión en 2 desde el panel y prueba en producción. Orden requerido (`REV-F21-R02`): prod está en `0041`, aplicar `0042` (F-20) y luego `0043` (F-21) en ese orden en la misma ventana que el despliegue de Amplify (con código nuevo y DB vieja la API sigue filtrando; con DB nueva y código viejo la hoja de Oferta queda con campos vacíos). | AC-001, AC-003..AC-006 | `evidence.md`. | Pendiente |
| T-006 | Revisión independiente por otro agente. | AC-001..AC-007 | Revisión PR #116 (`@hemcaceres`, `Aprobado con observaciones` sobre `4c4feb5`); pendiente re-revisión de `REV-F21-R01`/`R02`. | En curso |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003; T-002..T-004 condicionan T-005; T-005 condiciona T-006.
