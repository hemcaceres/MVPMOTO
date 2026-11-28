# F-04 — Seguimiento en tiempo real, retiro en Origen, entrega con PIN, llamada `tel:` y `No entregado`

## Origen y necesidad

- **Antecedentes:** `UJ-1`, `UJ-2`, `UJ-3`, `FR-8`, `FR-9`, `FR-18` y §3.1 de [prd.md](../../docs/03-prd/prd.md); `AD-1`, `AD-6`, `AD-8`, `AD-9` y `AD-10` de [ARCHITECTURE-SPINE.md](../../docs/04-arquitectura/ARCHITECTURE-SPINE.md); [DESIGN.md](../../docs/05-ux/DESIGN.md) y [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md); decisiones [DEC-02](../../docs/decisions.md), [DEC-05](../../docs/decisions.md), [DEC-07](../../docs/decisions.md), [DEC-08](../../docs/decisions.md), [DEC-09](../../docs/decisions.md), [DEC-11](../../docs/decisions.md) y [DEC-13](../../docs/decisions.md).
- **Actores y necesidad:** Una vez aceptado un Envío en `F-03`, el Cliente (Comercio o Particular) necesita seguir en vivo (`≤ 15 s`) la ubicación del Motociclista y los cambios de estado en `/cliente/envios/[id]`, ver su PIN de entrega y poder llamar (`tel:`) mientras el envío está en curso. Del otro lado, el Motociclista necesita reemplazar la vista puente de `F-03` en `/motociclista` por el flujo operativo completo: retirar el paquete en Origen, llamar (`tel:`), validar el PIN de 4 dígitos para entregar o marcar `No entregado` cuando no sea posible entregar.

## Alcance y exclusiones

- **Incluye:**
  1. **Seguimiento en vivo en `/cliente/envios/[id]` (`FR-8`, `AD-6`, `DEC-07`):**
     - Convertir la vista de detalle del Envío en seguimiento reactivo en tiempo real mediante suscripción Supabase Realtime Postgres Changes sobre `public.envios` (`id=eq.<envio_id>`) y `public.ubicaciones` (`motociclista_id=eq.<moto_id>` únicamente en estados `aceptado` y `retirado`), combinada con respaldo periódico (`≤ 15 s`), re-sincronización al volver a primer plano (`visibilitychange`) y franja `"Sin conexión. Reintentando…"` si se pierde conectividad.
     - Actualizar la ubicación del marcador de la moto (`#B3401F`) en `components/mapa-envio.tsx` mediante `setLatLng` sin re-encuadrar la vista en cada heartbeat de 12 s; ocultar el marcador y desuscribir `ubicaciones` apenas el envío alcanza un estado final (`entregado` o `no_entregado`).
     - Completar los estados de la hoja inferior con anuncios accesibles (`aria-live="polite"`):
       - `aceptado`: `"<Nombre> va para el origen"`, botón `Llamar a <Nombre>` (`tel:`, `≥ 48 px`) y PIN visible (`pin` 40px mono).
       - `retirado`: `"<Nombre> va para el destino"`, botón `Llamar a <Nombre>` (`tel:`, `≥ 48 px`) y PIN visible.
       - `entregado`: ilustración del coatí festejando, `"Entregado a las HH:MM"` (hora `America/Argentina/Buenos_Aires`), botón `"Listo"`, reloj `TiempoTranscurrido` detenido, PIN oculto y sin botón `tel:` ni marcador de moto.
       - `no_entregado`: `"No se pudo entregar. <Nombre> vuelve con el paquete."`, botón `"Listo"`, reloj detenido, PIN oculto y sin botón `tel:` ni marcador de moto.
  2. **Privacidad y aislamiento RLS/RPC (`DEC-07`, `AD-8`):**
     - Publicar `public.envios` y `public.ubicaciones` en `supabase_realtime` (`REPLICA IDENTITY DEFAULT`).
     - Política RLS en `public.ubicaciones`: permitir `SELECT` al Cliente dueño únicamente mientras tenga un Envío con ese `motociclista_id` en `estado IN ('aceptado', 'retirado')`.
     - Restringir `envios_select_dueno_asignado_o_admin` para que el `motociclista_id` lea filas de `public.envios` únicamente en `estado IN ('aceptado', 'retirado')` (evitando acceso posterior a `destinatario_telefono` tras finalizar el envío).
     - Mantener `public.perfiles` cerrado (`propio o admin`) y `public.envio_pines` accesible en lectura únicamente al Cliente dueño (nunca al Motociclista).
     - Exponer teléfonos de contacto (`tel:`) exclusivamente mediante RPCs `security definer` mientras `estado IN ('aceptado', 'retirado')` (`NULL` antes de aceptar y tras estado final), tolerando teléfonos `NULL` en perfiles sin teléfono cargado y sanitizando `href="tel:..."`.
     - Endurecer todas las RPCs nuevas con `REVOKE ALL ... FROM public, anon; GRANT EXECUTE ... TO authenticated;` (`0008`).
  3. **Flujo operativo del Motociclista en `/motociclista` (`FR-9`, `FR-18`, `AD-1`, `AD-8`):**
     - Reemplazar la vista puente temporal de `F-03` (eliminando el texto puente y el enlace temporal `Cuenta / Salir`; las pestañas inferiores siguen ocultas mientras haya un Envío activo o pantalla de cierre pendiente de `"Listo"`).
     - Mantener el heartbeat de ubicación cada `~12 s` durante `aceptado` y `retirado`, junto con el aviso `"Dejá la app abierta mientras repartís."` (corrigiendo el chequeo defensivo `FOUND` en `reportar_ubicacion_motociclista`).
     - **Paso `aceptado` (Origen):** resumen de Origen, Cliente, paquete, ganancia (`price`) e insignia ocre `"Plus +$X"` si `recargo > 0`; botón principal **`Retiré el paquete`** (`≥ 64 px`) con **confirmación en 2 toques** (`"¿Confirmás el retiro?"`, sin gestos de deslizar); botón **`Llamar al cliente`** (`tel:`, `≥ 56 px`, deshabilitado con `"Sin teléfono cargado"` si falta teléfono).
     - **Paso `retirado` (Destino):** dirección de Destino, Destinatario, paquete, **campo PIN de 4 dígitos** (`inputMode="numeric"`), botón principal **`Entregar`** (`≥ 64 px`, envío directo en 1 toque tras completar los 4 dígitos), botón **`Llamar al cliente`** (`tel:`, `≥ 56 px`, deshabilitado con `"Sin teléfono cargado"` si falta teléfono), botón secundario **`Llamar a <Destinatario>`** (`tel:` usando `destinatario_telefono`, `≥ 56 px`, visible solo en `retirado` y oculto al finalizar por `DEC-07`), y botón **`No pude entregar`** (`≥ 56 px`, confirmación en 2 toques / diálogo único).
     - **Validación de PIN y `PIN_BLOQUEADO` (`AD-8`, `DEC-08`):** RPC `entregar_envio(p_envio_id, p_pin)` verificando formato `^[0-9]{4}$` (sin quemar intento ante formato inválido) y comparando contra `envio_pines.pin_hash` con `extensions.crypt`. Ante PIN incorrecto, incrementa `intentos_fallidos` en `envio_pines` y retorna JSON controlado (con `COMMIT`, nunca `RAISE EXCEPTION` que revierta el contador) indicando `"PIN incorrecto. Te quedan N intentos."` (`"Te queda 1 intento."`) en carmín `#A1122B` + ícono. Al alcanzar `config.max_intentos_pin` (`5`), persiste estado bloqueado: devuelve `PIN_BLOQUEADO`, deshabilita el campo PIN y `Entregar`, muestra `"Llamá al cliente o marcá 'No pude entregar'."` y rechaza incluso un PIN correcto posterior.
     - **Cierre `entregado`:** pantalla de festejo con insignia verde selva `"Entregado"`, coatí festejando, `"Entregado a las HH:MM"` (hora Buenos Aires), ganancia `+$X` (`price`, con detalle de Plus si aplica) y botón **`Listo`** (`≥ 64 px`) que restaura las pestañas inferiores y vuelve a Inicio.
     - **Cierre `no_entregado`:** RPC `no_entregar_envio(p_envio_id, p_motivo default null)` con transición inmediata `retirado -> no_entregado` (`finalizado_en = now()`, evento en `envio_eventos`, liberando `uq_envios_motociclista_activo`) **conservando el valor previo de `disponible`** en `motociclistas`. En `/motociclista`, muestra pantalla `"No entregado"` guiando de vuelta al Origen (dirección + mapa) y botón **`Listo`** (`≥ 64 px`), ocultando la recepción visual de nuevas ofertas hasta tocar `"Listo"` (cuando vuelve a Inicio y restaura pestañas).

- **Exclusiones explícitas:**
  - Mercado Pago Checkout Pro / webhook para Particulares, expiración automática a `cancelado` a los 10 min, cancelaciones de Cliente o Motociclista (`cancelar_envio_cliente`, `cancelar_envio_motociclista` y botones `"Cancelar"` en Seguimiento o Envío activo) y reembolsos (`F-05`).
  - Outbox `tareas_salientes`, despachador `/api/tareas/despachar`, `suscripciones_push`, Web Push VAPID, `public/sw.js` y sonido/vibración (`F-06`).
  - Libro `movimientos` / `liquidar_envio` (ni en `entregado` ni en `no_entregado`), historial completo `Mis envíos`, comprobante no fiscal, gasto mensual de Comercio y pantalla `Ganancias` (`F-07`).
  - Panel de Administrador (`forzar_estado_admin`, monitoreo de `no_entregado`, edición de `config.max_intentos_pin`) (`F-08`) y despliegue en nube (`F-09`).

## Comportamiento y aceptación

- **AC-001 (Aislamiento RLS, privacidad `DEC-07` y máquina de estados `AD-1`):**
  - *Condición inicial:* Usuarios sintéticos (`comercio1`, `comercio2`, `moto1`, `moto2`, `admin`, anónimo); `E1` de `comercio1` recorriendo `buscando`, `aceptado`, `retirado` y luego estado final (`entregado` o `no_entregado`).
  - *Acción:* Cada rol intenta leer `public.ubicaciones`, `public.envios` (`destinatario_telefono`), `public.perfiles` (teléfono ajeno) y `public.envio_pines`, ejecutar escrituras directas sobre `envios`/`envio_pines`, o invocar `retirar_envio`/`entregar_envio`/`no_entregar_envio` como `anon`, como otro usuario o en estados inválidos (`buscando -> entregado`, `aceptado -> entregado`, etc.).
  - *Resultado esperado:* `comercio1` accede a `ubicaciones` y teléfono de `moto1` **solo** en `aceptado`/`retirado` (nunca en `buscando`, nunca en estados finales y nunca de `moto2`); `moto1` accede a `envios` y teléfonos del envío **solo** en `aceptado`/`retirado` y **nunca** a `envio_pines`; `anon` recibe `permission denied` en las nuevas RPCs; escrituras directas y transiciones inválidas son rechazadas.
  - *Comprobación prevista:* Suite `npm run test:rls` ampliada + `tests/f04-rpc.test.ts` ejecutadas contra Supabase Docker local.

- **AC-002 (Seguimiento en vivo `≤ 15 s` y llamada `tel:` en `/cliente/envios/[id]`):**
  - *Condición inicial:* `comercio1` en `/cliente/envios/[id]` viendo `E1` en `buscando`; `moto1` disponible en `/motociclista`.
  - *Acción:* `moto1` acepta `E1` y actualiza su coordenada en Puerto Iguazú mediante heartbeat sin que `comercio1` recargue la página. Además se simula corte temporal de red en la vista Cliente.
  - *Resultado esperado:* En `≤ 15 s` y sin recarga manual, `/cliente/envios/[id]` pasa a `Aceptado` (`"<Nombre> va para el origen"`), anuncia el cambio (`aria-live`), muestra el marcador `#B3401F` de la moto y refleja la nueva coordenada sin perder el encuadre del usuario, mantiene el PIN visible y habilita `"Llamar a <Nombre>"` (`href="tel:..."`, `≥ 48 px`). Al simular desconexión muestra `"Sin conexión. Reintentando…"`.
  - *Comprobación prevista:* Test de suscripción Realtime en `tests/f04-rpc.test.ts` + E2E Playwright 2 contextos sin `reload` (`390×844` y `1280×800`) + capturas `specs/F-04/artifacts/AC-002-cliente-seguimiento-aceptado-mobile.png` y `specs/F-04/artifacts/AC-002-cliente-seguimiento-desktop.png` más secuencia de coordenadas en `evidence.md`.

- **AC-003 (Retiro en Origen en 2 toques y actualización en vivo a `Retirado`):**
  - *Condición inicial:* `E1` en `aceptado` abierto en `/motociclista` (`moto1`) y `/cliente/envios/[id]` (`comercio1`).
  - *Acción:* `moto1` verifica que no existen texto puente ni pestañas inferiores, comprueba `"Dejá la app abierta mientras repartís."` y `"Llamar al cliente"` (`tel:`, `≥ 56 px`), toca **`Retiré el paquete`** (`≥ 64 px`) y confirma en el 2.º toque (`"¿Confirmás el retiro?"`).
  - *Resultado esperado:* `retirar_envio` actualiza `E1` a `retirado`, fija `retirado_en` y registra el evento en `envio_eventos`; `/motociclista` pasa a vista Destino con campo PIN de 4 casillas, `"Llamar al cliente"` y botón secundario `"Llamar a <Destinatario>"` (`tel:`, `≥ 56 px`); `/cliente/envios/[id]` actualiza en vivo (`≤ 15 s`) a `Retirado` (`"<Nombre> va para el destino"`) con marcador de moto, PIN visible y `tel:`.
  - *Comprobación prevista:* `tests/f04-rpc.test.ts` + E2E Playwright 2 contextos + capturas `specs/F-04/artifacts/AC-003-moto-confirmar-retiro-mobile.png` y `specs/F-04/artifacts/AC-003-cliente-retirado-mobile.png` (`390×844`).

- **AC-004 (Validación de PIN de 4 dígitos, conteo de intentos y `PIN_BLOQUEADO`):**
  - *Condición inicial:* `E1` en `retirado` con `config.max_intentos_pin = 5` y PIN válido desconocido para `moto1`.
  - *Acción:* `moto1` envía un valor de formato no numérico o incompleto (no debe consumir intento), luego envía 5 PINes incorrectos de 4 dígitos, recarga `/motociclista` e intenta finalmente enviar el PIN correcto.
  - *Resultado esperado:* En intentos `1..4`, `intentos_fallidos` incrementa en `envio_pines`, `E1` sigue en `retirado` y la UI muestra en carmín (`#A1122B` + ícono) `"PIN incorrecto. Te quedan N intentos."` (`"Te queda 1 intento."`). Al 5.º fallo, `entregar_envio` retorna `PIN_BLOQUEADO`, persiste tras recargar, deshabilita campo PIN y `Entregar`, muestra `"Llamá al cliente o marcá 'No pude entregar'."` y rechaza incluso el PIN correcto posterior.
  - *Comprobación prevista:* `tests/f04-rpc.test.ts` + E2E Playwright (`390×844`) + capturas `specs/F-04/artifacts/AC-004-pin-incorrecto-mobile.png` y `specs/F-04/artifacts/AC-004-pin-bloqueado-mobile.png`.

- **AC-005 (Entrega exitosa con PIN correcto, cierre y ocultamiento de datos sensibles):**
  - *Condición inicial:* `E2` en `retirado` con PIN válido (`intentos_fallidos < max_intentos_pin`), abierto en `/motociclista` y `/cliente/envios/[id]`.
  - *Acción:* `moto1` ingresa los 4 dígitos correctos, toca **`Entregar`** (`≥ 64 px`) y luego **`Listo`** (`≥ 64 px`).
  - *Resultado esperado:* `entregar_envio` transiciona `E2` a `entregado`, fija `finalizado_en`, registra `envio_eventos` y libera al motociclista en `uq_envios_motociclista_activo` (sin crear registros en `movimientos` de `F-07`). `moto1` ve festejo (`"Entregado"`, coatí, `"Entregado a las HH:MM"` Buenos Aires, ganancia `+$X`, `"Listo"`) y al tocar `"Listo"` vuelve a Inicio con pestañas restauradas. Cliente actualiza en vivo a `"Entregado a las HH:MM"` con coatí y `"Listo"`, con reloj detenido, sin marcador de moto, sin PIN y sin botón `tel:`.
  - *Comprobación prevista:* `tests/f04-rpc.test.ts` + E2E Playwright 2 contextos (`390×844` y `1280×800`) + capturas `specs/F-04/artifacts/AC-005-moto-entregado-mobile.png`, `specs/F-04/artifacts/AC-005-cliente-entregado-mobile.png` y `specs/F-04/artifacts/AC-005-moto-entregado-desktop.png`.

- **AC-006 (Flujo `"No pude entregar"`, guía de vuelta al Origen y cierre `no_entregado`):**
  - *Condición inicial:* `E3` en `retirado` (incluyendo escenario posterior a `PIN_BLOQUEADO`), abierto en `/motociclista` y `/cliente/envios/[id]`.
  - *Acción:* `moto1` toca **`No pude entregar`** (`≥ 56 px`), confirma en el 2.º toque y luego toca **`Listo`** (`≥ 64 px`).
  - *Resultado esperado:* `no_entregar_envio` transiciona `E3` a `no_entregado`, fija `finalizado_en`, registra `envio_eventos`, libera `uq_envios_motociclista_activo` y conserva el estado previo de `disponible` (sin crear `movimientos` de `F-07`). `moto1` ve pantalla `"No entregado"` guiando de vuelta al Origen (dirección + mapa, sin ofertas superpuestas) y al tocar `"Listo"` vuelve a Inicio con pestañas restauradas. Cliente actualiza en vivo a `No entregado` (`"No se pudo entregar. <Nombre> vuelve con el paquete."`), sin marcador de moto, sin PIN y sin `tel:`.
  - *Comprobación prevista:* `tests/f04-rpc.test.ts` + E2E Playwright 2 contextos (`390×844`) + capturas `specs/F-04/artifacts/AC-006-moto-no-entregado-mobile.png` y `specs/F-04/artifacts/AC-006-cliente-no-entregado-mobile.png`.

- **AC-007 (Accesibilidad, responsive `≤ 480 px` en escritorio y no-regresión `F-01..F-03`):**
  - *Condición inicial:* Vistas de `F-04` en móvil (`390×844`) y escritorio (`1280×800`).
  - *Acción:* Verificar alturas táctiles (`≥ 48 px` en Cliente, `≥ 56 px` / `≥ 64 px` en Motociclista), columna centrada `≤ 480 px` en escritorio, textos en español rioplatense con voseo sin códigos técnicos visibles, soporte `prefers-reduced-motion`, y ejecución completa de `typecheck`, `lint`, `build`, `smoke-day0`, `f02-rpc`, `f03-rpc`, `f04-rpc`, `test:rls` y `test:e2e`.
  - *Resultado esperado:* Todas las aserciones visuales/accesibles y suites en verde sin regresiones.
  - *Comprobación prevista:* Aserciones Playwright + capturas `AC-002..AC-006` + registro completo en `specs/F-04/evidence.md`.

## Diseño y dependencias

- **Decisiones vinculadas:** `DEC-02`, `DEC-05`, `DEC-07`, `DEC-08`, `DEC-09`, `DEC-11`, `DEC-12`, `DEC-13`. No requiere crear un nuevo ADR en `docs/decisions.md`.
- **Esquema DB:**
  - `supabase/migrations/0009_seguimiento_realtime_y_rls.sql`: incorporación idempotente de `public.envios` y `public.ubicaciones` a `supabase_realtime`; policy `ubicaciones_select_cliente_envio_activo`; restricción de `envios_select_dueno_asignado_o_admin` para `motociclista_id` a `estado IN ('aceptado', 'retirado')`.
  - `supabase/migrations/0010_entrega_y_seguimiento_rpcs.sql`: RPCs `retirar_envio`, `entregar_envio`, `no_entregar_envio`, `obtener_seguimiento_vivo_cliente`, actualización de `obtener_envio_cliente` y `obtener_envio_activo_motociclista`, corrección menor de `FOUND` en `reportar_ubicacion_motociclista`, y `REVOKE/GRANT` explícitos siguiendo `0008`.
- **Módulos, UI y CI:**
  - `modules/envios/{types,errors,queries,actions}.ts`, `modules/asignacion/{types,errors,queries}.ts` (sin imports cruzados entre módulos).
  - `components/mapa-envio.tsx` (`setLatLng` sin re-zoom en heartbeat), `app/(cliente)/cliente/envios/[id]/...` (seguimiento vivo), `app/(motociclista)/motociclista/...` (vista operativa de Envío activo y cierres).
  - Incorporar `tests/f04-rpc.test.ts` en `.github/workflows/pr-checks.yml` y `docs/project.md` dentro del mismo PR de implementación (`DEC-12` / `DEC-13`).

## Definiciones de diseño acordadas (2026-11-28 — Fernando en conversación)

1. **Botón `tel:` de Destinatario en `retirado` (Opción B):** en `aceptado` se muestra `"Llamar al cliente"`; en `retirado` se mantiene `"Llamar al cliente"` y se agrega un botón secundario `"Llamar a <Destinatario>"` (`destinatario_telefono`), ocultando ambos en estados finales (`DEC-07`).
2. **Disponibilidad al marcar `"No pude entregar"` (Opción B):** al confirmar `no_entregado`, el flag `disponible` se conserva sin cambios y la interfaz oculta nuevas ofertas mientras el motociclista está en la pantalla `"No entregado"` de retorno al Origen hasta que toque `"Listo"`.
3. **Confirmación de acciones del Motociclista:** confirmación en 2 toques (`"¿Confirmás…?"`) para `"Retiré el paquete"` y `"No pude entregar"`, y envío directo en 1 toque para `"Entregar"` tras completar los 4 dígitos del PIN.

## Aprobación del contrato

- **Estado:** Especificada — pendiente de aprobación humana en PR de spec (`DEC-13`: Fernando y `@hemcaceres`) antes de crear la rama `feat/f-04-seguimiento-retiro-entrega` o modificar código de producto.
- **Responsable de implementación previsto:** `ferchamorro` (`@joseferchamorro`).
- **Ramas previstas (`DEC-13`):**
  - PR de spec: `spec/f-04-seguimiento-retiro-entrega` -> `main`
  - PR de implementación (luego de aprobar y mergear la spec): `feat/f-04-seguimiento-retiro-entrega` -> `main`
