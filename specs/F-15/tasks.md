# F-15 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | `integrations/google-maps` (Autocomplete New + Place Details Essentials con sesión, Routes `computeRoutes` Essentials, `live`/`stub`) y acciones de búsqueda y cotización con respaldo OpenRouteService. | AC-001, AC-003 | Unitarias `tests/f15-google-maps.test.ts` y `tests/err-f02-03-ors.test.ts` OK + E2E en `stub` OK (13/13); pendiente producción `AC-001`. | En verificación |
| T-002 | `mapa-envio` y editor de zonas con Google Maps detrás de las mismas props, respaldo Leaflet/OpenStreetMap y atribución. | AC-002, AC-003 | `typecheck`, `lint`, `build` y `npm run test:e2e` (13/13 en `stub`) OK; pendiente prueba en producción (`T-008`). | En verificación |
| T-003 | Migración: ajustes en `config`, uso mensual por servicio, columnas `place_id`, coordenadas y ruta que admiten `null` en Envíos terminados, función y tarea diaria de borrado; ajustes y uso del mes en el panel Admin. | AC-003..AC-005 | `supabase db reset` (`0032_f15_google_maps.sql`), `tests/f15-db.test.ts` (borrado >30d vs 29d, `place_id`, `obtener_envio_cliente` con coords `null`) y `npm run test:rls` OK en Supabase local; pendiente migración remota (`T-008`). | Comprobada local (pendiente remoto `T-008`) |
| T-004 | Contador mensual, cambio automático al llegar a 9.500 y aviso por mail (Brevo) y push (`F-06`) al Administrador. | AC-004 | Unitarias (`tests/f15-google-maps.test.ts`) + `tests/f15-db.test.ts` (contador atómico 9.500, `push_admin` único en `tareas_salientes`) OK; pendiente prueba en producción (`T-008`). | En verificación |
| T-005 | Origen fijo de Comercio y «Destinos recientes» con `place_id`: refresco de coordenadas al usarlos si tienen más de 30 días. | AC-001, AC-005 | Unitarias de refresco >30 días / `null` (`tests/f15-google-maps.test.ts`) y DB local OK; pendiente prueba en producción. | En verificación |
| T-006 | Regresión: CI `pr-checks` en verde. | AC-007 | Batería local equivalente completa en verde (`typecheck`, `lint`, `build`, `smoke-day0`, `f15-db`, `f02`..`f12`, `test:rls`, `test:e2e` 13/13); pendiente corrida en CI `pr-checks` al abrir PR. | En verificación |
| T-007 | Google Cloud con `@hemcaceres`: proyecto, facturación, APIs, claves restringidas y alerta de presupuesto; clave de Brevo para el aviso; guía en `docs/despliegue.md`. | AC-006 | Guía redactada en `docs/despliegue.md` y variables en `amplify.yml`; pendiente configuración en consola Google Cloud/Brevo y capturas sin claves en `artifacts/`. | En curso |
| T-008 | Migración en Supabase remoto, variables en Amplify y despliegue confirmado por `@hemcaceres`; encender «Usar Google Maps» y probar. | AC-001..AC-004 | Capturas `ac00x-*` en `artifacts/`. | Pendiente |
| T-009 | Revisión independiente `P-06` por otro agente, correcciones `P-07` y confirmación del resultado vigente. | AC-001..AC-007 | Dictamen `P-06` tramo código `APROBADA` + confirmación post-fix local (`0032` + `f15-db`) por `verifier` en `evidence.md`; pendiente confirmación final tras `T-006`..`T-008`. | En verificación |

Dependencias: la aprobación del contrato condiciona todo. T-001..T-005 condicionan T-006; T-006 y T-007 condicionan T-008; T-008 condiciona T-009.
