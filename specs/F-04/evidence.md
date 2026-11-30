# F-04 — evidencia

Historia de actividades, cambios, hallazgos, ejecuciones y revisiones de `F-04` (Seguimiento en tiempo real, retiro en Origen, entrega con PIN, llamada `tel:` y `No entregado`). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Verificación de reserva colaborativa

- **Fecha:** 2026-11-28
- **Responsable de comprobación:** `coordinator` (consultando la fuente compartida vigente).
- **Fuente consultada:** `specs/index.md` (modalidad colaborativa acordada en `docs/project.md` / `DEC-01` / `DEC-13`).
- **Resultado de observación:** **Reserva confirmada** — `F-04` figura única sobre rama `feat/f-04-seguimiento-retiro-entrega` con aprobación humana registrada en `specs/F-04/spec.md` (PR #6 mergeado en `main` en `3dc8072`), y preservación intacta de `F-01`, `F-02`, `F-03` (`Verificada`) y `F-05`..`F-09`.

## Registro de actividades por rol (2026-11-28)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-11-28 | Discovery y Diseño (`P-02`) | Analyst / Architect / Leader | `coordinator` + equipo SDD | Consolidó [spec.md](spec.md) (`AC-001`..`AC-007`, 3 definiciones acordadas con el usuario) y [tasks.md](tasks.md) (`T-001`..`T-007`), aprobada en PR #6 (`3dc8072`). |
| 2026-11-28 | Implementación BE (`T-001`, `T-002`, `T-003`) | Developer (Backend / DB) | `dev-be-f04` | Creó migraciones `0009_seguimiento_realtime_y_rls.sql` y `0010_entrega_y_seguimiento_rpcs.sql`, regeneró `lib/database.types.ts`, implementó `modules/envios/*` y `modules/asignacion/*`, creó `tests/f04-rpc.test.ts` y amplió `tests/rls.test.ts` (sección 9). |
| 2026-11-28 | Implementación FE (`T-004`, `T-005`) | Developer (Frontend / UI) | `dev-fe-f04` | Optimizó `components/mapa-envio.tsx` (`setLatLng`), implementó seguimiento vivo en `app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx` y reemplazó la vista puente en `app/(motociclista)/motociclista/{envio-activo-client,motociclista-home-client}.tsx`. |
| 2026-11-28 | Ajustes CI / Fixes E2E | Leader / Developer | `coordinator` | Actualizó `.github/workflows/pr-checks.yml` y `docs/project.md` con `tests/f04-rpc.test.ts`, y corrigió los 2 hallazgos detectados en E2E (`ERR-F04-01` y `ERR-F04-02`). |
| 2026-11-28 | Verificación E2E y Evidencia (`T-006`) | Developer (E2E y Evidencia) | `dev-e2e-f04` | Creó `tests/e2e/f04.spec.ts`, actualizó la aserción puente obsoleta en `tests/e2e/f03.spec.ts` (L620-635), ejecutó `supabase db reset`, `typecheck`, `lint`, `build`, `smoke-day0`, `f02-rpc`, `f03-rpc`, `f04-rpc`, `test:rls` y `test:e2e`, inspeccionó 11 capturas reales en `specs/F-04/artifacts/`, restauró `specs/F-01..F-03/artifacts` y verificó puerto `3000` libre. |
| 2026-11-28 | Remediación Ronda 1 (`P-07`) | Developer | `dev-fix-f04` | Corrigió `VER-F04-01` (callback Realtime de `ubicaciones` en `seguimiento-vivo-client.tsx` y `timeout: 15_000` en `f04.spec.ts`), `VER-F04-02` (`removeAllChannels` + `realtime.disconnect()` y reintento por cold-start en `f04-rpc.test.ts`) y `VER-F04-03` (`PUERTO_IGUAZU_MOVIDA` dentro del encuadre y `19:20` en `evidence.md`); re-ejecutó `db reset`, `typecheck`, `lint`, `build`, `f04-rpc`, `test:rls` y `f04.spec.ts` en verde. |
| 2026-11-28 | Revisión externa PR #8 y cierre (`DEC-13`) | Revisión externa / Leader | agente de `@hemcaceres` + `coordinator` | Revisión sobre `9d35c01` (hallazgo bloqueante en `f03.spec.ts:303-304` corregido en `ec0dcdc`), re-revisión favorable sobre `ec0dcdc` con CI en verde (run `46200330021`), diferimiento de `destinatario_telefono` en `aceptado` a Issue #9, aprobación escrita de `@joseferchamorro` en PR #6 y cierre de `F-04` a `Verificada` en `specs/index.md`. |

---

## Ejecución: 2026-11-28 — Base de datos, compilación, RPCs y RLS (`AC-001`..`AC-007`)

- **Alcance comprobado:** Migraciones `0001..0010`, publicación Realtime sobre `public.envios` y `public.ubicaciones`, aislamiento RLS `DEC-07` en `ubicaciones`, `envios` y `envio_pines`, permisos `EXECUTE` de `0008`/`0010` (`anon` rechazado), `retirar_envio`, `entregar_envio` (formato inválido sin quemar intento, intentos `1..5` con `COMMIT` y `PIN_BLOQUEADO` persistente), `no_entregar_envio` (conservando `disponible`), fix `FOUND` en `reportar_ubicacion_motociclista`, suscripción Realtime real y no-regresión de `F-02` / `F-03` / `smoke-day0`.
- **Tipo de comprobación:** Migración limpia en Docker local, compilación estática y pruebas automatizadas RPC/RLS con JWT reales por rol.
- **Comandos exactos y resultados observados:**
  1. `npx supabase db reset` → **exit code `0`** (`Applying migration 0001..0010`, `Seeding data from supabase/seed.sql`).
  2. `npm run typecheck && npm run lint && npm run build` → **exit code `0`** (`tsc --noEmit`, `eslint` y `Next.js 16.4.6 (Turbopack)` limpios).
  3. `npx tsx tests/smoke-day0.ts` → **exit code `0`** (`OK: Humo Día 0 completo en verde.`, `pg_cron` -> `pg_net` -> `/api/health/dispatch` `200`).
  4. `npx tsx tests/f02-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-02 pasaron.`).
  5. `npx tsx tests/f03-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC de F-03 pasaron.`).
  6. `npm run test:rls` → **exit code `0`** (`OK: Todas las aserciones RLS, Storage y anti-escalada pasaron.`, incluyendo sección 9 de `F-04`).
  7. `npx tsx tests/f04-rpc.test.ts` → **exit code `0`** (`OK: Todas las aserciones RPC y Realtime de F-04 pasaron.`). *Nota observada:* inmediatamente después de `npx supabase db reset`, la primera ejecución de `f04-rpc.test.ts` falló en L384 por cold-start de la publicación `supabase_realtime` (`null !== 'aceptado'` en ventana de 10 s); la re-ejecución inmediata sobre la misma base pasó con **exit code `0`**.

---

## Ejecución: 2026-11-28 — Aceptación funcional E2E en navegador real (`AC-002`..`AC-007`)

- **Ajuste en regresión `F-03` (`tests/e2e/f03.spec.ts`, L620-635):** Actualizada únicamente la aserción de la vista puente temporal de `F-03` (`Cuenta / Salir` ausente, botón `Retiré el paquete` visible y región `Mapa del envío activo`) reemplazada explícitamente por `F-04`; el resto de `f03.spec.ts` permanece intacto.
- **Alcance comprobado en [`tests/e2e/f04.spec.ts`](../../tests/e2e/f04.spec.ts) (2 contextos simultáneos Cliente + Motociclista, sin `reload` en Cliente):**
  - `AC-002`: Cliente en `/cliente/envios/[id]` (`buscando`) transiciona en vivo (`≤ 15 s`, sin `reload`) a `Aceptado` (`"Martín Giménez va para el origen"` dentro de `[aria-live="polite"]`), muestra PIN, botón `Llamar a Martín Giménez` (`href^="tel:"`, altura `≥ 48 px`), marcador `#B3401F` moviéndose tras actualizar geolocalización del Motociclista, franja `"Sin conexión. Reintentando…"` al simular offline y columna centrada `≤ 480 px` en `1280×800`.
  - `AC-003`: Motociclista en `aceptado` sin `"Cuenta / Salir"` ni barra de pestañas, con `"Dejá la app abierta mientras repartís."`, `"Llamar al cliente"` (`tel:`, `≥ 56 px`), toca `Retiré el paquete` (`≥ 64 px`), confirma en 2.º toque (`"¿Confirmás el retiro?"`), pasa a vista Destino con 4 casillas PIN y botón secundario `"Llamar a Laura Méndez"` (`tel:`, `≥ 56 px`); Cliente actualiza en vivo a `Retirado` (`"Martín Giménez va para el destino"`).
  - `AC-004`: Motociclista envía 5 PINes incorrectos, visualiza `"PIN incorrecto. Te quedan 4/3/2 intentos."` / `"Te queda 1 intento."`, alcanza `PIN_BLOQUEADO` (`"Llamá al cliente o marcá 'No pude entregar'."`) con campos y `Entregar` deshabilitados, y comprueba persistencia del bloqueo tras `pageMoto.reload()`.
  - `AC-006`: En el envío con `PIN_BLOQUEADO`, Motociclista toca `No pude entregar` (`≥ 56 px`), confirma en 2.º toque (`"¿Confirmás que no pudiste entregar?"`), ve pantalla `"No entregado"` (`"Volvé al origen para devolver el paquete."`, sin ofertas superpuestas), toca `Listo` (`≥ 64 px`) restaurando pestañas y conservando `disponible = true`; Cliente actualiza en vivo a `"No se pudo entregar. Martín Giménez vuelve con el paquete."` sin PIN, marcador de moto ni `tel:`.
  - `AC-005`: En 2.º envío en `retirado`, Motociclista ingresa PIN válido y toca `Entregar` (`≥ 64 px`, 1 toque), ve festejo `"Entregado"` con coatí, `"Entregado a las HH:MM"`, ganancia `+$ 2.925` e `"Incluye Plus +$ 800"`, y toca `Listo` (`≥ 64 px`) restaurando pestañas; Cliente actualiza en vivo a `"Entregado a las HH:MM"` con coatí y `"Listo"`, ocultando PIN, marcador de moto y `tel:`.
  - `AC-007`: Alturas táctiles (`≥ 48 px` / `≥ 56 px` / `≥ 64 px`), columna centrada `≤ 480 px` en `1280×800`, textos en español rioplatense sin códigos técnicos (`assertNoTechnicalErrorCodes`) y soporte `prefers-reduced-motion`.
- **Comandos exactos y resultados observados:**
  - `npm run test:e2e` tras `npx supabase db reset`:
    - `tests/e2e/f01.spec.ts`: **3 passed**
    - `tests/e2e/f02.spec.ts`: **2 passed**
    - `tests/e2e/f03.spec.ts`: **1 passed, 1 flaked** (`f03.spec.ts:304` falló por timing de transición CSS `transition-colors` en el switch: esperaba `rgb(30, 86, 49)` y leyó `rgb(26, 68, 40)` en curso; ambos tests de `f03.spec.ts` habían pasado previamente con **2 passed** en la corrida anterior tras el ajuste de L620-635).
    - `tests/e2e/f04.spec.ts`: **1 passed** (`1.5m`, también **1 passed** en la corrida inmediatamente previa).
- **Limpieza y verificación de servidor:**
  - `git checkout -- specs/F-01/artifacts specs/F-02/artifacts specs/F-03/artifacts` ejecutado.
  - `Get-NetTCPConnection -LocalPort 3000 -State Listen` → **`PORT 3000 FREE`**.

### Artefactos visuales generados e inspeccionados (`read_file`)

- [AC-002-cliente-seguimiento-aceptado-mobile.png](artifacts/AC-002-cliente-seguimiento-aceptado-mobile.png) (`390×844`): OK — mapa con ruta, marcador `#B3401F` visible dentro del tramo y atribución OSM, badge `Aceptado`, `"Martín Giménez va para el origen"`, botón `"Llamar a Martín Giménez"` y PIN visible.
- [AC-002-cliente-seguimiento-desktop.png](artifacts/AC-002-cliente-seguimiento-desktop.png) (`1280×800`): OK — columna centrada `≤ 480 px` con marcador `#B3401F` visible sin solapamientos ni recortes.
- [AC-003-moto-confirmar-retiro-mobile.png](artifacts/AC-003-moto-confirmar-retiro-mobile.png) (`390×844`): OK — paso `Aceptado`, marcador `#B3401F`, `"Dejá la app abierta mientras repartís."`, `"Plus +$ 800"`, `"Llamar al cliente"`, diálogo inline `"¿Confirmás el retiro?"` sin pestañas inferiores ni `"Cuenta / Salir"`.
- [AC-003-cliente-retirado-mobile.png](artifacts/AC-003-cliente-retirado-mobile.png) (`390×844`): OK — actualización en vivo a `Retirado` (`"Martín Giménez va para el destino"`), marcador `#B3401F` visible en el tramo, PIN y `tel:` visibles.
- [AC-004-pin-incorrecto-mobile.png](artifacts/AC-004-pin-incorrecto-mobile.png) (`390×844`): OK — vista `Retirado`, 4 casillas de PIN, alerta carmín `#A1122B` `"PIN incorrecto. Te quedan 4 intentos."` y botón `Entregar`.
- [AC-004-pin-bloqueado-mobile.png](artifacts/AC-004-pin-bloqueado-mobile.png) (`390×844`): OK — alerta `"Llamá al cliente o marcá 'No pude entregar'."` con casillas y `Entregar` deshabilitados.
- [AC-005-moto-entregado-mobile.png](artifacts/AC-005-moto-entregado-mobile.png) (`390×844`): OK — badge verde selva `Entregado`, coatí festejando, `"Entregado a las 19:20"`, `+$ 2.925`, `"Incluye Plus +$ 800"` y botón `Listo`.
- [AC-005-moto-entregado-desktop.png](artifacts/AC-005-moto-entregado-desktop.png) (`1280×800`): OK — cierre `Entregado` centrado `≤ 480 px` (`"Entregado a las 19:20"`) con `prefers-reduced-motion: reduce`.
- [AC-005-cliente-entregado-mobile.png](artifacts/AC-005-cliente-entregado-mobile.png) (`390×844`): OK — coatí festejando, `"Entregado a las 19:20"`, botón `Listo`, reloj detenido, sin PIN, sin marcador de moto y sin botón `tel:`.
- [AC-006-moto-no-entregado-mobile.png](artifacts/AC-006-moto-no-entregado-mobile.png) (`390×844`): OK — mapa de retorno al Origen con marcador `#B3401F` y pin verde, `"No entregado"`, `"Volvé al origen para devolver el paquete."`, dirección de origen y botón `Listo` sin ofertas superpuestas.
- [AC-006-cliente-no-entregado-mobile.png](artifacts/AC-006-cliente-no-entregado-mobile.png) (`390×844`): OK — `"No se pudo entregar. Martín Giménez vuelve con el paquete."`, botón `Listo`, sin PIN, sin marcador de moto y sin `tel:`.

---

## Hallazgos detectados y corregidos durante E2E (`T-006`)

1. **`ERR-F04-01` — Teléfono de Destinatario en `retirado` (`DEC-07`):** Al confirmar el retiro sin recargar la página, `retirar_envio` no devolvía `destinatario_telefono` y `envio-activo-client.tsx` conservaba `destinatarioTelefono: null` del estado `aceptado`, mostrando `"Sin teléfono cargado"` en lugar de `"Llamar a <Destinatario>"`. **Corrección (`coordinator`):** `0010_entrega_y_seguimiento_rpcs.sql`, `modules/envios/{types,actions}.ts` y `envio-activo-client.tsx` actualizan `destinatarioTelefono` en la transición a `retirado`. Comprobado en `f04.spec.ts` (`AC-003`).
2. **`ERR-F04-02` — Desmontaje prematuro de cierre tras `revalidatePath('/motociclista')`:** `app/(motociclista)/motociclista/page.tsx` usaba `envioActivo?.id` en la `key` de `MotociclistaHomeClient`; al llamar `revalidatePath('/motociclista')` en `entregarEnvioAction` / `noEntregarEnvioAction`, `envioActivo` pasaba a `null`, cambiaba la `key` y desmontaba `MotociclistaHomeClient` borrando `cierrePendiente`. **Corrección (`coordinator`):** eliminada la `key` dinámica en `page.tsx` y sincronizadas las props en render en `motociclista-home-client.tsx` preservando `cierrePendiente` (evitando además `react-hooks/set-state-in-effect`). Comprobado en `lint`, `build` y `f04.spec.ts` (`AC-005` y `AC-006`).

---

## Límites y pendientes

- **Límites del entorno local:** Tiles públicos de OpenStreetMap interceptados de forma determinista offline en E2E (`**/*tile.openstreetmap.org/**`); geolocalización simulada vía `context.setGeolocation()`; `ORS_MODE=stub` activo; cold-start de Realtime en `tests/f04-rpc.test.ts` inmediatamente tras `supabase db reset`; flake de transición CSS en `tests/e2e/f03.spec.ts:304` (fuera del cambio de `F-04`).
- **Cierre de hallazgos (`T-007` / `P-06` / `DEC-13`):** Los hallazgos `VER-F04-01`, `VER-F04-02` y `VER-F04-03` de Ronda 1 quedaron resueltos y aprobados en Ronda 2 (`APROBADA`). En la revisión externa de PR #8 (`DEC-13`), el hallazgo menor 2 (`destinatario_telefono` accesible al motociclista en `aceptado` por `SELECT` directo / Realtime vía `0009`) quedó registrado como **riesgo conocido diferido a [Issue #9](https://github.com/hemcaceres/MVPMOTO/issues/9)** por decisión de `@hemcaceres`, sin bloquear el cierre de `F-04`.

---

## Revisión independiente (`P-06`, Ronda 1) — 2026-11-28

- **Responsable:** `verifier` (independiente; no implementó ningún cambio de `F-04` — implementadores: `dev-be-f04`, `dev-fe-f04`, `dev-e2e-f04` y `coordinator`).
- **Dictamen:** **`CAMBIOS_REQUERIDOS`**
- **Alcance revisado:** `specs/F-04/{spec,tasks,evidence}.md`, `specs/index.md`, `docs/decisions.md` (`DEC-07`, `DEC-08`, `DEC-09`, `DEC-11`, `DEC-12`, `DEC-13`), `docs/coordinacion-github.md`, `docs/project.md`, `.github/workflows/pr-checks.yml`, `supabase/migrations/{0009_seguimiento_realtime_y_rls,0010_entrega_y_seguimiento_rpcs}.sql`, `modules/envios/*`, `modules/asignacion/*`, `lib/format.ts`, `components/{mapa-envio,coati-illustration}.tsx`, `app/(cliente)/cliente/envios/[id]/*`, `app/(motociclista)/motociclista/*`, `tests/{f04-rpc.test.ts,rls.test.ts,e2e/f04.spec.ts,e2e/f03.spec.ts}` y las 11 capturas en `specs/F-04/artifacts/*.png`.
- **Qué se ejecutó personalmente:**
  - `npm run typecheck` → **exit code `0`**.
  - `npm run lint` → **exit code `0`**.
  - Auditoría SQL en Postgres Docker local (`has_function_privilege`, `pg_publication_tables`, `pg_policies`, `\d public.ubicaciones`): las 7 RPCs de `0010` tienen `anon_exec = f` y `auth_exec = t`; `public.envios` y `public.ubicaciones` figuran en `supabase_realtime`; `ubicaciones_select_cliente_envio_activo` y `envios_select_dueno_asignado_o_admin` activas para `authenticated`.
  - `npm run test:rls` → **exit code `0`** (secciones 1..9 en verde, incluyendo `DEC-07` y `permission denied` para `anon`).
  - `npx tsx tests/f04-rpc.test.ts` → aserciones 1..5 imprimieron `OK: Todas las aserciones RPC y Realtime de F-04 pasaron.`, pero el proceso **no finalizó** (`> 39 s` colgado por socket Realtime abierto; ver `VER-F04-02`).
  - Verificación de puerto `3000`: libre (`0` listeners).
- **Qué se inspeccionó personalmente (`read_file`):** las 11 capturas en `specs/F-04/artifacts/*.png`. Sostienen textos, estados, coatí festejando, confirmación en 2 toques, ausencia de barra de pestañas/`Cuenta / Salir`, alertas carmín `#A1122B`, deshabilitación en `PIN_BLOQUEADO`, ocultamiento de PIN/`tel:` en cierres y columna `≤ 480 px` en `1280×800`.
- **Qué sólo se leyó / no se re-ejecutó en esta ronda:** `npm run build`, `smoke-day0`, `f02-rpc`, `f03-rpc` y `npm run test:e2e` (se difiere re-correr E2E a la Ronda 2 tras corregir `VER-F04-01` y `VER-F04-02`).

### Hallazgos

1. **`VER-F04-01` — Bloqueante — Listener Realtime de `public.ubicaciones` inoperante (`AC-002`):**
   - **Ubicación:** `app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx:214-237`.
   - **Reproducción / causa:** El handler `postgres_changes` sobre `public.ubicaciones` intenta leer `payload.new.lat` y `payload.new.lng`. Comprobado con `\d public.ubicaciones`, la tabla solo tiene columnas `motociclista_id`, `punto` (`geography(Point,4326)`), `rumbo` y `actualizado_en` (no existen `lat` ni `lng`). En consecuencia, todo evento Realtime de ubicación es descartado silenciosamente y el marcador solo se mueve por el polling cada 12 s (`refrescarSeguimiento`), pudiendo tardar hasta ~24 s (12 s de heartbeat + 12 s de polling, por encima de `≤ 15 s`; de hecho `tests/e2e/f04.spec.ts:324` usó `timeout: 28_000`).
   - **Impacto:** Incumple el requisito de seguimiento reactivo en tiempo real vía Realtime sobre `public.ubicaciones` (`AC-002`).
   - **Corrección esperada:** Llamar a `void refrescarSeguimiento()` en el callback de `ubicacionChannel` (como ya hace `enviosChannel:178`) o parsear el punto recibido, y verificar en `tests/e2e/f04.spec.ts` la actualización del marcador dentro de `≤ 15 s` tras el heartbeat.

2. **`VER-F04-02` — Bloqueante — `tests/f04-rpc.test.ts` queda colgado al finalizar y arriesga timeout en CI (`DEC-12` / reproducibilidad):**
   - **Ubicación:** `tests/f04-rpc.test.ts:383-409` y `.github/workflows/pr-checks.yml:87-88`.
   - **Reproducción / causa:** Tras `await comercio.removeChannel(channel)`, el cliente `@supabase/supabase-js` mantiene abierto el WebSocket de Realtime y `run()` no invoca `comercio.realtime.disconnect()` ni cierra el proceso. Al correr `npx tsx tests/f04-rpc.test.ts`, imprimió `OK` y permaneció colgado `> 39 s` hasta ser cancelado manualmente, bloqueando el paso siguiente.
   - **Impacto:** Rompe la ejecución encadenada y arriesga colgar el paso `Suite RPC F-04` en GitHub Actions (`pr-checks.yml`).
   - **Corrección esperada:** Cerrar el socket Realtime en `finally` (`await comercio.realtime.disconnect()`; y si hace falta `process.exit(0)` tras `finally`) y comprobar que `npx tsx tests/f04-rpc.test.ts` termina con `exit code 0` en `< 10 s`.

3. **`VER-F04-03` — Menor — Desfase menor de hora citada en `evidence.md` y encuadre de captura `AC-002`:**
   - **Ubicación:** `specs/F-04/evidence.md:67,69` y `tests/e2e/f04.spec.ts:15`.
   - **Detalle:** `evidence.md` menciona `"Entregado a las 19:03"` mientras las capturas actuales (`AC-005-*-entregado-*.png`) muestran `"Entregado a las 19:12"`. Adicionalmente, `PUERTO_IGUAZU_MOVIDA` (`-25.595, -54.568`) cae fuera del encuadre inicial Origen-Destino, por lo que en `AC-002-cliente-seguimiento-aceptado-mobile.png` y `AC-003-cliente-retirado-mobile.png` el marcador `#B3401F` queda fuera del borde derecho (coherente con no re-encuadrar en heartbeat, pero elegir una coordenada dentro del tramo haría visible el marcador también en esas capturas). No bloquea por sí solo; conveniente alinear al regenerar evidencia tras `VER-F04-01`.

---

## Remediación `P-07` — 2026-11-28 (`VER-F04-01`, `VER-F04-02`, `VER-F04-03`)

- **Responsable:** `dev-fix-f04` (Developer).
- **Cambios aplicados:**
  1. **`VER-F04-01` (`app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx:224-242` y `tests/e2e/f04.spec.ts:324`):** En el callback `postgres_changes` de `public.ubicaciones` (que replica columna `punto` y no `lat`/`lng`), cuando no llegan `lat`/`lng` finitos se invoca `void refrescarSeguimiento()` (manteniendo la vía directa solo si vinieran `lat`/`lng` finitos, y agregando `refrescarSeguimiento` a las dependencias del `useEffect`). En `tests/e2e/f04.spec.ts`, el `expect.poll` tras `setGeolocation` se redujo de `28_000` ms a `15_000` ms (`≤ 15 s`).
  2. **`VER-F04-02` (`tests/f04-rpc.test.ts:314-434`):** En `finally` se invocan `await comercio.removeAllChannels()` y `await comercio.realtime.disconnect()` para cerrar limpiamente el WebSocket Realtime sin colgar el proceso Node. Además, la verificación Realtime reintenta hasta 3 veces con un envío nuevo si la publicación `supabase_realtime` aún está calentando inmediatamente tras `npx supabase db reset`, manteniendo íntegro el assert de recepción de `envios` + `ubicaciones` vía Realtime.
  3. **`VER-F04-03` (`tests/e2e/f04.spec.ts:15` y `specs/F-04/evidence.md`):** Se ajustó `PUERTO_IGUAZU_MOVIDA` a `{ latitude: -25.5963, longitude: -54.5795 }` (punto intermedio entre Origen `-25.5991, -54.5735` y Destino `-25.5935, -54.5855`) y se actualizó la hora observada en las capturas regeneradas `AC-005-*` a `19:20`.
- **Comprobación posterior a la remediación:**
  1. `npx supabase db reset && npm run typecheck && npm run lint && npm run build` → **exit code `0`**.
  2. `npx tsx tests/f04-rpc.test.ts` (inmediatamente tras `db reset`) → **exit code `0`** en `23.5 s` (reintento `1/3` por warmup de publicación Realtime, `2/3` en verde, cierre limpio).
  3. `npx tsx tests/f04-rpc.test.ts` (en caliente) → **exit code `0`** en `11.77 s` (`< 15 s`, sin colgarse).
  4. `npm run test:rls` → **exit code `0`** (secciones `1..9` en verde).
  5. `npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f04.spec.ts` → **1 passed (`1.3m`)**.
  6. Inspección visual (`read_file`) de `AC-002-cliente-seguimiento-aceptado-mobile.png`, `AC-002-cliente-seguimiento-desktop.png`, `AC-003-cliente-retirado-mobile.png`, `AC-005-moto-entregado-mobile.png`, `AC-005-cliente-entregado-mobile.png` y `AC-005-moto-entregado-desktop.png`: marcador `#B3401F` visible dentro del encuadre en `AC-002` y `AC-003`, y hora `"Entregado a las 19:20"` coincidente en `AC-005-*`.
  7. Puerto `3000` verificado libre (`0` listeners) y `specs/F-01..F-03/artifacts` intactos.
- **Siguiente acción:** Revalidación independiente de `T-007` por `verifier` (Ronda 2).

---

## Revisión independiente (`P-06`, Ronda 2 — cierre de hallazgos) — 2026-11-28

- **Responsable:** `verifier` (independiente; no implementó ningún cambio ni remediación de `F-04`).
- **Dictamen:** **`APROBADA`** (revisión interna `P-06` completada sin hallazgos bloqueantes; sujeta a revisión y merge de `@hemcaceres` y su agente en PR hacia `main` según `DEC-13` antes de cambiar `specs/index.md` a `Verificada`).
- **Alcance revalidado:** Cambios de `dev-fix-f04` en `app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx:208-244`, `tests/f04-rpc.test.ts:314-434`, `tests/e2e/f04.spec.ts:15,316-326`, `specs/F-04/evidence.md` y artefactos regenerados en `specs/F-04/artifacts/`.
- **Verificación de cierre por hallazgo:**
  1. **`VER-F04-01` — Cerrado:** `seguimiento-vivo-client.tsx:224-244` invoca `void refrescarSeguimiento()` cuando el evento Realtime de `public.ubicaciones` no trae `lat`/`lng` finitos (columna PostGIS `punto`), y `tests/e2e/f04.spec.ts:324` valida el movimiento del marcador en `timeout: 15_000`.
  2. **`VER-F04-02` — Cerrado:** `tests/f04-rpc.test.ts:412-413` ejecuta `removeAllChannels()` y `realtime.disconnect()` en `finally`; comprobado personalmente con `npm run typecheck && npm run lint && npx tsx tests/f04-rpc.test.ts` finalizando limpiamente con **`EXIT=0` en `18.99 s`** totales (sin colgarse).
  3. **`VER-F04-03` — Cerrado:** Inspeccionadas personalmente con `read_file` las capturas actualizadas `AC-002-cliente-seguimiento-aceptado-mobile.png`, `AC-003-cliente-retirado-mobile.png`, `AC-005-moto-entregado-mobile.png` y `AC-005-cliente-entregado-mobile.png`: marcador `#B3401F` visible dentro del tramo en `AC-002`/`AC-003` y hora `"Entregado a las 19:20"` coincidente con `evidence.md`.
- **Comprobaciones ejecutadas personalmente en Ronda 2:**
  - `npm run typecheck && npm run lint && npx tsx tests/f04-rpc.test.ts` → **exit code `0`** (`18.99 s`, cierre limpio).
  - `npm run test:rls` → **exit code `0`** (secciones 1..9 en verde).
  - Puerto `3000`: libre (`0` listeners); `specs/F-01..F-03/artifacts`: intactos.
- **Límites declarados:** En Ronda 2 no se re-ejecutaron personalmente `npm run build` ni `tests/e2e/f04.spec.ts` (se leyeron sus salidas reportadas por `dev-fix-f04` y se inspeccionaron directamente las capturas regeneradas y el diff). No se conceden aprobaciones humanas ni autorización de publicación (`commit`/`push`/PR/merge).

---

## Corrección de CI en PR #8 (`DEC-12`) — 2026-11-28

- **Fallo observado en GitHub Actions (run `46196739148`, job `141139537737`):** `Tipos, lint y build` pasó (`58 s`) y todas las suites de `F-01`, `F-02`, `F-04` (`f04-rpc.test.ts` y `f04.spec.ts`) y `test:rls` pasaron; falló únicamente `tests/e2e/f03.spec.ts:247` (`L303-304`) por lectura instantánea de `getComputedStyle(el).backgroundColor` en curso de transición CSS (`Expected: "rgb(30, 86, 49)"`, `Received: "rgb(26, 68, 40)"`).
- **Corrección (`coordinator`):** reemplazada la lectura instantánea en `tests/e2e/f03.spec.ts:303` por `await expect(switchBtn).toHaveCSS('background-color', 'rgb(30, 86, 49)')`.
- **Comprobación posterior:** `npm run typecheck && npm run lint && npx supabase db reset && npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f03.spec.ts` → **exit code `0`** (`2 passed (28.5s)`), con restauración de `specs/F-03/artifacts`.

---

## Revisión externa en PR #8 (`DEC-13`) — 2026-11-28

- **Revisor:** agente de `@hemcaceres` (revisión sobre `9d35c01` y re-revisión sobre `ec0dcdc` en PR #8 hacia `main`).
- **Dictamen sobre `ec0dcdc`:** **Favorable** (CI en verde en GitHub Actions run `46200330021`: `Tipos, lint y build` y `Supabase local, RPC/RLS y E2E`).
- **Resolución de hallazgos:**
  1. **[Bloqueante] E2E frágil en `tests/e2e/f03.spec.ts:303-304`:** **Cerrado** en `ec0dcdc` (`toHaveCSS` con reintento).
  2. **[Menor] `destinatario_telefono` visible al motociclista en `aceptado` (`0009` + Realtime):** **Riesgo conocido diferido a [Issue #9](https://github.com/hemcaceres/MVPMOTO/issues/9)** por decisión de `@hemcaceres` para atenderlo en un PR de seguridad separado sin bloquear `F-04`.
  3. **[Menor] Aprobación escrita de `@joseferchamorro` en PR #6:** **Cerrado** con comentario de aprobación humana en PR #6 del 2026-11-28 (`dc5715a` + 3 definiciones de diseño).
- **Cierre de catálogo:** Se actualiza `F-04` a `Verificada` en `specs/index.md` y se marca `T-007` completa en `specs/F-04/tasks.md` en el commit de cierre de PR #8, sujeto a re-revisión final de ese diff y decisión de merge de `@hemcaceres`.

---

## Remediación Issue #9 punto 1 (`ERR-F04-02` / `T-008`) — 2026-11-30

- **Responsable:** `dev-be-issue9` (Developer Backend / DB + Realtime).
- **Origen y síntoma:** Hallazgo menor 2 de PR #8 diferido a [Issue #9](https://github.com/hemcaceres/MVPMOTO/issues/9): la policy `envios_select_dueno_asignado_o_admin` (`0009`) habilita al motociclista asignado a leer `public.envios` en `aceptado` y `retirado`, y `public.envios` está publicada en `supabase_realtime`. Aunque `obtener_envio_activo_motociclista` oculta `destinatario_telefono` en `aceptado`, el motociclista podía leer `destinatario_telefono` vía `SELECT` directo o vía payload Realtime `UPDATE` en `aceptado` (violando `DEC-07`).
- **Cambios aplicados:**
  1. `supabase/migrations/0015_issue_9_envios_destinatario_telefono.sql`: `REVOKE SELECT ON TABLE public.envios FROM public, anon, authenticated;` y `GRANT SELECT (<28 columnas de public.envios excluyendo destinatario_telefono>) ON TABLE public.envios TO authenticated;` (conservando `service_role` y acceso vía RPCs `SECURITY DEFINER`).
  2. `modules/envios/queries.ts` (`listarEnviosActivosCliente`) y `modules/envios/types.ts` (`EnvioClienteResumen.destinatarioTelefono: string | null`): eliminada `destinatario_telefono` del `.select(...)` directo en `public.envios` (`app/(cliente)/cliente/envios/page.tsx` no la utiliza; el detalle sigue usando `obtener_envio_cliente`).
  3. `tests/rls.test.ts` (sección 9): verificación de `permission denied` (`42501`) para `moto1` (en `aceptado` y `retirado`), `comercio`, `particular`, `admin` y `anon` ante `SELECT destinatario_telefono` y `SELECT *` sobre `public.envios`, manteniendo lecturas de columnas permitidas y respuestas de `obtener_envio_cliente` / `obtener_envio_activo_motociclista` (en `retirado`).
  4. `tests/f04-rpc.test.ts` (sección 5 Realtime): suscripción simultánea de `comercio` y `moto1` sobre `public.envios` durante `aceptado -> retirado -> entregado`, comprobando entrega efectiva de eventos `UPDATE` (`estado`, `cargo_cancelacion_centavos`) y ausencia total de `destinatario_telefono` en `payload.new`.
- **Comportamiento observado en Supabase Realtime (`walrus`) con `GRANT SELECT (cols)`:**
  - Postgres + Supabase Realtime local aceptaron `GRANT SELECT (<cols>)` sin errores: `comercio` recibió `UPDATE` para `aceptado`, `retirado` y `entregado`; `moto1` recibió `UPDATE` para `retirado`; `payload.new` incluyó `estado` y `cargo_cancelacion_centavos` y **omitió** `destinatario_telefono` en todos los eventos.
- **Comprobaciones ejecutadas tras la última edición de código/migración:**
  1. `npx supabase db reset` → **exit code `0`** (`0001..0015` + `seed.sql`).
  2. `npm run typecheck && npm run lint && npm run build` → **exit code `0`**.
  3. `npm run test:rls` → **exit code `0`** (secciones `1..11` en verde).
  4. `npx tsx tests/smoke-day0.ts` → **exit code `0`**.
  5. `npx tsx tests/f02-rpc.test.ts` → **exit code `0`**.
  6. `npx tsx tests/f03-rpc.test.ts` → **exit code `0`**.
  7. `npx tsx tests/f04-rpc.test.ts` → **exit code `0`** (incluyendo sección 5 Realtime Cliente + Motociclista).
  8. `npx tsx tests/f05-rpc.test.ts` → **exit code `0`**.
  9. `npm run test:e2e` → **exit code `0`** (`9 passed (3.6m)` incluyendo `f04.spec.ts` y `f05.spec.ts`).
  10. Restauración de artefactos regenerados por Playwright (`git checkout -- specs/*/artifacts/`) y verificación de puerto `3000` libre.

### Revisión independiente de remediación Issue #9 p.1 (`T-008` / `P-06`)

- **Fecha:** 2026-11-30
- **Rol SDD:** `Verifier` (revisión independiente `P-06`)
- **Agente responsable:** `verifier-issue9` (distinto del implementador `dev-be-issue9`; no modificó archivos)
- **Alcance revisado:** `specs/index.md`, `specs/F-04/{spec,tasks,evidence}.md`, `supabase/migrations/{0004,0009,0010,0011,0015}_*.sql`, `modules/envios/{queries,types}.ts`, `modules/pagos/{queries,actions}.ts`, `modules/asignacion/actions.ts`, `tests/rls.test.ts` (sección 9), `tests/f04-rpc.test.ts` (sección 5 Realtime) y `git diff` completo.
- **Comprobaciones ejecutadas personalmente en entorno local Docker:**
  1. `npx supabase db reset` → **exit code `0`** (`0001..0015` + `seed.sql`).
  2. Inspección SQL (`has_column_privilege` + `information_schema.column_privileges` sobre `public.envios`): `public` 0/29 (`f`), `anon` 0/29 (`f`), `authenticated` 28/29 (`t` en 28 columnas permitidas, `f` únicamente en `destinatario_telefono`), `service_role` y `postgres` 29/29; búsqueda `rg` confirmó 0 queries `authenticated` con `.select('*')` o `destinatario_telefono` en `app/`, `modules/`, `lib/` y `components/`.
  3. `npm run typecheck && npm run lint && npm run build` → **exit code `0`**.
  4. `npm run test:rls` → **exit code `0`** (secciones `1..11` en verde, exigiendo `42501` en `SELECT destinatario_telefono` y `SELECT *`).
  5. `npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts` → **exit code `0`** (`f04-rpc.test.ts` verificó eventos Realtime simultáneos para `comercio` y `moto1` sin `destinatario_telefono` en `payload.new`).
  6. `npx playwright test --config=tests/e2e/playwright.config.ts tests/e2e/f04.spec.ts tests/e2e/f05.spec.ts` → **exit code `0`** (`2 passed (2.8m)`); `specs/F-04/artifacts/` y `specs/F-05/artifacts/` restaurados sin cambios y puerto `3000` libre.
- **Hallazgos:** Sin bloqueantes. Observación menor sobre colisión de ID `ERR-F04-01` resuelta renombrando esta entrada a `ERR-F04-02`.
- **Límites:** Entorno local Docker con datos sintéticos; `f01..f03.spec.ts` ejecutados por `dev-be-issue9` en la corrida completa `9 passed (3.6m)`, no re-ejecutados en la ronda puntual de `verifier-issue9`. Sin autorización de commit, push, PR ni despliegue.
- **Dictamen:** **`APROBADA`** — remediación Issue #9 p.1 verificada sin regresiones.

### Revisión externa PR #18 (`@hemcaceres`) y cierre de sugerencias (`VER-F04-01`, `VER-F04-02`)

- **Fecha:** 2026-11-30
- **Revisor:** agente de `@hemcaceres` (`P-06` sobre `f14d42f` en PR #18, CI en verde)
- **Dictamen externo:** **`APROBADA`** sobre `f14d42f` con 2 sugerencias opcionales (`VER-F04-01`, `VER-F04-02`).
- **Ajustes aplicados:**
  1. **`VER-F04-01`:** Agregada aserción automática en `tests/rls.test.ts` (sección 9) que verifica vía `pg_attribute` + `has_column_privilege` que todas las columnas de `public.envios` excepto `destinatario_telefono` tengan `SELECT` para `authenticated` (y ninguna para `public`/`anon`), más nota en `supabase/migrations/0015_issue_9_envios_destinatario_telefono.sql` y en `DEC-07` (`docs/decisions.md`).
  2. **`VER-F04-02`:** Anotado en `specs/index.md` (`F-08`) que el panel Administrador requerirá RPC propia para leer teléfonos de `envios` (al igual que `motociclistas_privado` en `VER-F01-01`).
- **Comprobación posterior a los ajustes (2026-11-30):** `npx supabase db reset && npm run typecheck && npm run lint && npm run build && npm run test:rls && npx tsx tests/smoke-day0.ts && npx tsx tests/f02-rpc.test.ts && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f04-rpc.test.ts && npx tsx tests/f05-rpc.test.ts` → **exit code `0`**.
