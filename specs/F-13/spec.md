# F-13 — Cobro con la API de Orders de Mercado Pago y prueba de reembolsos con cuenta de prueba

## Origen y necesidad

- **Pedido:** `@hemcaceres` en conversación el 2026-12-14: trabajar el seguimiento de la revisión de `F-10` sobre Mercado Pago: (a) migrar el cobro de la API de Preferencias (Checkout Pro) a la API de Orders, y (b) volver a probar los reembolsos automáticos con una cuenta vendedor de prueba.
- **Antecedentes:**
  - [F-05](../F-05/spec.md) definió el cobro con Checkout Pro, el webhook firmado (HMAC), la expiración y la cola de reembolsos. [F-06](../F-06/spec.md) ejecuta los reembolsos desde el despachador. [F-08](../F-08/spec.md) permite reintentar un reembolso `fallido`.
  - En `F-09` el reembolso automático de un pago tardío fue rechazado por Mercado Pago con «Unauthorized use of live credentials». La causa fue no usar una cuenta vendedor de prueba. `@hemcaceres` lo aceptó como limitación conocida el 2026-12-12 y quedó pendiente repetir la prueba ([F-09/evidence.md](../F-09/evidence.md), seguimiento O-05 y siguiente acción del [catálogo](../index.md)).
  - Mercado Pago marca la API de Preferencias como *legacy*: sigue soportada, sin fecha de baja publicada, pero las funciones nuevas sólo llegan a Orders, y el panel de desarrolladores ofrece Orders por defecto al crear una app de Checkout Pro. Fuente: documentación oficial «Checkout Pro via Orders», consultada el 2026-12-14 (ver «Hallazgos de discovery» en [evidence.md](evidence.md)).
- **Actores y necesidad:**
  - **Particular:** paga su Envío igual que hoy (redirección a Mercado Pago y vuelta a la app). No debe notar el cambio salvo, quizás, la pantalla de Mercado Pago.
  - **Equipo de motoEnvios:** necesita una integración que no dependa de una API en retirada, y comprobar de punta a punta que la devolución automática funciona antes de cobrar de verdad.

## Alcance y exclusiones

- **Incluye:**
  1. **App de prueba nueva en Mercado Pago** llamada «motoEnvios», producto Checkout Pro con **API de Orders** (`DEC-23`). La app actual «motoMandado» quedó atada a Preferencias y conserva el nombre viejo. Se usan las **credenciales de prueba** de la app nueva y su **cuenta de prueba** (vendedor) y una cuenta compradora de prueba del mismo país. El webhook de la app nueva apunta a `https://app.motoenvios.com.ar/api/mercadopago` con el tópico **Orders** y su propia clave secreta.
  2. **Crear el cobro como Order** (`POST /v1/orders`, `type: online`, `processing_mode: manual`) en lugar de una preferencia, con: monto, un ítem con el título de marca actual, `external_reference` = id del Envío, email del pagador si existe, URLs de retorno a la pantalla del Envío, vencimiento alineado con `expiracion_pendiente_pago_minutos` y clave de idempotencia por intento. El Particular se redirige al `checkout_url` que devuelve Mercado Pago.
  3. **Webhook:** procesar notificaciones del tópico de Orders. Con la misma validación de firma de hoy (fail-closed), se consulta la Order a Mercado Pago (`GET /v1/orders/{id}`) y se traduce su estado al estado de pago que ya entiende `procesar_pago_mercadopago`. Las notificaciones de tipo `payment` (de la integración vieja) se responden `200` sin efecto.
  4. **Reembolsos:** el despachador reembolsa con `POST /v1/orders/{id}/refund` (total, o parcial indicando la transacción y el monto cuando hay Cargo de cancelación), con la misma `idempotency_key` de la cola. Se conserva la clasificación de errores de hoy (transitorio, rechazado, fallido) y el detalle sin secretos de `F-09`.
  5. **Datos:** guardar el id de la Order en el Envío y en el pago (migración nueva `0025`), además del id de la transacción de pago. Cierra el seguimiento O-05 de `F-09` (`mp_preference_id` vacío). Los datos de pagos anteriores no se modifican.
  6. **Modo `stub`** local y las pruebas técnicas (`tests/f05-rpc.test.ts`, `tests/f06-outbox.test.ts`, `tests/f09-mp-detalle.test.ts` y las que correspondan) adaptados a Orders sin relajar lo que comprueban.
  7. **SDK** `mercadopago` de `3.6.2` a `3.7.0` (versión fija), que trae el cliente de Orders con `checkout_url` y reembolso.
  8. **Prueba real en sandbox** sobre `app.motoenvios.com.ar` con las cuentas de prueba: pago aprobado, pago rechazado, y los dos caminos de reembolso automático (pago tardío sobre Envío vencido y cancelación con Cargo, reembolso parcial).
  9. **Guía:** [docs/despliegue.md](../../docs/despliegue.md) actualizada (app nueva, tópico Orders, variables, cuentas de prueba, cómo volver atrás) sin valores secretos.

- **Excluye:**
  - Credenciales de producción y cobros reales. La cuenta de Mercado Pago propia de motoEnvios llega antes de producción y es otra feature.
  - Checkout API o Bricks (pago dentro de la app con tarjeta). Se mantiene la redirección a Mercado Pago.
  - Cancelar la Order en Mercado Pago cuando el Envío vence: la Order vence sola con `expiration_time` y, si igual llega un pago tardío, ya se reembolsa (`F-05 AC-002`).
  - Cambios en las reglas de negocio de pagos, cancelaciones, cargos o liquidaciones (`F-05`, `F-07`, `F-08`) y en las pantallas, salvo lo mínimo para usar `checkout_url`.
  - Medición de calidad y homologación de la app en Mercado Pago (se hace al pasar a producción).
  - Borrar la app vieja «motoMandado». Queda sin uso; borrarla es opcional y lo decide `@hemcaceres` después de la aceptación.

## Comportamiento y aceptación

- **AC-001** — Cobro con Order:
  - Condición: un Particular con un Envío en `pendiente_pago` toca «Pagar».
    - Resultado: la app crea una Order (no una preferencia), guarda su id en el Envío y redirige al `checkout_url` de Mercado Pago, que muestra el ítem con el nombre de marca y el monto del Envío.
    - Resultado: si Mercado Pago falla de forma transitoria, el Particular ve el mismo mensaje de reintento que hoy y no queda una Order duplicada por el mismo intento.
- Comprobación prevista de AC-001: prueba técnica del cuerpo de la Order (monto en pesos con dos decimales igual al del ítem, `external_reference`, URLs de retorno, vencimiento, idempotencia) con el cliente simulado; interacción real en sandbox con captura `ac001-*.png` (390×844).

- **AC-002** — Pago aprobado:
  - Condición: la cuenta compradora de prueba paga con una tarjeta de prueba aprobada.
    - Resultado: llega una notificación firmada del tópico de Orders a `/api/mercadopago`, el Envío pasa de `pendiente_pago` a `buscando` y el registro de `pagos` queda `approved` con el id de la Order y el de la transacción.
    - Resultado: el Particular vuelve a la pantalla de su Envío en `app.motoenvios.com.ar`.
    - Resultado: una segunda notificación de la misma Order no duplica nada (idempotencia).
- Comprobación prevista de AC-002: prueba técnica del webhook (firma válida e inválida, tópico Orders, tópico `payment` ignorado, duplicado, falla transitoria `503`); interacción real con capturas `ac002-*.png` y consulta a `pagos` transcrita sin datos personales.

- **AC-003** — Pago rechazado:
  - Condición: la cuenta compradora paga con una tarjeta de prueba que Mercado Pago rechaza.
    - Resultado: el Envío sigue en `pendiente_pago`, el Particular puede volver a intentar y no se encola ningún reembolso.
- Comprobación prevista de AC-003: prueba técnica de la traducción de estados de la Order; interacción real con captura `ac003-*.png`.

- **AC-004** — Reembolso automático de pago tardío:
  - Condición: un Envío vence en `pendiente_pago` y después se aprueba el pago de su Order (por ejemplo, con un vencimiento configurado corto para la prueba).
    - Resultado: se encola un reembolso total, el despachador lo ejecuta con la API de Orders y el reembolso queda `aprobado` en la base. La Order figura `refunded` en Mercado Pago. No aparece «Unauthorized use of live credentials».
- Comprobación prevista de AC-004: prueba técnica del reembolso total (cuerpo, idempotencia, clasificación de errores) con el cliente simulado; prueba real en sandbox con la consulta a `reembolsos` y `tareas_salientes` transcrita y el estado de la Order consultado a Mercado Pago.

- **AC-005** — Reembolso parcial por cancelación con Cargo:
  - Condición: el Particular cancela un Envío pagado en `aceptado` y acepta el Cargo de cancelación.
    - Resultado: se reembolsa el pago menos el Cargo, en un reembolso parcial sobre la transacción de la Order, y queda `aprobado`. La Order sigue `processed` con detalle `partially_refunded`.
- Comprobación prevista de AC-005: prueba técnica del reembolso parcial; prueba real en sandbox como en AC-004.

- **AC-006** — Seguridad y configuración:
  - Resultado: la firma del webhook se sigue validando con `MP_WEBHOOK_SECRET` y rechaza (`401`) notificaciones sin firma, con firma vieja o con otro id. `MP_MODE` sigue siendo fail-closed y el `stub` sigue bloqueado con `APP_ENV=production`.
  - Resultado: el access token no aparece en el bundle del navegador, en logs ni en la evidencia.
- Comprobación prevista de AC-006: pruebas técnicas existentes adaptadas y el chequeo de secretos del bundle de `F-09`.

- **AC-007** — Regresión: `typecheck`, `lint`, `build`, las suites técnicas, `test:rls` y `test:e2e` siguen en verde en CI (incluido el recorrido de pago con `stub`).
- Comprobación prevista de AC-007: enlace al run de `pr-checks` sobre el sha del PR de implementación.

- **AC-008** — Guía reproducible: una persona distinta del implementador puede seguir la sección de Mercado Pago de [docs/despliegue.md](../../docs/despliegue.md) para crear la app, configurar el webhook, cargar las variables y repetir la prueba con cuentas de prueba, sin valores secretos, incluida la vuelta atrás.
- Comprobación prevista de AC-008: el revisor independiente la contrasta con lo configurado durante `P-06`.

## Diseño y dependencias

- **Integración:** [integrations/mercadopago/client.ts](../../integrations/mercadopago/client.ts) cambia `Preference`, `Payment` y `PaymentRefund` por el cliente `Order` del SDK. Las funciones públicas de [integrations/mercadopago/index.ts](../../integrations/mercadopago/index.ts) se renombran según lo que hacen (crear cobro, obtener cobro, reembolsar) y mantienen el corte `stub`/`live`.
- **Traducción de estados** de la Order al estado de pago que usa `procesar_pago_mercadopago` (sin cambiar sus reglas): `processed`/`accredited` → `approved`; `processing` → `in_process`; `created` y `action_required` → `pending`; `failed` → `rejected`; `canceled` y vencida → `cancelled`; `refunded` y `processed`/`partially_refunded` → no cambian el Envío (el reembolso ya lo lleva la cola). Se valida contra la documentación de estados en `T-001`.
- **Datos (migración `0025`):** columnas `mp_order_id` en `envios` y `pagos` (texto, nulas para lo histórico) y ajuste de `procesar_pago_mercadopago` para recibir y guardar el id de la Order. `pagos.mp_payment_id` pasa a guardar el id de la transacción de pago de la Order. El despachador lee `mp_order_id` para reembolsar; si un pago histórico no lo tiene, el reembolso queda `fallido` con detalle claro y se puede resolver desde el panel de `F-08`.
- **Vencimiento:** `expiration_time` en duración ISO 8601 calculada con los minutos que le quedan al Envío. Si Mercado Pago exige un mínimo mayor, se usa ese mínimo y el pago tardío se reembolsa como hoy. Se comprueba en `T-001`.
- **Webhook:** misma ruta `/api/mercadopago`. Mercado Pago avisa con el id de la Order en `data.id` y el mismo esquema de firma `x-signature`. Ya no se manda `notification_url` por pedido: el webhook se configura en el panel de la app.
- **Variables:** `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` cambian a los de la app nueva. No hay variables nuevas.
- **Orden de cambio** para no cortar el cobro: (1) crear la app nueva y su webhook; (2) mergear y desplegar el código con las variables nuevas en el mismo redeploy; (3) probar. Entre (2) y (3) los pagos de preferencias viejas sin terminar se ignoran (hoy sólo hay cuentas de prueba).
- **Vuelta atrás:** redeploy del commit anterior con las variables de la app «motoMandado». La columna nueva no estorba al código viejo.
- **Dependencias:** `F-05`, `F-06`, `F-08` y `F-09` Verificadas. `F-12` (varias ciudades) puede cambiar cómo se lee `config` en [modules/pagos/actions.ts](../../modules/pagos/actions.ts); se coordina con ese hilo antes de implementar.

## Preguntas abiertas

1. **¿Quién crea la app nueva en Mercado Pago?** Propuesta: el agente la crea con el conector de Mercado Pago (que ya opera sobre la cuenta de `@hemcaceres`) y configura su webhook; `@hemcaceres` sólo copia la clave secreta y el access token de prueba a Amplify, guiado paso a paso. Alternativa: lo hace `@hemcaceres` en el panel, guiado.
2. **¿Una feature o dos?** Propuesta: una sola. La re-prueba de reembolsos con la integración vieja exigiría preparar cuentas de prueba que la migración igual reemplaza; con Orders, la app nueva trae su cuenta de prueba y las credenciales de prueba sirven para reembolsar. Si la migración se trabara, `T-007` puede hacerse sobre la integración vieja.
