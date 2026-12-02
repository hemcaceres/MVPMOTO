# F-07 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-07` (Libro `movimientos` (`liquidar_envio` idempotente), historial de Envíos, comprobante no fiscal, gasto mensual de Comercio y ganancias día/semana de Motociclista). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Verificación de reserva colaborativa

- **Fecha:** 2026-12-01
- **Responsable de comprobación:** `coordinator` (consultando la fuente compartida vigente).
- **Fuente consultada:** `specs/index.md` (modalidad colaborativa acordada en `docs/project.md` / `DEC-01` / `DEC-13`).
- **Resultado de observación:** **Reserva confirmada** — `F-07` figura única sobre rama `feat/f-07-movimientos-historial-ganancias` con aprobación humana registrada en `specs/F-07/spec.md` (PR #22 `5f3583c`, mergeada en `main` en `6d175e9`), y preservación intacta de `F-01`..`F-06` (`Verificada`) y `F-08`..`F-09` (`Propuesta`).

## Registro de actividades por rol (2026-12-01)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-01 | Discovery y Diseño (`P-02`) | Analyst / Architect / Leader | `analyst` + `architect` + `coordinator` + `@hemcaceres` + `@joseferchamorro` | Consolidó [spec.md](spec.md) (`AC-001`..`AC-008`, definiciones acordadas sobre estados habilitados del comprobante y visibilidad de `Mis envíos`, `movimientos` append-only `ON DELETE RESTRICT`, `liquidaciones` con `btree_gist` y validación de período cerrado en BA) y [tasks.md](tasks.md) (`T-001`..`T-008`), aprobada en PR #22 (`5f3583c`, mergeada en `main` en `6d175e9`). |
| 2026-12-01 | Implementación DB, RPCs y Tests de Integración/RLS (`T-001`, `T-002`, `T-006` parcial) | Developer (Backend / DB) | `dev-be-f07` (`9b84aa2`) | Creó migraciones `0019_movimientos_y_liquidaciones.sql` y `0020_liquidacion_e_historial_rpcs.sql`, regeneró `lib/database.types.ts`, integró `liquidar_envio` en `entregar_envio`, `no_entregar_envio` y `cancelar_envio_cliente` (rama `aceptado`), creó `tests/f07-liquidacion.test.ts`, amplió `tests/rls.test.ts` (sección 13) y adaptó limpiezas `finally` en suites previas para convivir con `ON DELETE RESTRICT`. |
| 2026-12-01 | Implementación Módulo y Pantallas UX (`T-003`, `T-004`, `T-005`) | Developer (Frontend / UI) | `dev-fe-f07` (`3a6d0e4`) | Implementó `modules/liquidacion/{types,queries}.ts`, `app/(cliente)/cliente/envios/page.tsx`, `app/(cliente)/cliente/envios/[id]/comprobante/page.tsx` (`window.print()` + `@media print`), enlace desde `seguimiento-vivo-client.tsx`, `app/(cliente)/cliente/gasto/page.tsx` y `app/(motociclista)/motociclista/ganancias/page.tsx`. |
| 2026-12-01 | Verificación E2E, Regresiones y Evidencia (`T-006`, `T-007`) | Developer (E2E + Integración/Evidencia) | `dev-e2e-f07-run` | Ejecutó en verde la batería completa tras el último estado del workspace (`typecheck`, `lint`, `build`, `smoke-day0`, `f02-rpc`, `err-f02-03-ors`, `f03-rpc`, `f04-rpc`, `f05-rpc`, `f06-outbox`, `f07-liquidacion`, `test:rls` secciones `1..13` y `test:e2e` completo `f01..f07`: `11 passed`), generó e inspeccionó con `read_file` las 5 capturas en `specs/F-07/artifacts/`, restauró `specs/F-01..F-06/artifacts`, verificó puerto `3000` libre y redactó esta evidencia. |

---

## Ejecución: 2026-12-01 — Compilación, esquema, RPCs, liquidación, RLS y no-regresión (`AC-001`..`AC-008`)

- **Alcance comprobado:** Migraciones `0001..0020`, tabla `public.movimientos` append-only (`ON DELETE RESTRICT`, `uq_movimientos_envio_tipo_perfil` `NULLS NOT DISTINCT WHERE tipo <> 'ajuste'`, trigger `bloquear_mutacion_movimientos` con error `42501`), tabla `public.liquidaciones` (coherencia por tipo, validación de período cerrado `>= upper(periodo)` en `America/Argentina/Buenos_Aires` y `EXCLUDE USING gist`), RPC `liquidar_envio` (`service_role`-only, idempotente, omisión de montos `<= 0`, doble chequeo `motociclista_id` + `envio_eventos` para `aceptado -> cancelado`), RPCs de consulta (`obtener_historial_cliente`, `obtener_comprobante_envio`, `obtener_gasto_mensual_comercio`, `obtener_ganancias_motociclista`) con grants `0014`, cero fugas PII (`DEC-07`), preservación de `0015` en `envios` y no-regresión `F-01`..`F-06`.
- **Comandos exactos y resultados observados:**
  1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint`, `Next.js 16.4.6 (Turbopack)`, rutas `/cliente/envios`, `/cliente/envios/[id]/comprobante`, `/cliente/gasto` y `/motociclista/ganancias` compiladas como `ƒ (Dynamic)`).
  2. `npx supabase db reset && npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/err-f02-03-ors.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts && npx tsx tests/f06-outbox.test.ts && npx tsx tests/f07-liquidacion.test.ts` → **exit code `0`**:
     - `smoke-day0.ts`: `OK: Humo Día 0 completo en verde.` (`pg_cron -> pg_net -> /api/health/dispatch` `200`).
     - `f02-rpc.test.ts`: `OK: Todas las aserciones RPC de F-02 pasaron.`
     - `err-f02-03-ors.test.ts`: `OK: Todas las aserciones de ERR-F02-03 (auth, rol, zona ST_Covers y timeout ORS) pasaron.`
     - `f03-rpc.test.ts`: `OK: Todas las aserciones RPC de F-03 pasaron.`
     - `f04-rpc.test.ts`: `OK: Todas las aserciones RPC y Realtime de F-04 pasaron.`
     - `f05-rpc.test.ts`: `OK: Todas las aserciones RPC/webhook de F-05 pasaron.`
     - `f06-outbox.test.ts`: `OK: Todas las aserciones de tests/f06-outbox.test.ts pasaron.`
     - `f07-liquidacion.test.ts`: `OK: Todas las aserciones de tests/f07-liquidacion.test.ts pasaron.` (`AC-001`..`AC-007`).
  3. `npx supabase db reset && npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones `1..13`, verificando `42501` en `bloquear_mutacion_movimientos()`).

---

## Ejecución: 2026-12-01 — Aceptación funcional E2E en navegador real (`AC-003`..`AC-006`, `AC-008`)

- **Alcance comprobado en [`tests/e2e/f07.spec.ts`](../../tests/e2e/f07.spec.ts) (Playwright Chromium `390×844` y `1280×800`, 100% sintético y sin red externa):**
  - `AC-003` (`Mis envíos`): Estado vacío con coatí (`Todavía no hiciste envíos.`) para Particular nuevo; Comercio visualiza activos y finalizados confirmados con fecha/hora BA, Origen, Destino, Precio/cargo e insignia de estado, con enlace a comprobante únicamente en `entregado`, `no_entregado` y `cancelado` con cargo (`3` enlaces, `0` para `cancelado` sin cargo), sin PIN ni teléfonos; Particular oculta `pendiente_pago` y `cancelado` con `buscando_desde IS NULL`.
  - `AC-004` (Comprobante no fiscal): Acceso desde `Mis envíos` y desde `/cliente/envios/[id]`, leyenda visible `"Comprobante no fiscal — No válido como factura"`, datos fiscales de Comercio (`Farmacia Iguazú F07`, `CUIT: 20304050609`), desglose (`Tarifa base del envío`, `Recargo franja crítica`, o `Cargo de cancelación (moto ya asignada)`), espía de `window.print()` (`1` invocación al pulsar `"Descargar comprobante"`), sin PIN ni teléfonos, y rechazo `404` para `cancelado` sin cargo y envío ajeno.
  - `AC-005` (`Gasto del mes` Comercio): Total del mes en curso (`Pendiente`) y meses anteriores (`Facturado` `Ref.: FAC-E2E-01`, `Pagado` `Ref.: PAG-E2E-02`); redirección de Particular fuera de `/cliente/gasto` hacia `/cliente`.
  - `AC-006` (`Ganancias` Motociclista): Estado vacío con coatí (`Todavía no hiciste viajes.`) con botón `≥ 56 px`; `moto1` visualiza tarjetas **Hoy**, **Esta semana**, **Pendiente de transferencia** y **Transferido**, desglose **Por día** y **Por semana** en hora BA e **Historial de viajes** con `Plus +$ 800` y `Cargo de cancelación`, sin PIN, teléfonos, DNI ni comisión, con navegación `≥ 56 px`.
  - `AC-008` (Responsive desktop y no-regresión): En `1280×800`, columna centrada `≤ 480 px` en `/cliente/gasto` (botón `≥ 48 px`) y `/motociclista/ganancias`.
- **Resultado observado (`npx supabase db reset && npm run test:e2e`):** **exit code `0` — `11 passed (4.2m)`**:
  - `tests/e2e/f01.spec.ts`: **3 passed**
  - `tests/e2e/f02.spec.ts`: **2 passed**
  - `tests/e2e/f03.spec.ts`: **2 passed**
  - `tests/e2e/f04.spec.ts`: **1 passed**
  - `tests/e2e/f05.spec.ts`: **1 passed**
  - `tests/e2e/f06.spec.ts`: **1 passed**
  - `tests/e2e/f07.spec.ts`: **1 passed**
- **Limpieza y verificación de servidor:**
  - `git checkout -- specs/F-01/artifacts specs/F-02/artifacts specs/F-03/artifacts specs/F-04/artifacts specs/F-05/artifacts specs/F-06/artifacts` ejecutado.
  - `Get-NetTCPConnection -LocalPort 3000 -State Listen` → **`PORT_3000_FREE`**.

### Artefactos visuales generados e inspeccionados (`read_file`)

- [AC-003-cliente-mis-envios-mobile.png](artifacts/AC-003-cliente-mis-envios-mobile.png) (`390×844`): OK — lista `Mis envíos` de Comercio con voseo (`Tus envíos activos y finalizados confirmados.`), badges `Buscando`, `Cancelado`, `No entregado`, `Entregado`, `Recargo +$ 800`, botones `Comprobante` únicamente en los `3` casos habilitados, sin PIN ni teléfonos.
- [AC-004-comprobante-no-fiscal-mobile.png](artifacts/AC-004-comprobante-no-fiscal-mobile.png) (`390×844`): OK — leyenda superior `"Comprobante no fiscal — No válido como factura"`, `Farmacia Iguazú F07` (`CUIT: 20304050609`), desglose `Tarifa base del envío $ 2.500` + `Recargo franja crítica $ 800` = `Total $ 3.300`, botón `"Descargar comprobante"`, sin PIN ni teléfonos.
- [AC-005-comercio-gasto-mensual-mobile.png](artifacts/AC-005-comercio-gasto-mensual-mobile.png) (`390×844`): OK — `Gasto del mes` (`Resumen de tu cuenta corriente mensual.`), mes actual `$ 7.600` (`Pendiente`), `Meses anteriores` (`Facturado` `Ref.: FAC-E2E-01` y `Pagado` `Ref.: PAG-E2E-02`).
- [AC-006-motociclista-ganancias-mobile.png](artifacts/AC-006-motociclista-ganancias-mobile.png) (`390×844`): OK — `Ganancias` (`Tu resumen por día y por semana en horario de Buenos Aires.`), tarjetas `Hoy`, `Esta semana`, `Pendiente de transferencia`, `Transferido`, desgloses `Por día` / `Por semana` e `Historial de viajes` con `Plus +$ 800` y `Cargo de cancelación`, sin PIN, teléfonos, DNI ni comisión.
- [AC-008-ganancias-gasto-desktop.png](artifacts/AC-008-ganancias-gasto-desktop.png) (`1280×800`): OK — columna centrada `≤ 480 px` en `/motociclista/ganancias` con layout limpio y controles `≥ 56 px`.

---

## Cobertura de aceptación (`AC-001`..`AC-008`)

| AC | Estado | Evidencia principal |
|---|---|---|
| `AC-001` | Comprobado | `tests/f07-liquidacion.test.ts` (liquidación atómica, exacta e idempotente para todos los estados finales, `0` centavos omitido, `UNIQUE NULLS NOT DISTINCT` en `comision`). |
| `AC-002` | Comprobado | `tests/f07-liquidacion.test.ts` (bordes medianoche/fin de mes/semana en `America/Argentina/Buenos_Aires`, `ajuste`, cierre de período en `liquidaciones` y exclusión GiST). |
| `AC-003` | Comprobado | `tests/f07-liquidacion.test.ts` + `tests/e2e/f07.spec.ts` (estado vacío con coatí, ocultamiento de `pendiente_pago`/abandonados, cero PII y captura `AC-003-cliente-mis-envios-mobile.png`). |
| `AC-004` | Comprobado | `tests/f07-liquidacion.test.ts` + `tests/e2e/f07.spec.ts` (comprobante no fiscal imprimible vía `window.print()`, estados habilitados/rechazos `404` y captura `AC-004-comprobante-no-fiscal-mobile.png`). |
| `AC-005` | Comprobado | `tests/f07-liquidacion.test.ts` + `tests/e2e/f07.spec.ts` (gasto mensual Comercio con `Pendiente`/`Facturado`/`Pagado`, redirección/bloqueo de Particular y captura `AC-005-comercio-gasto-mensual-mobile.png`). |
| `AC-006` | Comprobado | `tests/f07-liquidacion.test.ts` + `tests/e2e/f07.spec.ts` (estado vacío con coatí, `Hoy`/`Esta semana`/`Pendiente de transferencia`/`Transferido`, historial con Plus/cargos y captura `AC-006-motociclista-ganancias-mobile.png`). |
| `AC-007` | Comprobado | `tests/rls.test.ts` (sección 13) + `tests/f07-liquidacion.test.ts` (append-only `42501`, RLS `movimientos`/`liquidaciones`, `liquidar_envio` `service_role`-only, grants `0014` y `envios` `0015`). |
| `AC-008` | Comprobado | `typecheck`/`lint`/`build`, `smoke-day0`..`f07-liquidacion`, `test:rls`, `test:e2e` (`11 passed`), `.github/workflows/pr-checks.yml`, `docs/project.md`, puerto `3000` libre y captura `AC-008-ganancias-gasto-desktop.png`. |

---

## Límites y pendientes

- **Límites del entorno local:** Tiles públicos de OpenStreetMap interceptados offline en E2E (`**/*tile.openstreetmap.org/**`); geolocalización simulada vía `context.setGeolocation()`; `WEBPUSH_MODE=stub` (`WEBPUSH_ALLOW_STUB=true`) y `MP_MODE=stub` (`MP_ALLOW_STUB=true`); pruebas ejecutadas sobre Supabase Docker local y usuarios sintéticos.
- **Pendiente de merge (`T-008` / `DEC-13`):** Revisión interna `P-06` (`verifier` Ronda 2 y `verifier-r3` Ronda 3) y re-revisión externa del agente de `@hemcaceres` en [PR #23](https://github.com/hemcaceres/MVPMOTO/pull/23) (`@ 68a8927`) cerradas como `APROBADA`; resta únicamente CI en verde sobre el commit de cierre y merge de `@hemcaceres` hacia `main` (`DEC-13`).

---

## Revisión independiente (`P-06`) y remediación (`P-07`)

- **Dictamen inicial `P-06` (`verifier`, 2026-12-01):** `CON HALLAZGOS` (`VER-F07-03` bloqueante; `VER-F07-04..07` menores):
  - `VER-F07-03` (Bloqueante — `AC-003`): en `app/(cliente)/cliente/envios/page.tsx`, `esCanceladoConCargo` evaluaba `envio.cargoCancelacionCentavos > 0` en lugar de `envio.importeCentavos > 0`, provocando que `F07 Com Cancelado SinCargo` mostrara simultáneamente `"Sin cargo"` y `"Cargo de cancelación"`.
  - `VER-F07-04` (Menor — `AC-006`): en `app/(motociclista)/motociclista/ganancias/page.tsx`, los resúmenes **Por día** y **Por semana** rotulaban `cantidadViajes` como `movimiento(s)` en lugar de `viaje(s)`.
  - `VER-F07-05` (Menor — `AC-005`): en `app/(cliente)/cliente/gasto/page.tsx`, el fallback de error no contemplaba el código `'NO_AUTORIZADO'` retornado por `obtener_gasto_mensual_comercio()`.
  - `VER-F07-06` (Menor — `tests/e2e/f07.spec.ts`): el `update` de `recargoPlus` sobre `comEnt` fallaba silenciosamente contra el `CHECK` de `envios` al ejecutarse dentro de franja crítica.
  - `VER-F07-07` (Menor — `supabase/migrations/0020_liquidacion_e_historial_rpcs.sql`): la rama `cancelado` de `obtener_historial_cliente` y `obtener_comprobante_envio` no exigía `e.cargo_cancelacion_centavos > 0`.

- **Remediación `P-07` (`dev-fix-f07`, 2026-12-01) — Comprobación posterior:**
  - **Cambios aplicados:**
    - `app/(cliente)/cliente/envios/page.tsx`: `esCanceladoConCargo` actualizado a `envio.estado === 'cancelado' && envio.importeCentavos > 0`.
    - `app/(motociclista)/motociclista/ganancias/page.tsx`: rótulos `movimiento`/`movimientos` reemplazados por `viaje`/`viajes` en **Por día** y **Por semana**.
    - `app/(cliente)/cliente/gasto/page.tsx`: agregado `'NO_AUTORIZADO'` al fallback de redirección.
    - `supabase/migrations/0020_liquidacion_e_historial_rpcs.sql`: exigido `e.cargo_cancelacion_centavos > 0` en `obtener_historial_cliente` y `obtener_comprobante_envio` para `cancelado` desde `aceptado`.
    - `tests/e2e/f07.spec.ts`: cálculo de `precio_centavos` y `ganancia_motociclista_centavos` desde `precio_base_centavos` y `recargo_centavos` con `expect(updErr).toBeNull()`, más aserción explícita sobre `F07 Com Cancelado SinCargo` (`"Sin cargo"` presente y `"Cargo de cancelación"` ausente).
  - **Comprobaciones ejecutadas tras los cambios:**
    1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint`, `next build`).
    2. `npx supabase db reset && npx tsx tests/f07-liquidacion.test.ts && npm run test:rls` → **exit code `0`** (`f07-liquidacion.test.ts` y secciones `1..13` de `rls.test.ts`).
    3. `npx supabase db reset && npx playwright test tests/e2e/f07.spec.ts --config=tests/e2e/playwright.config.ts` → **exit code `0`** (`1 passed (17.5s)`).
    4. Puerto `3000` verificado libre (`PORT_3000_FREE`) e inspeccionadas con `read_file` las capturas regeneradas [`AC-003-cliente-mis-envios-mobile.png`](artifacts/AC-003-cliente-mis-envios-mobile.png) (muestra `"Sin cargo"` sin `"Cargo de cancelación"` en `F07 Com Cancelado SinCargo`, y `Recargo +$ 500` / `$ 3.000` en `F07 Com Entregado Plus`) y [`AC-006-motociclista-ganancias-mobile.png`](artifacts/AC-006-motociclista-ganancias-mobile.png) (`4 viajes` / `0 viajes` en **Por día** y **Por semana**).
  - **Dictamen Ronda 2 `P-06` (`verifier`, 2026-12-01): `APROBADA`** — Confirmó cierre de `VER-F07-03..07` inspeccionando el `git diff` completo de Ronda 2, `specs/F-07/evidence.md` y las capturas regeneradas (`AC-003`, `AC-004`, `AC-006`) con `read_file`, y ejecutando personalmente `npm run typecheck` (exit `0`), `npm run lint` (exit `0`), `npx supabase db reset && npx tsx tests/f07-liquidacion.test.ts` (exit `0`), `npx supabase db reset && npm run test:rls` (exit `0`, secciones `1..13`), `npx supabase db reset && npx playwright test tests/e2e/f07.spec.ts --config=tests/e2e/playwright.config.ts` (`1 passed`, `15.7s`), verificación de las `5` capturas PNG en `specs/F-07/artifacts/` y puerto `3000` libre (`0` listeners). Nota: `npm run build` quedó validado en Ronda 1 (`dev-e2e-f07-run`) y tras los cambios de Ronda 2 (`dev-fix-f07`); `smoke-day0.ts`, `f02-rpc`..`f06-outbox` y E2E `f01..f06` fueron ejecutados en Ronda 1 (`dev-e2e-f07-run`, todos en verde; sin cambios posteriores en esos módulos).

## Remediación Ronda 3 — Hallazgos PR #23 (`2026-12-02`)

- **Rol ejercido:** `Developer` (`dev-fix-pr23`, `2026-12-02`).
- **Hallazgos atendidos (`@hemcaceres` en PR #23):**
  - `VER-F07-08`: En `tests/f04-rpc.test.ts` y `tests/rls.test.ts` (`envF04Id`, `envF05Id`) —y alineado preventivamente en `tests/f02-rpc.test.ts` y `tests/f03-rpc.test.ts`— se consulta `public.movimientos` antes de eliminar `envios` de prueba para excluir los ya liquidados (protegidos por `ON DELETE RESTRICT`), asertando `assert.ifError(delErr)` en los eliminables.
  - `VER-F07-09`: En `tests/f07-liquidacion.test.ts` (`AC-002`, bordes UTC vs `America/Argentina/Buenos_Aires`), se agregaron aserciones explícitas sobre `por_semana` verificando `semana_inicio === '2026-09-28'` con `total_centavos === 200000` (`transferido_centavos === 200000`, `2026-10-05T02:30Z` domingo BA) y `semana_inicio === '2026-10-05'` con `total_centavos === 30000` (`pendiente_centavos === 30000`, `2026-10-05T03:30Z` lunes BA).
  - `VER-F07-10`: En `supabase/migrations/0020_liquidacion_e_historial_rpcs.sql`, se reemplazó `if v_rol not in ('comercio', 'particular')` por `if v_rol is null or v_rol not in ('comercio', 'particular')` en `cancelar_envio_cliente`, `obtener_historial_cliente` y `obtener_comprobante_envio`.
  - `VER-F07-11`: En `supabase/migrations/0019_movimientos_y_liquidaciones.sql`, se agregó el trigger `trg_movimientos_no_truncate` (`before truncate on public.movimientos for each statement execute function public.bloquear_mutacion_movimientos()`) y se amplió la sección `13` de `tests/rls.test.ts` para comprobar que `TRUNCATE public.movimientos` es bloqueado con `ERRCODE 42501` incluso como `postgres`.
  - `VER-F07-12`: En `supabase/migrations/0020_liquidacion_e_historial_rpcs.sql` (`entregar_envio`, `no_entregar_envio` y rama `aceptado` de `cancelar_envio_cliente`), se captura `v_liq := public.liquidar_envio(p_envio_id);` y si `coalesce((v_liq->>'ok')::boolean, false) is false`, se ejecuta `raise exception` (`P0001`) para abortar la transición ante un fallo de liquidación.
  - `VER-F07-13`: En `supabase/migrations/0020_liquidacion_e_historial_rpcs.sql` (`obtener_ganancias_motociclista`), se ajustó `v_total_viajes` a `(count(*) filter (where tipo <> 'ajuste'))::bigint` para alinearlo con el array paginado `viajes` (verificado en `tests/f07-liquidacion.test.ts` con `total_viajes === 1` en `bordeMoto`); y en `tests/f07-liquidacion.test.ts` se agregó el caso `envZeroComComercio` (`comision = 0` con `comUser`, verificando `2` asientos: `ganancia_motociclista` + `cargo_cuenta_corriente`, omitiendo `comision`).
- **Comprobación ejecutada (`2026-12-02`):**
  - `npm run typecheck && npm run lint && npm run build`: exit `0`.
  - `npx supabase db reset && npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/err-f02-03-ors.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts && npx tsx tests/f06-outbox.test.ts && npx tsx tests/f07-liquidacion.test.ts`: exit `0` (todas las suites en verde).
  - `npx supabase db reset && npm run test:rls`: exit `0` (secciones `1..13`, incluido bloqueo `TRUNCATE` `42501`).
  - `npx supabase db reset && npm run test:e2e`: exit `0` (`11 passed` en `3.9m`); `specs/F-01..F-06/artifacts` restaurados con `git checkout` y puerto `3000` libre (`0` listeners `LISTENING`).
- **Dictamen Ronda 3 `P-06` (`verifier-r3`, 2026-12-02): `APROBADA`** — Confirmó el cierre de `VER-F07-08..13` inspeccionando `git status -s` (`specs/F-01..F-06/artifacts` y `specs/index.md` intactos), el `git diff` completo respecto a `ceec4eb` en `0019`, `0020`, `tests/{f02,f03,f04}-rpc.test.ts`, `tests/f07-liquidacion.test.ts`, `tests/rls.test.ts` y `specs/F-07/evidence.md`, las capturas regeneradas `AC-003` y `AC-006` con `read_file`, y ejecutando personalmente `npm run typecheck` (exit `0`), `npm run lint` (exit `0`), `npx supabase db reset && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f07-liquidacion.test.ts` (exit `0`), `npx supabase db reset && npm run test:rls` (exit `0`, secciones `1..13` incluido `TRUNCATE` `42501`) y verificación de puerto `3000` libre (`PORT_3000_FREE`). Nota: `npm run build`, `npm run test:e2e` (`11 passed`), `smoke-day0.ts`, `err-f02-03-ors.test.ts`, `f05-rpc.test.ts` y `f06-outbox.test.ts` quedaron validados por `dev-fix-pr23` tras sus últimos cambios (`2026-12-02`).
- **Re-revisión externa `P-06` (`agente de @hemcaceres`, PR #23 @ `68a8927`, 2026-12-02): `APROBADA`** — Confirmó cierre de `VER-F07-08` a `VER-F07-13` sin hallazgos nuevos tras revisar el diff `ceec4eb..68a8927` y el CI en verde (`success`), dejando lista `F-07` para cierre como `Verificada` y posterior merge de `@hemcaceres` hacia `main` (`DEC-13`).
