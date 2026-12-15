# F-15 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | `integrations/google-maps` (Autocomplete New + Place Details Essentials con sesión, Routes `computeRoutes` Essentials, `live`/`stub`) y acciones de búsqueda y cotización con respaldo OpenRouteService. | AC-001, AC-003 | Pruebas técnicas con respuestas simuladas. | Pendiente |
| T-002 | `mapa-envio` y editor de zonas con Google Maps detrás de las mismas props, respaldo Leaflet/OpenStreetMap y atribución. | AC-002, AC-003 | E2E existentes en `stub` y prueba en producción. | Pendiente |
| T-003 | Migración: ajustes en `config`, uso mensual por servicio, columnas `place_id`, coordenadas y ruta que admiten `null` en Envíos terminados, función y tarea diaria de borrado; ajustes y uso del mes en el panel Admin. | AC-003..AC-005 | Prueba técnica automática en Supabase local con datos sintéticos. | Pendiente |
| T-004 | Contador mensual, cambio automático al llegar a 9.500 y aviso por mail (Brevo) y push (`F-06`) al Administrador. | AC-004 | Prueba técnica con el contador forzado. | Pendiente |
| T-005 | Origen fijo de Comercio y «Destinos recientes» con `place_id`: refresco de coordenadas al usarlos si tienen más de 30 días. | AC-001, AC-005 | Prueba técnica. | Pendiente |
| T-006 | Regresión: CI `pr-checks` en verde. | AC-007 | Enlace al run. | Pendiente |
| T-007 | Google Cloud con `@hemcaceres`: proyecto, facturación, APIs, claves restringidas y alerta de presupuesto; clave de Brevo para el aviso; guía en `docs/despliegue.md`. | AC-006 | Capturas sin claves en `artifacts/`. | Pendiente |
| T-008 | Migración en Supabase remoto, variables en Amplify y despliegue confirmado por `@hemcaceres`; encender «Usar Google Maps» y probar. | AC-001..AC-004 | Capturas `ac00x-*` en `artifacts/`. | Pendiente |
| T-009 | Revisión independiente `P-06` por otro agente, correcciones `P-07` y confirmación del resultado vigente. | AC-001..AC-007 | Dictamen en `evidence.md`. | Pendiente |

Dependencias: la aprobación del contrato condiciona todo. T-001..T-005 condicionan T-006; T-006 y T-007 condicionan T-008; T-008 condiciona T-009.
