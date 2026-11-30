# F-03 — Disponibilidad del Motociclista, Ofertas cercanas y aceptación atómica

## Origen y necesidad

- **Antecedentes:** `UJ-2`, `FR-2`, `FR-6`, `FR-7`, `FR-12` y §7 de [prd.md](../../docs/03-prd/prd.md), `AD-1`, `AD-2`, `AD-6`, `AD-7`, `AD-8`, `AD-9`, `AD-10`, `AD-11` de [ARCHITECTURE-SPINE.md](../../docs/04-arquitectura/ARCHITECTURE-SPINE.md), [DESIGN.md](../../docs/05-ux/DESIGN.md), [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md), y observaciones `VER-001` / `VER-003` de [F-01/evidence.md](../F-01/evidence.md).
- **Actores y necesidad:** Un Motociclista habilitado en Puerto Iguazú necesita activar su disponibilidad compartiendo ubicación en vivo (`ubicaciones`), recibir ofertas cercanas dentro de un radio que se amplía automáticamente cada 3 minutos (`2000 m` + `1000 m` hasta la expiración de `10 min`) con la ganancia y eventual recargo por franja crítica, y aceptar o pasar una oferta de forma atómica ("primero que acepta gana", máximo 1 Envío activo por Motociclista).

## Alcance y exclusiones

- **Incluye:**
  1. **Endurecimiento heredado (`VER-001`, y mejora menor `VER-003`):**
     - Bloquear la auto-edición directa en `public.motociclistas` de `datos_privados_completos`, `suspendido_admin` y `suspendido_hasta`, obligando a operar disponibilidad y ubicación solo mediante RPCs `security definer`.
     - Rechazar `..` en `p_dni_foto_path` dentro de `registrar_motociclista` (`VER-003`, sin romper pruebas que invocan el RPC sin carga previa en Storage).
  2. **Disponibilidad y ubicación viva del Motociclista (`FR-7`, `AD-6`):**
     - Vista `/motociclista` con mapa Leaflet/OSM a pantalla completa (con atribución visible) + hoja inferior móvil-first (`≤ 480 px` en escritorio) y marcador del motociclista (`#B3401F`).
     - Interruptor grande `Disponible / No disponible` (`≥ 56 px`, verde selva `#1E5631` cuando activo) que solicita permiso de geolocalización solo al activarse; si se deniega el permiso muestra estado `"Sin ubicación"` con guía clara en voseo sin activar disponibilidad.
     - Actualización periódica (heartbeat cada ~12 s) de la fila única en `public.ubicaciones` (`actualizado_en = now()` fijado en servidor) mientras está `Disponible` o con Envío activo, y franja `"Sin conexión. Reintentando…"` si se pierde conectividad.
     - Visibilidad clara del estado de suspensión (`suspendido_admin` o `suspendido_hasta` en hora `America/Argentina/Buenos_Aires`, `"Podés volver a conectarte a las HH:MM."`) tanto en `/motociclista` como en `/motociclista/cuenta`.
  3. **Elegibilidad única, ofertas cercanas y radio dinámico (`FR-2`, `FR-6`, `FR-12`, `AD-2`, `AD-7`, `AD-9`, `AD-10`, `AD-11`, `DEC-09 #4`, `DEC-11`):**
     - Función única `motociclista_elegible(p_motociclista_id)` que verifica: rol `'motociclista'`, `datos_privados_completos = true` + fila en `motociclistas_privado`, `suspendido_admin = false`, `suspendido_hasta` nula o vencida, `disponible = true`, cero envíos activos en `('aceptado', 'retirado')` y frescura de `ubicaciones.actualizado_en` dentro de `config.ubicacion_frescura_seg` (default `180 s`).
     - Cálculo de radio dinámico: `radio_inicial_m + floor(minutos_desde_buscando / radio_paso_minutos) * radio_paso_m` (semilla: `2000 m + 1000 m / 3 min`) dentro de `expiracion_buscando_minutos` (`10 min`), filtrado con `ST_DWithin` sobre `envios.origen_punto` y excluyendo envíos previamente cancelados por ese motociclista (`envio_eventos`: `aceptado -> buscando` por `actor_rol = 'motociclista'`).
     - Tabla `public.ofertas` con RLS estricto + publicación en `supabase_realtime`, sincronizada mediante `generar_ofertas` al confirmar un Envío, al conectarse el Motociclista y por job `pg_cron` cada 1 minuto, y mediante `generar_ofertas_para_motociclista(v_uid)` al consultar ofertas (las ofertas de otros motociclistas llegan por su propio refresco de `10–15 s`, confirmación o `pg_cron` ≤ 1 min).
     - Hoja de Oferta in-app en `/motociclista` con distancia al Origen, distancia del Envío, Ganancia total (`price`), insignia ocre `"Plus +$X"` (texto `#121A14` sobre `#E8A317`) cuando `recargo > 0`, botón **Aceptar** (`≥ 64 px`) y botón **Pasar** (`≥ 56 px`, marca la oferta como `'pasada'` solo para ese motociclista sin alterar el Envío). Sin exponer `envio_pines` ni teléfonos antes de aceptar (`DEC-07`).
  4. **Aceptación atómica (`FR-6`, `AD-1`, `AD-2`, `DEC-11`):**
     - RPC `aceptar_envio(p_envio_id)` serializada (`FOR UPDATE` en `motociclistas` y `envios` + respaldo del índice único parcial `uq_envios_motociclista_activo`), validando elegibilidad, estado `'buscando'`, ventana de 10 min, no haber cancelado ese envío y distancia dentro del radio vigente.
     - Transición atómica `buscando -> aceptado`, registro en `envio_eventos` y actualización de ofertas competidoras a `'tomada_por_otro'` para cerrar la oferta al resto con el mensaje `"Ya la tomó otro"`.
  5. **Vista puente de Envío aceptado y reflejo en Cliente:**
     - En `/motociclista`, vista persistente del Envío aceptado (Origen, Destino, descripción, ganancia y mensaje `"Dejá la app abierta mientras repartís."`, aclarando que retiro/PIN llegan en `F-04` y sin botones falsos), ocultando la barra de pestañas inferiores y mostrando un enlace discreto temporal a `Cuenta / Salir` (solo hasta `F-04`) para no dejar atrapada la sesión en pruebas manuales.
     - En `/cliente/envios/[id]`, reflejo del estado `Aceptado` y nombre del motociclista asignado al recargar (conservando el PIN visible para el Cliente).

- **Exclusiones explícitas:**
  - Seguimiento en vivo del motociclista en el mapa del Cliente (`≤ 15 s`), `retirar_envio` ("Retiré el paquete"), `entregar_envio` (validación de PIN en `envio_pines`), llamada `tel:` y flujo `No entregado` (`F-04`).
  - Mercado Pago Checkout Pro / webhook, expiración automática a `'cancelado'` por cron a los 10 min (en `F-03` solo se dejan de ofrecer/aceptar envíos vencidos), cancelaciones de Cliente o Motociclista (que asignan `suspendido_hasta`) y reembolsos (`F-05`).
  - Outbox `tareas_salientes`, despachador `/api/tareas/despachar`, `suscripciones_push`, Web Push VAPID (`Notification.requestPermission()`), `public/sw.js` y sonido/vibración de notificación (`F-06`).
  - Libro `movimientos` / `liquidar_envio`, pantalla completa de Ganancias/historial (`F-07`), panel Admin de suspensiones/config (`F-08`) y despliegue en nube (`F-09`).

## Comportamiento y aceptación

- **AC-001 (Endurecimiento `VER-001` y aislamiento RLS/privacidad `DEC-07`):**
  - *Condición inicial:* Usuarios sintéticos (`moto1`, `moto2`, `comercio`, `particular`, `admin`, anónimo) en Supabase Docker local; `moto1` con `datos_privados_completos`, `suspendido_admin` o `suspendido_hasta` definidos; Envío `E1` en `buscando`.
  - *Acción:* `moto1` intenta `UPDATE` directo sobre columnas sensibles de `public.motociclistas` o escritura directa en `public.ubicaciones`/`public.ofertas`; otros roles intentan leer `ubicaciones` u `ofertas` ajenas; `moto1` intenta leer `envio_pines` o teléfonos de `E1` antes de aceptar.
  - *Resultado esperado:* La auto-edición directa en `motociclistas`, `ubicaciones` y `ofertas` es rechazada por RLS/trigger sin modificar filas; `ubicaciones` y `ofertas` solo son legibles por su dueño o `admin`; `envio_pines`, nombre y teléfonos del cliente/destinatario no se exponen antes de aceptar.
  - *Comprobación prevista:* Suite `npm run test:rls` ampliada con aserciones de `F-03` ejecutada con JWT reales por rol.

- **AC-002 (Disponibilidad, permiso de geolocalización y fila viva en `ubicaciones`):**
  - *Condición inicial:* Motociclista habilitado (`datos_privados_completos = true`, no suspendido, sin envío activo) en `/motociclista`.
  - *Acción:* (a) Intenta activar **Disponible** con permiso de geolocalización denegado; (b) concede geolocalización dentro de Puerto Iguazú, activa **Disponible**, recarga la página y luego desactiva a **No disponible**.
  - *Resultado esperado:* En (a) `disponible` permanece `false` y la UI muestra estado `"Sin ubicación"` con guía clara en español rioplatense sin códigos técnicos; en (b) el interruptor (`≥ 56 px`) pasa a verde selva (`#1E5631`), persiste 1 fila en `public.ubicaciones` con `punto` y `actualizado_en` fresco del servidor, el mapa Leaflet/OSM muestra marcador `#B3401F` + atribución OSM y persiste tras recargar; al desactivar vuelve a `disponible = false`.
  - *Comprobación prevista:* Prueba RPC (`tests/f03-rpc.test.ts`) + E2E Playwright en `390×844` con permiso denegado y `setGeolocation` + capturas `specs/F-03/artifacts/AC-002-sin-ubicacion-mobile.png` y `specs/F-03/artifacts/AC-002-disponible-mapa-mobile.png`.

- **AC-003 (Elegibilidad única: datos incompletos, suspensión temporal/admin y ubicación vencida):**
  - *Condición inicial:* Motociclistas sintéticos con: (1) `datos_privados_completos = false`; (2) `suspendido_hasta` futuro o `suspendido_admin = true`; (3) `disponible = true` con `ubicaciones.actualizado_en` anterior a `config.ubicacion_frescura_seg`. Envío `E1` en `buscando` cercano.
  - *Acción:* Intentar activar disponibilidad, consultar ofertas cercanas e invocar `aceptar_envio(E1)`.
  - *Resultado esperado:* `motociclista_elegible` retorna `false` en los 3 casos; no reciben ofertas y `aceptar_envio` rechaza con código de negocio controlado sin exponer códigos técnicos en UI. En `/motociclista` y `/motociclista/cuenta`, el motociclista suspendido ve el interruptor deshabilitado y el mensaje `"Podés volver a conectarte a las HH:MM."` (hora Buenos Aires) o aviso de suspensión administrativa.
  - *Comprobación prevista:* `tests/f03-rpc.test.ts` + E2E Playwright (`390×844`) + captura `specs/F-03/artifacts/AC-003-suspendido-mobile.png`.

- **AC-004 (Ofertas cercanas, ampliación de radio cada 3 min, ventana 10 min y exclusión `DEC-09 #4`):**
  - *Condición inicial:* `config` semilla (`2000 m`, `+1000 m / 3 min`, expiración `10 min`). Motociclista A a `~1,2 km` y Motociclista B a `~2,6 km` del Origen de `E1` (`buscando`). Motociclista C dentro de `2000 m` con un evento previo `aceptado -> buscando` (`actor_rol = 'motociclista'`) sobre `E1`.
  - *Acción:* Consultar ofertas al minuto `0`; adelantar `E1.buscando_desde` a `> 3 min` y consultar/ejecutar `generar_ofertas`; adelantar `E1.buscando_desde` a `> 10 min`, consultar ofertas e intentar `aceptar_envio(E1)`.
  - *Resultado esperado:* Al min `0` solo A recibe `E1` (C queda excluido); tras `3 min` (radio `3000 m`) B también recibe `E1`; tras `10 min` `E1` no se ofrece y `aceptar_envio` lo rechaza por expirado.
  - *Comprobación prevista:* `tests/f03-rpc.test.ts` verificando distancias `ST_DWithin` en los 3 instantes y exclusión `DEC-09 #4` + E2E Playwright comprobando la aparición de la oferta tras ampliación de radio.

- **AC-005 (Hoja de Oferta con Plus, acción `"Pasar"` y privacidad):**
  - *Condición inicial:* Motociclista Disponible y elegible en `/motociclista` (`390×844`); Envío `E1` en `buscando` dentro del radio y en franja crítica (`recargo > 0`).
  - *Acción:* Recibir/visualizar la hoja de oferta y tocar **Pasar**.
  - *Resultado esperado:* La hoja muestra distancia al Origen, distancia del Envío, Ganancia total en tipografía `price`, insignia ocre `"Plus +$X"` (`#E8A317` / `#121A14`), botón **Aceptar** (`≥ 64 px`) y botón **Pasar** (`≥ 56 px`), sin PIN ni teléfonos en DOM/red. Al tocar **Pasar**, la oferta pasa a `'pasada'` para ese motociclista, la hoja se cierra y `E1` permanece en `buscando` disponible para otros motociclistas.
  - *Comprobación prevista:* E2E Playwright (`390×844`, verificando alturas y no exposición de PIN/teléfonos) + captura `specs/F-03/artifacts/AC-005-oferta-plus-mobile.png`.

- **AC-006 (Aceptación atómica, carrera concurrente y máximo 1 Envío activo):**
  - *Condición inicial:* Dos motociclistas elegibles (`M1`, `M2`) dentro del radio de `E1` (`buscando`), más `E2` (`buscando`) dentro del radio de `M1`.
  - *Acción:* (a) `M1` y `M2` ejecutan `aceptar_envio(E1)` concurrentemente; (b) el ganador intenta listar ofertas y ejecutar `aceptar_envio(E2)`.
  - *Resultado esperado:* Exactamente 1 ganador (`envios.estado = 'aceptado'`, `motociclista_id`, `aceptado_en`, 1 evento `buscando -> aceptado` en `envio_eventos`); el perdedor recibe rechazo controlado, su oferta pasa a `'tomada_por_otro'` y en UI ve `"Ya la tomó otro"` con cierre de la hoja; el ganador no recibe `E2` y cualquier intento sobre `E2` es rechazado (`uq_envios_motociclista_activo` + `motociclista_elegible`).
  - *Comprobación prevista:* Test concurrente `Promise.all` en `tests/f03-rpc.test.ts` + E2E Playwright con 2 contextos simultáneos + capturas `specs/F-03/artifacts/AC-006-ya-la-tomo-otro-mobile.png` y `specs/F-03/artifacts/AC-006-envio-aceptado-mobile.png` (`390×844`).

- **AC-007 (Persistencia del Envío aceptado, reflejo en Cliente y responsive/accesibilidad):**
  - *Condición inicial:* `M1` aceptó `E1` creado por el Comercio `C1`.
  - *Acción:* `M1` recarga `/motociclista` en `390×844` y `1280×800`; `C1` recarga `/cliente/envios/[id]` en `390×844`.
  - *Resultado esperado:* `M1` conserva el resumen de `E1` en estado `Aceptado` con `"Dejá la app abierta mientras repartís."`, columna centrada `≤ 480 px` en escritorio, controles táctiles `≥ 56 px`, español rioplatense con voseo y sin botones falsos de `F-04`; `C1` visualiza estado `Aceptado` con el nombre del motociclista asignado y mantiene su PIN visible.
  - *Comprobación prevista:* E2E Playwright tras recarga en `390×844` y `1280×800` + capturas `specs/F-03/artifacts/AC-007-envio-aceptado-desktop.png` y `specs/F-03/artifacts/AC-007-cliente-aceptado-mobile.png`.

## Diseño y dependencias

- **Decisiones vinculadas:** `DEC-02` (stack local Docker + Postgres/Realtime), `DEC-05` (Leaflet/OSM), `DEC-07` (privacidad de `envio_pines` y teléfonos), `DEC-08` (parámetros de radio/expiración en `config`), `DEC-09 #4` (no re-ofrecer al motociclista que canceló) y `DEC-11` (`uq_envios_motociclista_activo` + frescura de `ubicaciones`). No requiere nuevos ADRs en `docs/decisions.md`.
- **Esquema DB (`supabase/migrations/0006_asignacion_y_ofertas.sql` y `0007_asignacion_rpcs.sql`):**
  - Endurecimiento `VER-001` en `public.motociclistas`: política `motociclistas_update_solo_admin` + trigger `trg_proteger_motociclista`; mejora `VER-003` en `registrar_motociclista` (rechazo de `..`).
  - Endurecimiento de `public.ubicaciones` (mutación únicamente vía RPCs con `actualizado_en = now()` en servidor).
  - Nueva columna `config.ubicacion_frescura_seg` (`integer not null default 180 check (ubicacion_frescura_seg > 0)`).
  - Tabla `public.ofertas` (`envio_id`, `motociclista_id`, `estado`, `distancia_al_origen_m`, `radio_aplicado_m`, `UNIQUE (envio_id, motociclista_id)`) con RLS de `SELECT` propio/`admin` y publicación en `supabase_realtime`.
  - Índice parcial `idx_envio_eventos_cancelacion_moto` para `DEC-09 #4` sin depender de tablas de `F-05`.
  - RPCs `security definer`: `motociclista_elegible`, `radio_busqueda_vigente_m`, `generar_ofertas` (invocada en `_confirmar_envio_interno`, conexión y job `pg_cron` `* * * * *`), `generar_ofertas_para_motociclista` (invocada de forma acotada al consultar `obtener_ofertas_cercanas`), `actualizar_disponibilidad_y_ubicacion`, `reportar_ubicacion_motociclista`, `obtener_ofertas_cercanas`, `pasar_oferta`, `aceptar_envio`, `obtener_estado_motociclista` y `obtener_envio_activo_motociclista`.
- **Módulos y UI:** `lib/geo.ts`, `modules/asignacion/{types,errors,queries,actions}.ts`, extensión de `components/mapa-envio.tsx` (`moto?: LatLng | null`), vistas `/motociclista` y `/motociclista/cuenta`, y actualización de estado/motociclista en `modules/envios/queries.ts` y `/cliente/envios/[id]`.

## Definiciones acordadas y aprobación del contrato

- **Estado:** Aprobada.
- **Quién decide:** Usuario.
- **Fecha y referencia:** 2026-11-28 — aprobación en conversación tras confirmar las 3 definiciones abiertas:
  1. **Ubicación sin GPS real:** Solo Geolocation API real del navegador (simulada en E2E con Playwright `setGeolocation`, sin ajuste manual de pin ni backdoors en `/motociclista`).
  2. **Vista puente tras aceptar (hasta `F-04`):** Incluir enlace discreto temporal a `Cuenta / Salir` en la vista de Envío aceptado (sin barra de pestañas ni botones falsos de `F-04`).
  3. **Notificaciones y refresco:** Diferir `Notification.requestPermission()` a `F-06` y combinar Realtime (`public.ofertas`) con refresco automático cada `10–15 s`.
