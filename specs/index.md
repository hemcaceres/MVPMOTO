# Catálogo de specs — motoMandado

Registrar cada feature nueva como Propuesta (proposed), incluso después del MVP. Usar IDs estables, prioridades y dependencias; preparar sólo el próximo contrato concreto y obtener aprobación antes de implementar. No crear carpetas vacías para todo el roadmap.

En colaboración, cada entrada identifica responsable y ubicación del trabajo si existe; consultar la [guía de coordinación](../.harness/collaboration.md).

| ID | Resultado esperado | Prioridad | Dependencias | Spec | Estado actual |
|---|---|---|---|---|---|
| F-01 | Base PWA, migración núcleo, pruebas locales con Docker (`postgis`, `pg_cron`, `pg_net`, Mailpit), auth email OTP, alta de cuentas (Comercio, Particular, Motociclista), primer Admin por seed y aislamiento RLS/Storage de DNI y CVU/CBU | P0 | Ninguna (`DEC-01`..`DEC-03`, `DEC-07`, `DEC-08`, `DEC-11` aprobadas) | [F-01](F-01/spec.md) | En verificación (remediación `ERR-F01-01` / Issue #11 p.2 + Issue #9 p.2 con dictamen interno `P-06` `APROBADA` de `verifier` en [evidence.md](F-01/evidence.md); PR #16 `fix/err-f01-01-permisos-default` en revisión de `@hemcaceres` según `DEC-13`) |
| F-02 | Cotización en mapa (Leaflet/OSM + OpenRouteService), validación de Zona de servicio (`ST_Covers`) y creación/confirmación de Envío para Comercio en ≤ 60 s con PIN | P0 | F-01 | [F-02](F-02/spec.md) | Verificada (aprobada 2026-11-28; dictámenes `APROBADA` de `verifier` y `verifier-f03-fix` tras `ERR-001`, más dictamen `APROBADA` de `verifier` y cierre de `VER-F05-04` de `@hemcaceres` el 2026-11-29 en `f182a9a` por `ERR-F02-02` en [evidence.md](F-02/evidence.md); mergeada en `main` en PR #2 `7dfc89f`; sin despliegue) |
| F-03 | Disponibilidad del Motociclista (`ubicaciones`), Ofertas cercanas con ampliación de radio cada 3 min y aceptación atómica con elegibilidad única | P0 | F-02 | [F-03](F-03/spec.md) | Verificada (aprobada 2026-11-28; dictámenes `APROBADA` de `verifier` y `verifier-f03-fix` tras `T-008`, más remediación Issue #12 `T-010` con dictámenes `APROBADA` de `verifier-issue12` y agente de `@hemcaceres` en PR #17 en [evidence.md](F-03/evidence.md); mergeada en `main` en PR #4 `b853571` y PR #17 `63fb508`; sin despliegue) |
| F-04 | Seguimiento en tiempo real (Realtime ≤ 15 s), retiro en Origen, entrega con validación de PIN (`envio_pines`), llamada `tel:` y flujo `No entregado` | P0 | F-03 | [F-04](F-04/spec.md) | Verificada (aprobada 2026-11-28 en PR #6 `3dc8072`; dictamen interno `P-06` `APROBADA` y re-revisión favorable de `@hemcaceres` en PR #8; mergeada en `main` en PR #8 `db51166`; riesgo conocido de `destinatario_telefono` en `aceptado` diferido a Issue #9 en [evidence.md](F-04/evidence.md); sin despliegue) |
| F-05 | Pago del Particular con Mercado Pago Checkout Pro (sandbox + webhook HMAC), expiración automática 10 min, cancelaciones (Cliente/Motociclista) y cola de reembolsos | P1 | F-04 | [F-05](F-05/spec.md) | Verificada (aprobada 2026-11-29 en PR #10 `dc1e1ba`; dictámenes `APROBADA` de `verifier` Ronda 2, `verifier-f05-fix` Ronda 2 y agente de `@hemcaceres` en PR #15 ronda 3 @ `29cef98` en [evidence.md](F-05/evidence.md); lista para merge en `main` en PR #15 con autorización de `@joseferchamorro`; sin despliegue) |
| F-06 | Outbox de efectos externos (`tareas_salientes`), despachador `/api/tareas/despachar` (`pg_net` + disparo inmediato), Web Push VAPID (sin exponer PIN) y sonido/vibración | P1 | F-03, F-05 | — | Propuesta |
| F-07 | Libro `movimientos` (`liquidar_envio` idempotente), historial de Envíos, comprobante no fiscal, gasto mensual de Comercio y ganancias día/semana de Motociclista | P1 | F-04, F-05 | — | Propuesta |
| F-08 | Panel de Administrador: configuración dinámica (`config` + Zona de servicio), monitoreo, `forzar_estado_admin`, revisión de DNI/suspensiones y gestión de liquidaciones/cuentas corrientes | P1 | F-07 | — | Propuesta |
| F-09 | Preparación de despliegue y servicios externos: Supabase Free remoto + humo `postgis`/`pg_cron`/`pg_net`, SMTP (Resend/Brevo), Vercel Hobby, OpenRouteService API real, Mercado Pago sandbox público y guía reproducible | P1 | F-01..F-08 (o tramo a desplegar) | — | Propuesta |

Estados: Propuesta (proposed), Discovery, Especificada, Aprobada, En implementación, En verificación, Verificada o Bloqueada. Verificada exige tareas comprobadas, todos los AC satisfechos, evidencia pertinente y revisión favorable de otro agente sobre el resultado vigente. No significa publicada.

## Trabajo activo y siguiente acción

- **Trabajo activo:** Remediación `P-05` sobre `F-01` (`ERR-F01-01` — Issue #11 p.2 + Issue #9 p.2) en PR #16 (`fix/err-f01-01-permisos-default -> main`), con dictamen interno `P-06` `APROBADA` de `verifier` en [F-01/evidence.md](F-01/evidence.md) y `main` integrado tras merge de PR #17 (`63fb508`, `Closes #12`).
- **Siguiente acción:** Esperar CI en verde y revisión/merge de `@hemcaceres` en PR #16 (`DEC-13`). Pendientes posteriores: Issue #9 p.1 (`destinatario_telefono`), `ERR-F02-03`, `ERR-F03-01` y `F-06`.

## Publicación

- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-01` y abrir PR hacia `main` (`feat/f-01-auth-base` -> `main`). Mergeada en `main` en PR #1 (`6871ca6`). Sin despliegue autorizado.
- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-02` y abrir PR hacia `main` (`feat/f-02-cotizacion-envio-comercio` -> `main`). Mergeada en `main` en PR #2 (`7dfc89f`). Sin despliegue autorizado.
- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-03` y abrir PR hacia `main` (`feat/f-03-disponibilidad-ofertas-aceptacion` -> `main`), actualizado con remediación `P-07` de hallazgos del PR #4. Mergeada en `main` en PR #4 (`b853571`). Sin despliegue autorizado.
- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-04` y abrir PR hacia `main` (`feat/f-04-seguimiento-retiro-entrega` -> `main`) en estado `En verificación` (`DEC-13`). Mergeada en `main` en PR #8 (`db51166`) tras revisión favorable de `@hemcaceres`. Sin despliegue autorizado.
- **2026-11-28:** Usuario autorizó en conversación crear rama `spec/f-05-pago-mp-expiracion-cancelaciones`, commit, push y abrir PR de spec de `F-05` hacia `main` (`DEC-13`). Mergeada en `main` en PR #10 (`dc1e1ba`) el 2026-11-29 con aprobaciones de `@hemcaceres` y `@joseferchamorro`. Sin despliegue autorizado.
- **2026-11-29:** Usuario autorizó en conversación realizar commit de `F-05`, push y abrir PR hacia `main` (`feat/f-05-pago-mp-expiracion-cancelaciones` -> `main`) en estado `En verificación` (`DEC-13`). Mergeada en `main` en PR #15 (`5d50ad9`). Sin despliegue autorizado.
- **2026-11-30:** Usuario autorizó en conversación crear rama `fix/err-f01-01-permisos-default`, commit, push y abrir PR #16 hacia `main` con la remediación `ERR-F01-01` (Issue #11 p.2 + Issue #9 p.2) en estado `En verificación` (`DEC-13`). Sin merge ni despliegue autorizados.
- **2026-11-30:** Usuario autorizó en conversación crear rama `fix/issue-12-tests-rls-e2e`, commit, push y abrir PR #17 hacia `main` con la remediación de Issue #12 (`Closes #12`). Mergeada en `main` en PR #17 (`63fb508`). Sin despliegue autorizado.

Este catálogo es la única fuente del estado global vigente. Cada tasks.md detalla trabajo y cada evidence.md conserva historia, errores, comprobaciones y revisiones.
