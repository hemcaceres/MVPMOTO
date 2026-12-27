# F-20 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Respuestas de `@hemcaceres` a P-01..P-04, decisión de quién construye y spec aprobada. | Todas | PR de spec aprobado. | En curso: P-01..P-04 respondidas el 2026-12-27; faltan la aprobación y quién construye (probablemente el equipo de Fernando, sin confirmar) |
| T-002 | Migración `0042`: tabla `calificaciones`, RPC para puntuar, RLS, promedio por motociclista, motivos, avisos al Admin y advertencias al motociclista. | AC-001..AC-004, AC-006, AC-007 | Pruebas técnicas `tests/f20-*.test.ts`. | Pendiente |
| T-003 | Pantallas: puntuar (cliente), promedio del motociclista asignado, pantalla «Ranking» para todos los roles y su versión del Admin. | AC-001, AC-003..AC-005 | E2E `390×844` con capturas en `artifacts/`. | Pendiente |
| T-004 | CI `pr-checks` en verde. | AC-008 | Enlace al run. | Pendiente |
| T-005 | Migración en remoto, despliegue en Amplify y prueba en producción con `@hemcaceres`. | AC-001..AC-007 | `evidence.md`. | Pendiente |
| T-006 | Revisión independiente por otro agente. | AC-001..AC-008 | Dictamen en `evidence.md`. | Pendiente |

Dependencias: T-001 condiciona todo; T-002 condiciona T-003; T-002..T-004 condicionan T-005; T-005 condiciona T-006.
