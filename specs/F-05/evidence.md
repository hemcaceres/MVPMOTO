# F-05 — evidencia

Historia de actividades, cambios, hallazgos, ejecuciones y revisiones de `F-05` (Pago del Particular con Mercado Pago Checkout Pro, expiración automática a los 10 min, cancelaciones de Cliente y Motociclista, suspensión 3 en 7 días y cola de reembolsos). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Verificación de reserva colaborativa

- **Fecha:** 2026-11-29
- **Responsable de comprobación:** `coordinator` (consultando la fuente compartida vigente).
- **Fuente consultada:** `specs/index.md` (modalidad colaborativa acordada en `docs/project.md` / `DEC-01` / `DEC-13`).
- **Resultado de observación:** **Reserva confirmada** — `F-05` figura única sobre rama `feat/f-05-pago-mp-expiracion-cancelaciones` con aprobación humana registrada en `specs/F-05/spec.md` (PR #10 mergeado en `main` en `dc1e1ba` con registro de `DEC-14`), y preservación intacta de `F-01`..`F-04` (`Verificada`) y `F-06`..`F-09`.

## Registro de actividades por rol (2026-11-29)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-11-29 | Discovery y Diseño (`P-02`) | Analyst / Architect / Leader | `coordinator` + `@hemcaceres` + `@joseferchamorro` | Consolidó [spec.md](spec.md) (`AC-001`..`AC-008`, `DEC-14` HTTP `503` transitorio) y [tasks.md](tasks.md) (`T-001`..`T-008`), aprobada en PR #10 (`dc1e1ba`). |
| 2026-11-29 | Implementación BE (`T-001`, `T-002`, `T-003`) | Developer (Backend / DB) | `dev-be-f05` | Creó migraciones `0011_pagos_y_reembolsos.sql` y `0012_pagos_expiracion_y_cancelaciones_rpcs.sql`, regeneró `lib/database.types.ts`, instaló `mercadopago@3.6.2`, implementó `integrations/mercadopago/*`, `modules/pagos/*`, `POST /api/mercadopago`, creó `tests/f05-rpc.test.ts`, amplió `tests/rls.test.ts` (sección 10) y actualizó `tests/f02-rpc.test.ts` (L337-360). |
| 2026-11-29 | Implementación FE (`T-004`, `T-005`) | Developer (Frontend / UI) | `dev-fe-f05` | Implementó `app/pago/sandbox-local/*`, habilitó `"Pagar y pedir moto"` para Particular en `cliente-pedido-flow.tsx`, actualizó `seguimiento-vivo-client.tsx` (`pendiente_pago`, expirado, cancelar gratis/con cargo), `envio-activo-client.tsx` y `motociclista-home-client.tsx` (`Cancelar` en `aceptado`, aviso de cancelación y estado `Suspendido`). |
| 2026-11-29 | Ajustes fail-closed y fix live (`P-03`) | Leader / Developer (Frontend) | `coordinator` + `dev-fe-f05` | Aplicó doble candado `MP_MODE=stub` + `MP_ALLOW_STUB=true` (y `VERCEL_ENV !== 'production'`) para compatibilidad con `next build && next start` en E2E (`DEC-12`), y agregó `verificarCierreEnvioMotociclistaAction` + polling `3000 ms` en `motociclista-home-client.tsx` para detectar cancelación del Cliente sin relajar `DEC-07` en RLS (`0009`). |
| 2026-11-29 | Verificación E2E, CI y Evidencia (`T-006`, `T-007`) | Developer (E2E, CI y Evidencia) | `dev-e2e-f05` | Actualizó `.github/workflows/pr-checks.yml`, `docs/project.md` y la aserción puente en `tests/e2e/f02.spec.ts` (L525-542); creó `tests/e2e/f05.spec.ts`; ejecutó la batería completa en verde (`typecheck`, `lint`, `build`, `smoke-day0`, `f02-rpc`, `f03-rpc`, `f04-rpc`, `f05-rpc`, `test:rls`, `test:e2e`), verificó 0 secretos en cliente, inspeccionó las 10 capturas en `specs/F-05/artifacts/`, restauró PNGs previos y verificó puerto `3000` libre. |

---

## Ejecución: 2026-11-29 — Base de datos, compilación, secretos, RPCs y RLS (`AC-001`..`AC-008`)

- **Alcance comprobado:** Migraciones `0001..0012`, tablas `public.pagos` y `public.reembolsos`, job `pg_cron` (`expirar_envios()` + `generar_ofertas(null)`), aislamiento RLS `DEC-07` y trigger `ultima_suspension_fin`, grants `0008`/`0012`, `MP_MODE` fail-closed (`stub`/`live` + `MP_ALLOW_STUB=true` + `VERCEL_ENV !== 'production'`), webhook HMAC (`401`/`200`/`503`), idempotencia, concurrencia `procesar_pago_mercadopago` vs `expirar_envios()`, cancelaciones Cliente/Motociclista, exclusión `DEC-09 #4`, suspensión 3 en 7 días (`DEC-11`), chequeo estático de secretos en cliente y no-regresión `F-01`..`F-04`.
- **Comandos exactos y resultados observados (tras el último cambio de código):**
  1. `npm run typecheck` → **exit code `0`** (`tsc --noEmit`).
  2. `npm run lint` → **exit code `0`** (`eslint`).
  3. `npm run build` → **exit code `0`** (`Next.js 16.4.6 (Turbopack)`, `/api/mercadopago` y `/pago/sandbox-local` marcados como `ƒ (Dynamic)`).
  4. Chequeo estático de secretos en `app/`, `components/` y `.next/static` (`MP_ACCESS_TOKEN|MP_WEBHOOK_SECRET|SUPABASE_SERVICE_ROLE_KEY`) → **exit code `0`** (`OK: 0 secrets found in app/, components/, .next/static`).
  5. `npx supabase db reset` → **exit code `0`** (`Applying migration 0001..0012`, `Seeding data from supabase/seed.sql`).
  6. `npx tsx tests/smoke-day0.ts` → **exit code `0`** (`OK: Humo Día 0 completo en verde.`, `pg_cron -> pg_net -> /api/health/dispatch` `200`).
  7. `npx tsx tests/f02-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-02 pasaron.`, incluyendo `AC-006` Particular en `pendiente_pago`).
  8. `npx tsx tests/f03-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-03 pasaron.`).
  9. `npx tsx tests/f04-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC y Realtime de F-04 pasaron.`).
  10. `npx tsx tests/f05-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC/webhook de F-05 pasaron.`).
  11. `npx supabase db reset && npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones `1..10`).

---

## Ejecución: 2026-11-29 — Aceptación funcional E2E en navegador real (`AC-001`..`AC-008`)

- **Ajuste en regresión `F-02` (`tests/e2e/f02.spec.ts`, L525-542):** Actualizada la aserción puente de `F-02 AC-006` para reflejar el flujo real de `F-05`: texto `"Pagás con Mercado Pago antes de buscar moto."`, botón `"Pagar y pedir moto"` habilitado y navegación a `/pago/sandbox-local?envioId=...` con `1` fila en `envios` en estado `pendiente_pago`.
- **Alcance comprobado en [`tests/e2e/f05.spec.ts`](../../tests/e2e/f05.spec.ts) (contextos simultáneos Particular, Comercio y Motociclista, datos 100% sintéticos):**
  - `AC-001` y `AC-002`: Particular crea envío en `pendiente_pago` (sin PIN ni ofertas), vuelve sin pagar (`"Estamos confirmando tu pago…"`, `"Reintentar pago"` `≥ 48 px`, `"Cancelar"` `≥ 48 px`), simula pago rechazado (`"El último intento fue rechazado. Podés reintentar el pago o cancelar."`, sigue `pendiente_pago`), reintenta y aprueba pago en `/pago/sandbox-local`, transicionando en vivo a `"Buscando moto cerca…"` con PIN de 4 dígitos visible.
  - `AC-003`: Expiración automática en `buscando` (`expirar_envios()`) muestra `"No encontramos moto. Te vamos a devolver la plata."` para Particular pagado y `"No encontramos moto. No se cobró nada."` para Comercio, sin PIN y con botón `"Volver a pedir"` hacia `/cliente`.
  - `AC-004`: Cancelación del Cliente en `buscando` en 2 toques (`"¿Confirmás cancelar el envío? Es gratis."` → `"Cancelaste el envío sin cargo"` y `"No se cobró nada."`).
  - `AC-005`: Cancelación del Cliente en `aceptado` muestra el cargo exacto (`"Si cancelás ahora, se aplica un cargo de cancelación de $ 1.000."`) antes de confirmar (`"Confirmar y aceptar cargo"`), y la pantalla del Motociclista actualiza en vivo (`≤ 15 s`, sin reload) mostrando `"El cliente canceló el envío. Tenés un cargo de cancelación de $ 1.000 a tu favor."` y restaurando las pestañas/Inicio.
  - `AC-006`: Cancelación del Motociclista en `aceptado` (`Cancelar` `≥ 56 px`, `"¿Confirmás cancelar este envío? Suma al contador de cancelaciones."`), el envío vuelve a `buscando` en el Cliente sin volver a ofrecerse al motociclista cancelador.
  - `AC-007`: Al completar la 3.ª cancelación del Motociclista dentro de 7 días, `/motociclista` muestra badge `"Suspendido"`, `"Cuenta suspendida"`, `"Podés volver a conectarte a las HH:MM."` e interruptor deshabilitado.
  - `AC-008`: En `1280×800`, columna centrada `≤ 480 px` y cero códigos técnicos visibles en ningún flujo.
- **Resultado observado (`npx supabase db reset && npm run test:e2e`):** **exit code `0` — `9 passed (2.8m)`**:
  - `tests/e2e/f01.spec.ts`: **3 passed**
  - `tests/e2e/f02.spec.ts`: **2 passed**
  - `tests/e2e/f03.spec.ts`: **2 passed**
  - `tests/e2e/f04.spec.ts`: **1 passed**
  - `tests/e2e/f05.spec.ts`: **1 passed**
- **Limpieza y verificación de servidor:**
  - `git checkout -- specs/F-01/artifacts specs/F-02/artifacts specs/F-03/artifacts specs/F-04/artifacts` ejecutado.
  - `Get-NetTCPConnection -LocalPort 3000 -State Listen` → **`PORT_3000_FREE`**.

### Artefactos visuales generados e inspeccionados (`read_file`)

- [AC-001-particular-pago-pendiente-mobile.png](artifacts/AC-001-particular-pago-pendiente-mobile.png) (`390×844`): OK — badge `Pendiente de pago`, `"Estamos confirmando tu pago…"`, botones `"Reintentar pago"` y `"Cancelar"`, resumen y Total `$ 3.300`.
- [AC-001-particular-buscando-pin-mobile.png](artifacts/AC-001-particular-buscando-pin-mobile.png) (`390×844`): OK — badge `Buscando`, `"Buscando moto cerca…"`, `"Cancelar"` y PIN de entrega visible (`3 6 3 2`).
- [AC-003-expirado-particular-mobile.png](artifacts/AC-003-expirado-particular-mobile.png) (`390×844`): OK — badge `Cancelado`, `"No encontramos moto. Te vamos a devolver la plata."`, botón `"Volver a pedir"`, sin PIN.
- [AC-003-expirado-comercio-mobile.png](artifacts/AC-003-expirado-comercio-mobile.png) (`390×844`): OK — badge `Cancelado`, `"No encontramos moto. No se cobró nada."`, botón `"Volver a pedir"`, sin PIN.
- [AC-004-cliente-cancelado-buscando-mobile.png](artifacts/AC-004-cliente-cancelado-buscando-mobile.png) (`390×844`): OK — badge `Cancelado`, `"Cancelaste el envío sin cargo"`, `"No se cobró nada."`, `"Volver a pedir"`.
- [AC-005-cliente-confirmar-cargo-mobile.png](artifacts/AC-005-cliente-confirmar-cargo-mobile.png) (`390×844`): OK — badge `Aceptado`, `"Si cancelás ahora, se aplica un cargo de cancelación de $ 1.000."`, `"Confirmar y aceptar cargo"` y `"Volver"`.
- [AC-005-moto-envio-cancelado-mobile.png](artifacts/AC-005-moto-envio-cancelado-mobile.png) (`390×844`): OK — vista Inicio de Motociclista restaurada, switch `Disponible` activo y aviso `"El cliente canceló el envío. Tenés un cargo de cancelación de $ 1.000 a tu favor."`.
- [AC-006-moto-confirmar-cancelar-mobile.png](artifacts/AC-006-moto-confirmar-cancelar-mobile.png) (`390×844`): OK — vista `Aceptado`, ganancia `$ 2.925`, `Plus +$ 800`, diálogo `"¿Confirmás cancelar este envío? Suma al contador de cancelaciones."`, `"Confirmar cancelación"` y `"Volver"`.
- [AC-007-moto-suspendido-3-cancelaciones-mobile.png](artifacts/AC-007-moto-suspendido-3-cancelaciones-mobile.png) (`390×844`): OK — badge `Suspendido`, alerta `"Cuenta suspendida"` / `"Podés volver a conectarte a las 01:59."` y switch `"No disponible"` deshabilitado.
- [AC-008-cancelado-desktop.png](artifacts/AC-008-cancelado-desktop.png) (`1280×800`): OK — columna centrada `≤ 480 px`, `"Cancelaste el envío"`, `"Se aplicó un cargo de cancelación de $ 1.000. Te devolvemos $ 2.300."` y `"Volver a pedir"`.

---

## Límites y pendientes

- **Prerequisito previo a uso real (`F-06`):** En `F-05`, los reembolsos quedan encolados de forma idempotente en `public.reembolsos (estado = 'pendiente')`; el despacho automático vía `tareas_salientes` (`/api/tareas/despachar` + `pg_net`) pertenece a `F-06`, que es prerequisito obligatorio antes de operar con pagos/reembolsos reales.
- **Límites del entorno local:** Tiles públicos de OpenStreetMap interceptados offline en E2E (`**/*tile.openstreetmap.org/**`); geolocalización simulada vía `context.setGeolocation()`; `ORS_MODE=stub` y `MP_MODE=stub` (`MP_ALLOW_STUB=true`) activos en local; la validación contra el sandbox público real de Mercado Pago con túnel HTTPS queda en `F-09`.
- **Pendiente de revisión externa (`T-008` / `DEC-13`):** Dictamen independiente `P-06` de `verifier` **APROBADA** en Ronda 2 (2026-11-29, cerrando `VER-F05-01`, `VER-F05-02`, `VER-F05-03` y observación cosmética); pendiente revisión y merge de `@hemcaceres` en PR hacia `main` (`DEC-13`) antes de marcar `F-05` como `Verificada`.

---

## Revisión independiente (`P-06`) — 2026-11-29 (Ronda 1)

- **Fecha:** 2026-11-29
- **Rol SDD y responsable:** `Verifier` independiente — agente `verifier`.
- **Confirmación de independencia:** Confirmada; `verifier` no implementó ningún archivo de `F-05` (implementadores: `dev-be-f05`, `dev-fe-f05`, `dev-e2e-f05` y ajustes de coordinación por `coordinator`). No se modificó código de producto, migraciones, tests ni artefactos durante esta revisión.
- **Alcance revisado:** `git status` y `git diff main` más archivos nuevos en `feat/f-05-pago-mp-expiracion-cancelaciones`:
  - Migraciones: `supabase/migrations/0011_pagos_y_reembolsos.sql`, `supabase/migrations/0012_pagos_expiracion_y_cancelaciones_rpcs.sql` (contrastadas además con `0004`, `0007`, `0008`, `0009`).
  - Integración y backend: `integrations/mercadopago/{types,signature,client,stub,index}.ts`, `modules/pagos/{types,errors,actions,queries,webhook}.ts`, `app/api/mercadopago/route.ts`, `app/pago/sandbox-local/{page,actions,sandbox-local-client}.tsx/.ts`, `modules/envios/{types,errors,actions,queries}.ts`, `modules/asignacion/{actions,errors}.ts`.
  - Frontend: `app/(cliente)/cliente/cliente-pedido-flow.tsx`, `app/(cliente)/cliente/envios/page.tsx`, `app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx`, `app/(motociclista)/motociclista/envio-activo-client.tsx`, `app/(motociclista)/motociclista/motociclista-home-client.tsx`.
  - Tests, configuración y CI: `tests/f05-rpc.test.ts`, `tests/rls.test.ts` (sección 10), `tests/f02-rpc.test.ts` (`L337-360`), `tests/e2e/f02.spec.ts` (`L525-542`), `tests/e2e/f05.spec.ts`, `.env.example`, `.github/workflows/pr-checks.yml`, `package.json`.
  - Contrato y decisiones contrastadas: `specs/F-05/spec.md` (`AC-001`..`AC-008`), `specs/F-05/tasks.md` (`T-001`..`T-008`), `docs/decisions.md` (`DEC-06`..`DEC-14`) y `docs/04-arquitectura/ARCHITECTURE-SPINE.md` (`AD-1`..`AD-11`).

### Comprobaciones ejecutadas personalmente por `verifier`

1. `npm run typecheck` → **exit code `0`**.
2. `npm run lint` → **exit code `0`**.
3. Escaneo estático de secretos (`MP_ACCESS_TOKEN|MP_WEBHOOK_SECRET|SUPABASE_SERVICE_ROLE_KEY`) en `app/`, `components/` y `.next/static` → **0 coincidencias**.
4. `npx tsx tests/f05-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC/webhook de F-05 pasaron.`).
5. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones 1..10).
6. `npx tsx tests/f02-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-02 pasaron.`).
7. Auditoría directa en Postgres (`docker exec supabase_db_MVPMOTO psql`):
   - `cron.job`: `generar_ofertas_cada_minuto` activo (`* * * * *`) ejecutando `select public.expirar_envios(); select public.generar_ofertas(null);`.
   - `has_function_privilege`: `anon = f` en las 13 funciones revisadas; `authenticated = f` en `_confirmar_envio_interno`, `procesar_pago_mercadopago`, `expirar_envios`, `proteger_motociclista`, `actualizar_timestamp_pagos` y `actualizar_timestamp_reembolsos`; `service_role = t`.
   - `pg_policies` en `public.pagos` y `public.reembolsos`: únicamente políticas `SELECT` (`pagos_select_dueno_o_admin`, `reembolsos_select_dueno_o_admin`); 0 políticas de `INSERT`/`UPDATE`/`DELETE`.
8. Prueba HTTP real de fail-closed en `/pago/sandbox-local?envioId=00000000-0000-4000-8000-000000000001` levantando `npx next start -H 127.0.0.1 -p 3099` (cerrado inmediatamente en `finally`):
   - Sin `MP_MODE` → **HTTP `404`**.
   - `MP_MODE=live` → **HTTP `404`**.
   - `MP_MODE=stub` sin `MP_ALLOW_STUB=true` → **HTTP `404`**.
   - `MP_MODE=stub` + `MP_ALLOW_STUB=true` + `VERCEL_ENV=production` → **HTTP `404`**.
9. Pruebas adversariales dirigidas en Postgres (transacción con `BEGIN; ... ROLLBACK;`, sin alterar datos) sobre `procesar_pago_mercadopago` → **reprodujeron `VER-F05-01` y `VER-F05-02`**.
10. Verificación de puertos libres: `PORT_3000=FREE`, `PORT_3099=FREE`.

### Artefactos visuales inspeccionados personalmente (`read_file`)

Se inspeccionaron visualmente las 10 capturas en `specs/F-05/artifacts/`:
- [AC-001-particular-pago-pendiente-mobile.png](artifacts/AC-001-particular-pago-pendiente-mobile.png) (`390×844`): OK — `Pendiente de pago`, `"Estamos confirmando tu pago…"`, `"Reintentar pago"`, `"Cancelar"`, Total `$ 3.300`, sin PIN ni códigos técnicos.
- [AC-001-particular-buscando-pin-mobile.png](artifacts/AC-001-particular-buscando-pin-mobile.png) (`390×844`): OK — `Buscando`, `"Buscando moto cerca…"`, `"Cancelar"`, PIN `3 6 3 2` visible.
- [AC-003-expirado-particular-mobile.png](artifacts/AC-003-expirado-particular-mobile.png) (`390×844`): OK — `Cancelado`, `"No encontramos moto. Te vamos a devolver la plata."`, `"Volver a pedir"`, sin PIN.
- [AC-003-expirado-comercio-mobile.png](artifacts/AC-003-expirado-comercio-mobile.png) (`390×844`): OK — `Cancelado`, `"No encontramos moto. No se cobró nada."`, `"Volver a pedir"`, sin PIN.
- [AC-004-cliente-cancelado-buscando-mobile.png](artifacts/AC-004-cliente-cancelado-buscando-mobile.png) (`390×844`): OK — `Cancelado`, `"Cancelaste el envío sin cargo"`, `"No se cobró nada."`, `"Volver a pedir"`.
- [AC-005-cliente-confirmar-cargo-mobile.png](artifacts/AC-005-cliente-confirmar-cargo-mobile.png) (`390×844`): OK — `Aceptado`, `"Si cancelás ahora, se aplica un cargo de cancelación de $ 1.000."`, `"Confirmar y aceptar cargo"` y `"Volver"`.
- [AC-005-moto-envio-cancelado-mobile.png](artifacts/AC-005-moto-envio-cancelado-mobile.png) (`390×844`): OK — Inicio Motociclista restaurado con switch `Disponible` activo y aviso `"El cliente canceló el envío. Tenés un cargo de cancelación de $ 1.000 a tu favor."`.
- [AC-006-moto-confirmar-cancelar-mobile.png](artifacts/AC-006-moto-confirmar-cancelar-mobile.png) (`390×844`): OK — `Aceptado`, ganancia `$ 2.925`, `Plus +$ 800`, diálogo `"¿Confirmás cancelar este envío? Suma al contador de cancelaciones."`, `"Confirmar cancelación"` y `"Volver"`.
- [AC-007-moto-suspendido-3-cancelaciones-mobile.png](artifacts/AC-007-moto-suspendido-3-cancelaciones-mobile.png) (`390×844`): OK — badge `Suspendido`, `"Cuenta suspendida"`, `"Podés volver a conectarte a las 01:59."` y switch `"No disponible"` deshabilitado.
- [AC-008-cancelado-desktop.png](artifacts/AC-008-cancelado-desktop.png) (`1280×800`): OK — columna centrada `≤ 480 px`, `"Cancelaste el envío"`, `"Se aplicó un cargo de cancelación de $ 1.000. Te devolvemos $ 2.300."`, `"Volver a pedir"`.

### Hallazgos

#### Bloqueantes (impiden emitir `APROBADA`)

1. **`VER-F05-01` — `procesar_pago_mercadopago` ignora como duplicado idempotente la transición de un mismo `mp_payment_id` de estado no aprobado (`pending`/`in_process`) a `approved`**
   - **Ubicación:** `supabase/migrations/0012_pagos_expiracion_y_cancelaciones_rpcs.sql:297-314`
   - **Criterio / acuerdo afectado:** `AC-001` y `AD-5` (integridad de confirmación de pago y devoluciones).
   - **Reproducción observada (Postgres, `BEGIN; ... ROLLBACK;`):**
     1. Llamar `public.procesar_pago_mercadopago(v_e1, 'mp_same_1', 'pref1', 'in_process', 'pending_review', 330000, 'ARS', '{}'::jsonb)` sobre envío Particular en `pendiente_pago` (`precio_centavos = 330000`) → devuelve `{"ok": true, "data": {"resultado": "pago_no_aprobado", "idempotente": false, "estado_envio": "pendiente_pago", "reembolso_id": null}}`.
     2. Llamar `public.procesar_pago_mercadopago(v_e1, 'mp_same_1', 'pref1', 'approved', 'accredited', 330000, 'ARS', '{}'::jsonb)` (simulación de webhook `payment.updated` de Mercado Pago cuando el pago se acredita) → devuelve `{"ok": true, "data": {"resultado": "duplicado_idempotente", "idempotente": true, "estado_envio": "pendiente_pago", "reembolso_id": null}}`.
   - **Impacto:** En flujos reales de Checkout Pro donde un pago nace en `pending`/`in_process` y luego pasa a `approved` con el mismo `mp_payment_id`, el cobro se realiza pero el envío nunca pasa a `buscando`, `pagos.estado` queda congelado en `in_process` y tampoco se encola reembolso cuando expira `pendiente_pago` (cobro sin servicio ni devolución).
   - **Comprobación esperada:** Si existe una fila en `public.pagos` para `v_mp_payment_id`: retornar `duplicado_idempotente` únicamente cuando `v_pago_existente.estado = 'approved'` o `v_pago_existente.estado = v_estado`; si la fila previa no estaba aprobada y llega un nuevo estado (p. ej. `approved` o `rejected`), actualizar `public.pagos` (`estado`, `estado_detalle`, `monto_centavos`, `moneda`, flags, `payload_resumen`) y ejecutar la confirmación o encolado de reembolso (`monto_divergente`/`pago_tardio`/`pago_duplicado`) según el estado vigente del envío. Agregar prueba de transición `in_process` → `approved` (mismo `mp_payment_id`) en `tests/f05-rpc.test.ts`.

2. **`VER-F05-02` — Un pago previo con `monto_divergente` bloquea permanentemente cualquier reintento de pago válido sobre el mismo envío**
   - **Ubicación:** `supabase/migrations/0012_pagos_expiracion_y_cancelaciones_rpcs.sql:352-361`
   - **Criterio / acuerdo afectado:** `AC-002` (manejo de monto divergente y reintento en `pendiente_pago`).
   - **Reproducción observada (Postgres, `BEGIN; ... ROLLBACK;`):**
     1. Sobre envío Particular en `pendiente_pago` (`precio_centavos = 330000`), llamar `public.procesar_pago_mercadopago(v_e2, 'mp_div_1', 'pref2', 'approved', 'accredited', 100000, 'ARS', '{}'::jsonb)` → devuelve `resultado: "monto_divergente"`, `estado_envio: "pendiente_pago"`, encola reembolso `monto_divergente`.
     2. Llamar `public.procesar_pago_mercadopago(v_e2, 'mp_valid_2', 'pref2', 'approved', 'accredited', 330000, 'ARS', '{}'::jsonb)` (reintento legítimo con el monto exacto) → `v_ya_tuvo_aprobado` cuenta `mp_div_1` porque omite `es_monto_divergente = false and es_tardio = false and es_duplicado = false`, clasifica el pago válido como `resultado: "pago_duplicado"`, encola un segundo reembolso y deja el envío atrapado en `pendiente_pago`.
   - **Impacto:** Tras un pago con monto divergente (reembolsado y sin confirmar el envío), el Cliente no puede completar el pago del envío aunque pague luego el monto exacto.
   - **Comprobación esperada:** Filtrar `v_ya_tuvo_aprobado` con `and es_tardio = false and es_duplicado = false and es_monto_divergente = false` (consistente con `expirar_envios` L484-488 y `cancelar_envio_cliente` L642-646 / L706-710), y agregar aserción en `tests/f05-rpc.test.ts` verificando que tras un `monto_divergente` un segundo pago aprobado con monto exacto confirma el envío en `buscando`.

#### Menores / No bloqueantes

3. **`VER-F05-03` (Menor — `DEC-14`):** En `modules/pagos/webhook.ts:130-157`, si `pago.envioId` (`external_reference`) no es un UUID válido, `admin.rpc('procesar_pago_mercadopago')` falla con error `22P02` y el endpoint responde HTTP `500` en vez de `200` (`ignored: true`), lo que provocaría reintentos indefinidos de Mercado Pago. Recomendado validar formato UUID antes de invocar la RPC.
4. **Observación cosmética UI (no bloqueante):** En `app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx:155-164`, cuando un Motociclista cancela en `aceptado` (`AC-006`) y el envío vuelve a `buscando`, `TiempoTranscurrido` conserva el `buscandoDesde` previo en pantalla hasta recargar porque `obtener_seguimiento_vivo_cliente` no devuelve `buscando_desde` y `obtenerEnvioClienteAction` sólo se invoca cuando `!pinVisible`.

### Salidas leídas sin re-ejecutar y límites

- **No re-ejecutado en Ronda 1:** `npm run build`, `tests/smoke-day0.ts`, `tests/f03-rpc.test.ts`, `tests/f04-rpc.test.ts` y `tests/e2e/f05.spec.ts` (se leyeron sus salidas registradas por `dev-e2e-f05`; no se re-ejecutó `tests/e2e/f05.spec.ts` para no sobrescribir `specs/F-05/artifacts/*.png` fuera del permiso de edición del revisor y porque existen dos hallazgos bloqueantes en DB que requieren nueva ronda `P-07` → `P-06`).
- **Verificación pendiente para Ronda 2 (`P-06`):** Tras la corrección de `VER-F05-01` y `VER-F05-02` (y opcionalmente `VER-F05-03`), confirmar el diff del arreglo y repetir las comprobaciones afectadas (`npx supabase db reset`, `tests/f05-rpc.test.ts`, `npm run test:rls` y verificación de no-regresión).
- **Límite de autoridad:** Esta revisión técnica no sustituye la aprobación humana ni autoriza commit, push, PR, merge ni despliegue.

### Dictamen (Ronda 1 — 2026-11-29)

- **Dictamen:** **`CAMBIOS_REQUERIDOS`** (por hallazgos bloqueantes `VER-F05-01` y `VER-F05-02` en `supabase/migrations/0012_pagos_expiracion_y_cancelaciones_rpcs.sql`).

---

## Remediación `P-07` posterior a Ronda 1 (2026-11-29)

- **Responsables:** `dev-be-f05` (backend/migración/tests) y `dev-fe-f05` (frontend UI); coordinación y corrida E2E final por `coordinator`.
- **Cambios aplicados:**
  1. **Resolución de `VER-F05-01` (`supabase/migrations/0012_pagos_expiracion_y_cancelaciones_rpcs.sql`):** en `procesar_pago_mercadopago`, `select * into v_pago_existente ... for update` solo devuelve `duplicado_idempotente` cuando `v_pago_existente.estado = v_estado` o `v_pago_existente.estado = 'approved'`. Si el mismo `mp_payment_id` progresa desde `pending`/`in_process` a `approved`, actualiza la fila existente y confirma el envío o encola el reembolso según corresponda.
  2. **Resolución de `VER-F05-02` (`supabase/migrations/0012_pagos_expiracion_y_cancelaciones_rpcs.sql`):** `v_ya_tuvo_aprobado` filtra `estado = 'approved' and es_monto_divergente = false and es_tardio = false and es_duplicado = false and (v_pago_existente.id is null or id <> v_pago_existente.id)`, permitiendo reintento con monto exacto tras un pago previo con monto divergente.
  3. **Resolución de `VER-F05-03` (`modules/pagos/webhook.ts`):** validación estricta de formato UUID en `pago.envioId` antes de invocar `procesar_pago_mercadopago`, devolviendo HTTP `200` (`ok: true, ignored: true`) ante `external_reference` no-UUID.
  4. **Resolución de observación cosmética UI (`app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx`):** actualización de `buscandoDesde` en caliente desde `payload.new.buscando_desde` y `obtenerEnvioClienteAction` cuando el envío vuelve a `buscando` tras cancelación de motociclista.
  5. **Pruebas de regresión añadidas (`tests/f05-rpc.test.ts`):** casos explícitos para `VER-F05-01` (`in_process` -> `approved` con mismo `mp_payment_id`), `VER-F05-02` (monto divergente seguido de reintento exacto) y `VER-F05-03` (`external_reference` no-UUID -> HTTP `200`, `ignored: true`).
- **Comprobaciones ejecutadas tras los cambios de `P-07` (todas exit code `0`, puerto `3000` libre):**
  - `npx supabase db reset` (`0001..0012` + `seed.sql`) → **OK**.
  - `npm run typecheck` y `npm run lint` → **OK** (0 errores).
  - `npx tsx tests/smoke-day0.ts`, `tests/f02-rpc.test.ts`, `tests/f03-rpc.test.ts`, `tests/f04-rpc.test.ts`, `tests/f05-rpc.test.ts` → **OK**.
  - `npx supabase db reset && npm run test:rls` → **OK**.
  - `npm run build && npx supabase db reset && npm run test:e2e` → **OK** (`9 passed (2.8m)`: `f01`: 3, `f02`: 2, `f03`: 2, `f04`: 1, `f05`: 1).
- **Siguiente paso:** Ronda 2 de revisión independiente (`P-06`) por `verifier` para confirmar cierre de `VER-F05-01`, `VER-F05-02` y `VER-F05-03` y emitir dictamen vigente.

---

## Revisión independiente (`P-06`) — 2026-11-29 (Ronda 2 — Cierre de hallazgos)

- **Fecha:** 2026-11-29
- **Rol SDD y responsable:** `Verifier` independiente — agente `verifier` (sin participación en la implementación ni en la remediación `P-07` ejecutada por `dev-be-f05`, `dev-fe-f05` y `coordinator`).
- **Alcance revisado en Ronda 2:** Diff de remediación `P-07` en `supabase/migrations/0012_pagos_expiracion_y_cancelaciones_rpcs.sql` (`L247-468`), `modules/pagos/webhook.ts` (`L130-137`), `app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx` (`L115`, `L156-168`, `L234-251`), `tests/f05-rpc.test.ts` (`L323-385`) y registro en `specs/F-05/evidence.md`.

### Confirmación de cierre de hallazgos de Ronda 1

- **`VER-F05-01` — CERRADO:** `procesar_pago_mercadopago` (`0012:297-315`, `L317-364`, `L382-424`) toma `FOR UPDATE` sobre `public.pagos` tras el lock de `public.envios` (sin riesgo de deadlock) y solo responde `duplicado_idempotente` cuando `v_pago_existente.estado = v_estado` o `v_pago_existente.estado = 'approved'`. Confirmado empíricamente en Postgres (`ROLLBACK`): `in_process -> approved` con el mismo `mp_payment_id` actualiza la única fila (`COUNT = 1`) y confirma el envío en `buscando` (y un 3.er envío `approved` responde `duplicado_idempotente`); si el envío expiró antes del `approved`, actualiza la fila y encola reembolso `pago_tardio`.
- **`VER-F05-02` — CERRADO:** `v_ya_tuvo_aprobado` (`0012:366-376`) filtra `estado = 'approved' and es_monto_divergente = false and es_tardio = false and es_duplicado = false and (v_pago_existente.id is null or id <> v_pago_existente.id)`. Confirmado empíricamente en Postgres (`ROLLBACK`) y en `tests/f05-rpc.test.ts`: tras un pago `monto_divergente` (encola reembolso y mantiene `pendiente_pago`), un reintento válido con monto exacto confirma el envío en `buscando`.
- **`VER-F05-03` — CERRADO:** `modules/pagos/webhook.ts:130-137` valida formato UUID estricto en `pago.envioId` antes de llamar a `procesar_pago_mercadopago`, devolviendo HTTP `200` (`ok: true, ignored: true`) en lugar de `500` (`DEC-14`); cubierto en `tests/f05-rpc.test.ts:374-385`.
- **Observación cosmética UI — CERRADA:** `seguimiento-vivo-client.tsx` actualiza `buscandoDesde` desde Realtime `payload.new.buscando_desde` y vía `obtenerEnvioClienteAction` al reingresar en `buscando`.

### Comprobaciones ejecutadas personalmente en Ronda 2

1. `npm run typecheck` → **exit code `0`**.
2. `npm run lint` → **exit code `0`**.
3. Escaneo estático de secretos (`MP_ACCESS_TOKEN|MP_WEBHOOK_SECRET|SUPABASE_SERVICE_ROLE_KEY`) en `app/`, `components/` y `.next/static` → **0 coincidencias**.
4. `npx supabase db reset` (`0001..0012` + `seed.sql`) → **exit code `0`**.
5. `npx tsx tests/f05-rpc.test.ts` (incluyendo regresiones `VER-F05-01`, `VER-F05-02`, `VER-F05-03`) → **exit code `0`**.
6. `npm run test:rls` (secciones `1..10`) → **exit code `0`**.
7. Pruebas directas en Postgres (`BEGIN; ... ROLLBACK;`) sobre `procesar_pago_mercadopago` (`VER-F05-01a` `in_process -> approved -> dup`, `VER-F05-01b` `in_process -> cancelado -> approved` `pago_tardio`, `VER-F05-02` `monto_divergente -> reintento válido`) → **todas conformes**.
8. Puerto `3000`: **`PORT_3000=FREE`**.

### Salidas leídas sin re-ejecutar en Ronda 2 y límites

- **No re-ejecutado personalmente en Ronda 2:** `npm run build`, `tests/smoke-day0.ts`, `tests/f02-rpc.test.ts` (ya ejecutado en Ronda 1), `tests/f03-rpc.test.ts`, `tests/f04-rpc.test.ts` y `npm run test:e2e` (se leyeron sus resultados en verde post-`P-07`, incluidos `9 passed (2.8m)`, y los artefactos visuales de `specs/F-05/artifacts/` fueron inspeccionados en Ronda 1 y no se modificó la UI evaluada por las capturas).
- **Límites vigentes:** Prerequisito `F-06` obligatorio para despacho automático de `public.reembolsos` antes de uso real; pruebas con sandbox público real de Mercado Pago y túnel HTTPS diferidas a `F-09`. Esta revisión técnica no concede autorización de commit, push, PR, merge ni despliegue, y el cierre final hacia `main` requiere revisión y merge de `@hemcaceres` (`DEC-13`).

### Dictamen vigente (Ronda 2 — 2026-11-29)

- **Dictamen:** **`APROBADA`** (condicionada únicamente a revisión externa y merge de `@hemcaceres` en PR hacia `main` conforme a `DEC-13`, manteniendo `F-05` en `En verificación` hasta ese merge).

---

## Re-revisión externa independiente (`P-06`) — PR #15 @ `f182a9a` (2026-11-29, `@hemcaceres`)

- **Fecha:** 2026-11-29
- **Rol SDD y responsable:** `Verifier` externo — agente de `@hemcaceres` (`P-06` en PR #15).
- **Alcance revisado:** Diff `85cdc61..f182a9a` (`ERR-F02-02`) y efecto sobre `F-05`; lectura de `0013_err_f02_02_cotizar_envio_server_only.sql`, `modules/envios/actions.ts`, tests `f02..f05` y `test:rls`, e inspección del CI en verde sobre `f182a9a` (sin ejecución local por ausencia de Docker en su entorno).
- **Hallazgos registrados por `@hemcaceres`:**
  - **`VER-F05-04` (Bloqueante — precio manipulable vía `cotizar_envio` / `ERR-F02-02`):** **Cerrado @ `f182a9a`.**
  - **`VER-F05-05` (Menor — abierto):** `modules/pagos/webhook.ts:36-48` y `:151-158` devuelven HTTP `500` (configuración inválida o falla de RPC) no contemplados en `DEC-14`.
  - **`VER-F05-06` (Menor — abierto):** `app/pago/sandbox-local/actions.ts:14-26` arma el origen de `fetch` desde `x-forwarded-host`/`host`.
  - **`VER-F05-07` (Menor — abierto):** `integrations/mercadopago/client.ts:105` guarda `res.order?.id` (*merchant order*) en `mpPreferenceId` en modo `live`.
  - **`VER-F05-08` (Sugerencia — abierto opcional):** tomar `data.id` del manifiesto HMAC desde la *query string* (en minúsculas si es alfanumérico) con respaldo del cuerpo.
  - **`VER-F05-09` (Sugerencia — para `F-06`/`F-07`):** estados posteriores a `approved` (`refunded`/`charged_back`).
  - **`VER-F05-10` (Sugerencia — para `F-09`):** `notification_url` con `VERCEL_URL` en previews protegidos.
- **Dictamen transcrito de `@hemcaceres`:** **`CAMBIOS_REQUERIDOS` (menores)** — sin bloqueantes; requiere resolver `VER-F05-05..07` en PR #15 con CI en verde y comentar `Listo para re-revisión @ <sha>`.
- **Definición del usuario (`@joseferchamorro`, 2026-11-29) para `T-009`:**
  - `VER-F05-05`: actualizar `DEC-14` para contemplar HTTP `500` ante falla de configuración o error de RPC/DB.
  - `VER-F05-06`: invocar `procesarWebhookMercadoPago` directamente desde `simularPagoSandboxAction`, sin `fetch` HTTP ni lectura de `Host`.
  - `VER-F05-07`: asignar `mpPreferenceId: null` en `obtenerPagoMpLive` (conservando `order_id` en `payloadResumen`).
  - `VER-F05-08`: incluir lectura de `data.id` desde *query string* (en minúsculas si es alfanumérico) con respaldo del cuerpo en el manifiesto HMAC.

### Remediación `P-07` (`T-009`, `dev-be-f05-fix`, 2026-11-29)

- **Cambios implementados:**
  - `VER-F05-05` ([`docs/decisions.md`](../../docs/decisions.md)): actualizada la resolución de `DEC-14` para documentar explícitamente HTTP `500` ante configuración inválida/faltante (`MP_MODE`/`MP_WEBHOOK_SECRET`) o error de base de datos/RPC (`procesar_pago_mercadopago`).
  - `VER-F05-06` ([`app/pago/sandbox-local/actions.ts`](../../app/pago/sandbox-local/actions.ts)): eliminados `headers()`, `resolveInternalOrigin()` y `fetch(...)`; `simularPagoSandboxAction` invoca directamente `procesarWebhookMercadoPago(...)`.
  - `VER-F05-07` ([`integrations/mercadopago/client.ts`](../../integrations/mercadopago/client.ts)): `obtenerPagoMpLive` asigna `mpPreferenceId: null` y conserva `order_id: res.order?.id ?? null` dentro de `payloadResumen`.
  - `VER-F05-08` ([`app/api/mercadopago/route.ts`](../../app/api/mercadopago/route.ts), [`modules/pagos/webhook.ts`](../../modules/pagos/webhook.ts)): `POST /api/mercadopago` extrae `queryDataId` (`?data.id=` o `?id=`) y `procesarWebhookMercadoPago` lo prioriza para el manifiesto HMAC (en minúsculas si es alfanumérico `/^[a-z0-9]+$/i`), con respaldo de `bodyDataId`.
  - Pruebas ([`tests/f05-rpc.test.ts`](../../tests/f05-rpc.test.ts)): casos para `VER-F05-08` (`queryDataId` alfanumérico firmado en minúsculas `200` vs mayúsculas `401`) y `VER-F05-06` (sin `next/headers`, `x-forwarded-host` ni `fetch`).
- **Comprobación posterior (autocontrol `dev-be-f05-fix`, 2026-11-29):**
  - `npm run typecheck && npm run lint && npm run build` → **exit code `0`**.
  - `npx supabase db reset` → **exit code `0`**.
  - `npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts && npm run test:rls` → **exit code `0`**.
  - `npm run test:e2e` → **exit code `0`** (`9 passed`, `3.2m`), artefactos restaurados con `git checkout --` y puerto `3000` libre.

### Revisión independiente (`P-06`) de `T-009` — Ronda 1 (`verifier-f05-fix`, 2026-11-29)

- **Dictamen:** **`CON HALLAZGOS`** (1 bloqueante: `VER-F05-11`).
- **Conformidad confirmada:** `VER-F05-05` (`DEC-14`), `VER-F05-06` (`sandbox-local/actions.ts`) y `VER-F05-07` (`client.ts` `mpPreferenceId: null`).
- **Hallazgo `VER-F05-11` (Bloqueante — `modules/pagos/webhook.ts:70-77`):** Desacople entre `manifestDataId = queryDataId ?? bodyDataId` y `dataId = bodyDataId ?? queryDataId` permite que una firma HMAC válida para `queryDataId` deje pasar un `body.data.id` arbitrario no firmado (reproducido personalmente por `verifier-f05-fix` con `queryDataId='12345'` firmado vs `body.data.id` stub forjado → devolvió `200` / `ENVIO_NO_ENCONTRADO` en vez de `401`).
- **Comprobaciones ejecutadas personalmente:** `typecheck && lint && build` (`0`), `db reset` (`0`), `smoke-day0` + `f02..f05-rpc` + `test:rls` (`0`), prueba adversarial `VER-F05-11` (reproducido), `db reset && test:e2e` (`9 passed (2.8m)`), `PORT_3000_FREE`.

### Remediación de `VER-F05-11` (`dev-be-f05-r2`, 2026-11-29)

- **Cambio:** [`modules/pagos/webhook.ts`](../../modules/pagos/webhook.ts) rechaza con HTTP `401` (`MP_FIRMA_INVALIDA`) si `queryDataId` y `bodyDataId` están ambos presentes y difieren (case-insensitive), y alinea `dataId = queryDataId ?? bodyDataId`; [`tests/f05-rpc.test.ts`](../../tests/f05-rpc.test.ts) cubre divergencia `401` y `queryDataId` sin `body.data.id` (`200`).
- **Comprobación posterior (`dev-be-f05-r2`):** `npm run typecheck && npm run lint` → exit code `0`; `npx tsx tests/f05-rpc.test.ts` → exit code `0`.

### Revisión independiente (`P-06`) de `T-009` — Ronda 2 (`verifier-f05-fix`, 2026-11-29)

- **Rol SDD y responsable:** `Verifier` independiente — agente `verifier-f05-fix` (distinto de `dev-be-f05-fix` y `dev-be-f05-r2`; no editó archivos del repositorio).
- **Cierre confirmado:** `VER-F05-05` (`DEC-14`), `VER-F05-06` (`sandbox-local/actions.ts`), `VER-F05-07` (`client.ts` `mpPreferenceId: null`), `VER-F05-08` y `VER-F05-11` (`modules/pagos/webhook.ts:71-86` y `tests/f05-rpc.test.ts`) **CERRADOS**.
- **Comprobaciones ejecutadas personalmente en Ronda 2:**
  1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`**.
  2. Prueba adversarial `procesarWebhookMercadoPago` (`queryDataId='12345'` firmado vs `body.data.id` forjado) → **exit code `0`** (`status: 401`, `code: "MP_FIRMA_INVALIDA"`).
  3. `npx supabase db reset && npx tsx tests/f05-rpc.test.ts && npm run test:rls` → **exit code `0`**.
  4. `npx supabase db reset && npx playwright test tests/e2e/f05.spec.ts --config=tests/e2e/playwright.config.ts` → **exit code `0`** (`1 passed (1.1m)`), `git checkout -- specs/F-01..F-05/artifacts` y puerto `3000` libre (`PORT_3000_FREE`). *(Además en Ronda 1 sobre el código base vigente corrieron con exit `0` `smoke-day0.ts`, `f02..f04-rpc.test.ts` y `npm run test:e2e` `9 passed (2.8m)`).*
- **Observación menor no bloqueante:** `modules/pagos/webhook.ts:153` pasa `pago.mpPreferenceId ?? ''` (inserta `''` en `pagos.mp_preference_id` en `live`, sin afectar `order_id` ni la aceptación).
- **Dictamen:** **`APROBADA`** (condicionada a re-revisión y merge de `@hemcaceres` en PR #15 conforme a `DEC-13`). Esta revisión técnica no concede autorización de commit, push, PR, merge ni despliegue.

---

## Re-revisión externa independiente (`P-06`) — PR #15 @ `29cef98` (ronda 3, 2026-11-29, `@hemcaceres`)

- **Fecha:** 2026-11-29
- **Rol SDD y responsable:** `Verifier` externo — agente de `@hemcaceres` (`P-06` en PR #15).
- **Alcance revisado:** Diff `f182a9a..29cef98` (`route.ts`, `webhook.ts`, `sandbox-local/actions.ts`, `client.ts`, `DEC-14`, `tests/f05-rpc.test.ts`, `specs/F-05/evidence.md`, `specs/index.md`) e inspección del CI completo en verde sobre `29cef98` (sin conflictos, sin ejecución local por falta de Docker en su entorno).
- **Cierre de hallazgos:**
  - `VER-F05-05` (`DEC-14` + `500`), `VER-F05-06` (simulador directo sin `headers`/`fetch`), `VER-F05-07` (`mpPreferenceId: null` + `order_id` en `payloadResumen`), `VER-F05-08` (`data.id` de *query string*) y `VER-F05-11` (rechazo `401` ante divergencia `queryDataId` vs `body.data.id`): **todos cerrados**.
  - `VER-F05-09` y `VER-F05-10`: notas diferidas a `F-06`/`F-07` y `F-09`.
  - Observación menor no bloqueante (coincidente con `verifier-f05-fix`): `webhook.ts` pasa `pago.mpPreferenceId ?? ''` (inserta `''` en `pagos.mp_preference_id` en `live` en lugar de `NULL`; corregir junto con `F-06`/`F-07`).
- **Dictamen externo:** **`APROBADA`** sobre `29cef98` (`T-008` completada; habilita paso de `F-05` a `Verificada` en `specs/index.md` y merge decidido por `@hemcaceres` bajo `DEC-13`, con autorización de `@joseferchamorro`).
