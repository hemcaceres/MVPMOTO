# F-17 — Cuenta corriente de Comercios: tope, habilitación, avisos y pago con Mercado Pago

## Origen y necesidad

- **Origen:** pedido de `@hemcaceres` en conversación el 2026-12-20, a continuación de `F-16`: como al motociclista se le paga siempre, aunque el Comercio todavía no haya pagado su cuenta corriente (`F-16`, P-04), motoEnvios adelanta esa plata. «No quisiera que sea una canilla abierta para los comercios [...] hasta que tengamos espalda». Pide un tope, poder habilitar o deshabilitar la cuenta corriente de cada Comercio, y que el Comercio reciba avisos de cuánto lleva acumulado. También entra acá lo que `F-16` dejó para otra feature (P-07): que los Comercios paguen su cuenta con Mercado Pago, porque no habrá efectivo.
- **Actores y necesidad:**
  - **Administrador:** limitar cuánto puede deber cada Comercio, cortar o devolver la cuenta corriente a mano y ver quién debe cuánto.
  - **Comercio:** saber en todo momento cuánto lleva acumulado y cuánto le queda, enterarse antes de llegar al tope, y pagar su cuenta desde la app con Mercado Pago.
- **Hoy (ya construido):**
  - El Comercio confirma un envío y pasa directo a buscar moto, sin pagar (`crear_envio`); al terminar, el envío deja un `cargo_cuenta_corriente` en `movimientos` (`F-07`). El Particular, en cambio, paga cada envío con Mercado Pago antes de buscar moto (`F-05`, `F-13`).
  - El Comercio ve en «Gasto» el resumen por mes de su cuenta corriente con estado Pendiente, Facturado o Pagado (`F-07`).
  - El Admin marca cada mes cerrado como Facturado y después Pagado a mano (`F-08`). No hay tope, no hay forma de deshabilitar la cuenta corriente y el Comercio no puede pagar desde la app.

## Alcance y exclusiones

- **Incluye:**
  1. **Saldo deudor del Comercio:** todo lo que debe y no pagó, sumando meses cerrados sin pagar y el mes en curso, contando también los envíos en curso (confirmados y todavía no terminados) por su precio, para que el tope no se pueda pasar pidiendo muchos envíos a la vez.
  2. **Tope por Comercio:** un monto máximo de saldo deudor. Valor general en Configuración y valor propio opcional para cada Comercio, editable por el Admin.
  3. **Habilitación por Comercio:** los Comercios nuevos arrancan con la cuenta corriente deshabilitada (pagan cada envío) hasta que el Admin la habilite. Interruptor «cuenta corriente habilitada / deshabilitada» que el Admin cambia a mano, con motivo y registro en `admin_auditoria`.
  4. **Al pedir un envío:** si la cuenta corriente está habilitada y el envío entra en el tope, sigue como hoy (busca moto sin pagar). Si la cuenta está deshabilitada o el envío haría pasar el tope, el Comercio lo paga en el momento con Mercado Pago, con el mismo flujo del Particular (`F-13`): el envío espera el pago antes de buscar moto. La pantalla le explica por qué («Llegaste al tope de tu cuenta corriente» o «Tu cuenta corriente está pausada») y cuánto debe. Estos envíos pagados no suman a la cuenta corriente.
  5. **Pagar la cuenta con Mercado Pago:** en «Gasto», botón «Pagar mi cuenta» que cobra con Checkout Pro via Orders (`DEC-23`) el saldo de los meses cerrados (o el monto que elija, mayor a cero y hasta su saldo deudor). Al confirmarse el pago (webhook o conciliación de `F-13`), se registra en el libro y libera cupo en el momento; los meses que quedan cubiertos pasan a Pagado. El Admin sigue pudiendo marcar Pagado a mano (por ejemplo, si el Comercio pagó por otro medio).
  6. **Avisos al Comercio:** en la app, siempre visible en el inicio y en «Gasto», lo acumulado, el tope y lo que le queda. Push y mail cuando su saldo deudor pasa el 80 % del tope y cuando llega al tope; mail de resumen semanal con lo acumulado y los envíos de la semana; mail cuando cierra el mes con el monto a pagar y el vencimiento; aviso cuando el Admin pausa o reactiva su cuenta corriente. El Admin recibe push y mail cuando un Comercio llega al tope y cuando se le vence la cuenta.
  7. **Vencimiento:** cada mes cerrado vence un día fijo del mes siguiente (configurable). Si al vencer no está pagado, la cuenta corriente se pausa sola (pasa al punto 4) hasta que pague o el Admin la reactive; se avisa al Comercio y al Admin.
  8. **Panel de Admin:** en `/admin/liquidaciones` (cuentas corrientes), por Comercio: saldo deudor, tope, % usado, estado (habilitada / pausada a mano / pausada por vencimiento), último pago y acciones (cambiar tope, pausar, reactivar). Filtro «cerca del tope o vencidos».
  9. **Pruebas y documentación:** pruebas técnicas de saldo deudor (incluidos envíos en curso y pedidos simultáneos), tope, pausa, vencimiento, pago con Mercado Pago y permisos; E2E de las pantallas con capturas; prueba real en sandbox de Mercado Pago del pago de la cuenta.
- **Excluye:**
  - Factura fiscal al Comercio (la emite motoEnvios por fuera; ver «Antes de producción»).
  - Intereses o recargos por pago tardío.
  - Débito automático o suscripción de Mercado Pago.
  - Cambios en el pago a motociclistas (`F-16`) o en la tarifa (`F-12`).

## Comportamiento y aceptación

- **AC-001** — Tope y saldo deudor:
  - Condición: Comercio con tope $10.000, $7.000 de envíos terminados sin pagar y un envío en curso de $2.000.
    - Resultado: su saldo deudor es $9.000; un envío nuevo de $800 entra en la cuenta corriente; uno de $1.500 pide pagar con Mercado Pago.
  - Condición: dos envíos pedidos al mismo tiempo que juntos pasan el tope.
    - Resultado: sólo uno entra en la cuenta corriente; el otro pide pago.
- Comprobación prevista de AC-001: prueba técnica con datos representativos y pedidos simultáneos.

- **AC-002** — Cuenta pausada y pago por envío:
  - Condición: el Admin pausa la cuenta corriente de un Comercio con motivo.
    - Resultado: queda registrado en la auditoría; el Comercio recibe el aviso; su próximo envío pide pagar con Mercado Pago y sólo busca moto después de pagado; ese envío no suma a su cuenta corriente.
  - Condición: el Admin la reactiva.
    - Resultado: el próximo envío vuelve a ir a la cuenta corriente.
- Comprobación prevista de AC-002: prueba técnica + E2E `390×844` con capturas `ac002-*`; pago real en sandbox.

- **AC-003** — Pagar la cuenta con Mercado Pago:
  - Condición: Comercio con un mes cerrado de $5.000 sin pagar.
    - Resultado: «Pagar mi cuenta» abre el cobro de $5.000; al aprobarse, el mes pasa a Pagado, el saldo deudor baja $5.000 y el cupo se libera en el momento; un pago rechazado no cambia nada.
  - Condición: pago parcial de $2.000.
    - Resultado: el saldo deudor baja $2.000 y el mes sigue pendiente por $3.000.
- Comprobación prevista de AC-003: prueba técnica + prueba real en sandbox con cuenta de prueba de comprador; captura `ac003-pagar-cuenta-390.png`.

- **AC-004** — Avisos:
  - Condición: el saldo deudor pasa el 80 % del tope y después llega al tope.
    - Resultado: el Comercio recibe un push y un mail en cada caso, una sola vez por cruce (no uno por envío); en la app ve lo acumulado, el tope y lo que le queda.
  - Condición: cierre de semana y cierre de mes.
    - Resultado: llegan el resumen semanal y el mail de cierre con monto y vencimiento.
- Comprobación prevista de AC-004: prueba técnica del outbox (`F-06`) + push y mail comprobados en producción.

- **AC-005** — Vencimiento:
  - Condición: un mes cerrado sin pagar llega a su vencimiento.
    - Resultado: la cuenta corriente queda pausada por vencimiento, se avisa al Comercio y al Admin; al pagar todo lo vencido se reactiva sola.
- Comprobación prevista de AC-005: prueba técnica con fechas simuladas.

- **AC-006** — Panel de Admin y permisos:
  - Condición: Admin en cuentas corrientes.
    - Resultado: ve por Comercio saldo deudor, tope, % usado, estado y último pago; puede cambiar el tope, pausar y reactivar; un Comercio no puede ver datos de otro ni cambiar su tope o estado.
- Comprobación prevista de AC-006: prueba técnica de permisos + E2E `1280×800` con captura `ac006-admin-cuentas-1280.png`.

- **AC-007** — Sin regresiones:
  - Condición: CI `pr-checks` del PR de implementación.
    - Resultado: en verde, sin relajar pruebas de `F-05`/`F-07`/`F-08`/`F-13`.
- Comprobación prevista de AC-007: enlace al run.

## Diseño y dependencias

- **Datos:** migración nueva `supabase/migrations/0034_cuenta_corriente_comercios.sql`, sólo aditiva:
  - en `comercios`: tope propio (opcional), estado de la cuenta corriente (habilitada / pausada a mano / pausada por vencimiento) y fechas; en `config`: tope general, día de vencimiento y umbral de aviso (80 %);
  - pagos de cuenta corriente con Mercado Pago (monto, Order de Mercado Pago, estado) y su asiento en `movimientos` (nuevo tipo de asiento de pago del Comercio, `haber`), sin modificar asientos existentes;
  - `crear_envio` decide cuenta corriente o pago por envío según estado y tope, con bloqueo por Comercio para que pedidos simultáneos no pasen el tope;
  - tarea programada (`pg_cron`, ya usado) para vencimientos, resumen semanal y cierre de mes.
- **Interfaz:** inicio del Comercio y `/cliente/gasto` (saldo, tope, botón «Pagar mi cuenta»), flujo de pedido (aviso y pago por envío), `/admin/liquidaciones` y `/admin/configuracion`.
- **Cobro:** misma app de Mercado Pago, Orders y webhook de `F-13`; sin proveedores nuevos. Avisos con el outbox y Web Push de `F-06` y mail con Brevo.
- **Dependencias:** `F-05`, `F-06`, `F-07`, `F-08`, `F-13`; se coordina con `F-16` (misma cuenta de Mercado Pago).
- **Despliegue:** migración en Supabase remoto y despliegue manual en Amplify (`DEC-17`), confirmados por `@hemcaceres`.

## Preguntas para `@hemcaceres` (resueltas)

- **P-01 Tope general — resuelta (2026-12-20):** $50.000 por Comercio en el piloto (editable en el panel, con valor propio por Comercio).
- **P-02 Al llegar al tope — resuelta (2026-12-20):** el Comercio sigue pidiendo y paga cada envío con Mercado Pago.
- **P-03 Comercios nuevos — resuelta (2026-12-20):** arrancan pagando cada envío con Mercado Pago; la cuenta corriente la habilita el Admin a mano.
- **P-04 Vencimiento — resuelta (2026-12-20):** el mes cerrado vence el día 10 del mes siguiente; si no pagó, la cuenta corriente se pausa sola.
- **P-05 Pago parcial o anticipado — resuelta (2026-12-20):** sí, el Comercio puede pagar cuando quiera y el monto que quiera para liberar cupo.
- **P-06 Avisos — resuelta (2026-12-20):** al 80 % y al 100 % del tope, resumen semanal los lunes y mail de cierre de mes. El Admin también recibe aviso (push y mail) cuando un Comercio llega al tope y cuando se le vence la cuenta. Para el tope se cuentan también los envíos en curso.

## Antes de producción (no bloquea esta feature)

- Con el contador: cómo se le factura al Comercio (por mes o por envío) y qué datos fiscales hacen falta.
- Cuenta de Mercado Pago de producción de motoEnvios (pendiente de `F-13`).
