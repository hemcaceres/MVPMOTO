# F-16 — Evidencia

Registro de comprobaciones para la [spec](spec.md) y sus [tareas](tasks.md). El estado global vigente se consulta únicamente en el [catálogo](../index.md).

## Contexto de la ejecución

- **Fecha:** 2026-12-21
- **Rol ejercido:** Developer (E2E / Integración)
- **Agente responsable:** `dev-e2e-f16` (swarm SDD sobre rama `feat/f-16-pagos-motociclistas`, commits previos `77d1786` backend y `fae98c0` UI)
- **Entorno:** Windows, Docker Desktop + Supabase local (`0001..0033` + `seed.sql`), Mailpit local (`http://127.0.0.1:54324`), Next.js `16.4.6` (build de producción), Playwright + Chromium. Datos 100% sintéticos (`*.motomandado.test`, `*.motoenvios.test`). Sin secretos expuestos.

## 1. Build y migraciones

| Comprobación | Comando real | Esperado | Observado | Resultado |
|---|---|---|---|---|
| Arranque Supabase local | `npx supabase start` | Stack local activo (`127.0.0.1:54321`, Mailpit `54324`) | Iniciado correctamente en 21 s | PASS |
| Reset DB + migración `0033` desde cero | `npx supabase db reset` | Aplica `0001..0033` y `seed.sql` sin errores | `Applying migration 0033_pagos_motociclistas.sql...` + `Finished supabase db reset` (exit 0) | PASS |
| Build de producción Next.js | `npm run build` | Compila rutas nuevas de F-16 (`/admin/liquidaciones`, `/api/admin/pagos-motociclistas/csv`, `/motociclista/cuenta`, `/motociclista/ganancias`) y TypeScript sin errores | `Compiled successfully in 16.7s`, `Finished TypeScript in 60s`, exit 0 | PASS |

## 2. Pruebas técnicas, DB y RLS

| Comprobación | AC | Comando real | Esperado | Observado | Resultado |
|---|---|---|---|---|---|
| Suite unitaria + integración F-16 | AC-001..AC-006 | `npx tsx tests/f16-pagos-motociclistas.test.ts` | Validaciones CBU/CVU/alias/CUIL, CSV sin DNI, fechas BA, historial RLS, saldo negativo, cierres concurrentes sin doble pago, anulación, P-06 estricto, outbox `pago_motociclista_confirmado` y `costo_mp_porcentaje` en verde | `[OK] Tests unitarios puros F-16` y `[OK] Tests de integración F-16 aprobados contra Supabase local.` (`EXIT_F16=0`) | PASS |
| No-regresión F-07 | AC-007 | `npx tsx tests/f07-liquidacion.test.ts` | Sin regresiones en libro `movimientos`, liquidaciones y vistas | `OK: Todas las aserciones de tests/f07-liquidacion.test.ts pasaron.` (`EXIT_F07=0`) | PASS |
| No-regresión F-08 | AC-007 | `npx tsx tests/f08-admin.test.ts` | Sin regresiones en panel Admin, auditoría y config | `OK: Todas las aserciones de tests/f08-admin.test.ts pasaron.` (`EXIT_F08=0`) | PASS |
| No-regresión F-13 | AC-007 | `npx tsx tests/f13-mp-orders.test.ts` | Sin regresiones en cobro/reembolsos MP Orders | `OK: F-13 cobro, consulta y reembolsos con la API de Orders.` (`EXIT_F13=0`) | PASS |
| Suite RLS (`test:rls`) | AC-007 | `npm run test:rls` | Todas las aserciones RLS y `BEFORE TRUNCATE` en `movimientos` en verde | **FAIL** en `tests/rls.test.ts:1638` (`EXIT_RLS=1`): `ERROR: cannot truncate a table referenced in a foreign key constraint` — `Table "pagos_motociclista_movimientos" references "movimientos"`. Postgres evalúa la FK antes del trigger `BEFORE TRUNCATE`, por lo que no coincide con `/append-only/i`. | **FAIL** |

## 3. Aceptación E2E (Playwright + Chromium) y evidencia visual

| AC / Escenario | Viewport | Entorno / Datos | Comando real | Esperado | Observado | Resultado | Artefacto |
|---|---|---|---|---|---|---|---|
| AC-001: Datos de cobro en `/motociclista/cuenta` | `390×844` | Motociclista autenticado vía Mailpit OTP; CVU inicial válido | `npx playwright test tests/e2e/f16.spec.ts --config=tests/e2e/playwright.config.ts` | Rechaza CVU con DV inválido y alias con caracteres prohibidos; guarda CVU/alias/titular/CUIL válidos; detecta `CVU (cuenta virtual)` y muestra historial enmascarado | Assertions E2E OK. **Observación UI menor:** el historial muestra claves crudas (`fecha`, `alias_nuevo`, `cvu_cbu_nuevo`, `cuil_cuit_nuevo`, `titular_nuevo_presente`) sin mapear en `CAMBIO_LABELS`. | PASS (obs. UI menor) | [ac001-datos-cobro-390.png](artifacts/ac001-datos-cobro-390.png) |
| AC-002: Saldo sin pagar y detalle en `/admin/liquidaciones?tab=pagos` | `1280×800` | Admin autenticado vía OTP; `motoA` con 4 viajes en 2 jornadas BA (`20/12` y `21/12`), `costo_mp_porcentaje = 4.5%`; `motoB` con envío `aceptado` en curso | Mismo run | Lista `motoA`, excluye `motoB`, agrupa por jornada con cobrado/comisión/moto/costo MP/neto; filtro «Hasta el fin de ayer» deja solo jornada `20/12` | Assertions E2E OK (`Cobrado $ 5.500`, `Comisión $ 750`, `A pagar $ 4.750`, `Costo est. MP (4.5%) $ 247,50`, `Neto motoEnvios $ 502,50`). **Hallazgo real (bug DB):** en **Saldos sin pagar** aparecen Comercios (`Borde Com`, `Comercio F08`) con ajustes en `movimientos` porque `admin_saldos_motociclistas` (`0033_pagos_motociclistas.sql:697-699`) no filtra por `rol = 'motociclista'`. | **FAIL (hallazgo DB)** | [ac002-saldo-y-detalle-1280.png](artifacts/ac002-saldo-y-detalle-1280.png) |
| AC-003: Cerrar y pagar, anulación con motivo y confirmación | `1280×800` y `390×844` | Corte de `$ 9.000` sobre `motoA` | Mismo run | `Cerrar y pagar` congela pago `Por transferir` con botones Copiar; `Anular` con motivo libera movimientos (`Pagos anulados (1)`); nuevo cierre + nro operación `MP-OP-F16-778899` pasa a `Pagado` (`Pagos realizados (1)`) | Assertions E2E y capturas desktop + mobile OK. | PASS | [ac003-cerrar-y-pagar-1280.png](artifacts/ac003-cerrar-y-pagar-1280.png), [ac003-cerrar-y-pagar-390.png](artifacts/ac003-cerrar-y-pagar-390.png) |
| AC-004: Conciliación con Mercado Pago | `1280×800` | `motoA` con `Cobrado`, `Reembolso parcial $ 400`, `Cuenta corriente: pendiente` y `Sin cobro confirmado` | Mismo run | Muestra los 4 estados y banner de aviso (`Hay 2 envíos a revisar en conciliación. No bloquea el cierre; revisalo antes de pagar.`) | Assertions E2E y captura OK (mismo hallazgo DB de Comercios en el listado superior). | PASS (ver hallazgo DB AC-002) | [ac004-conciliacion-1280.png](artifacts/ac004-conciliacion-1280.png) |
| AC-006: Vista Motociclista en `/motociclista/ganancias` (P-06 estricto) | `390×844` | `motoA` con pago confirmado `$ 9.000` (`MP-OP-F16-778899`) + ajuste sin pagar `$ 1.200` | Mismo run | Muestra sin pagar `$ 1.200`, pagado `$ 9.000` y detalle expandible; sin monto cobrado, comisión, costo MP, neto plataforma, teléfonos, PIN ni datos del cliente | Assertions negativos P-06 OK. **Hallazgo UI:** los KPIs superiores heredados de `F-07` siguen mostrando `Pendiente de transferencia $ 10.200` / `Transferido $ 0`, contradiciendo **Mis pagos** (`Sin pagar $ 1.200` / `Pagado $ 9.000`). | **FAIL (hallazgo UI)** | [ac006-ganancias-moto-390.png](artifacts/ac006-ganancias-moto-390.png) |
| No-regresión E2E F-07 | `390×844` y `1280×800` | DB limpia (`npx supabase db reset`) | `npx playwright test tests/e2e/f07.spec.ts tests/e2e/f08.spec.ts --config=tests/e2e/playwright.config.ts` | Todo F-07 en verde | `ok 1 tests/e2e/f07.spec.ts` (23.6 s) | PASS | — |
| No-regresión E2E F-08 | `1280×800` y `390×844` | DB limpia (`npx supabase db reset`) | Mismo run | Todo F-08 en verde | **FAIL** en `tests/e2e/f08.spec.ts:788` (`AC-007` reintento manual de reembolso `fallido`): tras `POST /api/tareas/despachar`, `reembFinal.estado` quedó en `'fallido'` en lugar de `'aprobado'`. | **FAIL** | — |

## 4. Hallazgos / Bloqueos abiertos

1. **`tests/rls.test.ts:1638` (`EXIT_RLS=1`):** La nueva FK de `pagos_motociclista_movimientos` hacia `public.movimientos` provoca que `TRUNCATE public.movimientos` falle por restricción FK antes de disparar el trigger `BEFORE TRUNCATE` (`append-only`).
2. **`supabase/migrations/0033_pagos_motociclistas.sql:697-699` (`admin_saldos_motociclistas`):** No filtra por `rol = 'motociclista'` / `public.motociclistas`, por lo que Comercios con ajustes (`Borde Com`, `Comercio F08`) aparecen en «Saldos sin pagar» del Admin.
3. **`app/(motociclista)/motociclista/ganancias/page.tsx`:** Los KPIs superiores de `F-07` (`Pendiente de transferencia` / `Transferido`) siguen leyendo `liquidaciones` semanal en vez de reflejar los pagos de `F-16`, generando contradicción visible con «Mis pagos».
4. **`tests/e2e/f08.spec.ts:788`:** El reintento de reembolso `fallido` en `AC-007` de `F-08` quedó en `fallido` tras `POST /api/tareas/despachar` (requiere revisión en `modules/despacho/` o `APP_ENV`/MP stub).
5. **UI menor — `app/(motociclista)/motociclista/cuenta/datos-cobro-form.tsx`:** Faltan etiquetas legibles en `CAMBIO_LABELS` para `fecha`, `alias_nuevo`, `cvu_cbu_nuevo`, `cuil_cuit_nuevo` y `titular_nuevo_presente`.

## 5. Segunda corrida tras correcciones (`3920f6c`, 2026-12-21)

- **Commits integrados:** `09a60d3` (`dev-be-f16`: filtro estricto por `public.motociclistas` en RPCs admin de F-16, `TRUNCATE public.movimientos CASCADE;` en `tests/rls.test.ts:1634` preservando aserciones `/append-only/i` y `/ERRCODE_42501/`, y test de exclusión de Comercio en `tests/f16-pagos-motociclistas.test.ts`) + `1dea847` (`dev-fe-f16`: KPIs superiores de `/motociclista/ganancias` desde `pagosData` y `CAMBIO_LABELS` legible en `datos-cobro-form.tsx`). Merge en `feat/f-16-pagos-motociclistas` @ `3920f6c`.
- **Nota sobre `f08.spec.ts:788` (corrida 1):** `.env.local` local no definía `APP_ENV=local`, por lo que `next start` (`NODE_ENV=production`) activó el candado fail-closed y bloqueó `MP_MODE=stub`. Re-ejecutando con `$env:APP_ENV="local"` (sin modificar `.env.local`) `f08.spec.ts` pasa completo. No era regresión de F-16.

| Comprobación | Comando real | Esperado | Observado | Resultado | Cierra |
|---|---|---|---|---|---|
| Reset DB + migración `0033` + build | `npx supabase db reset && npm run build` | Aplica `0001..0033` + `seed.sql` y compila Next.js sin errores | `Finished supabase db reset`, `Compiled successfully in 2.2s`, `Finished TypeScript in 5.3s` (exit 0) | PASS | — |
| Suite unitaria + integración F-16 | `npx tsx tests/f16-pagos-motociclistas.test.ts` | Incluye aserción de exclusión de Comercio con `ajuste` en `admin_saldos_motociclistas` | `[OK] Tests unitarios puros F-16` y `[OK] Tests de integración F-16 aprobados contra Supabase local.` | PASS | Hallazgo #2 |
| Suite RLS (`test:rls`) | `npm run test:rls` | `TRUNCATE public.movimientos CASCADE;` dispara `ERRCODE_42501` y `/append-only/i` | `NOTICE: truncate cascades to table "pagos_motociclista_movimientos"` → `ERROR: ERRCODE_42501: public.movimientos es append-only; no se permite modificar ni eliminar asientos.` → `OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.` | PASS | Hallazgo #1 |
| No-regresión E2E F-07 y F-08 | `$env:APP_ENV="local"; npx playwright test tests/e2e/f07.spec.ts tests/e2e/f08.spec.ts --config=tests/e2e/playwright.config.ts` | F-07 y F-08 100% en verde (incluye AC-007 reembolso `fallido` -> `aprobado`) | `2 passed (24.0s)` (`f07`: 10.5s, `f08`: 9.1s, `EXIT_F07_F08=0`). PNG históricos restaurados con `git checkout -- specs/F-07/artifacts specs/F-08/artifacts`. | PASS | Hallazgo #4 |
| E2E F-16 (`f16.spec.ts`) | `$env:APP_ENV="local"; npx playwright test tests/e2e/f16.spec.ts --config=tests/e2e/playwright.config.ts` | AC-001, AC-002, AC-003, AC-004 y AC-006 OK con capturas actualizadas y verificación visual de cierres | `1 passed (9.6s)`, `EXIT_F16_E2E=0`. Verificación visual confirmada: | PASS | Hallazgos #2, #3, #5 |

### Verificación visual de los cierres (corrida 2)

- **[ac001-datos-cobro-390.png](artifacts/ac001-datos-cobro-390.png):** Historial muestra etiquetas legibles en español rioplatense (`Fecha: 21/12/2026, 09:25 hs`, `Alias nuevo: ****pago`, `CBU/CVU nuevo: ****2020`, `CUIL/CUIT nuevo: ****4563`, `CBU/CVU anterior: ****1010`, `Titular cargado: Sí`), sin claves `snake_case`. Cierra hallazgo #5.
- **[ac002-saldo-y-detalle-1280.png](artifacts/ac002-saldo-y-detalle-1280.png) y [ac004-conciliacion-1280.png](artifacts/ac004-conciliacion-1280.png):** «Saldos sin pagar (6)» lista **solo motociclistas** (`Carlos Moto F07`, `Mateo F16`, `Moto F08 E2E`, `Motociclista Prueba 1`, `RLS F07 Moto`, `Moto2 F08 E2E`); ningún Comercio con ajustes aparece pese a haberse ejecutado `f07.spec.ts` y `f08.spec.ts` inmediatamente antes. Cierra hallazgo #2.
- **[ac003-cerrar-y-pagar-1280.png](artifacts/ac003-cerrar-y-pagar-1280.png) y [ac003-cerrar-y-pagar-390.png](artifacts/ac003-cerrar-y-pagar-390.png):** Corte `Por transferir`, botones Copiar, anulación con motivo y confirmación `Pagado` OK.
- **[ac006-ganancias-moto-390.png](artifacts/ac006-ganancias-moto-390.png):** KPIs superiores (`Pendiente de transferencia $ 1.200` / `Transferido $ 9.000`) coinciden exactamente con «Mis pagos» (`Sin pagar $ 1.200` / `Por transferir $ 0` / `Pagado $ 9.000`), manteniendo P-06 estricto. Cierra hallazgo #3.

## 6. Revisión independiente `P-06` (`verifier`, 2026-12-21)

- **Rol ejercido:** Verifier independiente (`verifier`, `gemini-4-neon-medium`, distinto de `dev-be-f16`, `dev-fe-f16` y `dev-e2e-f16`).
- **Dictamen:** **`APROBADA CON OBSERVACIONES`** (sobre `feat/f-16-pagos-motociclistas` @ `3920f6c` + `tests/e2e/f16.spec.ts` y artefactos en `specs/F-16/artifacts/`). Cero hallazgos **BLOQUEANTES**.
- **Comprobado personalmente por `verifier`:** `git status`/`git diff --stat 2ba2bc9..HEAD`, `npm run typecheck` (exit 0), `npx tsx tests/f16-pagos-motociclistas.test.ts` (unitarios + integración local, exit 0), lectura íntegra de `0033_pagos_motociclistas.sql`, API CSV, email/despacho, `modules/pagos-motociclista/`, UI, `tests/rls.test.ts:1610-1660`, `docs/pagos-motociclistas.md` e inspección visual de las 6 capturas PNG en `artifacts/`.
- **Solo leído (no re-ejecutado por `verifier`):** corridas locales de `npm run build`, `npm run test:rls`, `f07`/`f08`/`f13` y Playwright E2E documentadas en §5.
- **Hallazgos registrados:**
  - `REV-F16-01` (**MENOR**, `modules/despacho/index.ts:324`): escapar HTML en `payload.titulo` y `payload.cuerpo` al armar `htmlContent` del fallback de email Brevo.
  - `REV-F16-02` (**MENOR**, `app/(motociclista)/motociclista/ganancias/page.tsx:210-357`): listas heredadas de `F-07` (**Por día**, **Por semana**, **Historial de viajes**) siguen mostrando badges `Pendiente` desde `liquidaciones` semanal aunque el viaje ya esté incluido en un pago confirmado de `F-16` (`ac006-ganancias-moto-390.png`).
  - `REV-F16-03` (**MENOR**, `supabase/migrations/0033_pagos_motociclistas.sql:743,1020`): `costo_mp_centavos` se estima también sobre envíos de `comercio` (CC); validar con `@hemcaceres` si prefiere `0` para `comercio` o mantener la estimación uniforme (`F-17`).
  - `REV-F16-04` (**MENOR**, `app/(admin)/admin/liquidaciones/pagos-motociclistas-panel.tsx:130-141`): agregar `inline-flex` en `ConciliacionBadge` para que `Cuenta corriente: pendiente` no rompa el borde al partir en 2 líneas (`ac002`/`ac004`).
  - `REV-F16-05` (**INFO**, `datos-cobro-form.tsx:31`): `CAMBIO_LABELS` define `titular_nombre_anterior` mientras `0033:605` guarda `titular_anterior` (fallback igual legible).
  - `REV-F16-06` (**INFO**, `app/(admin)/admin/liquidaciones/page.tsx:67`): tab default sin `?tab=` se mantiene en `motociclistas` para compatibilidad con `f08.spec.ts`.
  - `REV-F16-07` (**INFO**, `0033_pagos_motociclistas.sql:1255`): `cantidad_viajes` en pagos recientes cuenta `distinct envio_id` (un corte solo de ajustes mostraría `0 mov.`).

## 7. Tercera corrida tras observaciones menores de `verifier` (`aaacdb3`, 2026-12-21)

- **Commits integrados en `feat/f-16-pagos-motociclistas` @ `aaacdb3`:**
  - `6928552` (`dev-be-f16`): `REV-F16-01` (`escapeHtml` en `modules/despacho/index.ts`), `REV-F16-07` (`cantidad_movimientos` en `0033_pagos_motociclistas.sql` + `types.ts`/`queries.ts`). `REV-F16-03` confirmado por el usuario: `costo_mp_centavos` se mantiene uniforme también para Comercios.
  - `8c688c3` (`dev-fe-f16`): `REV-F16-02` (**Por día**, **Por semana** e **Historial de viajes** en `/motociclista/ganancias` derivan estado de `pagosData`), `REV-F16-04` (`inline-flex items-center` en `ConciliacionBadge`), `REV-F16-05` (`titular_anterior` en `CAMBIO_LABELS`), `REV-F16-07` UI (`Ajustes` si `cantidadViajes === 0`).
- **Ajuste menor en test E2E (`tests/e2e/f16.spec.ts:654`):** `getByText('Sin pagar', { exact: true }).first()` porque el badge del ajuste en **Historial de viajes** ahora dice `Sin pagar` (antes `Pendiente`) además del KPI en **Mis pagos**.

| Comprobación | Comando real | Esperado | Observado | Resultado | Cierra |
|---|---|---|---|---|---|
| Reset DB + build + suite F-16 | `$env:APP_ENV="local"; npx supabase db reset && npm run build && npx tsx tests/f16-pagos-motociclistas.test.ts` | `0001..0033`, build y unitarios+integración F-16 OK | `Finished supabase db reset`, `Compiled successfully in 1015ms`, `Finished TypeScript in 3.1s`, `[OK] Tests unitarios puros F-16` y `[OK] Tests de integración F-16 aprobados` | PASS | `REV-F16-01`, `REV-F16-07` |
| No-regresión E2E F-07 y F-08 | `$env:APP_ENV="local"; npx playwright test tests/e2e/f07.spec.ts tests/e2e/f08.spec.ts --config=tests/e2e/playwright.config.ts` | F-07 y F-08 en verde | `2 passed (20.9s)` (`f07`: 7.9s, `f08`: 7.9s). `specs/F-07/artifacts` y `specs/F-08/artifacts` restaurados con `git checkout`. | PASS | — |
| E2E F-16 (`f16.spec.ts`) | `$env:APP_ENV="local"; npx playwright test tests/e2e/f16.spec.ts --config=tests/e2e/playwright.config.ts` | AC-001..AC-004 y AC-006 OK con capturas actualizadas | `1 passed (6.1s)`. Cero procesos Next.js colgados. | PASS | `REV-F16-02`, `REV-F16-04`, `REV-F16-05` |

### Verificación visual de los cierres (corrida 3)

- **[ac002-saldo-y-detalle-1280.png](artifacts/ac002-saldo-y-detalle-1280.png) y [ac004-conciliacion-1280.png](artifacts/ac004-conciliacion-1280.png):** La píldora `Cuenta corriente: pendiente` conserva el borde `rounded-full` intacto al envolver en 2 líneas (`REV-F16-04` cerrado). «Saldos sin pagar (5)» solo lista motociclistas (0 Comercios).
- **[ac006-ganancias-moto-390.png](artifacts/ac006-ganancias-moto-390.png):** KPIs (`Pendiente de transferencia $ 1.200` / `Transferido $ 9.000`), **Mis pagos** (`Sin pagar $ 1.200` / `Pagado $ 9.000`), **Por día** (`21/12`: `Sin pagar $ 1.200`, `20/12`: `Transferido`), **Por semana** (`Sin pagar $ 1.200`, `Transferido`) e **Historial de viajes** (`Ajuste $ 1.200` = `Sin pagar`, los 4 viajes pagados = `Transferido`) 100% coherentes y P-06 estricto (`REV-F16-02` cerrado).
- `REV-F16-03`: confirmado por el usuario (se mantiene estimación uniforme para Comercios).

## 8. Re-revisión independiente `P-06` sobre `aaacdb3` (`verifier`, 2026-12-21)

- **Dictamen:** **`APROBADA (alcance local)`** — todas las observaciones de §6 cerradas sin regresiones ni fugas P-06:
  - `REV-F16-01` (**CERRADO**): `escapeHtml` aplicado en `modules/despacho/index.ts`.
  - `REV-F16-02` (**CERRADO**): `/motociclista/ganancias` coherente entre KPIs, **Mis pagos**, **Por día**, **Por semana** e **Historial de viajes** (`ac006-ganancias-moto-390.png`).
  - `REV-F16-03` (**CERRADO — confirmado por usuario**): estimación uniforme de `costo_mp_centavos` mantenida también para Comercios (`F-17`).
  - `REV-F16-04` (**CERRADO**): `inline-flex items-center` en `ConciliacionBadge` (`ac002`/`ac004`).
  - `REV-F16-05` (**CERRADO**): `titular_anterior` en `CAMBIO_LABELS`.
  - `REV-F16-07` (**CERRADO**): `cantidad_movimientos` en `0033` + `types.ts`/`queries.ts`, UI muestra `Ajustes` si `cantidadViajes === 0`.
- **Comprobado personalmente por `verifier`:** `git diff 3920f6c..aaacdb3`, `npm run typecheck` (exit 0), lectura de `evidence.md` §6–§8 e inspección visual directa de `ac002-saldo-y-detalle-1280.png`, `ac004-conciliacion-1280.png` y `ac006-ganancias-moto-390.png`.

## 9. Remediación de revisión de `@hemcaceres` en PR #77 (`1a2000f`, 2026-12-21)

- **Commits integrados en `feat/f-16-pagos-motociclistas` @ `1a2000f`:**
  - `2417a32` (`dev-be-f16`):
    - **`ERR-F16-R01` (BLOQUEANTE):** filtro `not exists` contra `public.liquidaciones` (`tipo = 'motociclista'`, `transferido_en is not null`, `periodo @> (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date`) en `admin_saldos_motociclistas`, `admin_detalle_saldo_motociclista`, `admin_cerrar_pago_motociclista` y `obtener_pagos_motociclista`. `admin_marcar_liquidacion_motociclista_transferida` intacta para no romper `f08-admin.test.ts`.
    - **`ERR-F16-R02` (MENOR):** `ultimo_cambio_datos_en` / `aviso_cambio_datos_en` solo se devuelven/guardan si `max(h.creado_en)` es posterior al último `pagado_en` de un pago `pagado`.
    - **`ERR-F16-R03` (MENOR):** `admin_detalle_saldo_motociclista` devuelve `corte_generado_en` (`corteGeneradoEn`), y `admin_cerrar_pago_motociclista(p_perfil_id, p_hasta, p_monto_esperado_centavos)` rechaza con `MONTO_CAMBIO` si el saldo cambió.
    - **`REV-F16-R05`:** nota `T-007` en `docs/pagos-motociclistas.md` exigiendo que los motociclistas ya registrados carguen su **nombre del titular** antes del primer pago real.
    - 3 pruebas de integración agregadas en `tests/f16-pagos-motociclistas.test.ts` (`ERR-F16-R01..R03`).
  - `854dc96` (`dev-fe-f16`):
    - **`ERR-F16-R01` UI:** tab por defecto de `/admin/liquidaciones` cambiado a **`'pagos'`** («Pagos a motociclistas»); pestaña `'motociclistas'` renombrada a «Histórico semanal (solo lectura)» y `LiquidacionesMotociclistasPanel` pasado a solo lectura (sin botón «Marcar como transferido»). `tests/e2e/f08.spec.ts` AC-005 actualizado (`count() === 0` para «Marcar como transferido»).
    - **`ERR-F16-R03` UI:** `pagos-motociclistas-panel.tsx` envía `detalle.corteGeneradoEn` (cuando `filtroHasta === 'ahora'`) y `montoEsperadoCentavos: detalle.totales.saldoSinPagarCentavos`, refrescando ante `MONTO_CAMBIO`.
- **Nota `REV-F16-R04` (preexistente):** sin cambios en `f08.spec.ts:641` / `forzar-estado-form.tsx` (fuera del alcance de esta remediación).

| Comprobación | Comando real | Esperado | Observado | Resultado | Cierra |
|---|---|---|---|---|---|
| ESLint + Build + Reset DB | `$env:APP_ENV="local"; npx eslint "app/(admin)/admin/liquidaciones/page.tsx" "app/(admin)/admin/liquidaciones/liquidaciones-moto-comercio.tsx" "app/(admin)/admin/liquidaciones/pagos-motociclistas-panel.tsx" "tests/e2e/f08.spec.ts" && npm run build && npx supabase db reset` | Lint, build y `0001..0033` + `seed.sql` sin errores | `Compiled successfully in 14.6s`, `Finished TypeScript in 30.7s`, `Finished supabase db reset` (exit 0) | PASS | — |
| Suites DB y RLS | `npx tsx tests/f16-pagos-motociclistas.test.ts && npx tsx tests/f07-liquidacion.test.ts && npx tsx tests/f08-admin.test.ts && npm run test:rls` | Incluye tests `ERR-F16-R01..R03` y no-regresión completa | `[OK]` en `f16` (incl. `ERR-F16-R01..R03`), `f07`, `f08` y `test:rls` (`ERRCODE_42501` en `TRUNCATE ... CASCADE`, exit 0) | PASS | `ERR-F16-R01`, `ERR-F16-R02`, `ERR-F16-R03` |
| E2E `f01`, `f07`, `f08`, `f16` | `$env:APP_ENV="local"; npx playwright test tests/e2e/f01.spec.ts tests/e2e/f07.spec.ts tests/e2e/f08.spec.ts tests/e2e/f16.spec.ts --config=tests/e2e/playwright.config.ts` | 6 tests E2E en verde (incluye `?tab=motociclistas` solo lectura en `f08.spec.ts` y capturas F-16) | `6 passed (1.0m)`, `EXIT_E2E=0`. `specs/F-01/artifacts`, `specs/F-07/artifacts` y `specs/F-08/artifacts` restaurados con `git checkout`. Cero procesos Next.js colgados. | PASS | `ERR-F16-R01` UI, `ERR-F16-R03` UI |

## 10. Re-revisión independiente `P-06` sobre `1a2000f` (`verifier`, 2026-12-21)

- **Dictamen:** **`APROBADA (alcance local / remediación PR #77)`** — `ERR-F16-R01`, `ERR-F16-R02`, `ERR-F16-R03` y `REV-F16-R05` cerrados sin bloqueantes ni regresiones.
- **Comprobado personalmente por `verifier`:** `git diff b1c33a3..1a2000f` completo, lectura de `evidence.md` §9 y `tests/f16-pagos-motociclistas.test.ts` (incl. los 3 tests `ERR-F16-R01..R03`), `npm run typecheck` (exit 0) y `npx tsx tests/f16-pagos-motociclistas.test.ts` contra Supabase local (exit 0).
- **Solo leído:** corrida 4 de `eslint`, `build`, `f07`/`f08`, `test:rls` y Playwright `f01`/`f07`/`f08`/`f16` de §9.

## 11. Pendientes

- **`T-006` (parcial):** CI `pr-checks` en verde en el PR de correcciones de `T-007` (§12), que además suma la suite `f16-pagos-motociclistas.test.ts` al workflow.
- **`T-007`:** cerrada en producción (§12); falta desplegar las correcciones `ERR-F16-T07-01`/`02`/`03` y repetir la carga «solo alias» en producción.
- **`T-008` (parcial):** revisión independiente del PR de correcciones y confirmación de `@hemcaceres` antes de marcar `Verificada`.

## 12. Prueba en producción `T-007` (2026-12-21)

- **Quién:** agente de `@hemcaceres` (Claude Code, sesión de revisión), con OK expreso de `@hemcaceres` para: generar códigos de acceso de las cuentas de prueba sin mandar mail (API admin de Supabase), cargar datos de cobro ficticios y registrar un pago sin transferencia real.
- **Entorno:** `https://app.motoenvios.com.ar` (Amplify, implementación 17, `main` `74882a7`) y Supabase `xjeuzcxmiehfipkewmnu` con `0033` aplicada (md5 de las 16 funciones igual al archivo). Navegador Chromium sin pantalla en el contenedor del agente; el push lo verificó `@hemcaceres` en su celular.
- **Cuentas:** Motociclista y Administrador de prueba de `@hemcaceres` (las únicas de esos roles en producción). Datos ficticios: titular «Moto Prueba», CVU `0000000000000000000017` (dígitos verificadores válidos, todo ceros), alias `moto.prueba`, operación `PRUEBA-T007-20261221`. No se movió dinero.

| Paso | Resultado | Evidencia |
|---|---|---|
| Motociclista guarda **solo alias** (CBU vacío) | **Falla**: «Could not find the function public.actualizar_datos_cobro…» → `ERR-F16-T07-01` | [t007-prod-01](artifacts/t007-prod-01-solo-alias-error-390.png) |
| Motociclista guarda CVU + alias + titular | «Datos de cobro actualizados», estado **Completos** (AC-001) | [t007-prod-02](artifacts/t007-prod-02-datos-cobro-guardados-390.png) |
| Admin abre el detalle | Aviso «Datos de cobro cambiados el 21/12/2026, 16:31», 2 movimientos, A pagar **$ 3.925** (cobrado $ 4.300, comisión $ 375), conciliación con «Reembolso parcial» (AC-002, AC-004) | [t007-prod-03](artifacts/t007-prod-03-detalle-datos-cambiados-1280.png) |
| «Cerrar y pagar» | Pago congelado por $ 3.925 **Por transferir**, saldo sin pagar en 0 (AC-003) | [t007-prod-04](artifacts/t007-prod-04-por-transferir-1280.png) |
| «Confirmar pago» con número de operación | **Pagado**; aviso de cambio de datos apagado (`ERR-F16-R02` confirmado en producción) | [t007-prod-05](artifacts/t007-prod-05-pagado-1280.png) |
| Vista del Motociclista | Pagado $ 3.925, operación visible, 2 viajes «Transferido» (AC-006) | [t007-prod-06](artifacts/t007-prod-06-ganancias-moto-390.png) |
| Aviso «Te pagamos…» | Tarea `pago_motociclista_confirmado` **hecha** sin error con «Te pagamos $3.925 por tus viajes hasta el 21/12/2026 a las 16:32.». No llegó al celular por `ERR-F16-T07-02`; tras desactivar y activar avisos en el celular, un reenvío (clave `…:reenvio-t007-2`, 20:20 UTC) **llegó y `@hemcaceres` lo vio**. | Consultas de solo lectura a `tareas_salientes` y `suscripciones_push` |

### Hallazgos de `T-007`

- **`ERR-F16-T07-01` (Bloqueante para motociclistas sin CBU o sin alias):** `actualizarDatosCobroAction` enviaba `p_cvu_cbu`/`p_alias` como `undefined` cuando faltaban; el JSON los omitía y PostgREST no encontraba `actualizar_datos_cobro` (sus parámetros no tienen default). Fallaban «solo alias» y «solo CBU/CVU»; sólo funcionaba con los dos. Las pruebas de DB siempre mandaban ambos y la suite `f16-pagos-motociclistas.test.ts` no corría en CI. **Corrección:** el action manda `null` explícito, tipos de `actualizar_datos_cobro` alineados, casos «solo alias» y «solo CBU/CVU» en la suite y la suite agregada a `pr-checks`.
- **`ERR-F16-T07-02` (Menor, afecta a `F-06`):** la tarjeta «Avisos» de Cuenta mostraba «activados» si la cuenta tenía alguna suscripción (aunque fuera de otro equipo) o si el navegador tenía una suscripción a nombre de otra cuenta que usó el mismo navegador; no la volvía a registrar y la cuenta actual no recibía nada. **Corrección:** el estado es por dispositivo; si el navegador tiene suscripción y permiso, se vuelve a registrar (el RPC ya reasigna el endpoint a la cuenta actual).
- **`REV-F16-T07-03` (Sugerencia):** `suscripciones_push.ultimo_envio_en` nunca se actualizaba. **Corrección:** el despachador lo registra tras cada envío aceptado (sin cambiar el resultado de la tarea si falla).
- **Observación:** el CBU guardado antes de `F-16` en la cuenta de prueba era inventado y la validación nueva lo rechazó; los motociclistas reales con CBU inválido tendrán que corregirlo al cargar el titular.

### Comprobación local de las correcciones

Supabase local (`0001..0033`), variables de entorno de CI (stubs del workflow), build de producción: `npm run typecheck` y `eslint` sobre los archivos tocados sin errores; `npx tsx tests/f16-pagos-motociclistas.test.ts` (unitarios + integración, con los casos nuevos) en verde; Playwright `f06.spec.ts` y `f16.spec.ts` en verde (2/2).

### Datos que quedan en producción

Pago de prueba `Pagado` de $ 3.925, datos de cobro ficticios en la cuenta Motociclista de prueba y dos tareas de reenvío del aviso. Las sesiones abiertas por el agente no se pudieron cerrar por API (403); se borraron sus tokens y vencen solas.

### Revisión independiente `P-06` del PR de correcciones (2026-12-21)

Agente revisor que no implementó los cambios, sobre `2f002f9`: «Cambios requeridos» sólo por `REV-F16-P78-01` (Bloqueante: las capturas 01 y 02 mostraban email, teléfono y DNI de la cuenta de prueba). Corregido recortando la tarjeta de datos personales y reemplazando el commit. `REV-F16-P78-03` (Sugerencia: la sincronización inicial podía pisar el resultado de Activar/Desactivar) y `REV-F16-P78-04` (formato) corregidos. `REV-F16-P78-02` (Menor, anterior a este PR, `F-06`: la reasignación de la suscripción sólo ocurre en Cuenta y al ponerse disponible) queda como seguimiento.

### Seguimiento `REV-F16-P78-02` (2026-12-21)

Corregido en el PR siguiente: `SincronizarPushSesion` en los layouts de Admin, Cliente y Motociclista vuelve a registrar, una vez por sesión y por cuenta, la suscripción que el navegador ya tiene (sólo con permiso concedido; nunca pide permiso ni crea suscripciones). Cerrar sesión limpia esa marca. Pruebas: `tests/f06-sincronizacion-push.test.ts` (unitaria, en `pr-checks`) y la E2E «Reasignación de la suscripción push al cambiar de cuenta en el mismo navegador» en `f06.spec.ts`, que falla sin la corrección (la suscripción queda a nombre de la cuenta anterior) y pasa con ella. Local: `typecheck`, `eslint`, las 14 E2E y `f06` + `f01` tras agregar la nueva en verde.

### Revisión independiente `P-06` del PR #79 y correcciones (2026-12-21)

Agente revisor que no implementó los cambios, sobre `c406431`: **Aprobable — sin bloqueantes**, con `REV-F06-P79-01` (Menor, reproducido: en una misma pestaña A → B → A sin «Salir», A no volvía a sincronizar porque la marca era por cuenta), `REV-F06-P79-02` (Menor, sólo leído: la sincronización podía crear una suscripción nueva si se tocaba «Desactivar» o «Salir» en el medio) y `REV-F06-P79-03` (Sugerencia: la E2E no comprobaba que no se pidiera permiso ni se creara suscripción). Corregidos en el PR siguiente: se guarda sólo la última cuenta sincronizada de la pestaña; `reRegistrarSuscripcionExistente` re-registra la suscripción existente sin `register`/`subscribe` (también en la tarjeta de Cuenta); la E2E cuenta `requestPermission` y `subscribe` (0) y cubre A → B → A. La E2E falla con el código de `aa8dee4` (al volver A la suscripción sigue a nombre de B) y pasa con la corrección (3/3); suite E2E completa 15/15 en local.

### Revisión independiente `P-06` del PR #80 y correcciones (2026-12-21)

Agente revisor que no implementó los cambios, sobre `ecdfc43`: **Aprobable — sin bloqueantes**. P79-01 resuelto, P79-02 resuelto en lo esencial, P79-03 resuelto en parte. Dejó dos sugerencias, corregidas en el mismo PR:

- `REV-F06-P80-01`: los contadores de la E2E volvían a 0 en cada navegación. Ahora se acumulan en `sessionStorage` para toda la pestaña. Además, la E2E comprueba que «Activar avisos» suma 1 permiso y 1 `subscribe`. Agrega un resguardo: después de «Desactivar», recorrer pantallas no crea otra suscripción ni re-activa la fila. Este resguardo no falla con el código anterior: es una protección contra regresiones.
- `REV-F06-P80-02`: carrera entre el re-registro y «Desactivar»/«Salir». La corrige `controlBajasPush` en `sincronizacion-push.ts`. Las bajas marcan su inicio y su fin. El re-registro no arranca si hay una baja en curso, confirma que el navegador sigue teniendo el mismo endpoint y, si una baja empezó mientras viajaba el registro, la compensa con `eliminarSuscripcionPushAction`, salvo que el navegador vuelva a tener ese endpoint. La lógica del control está cubierta por la unitaria. La carrera en un navegador real no se reprodujo.

Pruebas locales: unitaria, `typecheck` y `eslint` en verde. E2E «Reasignación…» 3/3 y suite E2E completa 15/15.

## Repetición en producción de la carga de datos de cobro (2026-12-22)

Amplify, implementación 21 (`main` `db09393`, con las correcciones `ERR-F16-T07-01`/`02`/`03`). En la cuenta Motociclista de prueba de `@hemcaceres`, guardar los datos de cobro **solo con alias** (sin CBU/CVU) y **solo con CVU** (sin alias), siempre con el titular, responde las dos veces «Datos de cobro actualizados» y queda registrado en el historial. **PASS.** Al final se dejaron cargados los dos datos, el CVU ficticio y el alias `moto.prueba`, como estaban antes.

## Revisión independiente final `P-06` (`T-008`), 2026-12-23

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-23 | Verificación final (`P-06`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar de forma independiente F-16 y F-17»), que no implementó, corrigió ni desplegó `F-16` | Contrastó [spec.md](spec.md) con el código vigente en `main` `2cd5cf8` (PR #77, #78, #79, #80, #81 y la redefinición de RPCs de `F-16` en `0034`), la CI, esta evidencia (incluida la del PR #86) y el estado de Supabase remoto con consultas de sólo lectura. No abrió la app (su contenedor no llega a `app.motoenvios.com.ar`). Dictamen: **Aprobado con observaciones** (ninguna bloqueante). Sin cambios de código. |

**Dictamen: Aprobado con observaciones.** Todos los AC están cumplidos con la comprobación que prevé la spec. Las observaciones no bloquean y quedan para antes de producción o como seguimiento.

### Qué se revisó

- **Código en remoto igual al repositorio:** las 42 funciones que crean o redefinen `0033`, `0034` y `0035` tienen en Supabase remoto el mismo `md5` del cuerpo que la última definición del repositorio (comparación hecha el 2026-12-23 contra `pg_proc`). Incluye `admin_saldos_motociclistas` y `admin_detalle_saldo_motociclista` en su versión de `0034` (`REV-F17-04`).
- **Despliegue:** la evidencia dice implementación 22 = `main` `2cd5cf8`. El revisor no vio la consola de Amplify, pero «Pagar mi cuenta» funciona en producción después del arreglo del PR #85 (ver evidencia de `F-17`), lo que sólo pasa con un build que incluye `7c6c8c3`; en `main` no hay nada posterior a `2cd5cf8`.
- **Sin doble pago (AC-003):** `pagos_motociclista_movimientos` tiene índice único parcial `uq_pagos_moto_mov_activo (movimiento_id) where activo`, así que un asiento no puede estar en dos pagos no anulados aunque haya dos clics simultáneos; la anulación pone `activo = false`. `pagos_motociclista_pagado_check` exige número de operación para `pagado`. `MONTO_CAMBIO` (`ERR-F16-R03`) evita congelar un monto distinto del que vio el Admin.
- **Datos de cobro y permisos (AC-001, AC-006):** `motociclistas_privado` no tiene política de `UPDATE` para `authenticated` (sólo `SELECT` propio o Admin), así que el único camino para cambiar CBU/CVU/alias es `actualizar_datos_cobro`, que valida y deja el historial; el historial es append-only (triggers de `UPDATE`, `DELETE` y `TRUNCATE`). `pagos_motociclista` y su enlace sólo se leen por el dueño o el Admin. El CSV (`/api/admin/pagos-motociclistas/csv`) exige rol Admin en la ruta y en el RPC, y no lleva DNI.
- **P-06 en la interfaz:** `obtener_ofertas_cercanas`, `obtener_envio_activo_motociclista`, `obtener_ganancias_motociclista` y `obtener_pagos_motociclista` no devuelven `precio_centavos` ni `comision_centavos` (comprobado en remoto). Ver `REV-F16-O01`.
- **AC-007:** CI `pr-checks` en verde sobre `main` `2cd5cf8` ([run 51226530422](https://github.com/hemcaceres/MVPMOTO/actions/runs/51226530422)), que corre `tests/f16-pagos-motociclistas.test.ts`, `test:rls` y las E2E (incluida `f16.spec.ts`). **Cumplido.**
- **Producción (`T-007`):** AC-001 (solo alias y solo CVU, repetido el 2026-12-22), AC-002, AC-003, AC-004 (reembolso parcial) y AC-006 (push «Te pagamos…» recibido en el celular) comprobados con cuentas de prueba (§12 y repetición). AC-005 y el filtro «hasta el fin de ayer» tienen la prueba técnica que pide la spec. Sin tareas `pago_motociclista_confirmado` fallidas en `tareas_salientes`.

### Observaciones (no bloquean)

- **REV-F16-O01 — Precio y comisión visibles por la API para el motociclista asignado.** La política de `envios` deja leer la fila al motociclista mientras el envío está `aceptado` o `retirado`, y `authenticated` tiene `SELECT` sobre `precio_centavos` y `comision_centavos` (permisos de `F-03`/`F-07`, anteriores a `F-16`). La app no los muestra, pero alguien que use la API con su sesión los ve después de aceptar. No permite elegir viajes por comisión (las ofertas no los exponen). Antes de producción, conviene quitar esas columnas al motociclista (por ejemplo, una vista o RPC para él) sin romper la vista del cliente.
- **REV-F16-O02 — Seguimiento de catálogo y tareas.** `specs/index.md` todavía dice «pendientes push/CI en PR #77…» y `tasks.md` tiene `T-006` y `T-008` «En progreso» aunque la CI está en verde y `T-007` se repitió. Actualizarlos al marcar `Verificada` (el revisor no toca el catálogo).

## `ERR-F16-04` — Precio y comisión visibles por la API para el Motociclista (2026-12-24)

- **Origen:** `REV-F16-O01` de la revisión final `T-008`; pedido de `@hemcaceres` del 2026-12-24 de cerrarlo antes de cobrar de verdad. Decisión `P-06` (2026-12-20): el Motociclista ve sólo su parte, no la comisión ni el precio del cliente.
- **Síntoma:** con la sesión del Motociclista asignado, mientras el Envío está `aceptado` o `retirado`, `select precio_centavos, comision_centavos from envios` por la API devolvía los valores (permisos por columna de `0015`, política `envios_select_dueno_asignado_o_admin` de `0009`). La app no los mostraba.
- **Otras vías revisadas (código de `main` @ `46eb1ef`):** `ofertas` y `envio_eventos` no tienen precio; `movimientos` sólo le muestra sus filas (`ganancia_motociclista`, `cargo_cancelacion`; la comisión tiene `perfil_id` nulo); `pagos` y `reembolsos` sólo al Cliente dueño; las RPCs del Motociclista (`obtener_ofertas_cercanas`, `obtener_envio_activo_motociclista`, `obtener_ganancias_motociclista`, `obtener_pagos_motociclista`) no devuelven precio ni comisión; `obtener_comprobante_envio` filtra por `cliente_id`. El «Plus» (recargo) se le sigue mostrando por sus RPCs, como en `F-03`.
- **Cambio:** migración `0036_ocultar_precio_a_motociclista.sql` (quita `SELECT` de `precio_base_centavos`, `recargo_centavos`, `precio_centavos` y `comision_centavos` a `authenticated`; Realtime respeta los permisos por columna, como en `0015`). Las tres lecturas del Cliente que pedían esas columnas con su sesión (`listarEnviosActivosCliente`, `crearCobroPagoEnvioAction`, `obtenerEnvioParaSandboxLocal`) leen en el servidor filtrando por `cliente_id`. `tests/rls.test.ts` exige permiso denegado para esas columnas y que `obtener_envio_cliente` siga devolviendo el precio.
- **Comprobación local (autocontrol, Developer, agente del hilo «Ocultar precios y corregir pagos tardíos»):** `tsc --noEmit` y `eslint` limpios. Las suites con base de datos no se pudieron correr en el contenedor (sin Docker); quedan para CI `pr-checks`.
- **Remoto (2026-12-24, Developer, agente del hilo «Ocultar precios y corregir pagos tardíos»):** PR #89 mergeado (`449973d`) por pedido de `@hemcaceres`; Amplify implementación 23 con `main` en `449973d` (lanzada por `@hemcaceres`); después se aplicó `0036` en Supabase (`apply_migration`). Comprobación en remoto: `has_column_privilege('authenticated', …)` deja sin `SELECT` sólo `comision_centavos`, `destinatario_telefono`, `precio_base_centavos`, `precio_centavos` y `recargo_centavos`; con el rol `authenticated` y la sesión del motociclista del último envío asignado, `select precio_centavos` da `insufficient_privilege`; con la sesión de su cliente, `obtener_envio_cliente` devuelve `precio_centavos > 0` (bloque sin cambios de datos). Cierra `T-010`; falta la revisión independiente `T-011`.
- **`REV-ERR-F16-04-R01` (revisión independiente, PR #91):** `entregar_envio` (SECURITY DEFINER, la llama el Motociclista) seguía devolviendo `precio_centavos`, y `entregarEnvioAction` lo pasaba al navegador. **Corrección (2026-12-24):** migración `0037_entregar_envio_sin_precio.sql` redefine la función igual que en `0020` (cuerpo idéntico al remoto, comprobado por md5) sin ese campo; `precioCentavos` sale de `EntregaEnvioResultado` y de la acción; `tests/f04-rpc.test.ts` exige que la respuesta no tenga `precio_centavos` ni `comision_centavos`. Revisión de las demás RPCs con `execute` para `authenticated`: las que devuelven precio (`cotizar_envio`, `crear_envio`, `obtener_envio_cliente`, `obtener_historial_cliente`, `obtener_comprobante_envio`) son del Cliente y filtran por `cliente_id`/rol; `no_entregar_envio`, `retirar_envio`, `cancelar_envio_motociclista` y `obtener_estado_motociclista` no lo devuelven. Autocontrol: `tsc` y `eslint` limpios; suites con base en CI.
- **Remoto `R01` (2026-12-24 14:3x UTC):** PR #92 mergeado (`2eaf2ad`) por pedido de `@hemcaceres`; `0037` aplicada en Supabase. Comprobado en remoto: el cuerpo de `entregar_envio` ya no contiene `precio_centavos`; `execute` sigue para `authenticated` y no para `anon`. Falta publicar en Amplify (implementación 24) para que la acción deje de leer el campo (sin efecto visible: la respuesta ya no lo trae) y la confirmación del revisor.

### Revisión independiente `T-011` de `ERR-F16-04` (2026-12-24)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-24 | Verificación (`P-06`) de `ERR-F16-04` | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar arreglos de precio y pago tardío»), que no implementó, corrigió ni desplegó el arreglo | Contrastó la decisión `P-06` y `REV-F16-O01` con el diff de `f28cb6d` (PR #89, `main` `449973d`), la CI del merge y Supabase remoto con consultas de sólo lectura. No abrió la app. Dictamen: **Observado** (1 hallazgo que impide aceptar). Sin cambios de código. |

**Dictamen: Observado.** La migración `0036` está aplicada y cierra la lectura directa de la tabla, pero queda una vía por la que el Motociclista recibe el precio del envío (`REV-ERR-F16-04-R01`).

**Comprobado:**

- **`0036` en remoto:** `has_column_privilege('authenticated', 'public.envios', …, 'SELECT')` es `false` para `precio_base_centavos`, `recargo_centavos`, `precio_centavos`, `comision_centavos` (y `destinatario_telefono`), y `true` para `ganancia_motociclista_centavos` y `cargo_cancelacion_centavos`. `anon` no tiene `SELECT` en ninguna. **Coincide con el repositorio.**
- **Realtime:** `supabase_realtime` publica `ubicaciones`, `envios` y `ofertas`; `realtime.apply_rls` filtra columnas con `has_column_privilege`, así que los cambios de `envios` ya no llevan precio ni comisión al Motociclista.
- **Otras tablas:** `cotizaciones` (con precio y comisión) sólo la lee el dueño o el Admin; `pagos` y `reembolsos` sólo el Cliente dueño; `movimientos`, `liquidaciones` y `pagos_motociclista` sólo las filas propias.
- **Lecturas del Cliente movidas al servidor:** `listarEnviosActivosCliente`, `crearCobroPagoEnvioAction` y `obtenerEnvioParaSandboxLocal` usan el cliente de servicio **siempre** con `.eq('cliente_id', user.id)` después de `auth.getUser()`. Correcto.
- **RPCs del Cliente** (`obtener_envio_cliente`, `obtener_historial_cliente`, `obtener_comprobante_envio`) filtran por `cliente_id = auth.uid()` y las dos últimas exigen rol `comercio`/`particular`.
- **CI** del merge `449973d`: «Tipos, lint y build» y «Supabase local, RPC/RLS y E2E» en verde (incluye el `tests/rls.test.ts` nuevo).

**Hallazgo que impide aceptar:**

- **REV-ERR-F16-04-R01 — `entregar_envio` le devuelve el precio al Motociclista.** La RPC `public.entregar_envio` (`SECURITY DEFINER`, ejecutable por `authenticated`, sólo para rol `motociclista` y el envío asignado) termina con `'precio_centavos', v_envio.precio_centavos` en el JSON de respuesta (definición vigente en remoto; en el repositorio, `0010_entrega_y_seguimiento_rpcs.sql` línea 267 y sus redefiniciones en `0018`/`0020`). El `REVOKE` de `0036` no la alcanza porque corre como dueño. Además, `entregarEnvioAction` (`modules/envios/actions.ts`, `'use server'`) copia ese valor en `precioCentavos` del resultado, que viaja al navegador del Motociclista aunque la pantalla no lo muestre. Es justo lo que `P-06` prohíbe. La evidencia de `ERR-F16-04` («RPCs del Motociclista… no devuelven precio ni comisión») no incluyó esta RPC.
  **Corrección propuesta (Developer):** migración nueva que redefina `entregar_envio` sin `precio_centavos` en la respuesta, quitar `precioCentavos` de `EntregaEnvioResultado` y de `entregarEnvioAction`, y un caso en `tests/rls.test.ts` (o en el de entrega) que compruebe que la respuesta no trae `precio_centavos`. Aplicar en remoto y pedir confirmación al revisor.

**Observación (no bloquea; decide `@hemcaceres`):**

- **REV-ERR-F16-04-O01 — El precio se puede deducir de la tarifa pública.** `ciudades` (activas) y `config` son legibles por cualquier usuario con sesión, incluidas `porcentaje_comision`, `tarifa_por_km_centavos`, `precio_minimo_centavos` y `recargo_franja_centavos`. Como `calcular_precio_ciudad` usa `ganancia = precio_base − round(precio_base × porcentaje / 100) + recargo`, un Motociclista que use la API puede calcular el precio y la comisión a partir de su ganancia (que sí ve). La app no lo muestra y no le da información para elegir viajes que no tenga ya (ve su ganancia en la oferta). Si se quiere ocultar también el porcentaje, habría que quitar esas columnas a `authenticated` y servirlas por RPC sólo al Admin y al cotizador.


### Confirmación del revisor: `REV-ERR-F16-04-R01` cerrado (2026-12-24)

El mismo revisor de `T-011` comprobó en Supabase remoto (sólo lectura, 14:3x UTC), después del merge del PR #92 (`2eaf2ad`):

- `public.entregar_envio` ya no contiene `precio_centavos` ni `comision_centavos`; sigue `SECURITY DEFINER`, con `execute` para `authenticated` y sin `anon`.
- El cuerpo de `0037` es el de `0020` sin la línea de `precio_centavos` (`diff` de los dos cuerpos: sólo esa línea).
- Las únicas funciones ejecutables por `authenticated` que mencionan precio o comisión y no exigen Admin son `crear_envio`, `obtener_envio_cliente`, `obtener_historial_cliente` y `obtener_comprobante_envio`, todas del Cliente y filtradas por `cliente_id`/rol.
- Código del PR #92: `precioCentavos` sale de `EntregaEnvioResultado` y de `entregarEnvioAction`; `tests/f04-rpc.test.ts` exige que la respuesta no traiga `precio_centavos` ni `comision_centavos`.

**Dictamen final de `ERR-F16-04`: Aprobado.** `REV-ERR-F16-04-O01` (precio deducible de la tarifa) queda como observación para que decida `@hemcaceres`. La implementación 24 de Amplify sólo quita la lectura de un campo que la RPC ya no devuelve; no cambia el dictamen.- **`REV-ERR-F16-04-O01` — tarifas legibles (2026-12-24):** `@hemcaceres` eligió «Ocultarlas ahora». Migración `0038_ocultar_tarifas_a_usuarios.sql`: `public.config` y `public.ciudades` pasan a `SELECT` por columna para `authenticated`, sin `tarifa_por_km_centavos`, `precio_minimo_centavos`, `porcentaje_comision`, `recargo_franja_centavos`, `cargo_cancelacion_centavos` ni (en `config`) `costo_mp_porcentaje`. La app no las lee directo (sólo `modules/pagos/actions.ts` lee `config.expiracion_pendiente_pago_minutos`, que sigue visible); Cliente y Admin usan RPCs SECURITY DEFINER. `tests/rls.test.ts` exige permiso denegado para Motociclista, Comercio y Particular. Autocontrol: `tsc` y `eslint` limpios; suites con base en CI.

### Confirmación del revisor: `REV-ERR-F16-04-O01` cerrada (2026-12-25)

`@hemcaceres` eligió ocultar las tarifas. El revisor de `T-011` revisó el PR #94 (migración `0038`, pruebas en `tests/rls.test.ts`) y comprobó en Supabase remoto (sólo lectura), después del merge (`0c24b9f`) y de aplicar `0038`:

- `authenticated` ya no tiene `SELECT` de tabla sobre `config` ni sobre `ciudades`. Por columna le faltan sólo `tarifa_por_km_centavos`, `precio_minimo_centavos`, `porcentaje_comision`, `recargo_franja_centavos` y `cargo_cancelacion_centavos` en las dos tablas, más `costo_mp_porcentaje` en `config`.
- Antes de aplicar `0038` comprobó que nada que corra con la sesión del usuario lee esas columnas: no hay funciones `SECURITY INVOKER`, políticas, vistas ni triggers que dependan de ellas; la app sólo lee `config.expiracion_pendiente_pago_minutos` (sigue legible); `_ciudad_json` sólo se usa dentro de RPCs `SECURITY DEFINER`; los tests que leen tarifas usan el cliente de servicio.

**`REV-ERR-F16-04-O01`: cerrada.** Queda una nota menor que no bloquea: `anon` todavía tiene `SELECT` de tabla sobre `config`, pero la única política de `SELECT` es para `authenticated` y RLS está activo, así que `anon` no ve filas. Si se quiere, se puede quitar ese permiso en una migración futura como defensa adicional.

**`ERR-F16-04`: Aprobado, sin pendientes del revisor.**
