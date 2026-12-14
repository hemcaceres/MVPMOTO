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

- **Incluye:**
  1. **Ciudades como dato.** Una lista de ciudades, cada una con nombre, provincia, polígono de Zona de servicio, centro y zoom del mapa, y estado (activa o pausada). Puerto Iguazú se crea a partir de la configuración actual (mismo polígono y tarifas), sin cambiar el comportamiento de hoy.
  2. **Alta y edición desde el panel.** El Administrador crea una ciudad, dibuja su zona en el mapa (reutilizando el editor de `F-08`), la activa o la pausa. Pausar una ciudad impide pedidos nuevos allí; los envíos en curso terminan normalmente.
  3. **Tarifas por ciudad.** Precio por km, precio mínimo, recargo y franjas críticas, cargo de cancelación y porcentaje de comisión pasan a ser de cada ciudad; al crear una ciudad se copian de otra. Las reglas generales (radio y tiempos de ofertas, expiraciones, suspensiones, intentos de PIN) siguen siendo únicas.
  4. **Ciudad de cada envío.** La cotización resuelve la ciudad por el punto de Origen; el envío guarda su ciudad y el precio se calcula con las tarifas de esa ciudad (el Precio congelado de `F-02` no cambia).
  5. **Fuera de zona.** Si el Origen no está en ninguna ciudad activa: «Todavía no llegamos a tu zona», con la lista de ciudades habilitadas. Si el Destino está fuera de la ciudad del Origen: no se permite (sin envíos entre ciudades).
  6. **Motociclistas sin ciudad fija.** Reciben ofertas por cercanía GPS como hoy (`F-03`), pero sólo de envíos de la ciudad activa donde están ubicados; si se mueven a otra ciudad habilitada, reciben las de esa.
  7. **Textos y mapa sin ciudad fija.** Los textos que hoy dicen «Puerto Iguazú» usan el nombre de la ciudad que corresponda (la del envío, la del Comercio o la detectada) o un texto neutro. El mapa se centra en la ubicación del usuario si dio permiso; si no, en su ciudad o en la primera ciudad activa.
  8. **Panel de Administrador con filtro por ciudad** en monitoreo (Resumen) y envíos. Un solo tipo de Administrador ve todas las ciudades. Las liquidaciones no se filtran por ciudad: son por persona y por período, y Motociclistas y Comercios no tienen ciudad fija (aclaración aceptada por `@hemcaceres` el 2026-12-14 en la revisión independiente, R-01).
  9. **Ciudad en el número de comprobante** (idea de `@hemcaceres`, 2026-12-14). Cada ciudad tiene un código corto de 3 letras, único y fijo, que el Administrador carga al crearla (por ejemplo `IGU` para Puerto Iguazú). El número pasa de `ME-` + 8 caracteres del envío (formato que deja `F-14`) a `ME-<código>-` + 8 caracteres, por ejemplo `ME-IGU-1A2B3C4D`, en el comprobante del Cliente y en su versión del panel de Admin. Los envíos anteriores quedan con la ciudad asignada por la migración (Puerto Iguazú).
- **Excluye:**
  - Envíos entre ciudades o interurbanos.
  - Monedas, idiomas o husos horarios distintos (toda la Argentina usa `America/Argentina/Buenos_Aires`).
  - Sincronizar automáticamente `landing/zonas.json` con la lista de ciudades de la app: al abrir una ciudad se edita a mano (`F-11`).
  - Administradores limitados a una ciudad.
  - Abrir una ciudad real con clientes: la salida suave en Puerto Iguazú sigue siendo una decisión aparte.
  - Cambios en pagos de Mercado Pago (los toca `F-13`).

## Comportamiento y aceptación

Datos 100 % sintéticos en local (Docker) y, en `T-006`, cuentas de prueba en `app.motoenvios.com.ar`.

- **AC-001** — Sin regresión en Puerto Iguazú.
  - Condición: base con la migración aplicada; Puerto Iguazú creada desde `config`.
  - Acción: cotizar y crear un envío de Comercio y uno de Particular dentro de la zona actual.
  - Resultado: mismo precio, recargo y estados que antes; los envíos existentes quedan con ciudad Puerto Iguazú.
  - Comprobación: suites de RPC existentes de `F-02`..`F-07` en verde y caso nuevo comparando precios antes y después.
- **AC-002** — Alta de ciudad.
  - Acción: el Administrador crea una ciudad de prueba (nombre, provincia, código de 3 letras, zona dibujada, tarifas copiadas de Puerto Iguazú y luego cambiadas) y la activa.
  - Resultado: una cotización dentro de esa zona se acepta y usa sus tarifas; el código repetido o con formato inválido se rechaza.
  - Comprobación: prueba de RPC y E2E del panel con capturas en `artifacts/`.
- **AC-003** — Fuera de zona.
  - Acción: cotizar con Origen fuera de toda ciudad activa; cotizar con Origen en una ciudad y Destino en otra.
  - Resultado: el primero muestra «Todavía no llegamos a tu zona» y la lista de ciudades activas; el segundo se rechaza con un mensaje claro.
  - Comprobación: prueba de RPC y E2E de cotización con captura 390×844.
- **AC-004** — Ciudad pausada.
  - Acción: pausar la ciudad de prueba con un envío en curso.
  - Resultado: no acepta cotizaciones nuevas ni aparece en la lista de ciudades activas; el envío en curso termina normalmente.
  - Comprobación: prueba de RPC.
- **AC-005** — Textos y mapa.
  - Resultado: ninguna pantalla muestra «Puerto Iguazú» fijo; los textos usan la ciudad que corresponde o un texto neutro, y el mapa abre centrado según el punto 7.
  - Comprobación: `grep` sin coincidencias fuera de datos y migraciones históricas, y capturas 390×844 de Cliente, Motociclista y Admin.
- **AC-006** — Ofertas por ciudad.
  - Condición: dos ciudades activas con un envío buscando Motociclista en cada una.
  - Resultado: un Motociclista disponible dentro de una ciudad recibe sólo la oferta de esa ciudad.
  - Comprobación: prueba de RPC de ofertas con dos ciudades.
- **AC-007** — Regresión: CI `pr-checks` en verde sobre el sha del PR de implementación.
- **AC-008** — Comprobante.
  - Resultado: un envío entregado en la ciudad de prueba muestra `ME-<código>-…` en el comprobante del Cliente y del Admin; uno de Puerto Iguazú muestra `ME-IGU-…`.
  - Comprobación: prueba de RPC y captura del comprobante.

## Diseño y dependencias

- **Datos:** tabla nueva `public.ciudades` (nombre, provincia, código de 3 letras único, `zona_servicio` `geography(Polygon)`, centro, zoom, activa y tarifas propias) y columna `ciudad_id` en `envios` y `cotizaciones`. `public.config` conserva las reglas generales. Migración `0023` (y `0024` si hace falta), no destructiva, que crea Puerto Iguazú desde `config` y asigna los envíos existentes. Decisión de modelo en `DEC-22`.
- **RPC:** `punto_en_zona_servicio`, `cotizar_envio` y `crear_envio` resuelven la ciudad por el Origen; RPC nuevas de Admin para listar, crear, editar y pausar ciudades, con la misma auditoría de `F-08`; `obtener_ofertas_cercanas` filtra por la ciudad donde está el Motociclista; RPC pública de lista de ciudades activas para el mensaje de fuera de zona.
- **Comprobante:** en una migración posterior a la `0030` de `F-14` (reservada `0031`), para que no la pise. El número se sigue calculando al vuelo en `obtener_comprobante_envio` (`0020`) y su versión de Admin (`0022`), ahora con el código de la ciudad del envío. `F-14` cambia antes el prefijo `MM-` por `ME-`; esta feature agrega el código.
- **Costos:** sin servicios nuevos; todo en los planes gratuitos actuales.
- **Dependencias:** `F-02`, `F-03`, `F-08` y `F-10` Verificadas. Coordinación con `F-13` (migraciones `0025+`, `modules/pagos`).

## Preguntas resueltas

1. **Ciudad en el número de comprobante: sí.** `@hemcaceres` (2026-12-14, hilo de `F-14`): «Ok con ME hasta hacerla multi ciudad». `F-14` usa `ME-` y esta feature agrega el código de ciudad (punto 9 del alcance, `AC-008`).
2. **P-1 — Quién habilita una ciudad:** el Administrador desde el panel (nombre, provincia, zona dibujada, activa/pausada), sin programador. `@hemcaceres`, 2026-12-14 («Si a todo», sobre la recomendación).
3. **P-2 — Tarifas:** por ciudad (precio por km, mínimo, recargo y franjas críticas, cargo de cancelación y comisión), copiadas de otra ciudad al crearla; reglas generales únicas. `@hemcaceres`, 2026-12-14.
4. **P-3 — Fuera de zona:** «Todavía no llegamos a tu zona» con la lista de ciudades habilitadas; Origen y Destino en la misma ciudad, sin envíos entre ciudades. `@hemcaceres`, 2026-12-14.
5. **P-4 — Administradores:** un solo tipo de Administrador que ve todas las ciudades, con filtro por ciudad; administradores por ciudad quedan para más adelante. `@hemcaceres`, 2026-12-14 («Si a todo»).
6. **P-5 — Motociclistas:** sin ciudad fija; ofertas por cercanía GPS sólo de la ciudad donde están. `@hemcaceres`, 2026-12-14.
7. **P-6 — Landing:** no se sincroniza sola; `landing/zonas.json` se edita a mano al abrir una ciudad. `@hemcaceres`, 2026-12-14.

## Preguntas abiertas

Ninguna.

## Aprobación del contrato

- **Estado:** Aprobada. `@hemcaceres` la aprobó en conversación el 2026-12-14 («hacelo vos, esta OK») y pidió a su agente mergear el PR #51. `DEC-22` queda aprobada con ese merge.
- **Referencia:** pedido de `@hemcaceres` en conversación el 2026-12-14. Ese pedido inicia la propuesta; no aprueba este contrato ni autoriza implementar o desplegar.

El estado se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en [evidencia](evidence.md).
