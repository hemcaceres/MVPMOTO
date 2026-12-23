# F-17 — Evidencia de implementación y comprobaciones

Registro de actividades, comprobaciones técnicas, aceptación funcional, evidencia visual y revisión independiente de la [spec](spec.md).

## Actividades y responsables

| Fecha | Rol | Responsable | Salida |
|---|---|---|---|
| 2026-12-20 | Aprobación contrato | `@hemcaceres` | Spec `F-17` aprobada (PR #76, `257dbbb`) con P-01..P-06 resueltas. |
| 2026-12-21 | Reserva | `@joseferchamorro` | Implementación tomada (Issue #75, `2ba2bc9`). |
| 2026-12-22 | Leader / Developer | Agente Antigravity (rama `feat/f-17-cuenta-corriente-comercios`) | Migración `0034_cuenta_corriente_comercios.sql`, `seed.sql`, `lib/database.types.ts`, backend Mercado Pago/outbox/`modules/cuenta-corriente/`, UI Comercio y Admin, pruebas `tests/f17-cuenta-corriente.test.ts` y `tests/e2e/f17.spec.ts`, actualización de `.github/workflows/pr-checks.yml`. Autocontrol local completo en verde. |
| 2026-12-22 | Verifier (Ronda 1 — `P-06`) | Subagente independiente `bd73fd3f-9a82-4d6f-8699-9b0d96022b5c` | Dictamen `CAMBIOS REQUERIDOS` (alcance local): 2 bloqueantes (`REV-F17-01`, `REV-F17-02`), 4 menores (`REV-F17-03`..`06`) y 1 sugerencia (`REV-F17-07`). |
| 2026-12-22 | Developer (`P-07`) | Agente Antigravity (rama `feat/f-17-cuenta-corriente-comercios`) | Corrección de `REV-F17-01` (`conciliarPagoCuentaCorrienteEnServidor`), `REV-F17-02` (`MES_ANTERIOR_IMPAGO` en `admin_actualizar_liquidacion_comercio`), `REV-F17-03` (`git restore` de 72 PNGs históricos en `specs/F-01`..`F-16`) y `REV-F17-06` (regeneración limpia de `ac006-admin-cuentas-1280.png`). |
| 2026-12-22 | Verifier (Ronda 2 — `P-06`) | Subagente independiente `bd73fd3f-9a82-4d6f-8699-9b0d96022b5c` | Dictamen `APROBADA CON OBSERVACIONES (alcance local)`. `REV-F17-01`, `REV-F17-02`, `REV-F17-03` y `REV-F17-06` cerrados y comprobados; `REV-F17-04`, `REV-F17-05` y `REV-F17-07` abiertos como seguimiento no bloqueante. |
| 2026-12-22 | Developer (`P-07` Ronda 3) | Agente Antigravity (rama `feat/f-17-cuenta-corriente-comercios`) | A pedido del usuario («Corregi todo antes de subir»), remediación de `REV-F17-04` (redefinición aditiva de RPCs F-16 en `0034` sin tocar `0033`), `REV-F17-05` (`saldo_a_favor_centavos` en SQL/TS/UI + bloqueo `PAGO_PENDIENTE_EN_CURSO` + conciliación best-effort previa) y `REV-F17-07` (`_formatear_ars_centavos` y flags `push_enviado`/`email_enviado` en outbox). |
| 2026-12-22 | Verifier (Ronda 3 — `P-06`) | Subagente independiente `bd73fd3f-9a82-4d6f-8699-9b0d96022b5c` | Dictamen `APROBADA (alcance local)`. `REV-F17-01`..`REV-F17-07` cerrados y comprobados en alcance local. Nota menor en `crear_envio:963` (retorno `saldo_deudor_centavos` cuando había crédito previo). |
| 2026-12-22 | Verifier (PR #83 — `P-06`) | Agente de `@hemcaceres` | Dictamen `Aprobable con observaciones` (sin bloqueantes) sobre `c580800`: `REV-F17-P83-01` (despliegue `T-007`), `P83-02`..`04` (menores) y `P83-05` (sugerencia). |
| 2026-12-22 | Developer (`P-07` Ronda 4) | Agente Antigravity (rama `feat/f-17-cuenta-corriente-comercios`) | Remediación de `REV-F17-P83-02`..`05` y nota `crear_envio:967` en `0034_cuenta_corriente_comercios.sql`, `forzar-estado-form.tsx` y `tests/f17-cuenta-corriente.test.ts` §9. `P83-01` queda para decisión con `@hemcaceres` en `T-007`. |
| 2026-12-22 | Verifier (Ronda 4 — `P-06`) | Subagente independiente `bd73fd3f-9a82-4d6f-8699-9b0d96022b5c` | Dictamen `APROBADA (alcance local)`. `REV-F17-P83-02`..`05` y nota `crear_envio:967` cerrados y comprobados. |

## Entorno y comandos ejecutados (autocontrol local)

- Rama: `feat/f-17-cuenta-corriente-comercios` (base `main` @ `3c65d6a`, sin commit/push/PR/despliegue).
- Stack local: Docker + Supabase local (`http://127.0.0.1:54321`, DB `54322`, Mailpit `54324`), Next.js `16.4.6` (Turbopack), Node.js `v22.20.0`, Windows (`pwsh`).
- Variables locales de prueba: `APP_ENV=local`, `ORS_MODE=stub`, `GOOGLE_MAPS_MODE=stub`, `MP_MODE=stub`, `MP_ALLOW_STUB=true`, `WEBPUSH_MODE=stub`, `WEBPUSH_ALLOW_STUB=true`.

| Comprobación | Comando | Resultado |
|---|---|---|
| Reset DB + migración `0034` + `seed.sql` | `npx supabase db reset` | **pass** (exit 0; `0001..0034` + seed aplicados sin errores). |
| Tipos, linter y build | `npm run typecheck && npm run lint && npm run build` | **pass** (exit 0; 2ª corrida tras ajustar `p_alias`/`p_cvu_cbu` en `database.types.ts`, `admin` en `tests/e2e/f04.spec.ts` y aserción de hidratación en `tests/e2e/f17.spec.ts`). |
| Suite F-17 (RPC, webhook MP stub, outbox, concurrencia, permisos) | `npx tsx tests/f17-cuenta-corriente.test.ts` | **pass** (6/6 bloques OK: default `pausada_manual`, trigger `42501`, permisos anon/comercio, pago MP sin cargo en CC, reembolso al cancelar envío MP de comercio, saldo en curso + carrera concurrente `Promise.all`, alertas 80%/100% únicas + reset, día 9 vs día 10 vencimiento + pausa + auto-reactivación, pago rechazado/parcial/idempotente/total, montos inválidos, filtro `alerta`, resumen semanal/cierre mensual y `despacharOutbox`). |
| Suites estáticas y regresión RPC | `npx tsx tests/{f09-config,f09-mp-detalle,f13-mp-orders,f15-google-maps,f06-sincronizacion-push,smoke-day0,f02-rpc,err-f02-03-ors,f03-rpc,f04-rpc,f05-rpc,f06-outbox,f07-liquidacion,f08-admin,f12-ciudades,f15-db,f16-pagos-motociclistas}.test.ts` | **pass** (todas OK). |
| Suites omitidas por entorno Windows | `tests/f09-bundle-secrets.ts`, `tests/f10-marca.test.ts` | **sin comprobar (Windows ENOENT)**: usan `execFileSync('npm')` y `execFileSync('grep')` respectivamente. Se verificó manualmente con `git grep -niE "moto ?mandado"` que no se introdujeron menciones nuevas de la marca anterior. Se correrán en CI Linux (`pr-checks`). |
| RLS, Storage y anti-escalada | `npx supabase db reset && npm run test:rls` | **pass** (14/14 secciones OK, incluyendo `0014` SECURITY DEFINER grants y `0015` column grants). |
| E2E regresión (`f01`..`f16`) | `npx supabase db reset && npm run test:e2e` | **pass** (15/15 specs previas OK en esa corrida). |
| E2E `F-17` (`f17.spec.ts`, pre-P-07) | `npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f17.spec.ts` | **pass** (1/1 OK en 14.5s; 1ª corrida falló por selector `#otp-code` / `Confirmar código`; corregido y re-ejecutado en verde; cero errores de hidratación). |
| Cadena post-P-07 (incluye `REV-F17-01` y `REV-F17-02`) | `npx supabase db reset && npm run typecheck && npm run lint && npm run build && npx tsx tests/f17-cuenta-corriente.test.ts && npx tsx tests/f08-admin.test.ts && npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f17.spec.ts` | **pass** (exit 0; `f17-cuenta-corriente.test.ts` 7/7 secciones OK incluida §6 `REV-F17-02`, `f08-admin.test.ts` OK, `f17.spec.ts` OK incluido retorno SSR directo `REV-F17-01`). |
| Regeneración limpia captura `ac006` (`REV-F17-06`) | `npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f17.spec.ts` | **pass** (exit 0; `1 passed (23.3s)`; `ac006-admin-cuentas-1280.png` inspeccionada visualmente sin duplicados, con `Habilitada` y botón `Pausar`). |
| Ronda 3 — Build, tipos y lint (`task-451`) | `npx supabase db reset && npm run typecheck && npm run lint && npm run build` | **pass** (exit 0; migración `0034` aplicada limpia). |
| Ronda 3 — Suites F-17 §8, F-16, F-08, F-07 y RLS (`task-463`) | `npx supabase db reset && npx tsx tests/f17-cuenta-corriente.test.ts && npx tsx tests/f16-pagos-motociclistas.test.ts && npx tsx tests/f08-admin.test.ts && npx tsx tests/f07-liquidacion.test.ts && npx supabase db reset && npm run test:rls` | **pass** (todas OK: `f17` 8/8 bloques incluidos `REV-F17-04`, `REV-F17-05` y `REV-F17-07`; `f16`, `f08`, `f07` y `test:rls` OK). |
| Ronda 3 — E2E F-17 y estado git (`task-485`) | `APP_ENV=local ... npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f17.spec.ts && git status --short` | **pass** (exit 0; `1 passed (6.8s)` tras ajustar `f17.spec.ts:242` a `getByRole('heading', ...)`; 0 archivos modificados en `specs/F-01`..`F-16` ni en `0033`). |
| Ronda 4 — Verificación local `P83-02..05` (`task-637`) | `APP_ENV=local ... npx supabase db reset && npm run typecheck && npm run lint && npm run build && npx tsx tests/f06-outbox.test.ts && npx tsx tests/f07-liquidacion.test.ts && npx tsx tests/f08-admin.test.ts && npx tsx tests/f12-ciudades.test.ts && npx tsx tests/f16-pagos-motociclistas.test.ts && npx tsx tests/f17-cuenta-corriente.test.ts && npx supabase db reset && npm run test:rls && npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f17.spec.ts` | **pass** (exit 0; `f17` 9/9 bloques OK incluida §9, `f06`/`f07`/`f08`/`f12`/`f16`/`test:rls` OK, `f17.spec.ts` `1 passed (19.6s)`). |

## Cobertura de criterios de aceptación

| AC | Escenario / datos | Esperado | Observado | Artefacto / prueba | Estado |
|---|---|---|---|---|---|
| AC-001 | Comercio con tope, envíos terminados + en curso y 2 pedidos simultáneos (`Promise.all`) | Saldo incluye en curso; solo 1 pedido entra en CC y el otro pide pago | **pass** (`saldo_movimientos=700000`, `saldo_en_curso=200000`, `saldo_deudor=900000`, `disponible=100000`; carrera concurrente resultó `['buscando', 'pendiente_pago']`). | `tests/f17-cuenta-corriente.test.ts` §3 | pass (local) |
| AC-002 | Cuenta pausada (default P-03 / Admin), pago por envío MP, reembolso al cancelar, reactivación | Sin cargo en CC, auditoría y aviso, reembolso encolado al cancelar en `buscando` | **pass** (RPC + webhook stub + E2E móvil `390×844` con aviso explicativo y checkout sandbox). Pendiente pago real sandbox MP (`T-007`). | `tests/f17-cuenta-corriente.test.ts` §2; [ac002-confirmar-pausada-390.png](artifacts/ac002-confirmar-pausada-390.png); [ac002-pago-por-envio-390.png](artifacts/ac002-pago-por-envio-390.png) | pass (local; sandbox real en `T-007`) |
| AC-003 | Mes cerrado de $5.000: rechazo, montos inválidos (`0`, `500001`), pago parcial $2.000, duplicado idempotente, pago restante $3.000, retorno SSR y rechazo de pago manual fuera de orden | Rechazo no cambia nada; parcial baja a $3.000 sin marcar pagado; total marca Pagado y libera cupo; SSR sin `revalidatePath`; pago manual fuera de orden rechazado | **pass** (RPC + webhook stub + `REV-F17-02` `MES_ANTERIOR_IMPAGO` + E2E `/cliente/gasto` `390×844` con retorno SSR directo `REV-F17-01`). Pendiente sandbox real MP (`T-007`). | `tests/f17-cuenta-corriente.test.ts` §4, §6; [ac003-pagar-cuenta-390.png](artifacts/ac003-pagar-cuenta-390.png) | pass (local; sandbox real en `T-007`) |
| AC-004 | Cruce 80% único + reset al bajar; cruce 100% único + aviso a Admin; resumen semanal idempotente; cierre mensual; `despacharOutbox` | 1 aviso por cruce; reset al pagar; despacho outbox completa tareas | **pass** en local (outbox + stub). Pendiente push y email real con Brevo en producción (`T-007`). | `tests/f17-cuenta-corriente.test.ts` §3, §5, §6 | pass (local; prod en `T-007`) |
| AC-005 | Mes cerrado vencido: día 9 vs día 10; pago total vencido | Día 9 sigue `habilitada`; día 10 pasa a `pausada_vencimiento` con avisos; al pagar se reactiva sola | **pass**. | `tests/f17-cuenta-corriente.test.ts` §4 | pass (local) |
| AC-006 | Panel Admin `/admin/liquidaciones?tab=comercios` + `/admin/configuracion`; permisos anon/comercio + trigger `42501` | Admin ve saldo/tope/%/estado/último pago, filtra `alerta`, edita tope y habilita/pausa con motivo; comercio bloqueado | **pass** (E2E `1280×800` + RLS/trigger/RPCs). | `tests/f17-cuenta-corriente.test.ts` §1, §5; [ac006-admin-cuentas-1280.png](artifacts/ac006-admin-cuentas-1280.png) | pass (local) |
| AC-007 | CI `pr-checks` del PR | En verde sin relajar pruebas previas | Step `Suite Cuenta corriente de Comercios F-17` agregado en `.github/workflows/pr-checks.yml`. Sin push/PR aún. | `.github/workflows/pr-checks.yml` | pendiente (push/PR) |

## Incidencias durante la verificación local

- `tests/f17-cuenta-corriente.test.ts` §4 (1ª corrida tras refuerzo): `avVencAdm.length` devolvió `2 !== 1` porque comercios residuales de `f07`/`f08` con meses cerrados impagos (septiembre/octubre) también se vencieron al simular el 10/11 en la misma DB. Se ajustó la aserción para filtrar por `clave_idempotencia` (`cc_vencida_admin:${com2.id}:${adminUser.id}:%`). Re-ejecutado en verde (6/6).
- `tests/e2e/f17.spec.ts` (1ª corrida): el helper de login esperaba label `'Código de verificación'` y botón `'Ingresar'` en lugar de `#otp-code` y `'Confirmar código'`. Corregido y re-ejecutado en verde (`1 passed`).
- Fixtures de tests preexistentes (`tests/{f07-liquidacion,f08-admin,f12-ciudades,f16-pagos-motociclistas,rls}.test.ts` y `tests/e2e/{f02,f03,f04,f05,f07,f08,f12,f16}.spec.ts`): se agregó habilitación explícita `cuenta_corriente_estado = 'habilitada'` en el setup de cada comercio fixture para respetar `P-03` sin alterar ninguna aserción existente.

## Límites y pendientes

- `T-006`: push de la rama y ejecución real de CI `pr-checks` en Linux (incluyendo `f09-bundle-secrets.ts` y `f10-marca.test.ts`).
- `T-007`: migración `0034` en Supabase remoto, despliegue en Amplify y pruebas reales con `@hemcaceres` (Mercado Pago sandbox Orders para pago por envío de comercio y «Pagar mi cuenta», push y email Brevo reales).
- `T-008`: dictamen independiente `P-06` local obtenido en Ronda 3 (`APROBADA (alcance local)`, `REV-F17-01`..`REV-F17-07` cerrados); pendientes revisión final de `@hemcaceres` en el PR y confirmación post-`T-007`.
- Nota menor no bloqueante de Ronda 3: en `crear_envio` (`0034:963`), el valor retornado `saldo_deudor_centavos` suma sobre `v_saldo_deudor` en vez de `greatest(0, v_saldo_neto + v_cot.precio_centavos)` si había saldo a favor previo (no afecta la BD ni la UI actual).

## Revisión independiente (P-06)

- **Revisor independiente:** Subagente `bd73fd3f-9a82-4d6f-8699-9b0d96022b5c` (no implementó ni modificó archivos del repositorio).
- **Ronda 1 (2026-12-22) — `CAMBIOS REQUERIDOS` (alcance local):**
  - `REV-F17-01` (**Bloqueante**): `revalidatePath` invocado durante el render SSR de `/cliente/gasto` en `?pago=retorno&pagoCcId=`.
  - `REV-F17-02` (**Bloqueante**): pago manual fuera de orden en `admin_actualizar_liquidacion_comercio` incompatible con imputación FIFO.
  - `REV-F17-03` (**Menor**): 72 PNGs históricos sobreescritos en `specs/F-01`..`F-16` por la corrida local de `npm run test:e2e`.
  - `REV-F17-04` (**Menor**): RPCs de `F-16` (`0033_pagos_motociclistas.sql:753,1066`) siguen clasificando envíos de comercio con `modalidad_pago = 'mercado_pago'` como `cc_pendiente`.
  - `REV-F17-05` (**Menor**): doble intento concurrente de `pagos_cuenta_corriente` en estado `pendiente` y posible saldo a favor oculto por `greatest(0, ...)`.
  - `REV-F17-06` (**Menor**): captura `ac006-admin-cuentas-1280.png` mostraba duplicado / estado previo a `router.refresh()`.
  - `REV-F17-07` (**Sugerencia**): reenvío de push en retry por fallo transitorio de email y formato monetario `$5000.00` en textos SQL.
- **Remediación `P-07` (2026-12-22):**
  - `REV-F17-01`: se creó `conciliarPagoCuentaCorrienteEnServidor` en `modules/cuenta-corriente/queries.ts` (sin `revalidatePath`), usado por `app/(cliente)/cliente/gasto/page.tsx` en SSR y reutilizado por `conciliarPagoCuentaCorrienteAction` (`modules/cuenta-corriente/actions.ts`, donde `revalidatePath` corre sólo en Server Action). Cubierto en `tests/e2e/f17.spec.ts` (retorno SSR directo).
  - `REV-F17-02`: `admin_actualizar_liquidacion_comercio` en `supabase/migrations/0034_cuenta_corriente_comercios.sql` rechaza pagos manuales fuera de orden con `MES_ANTERIOR_IMPAGO` si existe un período anterior con `pendiente_centavos > 0`. Cubierto en `tests/f17-cuenta-corriente.test.ts` §6.
  - `REV-F17-03`: restaurados los 72 PNGs históricos (`git restore specs/F-01..F-16`).
  - `REV-F17-06`: regenerada `specs/F-17/artifacts/ac006-admin-cuentas-1280.png` tras `npx supabase db reset` y esperando explícitamente el badge `Habilitada` y el botón `Pausar` en `cardCom` antes de capturar.
- **Ronda 2 (2026-12-22) — `APROBADA CON OBSERVACIONES (alcance local)`:**
  - **Cerrados y comprobados por el revisor:** `REV-F17-01`, `REV-F17-02`, `REV-F17-03` y `REV-F17-06`. El revisor ejecutó personalmente `git status --short`, `git grep -n "cuenta-corriente/queries" app/ modules/ components/`, `npx tsx tests/f17-cuenta-corriente.test.ts` (7/7 OK), `verify-f17.ts` (`TEST_A_OUT_OF_ORDER`: `pagarOk: false` preservando meses `2026-10-01` y `2026-11-01`; `TEST_E`, `TEST_C`, `TEST_G`, `TEST_D` OK) e inspeccionó visualmente `specs/F-17/artifacts/ac006-admin-cuentas-1280.png`.
  - **Sólo leído por el revisor (no re-ejecutado personalmente):** salida de `typecheck && lint && build`, `f08-admin.test.ts` y `tests/e2e/f17.spec.ts` (`1 passed (23.3s)`).
  - **Sin comprobar (pendientes para cierre definitivo):** `T-006` / `AC-007` (CI `pr-checks` en Linux con `tests/f09-bundle-secrets.ts` y `tests/f10-marca.test.ts`) y `T-007` (migración `0034` en Supabase remoto, Amplify, Orders sandbox de Mercado Pago, push y email Brevo reales con `@hemcaceres`).
  - **Seguimientos no bloqueantes abiertos (sin cambio de código en F-17):** `REV-F17-04` (clasificación en `F-16` / `0033`), `REV-F17-05` (doble intento `pendiente` y `saldo_a_favor_centavos`), `REV-F17-07` (retry de push en fallo transitorio de email y formato `$5000.00` en SQL).
- **Remediación `P-07` — Ronda 3 (2026-12-22):**
  - `REV-F17-04`: sin tocar `0033_pagos_motociclistas.sql`, al final de `supabase/migrations/0034_cuenta_corriente_comercios.sql` (antes de `pg_cron`) se redefinieron `admin_saldos_motociclistas()` y `admin_detalle_saldo_motociclista(uuid, timestamptz)` filtrando `tipo_cliente = 'comercio' and modalidad_pago = 'cuenta_corriente'`. Cubierto en `tests/f17-cuenta-corriente.test.ts` §8.
  - `REV-F17-05`: `_calcular_cuenta_corriente_comercio` y `admin_listar_estado_cuentas_comercios` exponen `saldo_a_favor_centavos`; `crear_envio` lo descuenta al validar el tope; `crear_intento_pago_cuenta_corriente` bloquea dobles intentos concurrentes con `PAGO_PENDIENTE_EN_CURSO` (ventana 60 min); `iniciarPagoCuentaCorrienteAction` concilia pendientes recientes best-effort; UI muestra y descuenta `saldoAFavorCentavos` en `/cliente/gasto`, `cliente-pedido-flow.tsx` y `cuentas-corrientes-estado-panel.tsx`. Cubierto en §8.
  - `REV-F17-07`: helper puro `immutable` `public._formatear_ars_centavos(bigint)` reemplazó las 7 ocurrencias de `FM999999990.00` en `0034`; `procesarAvisoCuentaCorriente` (`modules/despacho/index.ts`) persiste `push_enviado`/`email_enviado` ante error transitorio para no reenviar el canal ya completado. Cubierto en §8.
- **Incidencias durante la verificación de Ronda 3:**
  - `task-451`: `tests/f17-cuenta-corriente.test.ts` §8 falló en la primera corrida porque `cc_habilitada_admin` de `com5` consumió el primer `503` del mock de Brevo y el estado final en `tareas_salientes` es `'hecha'` (no `'completada'`). Se vació el outbox antes de mockear Brevo y se asertó `'hecha'`; re-ejecutado OK en `task-463`.
  - `task-463`: `tests/e2e/f17.spec.ts` falló sin `APP_ENV=local` porque `npm run start` (`NODE_ENV=production`) falla cerrado como `production` y rechaza `MP_MODE=stub`.
  - `task-480`: con `APP_ENV=local`, `f17.spec.ts:242` falló por strict mode (`#__next-route-announcer__` duplicó el texto `'Buscando moto cerca…'`). Se cambió a `getByRole('heading', { name: 'Buscando moto cerca…' })` y pasó en `task-485` (`1 passed (6.8s)`).
- **Ronda 3 (2026-12-22) — `APROBADA (alcance local)`:**
  - **Cerrados y comprobados por el revisor (`bd73fd3f-9a82-4d6f-8699-9b0d96022b5c`):** `REV-F17-01`..`REV-F17-07`. El revisor ejecutó personalmente `git status --short`, `git diff` sobre `0033` y `specs/F-01..F-16`, `Select-String` sobre `0034` (0 ocurrencias de `FM999999990.00`) y `npx tsx tests/f17-cuenta-corriente.test.ts` (8/8 bloques OK).
  - **Sólo leído por el revisor en Ronda 3:** `supabase db reset`, `typecheck && lint && build`, `f16-pagos-motociclistas.test.ts`, `f08-admin.test.ts`, `f07-liquidacion.test.ts`, `test:rls` y `tests/e2e/f17.spec.ts` (`1 passed (6.8s)`).
  - **Nota menor no bloqueante:** en `crear_envio` (`0034:963`), el JSON de retorno `saldo_deudor_centavos` calcula `v_saldo_deudor + v_cot.precio_centavos` en lugar de `greatest(0, v_saldo_neto + v_cot.precio_centavos)` cuando existía crédito previo (sin impacto en BD ni en la UI actual).
  - **Pendientes para cierre definitivo de `F-17`:** `T-006` / `AC-007` (CI Linux `pr-checks` en PR) y `T-007` (migración `0034` en Supabase remoto, Amplify, sandbox MP, push y email Brevo reales con `@hemcaceres`).
- **Revisión PR #83 del agente de `@hemcaceres` (2026-12-22) — `Aprobable con observaciones` (sobre `c580800`):**
  - `REV-F17-P83-01` (**Menor, despliegue `T-007`**): el Comercio existente en producción queda en `pausada_manual` al aplicar `0034`. **Pendiente de decisión con `@hemcaceres` en `T-007`** (habilitarlo a mano desde el panel con auditoría vs. habilitar existentes en la migración) y cerrar/ajustar el saldo de prueba de diciembre antes del 10/01.
    - **Decisión de `@hemcaceres` (2026-12-22): habilitar en la migración.** `0035_f17_habilitar_comercios_existentes.sql` pasa a `habilitada` los Comercios en `pausada_manual` con `cuenta_corriente_actualizada_en` nulo al aplicarla y deja el motivo en `cuenta_corriente_motivo`. No escribe en `admin_auditoria` porque esa tabla exige un `admin_id` y la acción no la hizo un Admin. Los Comercios nuevos siguen arrancando pausados (`P-03`). Sigue pendiente qué hacer con el saldo de prueba de diciembre antes del 10/01.
  - `REV-F17-P83-02` (**Menor**): `obtener_comprobante_envio` (`0031`) y `obtener_historial_cliente` (`0022`) seguían evaluando `tipo_cliente` en lugar de `modalidad_pago`, dejando envíos MP de Comercio sin comprobante y con `$0`. **Cerrado en `0034` §15c.**
  - `REV-F17-P83-03` (**Menor**): `forzar_estado_admin` (`0022`) y `forzar-estado-form.tsx` restringían el reembolso admin a `tipo_cliente = 'particular'`. **Cerrado en `0034` §15c y `forzar-estado-form.tsx`.**
  - `REV-F17-P83-04` (**Menor**): `_evaluar_alertas_tope_comercio` reseteaba `cc_alerta_100_enviada` sin histéresis, repitiendo el aviso entre envíos rechazados por tope. **Cerrado con `p_permitir_reset` y histéresis al umbral del 80% en `0034`.**
  - `REV-F17-P83-05` (**Sugerencia**): `procesar_pago_cuenta_corriente_mp` no avisaba al Admin ante `monto_o_moneda_divergente`. **Cerrado encolando `cc_pago_divergente_admin` para cada Admin.**
  - Nota menor Ronda 3 (`crear_envio:967`): **Cerrada** (`greatest(0, v_saldo_neto + v_cot.precio_centavos)`).
- **Ronda 4 (2026-12-22) — `APROBADA (alcance local)`:**
  - **Cerrados y comprobados por el revisor (`bd73fd3f-9a82-4d6f-8699-9b0d96022b5c`):** `REV-F17-P83-02`..`05` y nota `crear_envio:967`. El revisor ejecutó personalmente `git status --short`, `git diff` de `forzar-estado-form.tsx`, confirmación sin cambios en `0022`/`0031`/`0033`/`specs/F-01..F-16` y `npx tsx tests/f17-cuenta-corriente.test.ts` (9/9 bloques OK).
  - **Nota menor no bloqueante:** en `forzar_estado_admin`, cancelar un envío `cuenta_corriente` de Comercio sin `p_liquidar` no llama a `_evaluar_alertas_tope_comercio(..., false, true)` (no afecta el saldo real en BD).
  - **Pendientes:** nueva corrida de CI `pr-checks` en PR #83 (`T-006`) y decisión `REV-F17-P83-01` + `T-007` con `@hemcaceres`.

## Prueba en producción `T-007` (2026-12-22, parcial)

- **Entorno:** `https://app.motoenvios.com.ar` (Amplify, implementación 21, `main` `db09393`) y Supabase `xjeuzcxmiehfipkewmnu` con `0034` y `0035` aplicadas. El agente manejó el Chrome de `@hemcaceres`; él cargó los códigos de acceso y pagó en el checkout de Mercado Pago con el comprador de prueba. No se movió dinero real.
- **Cuentas:** Comercio de prueba «Wilson Mandados» (Posadas), registrado para esta prueba, y el Administrador de `@hemcaceres`. El Comercio «Mvrtransporte» es de otra persona y no se tocó.

| Comprobación | Resultado |
|---|---|
| Comercio nuevo arranca con la cuenta corriente «Pausada» (`P-03`) | PASS |
| Pedido con la cuenta pausada: aviso «Pagás este envío con Mercado Pago y no suma a tu cuenta corriente», pago aprobado y saldo en $ 0 (`AC-002`) | PASS |
| Cancelación en «buscando»: reembolso encolado y **aprobado** por Mercado Pago en 2 s (`AC-002`) | PASS |
| Admin: tope propio de $ 5.000 y «Habilitar» con motivo (`AC-006`) | PASS |
| Dos envíos a cuenta: el saldo cuenta los envíos en curso y llega al 100% (`AC-001`) | PASS |
| Aviso del 100% por mail (Brevo) al Comercio y al Admin (`AC-004`) | PASS (sin errores en `tareas_salientes`; mails recibidos). El 80% no se disparó porque el saldo pasó del 50% al 100% en un paso; queda cubierto por la suite. |
| Push del aviso | Primera vez: se envió a la suscripción del navegador de escritorio y nadie lo vio. Repetido el 2026-12-23 (ver abajo): PASS en el celular. |
| «Pagar mi cuenta» $ 2.000 (`AC-003`) | **FAIL** el 2026-12-22: «No pudimos iniciar el pago con Mercado Pago»; el intento quedó `cancelado` / `error_creacion_order`. Corregido (`ERR-F17-T07-01`, PR #85) y PASS el 2026-12-23 (ver abajo). |

### Hallazgo `ERR-F17-T07-01` (Bloqueante para «Pagar mi cuenta»)

La Order se creaba con `external_reference = "cc:<uuid>"` y la API de Orders la rechaza: `property_value` — `'$.external_reference' - does not match pattern`. Comprobado contra la API con la cuenta vendedora de prueba: con `cc:` falla y con `cc_` crea la Order. Las pruebas locales no lo detectaban porque usan el stub. **Corrección:** el prefijo pasa a `cc_` en un único lugar (`integrations/mercadopago/referencia.ts`), y lo usan la acción, el webhook, el stub y el sandbox local. `tests/f13-mp-orders.test.ts` comprueba que la referencia cumpla el patrón de Orders. Desplegado en la implementación 22 (`main` `2cd5cf8`).

### Repetición tras `ERR-F17-T07-01` (2026-12-23, implementación 22, `main` `2cd5cf8`)

Mismo Comercio de prueba. Los dos envíos a cuenta del día anterior se habían cancelado solos porque no apareció ninguna moto, así que el saldo arrancó en $ 0.

| Comprobación | Resultado |
|---|---|
| Envío a cuenta de $ 3.300 (con recargo nocturno): saldo $ 3.300 (66%) | PASS |
| «Pagar mi cuenta» $ 2.000: se abre el checkout de Mercado Pago y, después de pagar con el comprador de prueba, la app muestra «¡Pago acreditado!», saldo $ 1.300, disponible $ 3.700 y uso del 26% (`AC-003`) | PASS |
| Pagar la cuenta no manda aviso (la spec no lo pide) | Conforme |
| Después del pago, otro envío a cuenta de $ 3.300 deja el saldo en $ 4.600 (92%): sale el aviso del 80% (`cc_alerta_80`), lo que confirma que el aviso se vuelve a habilitar al bajar el saldo (`AC-004`) | PASS |
| Mail del 80% al Comercio («92,0%, $ 4.600 de $ 5.000») | PASS (lo recibió `@hemcaceres`) |
| Push del 80% al celular Android con la sesión del Comercio: «Usaste el 92.0% de tu cuenta corriente» | PASS (lo recibió `@hemcaceres`) |

**Datos que quedan en producción:** Comercio de prueba «Wilson Mandados», con tope propio de $ 5.000, cuenta habilitada, un pago de cuenta corriente acreditado de $ 2.000 y envíos de prueba (los que no encuentren moto se cancelan solos). Hay que decidir qué hacer con su saldo antes del 10/01, cuando vence el mes.

## Revisión independiente final `P-06` (`T-008`), 2026-12-23

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-23 | Verificación final (`P-06`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar de forma independiente F-16 y F-17»), que no implementó, corrigió ni desplegó `F-17` | Contrastó [spec.md](spec.md) con el código vigente en `main` `2cd5cf8` (PR #83, #84 y #85), la CI, esta evidencia (incluida la del PR #86) y el estado de Supabase remoto con consultas de sólo lectura. No abrió la app (su contenedor no llega a `app.motoenvios.com.ar`). Dictamen: **Aprobado con observaciones**, con un pendiente (`REV-F17-R01`) antes de `Verificada`. Sin cambios de código. |

**Dictamen: Aprobado con observaciones.** El código cumple el contrato y la prueba en producción cubre AC-001, AC-002, AC-003, AC-006 y los avisos de 80 % y 100 % de AC-004. Falta ver en producción el resumen semanal y el mail de cierre de mes (AC-004), que la spec pide comprobar en producción y que todavía no pudieron ocurrir. `F-17` queda **En verificación** hasta cerrar `REV-F17-R01` o que `@hemcaceres` acepte la prueba técnica en su lugar.

### Qué se revisó

- **Código en remoto igual al repositorio:** las 42 funciones que crean o redefinen `0033`, `0034` y `0035` tienen en Supabase remoto el mismo `md5` del cuerpo que la última definición del repositorio (2026-12-23, contra `pg_proc`), incluidas `crear_envio`, `_calcular_cuenta_corriente_comercio`, `procesar_pago_cuenta_corriente_mp`, `procesar_vencimientos_cuenta_corriente` y `ejecutar_tareas_cuenta_corriente`. Ver `REV-F17-O04` sobre el orden en que se aplicaron.
- **Tope y pedidos simultáneos (AC-001):** `crear_envio` bloquea la fila del Comercio (`for update`) antes de calcular el saldo, así que dos pedidos a la vez se serializan; el saldo suma envíos en curso de cuenta corriente (`buscando`, `aceptado`, `retirado`) y descuenta el saldo a favor. Cubierto por `tests/f17-cuenta-corriente.test.ts` §3 en CI y comprobado en producción.
- **Permisos (AC-006):** `authenticated` tiene `UPDATE` de columna sobre `comercios` (incluidos tope, estado y avisos), pero el trigger `trg_proteger_comercio_cuenta_corriente` (presente en remoto, `BEFORE UPDATE`) rechaza con `42501` cualquier cambio de esas columnas si no es Admin. `comercios` no tiene política de `INSERT`. `pagos_cuenta_corriente` sólo la leen el dueño o el Admin. Los RPC de proceso (`procesar_pago_cuenta_corriente_mp`, vencimientos, resumen, cierre) sólo los ejecuta `service_role`.
- **Pago con Mercado Pago (AC-003):** el webhook toma la Order de Mercado Pago y, si la referencia es `cc_<uuid>`, llama a `procesar_pago_cuenta_corriente_mp`, que es idempotente (un intento `aprobado` no vuelve a acreditar; el asiento tiene `on conflict` por `pago_cuenta_corriente_id`), exige monto y moneda exactos y, si no coinciden, no acredita y avisa al Admin. El retorno a «Gasto» concilia sólo intentos del propio Comercio (`perfil_id = user.id`). Comprobado en producción con el comprador de prueba (pago de $ 2.000 acreditado, implementación 22).
- **Vencimiento (AC-005):** prueba técnica con fechas simuladas (día 9 vs. día 10, pausa y reactivación al pagar) en CI, como pide la spec. La tarea `cuenta_corriente_diaria` está programada en remoto (`0 12 * * *` UTC, 9:00 en Buenos Aires). Su primera corrida, el 2026-12-23 a las 12:00 UTC, terminó `succeeded` sin encolar tareas (miércoles, sin saldos vencidos) y sin tareas fallidas en `tareas_salientes`.
- **AC-007:** CI `pr-checks` en verde sobre `main` `2cd5cf8` ([run 51226530422](https://github.com/hemcaceres/MVPMOTO/actions/runs/51226530422)), con `tests/f17-cuenta-corriente.test.ts`, `test:rls` y E2E (incluida `f17.spec.ts`). **Cumplido.**

### Pendiente para marcar `Verificada`

- **REV-F17-R01 (AC-004):** ver en producción el resumen semanal (lunes 28/12, 9:00) y el mail de cierre de mes (viernes 1/1, 9:00) llegar a un Comercio de prueba, con las tareas `cc_resumen_semanal` y `cc_cierre_mensual` en `hecha`. **Hoy «Wilson Mandados» no recibiría ninguno de los dos:** el resumen se manda sólo si hay saldo deudor o envíos de la semana no cancelados, y el cierre sólo si el mes cerrado tiene saldo pendiente; Wilson no tiene ningún cargo en el libro (sus envíos a cuenta se cancelaron sin moto; el último, de las 02:32 UTC del 23/12, seguía buscando al revisar) y tiene $ 2.000 pagados, así que, si ese último también se cancela, queda con $ 2.000 a favor. Para que lleguen hace falta un cargo de diciembre mayor a $ 2.000 antes del domingo 27/12: un envío a cuenta entregado con el Motociclista de prueba, o un ajuste del Admin. Alternativa: `@hemcaceres` acepta la prueba técnica del outbox (`tests/f17-cuenta-corriente.test.ts` §5) y el mail real de 80 %/100 % como evidencia suficiente.

### Observaciones (no bloquean)

- **REV-F17-O01 — El 10/01 «Wilson Mandados» no se va a pausar.** Por lo mismo que en `R01`: no tiene saldo vencido (comprobado con `_calcular_cuenta_corriente_comercio(…, '2027-01-10 12:00Z')` → `saldo_vencido_centavos = 0`). Si se quiere ver la pausa automática real, hace falta el mismo cargo de diciembre. **Resuelto el 2026-12-23 02:49 UTC:** a pedido de `@hemcaceres`, el revisor cargó desde el panel de Admin un ajuste `debe` de $ 3.000 a Wilson («Prueba F-17…»). Queda debiendo $ 1.000 de diciembre: `saldo_vencido_centavos` da 0 al 9/01 y 100000 al 10/01.
- **REV-F17-O02 — «Mvrtransporte» sí se va a pausar el 10/01.** Tiene un cargo de $ 8.523,60 del 2026-12-22 y la cuenta habilitada por `0035`; la misma consulta da `saldo_vencido_centavos = 852360`. El 10/01 a las 9:00 se pausará y se mandará push y mail a su dueño y a los Administradores. Es una cuenta de otra persona: avisarle o ajustar su saldo antes, según decida `@hemcaceres`.
- **REV-F17-O03 — Pagar envíos en curso deja saldo a favor sin devolución.** «Pagar mi cuenta» permite pagar hasta el saldo deudor, que incluye envíos en curso (así lo define la spec). Si esos envíos se cancelan, lo pagado queda como saldo a favor y no hay forma de devolverlo; le pasó a Wilson con $ 2.000. Antes de producción, conviene limitar el pago a lo ya terminado o prever la devolución del saldo a favor.
- **REV-F17-O04 — Orden de aplicación en remoto.** `0035` se aplicó entre la parte 1 y la parte 2 de `0034` (no después). El resultado es el mismo (la parte 1 ya tenía las columnas; «Mvrtransporte» quedó `habilitada` con el motivo de `0035`, y las funciones coinciden con el repositorio), pero una base nueva aplica los archivos en orden.
- **REV-F17-O05 — Devoluciones de pagos de cuenta corriente.** Si Mercado Pago devuelve o contracarga un pago de cuenta corriente ya acreditado, nada revierte el asiento `pago_cuenta_corriente`. Fuera del alcance de la spec; revisar antes de cobrar de verdad.
- **REV-F17-O06 — Seguimiento de catálogo y tareas.** `tasks.md` tiene `T-006`, `T-007` y `T-008` como «En progreso» o «Pendiente» aunque la CI está en verde y la prueba en producción se hizo, y `specs/index.md` describe el estado del 2026-12-22. Actualizarlos al marcar `Verificada` (el revisor no toca el catálogo).
