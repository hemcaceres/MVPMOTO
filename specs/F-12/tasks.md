# F-12 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md). Borrador: se ajusta con las respuestas a las preguntas abiertas.

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Migración `0023`: tabla `ciudades`, `ciudad_id` en `cotizaciones` y `envios`, Puerto Iguazú creada desde `config` y envíos existentes asignados; RPC de cotización y creación resolviendo la ciudad por el Origen. | AC-001, AC-002, AC-003, AC-004 | Pruebas de RPC locales (Docker) con datos sintéticos: mismo precio en Iguazú, ciudad de prueba, fuera de zona, Destino en otra ciudad, ciudad pausada. | Pendiente |
| T-002 | RPC y pantallas de Admin para listar, crear, editar y pausar ciudades, con auditoría y filtro por ciudad. | AC-002, AC-004 | E2E del panel con capturas en `artifacts/`. | Pendiente |
| T-003 | Textos y mapa sin «Puerto Iguazú» fijo; mensaje de fuera de zona con lista de ciudades; código de ciudad en el número de comprobante. | AC-003, AC-005, AC-008 | `grep` sin coincidencias fuera de datos, E2E de cotización y capturas 390×844. | Pendiente |
| T-004 | Ofertas limitadas a la ciudad del Motociclista (según P-5). | AC-006 | Prueba de RPC de ofertas con dos ciudades. | Pendiente |
| T-005 | Regresión: CI `pr-checks` en verde. | AC-007 | Enlace al run sobre el sha del PR. | Pendiente |
| T-006 | Despliegue: migración en Supabase remoto y redeploy en Amplify, guiado paso a paso con `@hemcaceres`. | AC-001..AC-006 | Prueba en `app.motoenvios.com.ar` con capturas. | Pendiente |
| T-007 | Revisión independiente `P-06` por otro agente y correcciones `P-07`. | AC-001..AC-007 | Dictamen en `evidence.md`. | Pendiente |
