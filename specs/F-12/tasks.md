# F-12 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Migración `0023`: tabla `ciudades`, `ciudad_id` en `cotizaciones` y `envios`, Puerto Iguazú creada desde `config` y envíos existentes asignados; RPC de cotización y creación resolviendo la ciudad por el Origen. | AC-001, AC-002, AC-003, AC-004 | Pruebas de RPC locales (Docker) con datos sintéticos: mismo precio en Iguazú, ciudad de prueba, fuera de zona, Destino en otra ciudad, ciudad pausada. | Hecha en local (2026-12-14), ver [evidence.md](evidence.md) |
| T-002 | RPC y pantallas de Admin para listar, crear, editar y pausar ciudades, con auditoría y filtro por ciudad. | AC-002, AC-004 | E2E del panel con capturas en `artifacts/`. | Hecha en local (2026-12-14), ver [evidence.md](evidence.md) |
| T-003 | Textos y mapa sin «Puerto Iguazú» fijo; mensaje de fuera de zona con lista de ciudades; código de ciudad en el número de comprobante. | AC-003, AC-005, AC-008 | `grep` sin coincidencias fuera de datos, E2E de cotización y capturas 390×844. | Hecha en local (2026-12-14), ver [evidence.md](evidence.md) |
| T-004 | Ofertas limitadas a la ciudad donde está el Motociclista. | AC-006 | Prueba de RPC de ofertas con dos ciudades. | Hecha en local (2026-12-14), ver [evidence.md](evidence.md) |
| T-005 | Regresión: CI `pr-checks` en verde. | AC-007 | Enlace al run sobre el sha del PR. | Hecha: CI `pr-checks` en verde en PR #58 (`b7d7c88`) y PR #60 (`3cef263`) |
| T-006 | Despliegue: migración en Supabase remoto y redeploy en Amplify, guiado paso a paso con `@hemcaceres`. | AC-001..AC-006 | Prueba en `app.motoenvios.com.ar` con capturas. | Hecha (2026-12-14), ver [evidence.md](evidence.md) |
| T-007 | Revisión independiente `P-06` por otro agente y correcciones `P-07`. | AC-001..AC-008 | Dictamen en `evidence.md`. | En curso: dictamen «Aprobado con observaciones» (2026-12-14); R-02 y R-03 cerrados; falta R-01 (decisión de `@hemcaceres`), ver [evidence.md](evidence.md) |
