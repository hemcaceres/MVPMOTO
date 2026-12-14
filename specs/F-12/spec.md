# F-12 — Varias ciudades en la app

## Origen y necesidad

- **Pedido:** `@hemcaceres` en conversación el 2026-12-14: trabajar el punto 3 de la revisión de `F-10` («hacer que la app sirva para varias ciudades»).
- **Visión de producto (`@hemcaceres`, 2026-12-12):** el MVP se enfoca en Puerto Iguazú, Misiones (ciudad de una salida suave futura), pero la marca motoEnvios y la landing (`F-11`) presentan un servicio nacional de envíos y mandados en moto, habilitado por zonas que decide el equipo y extensible a cualquier ciudad.
- **Antecedentes:**
  - [F-02](../F-02/spec.md): cotización y validación de la Zona de servicio con `ST_Covers` contra un único polígono en `public.config` (`id = 1`).
  - [F-08](../F-08/spec.md): el Administrador edita tarifas, franjas críticas, reglas de despacho y el polígono de la zona desde el panel (`admin_actualizar_config`, `admin_actualizar_zona_servicio`).
  - [F-10](../F-10/spec.md): dejó fuera, a propósito, los textos operativos con «Puerto Iguazú» y el centro fijo del mapa, para esta feature.
  - [F-11](../F-11/spec.md): la landing lista las zonas habilitadas desde `landing/zonas.json` (hoy vacío).
- **Situación actual (discovery 2026-12-14):**
  - Una sola fila de configuración (`public.config`, `id = 1`) con **un** polígono `zona_servicio` y **una** tarifa para todo.
  - «Puerto Iguazú» fijo en textos de la app: [elegir-rol-flow.tsx](../../app/elegir-rol/elegir-rol-flow.tsx), [cliente-pedido-flow.tsx](../../app/(cliente)/cliente/cliente-pedido-flow.tsx), [motociclista-home-client.tsx](../../app/(motociclista)/motociclista/motociclista-home-client.tsx), panel de Admin ([page.tsx](../../app/(admin)/admin/page.tsx), [configuracion/page.tsx](../../app/(admin)/admin/configuracion/page.tsx)) y [mapa-envio-dynamic.tsx](../../components/mapa-envio-dynamic.tsx).
  - Centro del mapa fijo en [mapa-envio.tsx](../../components/mapa-envio.tsx) y [zona-editor.tsx](../../app/(admin)/admin/configuracion/zona-editor.tsx).
  - Mensaje «Por ahora llegamos solo dentro de Puerto Iguazú.» en las RPC `cotizar_envio` / `crear_envio` (migraciones `0005`, `0012`, `0013`) y en [modules/envios/errors.ts](../../modules/envios/errors.ts).
  - Las Ofertas a Motociclistas ya se calculan por cercanía GPS al Origen (`F-03`), sin depender de la zona.
- **Actores y necesidad:**
  - **El Administrador** necesita habilitar, pausar y configurar ciudades sin depender de un programador.
  - **Comercios y Particulares** necesitan saber si su ciudad está habilitada y ver la app centrada en su ciudad, con los precios de esa ciudad.
  - **Motociclistas** necesitan recibir ofertas de la ciudad donde están.

## Alcance y exclusiones

> Borrador del 2026-12-14. Los puntos marcados **(pendiente P-n)** dependen de las preguntas abiertas y llevan la recomendación del agente; se confirman o corrigen con las respuestas de `@hemcaceres`.

- **Incluye:**
  1. **Ciudades como dato.** Una lista de ciudades, cada una con nombre, provincia, polígono de Zona de servicio, centro y zoom del mapa, y estado (activa o pausada). Puerto Iguazú se crea a partir de la configuración actual (mismo polígono y tarifas), sin cambiar el comportamiento de hoy.
  2. **Alta y edición desde el panel.** El Administrador crea una ciudad, dibuja su zona en el mapa (reutilizando el editor de `F-08`), la activa o la pausa. Pausar una ciudad impide pedidos nuevos allí; los envíos en curso terminan normalmente.
  3. **Tarifas por ciudad.** Precio por km, precio mínimo, recargo y franjas críticas, cargo de cancelación y porcentaje de comisión pasan a ser de cada ciudad; al crear una ciudad se copian de otra. Las reglas generales (radio y tiempos de ofertas, expiraciones, suspensiones, intentos de PIN) siguen siendo únicas.
  4. **Ciudad de cada envío.** La cotización resuelve la ciudad por el punto de Origen; el envío guarda su ciudad y el precio se calcula con las tarifas de esa ciudad (el Precio congelado de `F-02` no cambia).
  5. **Fuera de zona.** Si el Origen no está en ninguna ciudad activa: «Todavía no llegamos a tu zona», con la lista de ciudades habilitadas. Si el Destino está fuera de la ciudad del Origen: no se permite (sin envíos entre ciudades).
  6. **Textos y mapa sin ciudad fija.** Los textos que hoy dicen «Puerto Iguazú» usan el nombre de la ciudad que corresponda (la del envío, la del Comercio o la detectada) o un texto neutro. El mapa se centra en la ubicación del usuario si dio permiso; si no, en su ciudad o en la primera ciudad activa.
  7. **Panel de Administrador con filtro por ciudad** en monitoreo, envíos y liquidaciones (pendiente P-4).
  8. **Ciudad en el número de comprobante** (idea de `@hemcaceres`, 2026-12-14). Cada ciudad tiene un código corto de 3 letras, único y fijo, que el Administrador carga al crearla (por ejemplo `IGU` para Puerto Iguazú). El número pasa de `ME-` + 8 caracteres del envío (formato que deja `F-14`) a `ME-<código>-` + 8 caracteres, por ejemplo `ME-IGU-1A2B3C4D`, en el comprobante del Cliente y en su versión del panel de Admin. Los envíos anteriores quedan con la ciudad asignada por la migración (Puerto Iguazú).
- **Excluye:**
  - Envíos entre ciudades o interurbanos.
  - Monedas, idiomas o husos horarios distintos (toda la Argentina usa `America/Argentina/Buenos_Aires`).
  - Sincronizar automáticamente `landing/zonas.json` con la lista de ciudades de la app (pendiente P-6).
  - Abrir una ciudad real con clientes: la salida suave en Puerto Iguazú sigue siendo una decisión aparte.
  - Cambios en pagos de Mercado Pago (los toca `F-13`).

## Comportamiento y aceptación

> Se completan con escenarios y método de comprobación cuando `@hemcaceres` responda las preguntas abiertas.

- **AC-001** — Sin regresión en Puerto Iguazú: con la migración aplicada, una cotización y un envío dentro de la zona actual dan el mismo precio y el mismo resultado que antes.
- **AC-002** — Alta de ciudad: el Administrador crea una ciudad de prueba con su zona y tarifas; una cotización dentro de esa zona se acepta y usa sus tarifas.
- **AC-003** — Fuera de zona: un Origen fuera de toda ciudad activa muestra el mensaje y la lista de ciudades; un Destino en otra ciudad se rechaza.
- **AC-004** — Ciudad pausada: no acepta pedidos nuevos; un envío en curso en esa ciudad termina normalmente.
- **AC-005** — Textos y mapa: en ninguna pantalla aparece «Puerto Iguazú» fijo; el mapa abre centrado según la regla del punto 6.
- **AC-006** — Ofertas: un Motociclista en la ciudad de prueba recibe ofertas de esa ciudad y no de otra (pendiente P-5).
- **AC-008** — Comprobante: un envío entregado en la ciudad de prueba muestra `ME-<código de esa ciudad>-…` en el comprobante del Cliente y del Admin; uno de Puerto Iguazú muestra `ME-IGU-…`.
- **AC-007** — Regresión: CI `pr-checks` en verde.

## Diseño y dependencias (borrador)

- **Datos:** tabla nueva `public.ciudades` (nombre, provincia, `zona_servicio` `geography(Polygon)`, centro, zoom, activa y tarifas propias) y columna `ciudad_id` en `envios` y `cotizaciones`. `public.config` conserva las reglas generales. Migración `0023` (y `0024` si hace falta), no destructiva, que crea Puerto Iguazú desde `config` y asigna los envíos existentes. Decisión de modelo en `DEC-22`.
- **RPC:** `punto_en_zona_servicio`, `cotizar_envio` y `crear_envio` resuelven la ciudad por el Origen; RPC nuevas de Admin para listar, crear, editar y pausar ciudades, con la misma auditoría de `F-08`.
- **Comprobante:** el número se sigue calculando al vuelo en `obtener_comprobante_envio` (`0020`) y su versión de Admin (`0022`), ahora con el código de la ciudad del envío. `F-14` cambia antes el prefijo `MM-` por `ME-`; esta feature agrega el código.
- **Costos:** sin servicios nuevos; todo en los planes gratuitos actuales.
- **Dependencias:** `F-02`, `F-03`, `F-08` y `F-10` Verificadas. Coordinación con `F-13` (migraciones `0025+`, `modules/pagos`).

## Preguntas resueltas

1. **Ciudad en el número de comprobante: sí.** `@hemcaceres` (2026-12-14, hilo de `F-14`): «Ok con ME hasta hacerla multi ciudad». `F-14` usa `ME-` y esta feature agrega el código de ciudad (punto 8 del alcance, `AC-008`).
2. **P-1 — Quién habilita una ciudad:** el Administrador desde el panel (nombre, provincia, zona dibujada, activa/pausada), sin programador. `@hemcaceres`, 2026-12-14 («Si a todo», sobre la recomendación).
3. **P-2 — Tarifas:** por ciudad (precio por km, mínimo, recargo y franjas críticas, cargo de cancelación y comisión), copiadas de otra ciudad al crearla; reglas generales únicas. `@hemcaceres`, 2026-12-14.
4. **P-3 — Fuera de zona:** «Todavía no llegamos a tu zona» con la lista de ciudades habilitadas; Origen y Destino en la misma ciudad, sin envíos entre ciudades. `@hemcaceres`, 2026-12-14.

## Preguntas abiertas

Preguntas para `@hemcaceres`, con la recomendación del agente:

1. **P-4 — ¿Administradores por ciudad?** Recomendación: por ahora un solo tipo de Administrador que ve todas las ciudades, con filtro por ciudad; administradores limitados a una ciudad quedan para más adelante.
2. **P-5 — ¿El Motociclista queda atado a una ciudad?** Recomendación: no; recibe ofertas por cercanía GPS como hoy, y la búsqueda se limita a envíos de la ciudad donde está.
3. **P-6 — ¿La landing se actualiza sola con las ciudades activas?** Recomendación: no por ahora; se sigue editando `landing/zonas.json` a mano al abrir una ciudad.

## Aprobación del contrato

- **Estado:** Propuesta, pendiente de respuestas y de aprobación de `@hemcaceres` en el PR de spec (`DEC-13`).
- **Referencia:** pedido de `@hemcaceres` en conversación el 2026-12-14. Ese pedido inicia la propuesta; no aprueba este contrato ni autoriza implementar o desplegar.

El estado se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en [evidencia](evidence.md).
