# F-18 — evidencia

Historia fechada de comprobaciones. El estado global vive en el [catálogo](../index.md).

## 2026-12-25 — Spec aprobada (T-001)

- Rol: Leader/Analyst (agente del hilo «Descontar pagos devueltos a comercios»).
- `@hemcaceres` aprobó la spec con las tres recomendaciones («Si, aprobado»): P-01 contracargo descontado en el momento, P-02 «Pagar mi cuenta» sólo sobre lo terminado, P-03 pagos por envío en otra propuesta. PR #99.

## 2026-12-25 — Implementación (T-002, T-003), autocontrol del Developer

- Rol: Developer (mismo agente). Esto es autocontrol, no reemplaza la revisión independiente (`T-006`).
- Migración `supabase/migrations/0039_f18_devoluciones_cuenta_corriente.sql`: asiento `devolucion_pago_cuenta_corriente` (`debe`), total devuelto en `pagos_cuenta_corriente`, `_registrar_devolucion_pago_cc`, `procesar_pago_cuenta_corriente_mp` con devoluciones y contracargos, `_calcular_cuenta_corriente_comercio` con pagos netos, `crear_intento_pago_cuenta_corriente` sobre lo terminado, `liquidar_envio` con el índice nuevo.
- Prueba SQL manual en Supabase local (transacción con `rollback`, Comercio del seed): pago de $ 5.000 acreditado sobre un mes vencido; devolución parcial de $ 2.000 → asiento de $ 2.000, deuda $ 2.000, mes vuelve a no pagado, cuenta `pausada_vencimiento`; el mismo aviso repetido → `duplicado_idempotente`; devolución acumulada de $ 3.000 → asiento de $ 1.000; contracargo → asiento de $ 2.000 (el resto), deuda $ 5.000; contracargo repetido → `devolucion_ya_registrada`; 6 avisos (3 al Comercio, 3 al Admin).
- Pruebas automáticas nuevas: `tests/f18-devoluciones-cc.test.ts` (AC-001..AC-004 vía webhook firmado en stub), casos F-18 en `tests/f13-mp-orders.test.ts` (lectura de reembolsos y contracargo de la Order, OK local), `tests/e2e/f18.spec.ts` (Gasto `390×844`, captura `artifacts/ac004-pagar-terminado-390.png`). `tests/f17-cuenta-corriente.test.ts` actualizado: pagar un envío en curso ahora se rechaza (`SIN_SALDO_DEUDOR`), que es el cambio aprobado en P-02.
- Las suites con base de datos y el E2E corren en CI (`pr-checks`); en este contenedor no se pudo generar el archivo de entorno local de pruebas.

## 2026-12-25 — CI, migración en producción y despliegue (T-004, T-005)

- Rol: Developer (mismo agente).
- CI `pr-checks` en verde en el PR #100 (`225aefd`): «Tipos, lint y build» y «Supabase local, RPC/RLS y E2E», que incluye `tests/f18-devoluciones-cc.test.ts` («OK: todas las comprobaciones F-18 pasaron.»), `tests/f17-cuenta-corriente.test.ts` y `tests/e2e/f18.spec.ts` (Gasto `390×844`). El primer run falló en el E2E porque el envío de prueba no tenía motociclista y `liquidar_envio` no generaba el cargo; se corrigió la prueba en `225aefd`.
- `@hemcaceres` eligió «Sí, publicar ahora». PR #100 integrado en `main` (`256eb79`). Migración `0039` aplicada en Supabase remoto en 4 partes (`0039_f18_devoluciones_cc_parte_1..4`); el md5 de `prosrc` de las 5 funciones en remoto coincide con el archivo del repo. `@hemcaceres` publicó Amplify (implementación 25).
- Prueba en producción, sin dejar rastros: en el modo de prueba Mercado Pago no avisa a la app cuando se devuelve un pago, así que se simuló el aviso llamando a `procesar_pago_cuenta_corriente_mp` dentro de un bloque que termina con error a propósito, para deshacer todo. Comercio usado: «Wilson Mandados», con un cargo ficticio de $ 5.000 de octubre. Resultado observado: «Pagar mi cuenta» por $ 6.000,01 rechazado con «El monto no puede superar lo que debés por envíos terminados ($ 6.000).»; pago de $ 5.000 `acreditado`; devolución parcial de $ 2.000 `devuelto` (la deuda pasa de $ 1.000 a $ 3.000; octubre sigue cubierto, por eso no hay pausa); el aviso repetido da `duplicado_idempotente`; el contracargo da `contracargo` por los $ 3.000 restantes (deuda de $ 6.000, octubre vencido, cuenta `pausada_vencimiento`); se encolaron 4 avisos (`cc_devolucion`, `cc_devolucion_admin`, `cc_contracargo`, `cc_contracargo_admin`). Después se comprobó que Wilson quedó igual que antes: `habilitada`, deuda de $ 1.000, sin asientos ni avisos de la prueba.
- Pendiente para cuando exista la cuenta real de Mercado Pago: ver llegar un aviso real de devolución (en el modo de prueba no se envía), junto con la condición `REV-F13-R01`.
