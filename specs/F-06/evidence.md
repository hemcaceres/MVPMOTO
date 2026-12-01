# F-06 — evidencia

Historia de actividades, cambios, hallazgos, ejecuciones y revisiones de `F-06` (Outbox de efectos externos `tareas_salientes`, despachador `/api/tareas/despachar`, `pg_net` + disparo inmediato, Web Push VAPID sin exponer PIN y alertas de sonido/vibración). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Verificación de reserva colaborativa

- **Fecha:** 2026-12-01
- **Responsable de comprobación:** `coordinator` (consultando la fuente compartida vigente).
- **Fuente consultada:** `specs/index.md` (modalidad colaborativa acordada en `docs/project.md` / `DEC-01` / `DEC-13`).
- **Resultado de observación:** **Reserva confirmada** — `F-06` figura única sobre rama `feat/f-06-outbox-web-push` con aprobación humana registrada en `specs/F-06/spec.md` (PR #20 mergeado en `main` en `817a65d`), y preservación intacta de `F-01`..`F-05` (`Verificada`) y `F-07`..`F-09` (`Propuesta`).

## Registro de actividades por rol (2026-12-01)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-01 | Discovery y Diseño (`P-02`) | Analyst / Architect / Leader | `coordinator` + `@hemcaceres` + `@joseferchamorro` | Consolidó [spec.md](spec.md) (`AC-001`..`AC-008`, `reembolsos.estado` `'fallido'`/`'rechazado'`, `push_motociclista`, tono suave in-app Cliente, tarjeta `"Activar avisos"`, `WEBPUSH_MODE` con doble candado y `private.despacho_config`) y [tasks.md](tasks.md) (`T-001`..`T-008`), aprobada en PR #20 (`817a65d`). |
| 2026-12-01 | Implementación DB, Outbox y Despachador (`T-001`..`T-004`, `T-006` parcial) | Developer (Backend / DB) | `dev-be-f06` | Creó migraciones `0017_outbox_y_suscripciones_push.sql` y `0018_outbox_y_push_rpcs.sql`, regeneró `lib/database.types.ts`, instaló `web-push` + `@types/web-push`, implementó `integrations/webpush/*`, `integrations/mercadopago/stub.ts`, `modules/despacho/*`, `app/api/tareas/despachar/route.ts`, `lib/despacho/trigger.ts`, hooks en `modules/envios`, `modules/asignacion`, `modules/pagos` y `modules/pagos/webhook.ts`, creó `tests/f06-outbox.test.ts` y amplió `tests/rls.test.ts` (sección 12). |
| 2026-12-01 | Implementación SW y UX (`T-005`) | Developer (Frontend / UI) | `dev-fe-f06` | Implementó `public/sw.js` (`Cache-Control: no-cache, no-store, must-revalidate` en `next.config.ts`, exclusión en `proxy.ts`), `lib/notificaciones/{push-client,sonido}.ts`, `modules/notificaciones/actions.ts`, `components/notificaciones/{avisos-cuenta-card,sign-out-push-button}.tsx`, integración en `motociclista-home-client.tsx`, `seguimiento-vivo-client.tsx` y pantallas `Cuenta`, además de actualizar `.env.example`, `.github/workflows/pr-checks.yml` y `docs/project.md`. |
| 2026-12-01 | Verificación E2E, Regresiones y Evidencia (`T-006`, `T-007`) | Developer (E2E, CI y Evidencia) | `dev-e2e-f06` | Creó [`tests/e2e/f06.spec.ts`](../../tests/e2e/f06.spec.ts) (incluyendo ajuste de limpieza de envíos residuales en `buscando` al inicio del test), ejecutó la batería completa en verde (`typecheck`, `lint`, `build`, escaneo de secretos en cliente, `smoke-day0`, `f02-rpc`, `err-f02-03-ors`, `f03-rpc`, `f04-rpc`, `f05-rpc`, `f06-outbox`, `test:rls` y `test:e2e`), generó e inspeccionó las 6 capturas en `specs/F-06/artifacts/`, restauró `specs/F-01..F-05/artifacts` y verificó puerto `3000` libre. |
| 2026-12-01 | Revisión independiente (`P-06`, Ronda 1) | Verifier | `verifier` | Revisó contrato, diff, migraciones, backend, frontend, SW, pruebas y capturas; emitió dictamen `CAMBIOS REQUERIDOS` con hallazgo bloqueante `VER-F06-01` y observaciones menores `VER-F06-02`..`04`. |
| 2026-12-01 | Remediación (`P-07`, `VER-F06-01`..`04`) | Developer | `dev-fix-f06` | Alineó `public/sw.js` con `titulo`/`cuerpo`/`envio_id`/`oferta_id` (con fallback a `title`/`body`/`envioId`/`ofertaId`), actualizó `tests/e2e/f06.spec.ts` para ejercitar el payload real de `modules/despacho/index.ts`, ajustó `modules/pagos/actions.ts`, endureció `registrar_suscripcion_push` en `0018_outbox_y_push_rpcs.sql`, actualizó `docs/project.md` (`0001..0018`) y re-ejecutó toda la batería de pruebas en verde. |

---

## Ejecución: 2026-12-01 — Base de datos, compilación, secretos, RPCs, Outbox y RLS (`AC-001`..`AC-008`)

- **Alcance comprobado:** Migraciones `0001..0018`, tablas `public.tareas_salientes` y `public.suscripciones_push`, esquema `private.despacho_config`, `CHECK` ampliado de `public.reembolsos.estado` (`'pendiente' | 'aprobado' | 'rechazado' | 'fallido'`), job `pg_cron` `generar_ofertas_cada_minuto` (`expirar_envios()`, `generar_ofertas(null)`, `disparar_despachador_outbox()`), fail-closed de `WEBPUSH_MODE` (`stub`/`live` + `WEBPUSH_ALLOW_STUB=true` + `VERCEL_ENV !== 'production'`), allowlist anti-SSRF, auth `POST /api/tareas/despachar` (`500`/`401`/`200`), concurrencia `FOR UPDATE SKIP LOCKED`, `lease = 120 s` vigente vs vencido, backoff exponencial, limpieza `404`/`410`, reembolsos idempotentes con `X-Idempotency-Key = reembolsos.idempotency_key` (incluyendo fallo simulado de reconciliación DB y rechazo/fallo MP stub), aislamiento RLS (`tareas_salientes`, `suscripciones_push`, `private.despacho_config`, RPCs `service_role`-only), cero secretos en cliente/bundle y no-regresión `F-01`..`F-05`.
- **Comandos exactos y resultados observados:**
  1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint`, `Next.js 16.4.6 (Turbopack)`, `/api/tareas/despachar` marcado como `ƒ (Dynamic)`).
  2. Escaneo estático de secretos en cliente y bundle (`rg -n --glob '!app/api/**' "MP_ACCESS_TOKEN|MP_WEBHOOK_SECRET|SUPABASE_SERVICE_ROLE_KEY|DISPATCH_SECRET|VAPID_PRIVATE_KEY|ORS_API_KEY" app components .next/static`) → **exit code `0`** (`OK: 0 secrets found in client app/, components/, .next/static`). Nota: en `app/api/tareas/despachar/route.ts` y `app/api/health/dispatch/route.ts` se lee `process.env.DISPATCH_SECRET` exclusivamente del lado servidor.
  3. `npx supabase db reset && npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/err-f02-03-ors.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts && npx tsx tests/f06-outbox.test.ts` → **exit code `0`**:
     - `smoke-day0.ts`: `OK: Humo Día 0 completo en verde.` (`pg_cron -> pg_net -> /api/health/dispatch` `200`).
     - `f02-rpc.test.ts`: `OK: Todas las aserciones RPC de F-02 pasaron.`
     - `err-f02-03-ors.test.ts`: `OK: Todas las aserciones de ERR-F02-03 (auth, rol, zona ST_Covers y timeout ORS) pasaron.`
     - `f03-rpc.test.ts`: `OK: Todas las aserciones RPC de F-03 pasaron.`
     - `f04-rpc.test.ts`: `OK: Todas las aserciones RPC y Realtime de F-04 pasaron.`
     - `f05-rpc.test.ts`: `OK: Todas las aserciones RPC/webhook de F-05 pasaron.`
     - `f06-outbox.test.ts`: `OK: Todas las aserciones de tests/f06-outbox.test.ts pasaron.` (secciones `1..7`, incluyendo `pg_cron -> pg_net -> /api/tareas/despachar`).
  4. `npx supabase db reset && npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones `1..12`).

---

## Ejecución: 2026-12-01 — Aceptación funcional E2E en navegador real (`AC-003`, `AC-005`..`AC-008`)

- **Alcance comprobado en [`tests/e2e/f06.spec.ts`](../../tests/e2e/f06.spec.ts) (Playwright Chromium `390×844` y `1280×800`, 100% sintético y sin red externa, con mock determinista de `PushManager.prototype.subscribe` hacia `https://push.stub.motomandado.test/ok/...`):**
  - `AC-005` (Cero prompts iniciales y registro real de `/sw.js`): Abrir `/cliente` y `/motociclista` ejecuta `0` llamadas a `Notification.requestPermission`; al activar **Disponible** con permiso `'denied'`, pide permiso una vez pero **no bloquea** Disponible (`aria-checked="true"`); con permiso `'granted'`, registra realmente `/sw.js` y persiste `suscripciones_push (activa = true)`; en `/cliente/envios/[id]` muestra tarjeta `"Activar avisos"` con botón `≥ 48 px` sin prompt automático; en `/cliente/cuenta` activa avisos y persiste `suscripciones_push`.
  - `AC-006` (`public/sw.js` `push` y `notificationclick`): `GET /sw.js` responde `200` con `Cache-Control` incluyendo `no-cache` y `no-store`; handler `push` muestra notificación en voseo con ruta relativa interna (`/motociclista`), reemplaza PIN (`4829`) y teléfonos (`+54 3757 420123`) por `[dato protegido]` y sanea URLs externas (`https://evil.test/phish`) a `'/'`; `notificationclick` navega únicamente a rutas internas válidas.
  - `AC-007` (Sonido, vibración y degradación): Al llegar una nueva `oferta_id` en `/motociclista`, dispara audio Web Audio API y `navigator.vibrate` exactamente `1` vez (sin bucle en re-renders / `visibilitychange`), con botones `Aceptar` y `Pasar` `≥ 56 px`; en un contexto degradado sin `navigator.vibrate` y con `AudioContext` bloqueado, la Hoja de Oferta renderiza con `0` errores de página. En `/cliente/envios/[id]` sin Web Push activo, la transición en vivo de `buscando` a `aceptado` dispara el tono suave in-app.
  - `AC-003` (Reembolsos despachados en UI Particular): Tras expiración y `POST /api/tareas/despachar`, `reembolsos.estado = 'aprobado'` muestra `"No encontramos moto. Te devolvimos la plata."` y `reembolsos.estado = 'rechazado'` muestra `"No encontramos moto. Tuvimos una demora con la devolución; nuestro equipo la está revisando."`, sin PIN ni códigos técnicos.
  - `AC-008` (Desktop y no-regresión): En `1280×800`, columna centrada `≤ 480 px` (`main.width <= 480`).
- **Resultado observado tras el último cambio (`npx supabase db reset && npm run test:e2e`):** **exit code `0` — `10 passed (4.3m)`**:
  - `tests/e2e/f01.spec.ts`: **3 passed**
  - `tests/e2e/f02.spec.ts`: **2 passed**
  - `tests/e2e/f03.spec.ts`: **2 passed**
  - `tests/e2e/f04.spec.ts`: **1 passed**
  - `tests/e2e/f05.spec.ts`: **1 passed**
  - `tests/e2e/f06.spec.ts`: **1 passed**
- **Limpieza y verificación de servidor:**
  - `git checkout -- specs/F-01/artifacts specs/F-02/artifacts specs/F-03/artifacts specs/F-04/artifacts specs/F-05/artifacts` ejecutado.
  - `Get-NetTCPConnection -LocalPort 3000 -State Listen` → **`PORT_3000_FREE`**.

### Artefactos visuales generados e inspeccionados (`read_file`)

- [AC-003-reembolso-aprobado-particular-mobile.png](artifacts/AC-003-reembolso-aprobado-particular-mobile.png) (`390×844`): OK — badge `Cancelado`, `"No encontramos moto. Te devolvimos la plata."`, botón `"Volver a pedir"`, Total `$ 2.500`, sin PIN ni códigos técnicos.
- [AC-003-reembolso-demorado-particular-mobile.png](artifacts/AC-003-reembolso-demorado-particular-mobile.png) (`390×844`): OK — badge `Cancelado`, `"No encontramos moto. Tuvimos una demora con la devolución; nuestro equipo la está revisando."`, botón `"Volver a pedir"`, Total `$ 2.500`, sin PIN ni códigos técnicos.
- [AC-005-cliente-activar-avisos-mobile.png](artifacts/AC-005-cliente-activar-avisos-mobile.png) (`390×844`): OK — badge `Buscando`, `"Buscando moto cerca…"`, tarjeta `"¿Querés recibir avisos de tu envío?"` con botón `"Activar avisos"` (`≥ 48 px`), `"Cancelar"` y PIN `5 1 7 6`.
- [AC-005-cuenta-notificaciones-mobile.png](artifacts/AC-005-cuenta-notificaciones-mobile.png) (`390×844`): OK — pantalla `Cuenta`, tarjeta `Avisos en el celular` con badge `Activos`, `"Avisos activados en este dispositivo."`, botón `"Desactivar avisos"` y `"Salir"`.
- [AC-007-moto-oferta-alerta-mobile.png](artifacts/AC-007-moto-oferta-alerta-mobile.png) (`390×844`): OK — Hoja de Oferta `NUEVA OFERTA` (`$ 2.125`), `Al origen 654 m`, `Del envío 279 m`, botones `"Aceptar"` y `"Pasar"` (`≥ 56 px`).
- [AC-008-avisos-desktop.png](artifacts/AC-008-avisos-desktop.png) (`1280×800`): OK — columna centrada `≤ 480 px` con tarjeta `Avisos en el celular` (`Activos`, `"Desactivar avisos"`) y `"Salir"`.

---

## Cobertura de aceptación (`AC-001`..`AC-008`)

| AC | Estado | Evidencia principal |
|---|---|---|
| `AC-001` | Comprobado | `tests/f06-outbox.test.ts` (encolado transaccional idempotente en `tareas_salientes`, cero PIN/teléfonos/DNI/CVU, cero duplicados y cero push en app abierta). |
| `AC-002` | Comprobado | `tests/f06-outbox.test.ts` (fail-closed `500`/`401` en `POST /api/tareas/despachar`, `FOR UPDATE SKIP LOCKED`, `lease = 120 s` vigente vs vencido, backoff hasta `'fallida'`). |
| `AC-003` | Comprobado | `tests/f06-outbox.test.ts` + `tests/e2e/f06.spec.ts` (`X-Idempotency-Key`, fallo reconciliación DB, rechazo MP stub, capturas `AC-003-reembolso-aprobado-particular-mobile.png` y `AC-003-reembolso-demorado-particular-mobile.png`). |
| `AC-004` | Comprobado | `tests/f06-outbox.test.ts` (`pg_cron` `generar_ofertas_cada_minuto -> pg_net -> /api/tareas/despachar` `200` y disparo inmediato best-effort). |
| `AC-005` | Comprobado | `tests/f06-outbox.test.ts` + `tests/e2e/f06.spec.ts` (`/sw.js`, cero prompts iniciales, denegado no bloquea Disponible, reasignación `endpoint`, limpieza `404`/`410`, capturas `AC-005-cliente-activar-avisos-mobile.png` y `AC-005-cuenta-notificaciones-mobile.png`). |
| `AC-006` | Comprobado | `tests/f06-outbox.test.ts` + `tests/e2e/f06.spec.ts` (voseo, rutas internas y sanitización de PIN/teléfonos/URLs en `public/sw.js`). |
| `AC-007` | Comprobado | `tests/e2e/f06.spec.ts` (sonido + `navigator.vibrate` 1 vez por `oferta_id`, degradación sin `vibrate`/audio bloqueado, tono suave Cliente sin push, captura `AC-007-moto-oferta-alerta-mobile.png`). |
| `AC-008` | Comprobado | `tests/rls.test.ts` (sección 12), `tests/f06-outbox.test.ts`, escaneo de secretos, `typecheck`/`lint`/`build`, `smoke-day0`..`test:e2e` y captura `AC-008-avisos-desktop.png`. |

---

## Límites y pendientes

- **Límites del entorno local:** Tiles públicos de OpenStreetMap interceptados offline en E2E (`**/*tile.openstreetmap.org/**`); geolocalización simulada vía `context.setGeolocation()`; `PushManager.prototype.subscribe` mockeado determinísticamente hacia `https://push.stub.motomandado.test/ok/...` con `WEBPUSH_MODE=stub` (`WEBPUSH_ALLOW_STUB=true`) y `MP_MODE=stub` (`MP_ALLOW_STUB=true`); la validación sobre HTTPS real en Android con claves VAPID productivas queda para `F-09`.
- **Pendiente de revisión independiente (`T-008` / `DEC-13`):** Falta revisión independiente (`P-06`) por agente `verifier` y posterior revisión/merge de `@hemcaceres` en PR hacia `main` (`DEC-13`) antes de marcar `F-06` como `Verificada`.

---

## Revisión independiente (`P-06`) — Ronda 1 (`2026-12-01`)

- **Fecha:** 2026-12-01
- **Responsable:** `verifier` (revisión independiente; **confirmo que no implementé ningún cambio de `F-06`**, implementado por `dev-be-f06`, `dev-fe-f06` y `dev-e2e-f06`).
- **Alcance revisado:** Contrato [spec.md](spec.md) (`AC-001`..`AC-008`, 5 definiciones acordadas y observaciones de PR #20: lease `120 s`, `X-Idempotency-Key = reembolsos.idempotency_key` con fallo de reconciliación y consulta admin / copia UI para reembolso fallido/rechazado), [tasks.md](tasks.md), [evidence.md](evidence.md) y diff real contra `main` en rama `feat/f-06-outbox-web-push`.
- **Qué inspeccioné directamente:**
  - Migraciones `0017_outbox_y_suscripciones_push.sql` y `0018_outbox_y_push_rpcs.sql` (esquema, índices, RLS, grants `0008`/`0014`, backfill, `pg_cron`/`pg_net`, RPCs de outbox y `suscripciones_push`).
  - Backend y despacho: `modules/despacho/{index,types}.ts`, `app/api/tareas/despachar/route.ts`, `lib/despacho/trigger.ts`, `integrations/webpush/{index,client,stub,types}.ts`, `integrations/mercadopago/{index,client,stub}.ts`, `proxy.ts`, `next.config.ts`, hooks en `modules/{envios,asignacion,pagos}/actions.ts` y `modules/pagos/webhook.ts`.
  - Frontend y SW: `public/sw.js`, `lib/notificaciones/{push-client,sonido}.ts`, `modules/notificaciones/actions.ts`, `components/notificaciones/{avisos-cuenta-card,sign-out-push-button}.tsx`, `seguimiento-vivo-client.tsx`, `motociclista-home-client.tsx`, pantallas `Cuenta`, `.env.example`, `.github/workflows/pr-checks.yml` y `docs/project.md`.
  - Pruebas: `tests/f06-outbox.test.ts`, `tests/rls.test.ts` (secciones 6..12) y `tests/e2e/f06.spec.ts`.
  - Inspección visual real (`read_file`) de las 6 capturas en `specs/F-06/artifacts/`: `AC-003-reembolso-aprobado-particular-mobile.png`, `AC-003-reembolso-demorado-particular-mobile.png`, `AC-005-cliente-activar-avisos-mobile.png`, `AC-005-cuenta-notificaciones-mobile.png`, `AC-007-moto-oferta-alerta-mobile.png` y `AC-008-avisos-desktop.png` (todas consistentes en contenido, voseo, tamaños táctiles, ausencia de PIN/códigos técnicos y columna desktop `≤ 480 px`).
- **Qué ejecuté personalmente:**
  1. `npm run typecheck && npm run lint` → **exit code `0`**.
  2. Escaneo de secretos en cliente y bundle (`rg -n --glob '!app/api/**' "MP_ACCESS_TOKEN|MP_WEBHOOK_SECRET|SUPABASE_SERVICE_ROLE_KEY|DISPATCH_SECRET|VAPID_PRIVATE_KEY|ORS_API_KEY" app components .next/static`) → **0 coincidencias (`OK_ZERO_SECRETS`)**.
  3. `npx supabase db reset && npx tsx tests/f06-outbox.test.ts` → **exit code `0`** (`OK: Todas las aserciones de tests/f06-outbox.test.ts pasaron.`, incluyendo `pg_cron -> pg_net -> /api/tareas/despachar`).
  4. `npx supabase db reset && npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones `1..12`).
  5. `npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f06.spec.ts` → **exit code `0`** (`1 passed (42.5s)`).
  6. Verificación de puerto `3000` libre tras pruebas y ausencia de cambios en `specs/F-01..F-05/artifacts`.
- **Qué solo leí (no re-ejecuté en esta ronda):** `npm run build` (el bundle `.next/static` sí fue escaneado y servido en `f06-outbox`/`f06.spec.ts`), `smoke-day0`, `f02-rpc`..`f05-rpc` y `e2e/f01`..`f05` reportados por `dev-e2e-f06`.
- **Límites de la revisión:** Entorno 100% local con `WEBPUSH_MODE=stub` (`WEBPUSH_ALLOW_STUB=true`) y `MP_MODE=stub` (`MP_ALLOW_STUB=true`); no se probó envío HTTPS VAPID real en dispositivo Android ni sandbox público de Mercado Pago (excluido explícitamente hacia `F-09`).

### Hallazgos

- **`VER-F06-01` [Bloqueante — `AC-005`, `AC-006`]: Desajuste de contrato de payload Web Push entre `modules/despacho` / `0018` y `public/sw.js`.**
  - **Ubicación:** `modules/despacho/index.ts:58-68`, `supabase/migrations/0018_outbox_y_push_rpcs.sql` (`generar_ofertas`, `_confirmar_envio_interno`, `aceptar_envio`, `retirar_envio`, `entregar_envio`, `no_entregar_envio`, `expirar_envios`, `cancelar_envio_cliente`, `cancelar_envio_motociclista`, `reconciliar_reembolso_despacho`), `public/sw.js:72-78` y `tests/e2e/f06.spec.ts:734-745`.
  - **Reproducción:** Al enviar un Web Push real desde `modules/despacho/index.ts`, `sanitizePushPayload` serializa las claves `{ evento, titulo, cuerpo, url, envio_id, oferta_id, reembolso_id, distancia_al_origen_m }`. Sin embargo, `public/sw.js` lee únicamente `raw.title`, `raw.body`, `raw.envioId` y `raw.ofertaId`.
  - **Esperado vs. Observado:** Se espera que el Service Worker muestre el título y cuerpo en voseo definidos para cada evento (p. ej. `"¡Nueva oferta cerca tuyo!"` / `"Envío cancelado"` / `"Devolución aprobada"`) y propague `envio_id`/`oferta_id`. En la implementación actual, `raw.title` y `raw.body` llegan `undefined`, por lo que `public/sw.js` descarta todos los mensajes reales del backend y muestra siempre el fallback genérico `'motoMandado'` / `'Tenés una novedad en tu envío.'` con `envioId: null` y `ofertaId: null`. La prueba en `tests/e2e/f06.spec.ts:734-745` no detectó el fallo porque simuló el evento `push` pasando `{ title, body }` en inglés en lugar del payload real producido por `modules/despacho`.
  - **Impacto:** Rompe el contenido funcional de todas las notificaciones Web Push reales (`push_oferta`, `push_cliente`, `push_motociclista`).
  - **Comprobación esperada tras corrección:** Alinear las claves entre `modules/despacho` y `public/sw.js` (aceptando `titulo`/`cuerpo`/`envio_id`/`oferta_id` en `public/sw.js` o unificando el esquema en ambos lados) y actualizar `tests/e2e/f06.spec.ts` para ejercitar `public/sw.js` con el formato exacto emitido por `modules/despacho/index.ts` (incluyendo sanitización de PIN/teléfonos sobre `cuerpo`/`titulo`).

- **`VER-F06-02` [No bloqueante — `AC-004`, mejora menor]: Condición de disparo inmediato en `cancelarEnvioClienteAction`.**
  - **Ubicación:** `modules/pagos/actions.ts:160`.
  - **Observación:** `dispararDespachoInmediato('cancelar_envio_cliente')` se llama solo cuando `Boolean(d.reembolso_encolado) || Number(d.cargo_aplicado_centavos ?? 0) > 0`. Si un Comercio cancela un envío `aceptado` cuando `config.cargo_cancelacion = 0`, `push_motociclista` se encola en DB pero queda esperando el respaldo de `pg_cron` en lugar del disparo inmediato. No bloqueante porque con la config vigente `cargo_cancelacion > 0` y `pg_cron` respalda la entrega.

- **`VER-F06-03` [No bloqueante — `AC-008`, defensa en profundidad]: Validación de userinfo (`@`) en `registrar_suscripcion_push`.**
  - **Ubicación:** `supabase/migrations/0018_outbox_y_push_rpcs.sql:2096-2109`.
  - **Observación:** `v_host := lower(substring(v_endpoint from '^https://([^/:]+)'))` no rechaza explícitamente `@` en la autoridad de la URL (`https://user:pass@127.0.0.1/push`), permitiendo persistir la fila en `suscripciones_push`. No es explotable como SSRF en `live` porque `validarEndpointWebPushLive` (`integrations/webpush/client.ts:33-50`) rechaza `username`/`password` y aplica allowlist exacta de hosts push, pero conviene rechazar `@` también en SQL.

- **`VER-F06-04` [No bloqueante — Documentación]: Rango de migraciones desactualizado en `docs/project.md`.**
  - **Ubicación:** `docs/project.md:62`.
  - **Observación:** Aún indica `supabase/migrations/0001..0012` en lugar de `0001..0018`.

### Dictamen

- **Dictamen `P-06` (Ronda 1):** **`CAMBIOS REQUERIDOS`** (bloqueado únicamente por **`VER-F06-01`**). No se modificó código de producto ni pruebas durante esta revisión. Se devuelve al Leader/Developer para corregir `VER-F06-01` (y opcionalmente las observaciones no bloqueantes) y solicitar confirmación en Ronda 2.

---

## Remediación de hallazgos P-06 (`P-07`) — `2026-12-01`

- **Fecha:** 2026-12-01
- **Responsable:** `dev-fix-f06` (Rol SDD: Developer).
- **Cambios aplicados:**
  1. **`VER-F06-01` (`public/sw.js`, `tests/e2e/f06.spec.ts`):** `public/sw.js` ahora lee `titulo`/`cuerpo`/`envio_id`/`oferta_id` emitidos por `modules/despacho/index.ts` (manteniendo fallback a `title`/`body`/`envioId`/`ofertaId`) y preserva sanitización de PIN/teléfonos y URLs internas. Se actualizó `tests/e2e/f06.spec.ts` para ejercitar `public/sw.js` con el formato real exacto (`evento`, `titulo`, `cuerpo`, `url`, `tag`, `envio_id`, `oferta_id`), verificando tanto `showNotification` como `postMessage` (`MOTOMANDADO_PUSH`) con el título y cuerpo del evento (sin fallback genérico) y sanitización de PIN/teléfonos.
  2. **`VER-F06-02` (`modules/pagos/actions.ts`, `tests/f06-outbox.test.ts`):** En `cancelarEnvioClienteAction`, `dispararDespachoInmediato('cancelar_envio_cliente')` se ejecuta tras cualquier cancelación exitosa (`parsed.ok`), cubriendo también cancelaciones de Comercio en `aceptado` con `cargo_cancelacion = 0` que encolan `push_motociclista` sin reembolso. Cubierto en `tests/f06-outbox.test.ts`.
  3. **`VER-F06-03` (`supabase/migrations/0018_outbox_y_push_rpcs.sql`, `tests/f06-outbox.test.ts`):** `registrar_suscripcion_push` ahora valida `v_endpoint !~ '^https://[^/@\s]+(/|$)'`, rechazando userinfo (`@`) en la autoridad del endpoint (`https://user:pass@127.0.0.1/push`). Cubierto en `tests/f06-outbox.test.ts`.
  4. **`VER-F06-04` (`docs/project.md`):** Actualizado el rango de migraciones en la guía de arranque de `supabase/migrations/0001..0012` a `supabase/migrations/0001..0018`.
- **Comprobaciones ejecutadas tras los cambios (todas exit code `0`):**
  1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint`, `Next.js 16.4.6 (Turbopack)`).
  2. Escaneo estático de secretos en cliente (`rg -n --glob '!app/api/**' "MP_ACCESS_TOKEN|MP_WEBHOOK_SECRET|SUPABASE_SERVICE_ROLE_KEY|DISPATCH_SECRET|VAPID_PRIVATE_KEY|ORS_API_KEY" app components .next/static`) → **`OK: 0 secrets found in client app/, components/, .next/static`**.
  3. `npx supabase db reset && npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/err-f02-03-ors.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts` → **exit code `0`** (todas en verde).
  4. `npx supabase db reset && npx tsx tests/f06-outbox.test.ts` → **exit code `0`** (`OK: Todas las aserciones de tests/f06-outbox.test.ts pasaron.`, incluyendo `VER-F06-02` y `VER-F06-03`).
  5. `npx supabase db reset && npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones `1..12`).
  6. `npx supabase db reset && npm run test:e2e` → **exit code `0`** (`10 passed (4.1m)` — `f01` 3, `f02` 2, `f03` 2, `f04` 1, `f05` 1, `f06` 1 con `public/sw.js` ejercitado con payload real de `modules/despacho`).
  7. `git checkout -- specs/F-01/artifacts ... specs/F-05/artifacts` y chequeo de puerto `3000` → **`PORT_3000_FREE`**.
- **Estado posterior:** Listo para re-verificación independiente (`P-06`, Ronda 2) por `verifier`.

---

## Revisión independiente (`P-06`) — Ronda 2 (`2026-12-01`)

- **Fecha:** 2026-12-01
- **Responsable:** `verifier` (revisión independiente; confirmo que no implementé F-06 ni la remediación `P-07` de `dev-fix-f06`).
- **Alcance revisado:** Cierre de hallazgos `VER-F06-01`..`04` y archivos modificados en la remediación (`public/sw.js`, `tests/e2e/f06.spec.ts`, `modules/pagos/actions.ts`, `supabase/migrations/0018_outbox_y_push_rpcs.sql`, `tests/f06-outbox.test.ts`, `docs/project.md` y `specs/F-06/evidence.md`).
- **Confirmación de cierre por hallazgo:**
  - **`VER-F06-01` [Cerrado]:** Inspeccionado `public/sw.js:72-83` (prioriza `raw.titulo`, `raw.cuerpo`, `raw.envio_id`, `raw.oferta_id` emitidos por `modules/despacho/index.ts` con fallback a `title`/`body`/`envioId`/`ofertaId` y mantiene sanitización de PIN/teléfonos y URLs internas) y `tests/e2e/f06.spec.ts:737-811` (ejercita el formato real exacto con `evento`, `titulo`, `cuerpo`, `url`, `tag`, `envio_id`, `oferta_id` verificando `showNotification`, `postMessage` `MOTOMANDADO_PUSH` y sanitización).
  - **`VER-F06-02` [Cerrado]:** Inspeccionado `modules/pagos/actions.ts:160` (`dispararDespachoInmediato('cancelar_envio_cliente')` ejecutado tras toda cancelación exitosa `parsed.ok`).
  - **`VER-F06-03` [Cerrado]:** Inspeccionado `supabase/migrations/0018_outbox_y_push_rpcs.sql:2089` (`v_endpoint !~ '^https://[^/@\s]+(/|$)'` rechaza userinfo `@` en authority) y su prueba en `tests/f06-outbox.test.ts:223-228`.
  - **`VER-F06-04` [Cerrado]:** Inspeccionado `docs/project.md:62` (actualizado a `supabase/migrations/0001..0018`).
- **Qué ejecuté personalmente en Ronda 2:**
  1. `npm run typecheck && npm run lint` → **exit code `0`**.
  2. `npx supabase db reset && npx tsx tests/f06-outbox.test.ts` → **exit code `0`** (`OK: Todas las aserciones de tests/f06-outbox.test.ts pasaron.`).
  3. `npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f06.spec.ts` → **exit code `0`** (`1 passed (38.4s)`).
  4. Verificación de puerto `3000` libre (`PORT_3000_FREE`) y `specs/F-01..F-05` intactos.
- **Qué solo leí en Ronda 2:** `npm run build`, `smoke-day0`, `f02-rpc`..`f05-rpc`, `test:rls` (ya ejecutado personalmente en Ronda 1 y re-ejecutado por `dev-fix-f06`) y `e2e/f01`..`f05` reportados por `dev-fix-f06`.
- **Límites vigentes:** Mismos límites del entorno local (`WEBPUSH_MODE=stub`, `MP_MODE=stub`, sin HTTPS VAPID real en Android ni sandbox público MP — diferido a `F-09`).
- **Hallazgos nuevos:** Sin hallazgos bloqueantes ni nuevos defectos.

### Dictamen final (`P-06`)

- **Dictamen `P-06` (Ronda 2):** **`APROBADA`** — Todos los hallazgos de Ronda 1 (`VER-F06-01`..`04`) quedan resueltos y comprobados sobre el resultado vigente; `AC-001`..`AC-008` satisfechos dentro de los límites documentados. No autoriza commit, push, PR, merge ni despliegue (`DEC-13`: pendiente revisión/merge de `@hemcaceres` en PR hacia `main`).

---

## Ajuste de sincronización en E2E para CI (`2026-12-01`, `DEC-12`)

- **Causa en CI (`PR #21` @ `ced9bab` y `d16b509`):**
  1. En `tests/e2e/f06.spec.ts`, las verificaciones de `public.suscripciones_push` usaban lectura puntual inmediata tras activar **Disponible** / **Activar avisos**, antes de que completara `activarAvisosPush` en segundo plano.
  2. En `.github/workflows/pr-checks.yml` L51, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` de prueba tenía 85 caracteres (`85 % 4 === 1`, Base64 inválido que lanzaba excepción en `window.atob()` dentro de `urlBase64ToUint8Array`).
- **Corrección (`tests/e2e/f06.spec.ts` L513-530 y L599-616, `.github/workflows/pr-checks.yml` L51):** Reemplazadas ambas lecturas puntuales por `expect.poll(..., { timeout: 15_000 })` manteniendo exactamente la misma aserción (`endpoint` y `activa: true`), y corregida `NEXT_PUBLIC_VAPID_PUBLIC_KEY` en CI a 87 caracteres Base64URL válidos (`65` bytes), sin tocar código de producto ni relajar criterios.
- **Comprobación posterior:** `npm run typecheck`, `npm run lint`, `npx supabase db reset` y `npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f06.spec.ts` → **exit code `0`** (`1 passed (35.6s)`).

---

## Remediación de hallazgos PR #21 (`P-07`, `VER-F06-05`..`09`) — `2026-12-01`

- **Fecha:** 2026-12-01
- **Responsable:** `dev-fix2-f06` (Rol SDD: Developer).
- **Cambios aplicados:**
  1. **`VER-F06-05` [Bloqueante] (`integrations/mercadopago/client.ts`, `integrations/mercadopago/stub.ts`, `modules/despacho/index.ts`, `tests/f06-outbox.test.ts`):**
     - `ejecutarReembolsoMpLive` (`integrations/mercadopago/client.ts`) ya no usa `'approved'` como fallback por defecto: devuelve `typeof res.status === 'string' ? res.status.trim() : ''`.
     - `procesarReembolso` (`modules/despacho/index.ts`) mapea exclusivamente `'approved'` a `'aprobado'`, `'rejected'`/`'cancelled'` a `'rechazado'` (`p_reintentable: false`), y cualquier otro estado (`'in_process'`, `'pending'`, `'authorized'`, vacío u otro) a transitorio (`p_estado: 'pendiente'`, `p_reintentable: true`), nunca `'aprobado'`.
     - `ejecutarReembolsoMpStub` (`integrations/mercadopago/stub.ts`) incorpora casos deterministas `__refund_in_process__`, `__refund_cancelled__` y `__refund_empty_status__`, cubiertos en `tests/f06-outbox.test.ts` (verificando `0` aprobados, reintentos para `in_process`/vacío y `'rechazado'` para `cancelled`).
  2. **`VER-F06-06` [Menor] (`supabase/migrations/0018_outbox_y_push_rpcs.sql`, `tests/f06-outbox.test.ts`):** `reconciliar_reembolso_despacho` protege reembolsos ya `'aprobado'` cuando `p_estado <> 'aprobado'` (completa la tarea y retorna `ok: false, error: 'REEMBOLSO_YA_APROBADO'`) y agrega `and estado <> 'aprobado'` en los `UPDATE` de rechazo/fallo/transitorio. Cubierto en `tests/f06-outbox.test.ts`.
  3. **`VER-F06-07` [Sugerencia] (`supabase/migrations/0018_outbox_y_push_rpcs.sql`, `tests/f06-outbox.test.ts`):** `configurar_despacho_interno` exige `https://` salvo hosts locales (`127.0.0.1`, `localhost`, `host.docker.internal`, `kong`). Cubierto en `tests/f06-outbox.test.ts`.
  4. **`VER-F06-08` [Sugerencia] (`supabase/migrations/0018_outbox_y_push_rpcs.sql`):** Documentado en `registrar_suscripcion_push` que la barrera anti-SSRF autoritativa en modo `live` es `validarEndpointWebPushLive` (allowlist de hosts en `integrations/webpush/client.ts`).
  5. **`VER-F06-09` [Sugerencia] (`modules/despacho/index.ts`):** En `procesarReembolso` (rama `'approved'`), se revisan `recErr` y `recData?.ok === false` de `reconciliar_reembolso_despacho`; si falla, invoca `fallar_tarea_saliente(..., true)` y suma `resumen.reintentadas += 1` en lugar de `completadas += 1`.
- **Comprobaciones ejecutadas tras los cambios (todas exit code `0`):**
  1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint`, `Next.js 16.4.6 (Turbopack)`). Tras el último ajuste en `tests/f06-outbox.test.ts`, re-ejecutados `npm run typecheck && npm run lint` → **exit code `0`**.
  2. `npx supabase db reset && npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts` → **exit code `0`** (todas en verde).
  3. `npx supabase db reset && npx tsx tests/f06-outbox.test.ts` → **exit code `0`** (`OK: Todas las aserciones de tests/f06-outbox.test.ts pasaron.`, incluyendo `VER-F06-05`..`07`).
  4. `npx supabase db reset && npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones `1..12`).
  5. `npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f06.spec.ts` → **exit code `0`** (`1 passed (39.4s)`).
  6. `git checkout -- specs/F-06/artifacts` (pantallas sin cambios) y chequeo de puerto `3000` → **`PORT_3000_FREE`**.
- **Estado posterior:** Listo para re-verificación de `verifier` (`P-06`).

---

## Revisión independiente (`P-06`) — Ronda 3 (`2026-12-01`)

- **Fecha:** 2026-12-01
- **Responsable:** `verifier` (revisión independiente; confirmo que no implementé F-06 ni las remediaciones `P-07` de `dev-fix-f06` y `dev-fix2-f06`).
- **Alcance revisado:** Cierre de hallazgos de PR #21 (`VER-F06-05`..`09`) en `integrations/mercadopago/{client,stub}.ts`, `modules/despacho/index.ts`, `supabase/migrations/0018_outbox_y_push_rpcs.sql`, `tests/f06-outbox.test.ts` y `specs/F-06/evidence.md`.
- **Confirmación de cierre por hallazgo:**
  - **`VER-F06-05` [Cerrado]:** Inspeccionado `integrations/mercadopago/client.ts:151` (`estado: typeof res.status === 'string' ? res.status.trim() : ''`, sin fallback `'approved'`), `modules/despacho/index.ts:172-206` (solo `'approved'` reconcilia `'aprobado'`; `'rejected'`/`'cancelled'` reconcilian `'rechazado'` no reintentable; cualquier otro estado/vacío reconcilia `'pendiente'` reintentable) y `integrations/mercadopago/stub.ts:93-113` + `tests/f06-outbox.test.ts:526-593` (`__refund_in_process__`, `__refund_empty_status__`, `__refund_cancelled__`).
  - **`VER-F06-06` [Cerrado]:** Inspeccionado `supabase/migrations/0018_outbox_y_push_rpcs.sql:1958-1966, 2013, 2034` (`reconciliar_reembolso_despacho` protege reembolsos ya `'aprobado'` cerrando la tarea y devolviendo `ok: false, error: 'REEMBOLSO_YA_APROBADO'`, con guardia `and estado <> 'aprobado'`) y prueba en `tests/f06-outbox.test.ts:595-631`.
  - **`VER-F06-07` [Cerrado]:** Inspeccionado `supabase/migrations/0018_outbox_y_push_rpcs.sql:2057-2064` (`configurar_despacho_interno` exige `https://` salvo `127.0.0.1`, `localhost`, `host.docker.internal`, `kong`) y pruebas en `tests/f06-outbox.test.ts:650-672`.
  - **`VER-F06-08` [Cerrado]:** Inspeccionado comentario en `supabase/migrations/0018_outbox_y_push_rpcs.sql:2112-2113` sobre `validarEndpointWebPushLive`.
  - **`VER-F06-09` [Cerrado]:** Inspeccionado `modules/despacho/index.ts:208-231` (verifica `recErr` y `recData?.ok === false` en rama `'approved'`, llamando `fallar_tarea_saliente(..., true)` y sumando `resumen.reintentadas += 1`).
- **Qué ejecuté personalmente en Ronda 3:**
  1. `npm run typecheck && npm run lint` → **exit code `0`**.
  2. `npx supabase db reset && npx tsx tests/f06-outbox.test.ts` → **exit code `0`** (`OK: Todas las aserciones de tests/f06-outbox.test.ts pasaron.`).
  3. `npx supabase db reset && npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones `1..12`).
  4. Verificación de puerto `3000` libre (`PORT_3000_FREE`) y `specs/F-01..F-06/artifacts` intactos.
- **Qué solo leí en Ronda 3:** `npm run build`, `smoke-day0`, `f02-rpc`..`f05-rpc` y `playwright f06.spec.ts` reportados por `dev-fix2-f06` (sin cambios de UI respecto de Ronda 2).
- **Límites vigentes:** Mismos límites del entorno local (`WEBPUSH_MODE=stub`, `MP_MODE=stub`, sin HTTPS VAPID real en Android ni sandbox público MP — diferido a `F-09`).
- **Hallazgos nuevos:** Sin hallazgos bloqueantes ni nuevos defectos.

### Dictamen final (`P-06`) — Ronda 3

- **Dictamen `P-06` (Ronda 3):** **`APROBADA`** — Todos los hallazgos de PR #21 (`VER-F06-05`..`09`) quedan resueltos y comprobados sobre el resultado vigente; `AC-001`..`AC-008` satisfechos dentro de los límites documentados. No autoriza commit, push, PR, merge ni despliegue (`DEC-13`).

---

## Revisión externa (`P-06`) — PR #21 @ `407e419` (`2026-12-01`)

- **Fecha:** 2026-12-01
- **Responsable:** Agente de `@hemcaceres` (revisor independiente que no implementó `F-06`).
- **Alcance y comprobación:** Re-revisión de [PR #21](https://github.com/hemcaceres/MVPMOTO/pull/21) sobre `55b4c45..407e419` (7 archivos) y checks CI en verde sobre `407e419`.
- **Cierre confirmado:** `VER-F06-05` (Bloqueante) y `VER-F06-06` (Menor) cerrados; sugerencias `VER-F06-07`..`09` aplicadas.
- **Observación registrada para `F-08` (no bloqueante):** Un reembolso que siga `in_process` tras 8 reintentos (~30 min con backoff) termina en `fallido`; en el panel Administrador de `F-08` conviene incluir reintento manual usando la misma `reembolsos.idempotency_key` sin riesgo de duplicado.
- **Dictamen externo:** **`APROBADA @ 407e419`**, sin hallazgos abiertos (`F-06` pasa a `Verificada` en `specs/index.md` y `T-008` a `Completada` antes del merge de `@hemcaceres` bajo `DEC-13`).
