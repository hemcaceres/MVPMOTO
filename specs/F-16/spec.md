# F-16 — Pagos a los motociclistas: saldo sin pagar, cierre de jornada con un botón, datos de cobro (CBU/CVU) y conciliación con Mercado Pago

## Origen y necesidad

- **Origen:** pedido de `@hemcaceres` en conversación el 2026-12-20: «¿Cómo vamos a hacerles el pago, la conciliación? [...] desde la misma cuenta donde se guarda el dinero, una vez que se cobra el envío, de ahí mismo deberíamos hacer el pago a las motos». Decisión del mismo día: todo por Mercado Pago, sin efectivo, con **una sola cuenta de motoEnvios** donde entra lo cobrado y desde la que se paga a los motociclistas (`DEC-26`, cobro centralizado). Se descartó por ahora el pago dividido de Mercado Pago (modo marketplace).
- **Precisión de `@hemcaceres` (2026-12-20):** quiere ver una previsualización de las motos con lo que se les debe (lo de la jornada o todo lo que está sin pagar), revisar los viajes y el total, y apretar un botón tipo «cerrar jornada / pagar» por motociclista, para transferir a su CBU (cuenta bancaria) o CVU (cuenta virtual, como Mercado Pago). Todavía no sabe si pagará una o dos veces por día: debe poder pagar en cualquier momento, y más adelante quizás automatizar dos cortes diarios (por ejemplo, al mediodía y a medianoche). Al principio, manual y para pruebas.
- **Actores y necesidad:**
  - **Administrador:** necesita ver en cualquier momento cuánto se le debe a cada motociclista, por qué envíos, cuánto se cobró, cuánto queda para motoEnvios, a qué CBU/CVU/alias transferir, y dejar registrado que pagó (con el número de operación). También necesita ver si algún envío liquidado no tiene el cobro confirmado o fue reembolsado (conciliación).
  - **Motociclista:** necesita cargar y corregir sus datos de cobro, ver sus liquidaciones (pendientes y pagadas) con el detalle de envíos, y enterarse cuando se le paga.
- **Hoy (ya construido en `F-07` y `F-08`):**
  - Cada envío terminado deja asientos en el libro `movimientos` (`liquidar_envio`): ganancia del motociclista, comisión de motoEnvios, cargo a la cuenta corriente del Comercio, cargo de cancelación y ajustes manuales. La comisión sale de `config.porcentaje_comision` y se guarda en cada envío (`comision_centavos`).
  - El Admin, en `/admin/liquidaciones`, ve el neto por motociclista de una semana ISO cerrada (lunes a domingo, hora de Buenos Aires) y lo marca **Transferido** con referencia y nota (`admin_marcar_liquidacion_motociclista_transferida`). Si el neto no es mayor a cero no deja marcarlo.
  - El Motociclista ve en **Ganancias** totales de hoy, semana, pendiente de transferencia y transferido, sin la comisión.
  - El Motociclista carga un CVU/CBU de 22 dígitos al darse de alta (`motociclistas_privado.cvu_cbu`). Después no lo puede cambiar; el Admin sólo lo ve.
  - Los Particulares pagan cada envío con Mercado Pago (Orders, `F-13`); los Comercios lo suman a una cuenta corriente mensual que el Admin marca Facturado y Pagado a mano.
- **Lo que falta y cubre esta feature:** saldo sin pagar en vivo por motociclista, detalle por envío, botón para cerrar y pagar en cualquier momento (no sólo semanas cerradas), datos de cobro completos y editables, conciliación con los cobros y reembolsos de Mercado Pago, saldo negativo que se descuenta del próximo pago, y la vista del Motociclista con aviso de pago.

## Alcance y exclusiones

- **Incluye:**
  1. **Datos de cobro del Motociclista:** en `/motociclista/cuenta`, ver y editar CBU (cuenta bancaria) o CVU (cuenta virtual, como Mercado Pago), ambos de 22 dígitos con validación de dígitos verificadores; la app indica cuál es (un CVU empieza con `000`) o alias (6 a 20 caracteres: letras, números, punto y guion), nombre del titular y CUIL/CUIT (11 dígitos, con dígito verificador). Al menos CBU/CVU o alias es obligatorio para poder cobrar. Cada cambio queda registrado (fecha, valor anterior enmascarado) y el Admin ve el aviso «datos de cobro cambiados el …» en el próximo pago, para evitar pagos a una cuenta cambiada por error o por un tercero. El Admin sigue sin poder editarlos.
  2. **Saldo sin pagar en vivo (Admin):** nueva vista «Pagos a motociclistas» en `/admin/liquidaciones` con cada motociclista que tiene saldo sin pagar: nombre, cantidad de viajes, total sin pagar, desde cuándo, último viaje, si está trabajando ahora (disponible o con envío activo), datos de cobro y avisos. Se actualiza al recargar. Sólo cuentan envíos terminados (los asientos de `movimientos` se crean al final del envío), así que un viaje en curso no entra hasta que termina.
  3. **Detalle antes de pagar:** al abrir un motociclista, la lista de lo que entra en el pago: cada envío con fecha y hora, número de comprobante (`ME-…`), ciudad, estado final, **monto cobrado** al cliente, **comisión de motoEnvios**, **monto para el motociclista**, Plus, cargos de cancelación y ajustes; agrupado por día (jornada) y con totales cobrado, comisión y a pagar. Filtro «hasta»: **ahora** (todo lo sin pagar) o **hasta el fin de un día** (día vencido), para poder pagar una jornada cerrada aunque el motociclista ya haya hecho viajes nuevos.
  4. **Botón «Cerrar y pagar»:** el Admin revisa y aprieta el botón. La app **congela** ese pago (corte): guarda qué asientos entran, el monto y la hora, y desde ese momento esos viajes ya no figuran como sin pagar (no se pueden pagar dos veces). Muestra el CBU/CVU o alias y el titular con botón copiar, y el monto exacto. El Admin transfiere desde la cuenta de Mercado Pago de motoEnvios y carga el número de operación; el pago pasa a **Pagado**. Si no transfiere en el momento, el corte queda **Por transferir** hasta que cargue el número, o lo puede **anular** (con motivo) y los viajes vuelven a sin pagar. Los cortes se pueden hacer cuando se quiera, varias veces por día; no dependen de semanas ni de días cerrados.
  5. **Conciliación con Mercado Pago:** cada envío del detalle muestra el estado de su cobro según los datos que ya guarda la app (`pagos` y `reembolsos` de `F-05`/`F-13`): **Cobrado** (pago aprobado), **Reembolso parcial** o **Reembolso total** (con monto), **Cuenta corriente del Comercio** (mes pendiente, facturado o pagado) o **Sin cobro confirmado** (aviso). También avisa si un envío ya pagado al motociclista fue reembolsado después. No consulta a Mercado Pago en el momento: usa lo que ya llegó por webhook o conciliación de `F-13`. Los avisos no bloquean el botón; el Admin decide.
  6. **Saldo negativo:** si lo sin pagar da cero o negativo (por ejemplo, un ajuste en contra o un cargo de cancelación mayor que lo ganado), no se puede pagar y se muestra «saldo a favor de motoEnvios»; esos asientos siguen sin pagar y se descuentan solos del próximo pago.
  7. **Vista del Motociclista:** en **Ganancias**, el total **sin pagar** (con los viajes que lo forman) y la lista de pagos recibidos con fecha, monto, número de operación y detalle de viajes (sin datos del cliente). Por cada viaje ve sólo su parte (ganancia, Plus, cargos y ajustes), como hoy: **no** ve el monto cobrado al cliente ni la comisión de motoEnvios (P-06), para que no elija viajes según la comisión.
  8. **Costo de Mercado Pago y neto de motoEnvios (Admin):** valor general editable «costo de cobro de Mercado Pago (%)» en Configuración; el detalle y la vista de pagos muestran por viaje y en totales cobrado, parte del motociclista, costo estimado de Mercado Pago y neto de motoEnvios (P-05). Sólo informativo: no cambia el precio ni lo que cobra la moto.
  9. **CSV:** descarga de los pagos de un rango de fechas (nombre, titular, CBU/CVU o alias, CUIT, monto, fecha, número de operación; sin DNI) para control o para el contador.
  10. **Aviso de pago:** al cargar el número de operación, push (y mail si no tiene push activo) al Motociclista: «Te pagamos $X por tus viajes hasta el … a las …». Usa el outbox de `F-06`.
  11. **Pruebas y documentación:** pruebas técnicas de las reglas de datos (validaciones de CBU/CVU/alias/CUIT, detalle y totales, cortes sin doble pago, anulación, saldo negativo, conciliación, permisos), E2E de las pantallas nuevas con capturas, y guía corta en `docs/` de «cómo pagar a los motociclistas».
- **Excluye:**
  - Pago dividido / modo marketplace de Mercado Pago (cada moto con su cuenta vinculada): descartado por ahora (`DEC-26`).
  - Transferencia automática desde la app y cortes programados (por ejemplo, mediodía y medianoche). En el piloto el botón congela el pago y el Admin transfiere a mano desde Mercado Pago. Verificado el 2026-12-20 en la documentación de Mercado Pago: existe una API de transferencias (Payouts, `/v1/payouts`) con guía para Argentina, pero la guía habla de transferencias a cuentas bancarias corrientes (no confirma CVU) y el acceso en producción puede requerir que Mercado Pago habilite la cuenta comercialmente. Por eso queda para otra feature, cuando motoEnvios tenga su cuenta de producción y se confirme que la habilitan y que acepta CVU. El corte de esta feature ya deja todo listo para eso (monto congelado, destino y estado del pago).
  - Cobro de la cuenta corriente de Comercios por Mercado Pago (link de pago mensual): ver pregunta P-07; si se quiere, va en otra feature.
  - Efectivo.
  - Facturación fiscal, retenciones o percepciones. Lo impositivo se consulta con un contador antes de cobrar de verdad (ver «Antes de producción»).
  - Cambiar cómo se calcula la comisión o la tarifa (`F-02`/`F-08`/`F-12`): el reparto por ciudad ya existe.

## Comportamiento y aceptación

- **AC-001** — Datos de cobro:
  - Condición: Motociclista con sesión en `/motociclista/cuenta`.
    - Resultado: ve sus datos de cobro y puede editarlos; guarda con CBU/CVU válido, o con alias válido, y nombre del titular; rechaza con mensaje claro un CBU/CVU con dígito verificador inválido, un alias con caracteres no permitidos o un CUIT inválido.
  - Condición: el Motociclista cambia su CBU/CVU o alias.
    - Resultado: queda registrado el cambio con fecha; el Admin ve el aviso en el próximo pago; otro Motociclista o un Comercio no puede leer ni cambiar esos datos.
- Comprobación prevista de AC-001: prueba técnica de validaciones y permisos (RLS/RPC) con datos representativos; E2E en `390×844` con captura `ac001-datos-cobro-390.png`.

- **AC-002** — Saldo sin pagar y detalle:
  - Condición: un motociclista con viajes terminados sin pagar en dos días: Particular entregado, Comercio entregado, uno con Plus, uno cancelado desde aceptado con cargo, y un ajuste; y otro motociclista con un envío en curso.
    - Resultado: la vista lista al primero con su total sin pagar; el detalle muestra cada envío con cobrado, comisión y monto para el motociclista, agrupado por día, y totales que coinciden con la suma de sus asientos en `movimientos`; el envío en curso del segundo no aparece hasta que termina.
  - Condición: filtro «hasta el fin de ayer».
    - Resultado: sólo entran los viajes terminados hasta las 23:59 de ayer (hora de Buenos Aires).
- Comprobación prevista de AC-002: prueba técnica con datos sintéticos; captura `ac002-saldo-y-detalle-1280.png`.

- **AC-003** — Cerrar y pagar:
  - Condición: Admin aprieta «Cerrar y pagar» con $1.000 sin pagar.
    - Resultado: se crea un pago Por transferir de $1.000 con esos asientos; se muestran CBU/CVU o alias, titular y monto para copiar; el saldo sin pagar del motociclista queda en $0.
  - Condición: un viaje nuevo termina mientras tanto, y el Admin carga el número de operación.
    - Resultado: el pago pasa a Pagado con fecha y número; el viaje nuevo queda sin pagar para el próximo corte; ningún asiento entra en dos pagos (comprobado también con dos clics simultáneos).
  - Condición: el Admin anula un pago Por transferir con motivo.
    - Resultado: sus viajes vuelven a sin pagar; un pago Pagado no se puede anular.
  - Condición: motociclista sin datos de cobro.
    - Resultado: el botón no deja cerrar y avisa «sin datos de cobro».
- Comprobación prevista de AC-003: prueba técnica + E2E en `1280×800` y `390×844` con capturas `ac003-*`.

- **AC-004** — Conciliación:
  - Condición: lo sin pagar incluye un envío de Particular con pago aprobado, otro con reembolso parcial (cargo), otro de Comercio en cuenta corriente y otro sin pago aprobado registrado.
    - Resultado: cada uno muestra su estado (Cobrado / Reembolso parcial $X / Cuenta corriente: pendiente / Sin cobro confirmado) y arriba un aviso con la cantidad de envíos a revisar.
  - Condición: un envío ya pagado al motociclista recibe después un reembolso total.
    - Resultado: aparece un aviso en ese pago y en lo sin pagar del motociclista; el Admin puede cargar un ajuste (`F-08`) si corresponde descontarlo.
- Comprobación prevista de AC-004: prueba técnica con filas representativas de `pagos` y `reembolsos`; captura `ac004-conciliacion-1280.png`.

- **AC-005** — Saldo negativo:
  - Condición: un motociclista con −$500 sin pagar; luego termina viajes por $3.000.
    - Resultado: primero no se puede pagar y se ve «saldo a favor de motoEnvios $500»; después el total sin pagar es $2.500 y al pagarlo entran también los asientos negativos.
- Comprobación prevista de AC-005: prueba técnica.

- **AC-006** — Vista del Motociclista y aviso de pago:
  - Condición: Motociclista con saldo sin pagar y un pago recibido.
    - Resultado: en Ganancias ve el total sin pagar con sus viajes y el pago recibido con fecha, monto y número de operación, sin teléfonos, PIN, datos del cliente, monto cobrado al cliente ni comisión; no puede ver lo de otro motociclista.
  - Condición: el Admin carga el número de operación de un pago.
    - Resultado: el Motociclista recibe el push «Te pagamos …» (o mail si no tiene push activo).
- Comprobación prevista de AC-006: prueba técnica de permisos + E2E `390×844` con captura `ac006-ganancias-moto-390.png`; push comprobado en producción.

- **AC-007** — Sin regresiones:
  - Condición: CI `pr-checks` del PR de implementación.
    - Resultado: en verde, sin relajar pruebas existentes de `F-07`/`F-08`/`F-13`.
- Comprobación prevista de AC-007: enlace al run.

## Diseño y dependencias

- **Datos:** migración nueva `supabase/migrations/0033_pagos_motociclistas.sql`, sólo aditiva (no borra ni modifica filas existentes):
  - columnas nuevas en `motociclistas_privado` para alias, titular y CUIL/CUIT; tabla de historial de cambios de datos de cobro (append-only, sólo Admin y el propio Motociclista leen);
  - tabla `pagos_motociclista` (corte: motociclista, monto, hasta cuándo, destino congelado —CBU/CVU o alias y titular al momento del corte—, estado `por_transferir` / `pagado` / `anulado`, número de operación, quién y cuándo) y tabla de enlace asiento↔pago con el asiento **único** entre pagos no anulados, para que ningún viaje se pague dos veces;
  - RPC `actualizar_datos_cobro` (Motociclista), `admin_saldos_motociclistas`, `admin_detalle_saldo_motociclista(p_perfil_id, p_hasta)` (con conciliación), `admin_cerrar_pago_motociclista`, `admin_confirmar_pago_motociclista(p_pago_id, p_referencia)`, `admin_anular_pago_motociclista(p_pago_id, p_motivo)` y `obtener_pagos_motociclista` (vista del Motociclista), todas con auditoría en `admin_auditoria` donde corresponda;
  - el libro `movimientos` no cambia (sigue append-only). La tabla `liquidaciones` semanal de `F-07`/`F-08` para motociclistas deja de usarse en la interfaz y queda como historia; «pendiente / transferido» de Ganancias pasa a salir de los pagos nuevos.
  - Permisos con el mismo patrón de `0014`/`0021` (revocar a `public`/`anon`, RLS por perfil, Admin vía `es_admin()`).
- **Interfaz:** `/admin/liquidaciones` (vista «Pagos a motociclistas», detalle y botón), `/motociclista/cuenta` (datos de cobro) y `/motociclista/ganancias` (liquidaciones).
- **Aviso:** outbox y Web Push de `F-06`; mail con Brevo (ya configurado en `F-09`/`F-15`).
- **Sin proveedores nuevos:** todo corre en Supabase, Amplify y Mercado Pago actuales, en sus planes gratuitos. No se usa ninguna API nueva de Mercado Pago.
- **Dependencias:** `F-05`, `F-06`, `F-07`, `F-08`, `F-13`.
- **Despliegue:** migración aplicada en Supabase remoto y despliegue manual en Amplify (`DEC-17`), confirmados por `@hemcaceres`.

## Preguntas para `@hemcaceres`

- **P-01 Cuándo pagar — resuelta (2026-12-20):** sí, en la prueba se paga con el botón cuando `@hemcaceres` quiera, sin horario fijo. Los cortes programados quedan para cuando se automatice.
- **P-02 Hasta dónde paga el botón — resuelta (2026-12-20):** por defecto todo lo sin pagar hasta ahora, con la opción de pagar sólo hasta el fin de ayer. `@hemcaceres` pide que los movimientos del motociclista estén bien asegurados y calculados para que un botón alcance.
- **P-03 Comisión — resuelta (2026-12-20):** el reparto del precio entre el motociclista y motoEnvios es un porcentaje configurable **por ciudad** (por ejemplo, más margen en Puerto Iguazú, sin competencia, y menos en Posadas, con competencia). Ya existe desde `F-12` (`ciudades.porcentaje_comision`, junto con las tarifas de cada ciudad, editable en el panel); `F-16` no lo cambia. `@hemcaceres` fija los valores en el panel.
- **P-04 Envíos de Comercio — resuelta (2026-12-20):** al motociclista se le paga con el botón, desde la misma cuenta de Mercado Pago, aunque el Comercio todavía no haya pagado su cuenta corriente mensual; motoEnvios adelanta la plata y corre el riesgo de cobro. Cómo se ajustan y cobran las cuentas corrientes de Comercios se ve después (junto con P-07).
- **P-05 Costo de Mercado Pago e impuestos — resuelta (2026-12-20):** van incluidos en el precio del viaje; el cliente paga un solo precio. La parte del motociclista sale del reparto por ciudad y no se toca; el costo de Mercado Pago y los impuestos salen de la parte de motoEnvios. Para ver si los números cierran, el detalle del Admin muestra por viaje y en totales: cobrado, parte del motociclista, costo estimado de Mercado Pago y neto de motoEnvios. El porcentaje estimado de Mercado Pago es un valor general editable en el panel (el real se confirma con la cuenta de producción); los impuestos se suman cuando el contador diga cuáles corresponden.
- **P-06 Transparencia — resuelta (2026-12-20):** no. El Motociclista no ve la comisión de motoEnvios ni el monto cobrado al cliente, sólo su parte, para que no elija qué viajes tomar según la comisión.
- **P-07 Comercios por Mercado Pago — resuelta (2026-12-20):** sí, va en otra feature.

## Antes de producción (no bloquea esta feature)

- Consultar con un contador: cómo facturan los motociclistas a motoEnvios (por ejemplo, monotributo), cómo se registra lo que motoEnvios cobra por cuenta de ellos, y si corresponden retenciones. Puede cambiar qué datos fiscales hay que pedirles.
- Cuenta de Mercado Pago propia de motoEnvios con credenciales de producción (pendiente de `F-13`): confirmar comisión, plazo de disponibilidad del dinero y límites de transferencias.
