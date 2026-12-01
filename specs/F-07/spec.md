# F-07 — Libro `movimientos` (`liquidar_envio` idempotente), historial de Envíos, comprobante no fiscal, gasto mensual de Comercio y ganancias día/semana de Motociclista

## Origen y necesidad

- **Antecedentes:** `FR-11`, `FR-13`, `FR-14`, `FR-16`, `FR-18`, `UJ-1`, `UJ-2`, `UJ-3` y §7 de [prd.md](../../docs/03-prd/prd.md); [addendum.md](../../docs/03-prd/addendum.md); `AD-1`, `AD-4`, `AD-5`, `AD-7`, `AD-11` de [ARCHITECTURE-SPINE.md](../../docs/04-arquitectura/ARCHITECTURE-SPINE.md) y [review-adversary.md](../../docs/04-arquitectura/reviews/review-adversary.md) (`H3`, `H7`); [DESIGN.md](../../docs/05-ux/DESIGN.md) y [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md); decisiones [DEC-07](../../docs/decisions.md), [DEC-09](../../docs/decisions.md), [DEC-10](../../docs/decisions.md), [DEC-11](../../docs/decisions.md), [DEC-12](../../docs/decisions.md) y [DEC-13](../../docs/decisions.md).
- **Actores y necesidad:**
  - El **Comercio** necesita consultar su historial completo de Envíos confirmados, descargar un comprobante no fiscal imprimible por cada Envío con entrega o cargo, y revisar su gasto acumulado del mes en curso y meses anteriores junto al estado de su cuenta corriente (`Pendiente`, `Facturado`, `Pagado`).
  - El **Particular** necesita consultar su historial de Envíos confirmados (sin ver intentos `pendiente_pago` ni abandonados antes del pago) y descargar su comprobante no fiscal por Envíos con entrega o cargo.
  - El **Motociclista** necesita que cada Envío `entregado`, `no_entregado` o `cancelado` desde `aceptado` genere automáticamente su asiento contable idempotente en `movimientos` y poder consultar sus ganancias por día y por semana (discriminando pendiente de transferencia y transferido) más su historial de viajes.
  - La plataforma (`F-08` futuro) necesita un libro `movimientos` estrictamente append-only y una tabla `liquidaciones` sin superposición de períodos por perfil/tipo (`btree_gist`).

## Alcance y exclusiones

- **Incluye:**
  1. **Esquema DB de `movimientos` y `liquidaciones` (`supabase/migrations/0019_movimientos_y_liquidaciones.sql`):**
     - Tabla `public.movimientos` **append-only**: `id`, `envio_id` (FK `public.envios(id)` `ON DELETE RESTRICT`), `perfil_id` (FK `public.perfiles(id)` `ON DELETE RESTRICT`), `tipo` (`'ganancia_motociclista'`, `'comision'`, `'cargo_cuenta_corriente'`, `'cargo_cancelacion'`, `'ajuste'`), `sentido` (`'debe'`, `'haber'`), `monto_centavos bigint CHECK (monto_centavos > 0)`, `nota text`, `creado_en timestamptz` (sin `actualizado_en` ni `liquidacion_id`).
     - Constraint de coherencia `movimientos_coherencia_tipo`: `comision` exige `perfil_id IS NULL AND envio_id IS NOT NULL AND sentido = 'haber'`; `ganancia_motociclista` y `cargo_cancelacion` exigen `perfil_id IS NOT NULL AND envio_id IS NOT NULL AND sentido = 'haber'`; `cargo_cuenta_corriente` exige `perfil_id IS NOT NULL AND envio_id IS NOT NULL AND sentido = 'debe'`; `ajuste` exige `char_length(trim(coalesce(nota, ''))) > 0`.
     - Índice único parcial **`uq_movimientos_envio_tipo_perfil ON public.movimientos (envio_id, tipo, perfil_id) NULLS NOT DISTINCT WHERE tipo <> 'ajuste'`** (`DEC-11`), más índices de consulta por `(perfil_id, creado_en desc)`, `(envio_id)` y `(tipo, creado_en desc)`.
     - Protección append-only en 3 capas: `REVOKE ALL` para `public, anon, authenticated` + `GRANT SELECT` a `authenticated`; RLS solo `SELECT` (`public.es_admin() OR (perfil_id IS NOT NULL AND perfil_id = auth.uid())`, ocultando `comision` a no-admin y bloqueando toda escritura directa); trigger `BEFORE UPDATE OR DELETE` con error `42501` incluso para roles privilegiados (función trigger con `EXECUTE` revocado según `0008`/`0014`).
     - Tabla `public.liquidaciones`: `id`, `perfil_id` (`NOT NULL`), `tipo` (`'comercio'`, `'motociclista'`), `periodo daterange NOT NULL` (fechas locales en `America/Argentina/Buenos_Aires`, `[inicio, fin)`, acotado y no vacío), `monto_centavos bigint >= 0`, `transferido_en`, `facturado_en`, `pagado_en`, `referencia`, `nota`, `creado_en`, `actualizado_en`.
     - Coherencia de `liquidaciones`: `tipo = 'comercio'` exige `transferido_en IS NULL` y mes calendario exacto `[primer día del mes, primer día del mes siguiente)`; `tipo = 'motociclista'` exige `facturado_en IS NULL AND pagado_en IS NULL`. Exclusión sin superposición mediante `EXCLUDE USING gist (perfil_id extensions.gist_uuid_ops WITH =, tipo extensions.gist_text_ops WITH =, periodo WITH &&)` sobre `btree_gist` (`0001`). RLS `SELECT` propio o `admin`, sin políticas de escritura directa.
     - Regeneración de `lib/database.types.ts`, preservando intacto `GRANT SELECT (<cols>)` de `0015` en `public.envios` (`DEC-07`).
  2. **RPC `liquidar_envio`, integración transaccional y RPCs de consulta (`supabase/migrations/0020_liquidacion_e_historial_rpcs.sql`):**
     - `public.liquidar_envio(p_envio_id uuid) returns jsonb` (`SECURITY DEFINER`, `set search_path = public, extensions`): `REVOKE ALL` de `PUBLIC, anon, authenticated` y `GRANT EXECUTE` solo a `service_role` (`0008`/`0014`). Bloquea el Envío con `FOR UPDATE`, toma `v_ts := coalesce(v_envio.finalizado_en, now())` y usa `ON CONFLICT (envio_id, tipo, perfil_id) WHERE (tipo <> 'ajuste') DO NOTHING`, omitiendo cualquier asiento cuyo monto congelado sea `<= 0`:
       - En `entregado` o `no_entregado`: exige `v_envio.motociclista_id IS NOT NULL`; registra `ganancia_motociclista` (`haber`, `motociclista_id`), `comision` (`haber`, `NULL`), y si `tipo_cliente = 'comercio'` registra `cargo_cuenta_corriente` (`debe`, `cliente_id`, `precio_centavos`).
       - En `cancelado`: verifica **ambas** condiciones: `v_envio.motociclista_id IS NOT NULL` y que el último evento de `envio_eventos` con `estado_nuevo = 'cancelado'` (`ORDER BY creado_en DESC, id DESC LIMIT 1`) tenga `estado_anterior = 'aceptado'`; en ese caso registra `cargo_cancelacion` (`haber`, `motociclista_id`, `cargo_cancelacion_centavos`) y si `tipo_cliente = 'comercio'` registra `cargo_cuenta_corriente` (`debe`, `cliente_id`, `cargo_cancelacion_centavos`). Cualquier otro `cancelado` (`buscando`, `pendiente_pago`, expiración) o estado no final es no-op (`0` filas).
     - Integración transaccional en las versiones vigentes de `0018` de `entregar_envio`, `no_entregar_envio` y `cancelar_envio_cliente` (exclusivamente en rama `v_envio.estado = 'aceptado'`), preservando íntegro el encolado outbox `tareas_salientes`, `reembolsos`, `PIN_BLOQUEADO` y `push_motociclista`. No modificar `_confirmar_envio_interno`, `procesar_pago_mercadopago`, `expirar_envios` ni `cancelar_envio_motociclista`.
     - Cuatro RPCs `SECURITY DEFINER` de lectura (`GRANT EXECUTE TO authenticated` por `0014`, respuesta `{ ok, data | error }`):
       - `obtener_historial_cliente(p_limite int default 50, p_offset int default 0)`: exige `rol IN ('comercio', 'particular')`; lista envíos propios (`cliente_id = auth.uid()`) ocultando `pendiente_pago` y `cancelado` con `buscando_desde IS NULL`; informa `tiene_comprobante` (`true` solo en `entregado`, `no_entregado`, o `cancelado` desde `aceptado` con `motociclista_id IS NOT NULL` y cargo aplicable); **nunca** devuelve `pin_visible`, `destinatario_telefono`, `motociclista_telefono`, `motociclista_id`, `comision_centavos` ni `ganancia_motociclista_centavos`.
       - `obtener_comprobante_envio(p_envio_id uuid)`: exige `rol IN ('comercio', 'particular')` y `cliente_id = auth.uid()` (error uniforme `ENVIO_NO_ENCONTRADO` para inexistentes o ajenos); habilitado únicamente para `entregado`, `no_entregado` y `cancelado` desde `aceptado` (error `COMPROBANTE_NO_DISPONIBLE` para el resto); devuelve datos del envío, datos fiscales de `comercios` si corresponde, fecha/hora y desglose exacto del importe imputado (sin PIN, teléfonos, `motociclista_id`, `comision_centavos`, `ganancia_motociclista_centavos`, `dni_numero` ni `cvu_cbu`).
       - `obtener_gasto_mensual_comercio()`: exige `rol = 'comercio'`; agrega `movimientos` propios (`cargo_cuenta_corriente` y `ajuste` con signo según `sentido`) por mes calendario en `America/Argentina/Buenos_Aires` y cruza 1:1 con `liquidaciones` (`tipo = 'comercio'`) para informar mes en curso, meses anteriores, cantidad de envíos/cargos y estado (`pendiente` / `facturado` / `pagado`).
       - `obtener_ganancias_motociclista(p_limite_viajes int default 50, p_offset_viajes int default 0)`: exige `rol = 'motociclista'`; agrega `movimientos` propios (`ganancia_motociclista`, `cargo_cancelacion` y `ajuste` con signo según `sentido`) en **Hoy**, **Esta semana** (semana ISO lunes–domingo en `America/Argentina/Buenos_Aires`), totales y desglose por período discriminando **pendiente** vs **transferido** mediante `liquidaciones` (`tipo = 'motociclista'`, `l.transferido_en IS NOT NULL`, `(m.creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date <@ l.periodo AND m.creado_en <= l.transferido_en`), más historial de viajes (sin `cliente_telefono`, `destinatario_telefono`, `pin_visible`, `comision_centavos`, `dni_numero` ni `cvu_cbu`).
  3. **Módulo de dominio `modules/liquidacion/`:** `types.ts` y `queries.ts` (respetando la separación entre módulos de `ARCHITECTURE-SPINE.md`).
  4. **Pantallas UX (`DESIGN.md`, `EXPERIENCE.md`, `DEC-10`, voseo rioplatense):**
     - `app/(cliente)/cliente/envios/page.tsx`: historial `Mis envíos` (activos + finalizados confirmados, ocultando `pendiente_pago` y `cancelado` con `buscando_desde IS NULL`), fecha/hora en Buenos Aires, Origen, Destino, Precio/cargo, insignia de estado, estado vacío con coatí (`Coaticito`), navegación a detalle y acceso directo a comprobante cuando `tiene_comprobante = true`.
     - `app/(cliente)/cliente/envios/[id]/comprobante/page.tsx` + enlace desde `Mis envíos` y desde `app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx` en estados habilitados: vista HTML imprimible/exportable vía `window.print()` y `@media print`, leyenda visible `"Comprobante no fiscal — No válido como factura"`, desglose de importes y cero datos sensibles (`DEC-07`).
     - `app/(cliente)/cliente/gasto/page.tsx`: pantalla `Gasto` exclusiva de Comercio (Particular redirigido a `/cliente`), con total del mes en curso, detalle de meses anteriores, cantidad de envíos/cargos y estado (`Pendiente` / `Facturado` / `Pagado`).
     - `app/(motociclista)/motociclista/ganancias/page.tsx`: pantalla `Ganancias` con tarjetas de **Hoy**, **Esta semana**, **Pendiente de transferencia** y **Transferido**, desglose por día y semana en hora BA, historial de viajes con Plus y cargos de cancelación, estado vacío con coatí, controles `≥ 56 px` y columna `≤ 480 px` en desktop.
  5. **Pruebas, CI y documentación (`DEC-12`):** `tests/f07-liquidacion.test.ts`, ampliación de `tests/rls.test.ts`, `tests/e2e/f07.spec.ts`, actualización de `.github/workflows/pr-checks.yml` y `docs/project.md`.

- **Exclusiones explícitas:**
  - Panel de Administrador: marcar ganancias como transferidas, marcar cuentas corrientes como facturadas/pagadas, crear filas `ajuste` manuales, `forzar_estado_admin`, edición de `config`/Zona de servicio, revisión de DNI y reintento manual de reembolsos `fallido` (`F-08`).
  - Facturación electrónica ARCA/AFIP, generación binaria de PDF en servidor (`DEC-10` usa `window.print()`) y split automático de pagos en Mercado Pago (PRD §5–6).
  - Deuda menor en `modules/pagos` ajena a `movimientos` (`VER-F05-09`).
  - Despliegue en nube y servicios remotos (`F-09`).

## Comportamiento y aceptación

- **AC-001 (Liquidación atómica, exacta e idempotente en `movimientos` — `FR-13`, `FR-16`, `FR-18`, `AD-4`, `DEC-11`):**
  - *Condición inicial:* Actores sintéticos (`comercio`, `particular`, `moto1`) en Supabase Docker local; `movimientos` vacía.
  - *Acción:* Recorrer todos los finales: (a) Comercio `entregado`, (b) Particular `entregado`, (c) Comercio `no_entregado`, (d) Comercio `cancelado` desde `aceptado`, (e) Particular `cancelado` desde `aceptado`, (f) Comercio y Particular `cancelado` desde `buscando` / expirado / `pendiente_pago`, y (g) caso borde con `comision_centavos = 0` o `cargo_cancelacion_centavos = 0`; luego invocar `liquidar_envio(id)` repetidas veces con `service_role` sobre cada Envío.
  - *Resultado esperado:* Se insertan los asientos exactos de `AD-4` en la misma transacción (`ganancia_motociclista`, `comision` con `perfil_id IS NULL` y `sentido = 'haber'`, `cargo_cuenta_corriente` solo para Comercio, `cargo_cancelacion` solo si `aceptado → cancelado` con `motociclista_id IS NOT NULL`, `0` filas en `buscando`/`pendiente_pago`/expirado y en `_confirmar_envio_interno`, y omisión sin error de asientos con monto `0`); al re-invocar `liquidar_envio` se producen `0` duplicados (incluido `comision` vía `UNIQUE NULLS NOT DISTINCT`); `monto_centavos > 0` siempre y `comision + ganancia - recargo = precio_base`.
  - *Comprobación prevista:* `tests/f07-liquidacion.test.ts`.

- **AC-002 (Agrupación por día/semana/mes en `America/Argentina/Buenos_Aires` y períodos `liquidaciones` — `AD-4`, `FR-13`, `FR-14`):**
  - *Condición inicial:* Movimientos sintéticos ubicados en bordes de medianoche UTC vs Buenos Aires (`23:30` BA = `02:30 UTC` día siguiente; fin de mes `23:30` BA; domingo `23:30` BA vs lunes `00:30` BA) y filas de prueba en `liquidaciones` (una de Comercio facturada/pagada y una de Motociclista transferida con `transferido_en` anterior a un viaje del mismo día).
  - *Acción:* Consultar `obtener_gasto_mensual_comercio()` y `obtener_ganancias_motociclista()`, e intentar insertar dos `liquidaciones` con períodos superpuestos para el mismo `perfil_id` y `tipo`.
  - *Resultado esperado:* Cada movimiento cae en el día, semana ISO y mes calendario exacto en `America/Argentina/Buenos_Aires` (no UTC); el viaje posterior a `transferido_en` del mismo día sigue figurando **pendiente**; los montos con `ajuste` suman/restan según `sentido`; la superposición de períodos en `liquidaciones` es rechazada por el constraint GiST.
  - *Comprobación prevista:* `tests/f07-liquidacion.test.ts`.

- **AC-003 (Historial `Mis envíos` del Cliente sin `pendiente_pago`/abandonados ni fugas PII — `FR-14`, `DEC-07`, `EXPERIENCE.md`):**
  - *Condición inicial:* Cliente nuevo sin envíos y Clientes (`comercio` y `particular`) con envíos activos, `entregado`, `no_entregado`, `cancelado` desde `aceptado` (con cargo), `cancelado` desde `buscando` (sin cargo), y Particular con `pendiente_pago` y `cancelado` con `buscando_desde IS NULL`, en viewport `390×844`.
  - *Acción:* Navegar a `/cliente/envios` con cliente sin envíos y luego con Comercio y Particular con historial mixto.
  - *Resultado esperado:* Cliente sin envíos ve estado vacío con coatí; clientes con envíos ven activos y finalizados confirmados con fecha/hora BA, Origen, Destino, Precio o cargo e insignia de estado; **nunca** aparecen `pendiente_pago` ni `cancelado` con `buscando_desde IS NULL`; no se expone PIN en estados finales ni teléfonos de terceros; ofrece enlace al detalle y al comprobante solo cuando corresponde.
  - *Comprobación prevista:* `tests/f07-liquidacion.test.ts` + `tests/e2e/f07.spec.ts` (`390×844`) + captura `specs/F-07/artifacts/AC-003-cliente-mis-envios-mobile.png`.

- **AC-004 (Comprobante no fiscal imprimible, estados habilitados y aislamiento — `FR-14`, `DEC-10`, `DEC-07`):**
  - *Condición inicial:* Envío `entregado`, Envío `cancelado` desde `aceptado` (con cargo), Envío `cancelado` desde `buscando` (sin cargo) y otro Cliente sintético distinto.
  - *Acción:* Abrir `/cliente/envios/[id]/comprobante` desde `Mis envíos` y desde `/cliente/envios/[id]` para los casos habilitados, accionar `"Descargar comprobante"` (espiando `window.print()`), e intentar abrir el comprobante del Envío `cancelado` sin cargo y el de un Envío ajeno.
  - *Resultado esperado:* Los casos habilitados muestran leyenda explícita `"Comprobante no fiscal — No válido como factura"`, datos del envío, razón social/CUIT si es Comercio, desglose exacto (precio base + recargo = total, o cargo de cancelación), fecha/hora BA, sin PIN ni teléfonos; `"Descargar comprobante"` invoca `window.print()`; el `cancelado` sin cargo y el Envío ajeno son rechazados sin filtrar información.
  - *Comprobación prevista:* `tests/f07-liquidacion.test.ts` + `tests/e2e/f07.spec.ts` (`390×844`) + captura `specs/F-07/artifacts/AC-004-comprobante-no-fiscal-mobile.png`.

- **AC-005 (Gasto mensual de Comercio y restricción de acceso — `FR-14`, `FR-16`, `EXPERIENCE.md`):**
  - *Condición inicial:* Comercio con envíos liquidados en mes actual y mes anterior (con fila `liquidaciones` `facturado`/`pagado` de prueba) y Particular sintético.
  - *Acción:* Abrir `/cliente/gasto` como Comercio y como Particular, e invocar `obtener_gasto_mensual_comercio()` como Particular/Motociclista.
  - *Resultado esperado:* Comercio visualiza el total exacto del mes en curso y el histórico mensual con cantidad de envíos/cargos y estado (`Pendiente`, `Facturado`, `Pagado`); Particular es redirigido fuera de `/cliente/gasto` y la RPC lo rechaza por rol.
  - *Comprobación prevista:* `tests/f07-liquidacion.test.ts` + `tests/e2e/f07.spec.ts` (`390×844`) + captura `specs/F-07/artifacts/AC-005-comercio-gasto-mensual-mobile.png`.

- **AC-006 (Ganancias del Motociclista por día/semana, pendiente/transferido e historial — `FR-13`, `FR-14`, `EXPERIENCE.md`):**
  - *Condición inicial:* Motociclista nuevo sin viajes y `moto1` con viajes `entregado` (con Plus), `no_entregado` y `cancelado` desde `aceptado` (con cargo), más una liquidación transferida de prueba en período anterior.
  - *Acción:* Abrir `/motociclista/ganancias` en `390×844` para ambos casos.
  - *Resultado esperado:* Sin viajes muestra estado vacío con coatí; `moto1` ve totales exactos de **Hoy**, **Esta semana**, **Pendiente de transferencia** y **Transferido**, desglose por día y semana en hora BA e historial de viajes con ganancia, Plus y cargos (sin PII ni comisión), con controles `≥ 56 px`.
  - *Comprobación prevista:* `tests/f07-liquidacion.test.ts` + `tests/e2e/f07.spec.ts` (`390×844`) + captura `specs/F-07/artifacts/AC-006-motociclista-ganancias-mobile.png`.

- **AC-007 (Seguridad RLS, append-only en `movimientos`, permisos `0014` y cero fugas — `AD-4`, `DEC-07`):**
  - *Condición inicial:* Actores `anon`, `comercio`, `particular`, `moto1`, `moto2`, `admin`.
  - *Acción:* Intentar `INSERT`/`UPDATE`/`DELETE` directos sobre `movimientos` y `liquidaciones` (incluyendo `UPDATE`/`DELETE` privilegiado contra el trigger); consultar filas ajenas o `comision` (`perfil_id IS NULL`) como no-admin; invocar `liquidar_envio` desde `anon`/`authenticated`; auditar `has_function_privilege` de todas las RPCs nuevas/modificadas y comprobar que `envios` mantiene `0015`.
  - *Resultado esperado:* Toda mutación o lectura indebida es rechazada (`0` filas / error RLS / trigger `42501`); `liquidar_envio` inaccesible para `anon`/`authenticated`; `admin` puede leer `movimientos` (incluida `comision`) y `liquidaciones`; permisos RPC cumplen `0014`.
  - *Comprobación prevista:* `tests/rls.test.ts` + `tests/f07-liquidacion.test.ts`.

- **AC-008 (Accesibilidad, responsive `≤ 480 px` desktop y no-regresión `F-01..F-06` — `DESIGN.md`, `DEC-12`):**
  - *Condición inicial:* Build de producción Next.js y Supabase Docker local limpio.
  - *Acción:* Medir alturas táctiles (`≥ 48 px` Cliente / `≥ 56 px` Motociclista) y columna centrada `≤ 480 px` en `1280×800`, y ejecutar todas las suites (`typecheck`, `lint`, `build`, `smoke-day0`, `f02-rpc`..`f06-outbox`, `f07-liquidacion`, `test:rls`, `test:e2e`).
  - *Resultado esperado:* Todo en verde sin regresiones; `.github/workflows/pr-checks.yml` y `docs/project.md` actualizados y puerto `3000` libre tras E2E.
  - *Comprobación prevista:* Suites completas + captura `specs/F-07/artifacts/AC-008-ganancias-gasto-desktop.png`.

## Definiciones acordadas (2026-12-01)

Acordadas por `@joseferchamorro` en conversación de discovery:
1. **Estados habilitados para el comprobante no fiscal (`FR-14`, `DEC-10`):** únicamente Envíos con entrega o cargo (`entregado`, `no_entregado` y `cancelado` desde `aceptado`), excluyendo `cancelado` sin cargo y `expirado`.
2. **Visibilidad en `Mis envíos` del Cliente (`FR-5`, `FR-14`):** ocultar tanto `pendiente_pago` como `cancelado` previos a confirmación de pago (`buscando_desde IS NULL`).

## Aprobación

- **Estado:** Pendiente de aprobación escrita de `@joseferchamorro` y `@hemcaceres` en PR de spec (`spec/f-07-movimientos-historial-ganancias -> main`, `DEC-13`).
- **Rama de implementación prevista:** `feat/f-07-movimientos-historial-ganancias`.
