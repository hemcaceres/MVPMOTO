# F-08 — Panel de Administrador: configuración dinámica (`config` + Zona de servicio), monitoreo, `forzar_estado_admin`, revisión de DNI/suspensiones, liquidaciones/cuentas corrientes, ajustes y reintento de reembolsos `fallido`

## Origen y necesidad

- **Antecedentes:** `FR-2`, `FR-13`, `FR-15`, `FR-16`, `FR-18`, `UJ-4` y §7 de [prd.md](../../docs/03-prd/prd.md); [addendum.md](../../docs/03-prd/addendum.md); `AD-1`, `AD-3`, `AD-4`, `AD-7`, `AD-8`, `AD-9` de [ARCHITECTURE-SPINE.md](../../docs/04-arquitectura/ARCHITECTURE-SPINE.md) y [review-adversary.md](../../docs/04-arquitectura/reviews/review-adversary.md); [DESIGN.md](../../docs/05-ux/DESIGN.md) y [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md); decisiones [DEC-07](../../docs/decisions.md), [DEC-08](../../docs/decisions.md), [DEC-09](../../docs/decisions.md), [DEC-10](../../docs/decisions.md), [DEC-11](../../docs/decisions.md), [DEC-12](../../docs/decisions.md) y [DEC-13](../../docs/decisions.md); notas pendientes `VER-F01-01` ([F-01/evidence.md](../F-01/evidence.md)), `VER-F04-02` ([F-04/evidence.md](../F-04/evidence.md)) y PR #21 ([F-06/evidence.md](../F-06/evidence.md)).
- **Actores y necesidad:**
  - El **Administrador** necesita un panel web operativo (`max-w-[1200px]`, sidebar en desktop y menú en móvil) para supervisar el estado general de la plataforma, inspeccionar Envíos con incidencias (`no_entregado`, pines bloqueados, demoras) accediendo a teléfonos y trazas sin abrir `SELECT` directo sobre `envios` (`VER-F04-02`), y destrabar o cerrar Envíos excepcionales mediante `forzar_estado_admin` con motivo auditable y decisiones explícitas de liquidación y reembolso (`DEC-09`).
  - También necesita revisar documentación privada de Motociclistas (`dni_numero`, `cvu_cbu` y foto de DNI vía signed URL corta desde `dni-documentos`, `VER-F01-01`) y gestionar suspensiones manuales o el levantamiento de suspensiones automáticas de 24 h.
  - Necesita liquidar períodos cerrados de Motociclistas (`Transferido`) y Comercios (`Facturado` → `Pagado`), registrar asientos manuales `ajuste` append-only en `movimientos`, reintentar manualmente reembolsos en estado `'fallido'` preservando su `idempotency_key`, y editar en vivo los parámetros de `config` (`tarifa`, `comisión`, `franjas_criticas`, `cargo_cancelacion <= precio_minimo`) y el polígono de **Zona de servicio** en mapa Leaflet (`DEC-10`).

## Alcance y exclusiones

- **Incluye:**
  1. **Hardening DB y auditoría (`supabase/migrations/0021_admin_hardening_y_auditoria.sql`):**
     - Preservar intactos el `GRANT SELECT (<cols>)` de `0015` en `public.envios` (`DEC-07`, `VER-F04-02`), las `0` políticas de escritura directa en `motociclistas_privado` (`0014`, `VER-F01-01`), la invisibilidad de `envio_pines` (`0004`, `AD-8`) y el bloqueo de `suscripciones_push`/`private.despacho_config` (`0017`).
     - Eliminar políticas `UPDATE` directas remanentes de `admin` sobre `public.config` (`config_update_solo_admin`) y `public.motociclistas` (`motociclistas_update_solo_admin`) para canalizar toda mutación por RPC `SECURITY DEFINER` validada.
     - Trigger `BEFORE UPDATE` sobre `public.config` validando el schema JSON de `franjas_criticas` (array de máx. 24 objetos con `dias` no vacío de enteros únicos en `0..6`, `desde` y `hasta` en formato `HH:MM` y `desde <> hasta`).
     - Constraint en `public.liquidaciones`: `CHECK (pagado_en IS NULL OR (facturado_en IS NOT NULL AND pagado_en >= facturado_en))` para garantizar la secuencia `Pendiente → Facturado → Pagado`.
     - Índice único parcial `uq_tareas_salientes_reembolso_activa ON public.tareas_salientes (reembolso_id) WHERE tipo = 'reembolso' AND estado IN ('pendiente', 'procesando')` para impedir reintentos paralelos duplicados.
     - Tabla append-only `public.admin_auditoria` (`id`, `admin_id`, `accion`, `entidad`, `entidad_id`, `motivo`, `detalle jsonb` sin PII, `creado_en`), con `SELECT` solo `admin`, sin escritura directa desde clientes y trigger anti-`UPDATE`/`DELETE` (`42501`).
  2. **RPCs administrativas e integración (`supabase/migrations/0022_admin_rpcs.sql`):**
     - Todas las RPCs admin nuevas son `SECURITY DEFINER`, `set search_path = public, extensions`, `REVOKE ALL FROM PUBLIC, anon`, `GRANT EXECUTE TO authenticated` (`0014`), validando al inicio `auth.uid() IS NOT NULL AND public.es_admin()` (`NO_AUTENTICADO` / `NO_AUTORIZADO`), devolviendo `{ ok, data | error }` y registrando trazabilidad en `admin_auditoria` en mutaciones.
     - **Resumen y monitoreo de Envíos:**
       - `admin_obtener_resumen_operativo()`: conteos de envíos activos por estado, `no_entregado`, motociclistas disponibles/suspendidos, reembolsos `fallido` y `tareas_salientes` en `fallida`.
       - `admin_listar_envios(p_estado, p_busqueda, p_solo_incidencias, p_limite, p_offset)`: listado operativo sin teléfonos masivos, con banderas `pin_bloqueado`, `tiene_reembolso_fallido`, nombres y montos.
       - `admin_obtener_detalle_envio(p_envio_id)` (`VER-F04-02`): devuelve `destinatario_telefono`, `cliente_telefono`, `motociclista_telefono`, estado PIN (`intentos_fallidos`, `max_intentos_pin`, `pin_bloqueado`, **nunca** `pin_visible` ni `pin_hash`), `envio_eventos`, `ofertas`, `pagos`, `reembolsos`, `movimientos` y `tareas_salientes` (sin secretos).
     - **`forzar_estado_admin(p_envio_id, p_estado_destino, p_motivo, p_liquidar, p_reembolsar)` (`DEC-09` #3):**
       - Exige `motivo` no vacío (`MOTIVO_OBLIGATORIO`) y flags no nulos (`FLAGS_OBLIGATORIOS`); bloquea el Envío con `FOR UPDATE`.
       - Rechaza sacar de estados finales (`entregado`, `no_entregado`, `cancelado` → `ENVIO_YA_FINALIZADO`, indicando usar `ajuste`), rechaza mismo estado y rechaza destinos `pendiente_pago`, `aceptado` o `retirado` (`TRANSICION_NO_PERMITIDA`).
       - `aceptado → buscando`: exige `p_liquidar = false AND p_reembolsar = false`; libera `motociclista_id` y `aceptado_en`, reinicia `buscando_desde = now()` (`AD-7`), marca `'expirada'` la oferta del motociclista liberado, elimina ofertas `'tomada_por_otro'`, ejecuta `generar_ofertas(p_envio_id)`, inserta `envio_eventos` (`actor_rol = 'admin'`, no suma suspensiones `FR-12`) y encola `push_cliente` + `push_motociclista`.
       - `aceptado / retirado → entregado / no_entregado`: exige `p_reembolsar = false` (`REEMBOLSO_NO_APLICABLE`); si `p_liquidar = true`, invoca `liquidar_envio(p_envio_id)` atómicamente (rollback con `RAISE EXCEPTION` si falla) y encola push correspondiente.
       - `pendiente_pago / buscando / aceptado / retirado → cancelado`: exige `p_liquidar = false` si el origen es `pendiente_pago`, `buscando` o `retirado`; si el origen es `buscando`, expira ofertas `'pendiente'`; si `p_reembolsar = true`, exige `tipo_cliente = 'particular'`, pago aprobado principal existente sin reembolso previo distinto de `'rechazado'` (`REEMBOLSO_YA_EXISTENTE`), calcula monto (`greatest(0, precio - cargo_cancelacion)` si `aceptado → cancelado` con `p_liquidar = true`, o `precio` total en el resto) e inserta en `reembolsos` (`motivo = 'admin'`, `idempotency_key = 'reembolso:' || v_pago.id || ':admin'`) + tarea `'reembolso'` en `tareas_salientes`; encola push (salvo origen `pendiente_pago`).
       - **Coherencia con `F-07` (`0020`):** actualizar `obtener_historial_cliente` y `obtener_comprobante_envio` para verificar existencia de asiento aplicable en `movimientos` antes de informar `tiene_comprobante = true` o cargo imputado cuando un envío fue cerrado por el Admin con `p_liquidar = false`.
     - **Motociclistas y suspensiones (`VER-F01-01`):**
       - `admin_listar_motociclistas(p_filtro, p_busqueda, p_limite, p_offset)`: listado con estado de disponibilidad, suspensión manual/automática, envío activo (bandera/id), cancelaciones recientes y `dni_enmascarado`.
       - `admin_obtener_motociclista_detalle(p_perfil_id)`: devuelve solo en lectura `dni_numero`, `dni_foto_path`, `cvu_cbu`, `telefono`, historial reciente y saldo pendiente.
       - `admin_actualizar_suspension_motociclista(p_perfil_id, p_suspendido_admin, p_levantar_suspension_temporal, p_motivo)`: al suspender marca `suspendido_admin = true`, `disponible = false`, expira `ofertas` `pendiente` y devuelve advertencia si tiene envío activo (sin alterarlo); al reactivar limpia `suspendido_admin = false` y, si `p_levantar_suspension_temporal = true`, limpia `suspendido_hasta = null` y fija `ultima_suspension_fin = now()`.
     - **Liquidaciones, Cuentas Corrientes, Ajustes y Reembolsos `fallido`:**
       - `admin_listar_liquidaciones_motociclistas(...)` y `admin_marcar_liquidacion_motociclista_transferida(p_perfil_id, p_periodo_desde, p_periodo_hasta, p_referencia, p_nota)`: por defecto consulta semanas ISO cerradas en BA (y permite rango cerrado personalizado `[desde, hasta)` con `hasta <= hoy_ba`), calcula el monto neto en SQL (`haber - debe`), exige saldo `> 0`, captura superposición GiST (`PERIODO_SUPERPUESTO`) y respeta cierre de período BA (`VER-F07-01`).
       - `admin_listar_cuentas_corrientes_comercios(...)` y `admin_actualizar_liquidacion_comercio(p_perfil_id, p_mes_inicio, p_accion, p_referencia, p_nota)`: mes calendario cerrado en BA, secuencia estricta `pendiente → facturado → pagado`, calcula neto en SQL (`debe - haber`).
       - `admin_listar_movimientos(...)` y `admin_crear_ajuste_movimiento(p_perfil_id, p_sentido, p_monto_centavos, p_nota, p_envio_id)`: inserta fila `tipo = 'ajuste'` con `creado_en = now()` (sin retrofechado) para `comercio` o `motociclista`, validando `monto > 0` y `nota` obligatoria.
       - `admin_listar_reembolsos(...)` y `admin_reintentar_reembolso(p_reembolso_id, p_motivo)`: exclusivo para `estado = 'fallido'`; conserva intacta `reembolsos.idempotency_key`, pasa `estado` a `'pendiente'`, limpia `error_detalle` e inserta una nueva tarea en `tareas_salientes` (`clave_idempotencia = 'reembolso:' || id || ':reintento:' || n`, preservando el registro previo fallido para auditoría).
     - **Configuración y Zona de servicio (`DEC-08`, `DEC-10`):**
       - `admin_obtener_config()`: devuelve parámetros de `config`, `zona_servicio_geojson` y `zona_area_km2`.
       - `admin_actualizar_config(...)`: valida valores positivos, `porcentaje_comision` `0..100`, `cargo_cancelacion_centavos <= precio_minimo_centavos` (`CARGO_SUPERA_MINIMO`) y schema de `franjas_criticas`.
       - `admin_actualizar_zona_servicio(p_geojson jsonb)`: valida `Polygon` GeoJSON (`4..500` puntos, `ST_IsValid` sin `ST_MakeValid` silencioso), aplica `ST_ForcePolygonCCW`, exige área esférica en `geography` entre `10.000 m²` y `5.000 km²` y actualiza `config.zona_servicio`.
     - Regeneración de `lib/database.types.ts`.
  3. **Módulo `modules/admin/`:** `types.ts`, `errors.ts`, `queries.ts` y `actions.ts` (signed URL corta TTL 60 s vía cliente autenticado `createClient()` sobre `dni-documentos` validando `<perfil_id>/...` y manejo gracioso de objeto ausente, más disparo inmediato best-effort vía `lib/despacho/trigger.ts`, sin importar otros `modules/*`).
  4. **UI Panel de Administrador (`app/(admin)/`, `AdminShell` `max-w-[1200px]`, controles `≥ 48 px`, español rioplatense):**
     - `components/app-shell.tsx`: ítems de navegación `Resumen`, `Envíos`, `Motociclistas`, `Liquidaciones`, `Configuración`, `Cuenta`.
     - `/admin` (`app/(admin)/admin/page.tsx`): Resumen operativo con tarjetas y accesos directos a incidencias.
     - `/admin/envios` y `/admin/envios/[id]`: filtro por estado/incidencias/búsqueda, detalle con teléfonos vía RPC admin, estado PIN (sin secreto), timeline `envio_eventos`, pagos/reembolsos/movimientos y acción `forzar_estado_admin` (motivo obligatorio + flags explícitos de liquidación y reembolso sin / parcial / total cuando aplique).
     - `/admin/motociclistas` y `/admin/motociclistas/[id]`: listado con filtros y badge de envío activo, detalle con `dni_numero`, `cvu_cbu` y visor de DNI por signed URL corta (solo lectura), más acciones **Suspender** (con alerta si tiene envío activo) y **Reactivar** (con opción para levantar suspensión automática 24 h).
     - `/admin/liquidaciones`: gestión de **Ganancias Motociclistas** (semana ISO cerrada por defecto + rango cerrado personalizado, `Marcar como transferido`), **Cuentas Corrientes Comercios** (mes cerrado BA, `Marcar como facturado` / `Marcar como pagado`), **Ajustes manuales** append-only en `movimientos` y **Reembolsos** (destacando `'fallido'` con `Reintentar reembolso`).
     - `/admin/configuracion`: formulario de parámetros de `config`, editor de `franjas_criticas` y editor interactivo de polígono de **Zona de servicio** sobre `leaflet ^1.9.4` nativo (vértices arrastrables, inserción intermedia, eliminación con mínimo 3, restaurar polígono, área en km², probador de punto en zona y sección colapsable Importar/Exportar GeoJSON, sin nuevas dependencias).
  5. **Pruebas, CI y documentación (`DEC-12`):** `tests/f08-admin.test.ts`, ampliación de `tests/rls.test.ts`, `tests/e2e/f08.spec.ts` + capturas en `specs/F-08/artifacts/`, actualización de `.github/workflows/pr-checks.yml` y `docs/project.md`.

- **Exclusiones explícitas:**
  - Edición de `dni_numero` o `cvu_cbu` de Motociclistas por parte del Administrador (solo consulta/revisión).
  - Reembolsos excepcionales en `no_entregado` (solo en `cancelado` sobre Particular pagado) y reintento manual sobre reembolsos `'rechazado'` (estado terminal de Mercado Pago).
  - Migración a `MultiPolygon` o instalación de plugins externos de dibujo en Leaflet (`DEC-10`).
  - Edición/borrado de `movimientos` (append-only) y alta/promoción de usuarios `admin` desde UI (`DEC-11`).
  - Preparación de despliegue en nube, Supabase remoto, SMTP real, Vercel Hobby, ORS API real y Mercado Pago sandbox público (`F-09`).

## Comportamiento y aceptación

- **AC-001 (Acceso por rol, navegación `AdminShell` y resumen operativo — `FR-15`, `DESIGN.md`, `EXPERIENCE.md`):**
  - *Condición inicial:* Actores sintéticos `anon`, `comercio`, `particular`, `moto1`, `admin` y envíos/motociclistas/reembolsos de prueba en Supabase local; viewports `1280×800` y `390×844`.
  - *Acción:* Navegar a `/admin` y subrutas con cada rol y verificar métricas operativas en `/admin`.
  - *Resultado esperado:* Actores no-admin son redirigidos sin filtrar datos; `admin` navega entre `Resumen`, `Envíos`, `Motociclistas`, `Liquidaciones`, `Configuración` y `Cuenta` dentro de `max-w-[1200px]` (desktop) y menú móvil (`390×844`), con controles táctiles `≥ 48 px` y contadores exactos (activos, `no_entregado`, motos disponibles/suspendidas, reembolsos `fallido` y tareas `fallida`).
  - *Comprobación prevista:* `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` + capturas `specs/F-08/artifacts/AC-001-admin-resumen-desktop.png` y `specs/F-08/artifacts/AC-001-admin-resumen-mobile.png`.

- **AC-002 (Monitoreo de Envíos y acceso seguro a teléfonos vía RPC — `FR-15`, `FR-18`, `VER-F04-02`, `DEC-07`):**
  - *Condición inicial:* Envíos sintéticos en múltiples estados (incluidos `no_entregado` y `pendiente_pago`), con teléfonos y eventos registrados.
  - *Acción:* Filtrar y buscar en `/admin/envios`, abrir `/admin/envios/[id]` e inspeccionar detalle; intentar `SELECT destinatario_telefono FROM public.envios` directo como `admin`.
  - *Resultado esperado:* El listado filtra por estado/incidencia/búsqueda sin exponer teléfonos masivamente; el detalle muestra `cliente_telefono`, `destinatario_telefono`, `motociclista_telefono`, estado del PIN (`intentos_fallidos`, `pin_bloqueado`, sin `pin_visible`/`pin_hash`), timeline, pagos, reembolsos y movimientos vía RPC admin; el `SELECT` directo de `destinatario_telefono` sigue siendo rechazado (`42501`, `0015`).
  - *Comprobación prevista:* `tests/f08-admin.test.ts` + `tests/rls.test.ts` + `tests/e2e/f08.spec.ts` + captura `specs/F-08/artifacts/AC-002-admin-envios-detalle-desktop.png`.

- **AC-003 (`forzar_estado_admin`: matriz de transiciones, motivo obligatorio, liquidación/reembolso y bloqueo de finales — `FR-15`, `DEC-09`, `AD-1`, `AD-4`):**
  - *Condición inicial:* Envío Comercio `aceptado`, Envío Comercio `aceptado` a entregar directo, Envío Particular `retirado` pagado, Envío Particular `aceptado` pagado a cancelar con reembolso parcial (`precio - cargo_cancelacion`), y Envío `entregado` ya liquidado en `movimientos`.
  - *Acción:* Intentar forzar sin `motivo`; forzar `aceptado → buscando`; forzar `aceptado → entregado` con `p_liquidar = true`; forzar `aceptado → cancelado` en Particular pagado con `p_liquidar = true` y reembolso parcial; forzar `retirado → cancelado` en Particular pagado con reembolso total; forzar `aceptado → cancelado` con `p_liquidar = false` y verificar `Mis envíos`/comprobante; intentar forzar un envío ya en estado final.
  - *Resultado esperado:* Sin `motivo` o fuera de matriz es rechazado; `aceptado → buscando` libera al motociclista, reinicia `buscando_desde`, genera ofertas y no suma suspensión (`FR-12`); `aceptado/retirado → entregado/no_entregado` liquida atómicamente si `p_liquidar = true` y rechaza `p_reembolsar = true`; `cancelado` en Particular pagado encola reembolso exacto (parcial o total) con `motivo = 'admin'` sin duplicados; si `p_liquidar = false` en `aceptado → cancelado`, `Mis envíos` no muestra cargo ni comprobante inexistente; envíos finales liquidados son rechazados indicando usar `ajuste`.
  - *Comprobación prevista:* `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` + captura `specs/F-08/artifacts/AC-003-admin-forzar-estado-desktop.png`.

- **AC-004 (Motociclistas: revisión DNI por signed URL corta, CVU/CBU y suspender/reactivar — `FR-2`, `FR-15`, `DEC-07`, `VER-F01-01`):**
  - *Condición inicial:* `moto1` Disponible con archivo PNG sintético en `dni-documentos/<moto1_id>/dni-frente.png`, `dni_numero`, `cvu_cbu`, un caso con envío activo y otro con suspensión automática temporal (`suspendido_hasta > now()`).
  - *Acción:* Abrir `/admin/motociclistas` y el detalle de `moto1`; solicitar visualización de DNI; suspender `moto1` (verificando alerta si tiene envío activo); luego reactivar levantando también suspensión automática.
  - *Resultado esperado:* Se muestran `dni_numero` y `cvu_cbu` en solo lectura y la imagen del DNI carga mediante signed URL temporal (`60 s`, sin URL pública ni escritura directa en `motociclistas_privado`); suspender fija `suspendido_admin = true`, `disponible = false` y expira ofertas pendientes sin alterar envíos activos; reactivar restaura elegibilidad (y limpia `suspendido_hasta` fijando `ultima_suspension_fin = now()` cuando se solicita).
  - *Comprobación prevista:* `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` + captura `specs/F-08/artifacts/AC-004-admin-motociclistas-dni-desktop.png`.

- **AC-005 (Liquidaciones de Motociclistas y Cuentas Corrientes de Comercios con período cerrado BA — `FR-13`, `FR-15`, `FR-16`, `AD-4`, `VER-F07-01`):**
  - *Condición inicial:* Movimientos sintéticos en semana ISO cerrada y semana actual abierta para `moto1`, y en mes calendario cerrado y mes actual abierto para `comercio`.
  - *Acción:* En `/admin/liquidaciones`, marcar ganancias cerradas de `moto1` como `Transferido` (con referencia) y marcar cuenta corriente cerrada de `comercio` como `Facturado` y luego `Pagado`; intentar marcar período abierto, período superpuesto o `Pagado` sin `Facturado` previo.
  - *Resultado esperado:* Los montos se calculan en SQL en hora `America/Argentina/Buenos_Aires` (coincidiendo exactamente con `/motociclista/ganancias` y `/cliente/gasto`), los períodos cerrados quedan persistidos y visibles en las vistas de Motociclista y Comercio; período abierto, superposición GiST y salto `Pendiente → Pagado` son rechazados.
  - *Comprobación prevista:* `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` + captura `specs/F-08/artifacts/AC-005-admin-liquidaciones-desktop.png`.

- **AC-006 (Ajustes manuales append-only en `movimientos` — `FR-15`, `AD-4`, `DEC-11`):**
  - *Condición inicial:* `comercio` y `moto1` con movimientos previos conocidos.
  - *Acción:* Crear `ajuste` (`debe` y `haber`, `monto > 0`, `nota` obligatoria) desde `/admin/liquidaciones`; intentar crear sin nota, con monto `<= 0` o para un Particular.
  - *Resultado esperado:* Inválidos rechazados; el ajuste válido inserta una fila `tipo = 'ajuste'` con `creado_en = now()` sin alterar asientos previos ni disparar el trigger anti-mutación (`42501`), impactando de inmediato en los totales de Admin, Comercio (`/cliente/gasto`) y Motociclista (`/motociclista/ganancias`).
  - *Comprobación prevista:* `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts`.

- **AC-007 (Reintento manual de reembolsos `fallido` preservando `idempotency_key` — `FR-15`, nota PR #21):**
  - *Condición inicial:* Reembolso de Particular en estado `'fallido'` con `idempotency_key` conocida y su `tareas_salientes` en `'fallida'`, más un reembolso `'aprobado'` y otro `'rechazado'`.
  - *Acción:* Pulsar **Reintentar reembolso** en `/admin/liquidaciones` sobre el `'fallido'` y despachar outbox en modo stub (`/api/tareas/despachar`); intentar reintentar `'aprobado'` y `'rechazado'`.
  - *Resultado esperado:* El reembolso `'fallido'` vuelve a `'pendiente'` conservando **exactamente** su `idempotency_key` original, genera una nueva tarea de reintento en `tareas_salientes` (preservando la fallida previa) y al despachar reconcilia a `'aprobado'` sin duplicar registros; `'aprobado'` y `'rechazado'` son rechazados.
  - *Comprobación prevista:* `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts`.

- **AC-008 (Configuración dinámica `config`, `franjas_criticas` y editor de Zona de servicio en Leaflet — `FR-15`, `DEC-08`, `DEC-10`):**
  - *Condición inicial:* `public.config` inicial (tarifa, franjas críticas y polígono de Puerto Iguazú).
  - *Acción:* Intentar guardar `cargo_cancelacion > precio_minimo`, `franjas_criticas` inválidas o polígono auto-intersectado/invertido; editar tarifa por km, recargo, franjas críticas y ajustar el polígono de Zona de servicio en el editor Leaflet (y probar punto dentro/fuera); luego cotizar un nuevo envío y verificar un envío previo.
  - *Resultado esperado:* Valores inválidos son rechazados en DB y UI; cambios válidos persisten en `config` (con `ST_ForcePolygonCCW` y área válida en `geography`); las nuevas cotizaciones usan al instante la tarifa, franja y `ST_Covers` actualizadas, sin alterar precios congelados de envíos anteriores.
  - *Comprobación prevista:* `tests/f08-admin.test.ts` + `tests/e2e/f08.spec.ts` + captura `specs/F-08/artifacts/AC-008-admin-config-zona-desktop.png`.

- **AC-009 (Seguridad RLS, permisos `0014`/`0015`, auditoría admin y no-regresión `F-01..F-07` — `DEC-07`, `DEC-12`):**
  - *Condición inicial:* Actores `anon`, `comercio`, `particular`, `moto1`, `moto2`, `admin` y build de producción Next.js sobre Supabase Docker local limpio.
  - *Acción:* Intentar invocar todas las RPCs/actions admin desde roles no-admin e `UPDATE` directo sobre `config`/`motociclistas`/`admin_auditoria`; auditar `has_function_privilege` (`0014`) y columnas de `envios` (`0015`); ejecutar batería completa (`typecheck`, `lint`, `build`, `smoke-day0`, `f02-rpc`..`f08-admin`, `test:rls`, `test:e2e`).
  - *Resultado esperado:* Cero accesos o escrituras indebidas, `0014`/`0015` intactos, `admin_auditoria` append-only solo legible por `admin`, todas las suites en verde sin regresiones, `.github/workflows/pr-checks.yml` y `docs/project.md` actualizados y puerto `3000` libre tras E2E.
  - *Comprobación prevista:* `tests/rls.test.ts` + `tests/f08-admin.test.ts` + suites completas.

## Definiciones acordadas (2026-12-02)

Acordadas por `@joseferchamorro` en conversación de discovery:
1. **Editor de Zona de servicio (`DEC-10`):** editor interactivo de polígono simple (`Polygon`) construido directamente sobre `leaflet ^1.9.4` nativo (vértices arrastrables, inserción intermedia, eliminación con mínimo 3, restaurar polígono, área y probador de punto) + importar/exportar GeoJSON, sin agregar librerías externas ni migrar a `MultiPolygon`.
2. **DNI/CVU de Motociclistas (`VER-F01-01`):** el Administrador únicamente **revisa/consulta** `dni_numero`, `cvu_cbu` y la foto de DNI vía signed URL corta (sin editarlos desde el panel).
3. **Suspensiones de Motociclistas:** se permite suspender mostrando alerta si el motociclista tiene un envío activo (sin modificar ese envío automáticamente), y el botón **Reactivar** permite levantar también la suspensión automática temporal de 24 h (`suspendido_hasta`).
4. **Transiciones y reembolsos en `forzar_estado_admin` (`DEC-09` #3):** se permite forzar `aceptado → entregado / no_entregado` directo (además de desde `retirado`), y al forzar `cancelado` sobre un Particular pagado se elige explícitamente entre **sin reembolso / reembolso parcial (`precio - cargo_cancelacion`) / reembolso total (`precio`)**.

## Aprobación

- **Estado:** Pendiente de aprobación escrita de `@joseferchamorro` y `@hemcaceres` en PR de spec (`spec/f-08-panel-admin -> main`, `DEC-13`).
- **Rama de implementación prevista:** `feat/f-08-panel-admin`.
