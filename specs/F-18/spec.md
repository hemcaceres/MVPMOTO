# F-18 — Devoluciones y contracargos de pagos de cuenta corriente

## Origen y necesidad

- **Origen:** observaciones de la revisión independiente final de `F-17` (`T-008`, PR #87): `REV-F17-O05` (si Mercado Pago devuelve o contracarga un pago de cuenta corriente ya acreditado, nada revierte el asiento `pago_cuenta_corriente`) y `REV-F17-O03` (con «Pagar mi cuenta» se pueden pagar envíos en curso; si después se cancelan, lo pagado queda como saldo a favor sin forma de devolverlo). El 2026-12-25 `@hemcaceres` pidió resolverlo antes de cobrar plata real: «la aplicación debería estar lista y preparada para avanzar» cuando esté la cuenta de Mercado Pago de motoEnvios.
- **Actores y necesidad:**
  - **Administrador:** que la deuda de cada Comercio sea la real aunque Mercado Pago devuelva un pago o el Comercio lo desconozca con su tarjeta, y enterarse en el momento.
  - **Comercio:** ver en «Gasto» por qué su deuda volvió a subir.
- **Hoy (ya construido):**
  - Al aprobarse un pago de «Pagar mi cuenta», `procesar_pago_cuenta_corriente_mp` (`0034`) registra un asiento `pago_cuenta_corriente` (`haber`), marca Pagados los meses cubiertos y puede reactivar la cuenta. Si después llega un aviso del mismo pago con otro estado, la función lo descarta porque el pago ya está `aprobado`.
  - La Order de Mercado Pago informa `refunded` (devuelto todo), `processed` / `partially_refunded` (devuelto una parte) y `charged_back` (contracargo: `in_process` en disputa, `settled` liquidado, `reimbursed` devuelto al pagador). Fuente: [estados de la order](https://www.mercadopago.com.ar/developers/es/docs/checkout-api-orders/payment-management/status/order-status).
  - «Pagar mi cuenta» acepta hasta el saldo deudor, que incluye los envíos en curso (`F-17`, AC-003).

## Alcance y exclusiones

- **Incluye:**
  1. **Devolución total o parcial de un pago de cuenta corriente:** cuando la Order de un pago ya acreditado aparece devuelta (aviso de Mercado Pago o consulta al volver), se registra en el libro un asiento nuevo de devolución (`debe`) por lo devuelto. Con varias devoluciones parciales se registra sólo la diferencia nueva, sin duplicar. La deuda del Comercio sube, los meses que dejan de estar cubiertos vuelven a Pendiente o Facturado, y se aplican las reglas de `F-17` (tope, vencimiento y pausa automática) con la deuda nueva.
  2. **Contracargo:** cuando la Order aparece en `charged_back`, se descuenta todo el pago en el momento, aunque la disputa siga abierta (P-01). Si la disputa se resuelve a favor de motoEnvios, el Admin lo corrige con un ajuste manual (ya existe).
  3. **Avisos:** push y mail al Admin («Mercado Pago devolvió / contracargó un pago de cuenta corriente de X por $Y») y aviso al Comercio con su deuda nueva. En «Gasto» el Comercio ve cuánto le devolvió Mercado Pago y que ese monto volvió a su deuda; en el libro el asiento se anota como «Devolución de pago» o «Contracargo», y el panel de Admin muestra la deuda ya actualizada.
  4. **«Pagar mi cuenta» sólo sobre lo terminado (`REV-F17-O03`, P-02):** el monto máximo pasa a ser la deuda de envíos ya terminados y cargos, sin los envíos en curso. Los envíos en curso siguen contando para el tope como hoy.
  5. **Pruebas y documentación:** pruebas técnicas de devolución total, parciales sucesivas, contracargo, avisos repetidos (sin duplicar), vuelta de meses a pendiente y nuevo tope de «Pagar mi cuenta»; prueba real en sandbox con una devolución hecha desde el panel de Mercado Pago de la cuenta vendedora de prueba.
- **Excluye:**
  - Devolverle al Comercio un saldo a favor (por ejemplo, el de antes de este cambio): se sigue haciendo por fuera y con ajuste manual.
  - Responder la disputa de un contracargo ante Mercado Pago (se hace en el panel de Mercado Pago).
  - Devoluciones y contracargos de pagos **por envío** (Particular o Comercio sin cuenta corriente) hechos por fuera de la app: ver P-03.
  - Cambios en el pago a motociclistas (`F-16`).

## Comportamiento y aceptación

- **AC-001** — Devolución total:
  - Condición: Comercio con un mes cerrado de $5.000 pagado entero con «Pagar mi cuenta»; luego se devuelve todo el pago desde Mercado Pago.
    - Resultado: aparece un asiento de devolución de $5.000; la deuda vuelve a $5.000; el mes vuelve a no pagado; si ya pasó el vencimiento, la cuenta se pausa sola; el Admin y el Comercio reciben el aviso una sola vez.
- Comprobación prevista de AC-001: prueba técnica con avisos simulados + prueba real en sandbox (devolución desde el panel de Mercado Pago).

- **AC-002** — Devoluciones parciales sucesivas y avisos repetidos:
  - Condición: pago de $5.000; se devuelven $2.000 y después $1.000; Mercado Pago manda cada aviso dos veces.
    - Resultado: dos asientos de devolución ($2.000 y $1.000), nunca más de lo pagado; la deuda sube $3.000 en total.
- Comprobación prevista de AC-002: prueba técnica.

- **AC-003** — Contracargo:
  - Condición: un pago acreditado de $5.000 pasa a `charged_back`.
    - Resultado: asiento de contracargo de $5.000 y aviso al Admin; un aviso posterior del mismo contracargo no descuenta de nuevo.
- Comprobación prevista de AC-003: prueba técnica con avisos simulados (el sandbox no genera contracargos reales).

- **AC-004** — «Pagar mi cuenta» sólo sobre lo terminado:
  - Condición: Comercio con $3.000 de envíos terminados sin pagar y un envío en curso de $2.000.
    - Resultado: «Pagar mi cuenta» ofrece y acepta hasta $3.000; el tope sigue contando $5.000.
- Comprobación prevista de AC-004: prueba técnica + E2E `390×844` con captura `ac004-pagar-terminado-390.png`.

- **AC-005** — Sin regresiones:
  - Condición: CI `pr-checks` del PR de implementación.
    - Resultado: en verde, sin relajar pruebas de `F-13`, `F-16` y `F-17`.
- Comprobación prevista de AC-005: enlace al run.

## Diseño y dependencias

- **Datos:** migración nueva `0039`, sólo aditiva:
  - tipos de asiento nuevos en `movimientos` (`devolucion_pago_cuenta_corriente`, `debe`, ligado al pago de cuenta corriente) y total devuelto acumulado en `pagos_cuenta_corriente`, para registrar sólo la diferencia de cada aviso;
  - `procesar_pago_cuenta_corriente_mp` deja de descartar los avisos de un pago ya aprobado cuando traen devolución o contracargo; recalcula meses y estado con `_sincronizar_liquidaciones_y_estado_cc`;
  - el monto máximo de `crear_intento_pago_cuenta_corriente` excluye los envíos en curso.
- **Cobro:** `pagoDesdeOrderMp` pasa también el total devuelto y el estado de contracargo de la Order. Misma app, Orders y webhook de `F-13`; sin proveedores nuevos. Si hiciera falta, se suma en el panel de Mercado Pago el evento de contracargos al webhook.
- **Avisos:** outbox y Web Push de `F-06`, mail con Brevo, como en `F-17`.
- **Dependencias:** `F-13`, `F-17`.
- **Despliegue:** migración en Supabase remoto y despliegue manual en Amplify (`DEC-17`), con `@hemcaceres`. La deuda de prueba de «Wilson Mandados» no se toca (se usa en los controles de `F-17` del 28/12, 1/1 y 10/01); la prueba en sandbox usa otro Comercio de prueba.

## Preguntas para `@hemcaceres` (resueltas)

- **P-01 Contracargo — resuelta (2026-12-25):** se descuenta apenas Mercado Pago avisa la disputa; si se resuelve a favor de motoEnvios, el Admin lo corrige con un ajuste.
- **P-02 «Pagar mi cuenta» — resuelta (2026-12-25):** sólo sobre lo ya terminado, sin envíos en curso.
- **P-03 Pagos por envío — resuelta (2026-12-25):** quedan para una propuesta aparte, justo después de esta.

Spec aprobada por `@hemcaceres` el 2026-12-25 («Si, aprobado»), con las tres recomendaciones.
