# F-02 — Cotización en mapa, validación de Zona de servicio y creación de Envío para Comercio con PIN

## Origen y necesidad

- **Antecedentes:** `FR-3`, `FR-4`, `FR-8`, `FR-16` de [prd.md](../../docs/03-prd/prd.md), `AD-1`, `AD-3`, `AD-4`, `AD-5`, `AD-8`, `AD-9`, `AD-10` de [ARCHITECTURE-SPINE.md](../../docs/04-arquitectura/ARCHITECTURE-SPINE.md), [DESIGN.md](../../docs/05-ux/DESIGN.md) y [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md).
- **Actores y necesidad:** Un Comercio en Puerto Iguazú necesita cotizar un envío A→B sobre un mapa real, validar que ambos puntos estén dentro de la Zona de servicio, ver el desglose de tarifa (incluido eventual recargo por franja crítica) y confirmar el pedido a cuenta corriente en ≤ 60 segundos recibiendo el PIN de 4 dígitos para entregar al destinatario.

## Alcance y exclusiones

- **Incluye:**
  1. **Mapa interactivo Leaflet + OpenStreetMap** en `/cliente` (con atribución OSM visible) y hoja inferior móvil-first (`DESIGN.md`, máx. 480 px en escritorio, una acción principal por pantalla, español rioplatense con voseo).
  2. **Autocompletado, recientes y ajuste manual de pin (`AD-9`):** búsqueda de direcciones acotada a Puerto Iguazú (desde la 3.ª letra) mediante `integrations/ors`, destinos recientes del Cliente (si existen) y pin arrastrable en el mapa; las coordenadas finales del pin son las que se validan, cotizan y persisten. Cuando un Comercio aún tiene `comercios.origen_punto` en `NULL` (alta `F-01`) o modifica su dirección/pin de origen, la UI pregunta explícitamente si ese punto será su **origen fijo** (persistiendo en `comercios` vía `actualizar_origen_comercio` para precargarlo en futuros envíos) o **eventual** (usándolo solo en ese envío sin sobrescribir `comercios`). *(Acordado por el usuario el 2026-11-28).*
  3. **Integración OpenRouteService (`DEC-05`):** módulo servidor `integrations/ors` (`geocode/autocomplete` y ruta `driving-car`) con adaptador/stub determinista para pruebas locales sin red externa.
  4. **Validación de Zona de servicio (`ST_Covers`):** verificación contra `config.zona_servicio` para Origen y Destino tanto en UI como dentro de las RPCs (`cotizar_envio`, `crear_envio`), bloqueando puntos fuera de Puerto Iguazú con `"Por ahora llegamos solo dentro de Puerto Iguazú."`.
  5. **Fórmula única de Precio y Franja crítica (`FR-4`, `DEC-08`, `DEC-11`):** función SQL `calcular_precio` en centavos `bigint` (`precio_minimo`, `tarifa_km`, `porcentaje_comision` con `ROUND()`, `recargo_franja` según `America/Argentina/Buenos_Aires`, `ganancia_motociclista = (precio_base - comision) + recargo` y `cargo_cancelacion`), respaldada por tabla `cotizaciones` con TTL de 10 min y detección de `PRECIO_CAMBIO`.
  6. **Creación y confirmación de Envío para Comercio (`FR-3`, `FR-16`, `AD-3`, `AD-4`):** el Comercio completa descripción (chips `"¿Qué es?"` + texto editable) y destinatario (nombre y teléfono), revisa la cotización y confirma con `"Pedir moto"`. Se inserta en `envios` (`estado = 'buscando'`, `buscando_desde = now()`, montos congelados), 1 evento en `envio_eventos`, 1 fila en `envio_pines` (4 dígitos aleatorios en servidor + hash) y **0 filas** en `movimientos`. Permite múltiples envíos activos en simultáneo para un mismo Comercio *(acordado por el usuario el 2026-11-28)*.
  7. **Seguimiento inicial con PIN (`/cliente/envios/[id]`):** pantalla con estado `"Buscando moto cerca…"`, ilustración del coatí, tiempo transcurrido, resumen del envío y el PIN de 4 dígitos (`"Dale este PIN a quien recibe: XXXX"`) en tipografía `pin`.
  8. **Alcance para Particular en `/cliente` durante F-02:** el Particular puede usar el mapa, validar zona, usar el atajo `"Soy yo"` y ver la cotización completa con desglose y recargo, pero con el botón de confirmación/pago deshabilitado y aviso claro de que Mercado Pago se habilita en `F-05` (sin crear filas `pendiente_pago` huérfanas ni violar `AD-5`). *(Acordado por el usuario el 2026-11-28).*
- **Excluye:**
  - Disponibilidad del Motociclista (`ubicaciones`), ofertas cercanas, ampliación de radio cada 3 min y aceptación atómica (`F-03`).
  - Seguimiento en vivo por Realtime (`≤ 15 s`), retiro, validación de PIN por el Motociclista, llamada `tel:` y `No entregado` (`F-04`).
  - Mercado Pago Checkout Pro (sandbox + webhook HMAC), creación en `pendiente_pago`, expiración automática 10 min y cancelaciones/reembolsos (`F-05`).
  - Outbox `tareas_salientes`, Web Push VAPID y sonido/vibración (`F-06`).
  - Libro `movimientos`, `liquidar_envio`, historial completo/comprobante/gasto mensual (`F-07`) y panel Admin (`F-08`).
  - Validación con API real de OpenRouteService y despliegue en nube (`F-09`).

## Comportamiento y aceptación

- **AC-001 (Fórmula única de precio y franja crítica en Postgres):** Dada la configuración semilla en `config`, al invocar `calcular_precio(distancia_m, momento)` para distancia corta (aplica `precio_minimo`), distancia mayor (aplica `tarifa_km × distancia`), horario fuera de franja crítica (`recargo = 0`) y horario dentro de franja crítica en `America/Argentina/Buenos_Aires` (`recargo > 0`, `comision = ROUND()`, `ganancia = (precio_base - comision) + recargo`), los montos en centavos `bigint` coinciden exactamente con la fórmula del contrato y `cargo_cancelacion <= precio_base`.
- **Comprobación prevista de AC-001:** Suite de integración SQL/RPC ejecutada contra Supabase local (`Docker`) verificando los 4 casos de cálculo de `calcular_precio` y redondeo.

- **AC-002 (Validación `ST_Covers` y manejo de errores en español rioplatense):** Con un Comercio autenticado y `integrations/ors` en modo stub local, al ingresar un Origen o Destino fuera del polígono de `config.zona_servicio`, dejar campos obligatorios vacíos o simular indisponibilidad de ORS: (a) fuera de zona muestra `"Por ahora llegamos solo dentro de Puerto Iguazú."`, deshabilita continuar y el RPC rechaza con error controlado sin insertar en `envios`; (b) ORS caído o dirección inexistente muestra mensaje claro sin códigos técnicos ni pérdida de datos ingresados.
- **Comprobación prevista de AC-002:** Prueba de integración RPC + E2E Playwright contra stub local + captura móvil (`390×844`) en `specs/F-02/artifacts/AC-002-fuera-de-zona-mobile.png`.

- **AC-003 (Mapa Leaflet/OSM, ajuste manual de pin, origen fijo/eventual y pantalla Confirmar):** Un Comercio abre `/cliente`, toca `"¿A dónde lo llevamos?"`, busca una dirección (≥ 3 letras), arrastra el pin en el mapa para ajustar el punto, selecciona un chip `"¿Qué es?"` (editable), completa destinatario y toca `"Ver precio"`. Cuando el Comercio no tiene `origen_punto` guardado o modifica el origen, la UI pregunta si ese punto será su origen fijo o es eventual y solo persiste en `comercios.origen_punto` si elige guardarlo como fijo. El mapa renderiza tiles OSM con atribución visible y ruta en `#B3401F`; la cotización usa las coordenadas finales del pin ajustado y muestra distancia, `Precio base`, insignia ocre de recargo cuando corresponde y `Total` en tipografía `price`.
- **Comprobación prevista de AC-003:** E2E Playwright en móvil (`390×844`) con interceptación determinista de tiles OSM + capturas `specs/F-02/artifacts/AC-003-nuevo-envio-mapa-mobile.png` y `specs/F-02/artifacts/AC-003-confirmar-cotizacion-mobile.png`.

- **AC-004 (Creación/confirmación de Envío para Comercio en ≤ 60 s con PIN):** Partiendo desde `/cliente`, un Comercio completa el pedido y toca `"Pedir moto"` en ≤ 60 s. Se crea 1 fila en `envios` en estado `buscando` con `buscando_desde` y montos congelados, 1 fila en `envio_eventos` (`NULL -> buscando`), 1 fila en `envio_pines` (PIN de 4 dígitos, `intentos_fallidos = 0`) y **0 filas** en `movimientos`; la app navega a `/cliente/envios/[id]` mostrando `"Buscando moto cerca…"`, resumen y `"Dale este PIN a quien recibe: XXXX"`, persistiendo al recargar.
- **Comprobación prevista de AC-004:** E2E Playwright midiendo duración total del flujo + verificación de filas en DB tras recarga + capturas `specs/F-02/artifacts/AC-004-seguimiento-pin-mobile.png` (`390×844`) y `specs/F-02/artifacts/AC-004-seguimiento-pin-desktop.png` (`1280×800`).

- **AC-005 (Congelamiento de precio, `PRECIO_CAMBIO` y vencimiento de cotización):** Un Comercio cotiza un envío; antes de tocar `"Pedir moto"` cambia una tarifa en `config` (o expira el TTL de 10 min de `cotizaciones`). Al confirmar, `crear_envio` rechaza sin crear fila en `envios`, la UI muestra `"El precio cambió. Revisalo antes de pedir."` (o aviso de vencimiento) con el desglose actualizado y exige un nuevo toque en `"Pedir moto"` para confirmar con el monto vigente.
- **Comprobación prevista de AC-005:** Prueba de integración RPC + E2E Playwright modificando `config` entre cotización y confirmación + captura móvil `specs/F-02/artifacts/AC-005-precio-cambio-mobile.png` (`390×844`).

- **AC-006 (Alcance de Particular en F-02 sin violar AD-5):** Un Particular autenticado carga Origen/Destino dentro de Puerto Iguazú, utiliza el atajo `"Soy yo"` para Destinatario y abre Confirmar: visualiza el desglose y eventual recargo, ve el botón de confirmación/pago deshabilitado con aviso explícito de `F-05`, y una llamada directa al RPC `crear_envio` con rol `particular` es rechazada sin crear filas `pendiente_pago` ni `buscando`.
- **Comprobación prevista de AC-006:** Prueba de integración RPC + E2E Playwright + captura móvil `specs/F-02/artifacts/AC-006-particular-cotizacion-mobile.png` (`390×844`).

- **AC-007 (Aislamiento RLS de `envios`/`envio_pines` y cero secretos en cliente):** Con usuarios reales de prueba (Comercio A, Particular B, Motociclista C, Admin D y anónimo), ningún rol puede hacer `INSERT`/`UPDATE`/`DELETE` directo por PostgREST sobre `cotizaciones`, `envios`, `envio_pines` o `envio_eventos`; `envio_pines` solo es legible por el Cliente dueño del envío (0 filas para Motociclista, terceros, Admin y anónimo); `envios` no expone filas a motociclistas no asignados; `ORS_API_KEY` no aparece en código ni bundle cliente.
- **Comprobación prevista de AC-007:** Suite `npm run test:rls` ampliada con aserciones de `F-02` + verificación estática de variables/bundle cliente.

## Diseño y dependencias

- **Decisiones vinculadas:** `DEC-02` (stack y pruebas locales Docker), `DEC-05` (Leaflet/OSM + OpenRouteService detrás de `integrations/ors` con stub local), `DEC-07` (aislamiento de `envio_pines` y teléfonos), `DEC-08` (valores `config`), `DEC-09` (imputación de cuenta corriente en estado final) y `DEC-11` (cotización con TTL 10 min, redondeo `ROUND()`, congelamiento de montos).
- **Esquema DB y RPCs (`supabase/migrations/0004_envios_y_cotizaciones.sql` y `0005_envios_rpcs.sql`):**
  - Asegurar extensión `pgcrypto` en `extensions` para generación criptográfica y hash de PIN.
  - Tablas: `public.cotizaciones` (TTL 10 min + `consumida_en` + `ruta_geojson`), `public.envios` (montos congelados en `bigint`, índice único parcial `uq_envios_motociclista_activo`), `public.envio_pines` (`pin_visible`, `pin_hash`, `intentos_fallidos`) y `public.envio_eventos`.
  - RLS: sin políticas de escritura directa para ningún rol; `SELECT` acotado por dueño/asignado/admin según tabla, y `envio_pines` exclusivamente al Cliente dueño.
  - Funciones/RPCs: `esta_en_franja_critica`, `calcular_precio`, `punto_en_zona_servicio`, `actualizar_origen_comercio`, `cotizar_envio` (con cota geométrica anti-manipulación de distancia) y `crear_envio` + `_confirmar_envio_interno`.
- **Integración y módulos:** `integrations/ors/{types,client,stub,index}.ts` (solo servidor, `ORS_MODE=stub|live`), `modules/envios/{actions,queries,errors}.ts`, `components/mapa-envio.tsx` (`leaflet` + `@types/leaflet` sin `react-leaflet`, cargado vía `next/dynamic(..., { ssr: false })`, `isolate z-0`).
- **Pendientes heredados:** Las observaciones menores `VER-001` y `VER-003` de `specs/F-01/evidence.md` no afectan el alcance de `F-02` y continúan diferidas a `F-03`/`F-08`.

## Aprobación del contrato

- **Estado:** Aprobada.
- **Quién decide:** Usuario.
- **Fecha y referencia:** 2026-11-28 — aprobación explícita en conversación (`"Si, apruebo"`), tras confirmar las tres definiciones de alcance el mismo día:
  1. Particular habilitado en `F-02` para cotizar en mapa (con `"Soy yo"` y desglose), botón de pago deshabilitado hasta `F-05`.
  2. Múltiples Envíos activos simultáneos habilitados para Comercio.
  3. Al fijar o modificar el origen de un Comercio, preguntar si es **origen fijo** (persistir en `comercios`) o **eventual** (solo este envío).

El estado de implementación se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en `evidence.md` (a crear al iniciar `P-03`).
