# F-01 — evidencia

Historia de actividades, cambios, errores, ejecuciones y revisiones de `F-01` (Base PWA, esquema núcleo, autenticación OTP y registro de cuentas). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Verificación de reserva colaborativa

- **Fecha:** 2026-11-28
- **Responsable de comprobación:** `dev-e2e-f01` (con base en el catálogo consultado antes y después de la aceptación).
- **Fuente consultada:** `specs/index.md` (fuente única compartida del proyecto, modalidad colaborativa acordada en `docs/project.md`).
- **Resultado de observación:** **Reserva confirmada en la fuente consultada** — `F-01` figura única, sin duplicados, con estado `En implementación`, responsable `coordinator` / `dev-*-f01`, aprobación humana explícita registrada en `specs/F-01/spec.md` (2026-11-28) y preservación intacta de `F-02`..`F-09`.

## Registro de actividades por rol (2026-11-28)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-11-28 | Implementación BE (`T-001`, `T-002`, `T-006`) | Developer (Backend / DB) | `dev-be-f01` | Inicializó Next.js 16 + Tailwind/shadcn + PWA (`app/manifest.ts`, `proxy.ts`, `app/api/health/dispatch/route.ts`), migraciones `0001..0003`, `supabase/seed.sql` sintético, `lib/database.types.ts`, `tests/rls.test.ts` y `tests/smoke-day0.ts` sobre Supabase Docker local. |
| 2026-11-28 | Implementación FE (`T-003`, `T-004`, `T-005`) | Developer (Frontend / Actions) | `dev-fe-f01` | Implementó `modules/cuentas/*`, `components/*`, `/ingresar` (OTP sin restricción de 6 dígitos), `/elegir-rol` (Comercio, Particular, Motociclista con subida a `dni-documentos`), shells `/cliente`, `/motociclista` y `/admin`, y cierre de sesión. |
| 2026-11-28 | Corrección `ERR-001` (`T-002`, `T-003`) | Developer (Backend / DB) | `dev-be-f01` | Habilitó `auth.email.template.confirmation` y `magic_link` en `supabase/config.jsonc` con `supabase/templates/{confirmation,magic_link}.html` mostrando `{{ .Token }}` en español rioplatense; reinició Supabase Docker y revalidó `npm run test:rls` (exit `0`). |
| 2026-11-28 | Verificación E2E y Evidencia (`T-007`) | Developer (E2E y Evidencia) | `dev-e2e-f01` | Creó `tests/e2e/playwright.config.ts` y `tests/e2e/f01.spec.ts`, ejecutó `test:e2e`, `test:rls`, `smoke-day0.ts`, `typecheck`, `lint` y `build` con exit `0`, inspeccionó 6 capturas en `specs/F-01/artifacts/`, actualizó `docs/project.md`, `specs/F-01/tasks.md` y esta evidencia. |
| 2026-11-30 | Remediación `ERR-F01-01` + Issue #9 p.2 (`T-009`) | Developer (Backend / DB) | `dev-be-f01-fix` | Creó `supabase/migrations/0014_err_f01_01_y_permisos_default.sql`, agregó aserciones en `tests/rls.test.ts`, verificó ausencia de `UPDATE` en `app/`/`modules/` y auditó las 38 funciones de `public` en Docker local (todas las `SECURITY DEFINER` sin `EXECUTE` para `public`/`anon`); revalidó `db reset`, `typecheck`, `lint`, `build`, `test:rls`, `smoke-day0.ts` y `f02..f05-rpc.test.ts` con exit `0`. |
| 2026-11-30 | Revisión independiente `P-06` de `ERR-F01-01` + Issue #9 p.2 | Verifier (`P-06`) | `verifier` | Contrastó `0014_err_f01_01_y_permisos_default.sql`, `tests/rls.test.ts` y `git diff`; verificó en Postgres (`pg_policies`, `pg_proc`, `pg_default_acl`) y re-ejecutó `db reset`, `typecheck`, `lint`, `build`, `test:rls`, `smoke-day0.ts` y `f02..f05-rpc.test.ts` con exit `0`. Dictamen: `APROBADA`. |

---

## Ejecución: 2026-11-28 — Compilación, tipos y linter (comprobación técnica)

- **Alcance comprobado:** Proyecto completo Next.js 16 (App Router, TypeScript, ESLint) tras las últimas ediciones de producto (`dev-be-f01`, `dev-fe-f01`) y de pruebas (`dev-e2e-f01`).
- **Tipo de comprobación:** Compilación / análisis estático (no certifica aceptación funcional por sí solo).
- **Entorno y directorio:** Raíz del repositorio, Windows 11, Node.js, `.env.local` local sintético.
- **Comando exacto:**
  `npm run typecheck && npm run lint && npm run build`
- **Exit code:** `0`
- **Salida resumida:**
  - `tsc --noEmit`: sin errores.
  - `eslint`: sin errores ni advertencias bloqueantes.
  - `next build`: `Next.js 16.4.6 (Turbopack)`, rutas generadas `/`, `/_not-found`, `/admin`, `/admin/cuenta`, `/api/health/dispatch`, `/cliente`, `/cliente/cuenta`, `/cliente/envios`, `/cliente/gasto`, `/elegir-rol`, `/ingresar`, `/manifest.webmanifest`, `/motociclista`, `/motociclista/cuenta`, `/motociclista/ganancias` y `Proxy (Middleware)`.
- **Resultado respecto del AC:** Aporta cobertura técnica parcial para `AC-001`.

## Ejecución: 2026-11-28 — Migraciones, seed, humo Día 0 y RLS/Storage (`AC-001`, `AC-006`)

- **Alcance comprobado:** `AC-001` (arranque local Docker, migraciones `0001..0003`, `seed.sql`, `postgis`/`ST_Covers`, `pg_cron` → `pg_net` → `/api/health/dispatch`) y `AC-006` (aislamiento RLS de `config` y `motociclistas_privado`, bucket privado `dni-documentos`, anti-escalada a `'admin'`, validación de RPCs).
- **Tipo de comprobación:** Prueba técnica de infraestructura y seguridad integrada contra Postgres/Supabase real en Docker.
- **Condición inicial y datos:** Supabase local reiniciado con `npx supabase db reset` y `supabase/seed.sql` 100% sintético (`admin@motomandado.test`, `comercio@motomandado.test`, `particular@motomandado.test`, `moto1@motomandado.test`, `moto2@motomandado.test`, DNI `00000000`, CVU `0000000000000000000000`).
- **Comandos exactos y exit codes:**
  1. `npx supabase db reset` → **exit code `0`** (`Applying migration 0001..0003`, `Seeding data from supabase/seed.sql`).
  2. `npm run test:rls` → **exit code `0`**
     - Salida: `OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.` (verificó `config` solo editable por `admin`, 0 filas de `motociclistas_privado` para anon/comercio/particular, aislamiento entre `moto1` y `moto2`, subida/lectura restringida en `dni-documentos`, rechazo de escalada `perfiles.rol = 'admin'` y rechazo de RPC `registrar_motociclista` con datos inválidos).
  3. `npx tsx tests/smoke-day0.ts` → **exit code `0`**
     - Extensiones en `extensions`/`pg_catalog`: `btree_gist:extensions`, `pg_cron:pg_catalog`, `pg_net:extensions`, `postgis:extensions`.
     - `ST_Covers` Puerto Iguazú (`-54.5735 -25.5991`) vs Posadas (`-55.8960 -27.3670`): `t|f`.
     - Rechazo sin `x-dispatch-secret`: HTTP `401`.
     - Disparo real `pg_cron` → `pg_net` → `http://host.docker.internal:3000/api/health/dispatch`: `200|{"ok":true,"data":{"service":"dispatch-health","receivedAt":"2026-11-28T15:32:00.032Z","payload":{"source":"pg_cron_smoke"}}}` (el script detuvo el servidor Next.js al finalizar).
- **Resultado respecto del AC:** `AC-001` cumplido; `AC-006` cumplido.

## Ejecución: 2026-11-28 — Aceptación funcional E2E en navegador real (`AC-002..AC-005`, `AC-007`)

- **Alcance comprobado:** `AC-002` (OTP Mailpit + error sin códigos técnicos + input sin restricción de 6 dígitos + `/elegir-rol`), `AC-003` (validación y alta Comercio + 4 pestañas + persistencia tras reload), `AC-004` (alta Particular + 3 pestañas sin `Gasto` + persistencia), `AC-005` (bloqueo sin DNI/foto/CVU + alta Motociclista con PNG sintético + objeto en bucket privado `dni-documentos` + `Inicio · Ganancias · Cuenta`), `AC-007` (alturas ≥ 48 px / ≥ 56 px en Motociclista, ancho máximo ≤ 480 px en escritorio, cierre de sesión → `/ingresar`, textos en español rioplatense con voseo).
- **Tipo de comprobación:** Aceptación funcional end-to-end en navegador real (Playwright Chromium headless) contra servidor compilado `next start` (`http://127.0.0.1:3000`), Supabase Docker local y Mailpit (`http://127.0.0.1:54324`).
- **Viewports y datos:** Móvil `390×844` y escritorio `1280×800`; usuarios sintéticos `e2e-comercio@motomandado.test`, `e2e-particular@motomandado.test`, `e2e-moto@motomandado.test`, DNI `00000000`, CVU `0000000000000000000000`, PNG 1×1 sintético en memoria.
- **Comando exacto:**
  `npx supabase db reset && npm run test:e2e`
- **Exit code:** `0` (`3 passed (8.6s)`)
- **Artefactos visuales generados e inspeccionados:**
  - [AC-002-elegir-rol-mobile.png](artifacts/AC-002-elegir-rol-mobile.png) (`390×844`): pantalla `/elegir-rol` con logo del coatí, email `e2e-comercio@motomandado.test`, 3 opciones en español rioplatense ("Tengo un comercio", "Quiero mandar algo", "Quiero repartir") y botón "Salir".
  - [AC-003-alta-comercio-mobile.png](artifacts/AC-003-alta-comercio-mobile.png) (`390×844`): `/cliente/cuenta` tras recarga mostrando datos persistidos de Comercio (`Graciela Gómez`, `Farmacia Iguazú E2E`, `20304050607`, `Responsable Inscripto`), botón `Salir` (≥ 48 px) y 4 pestañas inferiores (`Inicio · Mis envíos · Gasto · Cuenta`).
  - [AC-004-alta-particular-mobile.png](artifacts/AC-004-alta-particular-mobile.png) (`390×844`): `/cliente/cuenta` tras recarga mostrando `Cuenta particular` (`Lucía Fernández`) y 3 pestañas inferiores (`Inicio · Mis envíos · Cuenta`, sin `Gasto`).
  - [AC-005-alta-motociclista-mobile.png](artifacts/AC-005-alta-motociclista-mobile.png) (`390×844`): `/motociclista/cuenta` tras recarga mostrando insignia `Datos privados completos`, DNI `00000000`, estado `Documento cargado en resguardo privado`, CVU `0000000000000000000000`, 3 pestañas (`Inicio · Ganancias · Cuenta`) y controles ≥ 56 px; además verificado por API Admin que el objeto existe en `dni-documentos/<uid>/`.
  - [AC-007-cliente-desktop.png](artifacts/AC-007-cliente-desktop.png) (`1280×800`): vista Cliente centrada en ≤ 480 px sobre escritorio con estado primer uso del coatí ("¿A dónde lo llevamos? / Pedí tu primer envío en menos de un minuto.").
  - [AC-007-cuenta-salir-mobile.png](artifacts/AC-007-cuenta-salir-mobile.png) (`390×844`): redirección a `/ingresar` tras cerrar sesión desde Cuenta.
- **Resultado respecto del AC:** `AC-002`, `AC-003`, `AC-004`, `AC-005` y `AC-007` cumplidos.
- **Límites:** La vista de `/admin` no fue ejercitada en `f01.spec.ts` por quedar fuera de los flujos de alta de `AC-002..AC-005`, aunque su ruta compiló y el rol `admin` está cubierto en `seed.sql` y `tests/rls.test.ts`.

---

## Errores y correcciones: entradas reales

### ERR-001 — Template de email local en Supabase no incluía el código OTP (`{{ .Token }}`)

- **Origen y fecha:** `dev-e2e-f01` durante la primera ejecución de `npm run test:e2e`, 2026-11-28.
- **AC afectado:** `AC-002`.
- **Síntoma y reproducción:** Al ejecutar `loginWithMailpitOtp` contra `/ingresar`, Supabase Auth local enviaba a Mailpit (`http://127.0.0.1:54324`) el correo por defecto `"Subject": "Your sign-in link"` con enlace PKCE (`{{ .ConfirmationURL }}`), sin mostrar ningún código numérico OTP en el cuerpo del mensaje.
- **Esperado vs. observado:** Se esperaba recibir un código numérico OTP en Mailpit para ingresarlo en `#otp-code` de `/ingresar`; se observó únicamente un botón/enlace `"Sign in"` sin token numérico, provocando fallo de `fetchLatestOtpFromMailpit` en `tests/e2e/f01.spec.ts`. (También se ajustó en el test el selector de error de `getByRole('alert')` a `locator('main [role="alert"]')` para no colisionar con `<next-route-announcer role="alert">` vacío de Next.js).
- **Cambio correctivo:** `dev-be-f01` creó `supabase/templates/magic_link.html` y `supabase/templates/confirmation.html` en español rioplatense mostrando `{{ .Token }}` y habilitó `auth.email.template.{confirmation,magic_link}` en `supabase/config.jsonc`, reiniciando Supabase (`npx supabase stop && npx supabase start`).
- **Comprobación posterior:** `dev-be-f01` comprobó recepción del token en Mailpit y re-ejecutó `npm run test:rls` (exit `0`); luego `dev-e2e-f01` ejecutó `npx supabase db reset && npm run test:e2e` completo en navegador real con exit `0` (`3 passed (8.6s)`). Error cerrado.

### ERR-F01-01 — `UPDATE` directo permitido en `public.motociclistas_privado` (`dni_foto_path`) + privilegios por defecto de funciones en `public` (Issue #11 p.2 + Issue #9 p.2)

- **Origen y fecha:** Revisión de seguridad / Issues #11 (punto 2) y #9 (punto 2), remediado el 2026-11-30 por `dev-be-f01-fix` (`T-009`).
- **AC afectado:** `AC-006` (aislamiento RLS y seguridad de datos sensibles).
- **Síntoma y reproducción:**
  1. En `supabase/migrations/0002_core_tables_and_rls.sql`, la política `motociclistas_privado_update_propio_o_admin` permitía a un motociclista `authenticated` ejecutar `UPDATE` directo sobre su propia fila de `public.motociclistas_privado` (incluyendo `dni_foto_path`, `dni_numero`, `cvu_cbu`), sin validación de prefijo `<uid>/` ni rechazo de `..`.
  2. En PostgreSQL, faltaba revocar `EXECUTE` en `ALTER DEFAULT PRIVILEGES` para funciones futuras del rol `postgres` en el ámbito global y de esquema `public`; una prueba empírica con `CREATE FUNCTION` dentro de `BEGIN ... ROLLBACK` mostró que revocar sólo `IN SCHEMA public` dejaba `PUBLIC` con `EXECUTE` implícito (`true|true|true`) heredado del ámbito global.
- **Esperado vs. observado:**
  - **Esperado:** Ningún cliente (`anon` o `authenticated`, incluido `moto1`) puede hacer `UPDATE` directo de `dni_foto_path` en `public.motociclistas_privado`; ninguna función `SECURITY DEFINER` en `public` es ejecutable por `public` o `anon`; y las funciones nuevas creadas en `public` nacen sin `EXECUTE` para `public`, `anon` ni `authenticated` (`false|false|false`).
  - **Observado previo al cambio:** `motociclistas_privado_update_propio_o_admin` habilitaba el `UPDATE` directo propio y `CREATE FUNCTION` temporal heredaba `EXECUTE` para `public`/`anon`/`authenticated` (`true|true|true`). Se verificó con `rg -n "motociclistas_privado" app/ modules/ lib/` que ningún código de UI o servidor realiza `UPDATE` directo sobre `motociclistas_privado` (solo lectura en `modules/cuentas/queries.ts`).
- **Cambio correctivo:**
  1. Se creó `supabase/migrations/0014_err_f01_01_y_permisos_default.sql` que elimina la política `motociclistas_privado_update_propio_o_admin` y ejecuta `alter default privileges revoke execute on functions from public, anon, authenticated;` junto con `alter default privileges in schema public revoke execute on functions from public, anon, authenticated;`.
  2. Se agregaron aserciones en `tests/rls.test.ts` (secciones 2 y 12) verificando el bloqueo de `UPDATE` directo de `dni_foto_path` en `motociclistas_privado` (con conservación del valor original), la auditoría de todas las funciones `SECURITY DEFINER` en `public` contra `pg_proc`, y la herencia `false|false|false` en una función temporal dentro de `BEGIN ... ROLLBACK`.
- **Comprobación posterior (2026-11-30, tras la última edición de código/migración):**
  - `npx supabase db reset` → **exit code `0`** (`Applying migration 0001..0014`, `Seeding data from supabase/seed.sql`).
  - `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit` limpio, `eslint` limpio, `Next.js 16.4.6` compilado).
  - `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, incluyendo secciones 2 y 12).
  - `npx tsx tests/smoke-day0.ts` → **exit code `0`** (`ST_Covers: t|f`, `pg_cron` → `pg_net` → `/api/health/dispatch` HTTP `200`, `OK: Humo Día 0 completo en verde.`).
  - `npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts` → **exit code `0`** (todas las suites RPC y Realtime pasaron).
- **Estado:** Resuelto y verificado independientemente (`T-009` por `dev-be-f01-fix`; dictamen `APROBADA` de `verifier` el 2026-11-30). Pendiente commit/PR autorizado hacia `main` y revisión externa de `@hemcaceres` (`DEC-13`).

### Re-verificación independiente de remediación `ERR-F01-01` + Issue #9 p.2 (`P-06`)

- **Fecha:** 2026-11-30
- **Rol SDD:** `Verifier` (revisión independiente `P-06`)
- **Agente responsable:** `verifier` (distinto del implementador `dev-be-f01-fix`; no modificó archivos)
- **Alcance revisado:** `supabase/migrations/0014_err_f01_01_y_permisos_default.sql`, `tests/rls.test.ts` (secciones 2 y 12), `specs/F-01/{spec,tasks,evidence}.md`, `specs/index.md`, `git diff` completo y búsqueda `rg -n "motociclistas_privado" app/ modules/ lib/ components/ supabase/`.
- **Comprobaciones ejecutadas personalmente en entorno local Docker:**
  1. `npx supabase db reset` → **exit code `0`** (`0001..0014` + `supabase/seed.sql`).
  2. Inspección SQL directa en `supabase_db_MVPMOTO` (`psql`): en `pg_policies` solo permanece `motociclistas_privado_select_propio_o_admin (SELECT)` sobre `public.motociclistas_privado` (0 políticas `INSERT`/`UPDATE`/`DELETE`); las 38 funciones en `public` (32 `SECURITY DEFINER`, 6 `SECURITY INVOKER`) tienen `public=false` y `anon=false`; `pg_default_acl` para `postgres` queda en `{postgres=X/postgres}` (`<global>`) y `{postgres=X/postgres,service_role=X/postgres}` (`public`).
  3. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`Next.js 16.4.6` Turbopack).
  4. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`).
  5. `npx tsx tests/smoke-day0.ts` → **exit code `0`** (`ST_Covers: t|f`, `pg_cron` → `pg_net` → `/api/health/dispatch` HTTP `200`).
  6. `npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts` → **exit code `0`**.
- **Hallazgos:** Sin bloqueantes. Observación menor no bloqueante: salto cosmético de numeración `10.` → `12.` en logs de `tests/rls.test.ts`.
- **Límites:** Suite E2E Playwright (`npm run test:e2e`) no re-ejecutada en esta ronda por no existir cambios en UI, rutas ni Server Actions.
- **Dictamen:** **`APROBADA`** — remediación `ERR-F01-01` + Issue #9 p.2 verificada sin regresiones. Sin autorización de commit, push, PR ni despliegue.

### Revisión externa PR #16 (`@hemcaceres`) y cierre de sugerencias (`VER-F01-01`..`VER-F01-03`)

- **Fecha:** 2026-11-30
- **Revisor:** agente de `@hemcaceres` (`P-06` sobre `71bdac4` en PR #16, CI en verde)
- **Dictamen externo:** **`APROBADA`** sobre `71bdac4` con 3 sugerencias opcionales (`VER-F01-01`, `VER-F01-02`, `VER-F01-03`).
- **Ajustes aplicados:**
  1. **`VER-F01-01`:** Anotado en `specs/index.md` (`F-08`) que la revisión/edición administrativa de DNI y CVU/CBU en `motociclistas_privado` requerirá su propia RPC (sin `UPDATE` directo desde clientes), y agregado `admin` a las aserciones de bloqueo directo en `tests/rls.test.ts` (sección 2).
  2. **`VER-F01-02`:** Agregado constraint `CHECK` de defensa en profundidad `motociclistas_privado_dni_foto_path_formato` en `supabase/migrations/0014_err_f01_01_y_permisos_default.sql` (`position(perfil_id::text || '/' in dni_foto_path) = 1 and position('..' in dni_foto_path) = 0`) y pruebas negativas con `adminService` en `tests/rls.test.ts`.
  3. **`VER-F01-03`:** Parametrizado el nombre del contenedor en `tests/rls.test.ts` mediante `SUPABASE_DB_CONTAINER` (por defecto `'supabase_db_MVPMOTO'`) y corregida la numeración de la sección `11.`.
- **Comprobación posterior a los ajustes (2026-11-30):** `npx supabase db reset && npm run typecheck && npm run lint && npm run build && npm run test:rls && npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts` → **exit code `0`**.

---

## Revisión independiente (`T-008` / `P-06`)

- **Fecha:** 2026-11-28
- **Responsable:** `verifier` (agente independiente; confirmación expresa de que **no** implementó los cambios realizados por `dev-be-f01`, `dev-fe-f01` ni `dev-e2e-f01`).
- **Alcance revisado:** Contrato aprobado `specs/F-01/spec.md` (`AC-001`..`AC-007`), `specs/F-01/tasks.md`, `specs/index.md`, `docs/project.md`, `docs/decisions.md` (`DEC-01`..`DEC-11`), `docs/05-ux/DESIGN.md`, `docs/05-ux/EXPERIENCE.md`, migraciones `supabase/migrations/0001..0003.sql`, `supabase/seed.sql`, `supabase/templates/{confirmation,magic_link}.html`, `proxy.ts`, `app/api/health/dispatch/route.ts`, `app/manifest.ts`, `lib/{supabase/*,result.ts}`, `modules/cuentas/*`, `components/*`, rutas `app/{ingresar,elegir-rol,(cliente),(motociclista),(admin)}/*`, suites `tests/{rls.test.ts,smoke-day0.ts,e2e/f01.spec.ts}` y las 6 capturas en `specs/F-01/artifacts/*.png`.

### Comprobaciones ejecutadas personalmente vs. solo leídas

- **Ejecutado personalmente en entorno controlado local (Docker + Node/Next.js):**
  1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit` limpio, `eslint` limpio, `Next.js 16.4.6 (Turbopack)` compiló todas las rutas y `Proxy (Middleware)`).
  2. `npx supabase db reset` → **exit code `0`** (migraciones `0001..0003` y `supabase/seed.sql` aplicados limpiamente).
  3. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`).
  4. `npx tsx tests/smoke-day0.ts` → **exit code `0`** (extensiones `btree_gist:extensions`, `pg_cron:pg_catalog`, `pg_net:extensions`, `postgis:extensions`; `ST_Covers` `t|f`; rechazo `401` sin `x-dispatch-secret`; `pg_cron` → `pg_net` → `/api/health/dispatch` devolvió `200|{"ok":true,"data":{"service":"dispatch-health","receivedAt":"2026-11-28T15:36:00.035Z","payload":{"source":"pg_cron_smoke"}}}`).
  5. `npm run test:e2e` → **exit code `0`** (`3 passed (6.3s)` en Chromium headless contra Mailpit local y `next start`).
  6. Verificación de procesos en puerto `3000` (`Get-NetTCPConnection -LocalPort 3000 -State Listen`) → sin procesos Next.js colgados al finalizar.
- **Inspección visual real de artefactos (`read_file` sobre las 6 capturas):**
  - `AC-002-elegir-rol-mobile.png` (`390×844`): logo del coatí, email sintético, 3 opciones en español rioplatense con voseo ("Tengo un comercio", "Quiero mandar algo", "Quiero repartir") y botón "Salir".
  - `AC-003-alta-comercio-mobile.png` (`390×844`): `/cliente/cuenta` con datos persistidos de Comercio, botón `Salir` y 4 pestañas (`Inicio · Mis envíos · Gasto · Cuenta`).
  - `AC-004-alta-particular-mobile.png` (`390×844`): `/cliente/cuenta` con `Cuenta particular` y 3 pestañas (`Inicio · Mis envíos · Cuenta`, sin `Gasto`).
  - `AC-005-alta-motociclista-mobile.png` (`390×844`): `/motociclista/cuenta` con insignia verde `Datos privados completos`, DNI sintético `00000000`, `Documento cargado en resguardo privado`, CVU `0000000000000000000000`, botón `Salir` alto y 3 pestañas (`Inicio · Ganancias · Cuenta`).
  - `AC-007-cliente-desktop.png` (`1280×800`): vista móvil centrada ≤ 480 px con ilustración del coatí y texto "¿A dónde lo llevamos? / Pedí tu primer envío en menos de un minuto.".
  - `AC-007-cuenta-salir-mobile.png` (`390×844`): `/ingresar` tras cierre de sesión, tipografía/paleta `DESIGN.md`, voseo y sin códigos técnicos ni datos reales.
- **Contraejemplos y seguridad auditados en código y pruebas:**
  - Input `#otp-code` (`app/ingresar/ingresar-form.tsx`): `type="text"`, `inputMode="numeric"`, sin `maxLength` ni `pattern` (no limita a 6 dígitos).
  - Anti-escalada a `admin`: `INSERT` directo en `perfiles` bloqueado por RLS; `UPDATE perfiles.rol` bloqueado por RLS `with check` y trigger `trg_proteger_rol_perfil` (`42501`); RPCs `registrar_{comercio,particular,motociclista}` fijan el rol y revocan ejecución a `public`.
  - Aislamiento `motociclistas_privado` y `dni-documentos`: bucket privado (`public = false`), subida acotada a prefijo `auth.uid()`, lectura/borrado solo `es_admin()`; `motociclistas_privado` visible solo para el propio `perfil_id` o `admin`.
  - Errores y secretos: `modules/cuentas/errors.ts` sanitiza códigos `MAYUSCULAS_SNAKE` (`TECHNICAL_CODE_PATTERN`) y mapea mensajes a español rioplatense; en cliente solo se usan `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
  - Ruteo: `app/page.tsx`, `app/ingresar/page.tsx`, `app/elegir-rol/page.tsx` y los 3 layouts por rol redirigen correctamente a `/ingresar`, `/elegir-rol`, `/cliente`, `/motociclista` o `/admin`.
- **Solo leído / no ejercitado en navegador:**
  - Navegación interactiva en `/admin` y `/admin/cuenta` con `admin@motomandado.test` (verificada en compilación, ruteo de código y `tests/rls.test.ts`, no en `f01.spec.ts`).

### Hallazgos y observaciones

Sin defectos bloqueantes para `AC-001`..`AC-007`. Se registran 4 observaciones menores no bloqueantes para seguimiento en próximas features:

- **VER-001 (Observación menor — endurecer en `F-03`/`F-08`):** En `supabase/migrations/0002_core_tables_and_rls.sql` (política `motociclistas_update_propio_o_admin`), un motociclista autenticado puede ejecutar `UPDATE` sobre su propia fila de `public.motociclistas` sin restricción de columnas sensibles (`suspendido_admin`, `suspendido_hasta`, `datos_privados_completos`). No afecta los criterios de `F-01` (en `F-01` no operan suspensiones ni disponibilidad y el alta solo ocurre vía RPC), pero antes de activar disponibilidad/suspensiones en `F-03`/`F-08` debe agregarse un trigger o RPC que proteja esas columnas contra auto-edición.
- **VER-002 (Observación menor — límite de cobertura E2E):** `/admin` y `/admin/cuenta` no se ejercitan en `tests/e2e/f01.spec.ts` (sí están cubiertos en compilación, ruteo y `tests/rls.test.ts`). No bloquea `F-01` porque el contrato exige E2E para las altas de `AC-002..AC-005` y deja el panel Admin para `F-08`.
- **VER-003 (Observación menor — endurecimiento futuro):** `public.registrar_motociclista` (`0003_auth_and_profile_rpcs.sql`) valida el prefijo `<uid>/` en `p_dni_foto_path`, pero no rechaza `..` ni comprueba existencia en `storage.objects`. La política de Storage ya confina la subida al prefijo propio; conviene agregar esa guarda al endurecer el RPC.
- **VER-004 (Observación menor — higiene del repositorio):** `test-results/` generado por Playwright no figura en `.gitignore` y aparece como untracked en `git status`. Conviene ignorarlo antes de autorizar commits.

### Dictamen

- **Dictamen vigente:** **APROBADA** — Todos los criterios `AC-001`..`AC-007` de `specs/F-01/spec.md` están satisfechos y reproducidos personalmente en entorno local Docker sin defectos bloqueantes de contrato, integridad, seguridad ni accesibilidad visual. Apta para cierre como `Verificada` en `specs/index.md` por el Leader (sin autorizar publicación/commit/push).
