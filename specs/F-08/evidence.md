# F-08 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-08` (Panel de Administrador: configuración dinámica (`config` + Zona de servicio), monitoreo, `forzar_estado_admin`, revisión de DNI/suspensiones, liquidaciones/cuentas corrientes, ajustes y reintento de reembolsos `fallido`). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Verificación de reserva colaborativa

- **Fecha:** 2026-12-02
- **Responsable de comprobación:** `coordinator` (consultando la fuente compartida vigente).
- **Fuente consultada:** `specs/index.md` (modalidad colaborativa acordada en `docs/project.md` / `DEC-01` / `DEC-13`).
- **Resultado de observación:** **Reserva confirmada** — `F-08` figura única sobre rama `feat/f-08-panel-admin` con aprobación humana registrada en `specs/F-08/spec.md` (PR #24 `9d7b409`, mergeada en `main` en `19bbd42`), y preservación intacta de `F-01`..`F-07` (`Verificada`) y `F-09` (`Propuesta`).

## Registro de actividades por rol (2026-12-02)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-02 | Discovery y Diseño (`P-02`) | Analyst / Architect / Leader | `analyst` + `architect` + `coordinator` + `@hemcaceres` + `@joseferchamorro` | Consolidó [spec.md](spec.md) (`AC-001`..`AC-009`, definiciones acordadas para editor Leaflet nativo, revisión solo lectura de DNI/CVU, suspensiones con alerta de envío activo/levantamiento 24 h y matriz `forzar_estado_admin` con `REEMBOLSO_YA_EXISTENTE`/`REEMBOLSO_SIN_MONTO`) y [tasks.md](tasks.md) (`T-001`..`T-008`), aprobada en PR #24 (`9d7b409`, mergeada en `main` en `19bbd42`). |
| 2026-12-02 | Implementación DB, RPCs, Módulo Admin y Tests DB/RLS (`T-001`, `T-002`, `T-007` parcial) | Developer (Backend / DB) | `dev-be-f08` (`b044475`) | Creó migraciones `0021_admin_hardening_y_auditoria.sql` y `0022_admin_rpcs.sql`, regeneró `lib/database.types.ts`, implementó `modules/admin/{types,errors,queries,actions}.ts`, creó `tests/f08-admin.test.ts` y amplió `tests/rls.test.ts` (sección `14`). |
| 2026-12-02 | Implementación UX Panel Admin (`T-003`..`T-006`) | Developer (Frontend / UI) | `dev-fe-f08` (`7aa7666`) | Actualizó `app/(admin)/layout.tsx` (`AdminShell` `max-w-[1200px]`, controles `≥ 48 px`, 6 enlaces de navegación) e implementó `/admin`, `/admin/envios`, `/admin/envios/[id]`, `/admin/motociclistas`, `/admin/motociclistas/[id]`, `/admin/liquidaciones` y `/admin/configuracion` (incluyendo editor Leaflet nativo de polígono). |
| 2026-12-02 | Verificación E2E, Regresiones y Evidencia (`T-007`) | Developer (E2E + Integración/Evidencia) | `dev-e2e-f08` | Creó `tests/e2e/f08.spec.ts`, actualizó `.github/workflows/pr-checks.yml` y `docs/project.md`, corrigió 2 defectos detectados durante E2E (`tienePagoAprobado` en `app/(admin)/admin/envios/[id]/page.tsx` usando `'approved'` en lugar de `'aprobado'`, y Server Action `verificarPuntoZonaAdminAction` en `modules/admin/actions.ts` para `zona-editor.tsx`) y alineó `tests/e2e/f03.spec.ts` al formato `HH:MM` de `0021`; ejecutó en verde toda la batería (`typecheck`, `lint`, `build`, `smoke-day0..f08-admin`, `test:rls` `1..14`, `test:e2e` `12 passed`), generó e inspeccionó con `read_file` las 7 capturas en `specs/F-08/artifacts/`, restauró `specs/F-01..F-07/artifacts`, verificó puerto `3000` libre y redactó esta evidencia. |
| 2026-12-02 | Remediación `P-07` (`#1..#8` de `verifier`) | Developer (Remediación) | `dev-fix-f08` | Resolvió los 8 hallazgos de `verifier`: agregó RPC `admin_listar_cuentas_ajuste()` + `listarCuentasAjusteAdmin()` y quitó query params de período en `f08.spec.ts` (`#1`), acotó `tieneReembolsoPrevio` al `pagoPrincipal` (`#2`), agregó validación WGS84 y `BEGIN ... EXCEPTION WHEN others` en `admin_actualizar_zona_servicio` (`#3`), capturó `exclusion_violation` en `admin_actualizar_liquidacion_comercio` (`#4`), sincronizó descripción de `AC-001` (`#5`), amplió `tests/rls.test.ts` sección 14 a las 20 RPCs admin (`#6`), eliminó `verificarPuntoZonaAdmin` sin uso (`#7`) e inicializó `liquidar` con `destinos[0] === 'entregado'` (`#8`); re-ejecutó todas las suites en verde y re-inspeccionó las 7 capturas. |

---

## Ejecución: 2026-12-02 — Compilación, esquema, RPCs, RLS y no-regresión (`AC-001`..`AC-009`)

- **Alcance comprobado:** Migraciones `0001..0022`, eliminación de políticas `UPDATE` directas de `admin` sobre `config` y `motociclistas`, trigger `franjas_criticas` (`HH:MM`) en `config`, constraint `pagado_en >= facturado_en` en `liquidaciones`, índice único parcial `uq_tareas_salientes_reembolso_activa`, tabla append-only `admin_auditoria` (`42501`), RPCs `SECURITY DEFINER` admin con grants `0014`, preservación de `GRANT SELECT (<cols>)` `0015` en `envios`, coherencia `F-07` (`p_liquidar = false`), auditoría de lecturas sensibles de PII sin datos personales en `detalle`, `forzar_estado_admin` (matriz completa + `REEMBOLSO_YA_EXISTENTE` / `REEMBOLSO_SIN_MONTO`), signed URL corta DNI (`60 s`), liquidaciones cerradas BA, ajustes manuales append-only, reintento de reembolso `'fallido'` preservando `idempotency_key` y configuración + Zona GeoJSON (`ST_ForcePolygonCCW`).
- **Correcciones puntuales detectadas durante E2E (`dev-e2e-f08`):**
  1. [`app/(admin)/admin/envios/[id]/page.tsx`](../../app/(admin)/admin/envios/[id]/page.tsx): `tienePagoAprobado` comparaba `p.estado === 'aprobado'` en lugar de `p.estado === 'approved' && !p.esDuplicado && !p.esTardio && !p.esMontoDivergente`, impidiendo mostrar opciones de reembolso en `ForzarEstadoForm`.
  2. [`modules/admin/actions.ts`](../../modules/admin/actions.ts) y [`app/(admin)/admin/configuracion/zona-editor.tsx`](../../app/(admin)/admin/configuracion/zona-editor.tsx): `ZonaEditor` (`'use client'`) invocaba `verificarPuntoZonaAdmin` desde `modules/admin/queries.ts` (módulo server-only sin `'use server'`); se expuso `verificarPuntoZonaAdminAction` como Server Action.
  3. [`tests/e2e/f03.spec.ts`](../../tests/e2e/f03.spec.ts): la línea `432` usaba `'23:59:59'` en `franjas_criticas`, rechazado por el nuevo trigger `HH:MM` de `0021`; se actualizó a `'23:59'`.
- **Comandos exactos y resultados observados (tras el último cambio de código):**
  1. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint` con 0 errores, `Next.js 16.4.6 (Turbopack)`, rutas `/admin`, `/admin/envios`, `/admin/envios/[id]`, `/admin/motociclistas`, `/admin/motociclistas/[id]`, `/admin/liquidaciones`, `/admin/configuracion` y `/admin/cuenta` compiladas como `ƒ (Dynamic)`).
  2. `npx supabase db reset && npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/err-f02-03-ors.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts && npx tsx tests/f06-outbox.test.ts && npx tsx tests/f07-liquidacion.test.ts && npx tsx tests/f08-admin.test.ts` → **exit code `0`**:
     - `smoke-day0.ts`: `OK: Humo Día 0 completo en verde.` (`pg_cron -> pg_net -> /api/health/dispatch` `200`).
     - `f02-rpc.test.ts`: `OK: Todas las aserciones RPC de F-02 pasaron.`
     - `err-f02-03-ors.test.ts`: `OK: Todas las aserciones de ERR-F02-03 (auth, rol, zona ST_Covers y timeout ORS) pasaron.`
     - `f03-rpc.test.ts`: `OK: Todas las aserciones RPC de F-03 pasaron.`
     - `f04-rpc.test.ts`: `OK: Todas las aserciones RPC y Realtime de F-04 pasaron.`
     - `f05-rpc.test.ts`: `OK: Todas las aserciones RPC/webhook de F-05 pasaron.`
     - `f06-outbox.test.ts`: `OK: Todas las aserciones de tests/f06-outbox.test.ts pasaron.`
     - `f07-liquidacion.test.ts`: `OK: Todas las aserciones de tests/f07-liquidacion.test.ts pasaron.`
     - `f08-admin.test.ts`: `OK: Todas las aserciones de tests/f08-admin.test.ts pasaron.` (`AC-001`..`AC-008`).
  3. `npx supabase db reset && npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones `1..14`, verificando `42501` en `bloquear_mutacion_admin_auditoria()`, bloqueos de escritura directa en `config`/`motociclistas`, `0014` y `0015`).

---

## Ejecución: 2026-12-02 — Aceptación funcional E2E en navegador real (`AC-001`..`AC-008`)

- **Alcance comprobado en [`tests/e2e/f08.spec.ts`](../../tests/e2e/f08.spec.ts) (Playwright Chromium `1280×800` y `390×844`, 100% sintético, tiles OSM interceptados offline):**
  - `AC-001` (Acceso y `AdminShell`): redirección de `anon` (`/ingresar`), `comercio` (`/cliente`) y `motociclista` (`/motociclista`); `admin@motomandado.test` accede a `/admin` con `AdminShell` `max-w-[1200px]` en desktop y menú móvil `390×844`, 6 enlaces (`Resumen`, `Envíos`, `Motociclistas`, `Liquidaciones`, `Configuración`, `Cuenta`) con altura `≥ 48 px` y tarjetas de métricas operativas sin códigos técnicos.
  - `AC-002` (Monitoreo y detalle seguro de Envíos): filtrado por búsqueda en `/admin/envios`, apertura de `/admin/envios/[id]` mostrando teléfonos de cliente, destinatario y motociclista, estado del PIN (`0 / 5`, `Activo`) sin exponer el PIN secreto.
  - `AC-003` (`forzar_estado_admin` desde UI): validación de motivo obligatorio, ejecución de `aceptado → cancelado` en Particular pagado con **Reembolso parcial**, verificación de estado final bloqueando nuevas transiciones.
  - `AC-004` (Motociclistas, DNI signed URL y suspensiones): subida de PNG 1×1 a `dni-documentos/<moto1_id>/dni-frente.png`, visualización en solo lectura de `dni_numero` y `cvu_cbu`, carga real de imagen por signed URL al pulsar **Ver DNI** (`naturalWidth > 0`), alerta de envío activo al **Suspender** y **Reactivar** levantando suspensión temporal (`suspendido_hasta = null`).
  - `AC-005` (Liquidaciones cerradas BA): en `/admin/liquidaciones`, marcación de semana ISO cerrada de `moto1` como `Transferido` (`TRF-F08-E2E`) y mes cerrado de `comercio` como `Facturado` (`FAC-F08-E2E`) → `Pagado` (`PAG-F08-E2E`), verificando su reflejo en `/motociclista/ganancias` y `/cliente/gasto`.
  - `AC-006` (Ajuste manual): alta de `ajuste` `haber` por `$ 500` con nota obligatoria y verificación inmediata en `/motociclista/ganancias`.
  - `AC-007` (Reintento de reembolso `fallido`): clic en **Reintentar reembolso** desde `/admin/liquidaciones?tab=reembolsos&estadoReembolso=fallido`, preservación exacta de `idempotency_key` y conciliación a `'aprobado'` tras `POST /api/tareas/despachar`.
  - `AC-008` (Configuración dinámica y Zona Leaflet): actualización de tarifa por km a `$ 1.200`, prueba de punto dentro de zona, inserción de vértice intermedio y guardado de polígono en el editor Leaflet, y verificación de nueva cotización (`3 km` → `$ 3.600` base).
- **Resultado observado (`npx supabase db reset && npm run test:e2e`):** **exit code `0` — `12 passed (3.7m)`**:
  - `tests/e2e/f01.spec.ts`: **3 passed**
  - `tests/e2e/f02.spec.ts`: **2 passed**
  - `tests/e2e/f03.spec.ts`: **2 passed**
  - `tests/e2e/f04.spec.ts`: **1 passed**
  - `tests/e2e/f05.spec.ts`: **1 passed**
  - `tests/e2e/f06.spec.ts`: **1 passed**
  - `tests/e2e/f07.spec.ts`: **1 passed**
  - `tests/e2e/f08.spec.ts`: **1 passed**
- **Limpieza y verificación de servidor:**
  - `git checkout -- specs/F-01/artifacts specs/F-02/artifacts specs/F-03/artifacts specs/F-04/artifacts specs/F-05/artifacts specs/F-06/artifacts specs/F-07/artifacts` ejecutado.
  - `Get-NetTCPConnection -LocalPort 3000 -State Listen` → **`PORT_3000_FREE`**.

### Artefactos visuales generados e inspeccionados (`read_file`)

- [AC-001-admin-resumen-desktop.png](artifacts/AC-001-admin-resumen-desktop.png) (`1280×800`): OK — `AdminShell` con sidebar izquierdo (`Resumen`, `Envíos`, `Motociclistas`, `Liquidaciones`, `Configuración`, `Cuenta`), sesión `Admin Prueba`, tarjetas `Envíos activos` (`6` — `Pend. pago: 2`, `Buscando: 2`, `Aceptados: 4`, `Retirados: 0`), `No entregados` (`2`), `Motociclistas` (`9` Disponibles / `2` Suspendidos), `Reembolsos y tareas fallidas` (`1` / `2`) y accesos rápidos.
- [AC-001-admin-resumen-mobile.png](artifacts/AC-001-admin-resumen-mobile.png) (`390×844`): OK — menú superior responsive con botones `≥ 48 px`, botón `Salir` y tarjetas apiladas sin desbordes.
- [AC-002-admin-envios-detalle-desktop.png](artifacts/AC-002-admin-envios-detalle-desktop.png) (`1280×800`): OK — detalle del envío `Aceptado` (`Franja crítica`), recorrido, sección `Contactos y teléfonos` (`+54 3757 420202`, `+54 3757 498888`, `+54 3757 430304`), `Desglose económico` y `Estado del PIN` (`0 / 5`, `Activo`) sin secreto de PIN.
- [AC-003-admin-forzar-estado-desktop.png](artifacts/AC-003-admin-forzar-estado-desktop.png) (`1280×800`): OK — `Timeline de eventos` reflejando `aceptado → cancelado` (`Actor: admin · Motivo: Cancelación operativa E2E con reembolso parcial`).
- [AC-004-admin-motociclistas-dni-desktop.png](artifacts/AC-004-admin-motociclistas-dni-desktop.png) (`1280×800`): OK — ficha de `Moto F08 E2E` con `DNI 38111222`, `CVU / CBU 0000003100081112223344`, `Saldo pendiente $ 1.700`, visor DNI activo (`Acceso temporal activo (60 s)` con imagen cargada) y alerta amarilla de envío activo en curso junto al botón `Suspender`.
- [AC-005-admin-liquidaciones-desktop.png](artifacts/AC-005-admin-liquidaciones-desktop.png) (`1280×800`): OK — pestaña `Ganancias Motociclistas` con período cerrado, banner `Transferencia registrada para Moto F08 E2E ($ 1.700).` y badge `Transferido` (`Ref: TRF-F08-E2E`).
- [AC-008-admin-config-zona-desktop.png](artifacts/AC-008-admin-config-zona-desktop.png) (`1280×800`): OK — sección `Zona de servicio (Leaflet)` con confirmación `Zona de servicio guardada (42.84 km²).`, polígono interactivo con vértices numerados, midpoints `+` y marcador de punto probado dentro de zona.

---

## Cobertura de aceptación (`AC-001`..`AC-009`)

| AC | Estado | Evidencia principal |
|---|---|---|
| `AC-001` | Comprobado | `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` (redirecciones de no-admin, `AdminShell` `max-w-[1200px]` y `390×844`, controles `≥ 48 px`, métricas exactas y capturas `AC-001-admin-resumen-desktop.png` / `AC-001-admin-resumen-mobile.png`). |
| `AC-002` | Comprobado | `tests/f08-admin.test.ts` + `tests/rls.test.ts` + `tests/e2e/f08.spec.ts` (listado sin teléfonos masivos, detalle con teléfonos vía RPC y estado PIN sin secreto, `42501` en `SELECT` directo `0015` y captura `AC-002-admin-envios-detalle-desktop.png`). |
| `AC-003` | Comprobado | `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` (`forzar_estado_admin`: matriz completa, motivo obligatorio, liquidación/reembolso parcial/total, `REEMBOLSO_SIN_MONTO`, `REEMBOLSO_YA_EXISTENTE`, coherencia `F-07` ante `p_liquidar = false` y captura `AC-003-admin-forzar-estado-desktop.png`). |
| `AC-004` | Comprobado | `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` (DNI/CVU solo lectura, signed URL corta `60 s`, alerta de envío activo al suspender, reactivación levantando suspensión temporal y captura `AC-004-admin-motociclistas-dni-desktop.png`). |
| `AC-005` | Comprobado | `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` (períodos cerrados BA en SQL, `Transferido` y `Facturado → Pagado`, rechazos de período abierto/GiST/salto, reflejo en `/motociclista/ganancias` y `/cliente/gasto` y captura `AC-005-admin-liquidaciones-desktop.png`). |
| `AC-006` | Comprobado | `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` (ajuste manual append-only `haber`/`debe`, rechazo de inválidos y reflejo inmediato en totales). |
| `AC-007` | Comprobado | `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` (reintento exclusivo de reembolso `'fallido'` preservando `idempotency_key` y conciliación a `'aprobado'` vía `/api/tareas/despachar`). |
| `AC-008` | Comprobado | `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` (`config`, `franjas_criticas` `HH:MM`, `CARGO_SUPERA_MINIMO`, editor Leaflet + `ST_ForcePolygonCCW`, impacto en nueva cotización y captura `AC-008-admin-config-zona-desktop.png`). |
| `AC-009` | Comprobado | `tests/rls.test.ts` (`1..14`), `tests/f08-admin.test.ts` (`admin_auditoria` mutaciones y lecturas sensibles sin PII, `0014`/`0015`), suites completas en verde, `.github/workflows/pr-checks.yml`, `docs/project.md` y puerto `3000` libre. |

---

## Límites y pendientes

- **Límites del entorno local:** Tiles públicos de OpenStreetMap interceptados offline en E2E (`**/*tile.openstreetmap.org/**`); `MP_MODE=stub` (`MP_ALLOW_STUB=true`), `WEBPUSH_MODE=stub` (`WEBPUSH_ALLOW_STUB=true`) y `ORS_MODE=stub`; pruebas ejecutadas sobre Supabase Docker local con usuarios y documentos 100% sintéticos.
- **Pendiente de merge (`T-008` / `DEC-13`):** Revisión interna `P-06` (`verifier` Ronda 2 @ `4e61496`) y revisión externa del agente de `@hemcaceres` en [PR #25](https://github.com/hemcaceres/MVPMOTO/pull/25) (`@ 4f91a7e`) cerradas como `APROBADA` (incorporada además la aserción sugerida `VER-F08-07` en `tests/f08-admin.test.ts`); resta únicamente CI en verde sobre el commit de cierre y merge de `@hemcaceres` hacia `main` (`DEC-13`).

---

## Remediación: 2026-12-02 — `P-07` (Hallazgos `#1..#8` de `verifier`)

- **Detalle de correcciones aplicadas (`dev-fix-f08`):**
  1. **Bloqueante `#1` (`admin_listar_cuentas_ajuste`):** Agregada la RPC `public.admin_listar_cuentas_ajuste()` en [`supabase/migrations/0022_admin_rpcs.sql`](../../supabase/migrations/0022_admin_rpcs.sql) (`SECURITY DEFINER`, `es_admin()`, grants `0014`, devuelve `{ perfil_id, nombre, rol, nombre_comercio, cuit }` de todos los perfiles con `rol IN ('comercio', 'motociclista')` ordenados por rol y nombre), regenerado [`lib/database.types.ts`](../../lib/database.types.ts), agregado `CuentaAjusteAdmin` en [`modules/admin/types.ts`](../../modules/admin/types.ts) y `listarCuentasAjusteAdmin()` en [`modules/admin/queries.ts`](../../modules/admin/queries.ts), integrado en [`app/(admin)/admin/liquidaciones/page.tsx`](../../app/(admin)/admin/liquidaciones/page.tsx), y actualizado [`tests/e2e/f08.spec.ts`](../../tests/e2e/f08.spec.ts) para navegar a `/admin/liquidaciones?tab=ajustes` sin `&desde=...&hasta=...` (y probado en [`tests/f08-admin.test.ts`](../../tests/f08-admin.test.ts)).
  2. **Menor `#2` (`tieneReembolsoPrevio`):** En [`app/(admin)/admin/envios/[id]/page.tsx`](../../app/(admin)/admin/envios/[id]/page.tsx), se resuelve `pagoPrincipal` (`estado === 'approved' && !esDuplicado && !esTardio && !esMontoDivergente`) y se calcula `tieneReembolsoPrevio = pagoPrincipal ? reembolsos.some((r) => r.pagoId === pagoPrincipal.id) : false`.
  3. **Menor `#3` (`admin_actualizar_zona_servicio`):** En [`supabase/migrations/0022_admin_rpcs.sql`](../../supabase/migrations/0022_admin_rpcs.sql), se validan límites WGS84 (`[-180..180, -90..90]`) y se envuelven `ST_ForcePolygonCCW`, `::extensions.geography` y `ST_Area` en `BEGIN ... EXCEPTION WHEN others` devolviendo `ZONA_INVALIDA`; probado con `lat = 100` en [`tests/f08-admin.test.ts`](../../tests/f08-admin.test.ts).
  4. **Menor `#4` (`admin_actualizar_liquidacion_comercio`):** En [`supabase/migrations/0022_admin_rpcs.sql`](../../supabase/migrations/0022_admin_rpcs.sql) (rama `facturar`), se envolvió el `INSERT INTO public.liquidaciones` en `BEGIN ... EXCEPTION WHEN exclusion_violation` devolviendo `LIQUIDACION_YA_EXISTE`.
  5. **Menor `#5` (Evidencia `AC-001`):** Sincronizada la descripción de `AC-001-admin-resumen-desktop.png` con los valores reales visibles tras la corrida `f01..f08` y re-inspeccionadas con `read_file` las 7 capturas en `specs/F-08/artifacts/`.
  6. **Menor `#6` (`tests/rls.test.ts` sección 14):** Ampliada la cobertura para verificar rechazo `anon` (permiso denegado) y `comercio` (`NO_AUTORIZADO`) sobre las **20 RPCs admin** de `0022_admin_rpcs.sql` (incluida `admin_listar_cuentas_ajuste` y todas las mutadoras).
  7. **Menor `#7` (`verificarPuntoZonaAdmin`):** Eliminada la función sin uso en [`modules/admin/queries.ts`](../../modules/admin/queries.ts).
  8. **Sugerencia `#8` (`ForzarEstadoForm`):** En [`app/(admin)/admin/envios/[id]/forzar-estado-form.tsx`](../../app/(admin)/admin/envios/[id]/forzar-estado-form.tsx), se inicializa `liquidar` con `destinos[0] === 'entregado'`.
- **Comandos y salidas reales tras el último cambio:**
  - `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint`, `Next.js 16.4.6 (Turbopack)`).
  - `npx supabase db reset && npx tsx tests/f08-admin.test.ts && npx tsx tests/f07-liquidacion.test.ts` → **exit code `0`** (`OK: Todas las aserciones de tests/f08-admin.test.ts pasaron.`, `OK: Todas las aserciones de tests/f07-liquidacion.test.ts pasaron.`).
  - `npx supabase db reset && npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, secciones `1..14`).
  - `npx supabase db reset && npm run test:e2e` → **exit code `0`** (`12 passed (3.7m)`, `f01..f08`, con selector acotado a `Farmacia Iguazú F08` en `tests/e2e/f08.spec.ts`).
  - `git checkout -- specs/F-01/artifacts specs/F-02/artifacts specs/F-03/artifacts specs/F-04/artifacts specs/F-05/artifacts specs/F-06/artifacts specs/F-07/artifacts` + `Get-NetTCPConnection -LocalPort 3000 -State Listen` → **`PORT_3000_FREE`**.

---

## Revisión independiente (`P-06`)

- **Dictamen Ronda 1 (`verifier`, `2026-12-02` @ `1da1095`):** `CON HALLAZGOS` (`#1` Bloqueante: `#ajuste-perfil` limitado al período cerrado en `app/(admin)/admin/liquidaciones/page.tsx`; `#2..#7` Menores: `tieneReembolsoPrevio`, bounds WGS84/`EXCEPTION` en `admin_actualizar_zona_servicio`, `exclusion_violation` en `admin_actualizar_liquidacion_comercio`, sync `AC-001` en `evidence.md`, cobertura de las 20 RPCs en `tests/rls.test.ts` §14 y limpieza de `verificarPuntoZonaAdmin`; `#8..#9` Sugerencias). Todos los hallazgos `#1..#8` fueron resueltos en `4e61496` (`dev-fix-f08`, sección `Remediación P-07` arriba).
- **Dictamen Ronda 2 (`verifier`, `2026-12-02` @ `4e61496`): `APROBADA`** — Confirmó cierre de `#1..#8` inspeccionando `git diff 1da1095..4e61496`, `specs/F-08/evidence.md` y las 7 capturas en `specs/F-08/artifacts/` con `read_file`, auditando en vivo `pg_proc` (`admin_listar_cuentas_ajuste`: `prosecdef=t, pub=f, anon=f, auth=t`), y ejecutando personalmente `npm run typecheck && npm run lint && npm run build` (exit `0`), `npx supabase db reset && npx tsx tests/f08-admin.test.ts && npx tsx tests/f07-liquidacion.test.ts` (exit `0`), `npx supabase db reset && npm run test:rls` (exit `0`, secciones `1..14` con las 20 RPCs admin), `npx supabase db reset && npx playwright test tests/e2e/f08.spec.ts --config=tests/e2e/playwright.config.ts` (`1 passed (12.5s)`), limpieza de artefactos reescritos y verificación de puerto `3000` libre (`PORT_3000_FREE`). Nota: `smoke-day0`, `f02..f06` y E2E `f01..f07` quedaron validados en `4e61496` por `dev-fix-f08` (`12 passed (3.7m)` en `test:e2e`, sin cambios en esos módulos entre `1da1095` y `4e61496`).
- **Revisión externa `P-06` (`agente de @hemcaceres`, PR #25 @ `4f91a7e`, 2026-12-02): `APROBADA`** — Contrastó `0021`, `0022`, `forzar_estado_admin`, `obtener_historial_cliente`/`obtener_comprobante_envio`, lectura fail-closed de DNI, reintento de reembolsos, zona PostGIS, PII en listados y cobertura de tests sin hallazgos bloqueantes ni menores; dejó dos sugerencias opcionales (`VER-F08-07` sobre aserción `'aprobado'` en `tests/f08-admin.test.ts` y nota de diseño `VER-F08-08`).
- **Ajuste de cierre `VER-F08-07` (`coordinator`, `2026-12-02`):** Se agregó en [`tests/f08-admin.test.ts`](../../tests/f08-admin.test.ts) la aserción explícita que verifica rechazo `ESTADO_INVALIDO` al reintentar un reembolso en `'aprobado'`, validada tras el cambio con `npm run typecheck && npm run lint` (exit `0`) y `npx supabase db reset && npx tsx tests/f08-admin.test.ts` (exit `0`).
