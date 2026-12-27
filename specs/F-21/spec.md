# F-21 — Ofertas a ciegas: el motociclista ve el viaje después de aceptar

## Origen y necesidad

- **Origen:** pedido de `@hemcaceres` del 2026-12-27 en el hilo del proyecto: «antes de aceptar el viaje no debería saber mucho más que tiene un viaje y si lo quiere tomar o no. Una vez que lo toma, debería saber dónde lo tiene que retirar y a dónde lo tiene que dejar […] y que luego, una vez finalizado el viaje, sepan cuánto les quedó». El motivo: si ven todo, «solamente van a empezar a aceptar viajes largos […] que económicamente les convenga».
- **Antecedentes:**
  - `F-16` P-06 (2026-12-20): el Motociclista no ve la comisión ni el precio cobrado al cliente, para que no elija viajes según la comisión. No decía nada de direcciones ni de ganancia.
  - El diseño aprobado hasta hoy dice lo contrario: `F-03` (hoja de Oferta con distancia al Origen, distancia del Envío, Ganancia y Plus), el PRD (persona Motociclista: «saber cuánto gano antes de aceptar») y la landing de `F-11` («Ves cuánto ganás antes de aceptar»). Esta feature reemplaza esos puntos; el resto de `F-03`, `F-04` y `F-11` sigue igual.
- **Actores y necesidad:**
  - **Administrador / motoEnvios:** que los envíos se tomen sin que el motociclista elija por distancia o por plata.
  - **Motociclista:** saber dónde retirar y dónde entregar en cuanto acepta, y cuánto ganó al terminar.
- **Hoy (producción, consultado el 2026-12-27):**
  - `obtener_ofertas_cercanas` devuelve con la oferta pendiente: direcciones y coordenadas de Origen y Destino, distancia al Origen, distancia y duración del Envío, `ganancia_motociclista_centavos`, `recargo_centavos`, `en_franja_critica` y `descripcion_paquete`. La pantalla de Oferta muestra mapa, Ganancia, «Plus», las dos distancias y el paquete.
  - El push «¡Nueva oferta cerca tuyo!» dice «Tenés un envío disponible para aceptar.» pero lleva `distancia_al_origen_m` en sus datos.
  - La tabla `ofertas` deja al motociclista leer `distancia_al_origen_m` y `radio_aplicado_m` de sus ofertas.
  - Después de aceptar, la pantalla del envío activo muestra «Tu ganancia» y el Plus, y la tabla `envios` le deja leer `ganancia_motociclista_centavos` mientras está aceptado o retirado.
  - Soltar un envío aceptado antes de retirar (`cancelar_envio_motociclista`) lo devuelve a «Buscando», no se le vuelve a ofrecer a ese motociclista y cuenta para la suspensión: hoy 3 en 7 días suspenden 24 h (valores de `config`, editables por el Admin). El motivo es opcional.

## Alcance y exclusiones

- **Incluye:**
  1. **Oferta a ciegas:** antes de aceptar, el motociclista ve sólo «Tenés un envío para tomar», el tiempo que le queda y los botones **Aceptar** y **Pasar** (P-01, P-02). Sin mapa del envío, direcciones, distancias, duración, ganancia, Plus ni descripción del paquete. La API tampoco se los da: `obtener_ofertas_cercanas` devuelve sólo los datos de la oferta (id, envío, vencimiento), y el motociclista deja de poder leer `distancia_al_origen_m` y `radio_aplicado_m` en `ofertas`.
  2. **Push de oferta:** mismo texto, sin `distancia_al_origen_m` en los datos.
  3. **Al aceptar:** ve Origen y Destino (direcciones y mapa con la ruta), la descripción del paquete y lo que ya da `F-04` (teléfonos, retiro, entrega con PIN). No ve la ganancia ni el Plus mientras el envío está aceptado o retirado (P-04), ni en pantalla ni por la API (`obtener_envio_activo_motociclista` y lectura directa de `envios`).
  4. **Al terminar:** al entregar ve «Sumaste $X a tus ganancias» (y el Plus si lo hubo), como hoy. En «Ganancias» ve cada envío terminado con su parte, sin cambios (`F-16` P-06 se mantiene).
  5. **Soltar un envío aceptado (P-03):** sigue permitido antes de retirar, para emergencias. Antes de confirmar, la app avisa «Si soltás este envío, cuenta para una suspensión» y pide elegir un motivo de una lista corta (se rompió la moto, accidente o problema de salud, otro con texto). El envío no se le vuelve a ofrecer a ese motociclista (como hoy). El Admin baja el umbral de suspensión de 3 a 2 en 7 días desde su panel de configuración (ya existe; sin código).
  6. **Landing (P-05):** «Ves cuánto ganás antes de aceptar.» pasa a «Al terminar cada envío ves cuánto ganaste.»
  7. **Pruebas y documentación:** pruebas técnicas de la API (oferta sin datos del viaje, envío activo sin ganancia, lectura directa bloqueada) y E2E de las pantallas.
- **Excluye:**
  - Cambiar a quién se le ofrece un envío o en qué orden (queda para la propuesta posterior a `F-20`).
  - Cambiar cómo se calcula la ganancia, la comisión o el pago a motociclistas (`F-16`).
  - Lo que ve el cliente (Comercio o Particular) y el Admin.
  - Prohibir soltar envíos o castigos nuevos más allá de la suspensión que ya existe.

## Comportamiento y aceptación

- **AC-001** — Oferta a ciegas en pantalla:
  - Condición: motociclista disponible recibe una oferta de un envío con Plus.
    - Resultado: ve «Tenés un envío para tomar», el tiempo, Aceptar y Pasar; no ve mapa del envío, direcciones, distancias, monto, Plus ni paquete.
- Comprobación prevista: E2E `390×844` con captura `ac001-oferta-ciega-390.png`.

- **AC-002** — Oferta a ciegas por la API:
  - Condición: con la sesión del motociclista, se llama a `obtener_ofertas_cercanas`, se lee `ofertas` y `envios` del envío ofrecido, y se mira el push encolado.
    - Resultado: ninguna vía devuelve direcciones, coordenadas, distancias, duración, ganancia, Plus ni paquete del envío ofrecido.
- Comprobación prevista: prueba técnica.

- **AC-003** — Después de aceptar:
  - Condición: el motociclista acepta la oferta.
    - Resultado: ve Origen, Destino, ruta y paquete; no ve la ganancia ni el Plus, ni en pantalla ni por la API, mientras está aceptado o retirado.
- Comprobación prevista: prueba técnica + E2E con captura `ac003-envio-aceptado-390.png`.

- **AC-004** — Al entregar:
  - Condición: el motociclista entrega con el PIN.
    - Resultado: ve «Sumaste $X a tus ganancias» (y el Plus si lo hubo); el envío aparece en «Ganancias» con su parte.
- Comprobación prevista: E2E con captura `ac004-entregado-390.png`.

- **AC-005** — Soltar un envío aceptado:
  - Condición: el motociclista suelta un envío aceptado antes de retirar.
    - Resultado: ve el aviso de suspensión, tiene que elegir un motivo, el envío vuelve a «Buscando» sin ofrecérsele otra vez y la soltada cuenta para la suspensión.
- Comprobación prevista: prueba técnica + E2E.

- **AC-006** — Landing:
  - Condición: se abre `https://motoenvios.com.ar` después de publicar.
    - Resultado: la sección de repartidores dice «Al terminar cada envío ves cuánto ganaste.» y ya no promete ver la ganancia antes de aceptar.
- Comprobación prevista: captura de la landing publicada.

- **AC-007** — Sin regresiones:
  - Condición: CI `pr-checks` del PR de implementación.
    - Resultado: en verde; aceptación atómica (`F-03`), retiro y entrega con PIN (`F-04`), ganancias y pagos (`F-07`, `F-16`) y privacidad de precio (`ERR-F16-04`) sin cambios.
- Comprobación prevista: enlace al run.

## Diseño y dependencias

- **Datos:** migración nueva `0043` (la `0042` queda para `F-20`), sin borrar datos:
  - `obtener_ofertas_cercanas` devuelve sólo `oferta_id`, `envio_id` y el vencimiento;
  - `generar_ofertas` deja de poner `distancia_al_origen_m` en el push;
  - `obtener_envio_activo_motociclista` deja de devolver ganancia y Plus;
  - se quita a `authenticated` la lectura de `ganancia_motociclista_centavos` en `envios` y de `distancia_al_origen_m` / `radio_aplicado_m` en `ofertas`; si alguna pantalla del cliente o del Admin las usa, se sirven por el servidor como en `0036`. Comprobar también que Realtime no las entregue;
  - `cancelar_envio_motociclista` exige motivo.
- **Pantallas:** `app/(motociclista)/motociclista/motociclista-home-client.tsx` (hoja de Oferta) y `envio-activo-client.tsx` (sin «Tu ganancia» hasta entregar; aviso y motivos al soltar). Landing: `landing/src/index.html`.
- **Dependencias:** `F-03`, `F-04`, `F-06`, `F-11`, `F-16`. Independiente de `F-20` (sólo comparten la numeración de migraciones).
- **Despliegue:** migración en Supabase remoto y despliegue manual en Amplify (`DEC-17`), con `@hemcaceres`; la landing se publica sola al mergear en `main`. Cambio de umbral de suspensión: lo hace el Admin en su panel.
- **Riesgo aceptado:** al no ver el viaje, algunos motociclistas van a aceptar envíos que después sueltan; lo frenan el motivo obligatorio y la suspensión.

## Preguntas para `@hemcaceres`

- **P-01 Qué ve antes de aceptar.** Recomendación: nada del viaje, sólo que hay un envío y el tiempo para tomarlo. Alternativa: mostrar también la descripción del paquete que escribió el cliente (ayuda a saber si entra en la moto, pero es texto libre y puede dar pistas).
- **P-02 Botón «Pasar».** Recomendación: dejarlo. Como no ve nada del viaje, pasar no le sirve para elegir; sólo para cuando no puede en ese momento.
- **P-03 Soltar después de aceptar.** Recomendación: dejarlo para emergencias, con aviso, motivo obligatorio y umbral de suspensión en 2 soltadas en 7 días (hoy 3). Alternativa: no permitir soltar y que sólo el Admin pueda reasignar.
- **P-04 Ganancia durante el viaje.** Recomendación: no mostrarla hasta entregar, como pediste.
- **P-05 Texto de la landing.** Recomendación: «Al terminar cada envío ves cuánto ganaste.»
