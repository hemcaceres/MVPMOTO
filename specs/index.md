# Catálogo de specs — motoMandado

Registrar cada feature nueva como Propuesta (proposed), incluso después del MVP. Usar IDs estables, prioridades y dependencias; preparar sólo el próximo contrato concreto y obtener aprobación antes de implementar. No crear carpetas vacías para todo el roadmap.

En colaboración, cada entrada identifica responsable y ubicación del trabajo si existe; consultar la [guía de coordinación](../.harness/collaboration.md).

| ID | Resultado esperado | Prioridad | Dependencias | Spec | Estado actual |
|---|---|---|---|---|---|
| F-01 | Base PWA, migración núcleo, pruebas locales con Docker (`postgis`, `pg_cron`, `pg_net`, Mailpit), auth email OTP, alta de cuentas (Comercio, Particular, Motociclista), primer Admin por seed y aislamiento RLS/Storage de DNI y CVU/CBU | P0 | Ninguna (`DEC-01`..`DEC-03`, `DEC-07`, `DEC-08`, `DEC-11` aprobadas) | [F-01](F-01/spec.md) | Verificada (aprobada 2026-11-28; dictamen `APROBADA` de `verifier` en [evidence.md](F-01/evidence.md); mergeada en `main` en PR #1 `6871ca6`; sin despliegue) |
| F-02 | Cotización en mapa (Leaflet/OSM + OpenRouteService), validación de Zona de servicio (`ST_Covers`) y creación/confirmación de Envío para Comercio en ≤ 60 s con PIN | P0 | F-01 | [F-02](F-02/spec.md) | Verificada (aprobada 2026-11-28; dictámenes `APROBADA` de `verifier` y `verifier-f03-fix` tras `ERR-001`, más dictamen `APROBADA` de `verifier` el 2026-11-29 por remediación `ERR-F02-02` en [evidence.md](F-02/evidence.md); mergeada en `main` en PR #2 `7dfc89f`; fix `ERR-F02-02` pendiente de push/re-revisión en PR #15; sin despliegue) |
| F-03 | Disponibilidad del Motociclista (`ubicaciones`), Ofertas cercanas con ampliación de radio cada 3 min y aceptación atómica con elegibilidad única | P0 | F-02 | [F-03](F-03/spec.md) | Verificada (aprobada 2026-11-28; dictámenes `APROBADA` de `verifier` y `verifier-f03-fix` tras remediación `T-008` en [evidence.md](F-03/evidence.md); mergeada en `main` en PR #4 `b853571`; sin despliegue) |
| F-04 | Seguimiento en tiempo real (Realtime ≤ 15 s), retiro en Origen, entrega con validación de PIN (`envio_pines`), llamada `tel:` y flujo `No entregado` | P0 | F-03 | [F-04](F-04/spec.md) | Verificada (aprobada 2026-11-28 en PR #6 `3dc8072`; dictamen interno `P-06` `APROBADA` y re-revisión favorable de `@hemcaceres` en PR #8; mergeada en `main` en PR #8 `db51166`; riesgo conocido de `destinatario_telefono` en `aceptado` diferido a Issue #9 en [evidence.md](F-04/evidence.md); sin despliegue) |
| F-05 | Pago del Particular con Mercado Pago Checkout Pro (sandbox + webhook HMAC), expiración automática 10 min, cancelaciones (Cliente/Motociclista) y cola de reembolsos | P1 | F-04 | [F-05](F-05/spec.md) | En verificación (implementada sobre `feat/f-05-pago-mp-expiracion-cancelaciones`; dictamen interno `P-06` `APROBADA` de `verifier` Ronda 2 en [evidence.md](F-05/evidence.md); pendiente PR y revisión/merge de `@hemcaceres` hacia `main` bajo `DEC-13`) |
| F-06 | Outbox de efectos externos (`tareas_salientes`), despachador `/api/tareas/despachar` (`pg_net` + disparo inmediato), Web Push VAPID (sin exponer PIN) y sonido/vibración | P1 | F-03, F-05 | — | Propuesta |
| F-07 | Libro `movimientos` (`liquidar_envio` idempotente), historial de Envíos, comprobante no fiscal, gasto mensual de Comercio y ganancias día/semana de Motociclista | P1 | F-04, F-05 | — | Propuesta |
| F-08 | Panel de Administrador: configuración dinámica (`config` + Zona de servicio), monitoreo, `forzar_estado_admin`, revisión de DNI/suspensiones y gestión de liquidaciones/cuentas corrientes | P1 | F-07 | — | Propuesta |
| F-09 | Preparación de despliegue y servicios externos: Supabase Free remoto + humo `postgis`/`pg_cron`/`pg_net`, SMTP (Resend/Brevo), Vercel Hobby, OpenRouteService API real, Mercado Pago sandbox público y guía reproducible | P1 | F-01..F-08 (o tramo a desplegar) | — | Propuesta |

Estados: Propuesta (proposed), Discovery, Especificada, Aprobada, En implementación, En verificación, Verificada o Bloqueada. Verificada exige tareas comprobadas, todos los AC satisfechos, evidencia pertinente y revisión favorable de otro agente sobre el resultado vigente. No significa publicada.

## Trabajo activo y siguiente acción

- **Trabajo activo:** `ERR-F02-02` remediado y verificado localmente (`F-02` recuperó `Verificada` tras dictamen `APROBADA` de `verifier` en [F-02/evidence.md](F-02/evidence.md); pendiente commit/push autorizado del usuario sobre `feat/f-05-pago-mp-expiracion-cancelaciones` para cerrar el hallazgo bloqueante 1 de PR #15) y `F-05` en etapa `En verificación` (`DEC-13`).
- **Siguiente acción:** Solicitar autorización de `@joseferchamorro` para commit/push de `ERR-F02-02` en `feat/f-05-pago-mp-expiracion-cancelaciones` y pedir re-revisión del PR #15 a `@hemcaceres` (`DEC-13`). Pendientes posteriores priorizados para PRs separados tras `F-05`: `ERR-F01-01` (Issue #11 punto 2 — prioridad Alta), `ERR-F02-03` (Issue #11 punto 3 — prioridad Normal), `ERR-F03-01` (Issue #11 punto 4 — prioridad Normal), Issue #9 (`destinatario_telefono` en `aceptado` + permisos por defecto) e Issue #12 (aserciones/huecos de tests P-10).

## Publicación

- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-01` y abrir PR hacia `main` (`feat/f-01-auth-base` -> `main`). Mergeada en `main` en PR #1 (`6871ca6`). Sin despliegue autorizado.
- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-02` y abrir PR hacia `main` (`feat/f-02-cotizacion-envio-comercio` -> `main`). Mergeada en `main` en PR #2 (`7dfc89f`). Sin despliegue autorizado.
- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-03` y abrir PR hacia `main` (`feat/f-03-disponibilidad-ofertas-aceptacion` -> `main`), actualizado con remediación `P-07` de hallazgos del PR #4. Mergeada en `main` en PR #4 (`b853571`). Sin despliegue autorizado.
- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-04` y abrir PR hacia `main` (`feat/f-04-seguimiento-retiro-entrega` -> `main`) en estado `En verificación` (`DEC-13`). Mergeada en `main` en PR #8 (`db51166`) tras revisión favorable de `@hemcaceres`. Sin despliegue autorizado.
- **2026-11-28:** Usuario autorizó en conversación crear rama `spec/f-05-pago-mp-expiracion-cancelaciones`, commit, push y abrir PR de spec de `F-05` hacia `main` (`DEC-13`). Mergeada en `main` en PR #10 (`dc1e1ba`) el 2026-11-29 con aprobaciones de `@hemcaceres` y `@joseferchamorro`. Sin despliegue autorizado.
- **2026-11-29:** Usuario autorizó en conversación realizar commit de `F-05`, push y abrir PR hacia `main` (`feat/f-05-pago-mp-expiracion-cancelaciones` -> `main`) en estado `En verificación` (`DEC-13`). Sin merge ni despliegue autorizados.

Este catálogo es la única fuente del estado global vigente. Cada tasks.md detalla trabajo y cada evidence.md conserva historia, errores, comprobaciones y revisiones.
