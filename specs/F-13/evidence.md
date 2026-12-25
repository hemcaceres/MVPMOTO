# F-13 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-13` (cobro con la API de Orders de Mercado Pago y prueba de reembolsos con cuenta de prueba). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Relevó la integración actual y la documentación de Checkout Pro via Orders, y redactó la propuesta de [spec.md](spec.md) (`AC-001`..`AC-008`) y [tasks.md](tasks.md) (`T-001`..`T-008`), con la propuesta `DEC-23` en [decisions.md](../../docs/decisions.md). Contrato pendiente de aprobación; sin código, configuración ni despliegue. |
| 2026-12-14 | Aprobación | Owner | `@hemcaceres` | Aprobó la spec en conversación («Estoy de acuerdo, aprobado») y aceptó las dos propuestas (app nueva creada por el agente, una sola feature); pidió al agente mergear el PR #52. Registrado en «Preguntas resueltas» y `DEC-23`. |
| 2026-12-14 | Implementación (`P-03`) | Leader / Developer | Agente de `@hemcaceres` (Claude Code) | Mergeó el PR #52 a pedido de `@hemcaceres` (con `main` actualizado por el PR #50 y CI en verde). Hizo `T-001` (app y webhook en Mercado Pago, Order de prueba) e implementó `T-002`..`T-005`. Autocontrol, no revisión independiente. Sin despliegue. |

## Hallazgos de discovery (2026-12-14)

Observados leyendo `main` @ `632d238` y fuentes externas. No hubo ejecución de pruebas.

- **Integración actual:** [integrations/mercadopago/client.ts](../../integrations/mercadopago/client.ts) usa `Preference` (crear cobro), `Payment` (consultar en el webhook) y `PaymentRefund` (reembolsos del despachador en [modules/despacho/index.ts](../../modules/despacho/index.ts)), SDK `mercadopago` 3.6.2. El webhook ([modules/pagos/webhook.ts](../../modules/pagos/webhook.ts)) sólo procesa el tipo `payment`. `envios.mp_preference_id` y `pagos.mp_preference_id` existen desde la migración `0011`; el webhook pasa `mp_preference_id` vacío (O-05 de `F-09`).
- **App de Mercado Pago:** el conector de Mercado Pago lista la app «motoMandado» como «Checkout Pro (integrated API: preferences)», sin homologar y apta para crear usuarios de prueba (consulta del 2026-12-14). Clasificación: **comprobado** con el conector.
- **Preferencias en retirada:** documentación oficial de Mercado Pago (Checkout Pro via Orders, consultada el 2026-12-14 con la búsqueda de documentación del conector y una búsqueda web): Preferencias sigue soportada, pero las funciones nuevas sólo llegan a Orders; el panel ofrece Orders por defecto y marca Preferencias como «será descontinuada pronto». No se encontró fecha de baja oficial. Clasificación: **comprobado en documentación**, sin fecha.
- **Orders para Checkout Pro:** `POST /v1/orders` con `type: online`, `processing_mode: manual`, `X-Idempotency-Key` obligatorio, `total_amount` igual a la suma de los ítems, `expiration_time` en duración ISO 8601; devuelve `id` (ULID) y `checkout_url`. Reembolso con `POST /v1/orders/{id}/refund` (total sin cuerpo; parcial con transacción y monto; la Order debe estar `processed`). Estados: `created`, `processing`, `processed` (`accredited` o `partially_refunded`), `action_required`, `failed`, `refunded`, `canceled`. Notificaciones por Webhooks con tópico de Orders configurado en el panel. Clasificación: **comprobado en documentación**; el mínimo de `expiration_time` y el nombre exacto del tópico en la notificación (`order` u `orders_v2`, la documentación muestra ambos) se confirman en `T-001`.
- **Cuentas de prueba:** con Checkout Pro y Checkout API via Orders, al crear la app se genera una cuenta de prueba y se valida con las credenciales de prueba de la app; se pueden crear hasta 15 cuentas (vendedor, comprador) del mismo país. Clasificación: **comprobado en documentación**.
- **SDK:** `mercadopago` 3.7.0 (última en npm el 2026-12-14) incluye el cliente `Order` con `create`, `get`, `cancel` y `refund`, y `config.online` con `success_url`, `failure_url`, `pending_url` y `auto_return`. Clasificación: **comprobado** leyendo los tipos del paquete publicado.


## `T-001`: app de prueba y Order de prueba (2026-12-14)

- **App:** creada con el conector de Mercado Pago (`create_application`, Checkout Pro, desarrollo propio, Argentina): «motoEnvios», id `1861771908543151`. La automatización de usuarios de prueba creó la cuenta vendedor de prueba `3921639521` (con su app `2569349822248826`, dueña de las credenciales de prueba) y la compradora de prueba `3921639523`. Las credenciales de producción de la app no están activadas (no se necesitan). Los tokens no se registran.
- **Webhook:** `save_webhook` sobre la app, URL de producción y de prueba `https://app.motoenvios.com.ar/api/mercadopago`, tópico `order`. Mercado Pago generó una clave secreta nueva, visible en el panel de la app; la copia `@hemcaceres` a Amplify en `T-007`. La app vieja «motoMandado» y su webhook no se tocaron.
- **Order de prueba** (`POST /v1/orders` con las credenciales de prueba, cuerpo como el de `construirCuerpoOrderMp`, monto `1500.00`): respuesta `status: created`, `capture_mode: automatic_async`, `checkout_url` en `www.mercadopago.com.ar/checkout/v1/redirect?order_id=…`. `expiration_time` `PT5M` y `PT1M` aceptados tal cual. Sin `retries`, Mercado Pago devuelve `config.online.retries.allowed: false` (un rechazo cerraría la Order); el código pide `true` para que el Particular pueda reintentar (`AC-003`). Las dos Orders se cancelaron (`POST /v1/orders/{id}/cancel` → `canceled`). Ids: `ORDTST01M9S8TN2MBZ2ZSXWBB75ZFRB9`, `ORDTST01M9S8TNKR2B51GAZZ1YR1BSZW`.
- **Pendiente para `T-007`:** forma real de la notificación (`type` y `data.id`) y del reembolso; el webhook acepta `order`, `orders` y `orders_v2`.

## Implementación `T-002`..`T-005` (2026-12-14)

- **Cliente** ([integrations/mercadopago/client.ts](../../integrations/mercadopago/client.ts)): `crearCobroMpLive`, `obtenerCobroMpLive` y `ejecutarReembolsoMpLive` con `Order` del SDK `mercadopago` 3.7.0. El estado del pago sale de la última transacción de pago de la Order, que usa el mismo vocabulario que la API de pagos (`approved`, `rejected`, …), así `procesar_pago_mercadopago` no cambia. Una Order sin transacción de pago se ignora (`200`). El reembolso es total sin cuerpo y parcial con `transactions[{id, amount}]` cuando el monto es menor que lo pagado; el estado del reembolso se normaliza (`processed` → `approved`, `failed` → `rejected`).
- **Datos** (`0025_mp_orders.sql`): `mp_order_id` en `envios` (con `GRANT SELECT` por la regla `VER-F04-01`) y en `pagos`. El webhook manda la Order en `payload_resumen.mp_order_id` y un trigger la copia a la columna en el mismo `INSERT`, así el reembolso que encola la RPC ya la ve. Decisión de implementación: evita cambiar la firma de la RPC que usan muchas pruebas. Sustituye el diseño de la spec («ajuste de `procesar_pago_mercadopago`») con el mismo resultado.
- **Webhook:** procesa `order` (también `orders`/`orders_v2`); `payment` se responde `200` sin efecto (prueba nueva en `tests/f05-rpc.test.ts`). El simulador local firma avisos `order`.
- **Despachador:** reembolsa con `mp_order_id`; en `stub` el id simulado `stub_pay__…` hace de Order. Un pago sin `mp_order_id` (anterior a Orders) queda `fallido` con un detalle que pide reembolsarlo a mano.
- **Pruebas locales:** `tsc --noEmit` y `eslint` sin errores; `tests/f13-mp-orders.test.ts` (nueva, en CI), `tests/f09-mp-detalle.test.ts`, `tests/f10-marca.test.ts` y `tests/f09-config.test.ts` OK. Las suites con Supabase local corren en CI (`T-006`).

## T-007 — Hallazgo en la prueba 1 (2026-12-14)

- El pago de prueba se aprobó en Mercado Pago (cobro de la Order `ORDTST01M9TYB8NXX2PH0HTMA3KZS1TK`, envío `51aa207f…`), pero Mercado Pago **no envió** el aviso `order`: el monitor de Webhooks de la app «motoEnvios» no muestra envíos ni en Prueba ni en Productivo, con la URL y el evento «Order (Mercado Pago)» bien configurados.
- Hipótesis: con cuentas de prueba la Order queda asociada a la aplicación interna del vendedor de prueba, no a «motoEnvios».
- Mitigación: conciliación al volver del checkout. La pantalla de seguimiento, mientras el envío está «Pendiente de pago», llama a `conciliarPagoEnvioAction`, que consulta la Order en Mercado Pago (fuente autoritativa) y la procesa con la misma lógica del webhook (`procesarOrderMp`). Hasta 6 intentos cada 10 s. El webhook sigue siendo el camino principal.
- Con la conciliación desplegada (Amplify implementación 11) la app registró el pago, pero con estado `processed`: la API de Orders informa el pago aprobado como `processed` (y el rechazado como `failed`), no `approved`/`rejected`. Se agrega `normalizarEstadoPagoOrderMp` para traducirlos antes de llamar a `procesar_pago_mercadopago`. Un pago ya guardado como `processed` se actualiza a `approved` en el siguiente aviso o conciliación.
- Prueba 1 (aprobado) OK con envío `e866ac35…` (pasó a `buscando`, pago `approved`); cancelación gratuita en `buscando` → reembolso total por la API de Orders `aprobado` al primer intento. Prueba 2 (rechazado, titular OTHE como invitado) OK con envío `c0a032fe…`: sigue `pendiente_pago`, pago `rejected_by_issuer`, pantalla «El último intento fue rechazado». Nota: con sesión iniciada como comprador de prueba Mercado Pago ignora el titular OTHE y aprueba; hay que pagar como invitado.
- Como el aviso no llega con cuentas de prueba, el pago tardío tampoco se detectaba: la conciliación ahora también corre al abrir un Envío `cancelado` con Order (la RPC lo registra como tardío y encola el reembolso total).

## T-007 — Prueba real en sandbox (2026-12-14, `app.motoenvios.com.ar`, Amplify implementación 13)

Cuentas: vendedor de prueba de la app «motoEnvios» (credenciales en Amplify); pagos como invitado en ventana de incógnito con la Mastercard de prueba de Mercado Pago (titular `APRO` u `OTHE`). Cliente particular de prueba y motociclista de prueba del equipo. Consultas hechas por el agente en Supabase (sin datos personales).

| Prueba | Envío | Resultado en la base | Captura |
| --- | --- | --- | --- |
| AC-001 checkout con Order | — | Checkout Pro abre con `order_id` y el ítem «motoEnvios — Comida $2.500» | `artifacts/ac001-checkout-order.png` |
| AC-002 pago aprobado | `e866ac35…` | Envío `buscando`; pago `approved`/`accredited` 250000 centavos, `mp_order_id` = `ORDTST01M9V28MJN…`, `mp_payment_id` `PAY01…` | `artifacts/ac002-pago-aprobado-buscando.png` |
| AC-003 pago rechazado | `c0a032fe…` | Envío sigue `pendiente_pago`; pago `rejected`/`rejected_by_issuer`; pantalla «El último intento fue rechazado» | `artifacts/ac003-checkout-rechazo.png`, `artifacts/ac003-pago-rechazado.png` |
| AC-004 pago tardío → reembolso total | `023509f9…` | Envío vencido (se forzó con `expirar_envios()` bajando un momento `expiracion_pendiente_pago_minutos` a 1 y restaurándolo a 30 en la misma transacción); pago `approved` con `es_tardio = true`; reembolso 250000 `aprobado` al primer intento | `artifacts/ac004-pago-tardio-cancelado.png` |
| AC-005 cancelación con Cargo → reembolso parcial | `93e430ec…` | Moto de prueba aceptó; el cliente canceló con Cargo 100000; reembolso parcial 150000 `aprobado` al primer intento (`REF01M9V80EJ…`) | — |
| Extra: reembolso total por cancelación gratuita | `e866ac35…` | Cancelado en `buscando`; reembolso 250000 `aprobado` (`REF01M9V2JAZ…`) | — |
| Extra: reembolso total por vencimiento sin moto | `5477612d…` | `expirar_envios` lo canceló a los 10 min; reembolso 250000 `aprobado` | — |

Conclusión: el problema de `F-09` («Unauthorized use of live credentials» al reembolsar) quedó resuelto con el vendedor de prueba y la API de Orders: los cuatro reembolsos de la prueba se aprobaron al primer intento.

Hallazgos durante la prueba (corregidos en PR #63, #64 y #65):

- Mercado Pago **no envía avisos** (`order`) para pagos con el vendedor de prueba: el monitor de Webhooks de la app no registra envíos en Prueba ni Productivo. Mitigación: conciliación al volver del checkout (`conciliarPagoEnvioAction`), también para el pago tardío sobre un Envío cancelado. El webhook sigue siendo el camino principal y queda por confirmar con credenciales productivas antes de cobrar de verdad.
- La API de Orders informa el pago aprobado como `processed` y el rechazado como `failed`; se traducen a `approved` / `rejected` (`normalizarEstadoPagoOrderMp`).
- Con sesión iniciada como comprador de prueba, Mercado Pago ignora el titular `OTHE`; hay que pagar como invitado.

Observaciones para la revisión:

- O-T007-01: tras un pago tardío la pantalla del Envío cancelado dice «El tiempo para pagar venció. No se cobró nada.», aunque hubo cobro y reembolso (texto previo a F-13; se dibujó antes de la conciliación).
- O-T007-02: el envío `51aa207f…` de la primera prueba (antes del PR #64) quedó cancelado con un pago guardado como `processed` y sin reembolso; es sólo dato de prueba.

## Revisión independiente `P-06` (`T-008`), 2026-12-14

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Verificación (`P-06`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar de forma independiente F-13»), que no implementó `F-13` | Contrastó contrato, código de `main` @ `d0f76ea` (PR #54, #63, #64 y #65), pruebas técnicas, CI, la evidencia del PR #66 y la base remota (consultas de sólo lectura). Dictamen: **Aprobado con observaciones**, con dos pendientes (`REV-F13-R01`, `REV-F13-R02`). Sin cambios de código. |

**Dictamen: Aprobado con observaciones.** El cobro con Orders, la traducción de estados y los cuatro caminos de reembolso funcionan y están bien probados. Quedan dos pendientes antes de marcar `F-13` Verificada: que `@hemcaceres` acepte la desviación de `AC-002` (el aviso firmado de Mercado Pago no se vio llegar en sandbox) y completar la guía (`AC-008`). Las observaciones no bloquean.

### Qué se revisó

- **Contrato:** [spec.md](spec.md) aprobada (PR #52). El diff toca lo previsto: `integrations/mercadopago`, `modules/pagos`, `modules/despacho`, `0025_mp_orders.sql`, la pantalla de seguimiento del Cliente (conciliación), pruebas y guía. El trigger de `0025` en lugar de cambiar la firma de la RPC está declarado en la evidencia y da el mismo resultado.
- **AC-001 (cobro con Order):** `construirCuerpoOrderMp` arma `type: online`, `processing_mode: manual`, monto con dos decimales igual al ítem, `external_reference` = id del Envío, URLs de retorno, `expiration_time` con los minutos que le quedan al Envío, `retries.allowed: true` y sin `notification_url`; `crearCobroPagoEnvioAction` guarda `envios.mp_order_id` y redirige al `checkout_url`, con clave de idempotencia por intento. Errores transitorios devuelven el mismo mensaje de reintento. Probado en `tests/f13-mp-orders.test.ts`. Captura [ac001-checkout-order.png](artifacts/ac001-checkout-order.png): ítem «motoEnvios — Comida $2.500». **Cumple.**
- **AC-002 (pago aprobado):** la base remota confirma el envío `e866ac35…` con pago `approved`/`accredited`, 250000 centavos, `pagos.mp_order_id` igual a `envios.mp_order_id` (el trigger funciona) e id de transacción `PAY01…`. La idempotencia está cubierta por la RPC (un pago ya `approved` devuelve `duplicado_idempotente`) y por `tests/f05-rpc.test.ts`. El webhook (firma, tópico `order`, `payment` ignorado, `503` transitorio) está probado en CI. **Pero el aviso firmado de Mercado Pago no llegó nunca en sandbox**: el pago se registró por la conciliación al volver del checkout. Ver `REV-F13-R01`. **Cumple con desviación.**
- **Conciliación al volver del checkout** (`conciliarPagoEnvioAction`): sólo el dueño del Envío (consulta con su sesión y RLS), sólo en `pendiente_pago` o `cancelado`, usa el `mp_order_id` guardado en el servidor (no un dato del navegador) y pasa por la misma `procesarOrderMp` y la misma RPC que el webhook. Revisé que repetirla no duplica nada: con un pago ya `approved` la RPC responde idempotente antes de encolar, y los reembolsos no cambian `pagos.estado`, así que abrir otra vez un Envío cancelado y reembolsado (casos `e866ac35…`, `93e430ec…`, `023509f9…`) no encola un segundo reembolso. Diseño correcto como respaldo.
- **Traducción de estados** (`normalizarEstadoPagoOrderMp`): `processed`/`accredited` → `approved`, `failed` → `rejected`, `canceled`/`expired` → `cancelled`, `created`/`processing`/`action_required` → `pending`. Coincide con lo observado en `T-007` y con la spec, salvo `processing` → `pending` (la spec decía `in_process`): sin efecto, la app no distingue `in_process`. El reembolso usa `normalizarEstadoReembolsoMp` (`processed`/`refunded` → `approved`, `failed` → `rejected`). **Correcto.**
- **AC-003 (rechazado):** envío `c0a032fe…` sigue con pago `rejected`/`rejected_by_issuer`, sin reembolso (base remota). Capturas del PR #66. **Cumple.**
- **AC-004 (pago tardío):** envío `023509f9…`, pago `approved` con `es_tardio = true`, reembolso `pago_tardio` 250000 `aprobado` al primer intento con id `REF01…` (base remota). `config.expiracion_pendiente_pago_minutos` volvió a 30. No se consultó en Mercado Pago que la Order figure `refunded` (el token del conector es de otra app); el id de reembolso devuelto por Mercado Pago alcanza. **Cumple.**
- **AC-005 (Cargo, parcial):** envío `93e430ec…`, reembolso `cancelacion_aceptado` 150000 de 250000 `aprobado` al primer intento (base remota); `construirCuerpoReembolsoMp` manda la transacción y el monto sólo cuando es parcial (probado). Sin captura y sin consultar `partially_refunded` en Mercado Pago, por lo mismo que AC-004. **Cumple.**
- **AC-006 (seguridad):** validación `x-signature` sin cambios (401 con firma inválida, vencida o con otro id, probado); `MP_MODE` fail-closed y `stub` bloqueado en producción sin cambios; `tests/f09-bundle-secrets.ts` corre en CI; ni la evidencia ni la base guardan tokens. **Cumple.**
- **AC-007 (regresión):** `pr-checks` en verde en los PR #54 ([run](https://github.com/hemcaceres/MVPMOTO/actions/runs/49323571042)), #63 ([run](https://github.com/hemcaceres/MVPMOTO/actions/runs/49367454287)), #64 ([run](https://github.com/hemcaceres/MVPMOTO/actions/runs/49371351795)) y #65 ([run](https://github.com/hemcaceres/MVPMOTO/actions/runs/49383307224)), con `tests/f13-mp-orders.test.ts`, `test:rls` y `test:e2e`. No se relajaron pruebas. **Cumple.**
- **AC-008 (guía):** la sección «Mercado Pago con la API de Orders (F-13)» de [docs/despliegue.md](../../docs/despliegue.md) está bien para crear la app, el webhook, las variables y volver atrás, sin secretos. Le faltan los hallazgos de `T-007`. Ver `REV-F13-R02`. **Cumple parcialmente.**

### Pendientes antes de marcar Verificada

- **REV-F13-R01 — El aviso de Mercado Pago no se vio llegar (`AC-002`).** **Cerrada 2026-12-15:** `@hemcaceres` aceptó la desviación en la tarjeta de decisión del hilo de revisión («Sí, acepto»): el aviso se comprueba con credenciales productivas antes de cobrar de verdad, como condición de la feature de paso a producción. La spec pide que llegue una notificación firmada del tópico de Orders. Con el vendedor de prueba Mercado Pago no envió ninguna, así que la firma de los avisos de Orders (incluido el id en minúsculas del manifiesto) sólo está probada con avisos simulados. La conciliación cubre la prueba, pero sólo corre cuando el Cliente tiene abierta la pantalla del Envío. Propuesta: `@hemcaceres` acepta la desviación para el sandbox y queda como condición de la feature de paso a producción comprobar que el aviso llega con credenciales productivas antes de cobrar de verdad. Si no la acepta, `F-13` sigue en verificación hasta tener una forma de ver el aviso en sandbox.
- **REV-F13-R02 — Completar la guía (`AC-008`).** **Cerrada 2026-12-14:** el hilo que construyó la corrigió en el PR #66 (commit `98ea784`); revisé que cubre los cuatro puntos (a)..(d). Corrección de documentación (`P-07`) por el hilo que construyó: (a) para probar el rechazo con `OTHE` hay que pagar **como invitado**, no con sesión de la compradora de prueba (la guía dice lo contrario); (b) con cuentas de prueba Mercado Pago no manda avisos y el pago se registra por la conciliación al volver a la pantalla del Envío; el pago tardío se detecta al abrir el Envío cancelado; (c) la sección «Humo» dice «sólo el webhook crea esas filas», ya no es así; (d) cómo se forzó el vencimiento en `T-007` (`expirar_envios()` con el mínimo en 1 y restaurado).

### Observaciones (no bloquean)

- **REV-F13-O01 — Texto «No se cobró nada» tras un pago tardío (`O-T007-01`).** No es sólo un dibujo previo a la conciliación: en [seguimiento-vivo-client.tsx](../../app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx) la rama del Envío vencido en `pendiente_pago` no mira si hay reembolso, así que el texto sigue diciendo «No se cobró nada» aunque hubo cobro y devolución. Viene de `F-05`. Corregir como `ERR-…` aparte antes de cobrar de verdad (por ejemplo «Pagaste después de que venció el tiempo. Te devolvimos la plata.»).
- **REV-F13-O02 — Envío `51aa207f…` (`O-T007-02`).** Sigue con el pago guardado `processed` y sin reembolso (base remota). Leyendo el código: si el Particular de prueba abre ese Envío, la conciliación lo registra como pago tardío y encola el reembolso total, que es lo correcto porque el pago de prueba sí se cobró. Se puede dejar así o abrirlo una vez para limpiarlo. Es dinero de prueba.
- **REV-F13-O03 — Respaldo sólo desde el navegador.** Si en producción el aviso fallara y el Cliente no vuelve a la pantalla, el pago no se registra y un pago tardío no se devuelve. Recomendación para la feature de producción: una conciliación del lado del servidor (por ejemplo en el despachador, para Envíos `pendiente_pago` o recién `cancelado` con `mp_order_id`).
- **REV-F13-O04 — Sólo se guarda la última Order.** Cada «Pagar» crea una Order nueva y pisa `envios.mp_order_id`. Si el Cliente paga la Order anterior desde otra pestaña, sólo el aviso la registra; la conciliación no la ve.
- **REV-F13-O05 — Formato de evidencia.** Capturas de escritorio recortadas, no 390×844; `AC-005` sin captura; el estado de la Order en Mercado Pago (`refunded` / `partially_refunded`) no se consultó. Lo compensa la base remota con ids de reembolso de Mercado Pago. Se acepta.
- **REV-F13-O06 — Reembolsos viejos `fallido`.** Quedan cuatro reembolsos de `F-09` (2026-12-11 a 2026-12-13, integración de Preferencias, «Unauthorized use of live credentials») sin `mp_order_id`. Si se reintentan desde el panel de `F-08` fallarán con el aviso de reembolso manual. Dinero de prueba; no hace falta tocarlos.
- **REV-F13-O07 — Detalles de código.** En `integrations/mercadopago/client.ts` quedó un comentario de documentación huérfano sobre `normalizarEstadoPagoOrderMp` (pertenece a `pagoDesdeOrderMp`). Sin efecto.

### Cierre de la revisión (2026-12-15)

`REV-F13-R01` aceptada por `@hemcaceres` y `REV-F13-R02` corregida en el PR #66 (`98ea784`). **Dictamen final: Aprobado.** Las observaciones `REV-F13-O01`..`O07` quedan como seguimiento fuera de `F-13`; antes de cobrar de verdad conviene resolver `O01` (texto tras pago tardío) y `O03` (conciliación del lado del servidor), junto con la comprobación del aviso de `R01`. El estado Verificada en el catálogo lo marca el hilo que construyó.

## `ERR-F13-01` — «No se cobró nada» después de un pago tardío (2026-12-24)

- **Origen:** `O-T007-01` / `REV-F13-O01`; pedido de `@hemcaceres` del 2026-12-24.
- **Síntoma:** en [seguimiento-vivo-client.tsx](../../app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx), un Envío vencido en `pendiente_pago` mostraba «El tiempo para pagar venció. No se cobró nada.» aunque el pago había entrado tarde y se devolvía. Además, al abrir el Envío cancelado se conciliaba la Order pero no se volvía a leer el reembolso.
- **Cambio:** si el último reembolso tiene `motivo = 'pago_tardio'`, el título dice «Pagaste después de que venció el tiempo.» seguido de «Te devolvimos la plata.» (`aprobado`), «Te vamos a devolver la plata.» (`pendiente`) o «Tuvimos una demora con la devolución; nuestro equipo la está revisando.» (`fallido`/`rechazado`). Después de conciliar un Envío cancelado se refresca el seguimiento. Sin pago tardío, el texto «No se cobró nada.» queda igual.
- **Comprobación local (autocontrol):** `tsc --noEmit` y `eslint` limpios. Falta la prueba en producción con un pago tardío de prueba y la revisión independiente (`T-010`).
- **Remoto (2026-12-24):** publicado en Amplify implementación 23 (`main` en `449973d`, PR #89). Falta la prueba en producción con un pago tardío de prueba (necesita que `@hemcaceres` pague con el comprador de prueba) y la revisión independiente `T-010`.

### Revisión independiente `T-010` de `ERR-F13-01` (2026-12-24)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-24 | Verificación (`P-06`) de `ERR-F13-01` | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar arreglos de precio y pago tardío»), que no implementó, corrigió ni desplegó el arreglo | Revisó el diff de `seguimiento-vivo-client.tsx` en `f28cb6d` (PR #89, `main` `449973d`), la CI del merge y en Supabase remoto (sólo lectura) el `CHECK` de `reembolsos.motivo`, `obtener_envio_cliente` y `procesar_pago_mercadopago`. No abrió la app. Dictamen: **Aprobado en código; falta la prueba en producción.** Sin cambios de código. |

**Comprobado:**

- `pago_tardio` es un valor válido de `reembolsos.motivo` en remoto, y `procesar_pago_mercadopago` crea ese reembolso (estado `pendiente`) cuando el pago aprobado llega con el Envío ya `cancelado`.
- `obtener_envio_cliente` devuelve `reembolso_motivo` y `reembolso_estado` del último reembolso; `refrescarSeguimiento` los actualiza en el estado de la pantalla.
- La condición `esPagoTardio` se evalúa antes que «El tiempo para pagar venció. No se cobró nada.», queda fuera de `esCanceladoConCargo` y oculta la línea de cargo. Los tres textos (`aprobado`, `fallido`/`rechazado`, resto) cubren todos los estados posibles del reembolso. Sin pago tardío, el texto anterior no cambia.
- Al abrir un Envío `cancelado` se concilia la Order y después se vuelve a leer el seguimiento (`.then(() => refrescarSeguimiento())`); el error se sigue ignorando como antes. Dependencias del `useEffect` correctas.
- CI del merge `449973d` en verde.

**Pendiente para cerrar `T-009`/`T-010`:** la prueba en producción con un pago tardío del comprador de prueba (la coordina el hilo «Ocultar precios y corregir pagos tardíos»). El revisor confirma el cierre cuando esté transcripta acá.

**Observación (no bloquea):**

- **REV-ERR-F13-01-O01 — Texto cuando el Cliente canceló antes de pagar.** `procesar_pago_mercadopago` marca como tardío cualquier pago que llega con el Envío `cancelado`, también si el Particular canceló él mismo en `pendiente_pago` y después terminó el pago en Mercado Pago. En ese caso la pantalla dirá «Pagaste después de que venció el tiempo», que no es exacto (el comentario del código ya lo reconoce). Opcional: usar `cancelacionMotivo` para decir «Pagaste después de cancelar el envío. …».
- **`REV-ERR-F13-01-O01` corregida (2026-12-24):** el pago tardío también se registra cuando el Particular canceló en `pendiente_pago` y después terminó de pagar, así que «Pagaste después de que venció el tiempo» no siempre era exacto. El título pasa a «Tu pago llegó cuando el envío ya estaba cancelado.» + el mismo texto según el reembolso, que vale para los dos casos. Autocontrol: `tsc` y `eslint` limpios.

### Confirmación del revisor: `REV-ERR-F13-01-O01` cerrada (2026-12-25)

El revisor de `T-010` revisó el PR #93 (`ffa722e`): los tres textos ahora dicen «Tu pago llegó cuando el envío ya estaba cancelado.» seguido del estado de la devolución, que es correcto tanto si venció el tiempo como si el Particular canceló antes de pagar. **`REV-ERR-F13-01-O01`: cerrada.** Para cerrar `T-009`/`T-010` sólo falta la prueba en producción con un pago tardío del comprador de prueba.

### `ERR-F13-01` — Prueba en producción (2026-12-25, Developer, agente del hilo «Ocultar precios y corregir pagos tardíos»)

- **Entorno:** `https://app.motoenvios.com.ar`, Amplify implementación 24 (`main` con PR #89, #92, #93, #94), cuenta Particular de prueba de `@hemcaceres`, app MP de prueba «motoEnvios».
- **Escenario:** el agente creó desde el Chrome de `@hemcaceres` un Envío Particular en Posadas ($ 2.500, `65732e78-…`) y llegó a la pantalla de Mercado Pago sin pagar. Para no esperar 30 minutos, adelantó `creado_en` 31 minutos sólo en ese Envío y ejecutó `expirar_envios()` → `cancelado` («Expiración automática de pago pendiente»). Después `@hemcaceres` pagó en incógnito como invitado con la tarjeta de prueba (la Order seguía vigente).
- **Resultado en base:** `pagos` = `approved` 250000; `reembolsos` = `pago_tardio` 250000, `aprobado`.
- **Resultado en pantalla (escritorio, recorte sin datos personales):** al abrir el Envío, «Tu pago llegó cuando el envío ya estaba cancelado. Te vamos a devolver la plata.» ([err-f13-01-prod-reembolso-pendiente.jpg](artifacts/err-f13-01-prod-reembolso-pendiente.jpg)); al recargar con el reembolso aprobado, «… Te devolvimos la plata.» ([err-f13-01-prod-reembolso-aprobado.jpg](artifacts/err-f13-01-prod-reembolso-aprobado.jpg)). Ya no aparece «No se cobró nada.». **OK.**
- **Nota:** un primer intento (`f62d78ca-…`) no cobró: el pago se hizo en la ventana normal de Chrome, con una cuenta real de Mercado Pago, y Mercado Pago lo rechaza contra un vendedor de prueba («Una de las partes … es de prueba»). Ese Envío queda `cancelado` sin pago; su pantalla dice correctamente «No se cobró nada.».

### Revisión independiente `T-010`: dictamen final (2026-12-25)

El revisor de `T-010` (agente del hilo «Revisar arreglos de precio y pago tardío», que no implementó el arreglo) comprobó la prueba en producción:

- **Base remota (sólo lectura):** el Envío `65732e78-fe7a-49a6-99f2-8d9ec8ce17d3` está `cancelado`, Particular, $ 2.500. Tiene un pago `approved` de 250000 con `es_tardio = true` y un reembolso `pago_tardio` `aprobado` de 250000. Coincide con lo registrado arriba.
- **Capturas:** [err-f13-01-prod-reembolso-pendiente.jpg](artifacts/err-f13-01-prod-reembolso-pendiente.jpg) muestra «Tu pago llegó cuando el envío ya estaba cancelado. Te vamos a devolver la plata.» y [err-f13-01-prod-reembolso-aprobado.jpg](artifacts/err-f13-01-prod-reembolso-aprobado.jpg), «… Te devolvimos la plata.». No aparece «No se cobró nada» ni la línea de cargo. Es el texto del PR #93.
- Adelantar `creado_en` en un único Envío de prueba para forzar el vencimiento es aceptable: la ruta que se probó (pago tardío, reembolso y pantalla) es la real.

**Dictamen final de `ERR-F13-01`: Aprobado.** `REV-ERR-F13-01-O01` ya estaba cerrada. Sin pendientes del revisor.
