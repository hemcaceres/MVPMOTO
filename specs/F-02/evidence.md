# F-02 — evidencia

Historia de actividades, cambios, errores, ejecuciones y revisiones de `F-02` (Cotización en mapa, validación de Zona de servicio y creación de Envío para Comercio con PIN). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Verificación de reserva colaborativa

- **Fecha:** 2026-11-28
- **Responsable de comprobación:** `coordinator` (consultando la fuente compartida vigente).
- **Fuente consultada:** `specs/index.md` (modalidad colaborativa acordada en `docs/project.md` / `DEC-01`).
- **Resultado de observación:** **Reserva confirmada en la fuente consultada** — `F-02` figura única, sin duplicados, con estado `En implementación`, responsable `coordinator` / `dev-*-f02`, aprobación humana explícita registrada en `specs/F-02/spec.md` (2026-11-28) y preservación intacta de `F-01` (`Verificada`) y `F-03`..`F-09`.

## Registro de actividades por rol (2026-11-28)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-11-28 | Discovery (`P-02`) | Analyst | `analyst` | Analizó PRD, UX (`DESIGN.md`/`EXPERIENCE.md`) y `F-01`; propuso alcance, exclusiones, errores en español rioplatense, 3 preguntas abiertas y `AC-001`..`AC-007` (mensaje `#4` del swarm). |
| 2026-11-28 | Diseño (`P-02`) | Architect | `architect` | Definió diseño DB (`0004..0005`), tabla `cotizaciones` TTL 10 min, `integrations/ors` con stub determinista, `calcular_precio`, RPCs atómicas, Leaflet imperativo (`ssr: false`) y verificación de `VER-001`/`VER-003` (mensaje `#5` del swarm). |
| 2026-11-28 | Consolidación y aprobación (`P-02`) | Leader | `coordinator` | Consolidó `specs/F-02/spec.md` y `specs/F-02/tasks.md`, incorporó definiciones del usuario y registró aprobación explícita antes de lanzar `P-03`. |
| 2026-11-28 | Implementación BE (`T-001`, `T-002`, `T-003`, `T-006`) | Developer (Backend / DB) | `dev-be-f02` | Creó migraciones `0004_envios_y_cotizaciones.sql` y `0005_envios_rpcs.sql`, regeneró `lib/database.types.ts`, implementó `integrations/ors/*` y `modules/envios/*`, amplió `tests/rls.test.ts` y creó `tests/f02-rpc.test.ts`. |
| 2026-11-28 | Implementación FE (`T-004`, `T-005`) | Developer (Frontend / UI) | `dev-fe-f02` | Instaló `leaflet` + `@types/leaflet`, creó `components/mapa-envio.tsx` y `components/mapa-envio-dynamic.tsx`, e implementó `/cliente` (`cliente-pedido-flow.tsx`), `/cliente/envios` y `/cliente/envios/[id]`. |
| 2026-11-28 | Verificación E2E y Evidencia (`T-006`) | Developer (E2E y Evidencia) | `dev-e2e-f02` | Creó `tests/e2e/f02.spec.ts` (interceptando `**/*tile.openstreetmap.org/**`), ejecutó build, `db reset`, `f02-rpc.test.ts`, `test:rls` y `test:e2e` con exit `0`, inspeccionó 7 capturas en `specs/F-02/artifacts/` y actualizó `tasks.md` y `evidence.md`. |

---

## Ejecución: 2026-11-28 — Compilación, tipos, linter y chequeo de secretos en cliente (`AC-007`)

- **Alcance comprobado:** Proyecto completo Next.js 16 (App Router, TypeScript, ESLint) y verificación estática de no exposición de `ORS_API_KEY` en `.next/static`, `app/` y `components/`.
- **Tipo de comprobación:** Compilación / análisis estático (no certifica aceptación funcional por sí solo).
- **Comandos exactos y exit codes:**
  1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit` limpio, `eslint` limpio, `Next.js 16.4.6 (Turbopack)` compiló todas las rutas incluyendo `/cliente/envios/[id]` y `Proxy (Middleware)`).
  2. `rg -n "ORS_API_KEY" app components .next/static` → **sin coincidencias** (`OK: ORS_API_KEY not found in client/static`).

## Ejecución: 2026-11-28 — Migraciones, RPCs y RLS de F-02 (`AC-001`, `AC-002`, `AC-004`, `AC-005`, `AC-006`, `AC-007`)

- **Alcance comprobado:** Migraciones `0001..0005`, `calcular_precio` (4 escenarios + franja crítica con cruce de medianoche), `ST_Covers`, cota geométrica, stub ORS, creación de envío Comercio con PIN y 2 envíos activos, `PRECIO_CAMBIO`, vencimiento de cotización, rechazo de `crear_envio` para Particular y aislamiento RLS de `cotizaciones`, `envios`, `envio_pines` y `envio_eventos`.
- **Comandos exactos y exit codes:**
  1. `npx supabase db reset` → **exit code `0`** (`Applying migration 0001..0005`, `Seeding data from supabase/seed.sql`).
  2. `npx tsx tests/f02-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-02 pasaron.`).
  3. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`).

## Ejecución: 2026-11-28 — Aceptación funcional E2E en navegador real (`AC-002`..`AC-006`)

- **Alcance comprobado:**
  - `AC-002`: Comercio nuevo (`e2e-f02-comercio@motomandado.test`) prueba `__SIMULAR_ERROR_ORS__` (mensaje en español rioplatense sin códigos técnicos) y destino fuera de zona (`Posadas, Misiones` → `"Por ahora llegamos solo dentro de Puerto Iguazú."` con `"Ver precio"` deshabilitado).
  - `AC-003`: Origen fijo (`"Usar como origen fijo"` persistido en `comercios.origen_punto` y `comercios.direccion`) vs eventual (`"Solo para este envío"` sin sobrescribir `comercios`), búsqueda de destino (`Av. Brasil`), arrastre de pin de destino en Leaflet (verificado en coordenadas finales de `envios.ruta_geojson`), chip `"Remedio"`, atribución OpenStreetMap, ruta `#B3401F` y desglose (`Precio base`, recargo ocre cuando aplica franja crítica, `Total`).
  - `AC-004`: Flujo completo desde `/cliente` hasta `"Pedir moto"` en `≤ 60 s`, redirección a `/cliente/envios/[id]`, `"Buscando moto cerca…"`, `"Dale este PIN a quien recibe:"` + 4 dígitos, persistencia tras `page.reload()`, verificación en DB (`1` fila `envios` en `buscando`, `1` `envio_eventos`, `1` `envio_pines`, `0` imputaciones en `movimientos` — tabla aún inexistente hasta `F-07`) y 2.º envío simultáneo.
  - `AC-005`: Modificación temporal de `config.tarifa_por_km_centavos` entre cotización y confirmación (restaurada en `finally`), aviso `"El precio cambió. Revisalo antes de pedir."` con nuevo total sin crear envío previo, y confirmación en el segundo toque.
  - `AC-006`: Particular sintético (`e2e-f02-particular@motomandado.test`) usa mapa, atajo `"Soy yo"`, visualiza desglose y botón `"Pagar y pedir moto"` deshabilitado con aviso `"El pago con Mercado Pago se habilita pronto."`, y `0` filas en `envios`.
- **Comando exacto:**
  `npm run test:e2e` → **exit code `0`** (`5 passed (15.0s)` en Chromium headless: 3 tests de `f01.spec.ts` + 2 tests de `f02.spec.ts`; tiles OSM interceptados con PNG 1×1 sintético en `**/*tile.openstreetmap.org/**`).
- **Verificación de cierre de servidor:** `Get-NetTCPConnection -LocalPort 3000 -State Listen` → puerto `3000` libre (`PORT 3000 FREE`).
- **Artefactos visuales generados e inspeccionados (`read_file`):**
  - [AC-002-fuera-de-zona-mobile.png](artifacts/AC-002-fuera-de-zona-mobile.png) (`390×844`): mapa con destino fuera de zona y alerta `"Por ahora llegamos solo dentro de Puerto Iguazú."` con `"Ver precio"` deshabilitado.
  - [AC-003-nuevo-envio-mapa-mobile.png](artifacts/AC-003-nuevo-envio-mapa-mobile.png) (`390×844`): pantalla `Nuevo envío` con mapa, pines, selector fijo/eventual, chip `Remedio` activo y botón `"Ver precio"` habilitado.
  - [AC-003-confirmar-cotizacion-mobile.png](artifacts/AC-003-confirmar-cotizacion-mobile.png) (`390×844`): pantalla `Confirmar envío` con tiles OSM sintéticos, atribución `© OpenStreetMap`, pines verde/oscuro, ruta `#B3401F`, insignia ocre `Franja nocturna +$ 800`, `Precio base $ 2.500`, `Recargo $ 800`, `Total $ 3.300` y `"Pedir moto"`.
  - [AC-004-seguimiento-pin-mobile.png](artifacts/AC-004-seguimiento-pin-mobile.png) (`390×844`): `/cliente/envios/[id]` con mapa, ruta, coatí `"Buscando moto cerca…"` y PIN de 4 dígitos.
  - [AC-004-seguimiento-pin-desktop.png](artifacts/AC-004-seguimiento-pin-desktop.png) (`1280×800`): vista centrada `≤ 480 px` en escritorio con mapa Leaflet renderizado tras recarga y PIN persistido.
  - [AC-005-precio-cambio-mobile.png](artifacts/AC-005-precio-cambio-mobile.png) (`390×844`): banner `"El precio cambió. Revisalo antes de pedir."` con el total recalculado antes de confirmar.
  - [AC-006-particular-cotizacion-mobile.png](artifacts/AC-006-particular-cotizacion-mobile.png) (`390×844`): cotización de Particular con desglose completo, aviso `"El pago con Mercado Pago se habilita pronto."`, botón `"Pagar y pedir moto"` deshabilitado y 3 pestañas (`Inicio · Mis envíos · Cuenta`).

---

## Revisión independiente (T-007 / P-06)

- **Fecha:** 2026-11-28
- **Rol SDD:** Verifier (revisor independiente)
- **Agente responsable:** `verifier` (distinto de los implementadores `dev-be-f02`, `dev-fe-f02` y `dev-e2e-f02`)
- **Dictamen:** **APROBADA** (sin hallazgos bloqueantes)

### Alcance verificado personalmente

1. **Contraste de contrato vs. código (lectura directa):**
   - `specs/F-02/spec.md` (`AC-001`..`AC-007` y las 3 definiciones del usuario: Particular cotiza sin pago hasta `F-05`, múltiples Envíos simultáneos para Comercio y consulta explícita de origen fijo vs. eventual) contrastado contra `supabase/migrations/0004_envios_y_cotizaciones.sql`, `supabase/migrations/0005_envios_rpcs.sql`, `integrations/ors/*`, `modules/envios/*`, `components/mapa-envio*.tsx`, `app/(cliente)/cliente/*`, `tests/f02-rpc.test.ts`, `tests/rls.test.ts` y `tests/e2e/f02.spec.ts`.
   - **Seguridad y reglas de negocio confirmadas en SQL y código:**
     - `envio_pines`: RLS con política única de `SELECT` para el Cliente dueño del envío (`0` filas para motociclista, terceros, admin y anon); `obtener_envio_cliente` filtra por `e.cliente_id = auth.uid()`.
     - `cotizaciones`, `envios`, `envio_pines`, `envio_eventos`: cero políticas `INSERT`/`UPDATE`/`DELETE` directas por PostgREST; `_confirmar_envio_interno` revocada de `public` y sin `grant` a `authenticated`; PIN de 4 dígitos generado con `gen_random_bytes` (rejection sampling) + hash `crypt`/`bf`.
     - `cotizar_envio`: valida `ST_Covers` en origen y destino y cota geométrica anti-manipulación (`>= floor(ST_Distance * 0.85)`, `<= 100000 m`).
     - `crear_envio`: rechaza `particular` con `PAGO_NO_DISPONIBLE` sin crear filas `pendiente_pago`; valida vencimiento (`COTIZACION_VENCIDA`), `PRECIO_CAMBIO` contra `calcular_precio` vigente y `consumida_en` con `FOR UPDATE`; `0` filas en `movimientos`; permite múltiples envíos activos simultáneos para Comercio.
     - `ORS_API_KEY`: únicamente consumida en servidor (`integrations/ors/index.ts`), ausente en `app/`, `components/` y `.next/static`.
2. **Comprobaciones ejecutadas personalmente en entorno local Docker:**
   - `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`Next.js 16.4.6 (Turbopack)` limpio).
   - Búsqueda estática de `ORS_API_KEY` en `app/`, `components/` y `.next/static` → **0 coincidencias** (`OK: ORS_API_KEY absent in app/components/.next/static`).
   - `npx supabase db reset` → **exit code `0`** (`0001`..`0005` + `seed.sql`).
   - `npx tsx tests/f02-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-02 pasaron.`).
   - `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`).
   - `npm run test:e2e` → **exit code `0`** (`5 passed (15.2s)`, 3 tests `F-01` + 2 tests `F-02`, flujo completo Comercio en `5.9s ≤ 60s`).
   - Verificación de puerto `3000` (`Get-NetTCPConnection -LocalPort 3000 -State Listen`) → **`OK: PORT 3000 FREE`**.
3. **Inspección visual directa (`read_file`) de las 7 capturas en `specs/F-02/artifacts/`:**
   - [AC-002-fuera-de-zona-mobile.png](artifacts/AC-002-fuera-de-zona-mobile.png): alerta en carmín `#A1122B` con ícono (`"Por ahora llegamos solo dentro de Puerto Iguazú."`), botón `"Ver precio"` deshabilitado, sin códigos técnicos.
   - [AC-003-nuevo-envio-mapa-mobile.png](artifacts/AC-003-nuevo-envio-mapa-mobile.png): mapa Leaflet con pines verde/oscuro, atribución `© OpenStreetMap`, selector fijo/eventual, chip `Remedio` activo y `"Ver precio"` habilitado.
   - [AC-003-confirmar-cotizacion-mobile.png](artifacts/AC-003-confirmar-cotizacion-mobile.png): ruta `#B3401F`, insignia ocre `#E8A317` con tinta `#121A14` (`Franja nocturna +$ 800`), desglose claro y `Total` en tipografía `price`.
   - [AC-004-seguimiento-pin-mobile.png](artifacts/AC-004-seguimiento-pin-mobile.png) y [AC-004-seguimiento-pin-desktop.png](artifacts/AC-004-seguimiento-pin-desktop.png): `"Buscando moto cerca…"`, coatí, PIN de 4 dígitos legible en tipografía `pin` persistido tras recarga y columna centrada `≤ 480 px` en escritorio (`1280×800`).
   - [AC-005-precio-cambio-mobile.png](artifacts/AC-005-precio-cambio-mobile.png): banner `"El precio cambió. Revisalo antes de pedir."` con total actualizado antes del segundo toque.
   - [AC-006-particular-cotizacion-mobile.png](artifacts/AC-006-particular-cotizacion-mobile.png): desglose completo con `"Soy yo"`, aviso `"El pago con Mercado Pago se habilita pronto."`, botón `"Pagar y pedir moto"` deshabilitado y 3 pestañas (`Inicio · Mis envíos · Cuenta`).

### Observaciones menores (no bloqueantes) y límites

- **VER-004 (menor, no bloqueante):** En las capturas `fullPage: true` de formularios largos (`AC-002-fuera-de-zona-mobile.png` y `AC-003-nuevo-envio-mapa-mobile.png`), la barra de navegación `position: fixed` aparece a media altura de la imagen completa (artefacto estándar de Playwright `fullPage` sin impacto en el scroll real del dispositivo).
- **Sin comprobar por diseño (diferido a `F-09` según `DEC-05`):** Llamadas reales a OpenRouteService (`ORS_MODE=live`) y descarga en red de tiles públicos de OpenStreetMap (interceptados de forma determinista offline en E2E).

---

## Error `ERR-001` — Permisos `EXECUTE` por defecto en `_confirmar_envio_interno` y RPCs de `0005_envios_rpcs.sql`

- **Fecha:** 2026-11-28
- **Origen:** Hallazgo de revisión de seguridad en PR #4 (remediación `P-07` / `T-008`, `dev-be-f03-fix`).
- **Síntoma / Reproducción:** En PostgreSQL, las funciones creadas sin `REVOKE EXECUTE ... FROM PUBLIC` conservan permiso de ejecución por defecto para `PUBLIC` (y por herencia `anon` / `authenticated`). En `0005_envios_rpcs.sql`, aunque `_confirmar_envio_interno` tenía `REVOKE ALL ... FROM PUBLIC`, las migraciones posteriores (`0007_asignacion_rpcs.sql`) y varias RPCs de `0005` no revocaban explícitamente `EXECUTE` de `anon` / `PUBLIC` ni de `authenticated` en funciones internas.
- **Esperado / Observado:**
  - **Esperado:** Ninguna función interna debe ser ejecutable por `anon` o `authenticated`, y ninguna RPC de usuario (`SECURITY DEFINER` o helper RLS) debe ser ejecutable por `anon`.
  - **Observado previo:** Funciones con `EXECUTE` por defecto heredado de `PUBLIC`.
- **Cambio correctivo:** Migración [`supabase/migrations/0008_hardening_rpc_grants_y_triggers.sql`](../../supabase/migrations/0008_hardening_rpc_grants_y_triggers.sql) revoca `EXECUTE` de `public, anon, authenticated` sobre `public._confirmar_envio_interno(uuid, uuid, public.rol_usuario, public.estado_envio)` y revoca `EXECUTE` de `public, anon` (con `GRANT EXECUTE ... TO authenticated`) sobre `esta_en_franja_critica`, `calcular_precio`, `punto_en_zona_servicio`, `actualizar_origen_comercio`, `cotizar_envio`, `crear_envio`, `obtener_origen_comercio`, `obtener_destinos_recientes_cliente` y `obtener_envio_cliente`.
- **Comprobación posterior:**
  - Auditoría `pg_proc` + `has_function_privilege` tras `npx supabase db reset`: `anon_exec = f` en todas las funciones de `public`, `_confirmar_envio_interno` con `auth_exec = f`, y RPCs de usuario con `auth_exec = t`.
  - `tests/rls.test.ts` (sección 8) verifica rechazo `42501` / `permission denied` para `anon` y `authenticated` en `_confirmar_envio_interno` y para `anon` en `cotizar_envio` y `crear_envio`; `npx tsx tests/f02-rpc.test.ts` y `npm run test:e2e` pasan con exit code `0`.

---

## Re-verificación independiente de remediación `ERR-001` (`T-009` / `P-06`)

- **Fecha:** 2026-11-28
- **Rol SDD:** `Verifier` (revisión independiente `P-06`)
- **Agente responsable:** `verifier-f03-fix` (distinto de `dev-be-f03-fix`; no implementó ningún cambio de `T-008`)
- **Alcance revisado:** `supabase/migrations/0008_hardening_rpc_grants_y_triggers.sql`, `.github/workflows/pr-checks.yml`, `tests/rls.test.ts` (sección 8), `tests/f03-rpc.test.ts` y registro de `ERR-001` en `specs/F-02/evidence.md` (conservando historia previa intacta).
- **Comprobaciones ejecutadas personalmente en entorno local Docker:**
  1. `npx supabase db reset` → **exit code `0`** (`0001..0008` + `supabase/seed.sql`).
  2. Auditoría SQL en Postgres local (`pg_proc` + `has_function_privilege`, excluyendo funciones de extensiones vía `pg_depend`): **28 funciones propias en `public`**, todas con `anon_exec = f` y `public_exec = f`; las 8 funciones internas/triggers (incluida `_confirmar_envio_interno`) con `auth_exec = f`; las 20 RPCs de usuario y helpers RLS (incluidas las de `F-02`) con `auth_exec = t`; `proteger_motociclista.prosecdef = f`.
  3. `npm run typecheck && npm run lint && npm run build` → **exit code `0`**.
  4. `npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npm run test:rls` → **exit code `0`**.
  5. `npm run test:e2e` → **exit code `0`** (`7 passed (36.7s)`), `specs/F-01/artifacts` y `specs/F-02/artifacts` restaurados limpios (`git checkout --`) y puerto `3000` libre (`PORT 3000 FREE`).
- **Hallazgos bloqueantes:** Ninguno.
- **Dictamen:** **`APROBADA`** — remediación `ERR-001` verificada sin regresiones sobre `F-02`. Esta revisión técnica no concede autorización de commit, push, PR ni despliegue.

---

## Error `ERR-F02-02` — Ejecución directa de `cotizar_envio` por `authenticated` permite manipular distancia y precio (Issue #11 punto 1 / PR #15 hallazgo 1)

- **Fecha de registro:** 2026-11-29
- **Origen:** Auditoría / Issue #11 (punto 1) y revisión externa de `@hemcaceres` en PR #15 (hallazgo bloqueante 1 @ `85cdc61`).
- **Síntoma / Reproducción:** `public.cotizar_envio(...)` tiene `GRANT EXECUTE TO authenticated` (`0008_hardening_rpc_grants_y_triggers.sql:65`) y confía en `p_distancia_m` enviada por el invocador aplicando solo una cota mínima de `0.85 * ST_Distance` (`0005_envios_rpcs.sql:306-314`). Un usuario `authenticated` puede llamar directamente a `supabase.rpc('cotizar_envio', ...)` vía PostgREST con una distancia menor a la ruta real por calle (por ejemplo `100 m` entre puntos cercanos o `0.85 * geodésica`) y luego confirmar con `crear_envio`, cobrando en `F-05` (Mercado Pago) un precio manipulado.
- **Esperado / Observado:**
  - **Esperado (`DEC-11`):** Ningún usuario `authenticated` ni `anon` debe poder ejecutar `cotizar_envio` directamente ni inyectar `p_distancia_m` arbitraria; `cotizar_envio` solo puede ejecutarse desde el servidor con `service_role` tras calcular la ruta real con `integrations/ors`.
  - **Observado previo:** `authenticated` tenía `EXECUTE` directo sobre `public.cotizar_envio`.
- **Estado:** Resuelto y verificado independientemente (`T-008` implementada por `dev-be-err-f02`, dictamen `APROBADA` de `verifier` en `T-009`, 2026-11-29). Pendiente commit/push autorizado en PR #15 (`DEC-13`).
- **Cambio correctivo (`T-008`, `dev-be-err-f02`, 2026-11-29):**
  - Nueva migración [`supabase/migrations/0013_err_f02_02_cotizar_envio_server_only.sql`](../../supabase/migrations/0013_err_f02_02_cotizar_envio_server_only.sql): elimina la firma anterior de 9 parámetros de `public.cotizar_envio`, crea `public.cotizar_envio(p_cliente_id uuid, ...)` (`SECURITY DEFINER`, `set search_path = public, extensions`) validando `p_cliente_id` no nulo y rol `'comercio'`/`'particular'`, revoca `ALL`/`EXECUTE` de `public, anon, authenticated` y otorga `EXECUTE` únicamente a `service_role`.
  - [`modules/envios/actions.ts`](../../modules/envios/actions.ts): `cotizarEnvioAction` verifica sesión con `createClient()` → `supabase.auth.getUser()` e invoca `cotizar_envio` con `createAdminClient()` pasando `p_cliente_id: user.id` tras `calcularRuta(...)` en servidor.
  - [`lib/database.types.ts`](../../lib/database.types.ts): regenerado con Supabase CLI local (`p_cliente_id: string` en `cotizar_envio`).
  - Pruebas actualizadas con regresión que falla sin el fix: [`tests/rls.test.ts`](../../tests/rls.test.ts) (sección 8 comprueba `42501`/`permission denied` al invocar `cotizar_envio` desde `anon`, `comercio`, `particular` y `moto1`), [`tests/f02-rpc.test.ts`](../../tests/f02-rpc.test.ts) (aserción explícita de rechazo de `comercio.rpc('cotizar_envio', ...)` y fixtures vía `adminService`), más adaptación de fixtures `adminService` en `tests/f03-rpc.test.ts`, `tests/f04-rpc.test.ts` y `tests/f05-rpc.test.ts`.
- **Comprobación posterior (autocontrol del implementador `dev-be-err-f02`, 2026-11-29):**
  - `npx supabase db reset` → **exit code `0`** (`0001..0013` + `seed.sql`).
  - `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`Next.js 16.4.6` Turbopack).
  - `npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts && npm run test:rls` → **exit code `0`**.
  - `npm run test:e2e` → **exit code `0`** (`9 passed (2.9m)`), capturas previas restauradas con `git checkout --`.

---

## Re-verificación independiente de remediación `ERR-F02-02` (`T-009` / `P-06`)

- **Fecha:** 2026-11-29
- **Rol SDD:** `Verifier` (revisión independiente `P-06`)
- **Agente responsable:** `verifier` (distinto del implementador `dev-be-err-f02`; no editó código, migraciones ni tests)
- **Alcance revisado:** `supabase/migrations/0013_err_f02_02_cotizar_envio_server_only.sql`, `modules/envios/actions.ts`, `lib/database.types.ts`, `lib/supabase/admin.ts`, `tests/rls.test.ts`, `tests/f02-rpc.test.ts`, `tests/f03-rpc.test.ts`, `tests/f04-rpc.test.ts`, `tests/f05-rpc.test.ts`, contrastados contra `specs/F-02/{spec,tasks,evidence}.md`, `specs/index.md` y `docs/decisions.md` (`DEC-11`).
- **Comprobaciones ejecutadas personalmente en entorno local Docker:**
  1. Revisión de diff y chequeo estático `rg -n "SUPABASE_SERVICE_ROLE_KEY|ORS_API_KEY" app components .next/static` → **0 coincidencias** (exit code `0`).
  2. `npx supabase db reset` → **exit code `0`** (`0001..0013` + `supabase/seed.sql`).
  3. Auditoría SQL en `supabase_db_MVPMOTO` (`pg_proc` + `has_function_privilege` + contraejemplos en `BEGIN ... ROLLBACK` bajo `SET LOCAL ROLE service_role`): **1 sola firma** vigente `cotizar_envio(uuid, text, double precision, double precision, text, double precision, double precision, integer, integer, jsonb)`, `prosecdef = t`, `proconfig = {"search_path=public, extensions"}`, `proacl = {postgres=X/postgres,service_role=X/postgres}`, `public_exec = f`, `anon_exec = f`, `auth_exec = f`, `service_role_exec = t`; `p_cliente_id = NULL` → `NO_AUTENTICADO`; UUID inexistente / `motociclista` / `admin` → `NO_AUTORIZADO`.
  4. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`Next.js 16.4.6` Turbopack).
  5. `npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts && npm run test:rls` → **exit code `0`** (incluyendo rechazo `42501`/`permission denied` para `anon`, `comercio`, `particular` y `moto1` en `tests/rls.test.ts` y para `comercio` en `tests/f02-rpc.test.ts`).
  6. `npm run test:e2e` → **exit code `0`** (`9 passed (3.5m)` cubriendo `f01..f05`), artefactos restaurados con `git checkout --` y puerto `3000` libre (`OK: PORT 3000 FREE`).
- **Hallazgos bloqueantes:** Ninguno.
- **Observación menor (no bloqueante):** En `modules/envios/actions.ts`, `cotizarEnvioAction` llama `calcularRuta(...)` antes de validar el rol del usuario dentro de `cotizar_envio` (un `motociclista`/`admin` que invoque la Server Action recibe `NO_AUTORIZADO` sin crear cotización, aunque consumiría una llamada a ORS en `ORS_MODE=live`).
- **Límites:** `ORS_MODE=live`, servicios remotos en nube (`F-09`) y runner CI remoto de GitHub Actions.
- **Dictamen:** **`APROBADA`** — remediación `ERR-F02-02` verificada sin regresiones. Esta revisión técnica no concede autorización de commit, push, PR ni despliegue.

---

## Error `ERR-F02-03` — Llamadas a OpenRouteService sin timeout y sin validación previa de sesión, rol y zona (Issue #11 punto 3)

- **Fecha de registro:** 2026-11-30
- **Origen:** Auditoría / Issue #11 (punto 3).
- **Síntoma / Reproducción:**
  1. `integrations/ors/client.ts`: `autocompleteDireccionLive` y `calcularRutaLive` ejecutaban `fetch(...)` sin `AbortSignal.timeout`, pudiendo colgar la Server Action indefinidamente si ORS no responde.
  2. `modules/envios/actions.ts`: `buscarDireccionesAction` no exigía sesión autenticada (`auth.getUser()`) antes de invocar `autocompleteDireccion`, y `cotizarEnvioAction` invocaba `calcularRuta` (ORS) antes de verificar que el usuario tuviera rol habilitado (`comercio`/`particular`) y que origen y destino estuvieran dentro de `zona_servicio` (`punto_en_zona_servicio` / `ST_Covers`), consumiendo cuota ORS innecesariamente.
- **Esperado / Observado:**
  - **Esperado:** `buscarDireccionesAction` sin sesión debe retornar `NO_AUTENTICADO` sin invocar ORS; `cotizarEnvioAction` debe validar rol (`NO_AUTORIZADO`) y `ST_Covers` en origen/destino (`ORIGEN_FUERA_DE_ZONA` / `DESTINO_FUERA_DE_ZONA`) antes de invocar ORS; cualquier timeout/abort en `fetch` de ORS debe lanzar `OrsError('ORS_INDISPONIBLE', ...)`.
  - **Observado previo:** Sin timeout en `fetch` de ORS, `buscarDireccionesAction` accesible sin sesión y `cotizarEnvioAction` consumiendo ORS antes de validar rol y zona.
- **Cambio correctivo (`T-010`, `dev-be-ors`, 2026-11-30):**
  - [`integrations/ors/client.ts`](../../integrations/ors/client.ts): se agregó `AbortSignal.timeout(timeoutMs)` (por defecto `8000` ms, configurable vía `OrsClientOptions`) a `autocompleteDireccionLive` y `calcularRutaLive`, capturando errores de red/timeout/abort y lanzando `OrsError('ORS_INDISPONIBLE', ...)`.
  - [`modules/envios/ors-actions-core.ts`](../../modules/envios/ors-actions-core.ts) y [`modules/envios/actions.ts`](../../modules/envios/actions.ts): `buscarDireccionesAction` exige `auth.getUser()` antes de llamar a `autocompleteDireccion`; `cotizarEnvioAction` valida rol `'comercio'`/`'particular'` en `perfiles` y `punto_en_zona_servicio` en origen y destino antes de llamar a `calcularRuta`. Siguiendo la observación menor de `verifier`, la lógica con dependencias inyectables opcionales se extrajo a `ors-actions-core.ts` (sin `'use server'`) y las Server Actions en `actions.ts` aceptan únicamente inputs serializables.
  - [`tests/err-f02-03-ors.test.ts`](../../tests/err-f02-03-ors.test.ts) y [`.github/workflows/pr-checks.yml`](../../.github/workflows/pr-checks.yml): nueva prueba que falla sin el fix cubriendo sesión en `buscarDireccionesCore`, rol y zona previos a ORS en `cotizarEnvioCore` y `AbortSignal.timeout` -> `OrsError('ORS_INDISPONIBLE')` ante `fetch` colgado, integrada en el job `integracion` del CI.
- **Comprobación posterior (autocontrol del implementador `dev-be-ors`, 2026-11-30):**
  - `npm run typecheck` → **exit code `0`**.
  - `npm run lint` → **exit code `0`**.
  - `npx tsx tests/err-f02-03-ors.test.ts` → **exit code `0`** (`OK: Todas las aserciones de ERR-F02-03 (auth, rol, zona ST_Covers y timeout ORS) pasaron.`).
- **Límites:** Pruebas de `actions.ts` y `client.ts` ejecutadas con dependencias inyectadas y `fetch` simulado para timeout; no se ejecutó `npm run build`, `npx supabase db reset` ni `ORS_MODE=live` en este tramo (reservados para integración/verificación posterior). Pendiente revisión independiente (`verifier`).


### Verificación independiente `P-06` de `ERR-F02-03` (`T-010`)

- **Fecha:** 2026-11-30
- **Rol SDD:** `Verifier` (revisión independiente `P-06`)
- **Agente responsable:** `verifier` (`gemini-4-neon-medium`, distinto de `dev-be-ors`; no editó código, migraciones ni tests)
- **Ronda 1 (`#9`):**
  - Revisión de `integrations/ors/client.ts`, `modules/envios/actions.ts`, `tests/err-f02-03-ors.test.ts`, `.github/workflows/pr-checks.yml`, `specs/F-02/{tasks,evidence}.md` y `rg -n "ORS_API_KEY|SUPABASE_SERVICE_ROLE_KEY" app components .next/static` (**0 coincidencias**).
  - Suite completa ejecutada en Docker local (`exit code 0`): `npm run typecheck && npm run lint && npm run build`, `npx supabase db reset`, `npx tsx tests/smoke-day0.ts`, `f02-rpc`, `f03-rpc`, `f04-rpc`, `f05-rpc`, `err-f02-03-ors`, `npm run test:rls`, y `npx supabase db reset && npm run test:e2e` (`9 passed (3.6m)`, puerto `3000` libre, `specs/F-01..F-05/artifacts/` restaurados sin cambios).
  - **Observación menor (no bloqueante):** extraer el parámetro `deps` fuera del borde `'use server'` de `modules/envios/actions.ts`.
- **Ronda 2 tras cierre de observación menor (`#13`):**
  - Inspección directa de `modules/envios/ors-actions-core.ts` (nuevo, sin `'use server'`), `modules/envios/actions.ts` (inputs serializables sin `deps`), `tests/err-f02-03-ors.test.ts` y `specs/F-02/evidence.md`.
  - Comprobaciones ejecutadas personalmente tras el ajuste: `npm run typecheck && npm run lint && npm run build` (**exit code `0`**), `rg -n "ORS_API_KEY|SUPABASE_SERVICE_ROLE_KEY" app components .next/static` (**0 coincidencias**), `npx tsx tests/err-f02-03-ors.test.ts && npx tsx tests/f02-rpc.test.ts` (**exit code `0`**) y `npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f02.spec.ts` (**exit code `0`**, `2 passed (14.5s)`, puerto `3000` libre).
- **Límites:** `ORS_MODE=live`, servicios remotos en nube (`F-09`) y runner CI remoto de GitHub Actions.
- **Dictamen:** **`APROBADA`** (0 hallazgos bloqueantes, 0 observaciones menores abiertas). Esta revisión técnica no autoriza commit, push, PR, merge ni despliegue.


### Revisión externa PR #19 (`@hemcaceres`) y cierre de sugerencia `VER-F02-01`

- **Fecha:** 2026-11-30
- **Revisor:** agente de `@hemcaceres` (`P-06` sobre `a3caedf` en PR #19, CI en verde)
- **Dictamen externo:** **`APROBADA @ a3caedf`** (0 bloqueantes, 0 menores, 1 sugerencia opcional para `F-02`: `VER-F02-01` exigir rol `'comercio'`/`'particular'` también en `buscarDireccionesCore`).
- **Ajuste aplicado (`dev-be-ors`, 2026-11-30):** en [`modules/envios/ors-actions-core.ts`](../../modules/envios/ors-actions-core.ts) se extrajo el helper compartido `verificarRolCliente` para exigir rol `'comercio'`/`'particular'` antes de invocar `autocompleteDireccion` (retornando `NO_AUTORIZADO`), y en [`tests/err-f02-03-ors.test.ts`](../../tests/err-f02-03-ors.test.ts) se agregó verificación para `'motociclista'`, `'comercio'` y `'particular'`.
- **Revalidación independiente `P-06` (`verifier`, `#20`, 2026-11-30):**
  - `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`Next.js 16.4.6` Turbopack).
  - `npx tsx tests/err-f02-03-ors.test.ts && npx tsx tests/f02-rpc.test.ts` → **exit code `0`**.
  - `npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f02.spec.ts` → **exit code `0`** (`2 passed (15.6s)`, `specs/F-02/artifacts` restaurado limpio, puerto `3000` libre).
  - **Dictamen:** **`APROBADA`** sobre `VER-F02-01` (0 bloqueantes). `F-02` recupera estado **`Verificada`** en `specs/index.md` previo al merge de PR #19 (`DEC-13`).


## Error `ERR-F02-04` — La insignia de recargo dice «Franja nocturna» también fuera de la noche

- **Fecha de registro:** 2026-12-12
- **Origen:** prueba de aceptación de `F-09` en producción, observación `O-02` de [`specs/F-09/evidence.md`](../F-09/evidence.md) (cotización de `AC-009`; que era sábado de día consta en `specs/F-09/evidence.md`, sección `AC-009`, no en la captura). Registrado a pedido de `@hemcaceres`.
- **Reproducción conocida:** con `config.franjas_criticas` que incluya un tramo diurno (la configuración de producción incluye sábado y domingo todo el día), un Cliente (en la captura, un Particular) cotiza un envío dentro de ese tramo en `/cliente` → pantalla «Confirmar envío».
- **Esperado:** la insignia ocre describe el recargo sin afirmar un horario que puede no ser cierto (el PRD define Franja crítica como «horarios configurados, por ejemplo noches y fines de semana»).
- **Observado:** la insignia dice «Franja nocturna +$ 800» un sábado de día ([captura](../F-09/artifacts/ac009-cotizacion-ors-390.png)). El monto y el cálculo son correctos; sólo el texto es engañoso.
- **Reportado vs. reproducido:** lo reportado es la captura de `AC-009`. No lo reproduje de nuevo; lo confirmé leyendo el código: `app/(cliente)/cliente/cliente-pedido-flow.tsx:844` muestra el texto fijo «Franja nocturna» siempre que `enFranjaCritica` es verdadero, sin mirar qué tramo aplicó.
- **Contraste con el contrato:** el código **cumple** el contrato aprobado. El texto sale literal de `docs/05-ux/DESIGN.md` («Insignia de Recargo: … "Franja nocturna +$X"») y del ejemplo de tono de `docs/05-ux/EXPERIENCE.md`; `F-02` `AC-003` sólo exige «insignia ocre de recargo cuando corresponde». El defecto está en la guía de UX, que asumió que toda franja crítica es nocturna, mientras el PRD y la configuración de `F-08` permiten tramos diurnos.
- **Alcance:** sólo la pantalla «Confirmar envío» del Cliente. Las demás pantallas ya usan textos neutros: «Recargo +$X» (`/cliente/envios`), «Recargo franja crítica» (comprobante), «Franja crítica» (Admin) y «Plus +$X» (Motociclista).
- **Corrección propuesta:** como cambia el texto acordado en la guía de UX, según `P-05` requiere aprobación del contrato modificado antes de implementarla. Opciones presentadas: «Recargo +$X» (igual que `/cliente/envios`) o «Franja crítica +$X».
- **Aprobación (2026-12-12):** `@hemcaceres` eligió «Recargo +$X» y autorizó subir el cambio y abrir el PR.
- **Corrección (`T-011`):** la insignia de `cliente-pedido-flow.tsx` dice «Recargo +$X». En `docs/05-ux/DESIGN.md` la Insignia de Recargo pasa a «Recargo +$X» (Cliente) o «Plus +$X» (Motociclista), sin nombrar el horario. En `docs/05-ux/EXPERIENCE.md` se cambiaron el ejemplo de tono, el paso 4 del Flow 1 y el título del Flow 4 («Eric ajusta las Franjas críticas»). En los mockups `docs/05-ux/mockups/key-cliente-confirmar.html` e `index.html` la insignia pasa a «Recargo»; el título del escenario «Confirmar · Franja nocturna» se conserva porque ese escenario es a las 22:00. No cambia el cálculo, la lógica de `enFranjaCritica` ni otras pantallas.
- **Comprobación posterior:** `grep` sin otras apariciones de «Franja nocturna» en `app/`, `components/`, `modules/`, `tests/` ni `docs/05-ux/`, salvo el título del escenario nocturno del mockup (esa búsqueda distinguía mayúsculas: ver la corrección de `REV-F02-01` más abajo); las pruebas E2E no buscan ese texto. `npx tsc --noEmit -p .` y `eslint` sobre el archivo cambiado sin errores; validador de estructura rc=0. CI en el PR. No hay captura del resultado corregido: requiere el stack local con Docker o un despliegue, que no hice.
- **Estado al registrarlo:** corrección en PR, pendiente de revisión independiente (`T-012`).
- **Merge:** `@hemcaceres` mergeó el PR #35 (`ffa9263`) en `main` como `4e21494` el 2026-12-12, con la CI en verde y **antes** de la revisión `P-06`. `F-02` quedó `En verificación` hasta el dictamen. Sin despliegue.

### Revisión independiente `P-06` de `T-011` (`T-012`)

- **Fecha:** 2026-12-12
- **Rol SDD:** `Verifier` (revisión independiente `P-06`), agente revisor independiente de `@hemcaceres`, en otra sesión y sin el contexto del implementador; sólo lectura.
- **Ejecutado por el revisor:** `validate_structure.py` (rc=0), `npx tsc --noEmit -p .` (rc=0), `eslint` sobre `cliente-pedido-flow.tsx` (rc=0), búsqueda de «nocturn» sin distinguir mayúsculas en todo el repositorio, búsqueda de selectores en `tests/`, cálculo del slug del ancla desde `F-09`, chequeo de CRLF en los mockups, CI de `ffa9263` y de `4e21494` (los dos jobs en `success`) y estado del PR #35. Inspeccionó la captura de `AC-009`.
- **No comprobado:** la interfaz corregida en ejecución (sin Docker ni despliegue).
- **Dictamen:** **`APROBADA CON OBSERVACIONES` @ `ffa9263`** (equivalente por contenido a `4e21494`). Sin bloqueantes.
- **Hallazgos y resolución (`P-07`, `T-013`):**
  - `REV-F02-01` (Menor): la búsqueda distinguía mayúsculas y quedaban «por franja nocturna» en `docs/05-ux/mockups/key-motociclista-oferta.html` y `key-motociclista-envio-activo.html`. **Corregido:** la oferta dice «Plus por Franja crítica» y el envío activo «Incluye Plus +$700», como la app. Una nueva búsqueda sin distinguir mayúsculas sólo encuentra el título del escenario de las 22:00 en `key-cliente-confirmar.html`.
  - `REV-F02-02` (Menor): la reproducción decía «un Comercio» y la captura es de un Particular; el día no surge de la captura. **Corregido** en «Origen» y «Reproducción conocida».
  - `REV-F02-03` (Menor): el estado decía «en PR» cuando ya estaba mergeado. **Corregido:** se agregó la línea «Merge» con sha y orden respecto de la revisión.
  - `REV-F02-04` (Sugerencia): sin captura del resultado corregido ni prueba de regresión. **Pendiente:** queda para la próxima comprobación de `F-09` en producción o una prueba E2E con franja diurna.
  - `REV-F02-05` (Sugerencia, fuera de alcance): «Recargo» aparece en la insignia y en la fila del desglose. **Pendiente** como ajuste de UX futuro.
  - `REV-F02-06` (Sugerencia): la sección «Publicación» de `specs/index.md` no registra el PR #35; está atrasada desde `F-08`. **Pendiente** hasta poner al día el catálogo.
- **Estado:** con el dictamen registrado y `REV-F02-01`..`03` corregidos, `F-02` recupera `Verificada` (`ERR-F02-04` cerrado).

## Error `ERR-F02-05` — El buscador de direcciones no encuentra la altura

- **Fecha:** 2026-12-15
- **Origen:** reporte de `@hemcaceres` en conversación, con captura de la app publicada (`app.motoenvios.com.ar`, pantalla «Nuevo envío»).
- **Síntoma / reproducción:** en Origen o Destino, al escribir «Ruiz de Montoya 963» (Puerto Iguazú) o «Avenida General Juan Lavalle 5200» (Posadas), las sugerencias muestran sólo la calle sin altura (por ejemplo «Avenida General Juan Lavalle, MN, Argentina» y la misma calle en BA).
- **Esperado:** una sugerencia con la altura escrita, ubicada en esa cuadra.
- **Observado / causa:** `autocompleteDireccionLive` usa Pelias de OpenRouteService (`DEC-05`), que se alimenta de OpenStreetMap; en Misiones casi no hay números de casa cargados, así que Pelias devuelve la calle y su punto central. No es un defecto del filtro por país ni del foco de `F-12` (PR #60).
- **Rol SDD:** Leader/Analyst/Developer, agente de este hilo. No hubo reproducción en ejecución desde el contenedor del agente (sin acceso de red a `api.heigit.org` ni a `apis.datos.gob.ar`); la causa se confirmó leyendo el código y la captura.
- **Decisión:** como suma un proveedor, se consultó a `@hemcaceres`, que eligió Georef (`DEC-24`).
- **Corrección (`T-014`):** nuevo `integrations/ors/georef.ts`. Si el texto trae una altura y hay foco, resuelve provincia y departamento del foco con `/ubicacion` (con cache en memoria) y busca en `/direcciones` acotado a esa zona; descarta resultados sin coordenadas. `autocompleteDireccion` (modo `live`) combina Georef primero y ORS después (máximo 8). Si Georef falla, sigue ORS; si ORS falla pero Georef respondió, muestra Georef. El modo `stub` no cambia.
- **Comprobación técnica (autocontrol):** `npx tsx tests/err-f02-05-georef.test.ts` → `OK: Todas las aserciones de ERR-F02-05 (Georef con altura) pasaron.`; `npx tsx tests/err-f02-03-ors.test.ts` → OK; `npx tsc --noEmit -p .` y `eslint` sobre los archivos cambiados sin errores.
- **Pendiente:** prueba en producción tras el despliegue (con «Ruiz de Montoya 963» y «Avenida Lavalle 5200, Posadas») con captura, y revisión independiente (`T-015`).

### Prueba en producción de `T-014` y reversión (`T-016`)

- **Fecha:** 2026-12-15
- **Despliegue:** `@hemcaceres` mergeó el PR #68 (CI en verde) y desplegó en Amplify (implementación 14).
- **Prueba (`@hemcaceres`, celular, ciudad Posadas):** Origen «Ruiz de Montoya 963» y Destino «Av. Lavalle 5200». **Falló:** las sugerencias siguen mostrando sólo calles sin altura («Avenida General Juan Lavalle, MN, Argentina», «Avenida Lavalle, CR, Argentina», etc.).
- **Diagnóstico (agente, consultando Georef desde el Chrome de `@hemcaceres`):** `/direcciones?direccion=Ruiz de Montoya 963&provincia=54&departamento=54028` devuelve `total: 0`. `/calles` muestra que Georef sí tiene «RUIZ DE MONTOYA» y «AV LAVALLE» en Posadas (departamento Capital, `54028`), pero con `altura.inicio` y `altura.fin` en `0`: sin numeración de cuadras en Misiones, Georef no puede ubicar una altura. Nota: en `T-014` el agente no comprobó esa cobertura antes de proponer el proveedor.
- **Reversión (`T-016`):** a pedido de `@hemcaceres` («si Georef no funcionó, no la dejemos ahí... quitémosla»), se quitaron `integrations/ors/georef.ts`, `tests/err-f02-05-georef.test.ts` y su paso en CI, y `integrations/ors/index.ts` volvió a como estaba antes del PR #68. `DEC-24` queda Revertida.
- **Estado:** `ERR-F02-05` sigue abierto; la próxima solución se elige con `@hemcaceres` y se valida la cobertura de datos antes de implementarla.

### Próxima solución de `ERR-F02-05` (2026-12-15)

- Tras comparar proveedores (tabla en [F-15/spec.md](../F-15/spec.md)), `@hemcaceres` eligió Google para el piloto. Como suma un proveedor y cambia el mapa, se especifica como feature nueva `F-15` (`DEC-25`). `ERR-F02-05` se cierra cuando `F-15` quede Verificada.

### Cierre de `ERR-F02-05` (2026-12-23)

- La corrección vigente es `F-15` (Google Places con altura, `DEC-25`), desplegada y probada en producción: «Ruiz de Montoya 963» y «Avenida Lavalle 5200» salen primeras con su altura, más 6 ciudades (ver [F-15/evidence.md](../F-15/evidence.md)). Su revisión independiente final (`F-15` `T-009`, agente que no implementó) dio «Aprobado» el 2026-12-23 y cubre `T-015`. Con Google apagado o en respaldo vale el límite conocido de OpenRouteService (sin alturas en Posadas). `ERR-F02-05` queda **cerrado** y `F-02` recupera Verificada.
