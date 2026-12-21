# Cómo pagar a los motociclistas (`F-16`)

En el piloto (`DEC-26`), todos los cobros entran en la cuenta de Mercado Pago de motoEnvios y los pagos a los motociclistas se hacen de forma manual desde esa misma cuenta.

## 1. Requisitos previos del motociclista

Antes de cerrar un pago, el motociclista debe completar sus datos de cobro en **Cuenta (`/motociclista/cuenta`)**:

- **CBU** (cuenta bancaria, 22 dígitos con dígito verificador BCRA) o **CVU** (cuenta virtual como Mercado Pago, 22 dígitos que empieza con `000`), **o un alias** (6 a 20 caracteres: letras, números, punto y guion).
- **Nombre del titular** (obligatorio).
- **CUIL/CUIT** (opcional, 11 dígitos con dígito verificador).

El Administrador **no** puede editar los datos de cobro del motociclista. Si el motociclista los cambia, el sistema guarda la fecha y el valor anterior enmascarado y muestra el aviso **«datos de cobro cambiados el …»** antes del próximo pago.

> **Nota de despliegue (`T-007`):** los motociclistas ya registrados antes de `F-16` deben ingresar y guardar su **nombre del titular** en `/motociclista/cuenta` antes del primer pago real; si no lo cargaron, «Cerrar y pagar» devuelve **sin datos de cobro**.

## 2. Revisar el saldo sin pagar

Ingresá a **Admin → Liquidaciones (`/admin/liquidaciones`) → Pagos a motociclistas**:

- Se listan los motociclistas con saldo sin pagar distinto de cero, con pagos **Por transferir** o con reembolsos posteriores a un pago ya confirmado.
- Solo entran envíos **terminados** (entregado, no entregado o cancelado desde aceptado con cargo) y ajustes manuales. Un envío en curso no aparece hasta que termina.
- Podés elegir el filtro **Hasta**:
  - **Ahora**: incluye todo lo sin pagar hasta el momento.
  - **Fin de ayer (23:59 hora Buenos Aires)**: ideal para cerrar la jornada anterior aunque el motociclista ya tenga viajes nuevos hoy.

## 3. Controlar conciliación y costos de Mercado Pago

En el detalle de cada motociclista, cada envío muestra su estado de conciliación usando los datos locales de `pagos` y `reembolsos`:

- **Cobrado**: pago aprobado en Mercado Pago.
- **Reembolso parcial / Reembolso total**: muestra el monto devuelto.
- **Cuenta corriente (pendiente / facturado / pagado)**: envíos de Comercios; a la moto se le paga igual aunque el Comercio todavía no haya abonado su mes.
- **Sin cobro confirmado**: aviso para revisar antes de transferir.

Además, si un envío **ya pagado** al motociclista recibe después un reembolso, aparece un aviso en ese pago y en la vista del motociclista para evaluar si corresponde cargar un ajuste manual en `/admin/liquidaciones`.

El porcentaje de **Costo de Mercado Pago (%)** se edita en **Configuración** y es solo informativo: sirve para mostrar el costo estimado y el neto de motoEnvios sin modificar lo que cobra el motociclista.

## 4. Saldo negativo

Si el saldo sin pagar es cero o negativo (por ejemplo, por un ajuste en contra), la app bloquea el botón y muestra **«saldo a favor de motoEnvios»**. Los asientos negativos quedan pendientes y se descuentan automáticamente del próximo pago cuando vuelva a haber saldo positivo.

## 5. Cerrar y pagar (paso a paso)

1. Revisá los viajes, totales y avisos de conciliación.
2. Presioná **Cerrar y pagar**. Esto congela el corte: los asientos incluidos quedan reservados en estado **Por transferir**, salen del saldo sin pagar y no pueden volver a pagarse en otro corte (incluso si hacés dos clics simultáneos).
3. Copiá el **CBU/CVU o alias**, el **titular** y el **monto exacto**.
4. Realizá la transferencia desde la cuenta de Mercado Pago de motoEnvios.
5. Cargá el **número de operación** y confirmá el pago.
   - El pago pasa a **Pagado**.
   - Se dispara un aviso al motociclista por **Web Push** (o por **email vía Brevo** si no tiene push activo): *«Te pagamos $X por tus viajes hasta el DD/MM/AAAA a las HH:MM.»*.

## 6. Anular un pago «Por transferir»

Si cerraste un corte por error o todavía no transferiste, podés **anularlo** indicando un motivo obligatorio. Sus movimientos vuelven automáticamente a **sin pagar** para un próximo corte.

Los pagos ya confirmados como **Pagados** no se pueden anular; cualquier corrección posterior se registra con un **ajuste manual** en el libro `movimientos`.

## 7. Exportar CSV

Desde el panel de pagos podés descargar el CSV de un rango de fechas (`GET /api/admin/pagos-motociclistas/csv?desde=YYYY-MM-DD&hasta=YYYY-MM-DD`). Incluye nombre, titular, tipo y valor de destino (CBU/CVU o alias), CUIL/CUIT, monto, estado, fecha y número de operación. **No incluye DNI.** Las celdas se sanitizan contra fórmulas de hojas de cálculo.
