# F-13 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | App de prueba «motoEnvios» (Checkout Pro, API de Orders) creada en Mercado Pago, con cuenta vendedor y compradora de prueba de Argentina y webhook del tópico Orders hacia `https://app.motoenvios.com.ar/api/mercadopago`. Comprobado con una Order de prueba creada a mano: cuerpo aceptado, `checkout_url`, vencimiento mínimo admitido y forma de la notificación. | AC-001, AC-002 | Ids de app y Order de prueba (sin tokens) y notas en `evidence.md`. | Hecha 2026-12-14: app `1861771908543151` creada con el conector, webhook tópico `order`, Order de prueba creada y cancelada (ver evidencia). La forma real de la notificación se confirma en `T-007` |
| T-002 | SDK `mercadopago` 3.7.0 y cliente de Orders en `integrations/mercadopago` (crear, obtener, reembolsar total y parcial), traducción de estados, `stub` adaptado. | AC-001, AC-003..AC-006 | Pruebas técnicas con el cliente simulado. | Hecha localmente 2026-12-14: `integrations/mercadopago` con `Order` (SDK 3.7.0), `tests/f13-mp-orders.test.ts` OK; CI en `T-006` |
| T-003 | Migración `0025`: `mp_order_id` en `envios` y `pagos` y `procesar_pago_mercadopago` ajustada; tipos de base regenerados. | AC-002, AC-004 | `tests/f05-rpc.test.ts` y `test:rls` en verde. | Hecha localmente 2026-12-14: `0025_mp_orders.sql` (columnas, `GRANT`, trigger que copia `mp_order_id` desde `payload_resumen`, sin cambiar la firma de la RPC) y tipos; se comprueba en CI |
| T-004 | Acción de pago, webhook (tópico Orders, `payment` ignorado) y despachador de reembolsos usando la Order. | AC-001..AC-006 | Pruebas técnicas del webhook y de `tests/f06-outbox.test.ts`. | Hecha localmente 2026-12-14: acción `crearCobroPagoEnvioAction`, webhook sólo tópico Orders, despachador con `mp_order_id`; pruebas en CI |
| T-005 | Guía de Mercado Pago en `docs/despliegue.md` actualizada, sin secretos, con vuelta atrás. | AC-008 | Revisión en `P-06`. | Hecha 2026-12-14: sección «Mercado Pago con la API de Orders (F-13)»; la revisa `T-008` |
| T-006 | Regresión: CI `pr-checks` en verde. | AC-007 | Enlace al run sobre el sha del PR de implementación. | Pendiente |
| T-007 | Despliegue confirmado por `@hemcaceres` (variables nuevas en Amplify, migración en Supabase) y prueba real en sandbox: pago aprobado, rechazado, reembolso total por pago tardío y parcial por cancelación con Cargo. | AC-001..AC-005 | Capturas `ac00x-*.png` (390×844) en `artifacts/` y consultas transcritas sin datos personales. | Pendiente |
| T-008 | Revisión independiente `P-06` por otro agente que no haya implementado, correcciones `P-07` y confirmación del resultado vigente. | AC-001..AC-008 | Dictamen y hallazgos en `evidence.md` y en el PR. | Pendiente |

Dependencias: T-001 condiciona T-002 (datos reales del vencimiento y la notificación) y T-007. T-002 y T-003 condicionan T-004. T-004 y T-005 condicionan T-006. T-006 condiciona T-007. T-007 condiciona T-008.
