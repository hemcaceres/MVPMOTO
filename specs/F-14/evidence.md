# F-14 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-14`. El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Relevó `REV-F10-O05`..`O07`: el número de comprobante se calcula en `obtener_comprobante_envio` (`0020`) y su versión de Admin (`0022`) con `'MM-' \|\| 8 caracteres del id` y no se guarda; `/motociclista` usa `Date.now()`, `navigator.onLine` y la hora actual en el primer dibujo; no existe `favicon.ico`. Redactó [spec.md](spec.md) (`AC-001`..`AC-004`) y [tasks.md](tasks.md) (`T-001`..`T-006`). Sin código, migración ni despliegue. |
| 2026-12-14 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` eligió el prefijo `ME-` hasta que la app sea multi ciudad; el código de ciudad en el número queda para `F-12` (acordado con su hilo). Registrado en «Preguntas resueltas» 1. |
| 2026-12-14 | Aprobación | Owner | `@hemcaceres` | Aprobó el contrato en conversación y pidió a su agente mergear el PR #50 de spec. Sin implementación ni despliegue. |
| 2026-12-14 | Implementación (`P-03`) | Leader / Developer | Agente de `@hemcaceres` (Claude Code) | Implementó `T-001`..`T-003` (ver abajo). Autocontrol, no revisión independiente. Sin despliegue ni cambios en Supabase remoto. |

## Implementación `T-001`..`T-003` (2026-12-14)

Entorno: Supabase local (CLI 3.4.0, migraciones `0001`..`0030`), build de producción de Next.js y Playwright con Chromium, con las variables de CI (`stub` para ORS, Mercado Pago y Web Push).

- **`T-001` (AC-001):** `supabase/migrations/0030_prefijo_comprobante.sql` reemplaza `obtener_comprobante_envio` con su texto vigente de `0022` y un único cambio (`'MM-'` → `'ME-'`; `diff` de una línea). Sólo existe esa función: `0022` redefinió la de `0020` y el panel de Admin no muestra el número (aclarado en la spec). Antes de aplicar se comprobó que la versión remota coincide con `0022` (mismo cuerpo salvo saltos de línea `CRLF`). `tests/f07-liquidacion.test.ts` agrega la aserción `numero_comprobante = 'ME-' + 8 primeros caracteres del id` → «OK: Todas las aserciones … pasaron».
- **`T-002` (AC-002):**
  - Reproducción: con el build de producción, las suites E2E de `F-03` y `F-04` lanzan `Minified React error #418` en `/motociclista` (6 veces) y en `/cliente/envios/<id>` (2 veces). En modo desarrollo el detalle muestra que el servidor dibujaba la franja «Sin conexión. Reintentando…» y el navegador no.
  - Causa: `useState(typeof navigator !== 'undefined' ? !navigator.onLine : false)`. Node 22 define `navigator` pero no `onLine`, así que en el servidor daba `true`. El mismo código estaba en el seguimiento en vivo del Cliente.
  - Cambio: `lib/conexion/use-navegador-sin-conexion.ts` (`useSyncExternalStore`, `false` en el servidor y al hidratar) en `motociclista-home-client.tsx` y `seguimiento-vivo-client.tsx`; los errores de red siguen marcando «sin conexión» como antes.
  - Prueba: `tests/e2e/hidratacion.ts` junta errores de hidratación y las suites E2E de `F-03` (2 casos) y `F-04` (1 caso) exigen cero. Sin el cambio: 3 fallan con «errores de hidratación de React». Con el cambio: 3 pasan (1,6 min).
- **`T-003` (AC-003):** `app/favicon.ico` (16, 32 y 48 px, PNG dentro de ICO) generado del `public/icon.svg`. `next start` local: `GET /favicon.ico` → `200`, `content-type: image/x-icon`.

## Merge, migración remota y despliegue (`T-004`, `T-005`), 2026-12-14

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Publicación | Leader / Developer | Agente de `@hemcaceres` (Claude Code) | Con la confirmación de `@hemcaceres` en conversación («sí, mergeá el 53»): mergeó el PR #53 (`beb936b`), aplicó `0030` en Supabase remoto y guió el despliegue. `@hemcaceres` lanzó la implementación 7 en Amplify. |

- **`T-004` (AC-004):** CI `pr-checks` en verde sobre `90bac1e` (PR #53): «Tipos, lint y build» y «Supabase local, RPC/RLS y E2E» en `success`.
- **Migración remota (AC-001):** antes de aplicar, el cuerpo de `obtener_comprobante_envio` en Supabase `us-east-2` coincidía con `0022` (mismo `md5` sin `CR`). Se aplicó `0030_prefijo_comprobante` con el conector de Supabase. Consulta como el cliente del último Envío entregado (transacción con `rollback`): antes `MM-694091DC`, después `ME-694091DC`, `ok = true`.
- **Despliegue:** implementación 7 de `main` en Amplify, «Implementación realizada» (compilación de 2 min 30 s), 2026-12-14 09:19 (hora de Buenos Aires).
- **AC-001 en producción:** comprobante del Cliente en `app.motoenvios.com.ar` con «Comprobante N.º ME-694091DC»: [ac001-comprobante-produccion.png](artifacts/ac001-comprobante-produccion.png), recortada por el agente para dejar sólo el encabezado, sin datos personales. Teléfono de `@hemcaceres`, 720×1640.
- **AC-003 en producción:** `https://app.motoenvios.com.ar/favicon.ico` muestra el coatí: [ac003-favicon-produccion.png](artifacts/ac003-favicon-produccion.png) (Chrome de escritorio de `@hemcaceres`, recortada para quitar la barra de marcadores).
- **AC-002 en producción:** pendiente. Requiere abrir `/motociclista` con una cuenta de Motociclista en Chrome con la consola abierta; queda para la revisión independiente `T-006`. Localmente quedó comprobado con el build de producción (ver arriba).

## Revisión independiente `P-06` (`T-006`), 2026-12-14

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Verificación (`P-06`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar de forma independiente F-14»), que no implementó `F-14` | Contrastó contrato, diff del PR #53, pruebas, función remota y evidencia del PR #55; comprobó AC-002 en producción en el Chrome de `@hemcaceres` (Claude in Chrome, con su permiso). Dictamen: **Aprobado con observaciones**. Sin cambios de código. |

**Dictamen: Aprobado con observaciones.** Ningún hallazgo impide aceptar; las observaciones no exigen correcciones dentro de `F-14`.

### Qué se revisó

- **Contrato y alcance:** [spec.md](spec.md) aprobada (PR #50). El diff del PR #53 (`beb936b`) toca sólo lo previsto: `0030`, `lib/conexion/use-navegador-sin-conexion.ts`, los dos componentes con `navigator.onLine`, `app/favicon.ico`, pruebas y documentación. La extensión al seguimiento del Cliente está declarada en la spec («Aclaración de implementación»).
- **AC-001 (prefijo `ME-`):**
  - `0030` es copia exacta de la función de `0022` salvo una línea (`'MM-'` → `'ME-'`); mismos `security definer`, `search_path`, `revoke`/`grant`. Comprobado con `diff` del cuerpo extraído de ambas migraciones.
  - Supabase remoto (`xjeuzcxmiehfipkewmnu`, consulta de sólo lectura a `pg_proc`): el cuerpo vigente de `obtener_comprobante_envio` tiene `md5` `54c248c3…96f1`, idéntico al de `0030` sin `CR`; contiene `'ME-'` y no `'MM-'`; `prosecdef = true`, `search_path=public, extensions`.
  - Prueba técnica en `tests/f07-liquidacion.test.ts` y captura de producción del PR #55: suficientes.
- **AC-002 (sin error de hidratación):**
  - Causa y corrección: `useSyncExternalStore` con `getServerSnapshot = false` hace que servidor e hidratación coincidan y lee `navigator.onLine` sólo después; los errores de red siguen sumándose con `sinConexionRed`. Correcto y sin cambio visible.
  - Prueba de regresión: `tests/e2e/hidratacion.ts` escucha `pageerror` con `#418/#419/#423/#425` y «Hydration failed»; `F-03` (2 casos) y `F-04` (1 caso, incluye `/cliente/envios/<id>` y Envío activo del Motociclista) la exigen en cero. CI verde sobre `90bac1e` ([run](https://github.com/hemcaceres/MVPMOTO/actions/runs/49204216276)).
  - **Producción** (2026-12-14 ≈13:15 UTC, implementación 7, Chrome de escritorio de `@hemcaceres` en Windows, cuenta de Motociclista de prueba, ventana con el diseño móvil de 480 px): control previo de que el lector de consola capta errores (`console.error` y una excepción no capturada inyectados a propósito: ambos registrados). Luego, con la consola limpia, carga completa de `/motociclista`:
    - Estado «Disponible», buscando ofertas, sin ofertas: **0 mensajes de consola**, sin «Minified React error #418». `navigator.onLine = true` y sin franja «Sin conexión». Captura: [ac002-disponible-produccion.png](artifacts/ac002-disponible-produccion.png).
    - Estado «No disponible» (apagado con el interruptor y recargado): **0 mensajes de consola**. Captura: [ac002-no-disponible-produccion.png](artifacts/ac002-no-disponible-produccion.png).
    - El nombre del Motociclista se tapó en las capturas.
- **AC-003 (favicon):** `app/favicon.ico` presente; captura de producción del PR #55. Durante las cargas de AC-002 la consola no registró `404` de `favicon.ico`.
- **AC-004 (regresiones):** CI `pr-checks` en verde («Tipos, lint y build» y «Supabase local, RPC/RLS y E2E»), sin pruebas relajadas.

### Observaciones (no bloquean)

- **REV-F14-O01 — Estado «Envío activo» y seguimiento del Cliente no vistos en producción.** AC-002 pide tres estados; en producción se vieron dos (no había Envío activo y crear uno exige un pedido y pago de prueba). Ambos casos, más `/cliente/envios/<id>`, los cubre la E2E de `F-04` en CI con el build de producción. Se acepta esa cobertura; no se pide otra prueba manual.
- **REV-F14-O02 — Quedan valores de reloj en el primer dibujo.** `motociclista-home-client.tsx` calcula `ahoraMs` con `Date.now()` al crear el estado (decide «suspendido temporal»), y `tiempo-transcurrido.tsx` del seguimiento del Cliente calcula «Hace N min» en el render. Sólo darían `#418` si la suspensión vence o cambia el minuto entre el dibujo del servidor y la hidratación (o con relojes desfasados): poco probable y no observado. Si vuelve a aparecer un `#418` esporádico, aplicar el mismo patrón (valor estable y cálculo en un efecto) como `ERR-…`.
- **REV-F14-O03 — Capturas de AC-002 con otro formato.** La spec preveía `ac002-*-390.png` (390×844); las capturas son de escritorio con el diseño móvil (480 px). No cambia lo comprobado (la consola).
- **Nota operativa:** el Motociclista de prueba quedó «No disponible»: al intentar volver a «Disponible», el permiso de ubicación de ese Chrome está denegado. No se cambió ninguna configuración del navegador.
