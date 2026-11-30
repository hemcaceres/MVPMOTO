# F-03 — evidencia

Historia de actividades, cambios, errores, ejecuciones y revisiones de `F-03` (Disponibilidad del Motociclista, Ofertas cercanas y aceptación atómica). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Verificación de reserva colaborativa

- **Fecha:** 2026-11-28
- **Responsable de comprobación:** `coordinator` (consultando la fuente compartida vigente).
- **Fuente consultada:** `specs/index.md` (modalidad colaborativa acordada en `docs/project.md` / `DEC-01`).
- **Resultado de observación:** **Reserva confirmada en la fuente consultada** — `F-03` figura única, sin duplicados, con aprobación humana registrada en `specs/F-03/spec.md` (2026-11-28), responsable `coordinator` / `dev-*-f03`, y preservación intacta de `F-01`, `F-02` (`Verificada`) y `F-04`..`F-09`.

## Registro de actividades por rol (2026-11-28)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-11-28 | Discovery (`P-02`) | Analyst | `analyst` | Analizó PRD (`UJ-2`, `FR-2`, `FR-6`, `FR-7`, `FR-12`), UX (`DESIGN.md`/`EXPERIENCE.md`), `F-01` (`VER-001`) y `F-02`; propuso alcance, exclusiones, 3 preguntas abiertas y `AC-001`..`AC-007` (mensaje `#4` del swarm). |
| 2026-11-28 | Diseño (`P-02`) | Architect | `architect` | Definió esquema `0006..0007` (`VER-001`, `VER-003`, `ubicaciones`, `public.ofertas` + Realtime, índice `DEC-09 #4`), RPCs atómicas, `modules/asignacion`, estrategia Realtime + 15 s y `T-001`..`T-007` (mensaje `#5` del swarm). |
| 2026-11-28 | Consolidación y aprobación (`P-02`) | Leader | `coordinator` | Consolidó `specs/F-03/spec.md` y `specs/F-03/tasks.md`, incorporó las 3 definiciones aprobadas por el usuario y abrió la etapa `P-03` sobre la rama `feat/f-03-disponibilidad-ofertas-aceptacion`. |
| 2026-11-28 | Implementación BE (`T-001`, `T-002`, `T-003`) | Developer (Backend / DB) | `dev-be-f03` | Creó migraciones `0006_asignacion_y_ofertas.sql` y `0007_asignacion_rpcs.sql` (`VER-001`, `VER-003`, `ubicaciones`, `ofertas` + Realtime, RPCs atómicas y `pg_cron`), `lib/geo.ts`, `modules/asignacion/*`, `tests/f03-rpc.test.ts`, amplió `tests/rls.test.ts`, actualizó `modules/envios/{types,queries}.ts` y regeneró `lib/database.types.ts`. |
| 2026-11-28 | Implementación FE (`T-004`, `T-005`) | Developer (Frontend / UI) | `dev-fe-f03` | Extendió `components/mapa-envio.tsx` con marcador de moto (`#B3401F`), implementó `app/(motociclista)/motociclista/{page,motociclista-home-client}.tsx` (disponibilidad, geolocalización, heartbeat 12 s, Realtime + 15 s, hoja de oferta con `Plus +$X`, `Aceptar`/`Pasar`, `"Ya la tomó otro"` y vista puente), suspensión en `/motociclista/cuenta` y estado `Aceptado` + nombre de motociclista en `/cliente/envios/[id]`. |
| 2026-11-28 | Verificación E2E y Evidencia (`T-006`) | Developer (E2E y Evidencia) | `dev-e2e-f03` | Creó `tests/e2e/f03.spec.ts` (tiles OSM interceptados offline, `setGeolocation`, carrera 2 navegadores), ejecutó `supabase db reset`, `typecheck`, `lint`, `build`, `f02-rpc`, `f03-rpc`, `test:rls` y `test:e2e` con exit `0`, inspeccionó 8 capturas en `specs/F-03/artifacts/`, verificó puerto `3000` libre y actualizó `docs/project.md`, `tasks.md` y `evidence.md`. |

---

## Ejecución: 2026-11-28 — Base de datos, compilación, RPCs y RLS (`AC-001`..`AC-007`)

- **Alcance comprobado:** Migraciones `0001..0007`, endurecimiento `VER-001`/`VER-003`, aislamiento RLS de `ubicaciones`, `ofertas` y no-leak `DEC-07`, elegibilidad (`datos_privados_completos`, `suspendido_admin`, `suspendido_hasta`, frescura de `ubicaciones`), radio dinámico (`0 / 3 / 10 min`), exclusión `DEC-09 #4`, `Pasar`, carrera concurrente `Promise.all` (2 motos × 1 envío y 1 moto × 2 envíos) y regresión de `F-02`.
- **Tipo de comprobación:** Migración en Docker local, compilación estática y pruebas automatizadas RPC/RLS con JWT reales por rol.
- **Comandos exactos y exit codes:**
  1. `npx supabase db reset` → **exit code `0`** (`Applying migration 0001..0007`, `Seeding data from supabase/seed.sql`).
  2. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint` y `Next.js 16.4.6 (Turbopack)` limpios).
  3. `npx tsx tests/f02-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-02 pasaron.`).
  4. `npx tsx tests/f03-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-03 pasaron.`).
  5. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`).

## Ejecución: 2026-11-28 — Aceptación funcional E2E en navegador real (`AC-002`..`AC-007`)

- **Alcance comprobado:**
  - `AC-002`: Permiso de geolocalización denegado (`"Sin ubicación"`, `disponible = false`), luego permiso concedido en Puerto Iguazú, activación de **Disponible** (`≥ 56 px`, `#1E5631`), fila en `public.ubicaciones`, persistencia tras `page.reload()` y desactivación a **No disponible**.
  - `AC-003`: Suspensión temporal (`"Podés volver a conectarte a las HH:MM."` en hora Buenos Aires, visible en `/motociclista` y `/motociclista/cuenta` con interruptor deshabilitado) y suspensión administrativa.
  - `AC-004` y `AC-005`: Motociclista a `~2,5 km` inicialmente sin oferta al min `0`; tras simular `buscando_desde > 3 min` aparece la hoja con `"Plus +$ 800"` (`#E8A317` / `#121A14`), distancias `Al origen` y `Del envío`, **Aceptar** (`≥ 64 px`), **Pasar** (`≥ 56 px`), cero PIN/teléfonos en DOM y **Pasar** manteniendo el envío en `buscando`.
  - `AC-006`: Carrera real con 2 contextos de navegador simultáneos aceptando el mismo envío: 1 ganador en vista `"Aceptado"` y 1 perdedor viendo `"Ya la tomó otro."` con cierre de la hoja.
  - `AC-007`: Recarga en `/motociclista` (`390×844` y `1280×800`, columna `≤ 480 px`, `"Dejá la app abierta mientras repartís."`, enlace `"Cuenta / Salir"`, pestañas ocultas y sin botones falsos de `F-04`) y recarga en `/cliente/envios/[id]` mostrando estado `Aceptado`, nombre del motociclista asignado y PIN visible.
- **Comando exacto:**
  `npm run test:e2e` → **exit code `0`** (`7 passed (33.9s)` en Chromium headless: 3 tests `F-01` + 2 tests `F-02` + 2 tests `F-03`; tiles OSM interceptados con PNG 1×1 sintético en `**/*tile.openstreetmap.org/**`).
- **Verificación de cierre de servidor:** `Get-NetTCPConnection -LocalPort 3000 -State Listen` → puerto `3000` libre (`PORT 3000 FREE`).
- **Artefactos visuales generados e inspeccionados (`read_file`):**
  - [AC-002-sin-ubicacion-mobile.png](artifacts/AC-002-sin-ubicacion-mobile.png) (`390×844`): mapa OSM con atribución, badge y alerta `"Sin ubicación"` en voseo, interruptor `"No disponible"`.
  - [AC-002-disponible-mapa-mobile.png](artifacts/AC-002-disponible-mapa-mobile.png) (`390×844`): mapa con marcador de motociclista `#B3401F` y atribución OSM tras recarga, interruptor `"Disponible"` en verde selva `#1E5631`.
  - [AC-003-suspendido-mobile.png](artifacts/AC-003-suspendido-mobile.png) (`390×844`): estado `"Suspendido"`, alerta `"Podés volver a conectarte a las 17:05."` e interruptor deshabilitado.
  - [AC-005-oferta-plus-mobile.png](artifacts/AC-005-oferta-plus-mobile.png) (`390×844`): hoja de oferta con mapa, insignia `"Plus +$ 800"` (`#E8A317` / `#121A14`), ganancia `$ 2.925`, `Al origen 2,5 km`, `Del envío 1,7 km` y botones **Aceptar** / **Pasar**.
  - [AC-006-envio-aceptado-mobile.png](artifacts/AC-006-envio-aceptado-mobile.png) (`390×844`): vista puente del ganador con ruta `#B3401F`, marcador `#B3401F`, estado `"Aceptado"`, enlace `"Cuenta / Salir"` y `"Dejá la app abierta mientras repartís."`.
  - [AC-006-ya-la-tomo-otro-mobile.png](artifacts/AC-006-ya-la-tomo-otro-mobile.png) (`390×844`): vista del perdedor con hoja cerrada, mapa en `"Disponible"` y aviso `"Ya la tomó otro."`.
  - [AC-007-envio-aceptado-desktop.png](artifacts/AC-007-envio-aceptado-desktop.png) (`1280×800`): vista puente persistida tras recarga en columna centrada `≤ 480 px` con mapa renderizado y sin pestañas ni controles de `F-04`.
  - [AC-007-cliente-aceptado-mobile.png](artifacts/AC-007-cliente-aceptado-mobile.png) (`390×844`): `/cliente/envios/[id]` tras recarga con estado `Aceptado`, `"Lucas Pereyra va para el origen"` y PIN visible.

## Límites y pendientes

- **Límites del entorno local:** Tiles públicos de OpenStreetMap interceptados de forma determinista offline en E2E (`**/*tile.openstreetmap.org/**`); geolocalización simulada vía `context.setGeolocation()`; `ORS_MODE=stub` activo por defecto; notificación push real (`F-06`) y retiro/entrega con PIN (`F-04`) diferidos a sus features respectivas.
- **Cierre de revisión:** Resuelto con `T-007` (`P-06`) — dictamen **`APROBADA`** de `verifier` registrado abajo (observaciones menores `OBS-F03-01`..`03` sin bloqueo).

---

## Revisión independiente (T-007 / P-06)

- **Fecha:** 2026-11-28
- **Rol SDD:** `Verifier` (revisión independiente `P-06`)
- **Agente responsable:** `verifier` (identidad separada; no implementó ningún cambio de `F-03` en `T-001`..`T-006`)
- **Alcance revisado:** Contrato aprobado `specs/F-03/spec.md` (`AC-001`..`AC-007` y las 3 definiciones del usuario), `specs/F-03/tasks.md`, `specs/F-03/evidence.md`, `specs/index.md`, `docs/decisions.md`, `docs/project.md`, `docs/05-ux/{DESIGN,EXPERIENCE}.md`, migraciones `supabase/migrations/0006_asignacion_y_ofertas.sql` y `0007_asignacion_rpcs.sql`, `lib/geo.ts`, `modules/asignacion/*`, `modules/envios/{types,queries}.ts`, `components/mapa-envio.tsx`, `app/(motociclista)/motociclista/{page,motociclista-home-client}.tsx`, `app/(motociclista)/motociclista/cuenta/page.tsx`, `app/(cliente)/cliente/envios/[id]/page.tsx`, suites `tests/rls.test.ts`, `tests/f03-rpc.test.ts`, `tests/e2e/f03.spec.ts` y las 8 capturas en `specs/F-03/artifacts/*.png`.

### Comprobaciones ejecutadas personalmente

1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint` y `Next.js 16.4.6 (Turbopack)` sin errores).
2. `npx supabase db reset` → **exit code `0`** (migraciones `0001..0007` y `supabase/seed.sql` aplicadas limpiamente en Docker local).
3. `npx tsx tests/f02-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-02 pasaron.`).
4. `npx tsx tests/f03-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-03 pasaron.`).
5. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`).
6. `npm run test:e2e` → **exit code `0`** (`7 passed (36.6s)` en Chromium headless: 3 tests `F-01`, 2 tests `F-02`, 2 tests `F-03`).
7. `Get-NetTCPConnection -LocalPort 3000 -State Listen` → **`PORT 3000 FREE`** (sin procesos huérfanos tras cerrar Playwright).

### Revisión de código y contrato (lectura directa)

- **Seguridad y DB (`0006`..`0007`):** `VER-001` cerrado (`motociclistas_update_solo_admin` + trigger `trg_proteger_motociclista`); `VER-003` cerrado (rechazo de `..` en `registrar_motociclista`); escritura directa eliminada en `public.ubicaciones`; `config.ubicacion_frescura_seg` (`default 180`); `public.ofertas` con RLS `SELECT` propio/`admin` y publicación `supabase_realtime`; índice parcial `idx_envio_eventos_cancelacion_moto` (`DEC-09 #4`); `motociclista_elegible`, `radio_busqueda_vigente_m`, `generar_ofertas` (hook en `_confirmar_envio_interno` + job `pg_cron` `* * * * *`), `aceptar_envio` atómica con locks consistentes (`motociclistas FOR UPDATE` → `envios FOR UPDATE`, sin riesgo de deadlock) + `uq_envios_motociclista_activo`; no-leak `DEC-07` verificado en `obtener_ofertas_cercanas` y `obtener_envio_activo_motociclista` (cero `envio_pines` ni teléfonos); `obtener_envio_cliente` expone `motociclista_nombre` solo al Cliente dueño.
- **UI y definiciones del usuario:** Sin `Notification.requestPermission()` (diferido a `F-06`), sin ajuste manual de pin ni backdoors GPS en `/motociclista`, Realtime sobre `public.ofertas` + refresco cada 15 s + heartbeat de ubicación cada 12 s, enlace discreto temporal `Cuenta / Salir` en la vista puente (sin barra de pestañas ni botones falsos de `F-04`), español rioplatense con voseo y sanitización de códigos técnicos en `modules/asignacion/errors.ts`.
- **Solo leído (sin ejecución directa):** Registros históricos de `P-02`/`P-03` en `specs/F-03/evidence.md` y documentación de diseño/decisiones.

### Inspección visual real de capturas (`read_file` sobre los 8 PNG)

- [AC-002-sin-ubicacion-mobile.png](artifacts/AC-002-sin-ubicacion-mobile.png) (`390×844`): OK — mapa con atribución `© OpenStreetMap`, chip y alerta `"Sin ubicación"` en voseo sin códigos técnicos, interruptor `"No disponible"`.
- [AC-002-disponible-mapa-mobile.png](artifacts/AC-002-disponible-mapa-mobile.png) (`390×844`): OK — marcador de moto `#B3401F`, atribución OSM, interruptor verde selva `#1E5631` en `"Disponible"` tras recarga.
- [AC-003-suspendido-mobile.png](artifacts/AC-003-suspendido-mobile.png) (`390×844`): OK — chip `"Suspendido"`, alerta `"Podés volver a conectarte a las 17:09."` (hora Buenos Aires) e interruptor deshabilitado.
- [AC-005-oferta-plus-mobile.png](artifacts/AC-005-oferta-plus-mobile.png) (`390×844`): OK — hoja a pantalla completa, ganancia `$ 2.925` (`price`), insignia ocre `"Plus +$ 800"` (`#E8A317` / `#121A14`), distancias `Al origen 2,5 km` y `Del envío 1,7 km`, botones **Aceptar** / **Pasar** sin PIN ni teléfonos.
- [AC-006-envio-aceptado-mobile.png](artifacts/AC-006-envio-aceptado-mobile.png) (`390×844`): OK — vista puente del ganador con ruta y marcador `#B3401F`, badge `"Aceptado"`, enlace `"Cuenta / Salir"`, `"Dejá la app abierta mientras repartís."`, pestañas ocultas y sin botones falsos de `F-04`.
- [AC-006-ya-la-tomo-otro-mobile.png](artifacts/AC-006-ya-la-tomo-otro-mobile.png) (`390×844`): OK — vista del perdedor con hoja cerrada, mapa en `"Disponible"` y aviso `"Ya la tomó otro."`.
- [AC-007-envio-aceptado-desktop.png](artifacts/AC-007-envio-aceptado-desktop.png) (`1280×800`): OK — vista puente persistida tras recarga centrada en columna `≤ 480 px`, sin pestañas ni controles de `F-04`.
- [AC-007-cliente-aceptado-mobile.png](artifacts/AC-007-cliente-aceptado-mobile.png) (`390×844`): OK — `/cliente/envios/[id]` tras recarga con estado `Aceptado`, `"Lucas Pereyra va para el origen"` y PIN de entrega visible.

### Hallazgos y observaciones

- **Hallazgos bloqueantes:** Ninguno.
- **Observaciones menores no bloqueantes:**
  - `OBS-F03-01` (`supabase/migrations/0007_asignacion_rpcs.sql`, L347-355, `reportar_ubicacion_motociclista`): `if not found` evalúa el `SELECT exists(...)` inmediatamente previo (que siempre retorna 1 fila) en lugar del `SELECT * into v_moto`. No es explotable hoy (el alta atómica garantiza fila en `motociclistas` y existe FK en `ubicaciones`), pero conviene chequear `v_moto.perfil_id is null` en futuras ediciones.
  - `OBS-F03-02` (`app/(motociclista)/motociclista/motociclista-home-client.tsx`, L404): el enlace temporal `Cuenta / Salir` de la vista puente usa `min-h-[48px]` (`tap-min`) en vez de `min-h-[56px]` (`tap-rider`); los controles operativos del motociclista sí cumplen `≥ 56 px` / `≥ 64 px` y este enlace se retira en `F-04`.
  - `OBS-F03-03` (`docs/project.md`, L58): la línea de `npx supabase db reset` todavía menciona `0001..0005` en lugar de `0001..0007`.

### Límites de la revisión

- Entorno 100% local Docker con datos sintéticos; tiles OSM interceptados offline en E2E, geolocalización simulada por Playwright `setGeolocation`, `ORS_MODE=stub` y alcances de `F-04`/`F-06` fuera de contrato.
- Esta revisión técnica no concede autorización de publicación (commit/push/PR/merge/despliegue).

### Dictamen

- **Dictamen:** **`APROBADA`** — `AC-001`..`AC-007` satisfechos y verificados en ejecución local real e inspección visual completa. `F-03` queda habilitada para que `coordinator` cierre su estado a `Verificada` en `specs/index.md` y marque `T-007` como completada en `specs/F-03/tasks.md`.

---

## Error `ERR-001` y remediación (`T-008` / `P-07`) — 3 hallazgos de revisión en PR #4

- **Fecha:** 2026-11-28
- **Rol SDD:** Developer (Backend / Seguridad / CI) — `dev-be-f03-fix`
- **Origen:** Revisión de PR #4 (`F-03`).
- **Síntoma / Hallazgos:**
  1. **CI incompleto:** `.github/workflows/pr-checks.yml` ejecutaba `tests/f02-rpc.test.ts`, pero omitía `tests/f03-rpc.test.ts`.
  2. **`proteger_motociclista()` con `SECURITY DEFINER`:** Al ejecutarse como `postgres`, `current_user = 'authenticated'` nunca se cumplía desde PostgREST en el trigger `trg_proteger_motociclista`.
  3. **Permisos `EXECUTE` por defecto (`PUBLIC` / `anon` / `authenticated`):** Funciones internas y triggers (`_confirmar_envio_interno`, `generar_ofertas`, `motociclista_elegible`, `radio_busqueda_vigente_m`, `proteger_motociclista`, `proteger_rol_perfil`, `actualizar_timestamp_envios`, `actualizar_timestamp_ofertas`) y RPCs de usuario/helpers RLS heredaban `EXECUTE` por defecto de `PUBLIC`.
- **Cambio correctivo:**
  1. [`.github/workflows/pr-checks.yml`](../../.github/workflows/pr-checks.yml): agregado paso `Suite RPC F-03` (`npx tsx tests/f03-rpc.test.ts`) inmediatamente después de `Suite RPC F-02`.
  2. [`supabase/migrations/0008_hardening_rpc_grants_y_triggers.sql`](../../supabase/migrations/0008_hardening_rpc_grants_y_triggers.sql):
     - Reemplazado `public.proteger_motociclista()` con `security invoker` (`prosecdef = false`) manteniendo `set search_path = public` y la guarda `if current_user = 'authenticated' and not public.es_admin() then ...`.
     - Revocado `EXECUTE` de `public, anon, authenticated` sobre las 8 funciones internas y triggers en `public`.
     - Revocado `EXECUTE` de `public, anon` y otorgado `EXECUTE` a `authenticated` sobre las 20 RPCs de usuario y helpers RLS en `public`.
  3. [`tests/f03-rpc.test.ts`](../../tests/f03-rpc.test.ts): llamadas directas a `motociclista_elegible` y `radio_busqueda_vigente_m` actualizadas a `adminService` (`service_role`).
  4. [`tests/rls.test.ts`](../../tests/rls.test.ts): agregada sección 8 verificando rechazo de permisos (`42501` / `permission denied`, o `PGRST202` en triggers no expuestos) para `anon` y `authenticated` en funciones internas/triggers y para `anon` en RPCs de usuario/helpers RLS.
- **Comprobación posterior:**
  - Auditoría `pg_proc` + `has_function_privilege` tras `npx supabase db reset`: 28 funciones en `public` (excluyendo extensiones) con `anon_exec = f` en todas, `auth_exec = f` en las 8 internas/triggers, `prosecdef = f` en `proteger_motociclista`, y `auth_exec = t` en las 20 de sesión autenticada/RLS.
  - Ejecución completa tras la última edición: `npx supabase db reset`, `npm run typecheck`, `npm run lint`, `npm run build`, `npx tsx tests/smoke-day0.ts`, `npx tsx tests/f02-rpc.test.ts`, `npx tsx tests/f03-rpc.test.ts`, `npm run test:rls` y `npm run test:e2e` (`7 passed`) con exit code `0`, `specs/F-01/artifacts` y `specs/F-02/artifacts` restaurados y puerto `3000` libre.

---

## Re-verificación independiente de remediación `ERR-001` (`T-009` / `P-06`)

- **Fecha:** 2026-11-28
- **Rol SDD:** `Verifier` (revisión independiente `P-06`)
- **Agente responsable:** `verifier-f03-fix` (distinto de `dev-be-f03-fix`; no implementó ningún cambio de `T-008`)
- **Alcance revisado:** Diff de `T-008` en `.github/workflows/pr-checks.yml`, `supabase/migrations/0008_hardening_rpc_grants_y_triggers.sql`, `tests/rls.test.ts` (sección 8), `tests/f03-rpc.test.ts`, y documentación de `ERR-001` en `specs/F-02/evidence.md` y `specs/F-03/evidence.md` (conservando historia previa).
- **Contraste de remediación (lectura directa):**
  1. `.github/workflows/pr-checks.yml` ejecuta `npx tsx tests/f03-rpc.test.ts` en el paso `Suite RPC F-03`.
  2. `supabase/migrations/0008_hardening_rpc_grants_y_triggers.sql` cambia `public.proteger_motociclista()` a `SECURITY INVOKER` (`prosecdef = false`), revoca `EXECUTE` a `public, anon, authenticated` en las 8 funciones internas/triggers y revoca `EXECUTE` a `public, anon` (otorgando `authenticated`) en las 20 RPCs de usuario y helpers RLS.
  3. `tests/rls.test.ts` y `tests/f03-rpc.test.ts` ejercen `42501` / `permission denied` (y `PGRST202` para triggers no expuestos) en funciones internas para `anon` y `authenticated`, `anon` en RPCs de usuario/helpers RLS, y llamadas internas vía `adminService` (`service_role`).
- **Comprobaciones ejecutadas personalmente en entorno local Docker:**
  1. `npx supabase db reset` → **exit code `0`** (`0001..0008` + `supabase/seed.sql`).
  2. Auditoría SQL en Postgres local (`pg_proc` + `has_function_privilege`, excluyendo extensiones vía `pg_depend`): **28 funciones propias en `public`** — `anon_exec = f` y `public_exec = f` en las 28; `auth_exec = f` en las 8 internas/triggers (`_confirmar_envio_interno`, `actualizar_timestamp_envios`, `actualizar_timestamp_ofertas`, `generar_ofertas`, `motociclista_elegible`, `proteger_motociclista`, `proteger_rol_perfil`, `radio_busqueda_vigente_m`); `auth_exec = t` en las 20 RPCs/helpers RLS; `proteger_motociclista.prosecdef = f`.
  3. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`Next.js 16.4.6 (Turbopack)` limpio).
  4. `npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npm run test:rls` → **exit code `0`**.
  5. `npm run test:e2e` → **exit code `0`** (`7 passed (36.7s)` en Chromium headless), `specs/F-01/artifacts` y `specs/F-02/artifacts` restaurados limpios (`git checkout --`) y puerto `3000` libre (`PORT 3000 FREE`).
- **Hallazgos bloqueantes:** Ninguno.
- **Límites:** Entorno 100% local Docker con datos sintéticos; esta revisión técnica no concede autorización de commit, push, PR ni despliegue.
- **Dictamen:** **`APROBADA`** — cierre de `ERR-001` (`T-008`/`T-009`) verificado favorablemente; `F-03` y `F-02` quedan habilitadas para recuperar estado `Verificada` en `specs/index.md` y cerrar `T-009` en `specs/F-03/tasks.md` por `coordinator`.

---

## Error `ERR-F03-02` y remediación (`T-010` / `P-10`) — Issue #12 (`tests/e2e/f03.spec.ts` y `tests/rls.test.ts`)

- **Fecha:** 2026-11-30
- **Rol SDD:** Developer (Tests E2E y RLS) — `dev-tests-issue12`
- **Origen:** Issue #12 (revisión de calidad de pruebas `tests/`).
- **Síntoma / Hallazgos:**
  1. [`tests/e2e/f03.spec.ts`](../../tests/e2e/f03.spec.ts): leía y actualizaba columnas inexistentes (`franja_critica_inicio` / `franja_critica_fin`) en `public.config` sin verificar `error`; el esquema real usa `franjas_criticas` (`jsonb`), por lo que el forzado de franja crítica fallaba en silencio y `AC-005` (`Plus +$`) dependía del horario/día de ejecución.
  2. [`tests/rls.test.ts`](../../tests/rls.test.ts):
     - En `envio_pines`, usaba `assert.ok(insPinErr || updPinErr)` en lugar de exigir fallo explícito de `INSERT` y fallo o `0` filas afectadas en `UPDATE` verificando `intentos_fallidos` intacto.
     - En `VER-001` (`motociclistas`), tenía `assert.ok(updMotoSensibleErr || true)`, anulando la aserción.
     - Faltaba cobertura de aislamiento entre dos comercios (`comercio2` vs `comercio1` para `F-02 AC-007`), lectura directa de `public.perfiles` por rol (`perfiles_select_propio_o_admin`) y bloqueo de `UPDATE`/`DELETE` directos en `cotizaciones`, `envios` y `envio_eventos` (incluyendo `moto1` asignado en `aceptado`).
- **Cambio correctivo:**
  1. [`tests/e2e/f03.spec.ts`](../../tests/e2e/f03.spec.ts): lectura, actualización a `[{"dias":[0,1,2,3,4,5,6],"desde":"00:00","hasta":"23:59"}]` y restauración en `finally` de `config.franjas_criticas` verificando `error` y lanzando excepción ante fallos.
  2. [`tests/rls.test.ts`](../../tests/rls.test.ts):
     - En `envio_pines`: `INSERT` exige `assert.ok(insPinErr)`, `UPDATE` con `.select('envio_id')` exige error o `0` filas, y se verifica `intentos_fallidos === 0` vía `adminService`.
     - En `VER-001` (`motociclistas`): eliminado `|| true`; `.update(...).select('perfil_id')` exige error o `0` filas afectadas (con la política `motociclistas_update_solo_admin` vigente, Postgres RLS filtra la fila retornando `[]` sin error) y verifica columnas intactas vía `adminService`.
     - Agregado usuario sintético temporal `comercio2` (creado con `adminService.auth.admin.createUser`, registrado vía `registrar_comercio` y eliminado en `finally`) verificando `0` acceso (`SELECT`/`UPDATE`/`DELETE`) sobre `cotizaciones`, `envios`, `envio_eventos` y `envio_pines` de `comercio1`.
     - Verificada lectura directa de `public.perfiles` (`anon`: 0 filas; `comercio`, `comercio2`, `particular`, `moto1`: solo su propia fila; `admin`: todas).
     - Verificado bloqueo de `UPDATE` y `DELETE` directos en `cotizaciones`, `envios` y `envio_eventos` para `anon`, `comercio`, `comercio2`, `particular` y `moto1`, y también para `moto1` asignado en estado `'aceptado'`.
- **Comprobaciones ejecutadas tras la última edición en `tests/` (Supabase local Docker):**
  1. `npx supabase db reset` → **exit code `0`** (`0001..0013` + `supabase/seed.sql`).
  2. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint` y `Next.js 16.4.6 (Turbopack)` limpios).
  3. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`).
  4. `npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts` → **exit code `0`**.
  5. `npm run test:e2e` → **exit code `0`** (`9 passed (3.4m)` en Chromium headless); capturas regeneradas en `specs/F-01..F-05/artifacts/` restauradas con `git checkout --` y puerto `3000` libre (`PORT 3000 FREE`).

### Re-verificación independiente de remediación Issue #12 (`T-010` / `P-06`)

- **Fecha:** 2026-11-30
- **Rol SDD:** `Verifier` (revisión independiente `P-06`)
- **Agente responsable:** `verifier-issue12` (distinto del implementador `dev-tests-issue12`; no modificó archivos)
- **Alcance revisado:** `tests/e2e/f03.spec.ts`, `tests/rls.test.ts`, `specs/F-03/{spec,tasks,evidence}.md`, `specs/index.md`, `supabase/migrations/{0002,0005,0006}_*.sql` y `git diff` completo.
- **Comprobaciones ejecutadas personalmente en entorno local Docker:**
  1. `npx supabase db reset` → **exit code `0`** (`0001..0013` + `supabase/seed.sql`).
  2. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint`, `Next.js 16.4.6`).
  3. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`).
  4. `npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts` → **exit code `0`**.
  5. `npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f03.spec.ts` → **exit code `0`** (`2 passed (27.9s)` en horario no pico ~10:48 ART, confirmando independencia del reloj para `Plus +$`); `specs/F-03/artifacts/` restaurados con `git checkout --` y puerto `3000` libre.
- **Hallazgos bloqueantes:** Ninguno.
- **Límites:** Entorno 100% local Docker con datos sintéticos; en esta ronda `verifier-issue12` ejecutó el spec E2E modificado (`tests/e2e/f03.spec.ts`), mientras la suite completa `npm run test:e2e` (`9 passed (3.4m)`) fue ejecutada previamente por `dev-tests-issue12`. Sin autorización de commit, push, PR ni despliegue.
- **Dictamen:** **`APROBADA`** — remediación `Issue #12` verificada sin regresiones.

### Revisión externa PR #17 (`@hemcaceres`) y cierre de sugerencias (`VER-F03-01`, `VER-F03-02`)

- **Fecha:** 2026-11-30
- **Revisor:** agente de `@hemcaceres` (`P-06` sobre `a9b26f2` en PR #17, CI en verde)
- **Dictamen externo:** **`APROBADA`** sobre `a9b26f2` con 2 sugerencias no bloqueantes (`VER-F03-01`: `assert.ifError` en consultas `SELECT` de `comercio2`; `VER-F03-02`: usar `23:59:59` en `franjas_criticas`).
- **Ajuste aplicado:** Se incorporaron `VER-F03-01` en `tests/rls.test.ts` (`assert.ifError` sobre `cotCom2Err`, `envCom2Err`, `evCom2Err`, `pinCom2Err`) y `VER-F03-02` en `tests/e2e/f03.spec.ts` (`hasta: '23:59:59'`).
- **Comprobación posterior al ajuste (2026-11-30):** `npx supabase db reset && npm run typecheck && npm run lint && npm run build && npm run test:rls && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f03.spec.ts` → **exit code `0`** (`2 passed (27.2s)` en `f03.spec.ts`; `specs/F-03/artifacts/` restaurados sin cambios).

---

## Error `ERR-F03-01` y remediación (`T-011`) — Issue #11 punto 4 (`obtener_ofertas_cercanas`)

- **Fecha:** 2026-11-30
- **Rol SDD:** Developer (Backend) — `dev-be-ofertas`
- **Origen:** Issue #11 punto 4.
- **Síntoma / Hallazgos:**
  - En `supabase/migrations/0007_asignacion_rpcs.sql`, `public.obtener_ofertas_cercanas()` ejecutaba `perform public.generar_ofertas(null);` **antes** de validar `v_uid is null or not public.motociclista_elegible(v_uid)`.
  - Esperado: un caller `anon`, `comercio`, `particular` o motociclista no elegible recibe `[]` sin disparar generación ni escritura en `public.ofertas`; un motociclista elegible genera/recibe únicamente sus propias ofertas sin generar filas para otros motociclistas elegibles que aún no consultaron ni competir innecesariamente con `aceptar_envio`.
  - Observado previo al fix: cualquier usuario autenticado (`comercio`, `particular` o motociclista no elegible) disparaba `generar_ofertas(null)` global sobre todos los motociclistas elegibles y envíos activos.
- **Cambio correctivo:**
  1. [`supabase/migrations/0016_err_f03_01_obtener_ofertas_cercanas.sql`](../../supabase/migrations/0016_err_f03_01_obtener_ofertas_cercanas.sql):
     - Creada función interna `public.generar_ofertas_para_motociclista(p_motociclista_id uuid)` acotada a ese motociclista (expira sus propias ofertas vencidas e inserta ofertas nuevas únicamente para `p_motociclista_id`, conservando exclusión `DEC-09 #4`), con `REVOKE ALL/EXECUTE FROM PUBLIC, anon, authenticated`.
     - Actualizada `public.obtener_ofertas_cercanas()` para validar `if v_uid is null or not public.motociclista_elegible(v_uid) then return '[]'::jsonb; end if;` **antes** de invocar `perform public.generar_ofertas_para_motociclista(v_uid);`, manteniendo `REVOKE ALL FROM PUBLIC, anon` + `GRANT EXECUTE TO authenticated`.
     - Mantenida `public.generar_ofertas(p_envio_id uuid)` intacta para `_confirmar_envio_interno` y `pg_cron`.
  2. [`tests/f03-rpc.test.ts`](../../tests/f03-rpc.test.ts): agregada sección 6 verificando que (a) `comercio`, `particular` y motociclista no elegible reciben `[]` sin generar filas en `public.ofertas`, y (b) `moto1` elegible recibe su oferta acotada sin generar filas para `moto2` elegible que aún no consultó.
  3. [`tests/rls.test.ts`](../../tests/rls.test.ts): agregada aserción `42501 / permission denied` para `anon`, `moto1` y `comercio` sobre `generar_ofertas_para_motociclista`.
- **Comprobaciones ejecutadas tras la última edición (Supabase local Docker):**
  1. `npx supabase db reset` → **exit code `0`** (`Applying migration 0001..0016`, `Seeding data from supabase/seed.sql`).
  2. `npx tsx tests/f03-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-03 pasaron.`).
  3. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`).
- **Límites:** Entorno 100% local Docker con datos sintéticos; ejecutado en paralelo sobre workspace compartido sin correr `npm run build` ni `git add/commit` (pendiente de integración y verificación independiente `P-06`).


### Verificación independiente `P-06` de `ERR-F03-01` (`T-011`)

- **Fecha:** 2026-11-30
- **Rol SDD:** `Verifier` (revisión independiente `P-06`)
- **Agente responsable:** `verifier` (`gemini-4-neon-medium`, distinto de `dev-be-ofertas`; no editó código, migraciones ni tests)
- **Alcance revisado:** `supabase/migrations/0016_err_f03_01_obtener_ofertas_cercanas.sql`, `tests/f03-rpc.test.ts`, `tests/rls.test.ts`, `specs/F-03/{tasks,evidence}.md`, contrastados contra `specs/F-03/spec.md`, `DEC-07`, `DEC-09 #4` y Issue #11 punto 4.
- **Comprobaciones ejecutadas personalmente (`#9`):**
  1. Auditoría SQL en `supabase_db_MVPMOTO` (`pg_proc`, `has_function_privilege`, `cron.job`): `generar_ofertas(uuid)` y `generar_ofertas_para_motociclista(uuid)` con `prosecdef = t`, `search_path = public, extensions`, `pub_exec = f`, `anon_exec = f`, `auth_exec = f`, `svc_exec = t`; `obtener_ofertas_cercanas()` con `pub_exec = f`, `anon_exec = f`, `auth_exec = t`, `svc_exec = t`; job `generar_ofertas_cada_minuto` (`* * * * *`) intacto.
  2. `npm run typecheck && npm run lint && npm run build` → **exit code `0`**.
  3. `npx supabase db reset` (`0001..0016` + `seed.sql`) + `npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts && npx tsx tests/err-f02-03-ors.test.ts && npm run test:rls` → **exit code `0`**.
  4. `npx supabase db reset && npm run test:e2e` → **exit code `0`** (`9 passed (3.6m)`, puerto `3000` libre, `specs/F-01..F-05/artifacts/` restaurados sin cambios).
- **Hallazgos bloqueantes:** Ninguno (0 observaciones abiertas sobre `ERR-F03-01`).
- **Límites:** Servicios remotos en nube (`F-09`) y runner CI remoto de GitHub Actions.
- **Dictamen:** **`APROBADA`**. Esta revisión técnica no autoriza commit, push, PR, merge ni despliegue.


### Revisión externa PR #19 (`@hemcaceres`) y cierre de sugerencia `VER-F03-01`

- **Fecha:** 2026-11-30
- **Revisor:** agente de `@hemcaceres` (`P-06` sobre `a3caedf` en PR #19, CI en verde)
- **Dictamen externo:** **`APROBADA @ a3caedf`** (0 bloqueantes, 0 menores, 1 sugerencia opcional para `F-03`: `VER-F03-01` aclarar en `specs/F-03/spec.md` el uso de `generar_ofertas` vs `generar_ofertas_para_motociclista(v_uid)`).
- **Ajuste aplicado (2026-11-30):** actualizadas las líneas 22 y 90 de [`specs/F-03/spec.md`](spec.md) precisando que `generar_ofertas` se invoca en `_confirmar_envio_interno`, conexión (`actualizar_disponibilidad_y_ubicacion` en `0007`) y job `pg_cron` (`* * * * *`), mientras `generar_ofertas_para_motociclista(v_uid)` se invoca de forma acotada al consultar `obtener_ofertas_cercanas` (`0016`), siguiendo la observación documental de `verifier` (`#20`). Sin cambios de código ni migraciones respecto de `a3caedf`.
- **Cierre:** `F-03` recupera estado **`Verificada`** en `specs/index.md` previo al merge de PR #19 (`DEC-13`).
