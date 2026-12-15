# F-15 — Mapa y buscador de direcciones de Google

## Origen y necesidad

- **Origen:** error `ERR-F02-05` reportado por `@hemcaceres` el 2026-12-15: en Origen y Destino el buscador no encuentra direcciones con altura (por ejemplo «Ruiz de Montoya 963» en Posadas). La corrección con Georef (`DEC-24`) falló en producción y se quitó (PR #68 y #69, ver [F-02/evidence.md](../F-02/evidence.md)). En la misma conversación `@hemcaceres` pidió comparar proveedores pensando en producción y eligió Google para el piloto: «la usabilidad ... algo tan simple como encontrar una altura, una dirección, va a ser la clave», con un mecanismo para pausar el uso. Pidió armar primero esta spec.
- **Actores y necesidad:**
  - **Comercios y Particulares:** escribir la dirección de retiro y de entrega con calle y número, elegirla de una lista y que el pin quede en esa casa, sin tener que buscarla a mano en el mapa.
  - **Motociclistas:** ver el Origen y el Destino en el lugar correcto.
  - **Administrador:** pausar el uso de Google cuando quiera y que nunca se cobre sin aviso.
- **Hoy:**
  - El buscador usa Pelias de OpenRouteService (`DEC-05`, `integrations/ors`), que se alimenta de OpenStreetMap y no tiene interpolación de alturas: en muchas ciudades sólo sugiere la calle y el pin cae en su punto central.
  - El mapa es Leaflet con mapas de OpenStreetMap: `components/mapa-envio.tsx`, usado en 4 pantallas (Nuevo envío, Seguimiento del Cliente, Inicio y Envío activo del Motociclista), y `zona-editor.tsx` del Admin.
  - Las coordenadas se guardan para siempre en `envios`, `cotizaciones` y en el origen fijo de `comercios`. Los «Destinos recientes» salen de Envíos anteriores.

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
  2. **Mapa de Google en `mapa-envio`:** el mismo componente dibuja con Google Maps (JavaScript API) cuando Google está activo, con los mismos datos que hoy (pines de Origen y Destino arrastrables donde corresponda, moto, ruta de OpenRouteService y encuadre). Las 4 pantallas no cambian su uso.
  3. **Interruptor «Usar Google Maps»** en el panel de Administrador (dato global en `config`). Apagado, o sin clave configurada, la app usa el mapa y el buscador actuales (Leaflet + OpenRouteService), sin errores para el usuario.
  4. **Caída a lo actual:** si Google no responde o rechaza por tope, el buscador muestra los resultados de OpenRouteService y se puede seguir moviendo el pin. Si el mapa de Google no carga, se muestra el de OpenStreetMap con los mismos pines.
  5. **Guardado según las condiciones de Google:** se guarda el `place_id` elegido (permitido sin límite). Una tarea diaria (`pg_cron`) borra las coordenadas de los Envíos terminados (entregados, no entregados o cancelados) hace más de 30 días y de las cotizaciones vencidas hace más de 30 días, y conserva la dirección escrita, el precio, la distancia, los montos y los estados. El origen fijo de un Comercio y los «Destinos recientes» que vengan de Google se vuelven a pedir con su `place_id` al usarlos si sus coordenadas tienen más de 30 días.
  6. **Topes y alertas en Google Cloud** (configuración fuera del código, guiada paso a paso con `@hemcaceres`): proyecto propio, facturación con tarjeta, APIs activadas sólo las necesarias, claves restringidas (la del navegador por dominio `app.motoenvios.com.ar`, la del servidor por API), tope diario por API y alerta de presupuesto desde US$1. Documentado en `docs/despliegue.md`.
  7. **Atribución:** el mapa de Google muestra su atribución. Si la lista de sugerencias se muestra fuera del mapa, lleva el texto «Google Maps» según la política.
  8. **Pruebas:** las pruebas locales y de CI siguen en modo `stub` (sin clave de Google, con Leaflet); pruebas técnicas del adaptador de Google con respuestas simuladas, de la caída a lo actual y de la tarea de borrado.
- **Excluye:**
  - El editor de zonas del Admin: sigue con Leaflet y OpenStreetMap (no muestra contenido de Google).
  - Cambiar OpenRouteService para rutas y distancias (`DEC-05`).
  - Address Validation, Street View, fotos, reseñas u otros datos de lugares.
  - Contratar otro proveedor para producción: se revisa antes de pasar a producción con el uso real del piloto.
  - Apps nativas.

## Comportamiento y aceptación

- **AC-001** — Dirección con altura:
  - Condición: Google activo; un Cliente escribe «Ruiz de Montoya 963» en Origen con el mapa en Posadas.
    - Resultado: la primera sugerencia es «Ruiz de Montoya 963, Posadas, Misiones»; al elegirla, el pin queda en esa cuadra (a menos de 30 m del punto que muestra Google Maps) y la zona se valida como hoy.
  - Condición: lo mismo en Destino con «Avenida Lavalle 5200».
    - Resultado: igual que arriba.
- Comprobación prevista de AC-001: en producción, con capturas `ac001-*-390.png` (390×844) de la lista y del pin, más 6 direcciones de otras ciudades de la tabla en una ciudad de prueba; resultado registrado en `evidence.md`.

- **AC-002** — Mapa de Google en las 4 pantallas:
  - Condición: Google activo; un Envío recorre Nuevo envío → buscando → en camino → entregado.
    - Resultado: Nuevo envío, Seguimiento del Cliente, Inicio y Envío activo del Motociclista muestran el mapa de Google con pines, moto y ruta como hoy; los pines se arrastran donde hoy se arrastran; sin errores en consola.
- Comprobación prevista de AC-002: recorrido real en producción con capturas por pantalla y consola observada; E2E existentes en verde en modo `stub`.

- **AC-003** — Interruptor y caída:
  - Condición: el Admin apaga «Usar Google Maps».
    - Resultado: en la siguiente carga, las 4 pantallas usan el mapa y el buscador actuales; al encenderlo vuelve Google.
  - Condición: Google rechaza (tope alcanzado o clave inválida).
    - Resultado: el buscador muestra resultados de OpenRouteService y el mapa carga con OpenStreetMap; el usuario puede completar el pedido.
- Comprobación prevista de AC-003: prueba técnica con respuestas simuladas y prueba en producción apagando el interruptor (capturas).

- **AC-004** — Borrado a los 30 días:
  - Condición: Envíos terminados hace 31 y 29 días, y una cotización vencida hace 31 días.
    - Resultado: la tarea diaria borra las coordenadas de los de 31 días y no toca los de 29; historial, comprobante y panel de Admin siguen mostrando dirección, precio y estado.
- Comprobación prevista de AC-004: prueba técnica en Supabase local con datos sintéticos y revisión de las pantallas que leen esas columnas.

- **AC-005** — Topes:
  - Condición: Google Cloud configurado.
    - Resultado: cada API activada tiene tope diario y existe la alerta de presupuesto; la clave del navegador sólo funciona desde el dominio de la app.
- Comprobación prevista de AC-005: capturas de la consola de Google Cloud (sin claves visibles).

- **AC-006** — Sin regresiones:
  - Condición: CI `pr-checks` sobre el PR de implementación.
    - Resultado: en verde, sin relajar pruebas existentes.

## Diseño y dependencias

- **Integración:** `integrations/google-maps` (servidor) con adaptador `live`/`stub` como `integrations/ors`. Autocomplete (New) y Place Details (New) con token de sesión. Variables: `GOOGLE_MAPS_MODE`, `GOOGLE_MAPS_SERVER_KEY` (servidor) y `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` (navegador, restringida por dominio).
- **Interfaz:** `components/mapa-envio.tsx` pasa a elegir entre dos implementaciones (Google o Leaflet) detrás de las mismas props. El buscador de `cliente-pedido-flow.tsx` guarda el token de sesión y el `place_id` elegido.
- **Datos:** migración nueva (número a reservar, después de `0031`): `config.usar_google_maps boolean default false`; columnas `origen_place_id`/`destino_place_id` en `envios` y `cotizaciones` y `origen_place_id` en `comercios`; columnas de coordenadas de Envíos terminados que pasen a admitir `null` (a revisar en implementación qué funciones las leen); función de borrado y su tarea `pg_cron` diaria. No borra Envíos ni montos.
- **Costos estimados** (precios de lista de Google al 2026-12-15, cupos por servicio y por mes): mapa (Dynamic Maps) 10.000 cargas gratis, después US$7 cada 1.000; Autocomplete Requests 10.000 gratis (en una sesión terminada con detalle se cobran como máximo 12 consultas), después US$2,83 cada 1.000; Place Details Essentials 10.000 gratis, después US$5 cada 1.000. Con los topes diarios el gasto queda en cero.
- **Despliegue:** guía paso a paso con `@hemcaceres` para Google Cloud; variables en Amplify; migración antes del despliegue; el interruptor arranca apagado y se enciende después de probar.
- **Dependencias:** `F-02` (buscador y mapa), `F-04` (seguimiento), `F-12` (ciudad del pedido), `F-08` (panel Admin). Cierra `ERR-F02-05` cuando esta feature quede Verificada.
- **Responsables:** implementa el equipo de `@hemcaceres` (`DEC-21`); revisa (`P-06`) otro agente que no haya implementado.

## Preguntas resueltas

1. **Proveedor para el piloto: Google** (`@hemcaceres`, 2026-12-15), por usabilidad, con tarjeta registrada y un mecanismo para pausar el uso. Queda en `DEC-25`.

## Preguntas abiertas

1. **Valor del tope diario por API.** Propuesta: 300 por día para el mapa, 300 sesiones de búsqueda y 300 detalles (unas 9.300 al mes, debajo de las 10.000 gratis). ¿Te parece bien o preferís otro número?
2. **Pantallas del Motociclista.** Propuesta: también con Google, porque muestran puntos que vienen de Google. Alternativa: dejarlas con OpenStreetMap para ahorrar cargas, pero mostrarían esos puntos sobre otro mapa, que las condiciones de Google no permiten.
3. **Borrado a los 30 días.** Propuesta: borrar sólo las coordenadas y conservar el resto. Las condiciones de Google eximen la dirección que el usuario eligió para su propio pedido, pero no las coordenadas; no es asesoramiento legal.
4. **Caída al mapa actual.** Si Google no carga o se apaga el interruptor con Envíos en curso, sus puntos (que vinieron de Google) se verían sobre OpenStreetMap, lo que las condiciones de Google no permiten. Propuesta: aceptarlo sólo como caída de emergencia, que nunca debería pasar con topes bien puestos. Alternativa: sin mapa en ese caso (sólo la dirección escrita y el botón para abrir el recorrido en una app de mapas).

## Aprobación del contrato

- **Estado:** Propuesta, pendiente de aprobación de `@hemcaceres`.
- **Quién decide:** `@hemcaceres` (`DEC-13`).
- **Referencia:** pedido de `@hemcaceres` en conversación el 2026-12-15 («Si, armá la spec primero, y luego la revisamos»). Aprobar el contrato no autoriza desplegar: cada despliegue lo confirma `@hemcaceres` en el momento (`DEC-17`).

El estado de implementación se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en [evidencia](evidence.md).
