# F-15 — Todo Google Maps: mapas, buscador de direcciones y rutas

## Origen y necesidad

- **Origen:** error `ERR-F02-05` reportado por `@hemcaceres` el 2026-12-15: en Origen y Destino el buscador no encuentra direcciones con altura (por ejemplo «Ruiz de Montoya 963» en Posadas). La corrección con Georef (`DEC-24`) falló en producción y se quitó (PR #68 y #69, ver [F-02/evidence.md](../F-02/evidence.md)). En la misma conversación `@hemcaceres` pidió comparar proveedores pensando en producción y eligió Google para el piloto: «la usabilidad ... algo tan simple como encontrar una altura, una dirección, va a ser la clave», con un mecanismo para pausar el uso. Pidió armar primero esta spec y, al revisarla, que **todo sea Google** («no andemos mezclando soluciones, mapas»), dentro del uso gratuito, con OpenStreetMap sólo como respaldo.
- **Actores y necesidad:**
  - **Comercios y Particulares:** escribir la dirección de retiro y de entrega con calle y número, elegirla de una lista y que el pin quede en esa casa, sin tener que buscarla a mano en el mapa.
  - **Motociclistas:** ver el Origen y el Destino en el lugar correcto.
  - **Administrador:** que en el piloto nunca se pague sin decidirlo: al llegar al límite gratis, la app cambia sola al respaldo y le avisa.
- **Hoy:**
  - El buscador usa Pelias de OpenRouteService (`DEC-05`, `integrations/ors`), que se alimenta de OpenStreetMap y no tiene interpolación de alturas: en muchas ciudades sólo sugiere la calle y el pin cae en su punto central.
  - El mapa es Leaflet con mapas de OpenStreetMap: `components/mapa-envio.tsx`, usado en 4 pantallas (Nuevo envío, Seguimiento del Cliente, Inicio y Envío activo del Motociclista), y `zona-editor.tsx` del Admin.
  - Rutas, distancias y precio salen de OpenRouteService (`driving-car`).
  - Las coordenadas y la ruta se guardan para siempre en `envios`, `cotizaciones` y en el origen fijo de `comercios`. Los «Destinos recientes» salen de Envíos anteriores.

### Comparación previa (2026-12-15)

Prueba manual de 14 direcciones con número en 10 ciudades, en las apps web de cada proveedor, desde el Chrome de `@hemcaceres`:

| Proveedor | Encontradas | Con nuestro mapa | Guardar coordenadas | Gratis por mes |
|---|---|---|---|---|
| OpenStreetMap (actual) | 9 de 14 | Sí | Sí | — |
| Georef | 0 en Misiones (alturas en 0) | Sí | Sí | Gratis |
| Google | las 5 que fallaron en OpenStreetMap, todas | **No:** exige mapa de Google | 30 días; el `place_id`, sin límite | 10.000 por servicio |
| HERE | 14 de 14 | Sí, con atribución | 30 días; permanente con agregado pago | 30.000 |
| Mapbox | 5 de 7 difíciles | Sí | Sí, en modo pago | 0 en modo permanente |
| TomTom | 12 de 13 | Sí | No | Sólo evaluación |

Fuentes de Google consultadas el 2026-12-15: [políticas de Places API](https://developers.google.com/maps/documentation/places/web-service/policies), [precios por sesión de Autocomplete](https://developers.google.com/maps/documentation/places/web-service/session-pricing), [lista de precios](https://developers.google.com/maps/billing-and-pricing/pricing) y [control de costos](https://developers.google.com/maps/billing-and-pricing/manage-costs).

## Alcance y exclusiones

- **Incluye:**
  1. **Buscador con Google Places (Autocomplete New):** en Origen y Destino, sugerencias mientras se escribe (desde la 3.ª letra), limitadas a Argentina y con prioridad para la ciudad del pedido (`F-12`). Al elegir una, una consulta de detalle (Place Details Essentials: dirección, coordenadas e identificador) cierra la sesión de búsqueda y coloca el pin. Las llamadas pasan por el servidor, con la clave sólo del lado del servidor.
  2. **Mapas de Google en toda la app:** `mapa-envio` (Nuevo envío, Seguimiento del Cliente, Inicio y Envío activo del Motociclista) y el editor de zonas del Admin dibujan con Google Maps (JavaScript API), con los mismos datos y acciones que hoy: pines arrastrables donde corresponda, moto, ruta, encuadre y, en el editor, vértices del polígono. Las zonas se siguen guardando como coordenadas, así que no cambian al cambiar de mapa.
  3. **Rutas y distancias con Google Routes** (Compute Routes Essentials, modo auto como hoy): reemplaza a OpenRouteService para cotizar, crear el Envío y dibujar la ruta. Las distancias pueden diferir unos metros de las actuales y con eso el precio de un mismo recorrido.
  4. **Respaldo OpenStreetMap + OpenRouteService:** se usa sólo cuando (a) Google falla o rechaza, (b) un servicio llegó al límite gratis del mes y el cambio automático está encendido, o (c) el Admin apaga «Usar Google Maps». El usuario puede completar el pedido igual.
  5. **Límite gratis mensual sin tope diario:** la app cuenta cada uso por servicio de Google y por mes calendario (cargas de mapa, búsquedas de autocompletado, detalles de lugar y rutas). Al llegar a **9.500** en un servicio (margen de 500 sobre las 10.000 gratis por diferencias entre nuestra cuenta y la de Google), si el ajuste «Pasar a OpenStreetMap al llegar al límite gratis» está encendido, ese servicio pasa al respaldo hasta el 1.º del mes siguiente y se avisa al Administrador por **mail** y **notificación push** («se llegó al límite gratis de …, tenés que decidir»). Con el ajuste apagado (pensado para producción), Google sigue y cobra, y el respaldo queda sólo para fallas. El panel de Admin muestra el uso del mes por servicio.
  6. **Ajustes en el panel de Administrador** (datos globales en `config`): «Usar Google Maps» y «Pasar a OpenStreetMap al llegar al límite gratis» (encendido en el piloto).
  7. **Guardado según las condiciones de Google:** se guarda el `place_id` elegido (permitido sin límite). Una tarea diaria (`pg_cron`) borra las coordenadas y la ruta de los Envíos terminados (entregados, no entregados o cancelados) hace más de 30 días y de las cotizaciones vencidas hace más de 30 días, y conserva la dirección escrita, el precio, la distancia, los montos y los estados. El origen fijo de un Comercio y los «Destinos recientes» se vuelven a pedir con su `place_id` al usarlos si sus coordenadas tienen más de 30 días.
  8. **Google Cloud** (configuración fuera del código, guiada paso a paso con `@hemcaceres`): proyecto propio, facturación con tarjeta, sólo las APIs necesarias, claves restringidas (la del navegador por dominio `app.motoenvios.com.ar`, la del servidor por API), sin tope diario, y alerta de presupuesto por mail desde US$1 como segundo aviso. Documentado en `docs/despliegue.md`.
  9. **Atribución:** el mapa de Google muestra su atribución. Si la lista de sugerencias se muestra fuera del mapa, lleva el texto «Google Maps» según la política.
  10. **Pruebas:** las pruebas locales y de CI siguen en modo `stub` (sin clave de Google, con el respaldo); pruebas técnicas de los adaptadores de Google con respuestas simuladas, del contador y el cambio automático, del aviso y de la tarea de borrado.
- **Excluye:**
  - Address Validation, Street View, fotos, reseñas u otros datos de lugares.
  - Rutas con tráfico en tiempo real u otras opciones de Routes Pro (otro precio).
  - Cambiar las tarifas para compensar diferencias de distancia.
  - Apps nativas.

## Comportamiento y aceptación

- **AC-001** — Dirección con altura:
  - Condición: Google activo; un Cliente escribe «Ruiz de Montoya 963» en Origen con el mapa en Posadas.
    - Resultado: la primera sugerencia es «Ruiz de Montoya 963, Posadas, Misiones»; al elegirla, el pin queda en esa cuadra (a menos de 30 m del punto que muestra Google Maps) y la zona se valida como hoy.
  - Condición: lo mismo en Destino con «Avenida Lavalle 5200».
    - Resultado: igual que arriba.
- Comprobación prevista de AC-001: en producción, con capturas `ac001-*-390.png` (390×844) de la lista y del pin, más 6 direcciones de otras ciudades de la tabla en una ciudad de prueba; resultado registrado en `evidence.md`.

- **AC-002** — Google en mapas, rutas y editor de zonas:
  - Condición: Google activo; un Envío recorre Nuevo envío → buscando → en camino → entregado.
    - Resultado: Nuevo envío, Seguimiento del Cliente, Inicio y Envío activo del Motociclista muestran el mapa de Google con pines, moto y la ruta de Google Routes; la distancia y el precio salen de Google Routes; los pines se arrastran donde hoy se arrastran; sin errores en consola.
  - Condición: el Admin edita la zona de una ciudad.
    - Resultado: el editor usa el mapa de Google; el polígono guardado es el mismo (mismas coordenadas) y la prueba de punto en zona funciona como hoy.
- Comprobación prevista de AC-002: recorrido real en producción con capturas por pantalla y consola observada; E2E existentes en verde en modo `stub`.

- **AC-003** — Ajuste y respaldo:
  - Condición: el Admin apaga «Usar Google Maps».
    - Resultado: en la siguiente carga, las 4 pantallas usan el mapa y el buscador actuales; al encenderlo vuelve Google.
  - Condición: Google rechaza (tope alcanzado o clave inválida).
    - Resultado: el buscador muestra resultados de OpenRouteService, la ruta y el precio salen de OpenRouteService y el mapa carga con OpenStreetMap; el usuario puede completar el pedido.
- Comprobación prevista de AC-003: prueba técnica con respuestas simuladas y prueba en producción apagando el interruptor (capturas).

- **AC-004** — Límite gratis mensual:
  - Condición: ajuste de cambio automático encendido; el contador de un servicio llega a 9.500 en el mes.
    - Resultado: ese servicio pasa al respaldo; el Administrador recibe un mail y una notificación push con el servicio y el uso; el panel muestra el uso del mes; el 1.º del mes siguiente vuelve a Google solo.
  - Condición: ajuste apagado.
    - Resultado: Google sigue en uso aunque se pase de 9.500, y se avisa igual por mail y push una vez.
- Comprobación prevista de AC-004: prueba técnica con el contador forzado y prueba en producción bajando temporalmente el umbral (capturas del mail, la notificación y el panel).

- **AC-005** — Borrado a los 30 días:
  - Condición: Envíos terminados hace 31 y 29 días, y una cotización vencida hace 31 días.
    - Resultado: la tarea diaria borra las coordenadas y la ruta de los de 31 días y no toca los de 29; historial, comprobante y panel de Admin siguen mostrando dirección, precio y estado.
- Comprobación prevista de AC-005: prueba técnica automática en Supabase local con datos sintéticos y revisión de las pantallas que leen esas columnas.

- **AC-006** — Google Cloud:
  - Condición: Google Cloud configurado.
    - Resultado: sólo las APIs necesarias activadas, sin tope diario, alerta de presupuesto desde US$1 por mail y la clave del navegador sólo funciona desde el dominio de la app.
- Comprobación prevista de AC-006: capturas de la consola de Google Cloud (sin claves visibles).

- **AC-007** — Sin regresiones:
  - Condición: CI `pr-checks` sobre el PR de implementación.
    - Resultado: en verde, sin relajar pruebas existentes.

## Diseño y dependencias

- **Integración:** `integrations/google-maps` (servidor) con adaptador `live`/`stub` como `integrations/ors`. Autocomplete (New) y Place Details (New) con token de sesión; Routes API (`computeRoutes`, Essentials). `integrations/ors` queda sólo como respaldo. Cada llamada (y cada carga de mapa, informada por el navegador) suma al contador mensual. Variables: `GOOGLE_MAPS_MODE`, `GOOGLE_MAPS_SERVER_KEY` (servidor) y `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` (navegador, restringida por dominio).
- **Interfaz:** `components/mapa-envio.tsx` y el editor de zonas eligen entre Google y el respaldo detrás de las mismas props. El buscador de `cliente-pedido-flow.tsx` guarda el token de sesión y el `place_id` elegido.
- **Datos:** migración nueva (número a reservar, después de `0031`): en `config`, `usar_google_maps` y `respaldo_al_limite_gratis`; tabla de uso mensual por servicio con su función para sumar y el estado de aviso enviado; columnas `origen_place_id`/`destino_place_id` en `envios` y `cotizaciones` y `origen_place_id` en `comercios`; columnas de coordenadas de Envíos terminados que pasen a admitir `null` (a revisar en implementación qué funciones las leen); función de borrado (coordenadas y ruta) y su tarea `pg_cron` diaria. No borra Envíos ni montos.
- **Costos estimados** (precios de lista de Google al 2026-12-15, cupos por servicio y por mes): mapa (Dynamic Maps) 10.000 cargas gratis, después US$7 cada 1.000; Autocomplete Requests 10.000 gratis (en una sesión terminada con detalle se cobran como máximo 12 consultas), después US$2,83 cada 1.000; Place Details Essentials 10.000 gratis, después US$5 cada 1.000; Compute Routes Essentials 10.000 gratis, después US$5 cada 1.000. Con el cambio automático al límite el gasto del piloto queda en cero.
- **Aviso:** mail por la API de Brevo (cuenta ya usada para el correo de la app, plan gratis) y push con el outbox de `F-06` a los Administradores.
- **Despliegue:** guía paso a paso con `@hemcaceres` para Google Cloud; variables en Amplify; migración antes del despliegue; «Usar Google Maps» arranca apagado y se enciende después de probar; el cambio automático arranca encendido.
- **Dependencias:** `F-02` (buscador, mapa y cotización), `F-04` (seguimiento), `F-06` (push), `F-08` (panel Admin), `F-12` (ciudad del pedido y editor de zonas). Cierra `ERR-F02-05` cuando esta feature quede Verificada.
- **Responsables:** implementa el equipo de `@hemcaceres` (`DEC-21`); revisa (`P-06`) otro agente que no haya implementado.

## Preguntas resueltas

1. **Proveedor para el piloto: Google** (`@hemcaceres`, 2026-12-15), por usabilidad. Queda en `DEC-25`.
2. **Sin tope diario; sólo el límite gratis mensual** (`@hemcaceres`, 2026-12-15): Google no corta a las 10.000, así que la app cuenta el uso y al llegar a 9.500 pasa al respaldo y avisa por mail y push. En producción se apaga el cambio automático desde el Admin.
3. **Todo Google** (`@hemcaceres`, 2026-12-15): también las pantallas del Motociclista, el editor de zonas y las rutas; OpenStreetMap + OpenRouteService sólo como respaldo.
4. **Borrado a los 30 días** de coordenadas y ruta de Envíos terminados, con prueba automática (`@hemcaceres`, 2026-12-15); se puede extender más adelante.
5. **Respaldo de emergencia con OpenStreetMap** cuando Google falla o se llega al límite (`@hemcaceres`, 2026-12-15).

## Preguntas abiertas

Ninguna.

## Aprobación del contrato

- **Estado:** Aprobada por `@hemcaceres` el 2026-12-15 (PR #70). Implementación en espera: Eric consulta si la construye Fernando con su equipo.
- **Quién decide:** `@hemcaceres` (`DEC-13`).
- **Referencia:** pedido de `@hemcaceres` en conversación el 2026-12-15 («Si, armá la spec primero, y luego la revisamos»). Aprobar el contrato no autoriza desplegar: cada despliegue lo confirma `@hemcaceres` en el momento (`DEC-17`).

El estado de implementación se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en [evidencia](evidence.md).
