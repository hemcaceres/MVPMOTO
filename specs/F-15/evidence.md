# F-15 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-15`. El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-15 | Discovery | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Tras fallar Georef (`ERR-F02-05`, `DEC-24` Revertida), probó 14 direcciones con número en 10 ciudades en OpenStreetMap (Nominatim), Google Maps, HERE WeGo, TomTom Planner y el playground de Mapbox, desde el Chrome de `@hemcaceres`. Leyó las condiciones de TomTom (portal, 1/12/2026: uso gratis sólo para evaluación, cláusula 2.2; prohíbe guardar resultados, 11.4), la base de conocimiento de HERE (guardado de 30 días, permanente con agregado pago) y las políticas y precios de Google (guardado de coordenadas por 30 días, `place_id` sin límite, uso con mapa de Google, cupos de 10.000 por servicio, topes diarios por cuota). Tabla en [spec.md](spec.md). |
| 2026-12-15 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` eligió Google para el piloto. Redactó [spec.md](spec.md) (`AC-001`..`AC-006`, 4 preguntas abiertas) y [tasks.md](tasks.md) (`T-001`..`T-008`); `DEC-25` Propuesta. Sin código, migración ni despliegue. |
| 2026-12-15 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Con las respuestas de `@hemcaceres` a las 4 preguntas: sin tope diario y con contador mensual propio (cambio automático al respaldo a 9.500 y aviso por mail y push); «todo Google», que suma el editor de zonas y las rutas (Compute Routes Essentials, 10.000 gratis por mes según la lista de precios oficial consultada ese día); borrado a 30 días con prueba automática; respaldo OpenStreetMap. Spec y tareas actualizadas (`AC-001`..`AC-007`, `T-001`..`T-009`), sin preguntas abiertas. |
| 2026-12-17 | Implementación (`P-03`) | Leader (`coordinator`, Gemini 4 Hydrogen High) + Developers (`dev-be-f15`, `dev-fe-f15`, Gemini 4 Hydrogen Medium) | Equipo de `@joseferchamorro` (swarm Antigravity) | En rama local `feat/f-15-google-maps`: `dev-be-f15` (`9643087`) implementó `0032_f15_google_maps.sql`, `integrations/google-maps/*`, `lib/google-maps/uso.ts`, `modules/notificaciones/aviso-google-maps.ts`, `app/api/google-maps/*`, `modules/envios/*`, `modules/admin/*`, `docs/despliegue.md`, `.env.example`, `.github/workflows/pr-checks.yml` y `tests/f15-*.test.ts`; `dev-fe-f15` (`2284e3b`) implementó `components/mapa-envio*`, `components/google-maps-*`, `zona-editor.tsx` + `zona-map-google.tsx`, `cliente-pedido-flow.tsx`, UI de config/uso en `/admin/configuracion` y guarda nullable en `envio-activo-client.tsx`. Integrado en `5b2c230` (con ajuste de `coordsActualizadasAt` en `cliente-pedido-flow.tsx`). |
| 2026-12-17 | Verificación (`P-06` Ronda 1) y Remediación (`P-07`) | Verifier (`verifier`, Gemini 4 Neon Medium) + Developer (`dev-p07-f15`, Gemini 4 Hydrogen Medium) | Swarm Antigravity (`verifier` distinto de Developers) | `verifier` emitió dictamen **OBSERVADA** con 2 bloqueantes (`B-01`: allowlist faltante en `amplify.yml`; `B-02`: falta UI de suscripción Web Push para Admin) y 5 menores (`M-01`..`M-05`). `dev-p07-f15` remedió todos los hallazgos en `66a92f2` (`amplify.yml`, `AvisosCuentaCard` en `/admin/cuenta` y `/admin/configuracion`, estado `'cargando'` en `mapa-envio`/`zona-editor`, refresco >30d en `obtenerDestinosRecientes`/`seleccionarDestinoReciente`, limpieza `google-maps-client.ts` y nuevos casos en `tests/f15-google-maps.test.ts`). |
| 2026-12-17 | Verificación (`P-06` Ronda 2, tramo código) | Verifier (`verifier`, Gemini 4 Neon Medium) | Swarm Antigravity (`verifier`) | Sobre `feat/f-15-google-maps` @ `66a92f2`: dictamen **APROBADA (tramo de código `T-001`..`T-005`)**, verificando el cierre de `B-01`, `B-02` y `M-01`..`M-05` con `npm run typecheck`, `npm run lint` y `npx tsx tests/f15-google-maps.test.ts` en verde (exit 0). Leader validó además `npm run build` con centinelas + `npx tsx tests/f09-bundle-secrets.ts --sin-build` (38 archivos en `.next/static/`, 0 coincidencias de secretos, control positivo presente), `npx tsx tests/err-f02-03-ors.test.ts`, `npx tsx tests/f09-config.test.ts` (24 casos) y `npx tsx tests/f13-mp-orders.test.ts` (exit 0). |
| 2026-12-17 | Pruebas integradas en Supabase local y Verificación (`P-06` Ronda 3) | Leader (`coordinator`, Gemini 4 Hydrogen High) + Verifier (`verifier`, Gemini 4 Neon Medium) | Swarm Antigravity (`coordinator` + `verifier`) | Al correr la batería completa en Supabase local (`turnos-vk-demo` pausado con permiso del usuario) se corrigieron dos desvíos en el working tree de `feat/f-15-google-maps`: `tests/f15-db.test.ts` (`SEED_IDS` y password de `supabase/seed.sql`) y `supabase/migrations/0032_f15_google_maps.sql` (`crear_envio` para `particular` retorna en `pendiente_pago` sin insertar en `envio_pines`, y `comercio` llama a `public._confirmar_envio_interno`, alineado con `0023_ciudades.sql`). Tras la corrección pasaron completos en local: `supabase db reset` (`0001`..`0032` + `seed`), `tests/smoke-day0.ts`, `tests/f15-google-maps.test.ts`, `tests/f15-db.test.ts`, `f02-rpc`, `f03-rpc`, `f04-rpc`, `f05-rpc`, `f06-outbox`, `f07-liquidacion`, `f08-admin`, `f12-ciudades`, `npm run test:rls` (14 bloques) y `npm run test:e2e` (13/13 Playwright en `stub`). `verifier` auditó el diff de `0032_f15_google_maps.sql` y `tests/f15-db.test.ts`, ejecutó `npm run typecheck` y `npx tsx tests/f15-db.test.ts` y confirmó **APROBADA (sin hallazgos nuevos)**. |
| 2026-12-18 | Remediación CI (`f10-marca`) y Regresión CI (`T-006` / `AC-007`) | Leader (`coordinator`, Gemini 4 Hydrogen High) | `@joseferchamorro` | El primer run de `pr-checks` en PR #71 ([50119300138](https://github.com/hemcaceres/MVPMOTO/actions/runs/50119300138)) pasó `Supabase local, RPC/RLS y E2E` (8m11s) y falló en `tests/f10-marca.test.ts` por identificadores internos `__motomandadoGmAuthFailed` y `data-motomandado-google-maps` en `components/google-maps-client.ts`. Se renombraron a `__motoenviosGmAuthFailed` y `data-motoenvios-google-maps` (`079d475`, con `f10-marca` regex, `typecheck`, `lint`, `build` y `tests/f15-google-maps.test.ts` en verde). El run [50313771092](https://github.com/hemcaceres/MVPMOTO/actions/runs/50313771092) de `pr-checks` sobre `079d475` pasó completo: `Tipos, lint y build` (1m16s) y `Supabase local, RPC/RLS y E2E` (8m54s), cerrando `T-006` (`AC-007`). **Pendiente para marcar `Verificada`:** configuración Google Cloud/Brevo (`T-007`, `AC-006`), despliegue + evidencia visual en producción (`T-008`, `AC-001`..`AC-004`) y confirmación final `T-009` de `verifier`. |
| 2026-12-19/20 | Despliegue y prueba en producción (`T-007`, `T-008`) | Leader | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` fusionó PR #71 (`1796daa`). Guiado paso a paso: proyecto Google Cloud `motoenvios` con facturación y alerta de US$1 sólo aviso, 3 APIs, 2 claves restringidas, clave Brevo restringida, 6 variables en Amplify. El agente aplicó `0032` en Supabase remoto por MCP en dos partes y la verificó. Implementación Amplify 16; «Usar Google Maps» y respaldo encendidos, avisos push del Admin activados. Prueba en producción: cotización en Posadas con altura (Ruiz de Montoya 916 → 3 de Febrero 1660, 3,2 km) en mapa de Google, pantalla del motociclista y editor de zonas con Google; contador mensual sumando por servicio. Capturas en `artifacts/f15/` (movidas a `specs/F-15/artifacts/` el 2026-12-22). Riesgo anotado: Brevo vence una clave sin uso en 90 días; el aviso por mail podría fallar si el límite tarda más (el cambio automático no depende del mail). |

## Revisión independiente final `P-06` (`T-009`), 2026-12-20

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-20 | Verificación final (`P-06`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar de forma independiente F-15»), que no implementó ni desplegó `F-15` | Contrastó [spec.md](spec.md) con el diff del PR #71 (`1796daa`), las pruebas y CI, la evidencia del PR #72 (capturas en `artifacts/f15/`) y el estado de Supabase remoto (consultas de sólo lectura). No pudo abrir `https://app.motoenvios.com.ar` desde su contenedor (red bloqueada). Dictamen: **Aprobado con observaciones**, con pendientes `REV-F15-R01`..`R05` antes de `Verificada`. Sin cambios de código. |

**Dictamen: Aprobado con observaciones.** El código y la configuración cumplen el contrato; la prueba en producción cubre sólo parte de lo previsto en la spec. `F-15` queda **En verificación** hasta cerrar `REV-F15-R01`..`R05` (o que `@hemcaceres` acepte expresamente cada desvío). El revisor sólo confirma ese cierre; no hace falta otra revisión completa.

### Qué se revisó

- **Diff del PR #71** (42 archivos, `9643087`..`f778592`, fusionado en `1796daa`): dentro del alcance aprobado.
  - `integrations/google-maps/client.ts`: Autocomplete (New) con `includedRegionCodes: ['ar']`, `languageCode: 'es'`, `locationBias` por ciudad y token de sesión; Place Details con el mismo token y `X-Goog-FieldMask: id,formattedAddress,location` (Essentials); `computeRoutes` con `travelMode: DRIVE` y máscara `distanceMeters,duration,polyline` (Essentials). Clave del servidor sólo en el servidor; la del navegador es `NEXT_PUBLIC_…` restringida por dominio, como prevé la spec.
  - Respaldo: `modules/envios/ors-actions-core.ts` consulta el estado por servicio antes de cada llamada y cae a OpenRouteService si Google falla, está apagado o en límite; `consultarServicioGoogleMaps` ante error devuelve respaldo (falla segura, sin costo).
  - `0032_f15_google_maps.sql`: `google_maps_uso_mensual` con RLS y sin permisos para `anon`/`authenticated`; `registrar_uso_google_maps` suma de forma atómica (`insert … on conflict`), marca el aviso una sola vez (`aviso_enviado_at is null` en el `update`) y encola `push_admin` con clave de idempotencia por mes, servicio y admin; RPCs de conteo y borrado sólo para `service_role`; mes calendario en hora de Buenos Aires (el contador vuelve a 0 el 1.º). `limpiar_coordenadas_antiguas` borra sólo `origen_punto`, `destino_punto` y `ruta_geojson` de Envíos `entregado`/`no_entregado`/`cancelado` y de cotizaciones vencidas hace más de 30 días; no toca direcciones, montos ni estados.
- **AC-007 (regresiones):** CI `pr-checks` en verde sobre `079d475` (run [50313771092](https://github.com/hemcaceres/MVPMOTO/actions/runs/50313771092)) y también sobre el commit fusionado `1796daa` («Tipos, lint y build» y «Supabase local, RPC/RLS y E2E»), sin pruebas relajadas. **Cumplido.**
- **AC-005 (borrado a 30 días):** `tests/f15-db.test.ts` prueba 31 vs 29 días y cotización vencida con datos sintéticos en Supabase local (corrido en CI). En remoto (consulta de sólo lectura, 2026-12-20): job `limpiar_coordenadas_antiguas_diario`, `0 3 * * *`, activo; primera ejecución `2026-12-20 03:00 UTC` **succeeded**. **Cumplido** (con la comprobación prevista por la spec).
- **AC-001 (dirección con altura):** captura [ac001-cotizacion-posadas-altura.png](artifacts/ac001-cotizacion-posadas-altura.png): Ruiz de Montoya 916 → 3 de Febrero 1660 (Posadas), 3,2 km, mapa y ruta de Google. En remoto, esa cotización (2026-12-19 19:53 UTC) guardó `origen_place_id` y `destino_place_id`. **Cumplido en lo esencial**; falta lo de `R04`.
- **AC-002 (mapas, rutas y editor):** capturas del Inicio del Motociclista con mapa de Google ([ac002-motociclista-google.png](artifacts/ac002-motociclista-google.png)) y del editor de zonas de Posadas con Google ([ac002-editor-zonas-google.png](artifacts/ac002-editor-zonas-google.png)). En remoto no hay ningún Envío creado después del despliegue (el último es del 2026-12-14): el recorrido Nuevo envío → buscando → en camino → entregado con Google **no se hizo**. Las E2E corren en modo `stub` (respaldo Leaflet), así que el Seguimiento del Cliente y el Envío activo del Motociclista **con Google** no están probados en ningún lado. **Pendiente (`R01`).**
- **AC-003 (ajuste y respaldo):** captura [ac003-admin-google-activo.png](artifacts/ac003-admin-google-activo.png) con los dos ajustes encendidos y el panel de uso. Respaldo por falla cubierto por pruebas técnicas (`tests/f15-google-maps.test.ts`). La prueba en producción apagando «Usar Google Maps» **no se hizo**. **Pendiente (`R02`).**
- **AC-004 (límite gratis):** contador atómico, aviso único y cambio a respaldo probados en `tests/f15-google-maps.test.ts` y `tests/f15-db.test.ts`. En remoto el contador suma (2026-12-20: `autocomplete` 9, `maps_js` 7, `place_details` 2, `routes` 1; sin aviso). La spec prevé además una prueba en producción bajando el umbral (mail, push y panel); **no se hizo**, y el mail por Brevo nunca se envió de verdad. **Pendiente (`R05`).**
- **AC-006 (Google Cloud):** descrito en T-007 del PR #72, sin capturas («muestran claves»). La spec prevé capturas sin claves visibles. **Pendiente (`R03`).**

### Pendientes para marcar `Verificada`

- **REV-F15-R01 (AC-002):** un Envío real con Google activo, creado con una cuenta de Comercio (no pasa por Mercado Pago) y aceptado por el Motociclista de prueba: capturas de Nuevo envío (pines arrastrados), Seguimiento del Cliente con moto y ruta, y Envío activo del Motociclista con ruta, hasta «entregado», con la consola sin errores.
- **REV-F15-R02 (AC-003):** en producción, apagar «Usar Google Maps», recargar y capturar mapa OpenStreetMap y buscador de respaldo; volver a encenderlo.
- **REV-F15-R03 (AC-006):** capturas de Google Cloud sin claves: APIs habilitadas, alerta de presupuesto de US$1 y restricciones de las dos claves (la clave queda oculta por defecto en esa pantalla).
- **REV-F15-R04 (AC-001):** captura de la lista de sugerencias con los ejemplos de la spec («Ruiz de Montoya 963» y «Avenida Lavalle 5200»), más 6 direcciones con número de otras ciudades de la tabla (alcanza con ver la sugerencia correcta; quedarán fuera de zona). `@hemcaceres` puede aceptar en su lugar la prueba con 916/1660 y la tabla previa del 2026-12-15.
- **REV-F15-R05 (AC-004):** con permiso de `@hemcaceres`, bajar por un momento el `umbral` de un servicio en `google_maps_uso_mensual` del mes, provocar un uso, comprobar mail, push, panel «en respaldo» y que ese servicio use OpenStreetMap, y restaurar `umbral = 9500` y `aviso_enviado_at = null`. `@hemcaceres` puede aceptar en su lugar las pruebas automáticas, sabiendo que el mail real no queda probado.

### Observaciones (no bloquean)

- **REV-F15-O01 — Capturas fuera de lugar y con otro nombre.** Están en `artifacts/f15/` (raíz) y no en `specs/F-15/artifacts/` como pide `AGENTS.md`; la spec preveía `ac001-*-390.png`. La captura de AC-003 es anterior a la prueba (contadores en 0, avisos «Desactivados»); el conteo se confirmó en Supabase.
- **REV-F15-O02 — Cualquier usuario con sesión puede inflar el contador de mapas.** `POST /api/google-maps/uso` exige sesión pero no limita frecuencia, y el registro es abierto: alguien podría llevar `maps_js` a 9.500 y pasar la app al respaldo antes de tiempo. No genera costo (el cambio es hacia OpenStreetMap). Antes de producción, sumar un límite por usuario.
- **REV-F15-O03 — Mes de Google y mes de la app.** La app cuenta en hora de Buenos Aires; Google factura por mes en hora del Pacífico (unas 5 horas de diferencia). El margen de 500 lo cubre.
- **REV-F15-O04 — Coordenadas del origen fijo de Comercio.** No las borra la tarea diaria; se refrescan con su `place_id` al usarlas si tienen más de 30 días, como dice la spec. Un Comercio inactivo conserva coordenadas viejas: revisar contra las condiciones de Google antes de producción.
- **REV-F15-O05 — Clave de Brevo.** Ya anotado en el PR #72: vence sin uso a los 90 días; `R05` además prueba que hoy funciona.
- **REV-F15-O06 — Tareas.** `T-001`, `T-002`, `T-004` y `T-005` siguen «En verificación» y `T-003` «pendiente remoto» aunque `T-008` ya las probó en remoto; actualizarlas al cerrar `R01`..`R05`.

## Cierre de pendientes `REV-F15-R01`, `R02`, `R04` y `R05` en producción, 2026-12-22

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-22 | Pruebas en producción para cerrar `REV-F15-R01`, `R02`, `R04` y `R05` | Leader | Agente de `@hemcaceres` (Claude Code), con autorización expresa de `@hemcaceres` para las cuatro acciones en producción | Corrió Playwright desde su contenedor contra `https://app.motoenvios.com.ar` (implementación Amplify 19, `main` `1caf9a5`), a 390×844, con las cuentas de prueba Comercio, Motociclista y Administrador. Entró con un enlace mágico generado por la API de administración de Supabase, sin enviar mails. Las capturas tapan nombres y teléfonos reales y el encabezado del Comercio (`DEC-07`). Restauró la configuración. `R03` queda pendiente: necesita capturas de la consola de Google Cloud que sólo puede sacar `@hemcaceres`. |

### `REV-F15-R04` (AC-001): sugerencias de direcciones con Google

Hora: 11:34 UTC. Sesión de Comercio, «Pedir moto». No se creó ningún Envío. Se anotó la primera sugerencia de cada búsqueda:

| Búsqueda | Primera sugerencia | Captura |
|---|---|---|
| Ruiz de Montoya 963 (origen) | Ruiz de Montoya 963, Posadas, Misiones | [lista](artifacts/ac001-lista-origen-ruiz-de-montoya-963-390.png), [pin](artifacts/ac001-pin-origen-ruiz-de-montoya-963-390.png) |
| Avenida Lavalle 5200 (destino) | Avenida General Lavalle 5200, Posadas, Misiones | [lista](artifacts/ac001-lista-destino-avenida-lavalle-5200-390.png), [pin](artifacts/ac001-pin-destino-avenida-lavalle-5200-390.png) |
| Avenida Libertad 1000, Oberá | Avenida Libertad 1000, Oberá, Misiones | [captura](artifacts/ac001-otras-obera-390.png) |
| Avenida San Martín 2000, Eldorado | Avenida San Martín 2000, Eldorado, Misiones | [captura](artifacts/ac001-otras-eldorado-390.png) |
| Junín 1200, Corrientes | Junín 1200, Corrientes | [captura](artifacts/ac001-otras-corrientes-390.png) |
| Bulevar Oroño 1000, Rosario | Boulevard Oroño 1000, Rosario, Santa Fe | [captura](artifacts/ac001-otras-rosario-390.png) |
| Avenida Colón 500, Córdoba | Avenida Colón 500, Córdoba | [captura](artifacts/ac001-otras-cordoba-390.png) |
| Avenida Corrientes 1200, Buenos Aires | Avenida Corrientes 1200, Buenos Aires (CABA) | [captura](artifacts/ac001-otras-caba-390.png) |

- **Pin:** queda sobre la cuadra correcta en el mapa de Google. No se midió la distancia de 30 m contra una referencia externa.
- **Oberá:** en la tabla del 2026-12-15 figuraba con otra dirección. «Avenida San Martín 1500, Oberá» devolvió primero San Ignacio, y «San Martín 1000, Oberá» trajo Oberá recién en segundo lugar. Se probó «Avenida Libertad 1000, Oberá», que sale primera.
- **Tabla original:** la tabla de 14 direcciones del 2026-12-15 nunca se guardó en el repositorio. Las 6 ciudades se eligieron de su lista.

**Resultado: cumplido.**

### `REV-F15-R01` (AC-002): Envío real con Google hasta «entregado»

Hora: 11:37 a 11:41 UTC. El Envío `a276bbff-54a3-4913-98f5-37eafc543724` es de Comercio y va a cuenta corriente, sin Mercado Pago.

**Datos del Envío**

- Origen: «Ruiz de Montoya 963» con «Solo para este envío», sin cambiar el origen fijo del Comercio.
- Destino: «Avenida Lavalle 5200», con el pin oscuro arrastrado.
- Descripción y destinatario son ficticios.
- Recorrido: 7,1 km, por $ 8.523,60, sin recargo de franja.
- La app no manda mensajes al teléfono del destinatario: no hay integración de SMS ni WhatsApp, y `modules/despacho` excluye `destinatario_telefono` de los avisos.

**Moto de prueba**

- Corrió en un navegador aparte, con la ubicación simulada cerca del origen.
- Recibió la oferta, la aceptó y confirmó el retiro.
- Su ubicación se movió hacia el destino y entregó con el PIN que muestra el Seguimiento del Cliente.

**En Supabase**

- `estado = entregado`, `finalizado_en` 11:41:17 UTC.
- `origen_place_id` guardado.
- `destino_place_id` nulo: correcto, porque el pin arrastrado cambia el punto.
- `ruta_geojson` guardada.

| Paso | Captura |
|---|---|
| Nuevo envío con pines y destino arrastrado | [ac002-01](artifacts/ac002-01-nuevo-envio-pines-390.png) |
| Confirmar envío | [ac002-02](artifacts/ac002-02-confirmar-envio-390.png) |
| Seguimiento «Buscando» con ruta | [ac002-03](artifacts/ac002-03-seguimiento-buscando-390.png) |
| Oferta en la moto | [ac002-04](artifacts/ac002-04-moto-oferta-390.png) |
| Envío activo de la moto («Aceptado») con ruta | [ac002-05](artifacts/ac002-05-moto-envio-activo-aceptado-390.png) |
| Seguimiento con la moto yendo al origen | [ac002-06](artifacts/ac002-06-seguimiento-moto-en-camino-al-origen-390.png) |
| Envío activo de la moto («Retirado») con ruta | [ac002-07](artifacts/ac002-07-moto-envio-activo-retirado-390.png) |
| Seguimiento «Retirado» con moto y ruta | [ac002-08](artifacts/ac002-08-seguimiento-retirado-con-moto-390.png) |
| Moto: «Entregado» | [ac002-09](artifacts/ac002-09-moto-entregado-390.png) |
| Seguimiento «Entregado» | [ac002-10](artifacts/ac002-10-seguimiento-entregado-390.png) |

**Consola:** solo aparecieron errores del WebSocket de Realtime de Supabase («HTTP Authentication failed»). Por eso las capturas del Seguimiento muestran «Sin conexión. Reintentando…». Las pantallas se actualizaron igual por el sondeo periódico. No hubo errores de Google Maps ni de la página.
- Lo más probable es que el WebSocket falle por el proxy del contenedor del agente, que mete su propia `apikey` en las conexiones a Supabase.
- No se vio en el celular de `@hemcaceres` en las pruebas del 2026-12-19/20.
- Queda como observación `REV-F15-O07` para confirmar en un navegador real.

**Resultado: cumplido.**

### `REV-F15-R02` (AC-003): apagar Google y volver a encenderlo

Hora: 12:46 a 12:49 UTC. Un Administrador apagó «Usar Google Maps», guardó y recargó. Google estuvo apagado tres veces por unos 40 segundos cada una (12:46:34–12:47:09, 12:47:44–12:48:31 y 12:48:47–12:49:33). Cada vez se volvió a encender en un bloque `finally`. Al final, `config.usar_google_maps = true` y `respaldo_al_limite_gratis = true`, comprobado en Supabase.

**Con Google apagado:**

- **Mapa:** el Inicio del Comercio dibujó el mapa con Leaflet y OpenStreetMap (un mapa Leaflet en la página, ninguno de Google).
- **Buscador:** usó OpenRouteService (`proveedor: "ors"`).
- «Avenida Lavalle 5200» devolvió 6 sugerencias a nivel de calle («Avenida General Juan Lavalle, MN, Argentina»…).
- «Ruiz de Montoya 963» no devolvió nada.
- **Límite conocido:** OpenRouteService no tiene alturas en Posadas (`ERR-F02-05`). En respaldo, se puede elegir la calle y ajustar el pin, pero no la dirección con número.
- **Consola:** sin errores de la página.

| Paso | Captura |
|---|---|
| Administrador con Google apagado | [ac003-01](artifacts/ac003-01-admin-google-apagado-1280.png) |
| Mapa OpenStreetMap del Comercio | [ac003-02](artifacts/ac003-02-cliente-mapa-openstreetmap-390.png) |
| Buscador de respaldo | [ac003-03](artifacts/ac003-03-buscador-respaldo-ors-390.png) |
| Administrador con Google encendido de nuevo | [ac003-04](artifacts/ac003-04-admin-google-encendido-1280.png) |

**Resultado: cumplido.**

### `REV-F15-R05` (AC-004): umbral, aviso y respaldo automático

Hora: 12:50 a 12:51 UTC. Se trabajó sobre el servicio `routes`, mes `2026-12`.

1. Se bajó el umbral a `usos + 1` (de 9.500 a 3, con 2 usos).
2. Una cotización del Comercio («Ver precio», sin confirmar) usó Google y llevó el contador a 3/3. Captura [ac005-cotizacion-1](artifacts/ac005-cotizacion-1-cruza-umbral-390.png), 5,9 km.
3. `registrar_uso_google_maps` marcó `aviso_enviado_at` a las 12:50:23 UTC.
4. Encoló una `push_admin` (`evento = google_maps_limite`). El despachador la marcó `hecha` a las 12:51:01, sin errores, para la única suscripción activa del Administrador.
5. El panel del Administrador mostró Routes «En respaldo OSM», «3 de 3» y «Aviso enviado el 22/12/2026, 09:50». Captura [ac005-admin-panel-1](artifacts/ac005-admin-panel-1-en-respaldo-1280.png).
6. Una segunda cotización calculó 5,8 km y el contador de `routes` siguió en 3. Esa ruta la calculó OpenRouteService, no Google. Captura [ac005-cotizacion-2](artifacts/ac005-cotizacion-2-con-respaldo-390.png).
7. Se restauró `umbral = 9500` y `aviso_enviado_at = null`. El panel volvió a «Normal» ([ac005-admin-panel-2](artifacts/ac005-admin-panel-2-restaurado-1280.png)). El contador quedó en 3: son usos reales.

**Mail por Brevo:** lo manda el servidor de Amplify y no deja registro en la base. Lo confirma `@hemcaceres` en su casilla (asunto «[motoEnvios] Límite gratis de Google Maps alcanzado (Rutas (Routes API))», alrededor de las 09:50 hora de Argentina), junto con el push en sus dispositivos de Administrador.

**Resultado: cumplido.** El 2026-12-22 `@hemcaceres` confirmó que le llegaron los dos: el mail de Brevo y el push de Administrador.

### Estado tras esta ronda

- **Cumplidos:** `R01`, `R02`, `R04` y `R05` (mail y push confirmados por `@hemcaceres`).
- **`R03`:** pendiente; necesita las capturas de Google Cloud sin claves.
- **`REV-F15-O01`:** resuelto. Las capturas anteriores se movieron de `artifacts/f15/` a `specs/F-15/artifacts/` y las nuevas siguen el patrón `ac00N-*-390.png`.
- **`REV-F15-O06`:** resuelto; se actualizó el estado de `T-001`..`T-005` en [tasks.md](tasks.md).
- **`REV-F15-O07` (nueva):** errores del WebSocket de Realtime en el navegador del agente. Confirmar en un navegador real que el Seguimiento no muestra «Sin conexión».

`F-15` sigue **En verificación** hasta que el revisor confirme el cierre (`T-009`).

## Confirmación final del revisor (`T-009`), 2026-12-23

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-20 y 2026-12-23 | Verificación final (`P-06`), cierre de pendientes | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar de forma independiente F-15»), que no implementó ni desplegó `F-15` | Cerró `R03` en el Chrome de `@hemcaceres` (Claude in Chrome, sólo lectura, sin mostrar claves); repitió `R02` y `R05` el 2026-12-20 (con permiso de `@hemcaceres` para `R05`); revisó la evidencia de `R01`, `R04` y `R05` del 2026-12-22 y comprobó en Supabase remoto el Envío de `R01`. Dictamen final: **Aprobado**. Sin cambios de código. |

**Dictamen final: Aprobado.** `REV-F15-R01`..`R05` cerradas sobre el resultado vigente; `AC-001`..`AC-007` satisfechos. Las observaciones abiertas no impiden aceptar. `F-15` pasa a Verificada y cierra `ERR-F02-05`.

### Cierre de pendientes

- **`R01` y `R04` (2026-12-22):** revisadas las capturas y los datos de la ronda del 2026-12-22. En remoto, el Envío `a276bbff…` está `entregado` (`finalizado_en` 11:41:17 UTC), con `origen_place_id` y `ruta_geojson` guardados y `destino_place_id` nulo por el pin arrastrado, como dice la evidencia. **Cerradas.**
- **`R02` (además, 2026-12-20 ≈15:05 UTC):** `@hemcaceres` apagó «Usar Google Maps» y el editor de zonas de Posadas cargó con OpenStreetMap y el mismo polígono (38,80 km² guardados): [ac003-respaldo-osm-editor-zonas.png](artifacts/ac003-respaldo-osm-editor-zonas.png); lo volvió a encender (≈15:08 UTC, comprobado en `config`). Junto con la ronda del 2026-12-22: **cerrada.**
- **`R03` (AC-006), 2026-12-20 ≈15:15 UTC**, consola de Google Cloud, proyecto `motoenvios` (`motoenvios-518218`):
  - APIs de Maps habilitadas: sólo Places API (New), Maps JavaScript API y Routes API: [ac006-apis-habilitadas.jpg](artifacts/ac006-apis-habilitadas.jpg). Las otras 23 de la lista son las que Google activa por defecto en todo proyecto nuevo (ver `O08`).
  - Claves con la clave oculta: `servidor_motoenvios` restringida a 2 APIs y `navegador_motoenvios` por URL de referencia y a 1 API: [ac006-claves-restringidas.jpg](artifacts/ac006-claves-restringidas.jpg). La del navegador sólo admite `https://app.motoenvios.com.ar/*` y Maps JavaScript API: [ac006-clave-navegador-dominio.jpg](artifacts/ac006-clave-navegador-dominio.jpg).
  - Presupuesto `AL_motoenvios`: mensual, US$1, alertas al 50, 90 y 100 %, gasto US$0, sin límite de inversión: [ac006-presupuesto-alerta.jpg](artifacts/ac006-presupuesto-alerta.jpg).
  - Contraste del contador: Google registró en 24 h Places 11, Maps JavaScript 8 y Routes 1; la app, `autocomplete` 9 + `place_details` 2, `maps_js` 7 y `routes` 1 (ver `O09`). **Cerrada.**
- **`R05` (además, 2026-12-20 15:17–15:21 UTC, servicio `maps_js`):** con el umbral en 9, una carga del editor de zonas marcó el aviso (15:18:09 UTC), la `push_admin` quedó `hecha` y llegó el mail «[motoEnvios] Límite gratis de Google Maps alcanzado (Mapas (Maps JavaScript))»: [ac004-limite-mail.png](artifacts/ac004-limite-mail.png). La siguiente carga usó OpenStreetMap ([ac004-limite-mapa-respaldo.jpg](artifacts/ac004-limite-mapa-respaldo.jpg)) y el panel mostró «En respaldo OSM» sólo para Mapas ([ac004-limite-panel-admin.jpg](artifacts/ac004-limite-panel-admin.jpg)). Restaurado `umbral = 9500` y `aviso_enviado_at = null`; volvió Google. Junto con la ronda del 2026-12-22 sobre `routes`: **cerrada.**

### Observaciones que quedan abiertas (no bloquean)

- **`REV-F15-O02`** límite por usuario en `POST /api/google-maps/uso` antes de producción; **`O03`** mes de Google en hora del Pacífico (cubierto por el margen); **`O04`** coordenadas del origen fijo de Comercio; **`O05`** clave de Brevo que vence sin uso a los 90 días; **`O07`** WebSocket de Realtime visto sólo en el navegador del agente.
- **`REV-F15-O08` — APIs por defecto de Google Cloud.** Además de las 3 de Maps hay 23 que Google activa en todo proyecto (BigQuery, Cloud Storage, etc.), sin uso, sin costo y sin clave que las alcance. Se pueden desactivar si se quiere cumplir «sólo las necesarias» al pie de la letra.
- **`REV-F15-O09` — El contador de mapas cuenta un poco menos que Google** (7 contra 8 en 24 h; una carga sin informar). El margen de 500 lo cubre; vigilar si crece el uso.

## Lecciones registradas

- 2026-12-15: Georef se propuso e implementó sin comprobar antes que tuviera numeración en Misiones, y Google se recomendó sin leer antes sus condiciones de uso con otros mapas. Regla acordada con `@hemcaceres`: antes de proponer un proveedor, probar su cobertura en las principales ciudades y leer sus condiciones (mapa, guardado, cupo y tarjeta).
