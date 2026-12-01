# F-06 — Outbox de efectos externos (`tareas_salientes`), despachador `/api/tareas/despachar`, Web Push VAPID y sonido/vibración

## Origen y necesidad

- **Antecedentes:** `FR-5`, `FR-6`, `FR-10`, `FR-11`, `FR-17`, `UJ-1`, `UJ-2`, `UJ-3` y §7 de [prd.md](../../docs/03-prd/prd.md); [addendum.md](../../docs/03-prd/addendum.md); `AD-1`, `AD-5`, `AD-6`, `AD-7`, `AD-8`, `AD-11` de [ARCHITECTURE-SPINE.md](../../docs/04-arquitectura/ARCHITECTURE-SPINE.md); [DESIGN.md](../../docs/05-ux/DESIGN.md) y [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md); decisiones [DEC-02](../../docs/decisions.md), [DEC-06](../../docs/decisions.md), [DEC-07](../../docs/decisions.md), [DEC-08](../../docs/decisions.md), [DEC-11](../../docs/decisions.md), [DEC-12](../../docs/decisions.md), [DEC-13](../../docs/decisions.md) y [DEC-14](../../docs/decisions.md).
- **Actores y necesidad:**
  - El **Particular** necesita que los reembolsos encolados en `public.reembolsos` desde `F-05` (expiración 10 min, cancelación en `buscando` o `aceptado`, pago tardío/duplicado/divergente) se ejecuten automáticamente de forma idempotente contra Mercado Pago vía `tareas_salientes` y se reflejen en la interfaz.
  - El **Comercio** y el **Particular** necesitan recibir avisos Web Push (y/o sonido en app abierta si corresponde) ante cambios de estado de su Envío cuando la app está cerrada o en segundo plano, sin exponer jamás el PIN ni teléfonos.
  - El **Motociclista** necesita recibir avisos Web Push al surgir nuevas Ofertas (y al cancelarse por el Cliente un Envío `aceptado`), además de señal sonora y vibración al aparecer una nueva Oferta en la app, solicitando el permiso de notificaciones únicamente al activar **Disponible** (sin bloquearlo si lo deniega).

## Alcance y exclusiones

- **Incluye:**
  1. **Esquema DB de Outbox y Suscripciones Push (`0017_outbox_y_suscripciones_push.sql`):**
     - Tabla `public.tareas_salientes`: `id`, `tipo` (`'push_cliente'`, `'push_oferta'`, `'push_motociclista'`, `'reembolso'`), `envio_id`, `destinatario_id` (para `push_*`), `reembolso_id` (para `reembolso`), `oferta_id` (para `push_oferta`), `payload jsonb` (únicamente metadatos seguros en voseo; **prohibido** guardar `pin`, `pin_visible`, teléfonos, DNI o CVU/CBU), `clave_idempotencia` (`UNIQUE`), `estado` (`'pendiente'`, `'procesando'`, `'hecha'`, `'fallida'`), `intentos`, `max_intentos` (`5` para push/general, `8` para reembolso, `3` para oferta), `disponible_en`, `bloqueada_hasta` (`lease` por defecto de **`120 s`**, siempre `≥ 60 s` y superior a `TIME_BUDGET_MS` `20 s` + timeout máximo externo `10 s`), `ultimo_error`, `procesada_en`, `creado_en`, `actualizado_en`.
     - RLS estricto en `tareas_salientes`: `0` políticas de escritura para `anon`/`authenticated`; `SELECT` únicamente para `admin` (`public.es_admin()`) para consulta directa en DB de fallos/reintentos junto con `public.reembolsos` (`error_detalle`, `intentos`) hasta habilitar la UI del panel en `F-08`; sin publicación en `supabase_realtime`.
     - Tabla `public.suscripciones_push`: `id`, `perfil_id`, `endpoint` (`UNIQUE`, `https://`), `p256dh`, `auth`, `user_agent`, `activa`, `fallos_consecutivos`, `ultimo_envio_en`, `creado_en`, `actualizado_en`. `REVOKE ALL` para `PUBLIC, anon, authenticated` (impide leer `p256dh`/`auth` vía PostgREST), operando únicamente mediante RPCs `SECURITY DEFINER` (`registrar_suscripcion_push` con bloqueo de IPs locales/privadas y reasignación de `endpoint` al `auth.uid()` actual en dispositivos compartidos, `eliminar_suscripcion_push` y `obtener_estado_push_usuario` sin exponer claves).
     - Esquema privado `private.despacho_config` (fuera de `public`/PostgREST, sin secretos hardcodeados en git ni `seed.sql`) + RPC `service_role`-only `configurar_despacho_interno(p_dispatch_url, p_dispatch_secret)`.
     - Ampliación no destructiva del `CHECK` de `public.reembolsos.estado` para admitir `'fallido'` (error técnico / reintentos agotados), conservando `'rechazado'` para rechazos explícitos de Mercado Pago.
  2. **Encolado transaccional en RPCs y toma de lotes (`0018_outbox_y_push_rpcs.sql`):**
     - Helper interno `_encolar_tarea_saliente(...)` con `ON CONFLICT (clave_idempotencia) DO NOTHING`.
     - Encolado atómico en la misma transacción de:
       - `generar_ofertas(p_envio_id)`: `push_oferta` por cada oferta nueva (`clave_idempotencia = 'push_oferta:' || oferta_id`), sin encolar desde `generar_ofertas_para_motociclista` (`0016`) cuando la app ya está abierta.
       - `_confirmar_envio_interno` (cuando viene de `pendiente_pago`), `aceptar_envio`, `retirar_envio`, `entregar_envio` (entrega y `PIN_BLOQUEADO`), `no_entregar_envio`, `cancelar_envio_motociclista` y `expirar_envios` (solo desde `buscando`, nunca desde `pendiente_pago`): `push_cliente` sin PIN ni teléfonos.
       - `cancelar_envio_cliente`: `push_motociclista` si el Envío estaba en `aceptado`.
       - `procesar_pago_mercadopago`, `expirar_envios`, `cancelar_envio_cliente`: al insertar en `public.reembolsos`, encola `reembolso` (`clave_idempotencia = 'reembolso:' || reembolso_id`). Incluye backfill idempotente de filas `reembolsos (estado = 'pendiente')` previas sin tarea.
     - RPCs `service_role`-only (`0008`/`0014`): `tomar_tareas_salientes` (`p_lease_segundos = 120` por defecto; reclaim de leases vencidos `bloqueada_hasta <= now()` + `FOR UPDATE SKIP LOCKED` priorizando `reembolso`), `completar_tarea_saliente`, `fallar_tarea_saliente` (backoff exponencial hasta `max_intentos`, luego `'fallida'`), `liberar_tareas_salientes`, `invalidar_suscripcion_push` (limpieza `404`/`410`) y `reconciliar_reembolso_despacho` (actualiza `reembolsos` + `tareas_salientes` y encola `push_cliente` de reembolso aprobado).
     - Extensión del job `pg_cron` `generar_ofertas_cada_minuto` (`AD-7`): `1) expirar_envios()`, `2) generar_ofertas(null)`, `3) disparar_despachador_outbox()` (solo invoca `net.http_post` a `/api/tareas/despachar` con `x-dispatch-secret` desde `private.despacho_config` cuando hay tareas vencidas o zombis).
  3. **Despachador único (`modules/despacho`), integraciones y disparo inmediato (`DEC-02`, `AD-11`):**
     - Endpoint `POST /api/tareas/despachar`: fail-closed con `DISPATCH_SECRET` (`500` si falta config, `401` si `x-dispatch-secret` es inválido en tiempo constante); presupuesto de tiempo por ejecución (`20 s`), timeouts por envío (`5 s` push / `10 s` MP) y liberación de tareas no iniciadas si se agota el presupuesto. Excluir `/api/tareas/despachar`, `/api/mercadopago`, `/api/health/dispatch` y `/sw.js` del `matcher` de `proxy.ts`.
     - Ejecutor `modules/despacho`: procesa `reembolso` (verificando antes que `reembolsos.estado <> 'aprobado'`, enviando siempre `X-Idempotency-Key = reembolsos.idempotency_key` estable según `AD-5`, nunca generada por intento, reconciliando a `aprobado`/`rechazado`/`fallido` y soportando simulación determinista de fallas transitorias y definitivas en `integrations/mercadopago/stub.ts`) y `push_*` (descartando `push_oferta` obsoletas si el Envío ya no está en `buscando` o la oferta no está en `pendiente`, y borrando suscripciones `404`/`410`).
     - Adaptador `integrations/webpush` (`web-push` + `@types/web-push`): fail-closed con `WEBPUSH_MODE='stub'|'live'` y doble candado `WEBPUSH_ALLOW_STUB=true` + `VERCEL_ENV !== 'production'` (análogo a `MP_MODE`); allowlist anti-SSRF de hosts push estándar en `live`; modo `stub` determinista sin red externa (`https://push.stub.motomandado.test/{ok,404,410,429,500,400}/...`). Única variable expuesta al cliente: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
     - Disparo inmediato best-effort (`lib/despacho/trigger.ts`, usando `after()` de `next/server` y URL derivada exclusivamente de variables de servidor, nunca de headers del request) tras mutaciones exitosas en `modules/envios`, `modules/asignacion`, `modules/pagos` y `modules/pagos/webhook.ts`.
  4. **Service Worker (`public/sw.js`), permisos UX, sonido y vibración (`FR-17`, `EXPERIENCE.md`):**
     - `public/sw.js` (`Cache-Control: no-cache, no-store, must-revalidate`): maneja `push` (siempre `showNotification`, voseo, sin PIN/teléfonos) y `notificationclick` (valida ruta relativa interna y enfoca/abre ventana).
     - Prohibido pedir permiso de notificaciones al abrir la app.
     - Motociclista (`/motociclista`): al activar **Disponible** (gesto del usuario), desbloquea `AudioContext`, solicita permiso si está en `'default'` y registra `/sw.js` + `suscripciones_push` (sin bloquear la disponibilidad si rechaza). Al llegar una **nueva** `oferta_id` en la Hoja de Oferta, dispara alerta sonora vía Web Audio API y vibración (`navigator.vibrate`, respetando ausencia de API y bloqueo de autoplay).
     - Cliente (`/cliente/envios/[id]`, `/cliente/cuenta` y `/motociclista/cuenta`): tarjeta no bloqueante `"Activar avisos"` (`≥ 48 px`) en `/cliente/envios/[id]` apenas crea su Envío si el permiso está en `'default'`, gestión de estado/baja en pantallas `Cuenta` (y baja en `signOut`), tono suave in-app en `/cliente/envios/[id]` ante cambios de estado en vivo cuando el Cliente no tiene Web Push activo (`FR-17`), degradando sin error si el navegador bloquea audio, y copia específica cuando `reembolso.estado` queda `'fallido'` o `'rechazado'` (`"No encontramos moto. Tuvimos una demora con la devolución; nuestro equipo la está revisando."` en expiración, o `"Tuvimos una demora con la devolución; nuestro equipo la está revisando."` en cancelación).
  5. **Pruebas, CI y documentación (`DEC-12`):**
     - `tests/f06-outbox.test.ts`, ampliación de `tests/rls.test.ts`, `tests/e2e/f06.spec.ts`, `.env.example`, `.github/workflows/pr-checks.yml` y `docs/project.md`.

- **Exclusiones explícitas:**
  - Libro `movimientos`, `liquidar_envio`, historial `Mis envíos`, comprobante no fiscal, gasto mensual de Comercio y pantalla `Ganancias` (`F-07`).
  - Panel de Administrador (`forzar_estado_admin`, edición de `config`, visor/reintento manual en UI admin de `tareas_salientes` o `reembolsos`, revisión de DNI y suspensiones) (`F-08`).
  - Despliegue en nube, generación/rotación de claves VAPID productivas, pruebas push sobre HTTPS público en Android real, sandbox público MP y SMTP Resend/Brevo (`F-09`).
  - GPS en segundo plano, apps nativas y avisos por SMS/WhatsApp (PRD §5–6).

## Comportamiento y aceptación

- **AC-001 (Encolado transaccional e idempotente en `tareas_salientes` sin datos sensibles — `AD-1`, `AD-11`, `DEC-07`):**
  - *Condición inicial:* Actores sintéticos en Supabase Docker local; `tareas_salientes` vacía.
  - *Acción:* Recorrer transiciones de envío (`crear_envio` Comercio, `procesar_pago_mercadopago` aprobado y tardío, `generar_ofertas`, `aceptar_envio`, `retirar_envio`, `entregar_envio`, `PIN_BLOQUEADO`, `no_entregar_envio`, `cancelar_envio_cliente`, `cancelar_envio_motociclista`, `expirar_envios` en `buscando` y `pendiente_pago`) y repetir `generar_ofertas` / webhook duplicado.
  - *Resultado esperado:* Cada transición relevante encola en la misma transacción su tarea con `clave_idempotencia` única (`0` duplicados al re-ejecutar; `0` tareas al expirar `pendiente_pago`; `0` push al refrescar `obtener_ofertas_cercanas`); ningún `payload` contiene PIN, teléfonos, DNI ni CVU/CBU.
  - *Comprobación prevista:* `tests/f06-outbox.test.ts` contra Supabase Docker local.

- **AC-002 (Despachador `/api/tareas/despachar`, fail-closed, concurrencia `SKIP LOCKED`, lease `120 s` y reintentos — `AD-11`):**
  - *Condición inicial:* Lote mixto en `tareas_salientes` (pendientes, tarea `'procesando'` con lease `120 s` aún vigente, tarea zombi con `bloqueada_hasta <= now()`, fallo transitorio y tope de intentos).
  - *Acción:* Llamar `POST /api/tareas/despachar` sin `DISPATCH_SECRET` configurado, sin header o con secreto inválido, y luego ejecutar 2 despachos simultáneos (`Promise.all`) sobre el mismo lote.
  - *Resultado esperado:* `500` sin config, `401` con secreto inválido/ausente; bajo concurrencia `FOR UPDATE SKIP LOCKED` cada tarea se procesa exactamente una vez; una tarea con lease `120 s` vigente **no** es retomada antes de vencer `bloqueada_hasta`, mientras que los zombis vencidos se recuperan; las fallas reintentables aplican backoff exponencial hasta `'fallida'`.
  - *Comprobación prevista:* `tests/f06-outbox.test.ts`.

- **AC-003 (Ejecución idempotente de reembolsos `F-05` y reflejo en UI — `FR-5`, `FR-10`, `FR-11`, `AD-5`):**
  - *Condición inicial:* Envíos de Particular con `reembolsos (estado = 'pendiente')` por expiración (total), cancelación en `aceptado` (parcial `Precio - Cargo`) y pago tardío, con `MP_MODE=stub` + `MP_ALLOW_STUB=true` (incluyendo falla transitoria, falla definitiva/rechazo y caso simulado donde MP aprueba pero falla la reconciliación en DB antes de completar la tarea).
  - *Acción:* Despachar la outbox, reintentar el caso donde MP aprobó pero falló la reconciliación, re-ejecutar el despachador sobre reembolsos ya aprobados y consultar `/cliente/envios/[id]` para `'aprobado'` y `'fallido'`/`'rechazado'`.
  - *Resultado esperado:* Cada llamada a `ejecutarReembolsoMp` envía `X-Idempotency-Key = reembolsos.idempotency_key` (idéntica entre reintentos; en el fallo de reconciliación no crea un segundo reembolso en MP y reconcilia al reintentar; si ya está `'aprobado'`, no re-invoca MP); `reembolsos` pasa a `'aprobado'` con `mp_refund_id`, o `'fallido'`/`'rechazado'` con `error_detalle` consultable por `admin`; en `/cliente/envios/[id]`, `'aprobado'` muestra `"No encontramos moto. Te devolvimos la plata."` y `'fallido'`/`'rechazado'` muestra el mensaje de devolución demorada en revisión por el equipo.
  - *Comprobación prevista:* `tests/f06-outbox.test.ts` + E2E Playwright (`390×844`) + captura `specs/F-06/artifacts/AC-003-reembolso-aprobado-particular-mobile.png`.

- **AC-004 (Doble disparo: `pg_cron` + `pg_net` y disparo inmediato best-effort — `AD-7`, `DEC-02`):**
  - *Condición inicial:* App Next.js activa y Supabase local con `pg_cron`/`pg_net` y `private.despacho_config` configurada.
  - *Acción:* (a) Verificar que `generar_ofertas_cada_minuto` ejecuta `expirar_envios()`, `generar_ofertas(null)` y `disparar_despachador_outbox()` enviando `net.http_post` solo cuando hay trabajo pendiente; (b) ejecutar acciones/webhook con despacho inmediato y simular indisponibilidad puntual del despachador.
  - *Resultado esperado:* Ambas vías despachan con HTTP `200`; si el disparo inmediato falla, la acción principal sigue respondiendo éxito y el job de respaldo procesa la tarea pendiente.
  - *Comprobación prevista:* `tests/f06-outbox.test.ts` (inspección de `cron.job` y `net._http_response` estilo `smoke-day0.ts`).

- **AC-005 (Service Worker `/sw.js`, permisos oportunos Web Push, reasignación y baja `404`/`410` — `FR-17`, `EXPERIENCE.md`):**
  - *Condición inicial:* Cliente y Motociclista sintéticos en Playwright (`390×844`) con `WEBPUSH_MODE=stub` + `WEBPUSH_ALLOW_STUB=true`.
  - *Acción:* Abrir `/cliente` y `/motociclista` (verificando ausencia de prompt inicial); activar **Disponible** en Motociclista (permiso concedido y denegado); activar avisos tras crear Envío en `/cliente/envios/[id]` y desde `Cuenta`; registrar el mismo `endpoint` con otro usuario; simular `404`/`410` al despachar.
  - *Resultado esperado:* `/sw.js` registrado sin errores; cero prompts al abrir; denegar notificaciones no impide quedar Disponible; re-registrar un `endpoint` lo reasigna al usuario actual; respuestas `404`/`410` eliminan la suscripción inválida; `notificationclick` abre/enfoca la ruta interna válida.
  - *Comprobación prevista:* `tests/f06-outbox.test.ts` + `tests/e2e/f06.spec.ts` (`390×844`) + capturas `specs/F-06/artifacts/AC-005-cliente-activar-avisos-mobile.png` y `specs/F-06/artifacts/AC-005-cuenta-notificaciones-mobile.png`.

- **AC-006 (Contenido Web Push en voseo y cero PIN/datos sensibles — `FR-17`, `AD-8`, `DEC-07`):**
  - *Condición inicial:* Suscripciones activas y Envío con PIN real en `envio_pines`, teléfonos y datos privados en DB.
  - *Acción:* Despachar `push_oferta`, `push_cliente` y `push_motociclista` en todos los estados cubiertos.
  - *Resultado esperado:* Todos los payloads usan español rioplatense con voseo, ruta relativa interna y **nunca** exponen el PIN de 4 dígitos, teléfonos, DNI ni CVU/CBU; `sw.js` sanitiza campos y nunca muestra datos sensibles.
  - *Comprobación prevista:* `tests/f06-outbox.test.ts` + prueba de handler `push` de `public/sw.js` en `tests/e2e/f06.spec.ts`.

- **AC-007 (Alerta sonora y vibración en Motociclista, y tono suave in-app en Cliente — `FR-17`, `EXPERIENCE.md`):**
  - *Condición inicial:* (a) Motociclista Disponible en `/motociclista` (`390×844`), con y sin soporte de `navigator.vibrate` / audio desbloqueado; (b) Cliente en `/cliente/envios/[id]` sin Web Push activo.
  - *Acción:* (a) Confirmar un Envío cercano para que entre una nueva Oferta en la Hoja de Oferta, observando audio/vibración y re-renders posteriores de la misma oferta; (b) avanzar el estado del Envío del Cliente mientras tiene `/cliente/envios/[id]` abierto.
  - *Resultado esperado:* En (a) dispara sonido y `navigator.vibrate` una vez por cada `oferta_id` nueva (sin bucle repetitivo en re-renders); si el navegador no soporta vibración o bloquea audio, la Hoja de Oferta funciona sin errores. En (b) reproduce un tono suave in-app una vez por transición nueva sin push activo, degradando sin errores si el navegador bloquea audio.
  - *Comprobación prevista:* `tests/e2e/f06.spec.ts` (`390×844`) + captura `specs/F-06/artifacts/AC-007-moto-oferta-alerta-mobile.png`.

- **AC-008 (Seguridad RLS, fail-closed, cero secretos en cliente, accesibilidad y no-regresión `F-01..F-05`):**
  - *Condición inicial:* Usuarios sintéticos (`comercio`, `particular`, `moto1`, `moto2`, `admin`, `anon`); build de producción Next.js.
  - *Acción:* Probar acceso directo `anon`/`authenticated` a `tareas_salientes`, `suscripciones_push`, `private.despacho_config`, RPCs `service_role`-only, validar rechazo de `WEBPUSH_MODE=stub` en `VERCEL_ENV=production` e IPs privadas anti-SSRF, escanear cliente/bundle por secretos, verificar tamaños táctiles (`≥ 48 px` Cliente / `≥ 56 px` Motociclista) y columna `≤ 480 px` en `1280×800`, y correr todas las suites.
  - *Resultado esperado:* Todo acceso indebido rechazado; `0` secretos en cliente; `typecheck`, `lint`, `build`, `smoke-day0`, `f02-rpc`..`f05-rpc`, `f06-outbox`, `test:rls` y `test:e2e` en verde.
  - *Comprobación prevista:* `tests/rls.test.ts`, `tests/f06-outbox.test.ts`, `tests/e2e/f06.spec.ts` + captura `specs/F-06/artifacts/AC-008-avisos-desktop.png`.

## Definiciones acordadas (2026-12-01)

Acordadas por `@joseferchamorro` en conversación de discovery:
1. **`reembolsos.estado` terminal:** ampliar no destructivamente el `CHECK` de `0011` agregando `'fallido'` para errores técnicos/reintentos agotados, conservando `'rechazado'` para rechazos explícitos de Mercado Pago.
2. **Tipos adicionales de push:** incluir `push_motociclista` (cuando el Cliente cancela en `aceptado`) y `push_cliente` al aprobarse un reembolso.
3. **Sonido in-app en Cliente:** reproducir también un tono suave in-app en `/cliente/envios/[id]` al cambiar de estado si no hay Web Push activo (`FR-17`).
4. **Permiso de notificaciones al Cliente:** mostrar tarjeta no intrusiva `"Activar avisos"` en `/cliente/envios/[id]` apenas crea su Envío (y gestión en `Cuenta`).
5. **Modo local/CI y credencial cron:** `WEBPUSH_MODE='stub'|'live'` con doble candado (`WEBPUSH_ALLOW_STUB=true`, bloqueado en `VERCEL_ENV=production`) y almacenamiento de `DISPATCH_SECRET`/`dispatch_url` para `pg_cron -> pg_net` en `private.despacho_config`.

## Aprobación

- **Estado:** Aprobada por `@joseferchamorro` (2026-12-01, en conversación); pendiente aprobación de `@hemcaceres` y merge del PR de spec hacia `main` (`DEC-13`).
- **Rama de implementación prevista:** `feat/f-06-outbox-web-push` (recién tras merge del PR de spec en `main`).
