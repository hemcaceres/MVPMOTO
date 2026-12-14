# F-13 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-13` (cobro con la API de Orders de Mercado Pago y prueba de reembolsos con cuenta de prueba). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Relevó la integración actual y la documentación de Checkout Pro via Orders, y redactó la propuesta de [spec.md](spec.md) (`AC-001`..`AC-008`) y [tasks.md](tasks.md) (`T-001`..`T-008`), con la propuesta `DEC-23` en [decisions.md](../../docs/decisions.md). Contrato pendiente de aprobación; sin código, configuración ni despliegue. |
| 2026-12-14 | Aprobación | Owner | `@hemcaceres` | Aprobó la spec en conversación («Estoy de acuerdo, aprobado») y aceptó las dos propuestas (app nueva creada por el agente, una sola feature); pidió al agente mergear el PR #52. Registrado en «Preguntas resueltas» y `DEC-23`. |

## Hallazgos de discovery (2026-12-14)

Observados leyendo `main` @ `632d238` y fuentes externas. No hubo ejecución de pruebas.

- **Integración actual:** [integrations/mercadopago/client.ts](../../integrations/mercadopago/client.ts) usa `Preference` (crear cobro), `Payment` (consultar en el webhook) y `PaymentRefund` (reembolsos del despachador en [modules/despacho/index.ts](../../modules/despacho/index.ts)), SDK `mercadopago` 3.6.2. El webhook ([modules/pagos/webhook.ts](../../modules/pagos/webhook.ts)) sólo procesa el tipo `payment`. `envios.mp_preference_id` y `pagos.mp_preference_id` existen desde la migración `0011`; el webhook pasa `mp_preference_id` vacío (O-05 de `F-09`).
- **App de Mercado Pago:** el conector de Mercado Pago lista la app «motoMandado» como «Checkout Pro (integrated API: preferences)», sin homologar y apta para crear usuarios de prueba (consulta del 2026-12-14). Clasificación: **comprobado** con el conector.
- **Preferencias en retirada:** documentación oficial de Mercado Pago (Checkout Pro via Orders, consultada el 2026-12-14 con la búsqueda de documentación del conector y una búsqueda web): Preferencias sigue soportada, pero las funciones nuevas sólo llegan a Orders; el panel ofrece Orders por defecto y marca Preferencias como «será descontinuada pronto». No se encontró fecha de baja oficial. Clasificación: **comprobado en documentación**, sin fecha.
- **Orders para Checkout Pro:** `POST /v1/orders` con `type: online`, `processing_mode: manual`, `X-Idempotency-Key` obligatorio, `total_amount` igual a la suma de los ítems, `expiration_time` en duración ISO 8601; devuelve `id` (ULID) y `checkout_url`. Reembolso con `POST /v1/orders/{id}/refund` (total sin cuerpo; parcial con transacción y monto; la Order debe estar `processed`). Estados: `created`, `processing`, `processed` (`accredited` o `partially_refunded`), `action_required`, `failed`, `refunded`, `canceled`. Notificaciones por Webhooks con tópico de Orders configurado en el panel. Clasificación: **comprobado en documentación**; el mínimo de `expiration_time` y el nombre exacto del tópico en la notificación (`order` u `orders_v2`, la documentación muestra ambos) se confirman en `T-001`.
- **Cuentas de prueba:** con Checkout Pro y Checkout API via Orders, al crear la app se genera una cuenta de prueba y se valida con las credenciales de prueba de la app; se pueden crear hasta 15 cuentas (vendedor, comprador) del mismo país. Clasificación: **comprobado en documentación**.
- **SDK:** `mercadopago` 3.7.0 (última en npm el 2026-12-14) incluye el cliente `Order` con `create`, `get`, `cancel` y `refund`, y `config.online` con `success_url`, `failure_url`, `pending_url` y `auto_return`. Clasificación: **comprobado** leyendo los tipos del paquete publicado.
