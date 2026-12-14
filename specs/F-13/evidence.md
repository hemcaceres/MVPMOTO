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
