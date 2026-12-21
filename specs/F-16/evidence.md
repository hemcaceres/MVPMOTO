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

## 9. Pendientes

- **`T-006` (parcial):** CI `pr-checks` en GitHub Actions pendiente de push/PR autorizado.
- **`T-007`:** Migración `0033` en Supabase remoto, despliegue manual en Amplify y prueba en producción con push real (con `@hemcaceres`).
- **`T-008` (parcial):** Dictamen local `P-06` **`APROBADA (alcance local)`** sobre `aaacdb3`; pendiente confirmación final en PR y post-`T-007` antes de marcar `Verificada`.
