# F-14 — Detalles menores después de `F-10`: prefijo del comprobante, error de carga en Motociclista y favicon

## Origen y necesidad

- **Origen:** pedido de `@hemcaceres` en conversación el 2026-12-14 («empecemos a trabajar en los puntos 2 y 3 del hilo Revisar de forma independiente F-10»). El punto 2 junta tres observaciones de la revisión independiente de `F-10` que quedaron fuera de su alcance ([F-10/evidence.md](../F-10/evidence.md), `REV-F10-O05`..`O07`). El punto 3 (Orders API de Mercado Pago, reembolso con vendedor de prueba, varias ciudades) se trabaja aparte y no forma parte de esta feature.
- **Actores y necesidad:**
  - **Comercios y Particulares:** el comprobante no fiscal muestra un número que empieza con `MM-`, iniciales del nombre viejo «motoMandado». Con la marca «motoEnvios» (`DEC-18`) ese prefijo confunde.
  - **Motociclistas:** en `/motociclista` el navegador registra «Minified React error #418» (el HTML del servidor no coincide con el primer dibujo del navegador). Hoy no impide usar la pantalla, pero React vuelve a dibujar toda la página y puede producir parpadeos o perder estado en teléfonos lentos.
  - **Todos:** `GET /favicon.ico` responde `404`. Algunos navegadores, lectores de links y marcadores lo piden igual aunque la app declare `icon.svg`, y el error ensucia la consola y los registros.
- **Hoy:**
  - El número de comprobante **no se guarda**: lo calculan en el momento dos funciones de base de datos con `'MM-' || primeros 8 caracteres del id del Envío` (`obtener_comprobante_envio`, creada en la migración `0020` y redefinida en `0022`). Lo muestra la pantalla de comprobante del Cliente; el panel de Admin no muestra el número.
  - `/motociclista` calcula en el primer dibujo valores que dependen del reloj y del estado de conexión del navegador (por ejemplo `Date.now()` para cuentas regresivas y suspensiones, `navigator.onLine` y la hora actual), que dan resultados distintos en el servidor y en el teléfono.
  - La app sólo tiene `public/icon.svg`; no existe `favicon.ico`.

## Alcance y exclusiones

- **Incluye:**
  1. **Prefijo del comprobante:** cambiar `MM-` por `ME-` (iniciales de motoEnvios; ver «Preguntas resueltas») con una migración nueva (`0030`) que reemplaza sólo esa expresión en la función, sin tocar el resto de su lógica, permisos ni el formato de los 8 caracteres. Como el número se calcula al pedirlo, **todos** los comprobantes, también los ya emitidos, se ven con el prefijo nuevo. Hoy sólo hay Envíos de prueba, así que no se conserva el prefijo viejo para ninguno.
  2. **Error de hidratación en `/motociclista`:** encontrar la causa exacta del `#418` (reproducirlo con un build de producción) y corregirla en los componentes de esa pantalla, de modo que el primer dibujo del navegador coincida con el del servidor y los valores que dependen del reloj, la conexión o la ubicación se calculen recién después de cargar. Sin cambios visibles de comportamiento: misma información, mismas acciones y mismos tiempos de actualización. Aclaración de implementación (2026-12-14): la causa resultó ser la lectura de `navigator.onLine` al crear el estado «sin conexión»; el mismo código está en el seguimiento en vivo del Cliente (`/cliente/envios/<id>`), que lanzaba el mismo error, y se corrige junto con `/motociclista`.
  3. **Favicon:** `GET /favicon.ico` responde `200` con un ícono generado a partir del `icon.svg` actual (mismo coatí), servido por Next.js (`app/favicon.ico`).
  4. **Pruebas y documentación:** prueba técnica del prefijo nuevo (consulta a la función con un Envío representativo) y de la respuesta de `/favicon.ico`; anotar la migración en la guía de despliegue si cambia algún paso.
- **Excluye:**
  - Guardar el número de comprobante en la tabla o cambiar su formato (largo, correlativo, fecha). Un número fiscal o correlativo sería otra feature.
  - Otros errores de hidratación fuera de `/motociclista` (salvo el mismo caso del seguimiento del Cliente, ver punto 2) y otras mejoras de esa pantalla.
  - Íconos nuevos o rediseño del logo; ícono táctil `apple-touch-icon` y PNG de la PWA.
  - Lo del punto 3 del pedido (Orders API, reembolso con vendedor de prueba, varias ciudades).

## Comportamiento y aceptación

- **AC-001** — Número de comprobante con el prefijo nuevo:
  - Condición: un Envío entregado (o cancelado con cargo) en la base remota.
    - Resultado: el comprobante del Cliente (`/cliente/envios/<id>/comprobante`) muestra `ME-` seguido de los mismos 8 caracteres que antes; ya no aparece `MM-`.
  - Condición: un Envío de prueba anterior al cambio.
    - Resultado: también muestra el prefijo nuevo con los mismos 8 caracteres.
- Comprobación prevista de AC-001: consulta SQL a `obtener_comprobante_envio` con un Envío representativo antes y después de la migración (registrada en `evidence.md`, sin datos personales), prueba técnica en CI y captura `ac001-comprobante-390.png` (390×844) del comprobante en `app.motoenvios.com.ar`.

- **AC-002** — `/motociclista` sin error de hidratación:
  - Condición: Motociclista con sesión abre `https://app.motoenvios.com.ar/motociclista` con Chrome (consola abierta), en tres estados: no disponible, disponible con ofertas o sin ofertas, y con un Envío activo.
    - Resultado: la consola no muestra «Minified React error #418» ni otro error de hidratación.
    - Resultado: la pantalla muestra lo mismo que antes (estado, ofertas con su cuenta regresiva, Envío activo, aviso de sin conexión cuando corresponde).
- Comprobación prevista de AC-002: reproducción previa del error con build de producción (registrada en `evidence.md`), prueba E2E o técnica que falle si aparece un error de hidratación en `/motociclista`, e interacción real en producción con captura `ac002-*-390.png` y el texto de consola observado.

- **AC-003** — Favicon:
  - Condición: `GET https://app.motoenvios.com.ar/favicon.ico`.
    - Resultado: `200` con tipo `image/x-icon` (o `image/vnd.microsoft.icon`) y el coatí.
  - Condición: abrir la app en Chrome de escritorio.
    - Resultado: la pestaña muestra el ícono y la consola no registra `404` de `favicon.ico`.
- Comprobación prevista de AC-003: `curl -I` registrado en `evidence.md` y captura `ac003-pestana.png`.

- **AC-004** — Sin regresiones:
  - Condición: CI `pr-checks` sobre el PR de implementación.
    - Resultado: en verde, sin relajar pruebas existentes.
- Comprobación prevista de AC-004: enlace al run de CI.

## Diseño y dependencias

- **Datos:** migración `supabase/migrations/0030_prefijo_comprobante.sql` con `create or replace` de `obtener_comprobante_envio`, copiada de su versión vigente en `0022` con un único cambio en el prefijo. No borra ni modifica filas. Es chica, así que se aplica en Supabase remoto (`us-east-2`) con el conector de Supabase y se confirma con la consulta de AC-001; también la toman las pruebas locales.
- **Interfaz:** `app/(motociclista)/motociclista/motociclista-home-client.tsx` y `envio-activo-client.tsx` (y lo que muestre la reproducción). Patrón: valor inicial estable igual en servidor y navegador, y actualización en un efecto después de montar.
- **Favicon:** archivo `app/favicon.ico` (16, 32 y 48 px) generado del `icon.svg`; `proxy.ts` ya excluye `favicon.ico` de su filtro.
- **Despliegue:** manual en Amplify, confirmado por `@hemcaceres` en el momento (`DEC-17`); la migración va antes del despliegue y no rompe la versión vigente (sólo cambia un texto).
- **Dependencias:** `F-07` (comprobante), `F-08` (comprobante de Admin), `F-03`/`F-04` (pantalla de Motociclista), `F-10` (marca). Todas Verificadas. Esta feature no reabre su estado: es un incremento nuevo con su propia revisión.
- **Responsables:** implementa el equipo de `@hemcaceres` (`DEC-21`); revisa (`P-06`) otro agente que no haya implementado.

## Preguntas resueltas

1. **Prefijo nuevo: `ME-`** (`@hemcaceres`, 2026-12-14, en conversación: «Ok con ME hasta hacerla multi ciudad»). Descartadas: `MOTO-` y dejar `MM-`. `@hemcaceres` propuso que el número indique la ciudad; como hoy los Envíos no tienen ciudad, se acordó que `F-12` (varias ciudades) agregue un código de ciudad de 3 letras (por ejemplo `ME-IGU-1A2B3C4D`) partiendo de las funciones que deja esta feature.

## Preguntas abiertas

Ninguna.

## Aprobación del contrato

- **Estado:** Aprobada. `@hemcaceres` aprobó el contrato en conversación el 2026-12-14 y pidió a su agente que mergee el PR #50 de spec («hacelo vos, si tenes acceso»).
- **Quién decide:** `@hemcaceres` (`DEC-13`).
- **Referencia:** pedido de `@hemcaceres` en conversación el 2026-12-14 (inicio) y su aprobación en la misma conversación. Aprobar el contrato no autoriza desplegar: cada despliegue lo confirma `@hemcaceres` en el momento (`DEC-17`).

El estado de implementación se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en [evidencia](evidence.md).
