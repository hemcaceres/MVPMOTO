# F-15 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | `integrations/google-maps` (Autocomplete New + Place Details Essentials con sesión, `live`/`stub`) y acción de búsqueda con caída a OpenRouteService. | AC-001, AC-003 | Pruebas técnicas con respuestas simuladas. | Pendiente |
| T-002 | `mapa-envio` con implementación Google detrás de las mismas props y elección por interruptor/clave; atribución. | AC-002, AC-003 | E2E existentes en `stub` y prueba en producción. | Pendiente |
| T-003 | Migración: `config.usar_google_maps`, columnas `place_id`, coordenadas que admiten `null` en Envíos terminados, función y tarea diaria de borrado; interruptor en el panel Admin. | AC-003, AC-004 | Prueba técnica en Supabase local con datos sintéticos. | Pendiente |
| T-004 | Origen fijo de Comercio y «Destinos recientes» con `place_id`: refresco de coordenadas al usarlos si tienen más de 30 días. | AC-001, AC-004 | Prueba técnica. | Pendiente |
| T-005 | Regresión: CI `pr-checks` en verde. | AC-006 | Enlace al run. | Pendiente |
| T-006 | Google Cloud con `@hemcaceres`: proyecto, facturación, APIs, claves restringidas, topes diarios y alerta; guía en `docs/despliegue.md`. | AC-005 | Capturas sin claves en `artifacts/`. | Pendiente |
| T-007 | Migración en Supabase remoto, variables en Amplify y despliegue confirmado por `@hemcaceres`; encender el interruptor y probar. | AC-001..AC-003 | Capturas `ac00x-*` en `artifacts/`. | Pendiente |
| T-008 | Revisión independiente `P-06` por otro agente, correcciones `P-07` y confirmación del resultado vigente. | AC-001..AC-006 | Dictamen en `evidence.md`. | Pendiente |

Dependencias: la aprobación del contrato condiciona todo. T-001..T-004 condicionan T-005; T-005 y T-006 condicionan T-007; T-007 condiciona T-008.
