# Catálogo de specs — motoMandado

Registrar cada feature nueva como Propuesta (proposed), incluso después del MVP. Usar IDs estables, prioridades y dependencias; preparar sólo el próximo contrato concreto y obtener aprobación antes de implementar. No crear carpetas vacías para todo el roadmap.

En colaboración, cada entrada identifica responsable y ubicación del trabajo si existe; consultar la [guía de coordinación](../.harness/collaboration.md).

| ID | Resultado esperado | Prioridad | Dependencias | Spec | Estado actual |
|---|---|---|---|---|---|
| F-01 | Base PWA, migración núcleo, pruebas locales con Docker (`postgis`, `pg_cron`, `pg_net`, Mailpit), auth email OTP, alta de cuentas (Comercio, Particular, Motociclista), primer Admin por seed y aislamiento RLS/Storage de DNI y CVU/CBU | P0 | Ninguna (`DEC-01`..`DEC-03`, `DEC-07`, `DEC-08`, `DEC-11` aprobadas) | [F-01](F-01/spec.md) | Verificada (aprobada 2026-11-28; dictamen `APROBADA` de `verifier` en [evidence.md](F-01/evidence.md); sin publicación) |
| F-02 | Cotización en mapa (Leaflet/OSM + OpenRouteService), validación de Zona de servicio (`ST_Covers`) y creación/confirmación de Envío para Comercio en ≤ 60 s con PIN | P0 | F-01 | [F-02](F-02/spec.md) | Verificada (aprobada 2026-11-28; dictamen `APROBADA` de `verifier` en [evidence.md](F-02/evidence.md); sin publicación) |
| F-03 | Disponibilidad del Motociclista (`ubicaciones`), Ofertas cercanas con ampliación de radio cada 3 min y aceptación atómica con elegibilidad única | P0 | F-02 | [F-03](F-03/spec.md) | Verificada (aprobada 2026-11-28; dictamen `APROBADA` de `verifier` en [evidence.md](F-03/evidence.md); commit y PR hacia `main` autorizados) |
| F-04 | Seguimiento en tiempo real (Realtime ≤ 15 s), retiro en Origen, entrega con validación de PIN (`envio_pines`), llamada `tel:` y flujo `No entregado` | P0 | F-03 | — | Propuesta (reservada el 2026-11-28; responsable: `ferchamorro` / `@joseferchamorro`) |
| F-05 | Pago del Particular con Mercado Pago Checkout Pro (sandbox + webhook HMAC), expiración automática 10 min, cancelaciones (Cliente/Motociclista) y cola de reembolsos | P1 | F-04 | — | Propuesta |
| F-06 | Outbox de efectos externos (`tareas_salientes`), despachador `/api/tareas/despachar` (`pg_net` + disparo inmediato), Web Push VAPID (sin exponer PIN) y sonido/vibración | P1 | F-03, F-05 | — | Propuesta |
| F-07 | Libro `movimientos` (`liquidar_envio` idempotente), historial de Envíos, comprobante no fiscal, gasto mensual de Comercio y ganancias día/semana de Motociclista | P1 | F-04, F-05 | — | Propuesta |
| F-08 | Panel de Administrador: configuración dinámica (`config` + Zona de servicio), monitoreo, `forzar_estado_admin`, revisión de DNI/suspensiones y gestión de liquidaciones/cuentas corrientes | P1 | F-07 | — | Propuesta |
| F-09 | Preparación de despliegue y servicios externos: Supabase Free remoto + humo `postgis`/`pg_cron`/`pg_net`, SMTP (Resend/Brevo), Vercel Hobby, OpenRouteService API real, Mercado Pago sandbox público y guía reproducible | P1 | F-01..F-08 (o tramo a desplegar) | — | Propuesta |

Estados: Propuesta (proposed), Discovery, Especificada, Aprobada, En implementación, En verificación, Verificada o Bloqueada. Verificada exige tareas comprobadas, todos los AC satisfechos, evidencia pertinente y revisión favorable de otro agente sobre el resultado vigente. No significa publicada.

## Trabajo activo y siguiente acción

- **Trabajo activo:** Ninguno (`F-03` cerrada como `Verificada` tras dictamen `APROBADA` de `verifier` en [F-03/evidence.md](F-03/evidence.md); `F-04` reservada en `Propuesta` a nombre de `ferchamorro` / `@joseferchamorro`).
- **Siguiente acción:** Preparar el contrato de `F-04` (Seguimiento en tiempo real, retiro, entrega con PIN, `tel:` y `No entregado`) mediante `P-02` bajo responsabilidad de `ferchamorro` (`@joseferchamorro`). *(Se recomienda abrir sesión nueva del `coordinator` para `F-04`).*

## Publicación

- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-01` y abrir PR hacia `main` (`feat/f-01-auth-base` -> `main`). Sin merge ni despliegue autorizados.
- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-02` y abrir PR hacia `main` (`feat/f-02-cotizacion-envio-comercio` -> `main`). Sin merge ni despliegue autorizados.
- **2026-11-28:** Usuario autorizó en conversación realizar commit de `F-03` y abrir PR hacia `main` (`feat/f-03-disponibilidad-ofertas-aceptacion` -> `main`). Sin merge ni despliegue autorizados.

Este catálogo es la única fuente del estado global vigente. Cada tasks.md detalla trabajo y cada evidence.md conserva historia, errores, comprobaciones y revisiones.
