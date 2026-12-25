# F-19 — Devoluciones de envíos sueltos y recuperación de avisos perdidos

## Origen y necesidad

- **Origen:**
  - `F-18`, P-03: si se devuelve o contracarga por fuera de la app el pago de un **envío suelto** (Particular, o Comercio que paga por envío), la app no se entera. `@hemcaceres` aprobó el 2026-12-25 dejarlo para una propuesta aparte, justo después de `F-18`.
  - Revisión independiente de `F-18` (PR #102): `REV-F18-O02` (si se pierde un aviso de devolución de Mercado Pago, nada lo recupera) y la parte pendiente de `REV-F18-O03` (en «Gasto», «Pagos recientes» muestra un pago devuelto como «Acreditado» por el monto entero).
  - El 2026-12-25 `@hemcaceres` pidió seguir con las tres antes de cobrar plata real («ok, si»).
- **Actores y necesidad:**
  - **Administrador:** saber en el momento que Mercado Pago devolvió o contracargó el pago de un envío, aunque se haya perdido el aviso, para decidir qué hacer.
  - **Particular / Comercio:** ver en la app que su pago fue devuelto.
- **Hoy (ya construido):**
  - `procesar_pago_mercadopago` (`0018`) da por repetido cualquier aviso de un pago que ya está `approved`: una devolución o un contracargo posterior se descarta.
  - Las devoluciones que hace la propia app (expiración, cancelación, pago tardío, duplicado, monto distinto) quedan en `reembolsos`. Mercado Pago también avisa esas devoluciones: no hay que confundirlas con una devolución hecha por fuera.
  - La consulta al volver de Mercado Pago revisa sólo pagos pendientes. Con el vendedor de prueba Mercado Pago no manda avisos, así que hoy una devolución hecha desde el panel no se puede probar de punta a punta.

## Alcance y exclusiones

- **Incluye:**
  1. **Devolución o contracargo de un envío suelto hecho por fuera de la app:** cuando la Order de un pago de envío ya aprobado aparece devuelta (total o parcial) o en contracargo, y ese monto no corresponde a una devolución hecha por la app, se guarda en el pago cuánto se devolvió y si hubo contracargo, sin duplicar con avisos repetidos.
     - Si el envío todavía está «Buscando» (sin motociclista), se cancela solo y se avisa al cliente (P-01).
     - Si ya tiene motociclista (aceptado, retirado, entregado o no entregado), el envío sigue igual y al motociclista se le paga como siempre (`F-16`); la pérdida queda a la vista del Admin para que decida.
  2. **Avisos:** push y mail al Admin («Mercado Pago devolvió / contracargó $Y del envío ME-…»), y aviso al cliente. En el detalle del envío, el Admin y el cliente ven «Devuelto por Mercado Pago: $Y» o «Contracargo».
  3. **Revisión diaria (`REV-F18-O02`):** una tarea diaria vuelve a consultar en Mercado Pago las Orders de los pagos aprobados de los últimos 90 días (envíos sueltos y «Pagar mi cuenta») y registra lo que falte, por el mismo camino que el aviso (P-02). Además, en el panel del Admin, un botón «Volver a consultar en Mercado Pago» en cada pago, para cualquier fecha.
  4. **«Pagos recientes» (`REV-F18-O03`):** en «Gasto», un pago devuelto entero se muestra «Devuelto»; uno devuelto en parte, «Acreditado» con la línea «Devuelto $Y»; uno contracargado, «Contracargo».
  5. **Pruebas y documentación:** pruebas técnicas (devolución total, parcial, contracargo, avisos repetidos, devolución hecha por la app que no se cuenta dos veces, cancelación automática si está «Buscando», revisión diaria que encuentra un aviso perdido); prueba real en sandbox: devolución desde el panel de Mercado Pago del vendedor de prueba, detectada por la revisión diaria o el botón del Admin.
- **Excluye:**
  - Cobrarle algo al motociclista o descontárselo de su pago.
  - Responder la disputa de un contracargo (se hace en el panel de Mercado Pago).
  - Cambios en la cuenta corriente de `F-18`, salvo que la revisión diaria y el botón también la cubren.
  - Tareas de Mercado Pago con la cuenta real (siguen pendientes de `REV-F13-R01` y `REV-F18-R01`).

## Comportamiento y aceptación

- **AC-001** — Envío entregado, devuelto entero por fuera:
  - Condición: envío suelto de $3.000 pagado y entregado; se devuelve todo desde Mercado Pago; el aviso llega dos veces.
    - Resultado: el pago queda con $3.000 devueltos; el envío sigue entregado y el pago al motociclista no cambia; el Admin y el cliente reciben el aviso una sola vez.
- Comprobación prevista: prueba técnica con avisos simulados.

- **AC-002** — Devolución parcial y devolución hecha por la app:
  - Condición A: se devuelven $1.000 y después $500 de un pago de $3.000. Condición B: la app ya devolvió un pago al cancelarse el envío y llega el aviso de esa devolución.
    - Resultado A: total devuelto $1.500, dos avisos al Admin. Resultado B: no se registra nada nuevo ni se avisa al Admin.
- Comprobación prevista: prueba técnica.

- **AC-003** — Envío «Buscando» devuelto o contracargado:
  - Condición: envío suelto pagado, todavía sin motociclista; llega una devolución total o un contracargo.
    - Resultado: el envío se cancela, deja de ofrecerse a los motociclistas y el cliente recibe el aviso; no se intenta otra devolución.
- Comprobación prevista: prueba técnica.

- **AC-004** — Aviso perdido:
  - Condición: un pago aprobado (envío suelto o «Pagar mi cuenta») fue devuelto en Mercado Pago y el aviso nunca llegó.
    - Resultado: la revisión diaria, o el botón del Admin, lo registra igual que el aviso, con los mismos avisos y sin duplicar.
- Comprobación prevista: prueba técnica + prueba real en sandbox (devolución desde el panel del vendedor de prueba).

- **AC-005** — «Pagos recientes»:
  - Condición: Comercio con un pago de «Pagar mi cuenta» devuelto entero y otro en parte.
    - Resultado: se ven «Devuelto» y «Acreditado · Devuelto $Y».
- Comprobación prevista: E2E `390×844` con captura `ac005-pagos-recientes-390.png`.

- **AC-006** — Sin regresiones:
  - Condición: CI `pr-checks` del PR de implementación.
    - Resultado: en verde, sin relajar pruebas de `F-13`, `F-16`, `F-17` y `F-18`.
- Comprobación prevista: enlace al run.

## Diseño y dependencias

- **Datos:** migración nueva `0040`, sólo aditiva:
  - `pagos`: total devuelto por fuera de la app y marca de contracargo;
  - `procesar_pago_mercadopago` deja de descartar los avisos de un pago aprobado cuando traen devolución o contracargo; descuenta lo que ya devolvió la app (`reembolsos` aprobados); cancela el envío si está «Buscando»;
  - avisos por la outbox de `F-06`;
  - tarea diaria en `pg_cron` que llama a un endpoint protegido nuevo en `app/api/tareas/`, con el mismo secreto que el despachador.
- **Cobro:** `pagoDesdeOrderMp` ya lee lo devuelto y el contracargo de la Order (`F-18`); el envío suelto lo usa igual. La revisión diaria y el botón reusan `procesarOrderMp`. Misma app, Orders y webhook de `F-13`; sin proveedores nuevos.
- **Dependencias:** `F-06`, `F-13`, `F-16`, `F-18`.
- **Despliegue:** migración en Supabase remoto y despliegue manual en Amplify (`DEC-17`), con `@hemcaceres`. La deuda de prueba de «Wilson Mandados» no se toca (controles de `F-17` del 28/12, 1/1 y 10/01); la prueba en sandbox usa otro envío de prueba.

## Preguntas para `@hemcaceres`

- **P-01 Envío sin motociclista:** si Mercado Pago devuelve el pago de un envío que todavía está buscando motociclista, ¿se cancela solo? Recomendación: sí; si no, un motociclista lo haría sin que nadie lo haya pagado. Si ya tiene motociclista, no se toca y se avisa al Admin.
- **P-02 Revisión diaria:** ¿una vez por día, sobre los pagos de los últimos 90 días, más el botón del Admin para pagos más viejos? Recomendación: sí; son pocas consultas en el piloto, entra en lo gratuito y además permite probar en sandbox, donde Mercado Pago no manda avisos.
