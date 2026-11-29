# F-05 — Pago del Particular (Mercado Pago Checkout Pro), expiración 10 min, cancelaciones y cola de reembolsos

## Origen y necesidad

- **Antecedentes:** `UJ-1`, `UJ-2`, `UJ-3`, `FR-5`, `FR-10`, `FR-11`, `FR-12` y §3.1 de [prd.md](../../docs/03-prd/prd.md); [addendum.md](../../docs/03-prd/addendum.md); `AD-1`, `AD-3`, `AD-4`, `AD-5`, `AD-7`, `AD-8`, `AD-10`, `AD-11` de [ARCHITECTURE-SPINE.md](../../docs/04-arquitectura/ARCHITECTURE-SPINE.md); [DESIGN.md](../../docs/05-ux/DESIGN.md) y [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md); decisiones [DEC-02](../../docs/decisions.md), [DEC-06](../../docs/decisions.md), [DEC-07](../../docs/decisions.md), [DEC-08](../../docs/decisions.md), [DEC-09](../../docs/decisions.md), [DEC-11](../../docs/decisions.md), [DEC-12](../../docs/decisions.md) y [DEC-13](../../docs/decisions.md).
- **Actores y necesidad:** El **Particular** necesita pagar su Envío con Mercado Pago Checkout Pro (modo local `stub` / sandbox) para que ingrese en `buscando` únicamente tras la confirmación por webhook HMAC verificado; tanto **Comercios** como **Particulares** necesitan que un Envío sin oferta expire automáticamente a los `10 min` y poder cancelar en `buscando` (gratis) o `aceptado` (con Cargo de cancelación); y el **Motociclista** necesita poder cancelar un Envío en `aceptado` devolviéndolo a `buscando` (reiniciando su ventana de `10 min` y sin re-ofrecérselo), aplicando suspensión automática de `24 h` al acumular `3` cancelaciones en `7 días`.

## Alcance y exclusiones

- **Incluye:**
  1. **Pago del Particular con Mercado Pago Checkout Pro (`FR-5`, `AD-3`, `AD-5`, `DEC-06`, `DEC-09 #1`):**
     - Habilitar `crear_envio` para rol `particular`: el Envío nace en `estado = 'pendiente_pago'` (oculto en `/cliente/envios`, en `listarEnviosActivosCliente` y en `obtener_destinos_recientes_cliente`; sin PIN en `envio_pines` ni ofertas), con todos los montos (`precio_centavos`, `recargo_centavos`, `comision_centavos`, `ganancia_motociclista_centavos`, `cargo_cancelacion_centavos`) congelados en servidor. Además, `crear_envio` revalida `comision_centavos`, `ganancia_motociclista_centavos` y `cargo_cancelacion_centavos` contra `calcular_precio` (`PRECIO_CAMBIO`).
     - Adaptador servidor `integrations/mercadopago` (`mercadopago` 3.6.2, `MP_MODE=stub|live`, por defecto `stub` en local/CI; cero secretos en cliente) y `modules/pagos`. Al tocar `"Pagar y pedir moto"` en `ClientePedidoFlow` (retirando el aviso puente de `F-02`), el servidor crea el Envío en `pendiente_pago` y la preferencia Checkout Pro leyendo `precio_centavos` exclusivamente desde DB (`currency_id = 'ARS'`, `external_reference = envio_id`).
     - En `MP_MODE=stub`, ruta local `/pago/sandbox-local` (devuelve `404` si `MP_MODE !== 'stub'`) que muestra el monto congelado en DB y permite simular pago aprobado o rechazado enviando un `POST /api/mercadopago` firmado con HMAC-SHA256 real antes de redirigir a `/cliente/envios/[id]?pago=retorno`.
     - El retorno del navegador (`/cliente/envios/[id]?pago=retorno`) **nunca confirma el pago** (`AD-5`): muestra `"Estamos confirmando tu pago…"` y escucha Realtime/polling mientras `estado = 'pendiente_pago'`. Durante `pendiente_pago` (antes de que venza o se confirme), la vista permite `"Reintentar pago"` (si el pago fue rechazado o volvió sin pagar) y `"Cancelar"`.
     - Endpoint `POST /api/mercadopago`: valida cabecera `x-signature` (`ts=...,v1=...`) + `x-request-id` + `data.id` con HMAC-SHA256 en tiempo constante (`crypto.timingSafeEqual`) y ventana anti-replay de `ts`; consulta autoritativamente el pago vía `integrations/mercadopago`; ejecuta `procesar_pago_mercadopago` con `service_role` e idempotencia por `mp_payment_id`; y responde siempre HTTP `200` tras registrar/encolar (`401` si la firma es inválida o expirada).
     - Al aprobarse sobre un Envío en `pendiente_pago` vigente y con monto exacto (`p_monto_centavos = envios.precio_centavos` y moneda `'ARS'`), `confirmar_envio` transiciona `pendiente_pago -> buscando`, fija `buscando_desde = now()`, genera el PIN de 4 dígitos en `envio_pines`, registra `envio_eventos` y dispara `generar_ofertas(p_envio_id)`.
     - **Pagos tardíos, duplicados o con monto divergente (`AD-5`):** si llega un pago `approved` para un Envío ya expirado/cancelado (`pago_tardio`), ya confirmado por otro `mp_payment_id` (`pago_duplicado`) o con monto distinto al congelado, se registra en `public.pagos` sin confirmar el Envío y se encola un reembolso total en `public.reembolsos (estado = 'pendiente', idempotency_key)`.
  2. **Expiración automática (`FR-10`, `AD-7`, `DEC-08`):**
     - RPC `expirar_envios()` integrada al job `pg_cron` de `1 min` antes de `generar_ofertas(null)`:
       - `buscando` con `buscando_desde < now() - make_interval(mins => config.expiracion_buscando_minutos)` (semilla `10 min`) → `cancelado` (`finalizado_en = now()`, evento en `envio_eventos`, ofertas pendientes pasan a `'expirada'`; si el Envío tiene pago aprobado, encola reembolso total en `public.reembolsos` con `motivo = 'expiracion'`).
       - `pendiente_pago` con `creado_en < now() - make_interval(mins => config.expiracion_pendiente_pago_minutos)` (semilla `30 min`) → `cancelado` (`finalizado_en = now()`, evento en `envio_eventos`, sin reembolso).
     - En `/cliente/envios/[id]`, cuando un Envío expiró en `buscando`: el Particular ve `"No encontramos moto. Te devolvimos la plata."` y el Comercio `"No encontramos moto. No se cobró nada."`, sin PIN, con reloj detenido y botón `"Volver a pedir"` que lleva a `/cliente`.
  3. **Cancelación del Cliente (`FR-11`, `AD-1`, `AD-5`, `EXPERIENCE.md`):**
     - RPC `cancelar_envio_cliente(p_envio_id, p_aceptar_cargo default false, p_motivo default null)`:
       - `pendiente_pago`: transiciona a `cancelado` gratis y sin reembolso.
       - `buscando`: transiciona a `cancelado` gratis, expira ofertas pendientes y, si tiene pago aprobado, encola reembolso total (`motivo = 'cancelacion_buscando'`).
       - `aceptado`: si `p_aceptar_cargo = false`, rechaza con código `REQUIERE_CONFIRMACION_CARGO` informando el `cargo_cancelacion_centavos` congelado (protege race condition si el Envío pasó de `buscando` a `aceptado` mientras el Cliente confirmaba); si `p_aceptar_cargo = true`, transiciona a `cancelado`, conserva `motociclista_id` para imputación posterior en `F-07` (`AD-4`), libera al motociclista en `uq_envios_motociclista_activo` y, para Particular pagado, encola reembolso parcial (`pago.monto_centavos - envios.cargo_cancelacion_centavos`, `motivo = 'cancelacion_aceptado'`).
       - `retirado` o estados finales: rechazada por la RPC; sin botón en la UI.
     - En `/cliente/envios/[id]`: botón `"Cancelar"` (`≥ 48 px`) en `pendiente_pago`, `buscando` (confirmación en 2 toques aclarando que es gratis) y `aceptado` (confirmación en 2 toques informando el monto exacto del Cargo de cancelación antes de confirmar).
     - En `/motociclista`: suscripción Realtime sobre `public.envios` durante Envío activo en `aceptado` para detectar en vivo (`≤ 15 s`) la cancelación del Cliente, liberar la pantalla de Envío activo con aviso claro (indicando el Cargo de cancelación a su favor) y restaurar pestañas/Inicio.
  4. **Cancelación del Motociclista y suspensión 3 en 7 días (`FR-12`, `AD-7`, `DEC-09 #4`, `DEC-11`):**
     - RPC `cancelar_envio_motociclista(p_envio_id, p_motivo default null)` únicamente desde `aceptado` (locks ordenados `motociclistas` -> `envios` para evitar deadlocks con `aceptar_envio`): transiciona `aceptado -> buscando`, limpia `motociclista_id` y `aceptado_en`, reinicia `buscando_desde = now()` (`DEC-09 #4`), conserva el PIN existente (`AD-8`), registra `envio_eventos` (`actor_rol = 'motociclista'`), marca su oferta `'expirada'`, limpia `'tomada_por_otro'` de otros motociclistas (respetando `'pasada'`) y dispara `generar_ofertas(p_envio_id)` (excluyendo al cancelador vía índice parcial `idx_envio_eventos_moto_cancelaciones_recientes`).
     - Conteo de suspensión (`DEC-11`): cuenta eventos `aceptado -> buscando` con `actor_rol = 'motociclista'` del motociclista dentro de `config.ventana_suspension_dias` (`7 días`) y posteriores a `greatest(ultima_suspension_fin, suspendido_hasta)`. Al alcanzar `config.umbral_cancelaciones_suspension` (`3`), fija `suspendido_hasta = ultima_suspension_fin = now() + make_interval(hours => config.duracion_suspension_horas)` (`24 h`) y `disponible = false`.
     - En `EnvioActivoClient` (solo en paso `aceptado`, ausente en `retirado`): botón `"Cancelar"` (`≥ 56 px`) con confirmación en 2 toques avisando que suma al contador de cancelaciones (y renombrando a `"Volver"` el botón de cierre del diálogo de retiro). Si el motociclista queda suspendido, la UI vuelve a `/motociclista` mostrando estado `"Suspendido"` y `"Podés volver a conectarte a las HH:MM."` (hora `America/Argentina/Buenos_Aires`).
  5. **Seguridad, RLS, idempotencia y ajuste de pruebas puente (`DEC-07`, `0008`):**
     - Tablas `public.pagos` y `public.reembolsos` con RLS estricto (`0` políticas de escritura directa desde cliente; `SELECT` restringido al Cliente dueño del envío o Admin) y `REVOKE/GRANT` siguiendo `0008`.
     - Columna `motociclistas.ultima_suspension_fin` protegida contra modificación directa en `trg_proteger_motociclista`.
     - Ajuste de `aceptar_envio` para devolver `ENVIO_EXPIRADO` cuando `estado = 'cancelado'`.
     - Actualización explícita de las aserciones puente de `F-02 AC-006` en [tests/f02-rpc.test.ts](../../tests/f02-rpc.test.ts) y [tests/e2e/f02.spec.ts](../../tests/e2e/f02.spec.ts).

- **Exclusiones explícitas:**
  - Tabla `tareas_salientes`, despachador `/api/tareas/despachar` (`pg_net` ejecutando reembolsos en Mercado Pago), `suscripciones_push`, Web Push VAPID, `public/sw.js` y sonido/vibración (`F-06`). En `F-05` los reembolsos quedan encolados de forma idempotente en `public.reembolsos (estado = 'pendiente')` y el cliente `integrations/mercadopago` deja lista y probada la función de reembolso para `F-06`.
  - Libro `movimientos`, `liquidar_envio`, historial completo `Mis envíos`, comprobante no fiscal, gasto mensual de Comercio y pantalla `Ganancias` (`F-07`).
  - Panel de Administrador (`forzar_estado_admin`, edición de `config`, monitoreo/gestión de reembolsos y suspensiones) (`F-08`).
  - Pruebas contra el sandbox público real de Mercado Pago con túnel HTTPS y despliegue en nube (`F-09`).
  - Remediación de Issue #9 (`destinatario_telefono` en `aceptado`) y demás hallazgos de auditoría ajenos al contrato de `F-05` (decisión del usuario: se atienden en PRs separados posteriores).

## Comportamiento y aceptación

- **AC-001 (Pago del Particular con Checkout Pro, webhook HMAC e idempotencia — `FR-5`, `AD-3`, `AD-5`):**
  - *Condición inicial:* Particular sintético autenticado con cotización vigente en Puerto Iguazú y `MP_MODE=stub`.
  - *Acción:* Toca `"Pagar y pedir moto"` en `/cliente`, completa el pago aprobado en `/pago/sandbox-local` (o vía webhook HMAC), vuelve a `/cliente/envios/[id]?pago=retorno` y luego se reenvía el mismo webhook `mp_payment_id` y otro con firma inválida.
  - *Resultado esperado:* Al crear el Envío nace en `pendiente_pago` (oculto en `/cliente/envios`, sin fila en `envio_pines`, sin ofertas); la UI en `pendiente_pago` muestra `"Estamos confirmando tu pago…"`, `"Reintentar pago"` y `"Cancelar"`. Un webhook con firma `x-signature` inválida o expirada recibe HTTP `401` y no modifica la DB. Un webhook HMAC válido aprobado responde HTTP `200`, inserta `1` fila en `public.pagos`, transiciona `pendiente_pago -> buscando`, crea `1` PIN en `envio_pines` y genera ofertas; la UI del Particular actualiza en vivo a `"Buscando moto cerca…"` con el PIN visible. El reenvío duplicado responde HTTP `200` sin duplicar filas en `pagos`, `envio_pines` ni `envio_eventos`.
  - *Comprobación prevista:* `tests/f05-rpc.test.ts` (webhook válido, firma inválida `401`, duplicado idempotente, rechazo de `/pago/sandbox-local` fuera de `stub`) + E2E Playwright (`390×844`) + capturas `specs/F-05/artifacts/AC-001-particular-pago-pendiente-mobile.png` y `specs/F-05/artifacts/AC-001-particular-buscando-pin-mobile.png`.

- **AC-002 (Pago rechazado, reintento y pago tardío/duplicado con cola de reembolso — `FR-5`, `AD-5`, `DEC-11`):**
  - *Condición inicial:* (a) Particular con Envío `E1` en `pendiente_pago`; (b) Envío `E2` en `pendiente_pago` expirado (`> 30 min`) que ya pasó a `cancelado`; (c) Envío `E3` ya confirmado en `buscando` con `mp_payment_id = P1` que recibe un segundo pago aprobado distinto `P2` o un pago cuyo monto difiere del `precio_centavos` congelado.
  - *Acción:* En (a) simular pago rechazado, verificar estado y tocar `"Reintentar pago"` con pago aprobado posterior; en (b) y (c) enviar webhooks HMAC válidos correspondientes a `/api/mercadopago`.
  - *Resultado esperado:* En (a) tras el rechazo el Envío sigue en `pendiente_pago` sin PIN ni ofertas y permite reintentar hasta confirmar por webhook aprobado. En (b) y (c) el webhook responde HTTP `200`, registra el pago en `public.pagos` sin reabrir ni confirmar el Envío y encola exactamente `1` fila idempotente en `public.reembolsos` (`estado = 'pendiente'`, `motivo = 'pago_tardio'` o `'pago_duplicado'`, monto igual al pagado).
  - *Comprobación prevista:* `tests/f05-rpc.test.ts` + caso de rechazo/reintento en `tests/e2e/f05.spec.ts` (`390×844`).

- **AC-003 (Expiración automática 10 min en `buscando` y 30 min en `pendiente_pago` — `FR-10`, `AD-7`, `DEC-08`):**
  - *Condición inicial:* `E_com` (Comercio) y `E_part` (Particular pagado) en `buscando` con `buscando_desde` envejecido `> 10 min`; `E_pend` (Particular) en `pendiente_pago` con `creado_en` envejecido `> 30 min`.
  - *Acción:* Ejecutar `expirar_envios()` (y comprobar que el job `pg_cron` activo de 1 min incluye `expirar_envios()` antes de `generar_ofertas(null)`), y abrir `/cliente/envios/[id]` para `E_part` y `E_com`.
  - *Resultado esperado:* Los 3 envíos pasan a `cancelado` con `finalizado_en`, evento en `envio_eventos` y ofertas pendientes marcadas como `'expirada'`. `E_part` encola `1` fila en `reembolsos` (`motivo = 'expiracion'`, monto = `precio_centavos`); `E_com` y `E_pend` no encolan reembolso (y sin registros en `movimientos`). En UI, `E_part` muestra `"No encontramos moto. Te devolvimos la plata."` y `E_com` muestra `"No encontramos moto. No se cobró nada."`, sin PIN, con reloj detenido y botón `"Volver a pedir"` que navega a `/cliente`. Un motociclista que intente aceptar un Envío expirado recibe `ENVIO_EXPIRADO`.
  - *Comprobación prevista:* `tests/f05-rpc.test.ts` + E2E Playwright (`390×844`) + capturas `specs/F-05/artifacts/AC-003-expirado-particular-mobile.png` y `specs/F-05/artifacts/AC-003-expirado-comercio-mobile.png`.

- **AC-004 (Cancelación del Cliente en `pendiente_pago` y `buscando` gratis — `FR-11`):**
  - *Condición inicial:* `E_pend` (Particular en `pendiente_pago`), `E_com` (Comercio en `buscando`) y `E_part` (Particular pagado en `buscando`) abiertos en `/cliente/envios/[id]`.
  - *Acción:* Cliente toca `"Cancelar"` y confirma en el 2.º toque en cada caso.
  - *Resultado esperado:* `cancelar_envio_cliente` transiciona a `cancelado` sin cargo (`cargo_cancelacion` no aplicado); `E_part` encola `1` reembolso total (`motivo = 'cancelacion_buscando'`, monto = `precio_centavos`); `E_com` y `E_pend` no encolan reembolso; la UI oculta PIN, detiene el reloj y muestra estado `Cancelado` sin cargo.
  - *Comprobación prevista:* `tests/f05-rpc.test.ts` + E2E Playwright (`390×844`) + captura `specs/F-05/artifacts/AC-004-cliente-cancelado-buscando-mobile.png`.

- **AC-005 (Cancelación del Cliente en `aceptado` con Cargo, sync al Motociclista y bloqueo en `retirado` — `FR-11`, `AD-5`):**
  - *Condición inicial:* `E_part` (Particular pagado) y `E_com` (Comercio) en `aceptado` con `moto1` asignado y abiertos en `/cliente/envios/[id]` y `/motociclista`; además `E_ret` en `retirado`.
  - *Acción:* (a) Si el Cliente intenta `cancelar_envio_cliente(E_part, false)` (simulando carrera `buscando -> aceptado`), debe recibir `REQUIERE_CONFIRMACION_CARGO`; luego en UI toca `"Cancelar"`, visualiza el monto exacto de `cargo_cancelacion` y confirma en 2.º toque; (b) en `E_ret` (`retirado`), verificar ausencia de botón `"Cancelar"` y llamada directa a `cancelar_envio_cliente`.
  - *Resultado esperado:* En (a) `E_part` y `E_com` pasan a `cancelado` conservando `motociclista_id` (`AD-4`), `moto1` queda libre en `uq_envios_motociclista_activo`, `E_part` encola `1` reembolso parcial (`precio_centavos - cargo_cancelacion_centavos`, `motivo = 'cancelacion_aceptado'`) y `/motociclista` actualiza en vivo (`≤ 15 s`), muestra aviso de cancelación por el cliente con el monto del cargo a su favor y restaura pestañas/Inicio. En (b) no existe botón en UI y la RPC rechaza la cancelación.
  - *Comprobación prevista:* `tests/f05-rpc.test.ts` + E2E Playwright 2 contextos (`390×844`) + capturas `specs/F-05/artifacts/AC-005-cliente-confirmar-cargo-mobile.png` y `specs/F-05/artifacts/AC-005-moto-envio-cancelado-mobile.png`.

- **AC-006 (Cancelación del Motociclista en `aceptado`, reinicio `buscando_desde` y exclusión `DEC-09 #4` — `FR-12`):**
  - *Condición inicial:* `moto1` con `E1` en `aceptado` (con `buscando_desde` envejecido `8 min`, cuyo PIN original ya existe en `envio_pines`); `moto2` disponible cercano. Además un Envío en `retirado`.
  - *Acción:* En `aceptado`, `moto1` toca `"Cancelar"` (`≥ 56 px`), lee el aviso del contador de cancelaciones y confirma en 2.º toque. En `retirado`, verificar ausencia de `"Cancelar"` y rechazo de `cancelar_envio_motociclista`.
  - *Resultado esperado:* `E1` vuelve a `buscando` con `motociclista_id = NULL`, `aceptado_en = NULL`, `buscando_desde` reiniciado a `now()` y **el mismo PIN conservado**; `moto1` queda libre y **no vuelve a recibir oferta de `E1`**; `moto2` sí recibe oferta de `E1` (limpiando `'tomada_por_otro'` previo); el Cliente actualiza en vivo a `"Buscando moto cerca…"`. En `retirado`, no hay botón y la RPC rechaza.
  - *Comprobación prevista:* `tests/f05-rpc.test.ts` + E2E Playwright 2 contextos (`390×844`) + captura `specs/F-05/artifacts/AC-006-moto-confirmar-cancelar-mobile.png`.

- **AC-007 (Suspensión automática 24 h al acumular 3 cancelaciones en 7 días — `FR-12`, `DEC-11`):**
  - *Condición inicial:* `moto1` con `2` cancelaciones previas (`actor_rol = 'motociclista'`) en los últimos `7 días` posteriores a `ultima_suspension_fin` y un 3.er Envío en `aceptado`; otro caso con cancelaciones previas a una suspensión ya vencida (`> ultima_suspension_fin`) y `1` nueva cancelación.
  - *Acción:* `moto1` cancela el 3.er Envío desde `/motociclista`; verificar luego la 1.ª cancelación post-suspensión vencida en RPC.
  - *Resultado esperado:* Al 3.er evento, `motociclistas.suspendido_hasta = ultima_suspension_fin = now() + 24 h`, `disponible = false`, `motociclista_elegible = false`, y `/motociclista` muestra estado `"Suspendido"` con `"Podés volver a conectarte a las HH:MM."` e interruptor deshabilitado. La 1.ª cancelación posterior a una suspensión vencida no vuelve a suspender (`DEC-11`).
  - *Comprobación prevista:* `tests/f05-rpc.test.ts` + E2E Playwright (`390×844`) + captura `specs/F-05/artifacts/AC-007-moto-suspendido-3-cancelaciones-mobile.png`.

- **AC-008 (Seguridad, RLS, cero secretos en cliente, accesibilidad y no-regresión `F-01..F-04`):**
  - *Condición inicial:* Usuarios sintéticos (`comercio`, `particular`, `moto1`, `admin`, `anon`); build completo de Next.js.
  - *Acción:* Intentar `INSERT`/`UPDATE`/`DELETE` directos sobre `pagos` y `reembolsos`, lectura de filas ajenas de `pagos`/`reembolsos`, `UPDATE` directo de `ultima_suspension_fin` por `moto1`, invocación de RPCs nuevas como `anon` o `service_role`-only (`procesar_pago_mercadopago`, `expirar_envios`, `_confirmar_envio_interno`) como `authenticated`, chequeo estático de secretos en cliente y corrida completa de suites.
  - *Resultado esperado:* RLS, triggers y grants `0008` rechazan todos los accesos indebidos; `0` secretos (`MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`) en `app/`, `components/` o `.next/static`; botones `≥ 48 px` (Cliente) y `≥ 56 px` (Motociclista), columna centrada `≤ 480 px` en `1280×800`, voseo sin códigos técnicos; `typecheck`, `lint`, `build`, `smoke-day0`, `f02-rpc`, `f03-rpc`, `f04-rpc`, `f05-rpc`, `test:rls` y `test:e2e` en verde.
  - *Comprobación prevista:* `npm run test:rls`, `tests/f05-rpc.test.ts`, Playwright desktop/mobile (`specs/F-05/artifacts/AC-008-cancelado-desktop.png`) y registro completo en `specs/F-05/evidence.md`.

## Diseño y dependencias

- **Decisiones vinculadas:** `DEC-02`, `DEC-06`, `DEC-07`, `DEC-08`, `DEC-09`, `DEC-11`, `DEC-12`, `DEC-13`. No requiere crear nuevo ADR en `docs/decisions.md`.
- **Definiciones de diseño acordadas (2026-11-28 — usuario en conversación):**
  1. **Cola de reembolsos (`F-05` ↔ `F-06`, Opción A):** `F-05` encola los reembolsos en `public.reembolsos (estado = 'pendiente', idempotency_key)` y deja implementada/probada en `integrations/mercadopago` la función de reembolso; la tabla `tareas_salientes` y el despachador `/api/tareas/despachar` se implementan en `F-06`.
  2. **Simulador local Checkout Pro (`MP_MODE=stub`, Opción A):** además del webhook HMAC real en `POST /api/mercadopago`, se incluye la pantalla `/pago/sandbox-local` (solo activa con `MP_MODE=stub`; responde `404` en cualquier otro modo) para E2E y pruebas manuales sin red; la validación contra el sandbox público real con túnel HTTPS queda en `F-09`.
  3. **Flujo en `pendiente_pago` y `"Volver a pedir"` (Opción A):** durante `pendiente_pago` vigente, `/cliente/envios/[id]` ofrece `"Reintentar pago"` y `"Cancelar"`; en estado expirado, `"Volver a pedir"` redirige a `/cliente` (Inicio).
  4. **Aserciones puente `F-02 AC-006`:** al habilitar Particular en `F-05`, se actualizan explícitamente `tests/f02-rpc.test.ts` (`L337-360`) y `tests/e2e/f02.spec.ts` (`L525-542`).
- **Esquema DB (`supabase/migrations/`):**
  - `0011_pagos_y_reembolsos.sql`: tablas `public.pagos` (`UNIQUE mp_payment_id`) y `public.reembolsos` (`UNIQUE idempotency_key`, `UNIQUE (pago_id, motivo)`), RLS de solo lectura para dueño/admin, `envios.mp_preference_id`, `motociclistas.ultima_suspension_fin` (protegida en `trg_proteger_motociclista`) e índices parciales (`idx_envios_estado_pendiente_pago`, `idx_envio_eventos_moto_cancelaciones_recientes`).
  - `0012_pagos_expiracion_y_cancelaciones_rpcs.sql`: `_confirmar_envio_interno`, `procesar_pago_mercadopago`, `expirar_envios` (exclusivas de `service_role` y job `pg_cron` de 1 min ejecutando `expirar_envios()` antes de `generar_ofertas(null)`), actualización de `crear_envio`, `cancelar_envio_cliente`, `cancelar_envio_motociclista`, `obtener_envio_cliente`, `obtener_seguimiento_vivo_cliente`, `obtener_destinos_recientes_cliente`, `aceptar_envio` (`ENVIO_EXPIRADO`) y grants `0008`.
- **Módulos, integraciones, UI y CI:**
  - Dependencia `mercadopago@3.6.2` en `package.json`; `integrations/mercadopago/{types,signature,client,stub,index}.ts`; `modules/pagos/{types,errors,actions,queries,webhook}.ts`; `app/api/mercadopago/route.ts`; `app/pago/sandbox-local/page.tsx` (`404` si `MP_MODE !== 'stub'`).
  - Actualización de `modules/envios/*`, `modules/asignacion/errors.ts`, `app/(cliente)/cliente/cliente-pedido-flow.tsx`, `app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx`, `app/(motociclista)/motociclista/envio-activo-client.tsx` y `app/(motociclista)/motociclista/motociclista-home-client.tsx`.
  - Incorporar `tests/f05-rpc.test.ts` en `.github/workflows/pr-checks.yml`, `.env.example` (`MP_MODE=stub`, `MP_WEBHOOK_SECRET`) y `docs/project.md` dentro del PR de implementación (`DEC-12` / `DEC-13`).

## Aprobación del contrato

- **Estado:** Aprobada por Fernando (`@joseferchamorro`) en conversación (`2026-11-28`); pendiente aprobación y merge de `@hemcaceres` en PR de spec (`DEC-13`) antes de abrir `feat/f-05-pago-mp-expiracion-cancelaciones`.
- **Responsable de implementación:** `ferchamorro` (`@joseferchamorro`).
- **Ramas previstas (`DEC-13`):**
  - PR de spec: `spec/f-05-pago-mp-expiracion-cancelaciones` -> `main`
  - PR de implementación: `feat/f-05-pago-mp-expiracion-cancelaciones` -> `main`

El estado de implementación se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en [evidencia](evidence.md) (a crear al iniciar `P-03`).
