# F-12 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-12` (varias ciudades en la app). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md).

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Nueva capacidad (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Registró `F-12` como Propuesta en el [catálogo](../index.md), hizo el discovery del código (configuración única, textos y centro de mapa fijos en Puerto Iguazú) y redactó el borrador de [spec.md](spec.md) y [tasks.md](tasks.md) con seis preguntas abiertas. Propuso `DEC-22`. Coordinó numeración con los hilos de `F-13` (Orders de Mercado Pago: `DEC-23`/`24`, migraciones `0025+`) y `F-14` (detalles menores: migración `0030`). Sin código ni despliegue. |
| 2026-12-14 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` aceptó las recomendaciones de P-1..P-6 («Si a todo», dos veces) y pidió que el número de comprobante identifique la ciudad (en el hilo de `F-14`). Se registraron en «Preguntas resueltas», se completaron `AC-001`..`AC-008` con escenarios y comprobación, y la spec pasó a Especificada, pendiente de aprobación en el PR #51. |
| 2026-12-14 | Aprobación del contrato | Leader | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` aprobó la spec en conversación («hacelo vos, esta OK») y pidió a su agente mergear el PR #51. `F-12` pasa a Aprobada y `DEC-22` a Aprobada. |
| 2026-12-14 | Implementación (`P-05`) | Developer | Agente de `@hemcaceres` (Claude Code) | `T-001`..`T-004` en la rama `claude/project-thread-lnrg1s`: migraciones `0023_ciudades.sql` (tabla `ciudades`, Puerto Iguazú `IGU` creada desde `config`, `ciudad_id` en cotizaciones y envíos, precio por ciudad, ofertas sólo de la ciudad donde está el Motociclista, RPC de Admin con auditoría), `0024_admin_filtro_ciudad.sql` (filtro por ciudad en Resumen y Envíos del panel) y `0031_comprobante_con_ciudad.sql` (`ME-IGU-…`, después de `0030` de `F-14`). Pantallas: panel «Ciudades» (alta pausada con zona inicial y tarifas copiadas, edición de datos, tarifas, franjas y zona, activar/pausar), «Configuración» sólo con reglas generales, mensaje de fuera de zona con la lista de ciudades activas, mapa sin centro fijo y textos sin «Puerto Iguazú». Sin despliegue. |
| 2026-12-14 | Despliegue (`T-006`) | Developer | Agente de `@hemcaceres` (Claude Code) | PR #58 fusionado (`36c65dd`) a pedido de `@hemcaceres`. Migraciones aplicadas en Supabase remoto por MCP: `0023` (en tres partes), `0031` y `0024`; verificado: `IGU` activa con las tarifas de `config`, 0 envíos sin ciudad, `anon` sin EXECUTE en `listar_ciudades_activas`. `@hemcaceres` publicó en Amplify (implementación 8). En la prueba apareció que el buscador de direcciones seguía limitado a 15 km de Iguazú; corregido en PR #60 (`c38c79b`, CI en verde) y publicado (implementación 9). |

## Ejecuciones locales de la implementación (2026-12-14)

Entorno: Supabase local (Docker, CLI 3.4.0) con `supabase db reset` (migraciones `0001`..`0031`), `APP_ENV=local` con stubs de ORS, Mercado Pago y push, datos 100 % sintéticos.

| Comprobación | Resultado | AC |
|---|---|---|
| `npm run typecheck`, `npm run lint`, `npm run build` | En verde | AC-007 |
| Suites de RPC `smoke-day0`, `f02-rpc`, `err-f02-03-ors`, `f03`..`f07`, `f08-admin` y `rls` | 10 de 10 en verde; ajustadas para leer tarifas y zona de la ciudad `IGU` en lugar de `config` | AC-001, AC-007 |
| Suite nueva `tests/f12-ciudades.test.ts` | En verde: Iguazú con el mismo precio que antes; alta de ciudad (código inválido, repetido, fuera de Argentina, zona superpuesta); fuera de zona y Destino en otra ciudad; ofertas por ciudad (incluida la moto que se muda); comprobante `ME-<código>-…`; ciudad pausada con envío en curso que termina; configuración general sin tarifas; filtro por ciudad del panel | AC-001..AC-004, AC-006, AC-008 |
| E2E Playwright `f01`..`f08` | 12 de 12 en verde (`f02` espera el mensaje nuevo de Destino en otra ciudad, `f03` el nombre nuevo del mapa y `f08` edita tarifa y zona en `/admin/ciudades/[id]`) | AC-001, AC-007 |
| E2E nueva `tests/e2e/f12.spec.ts` | En verde, capturas en [artifacts/](artifacts/) | AC-002, AC-003, AC-005, punto 8 |

Capturas:

- [AC-002-admin-ciudades-desktop.png](artifacts/AC-002-admin-ciudades-desktop.png): lista de ciudades y formulario de alta (antes se rechazó el código repetido `IGU` sin códigos técnicos).
- [AC-002-admin-ciudad-nueva-desktop.png](artifacts/AC-002-admin-ciudad-nueva-desktop.png): ciudad de prueba creada, tarifa propia guardada y activada, con su zona.
- [AC-003-origen-fuera-de-zona-mobile.png](artifacts/AC-003-origen-fuera-de-zona-mobile.png): «Todavía no llegamos a tu zona. Hoy estamos en …» con las ciudades activas (390×844).
- [AC-003-destino-otra-ciudad-mobile.png](artifacts/AC-003-destino-otra-ciudad-mobile.png): Destino en otra ciudad rechazado con mensaje claro (390×844).
- [AC-005-cliente-inicio-mobile.png](artifacts/AC-005-cliente-inicio-mobile.png) y [AC-005-motociclista-mobile.png](artifacts/AC-005-motociclista-mobile.png): pantallas sin «Puerto Iguazú» fijo (390×844).
- [punto8-admin-resumen-por-ciudad-desktop.png](artifacts/punto8-admin-resumen-por-ciudad-desktop.png) y [punto8-admin-envios-por-ciudad-desktop.png](artifacts/punto8-admin-envios-por-ciudad-desktop.png): Resumen y Envíos filtrados por ciudad, con el código de ciudad en cada envío.

`grep` de «Puerto Iguazú» fuera de datos y migraciones históricas: sólo queda un comentario de ejemplo en `modules/ciudades/format.ts` (AC-005).

Decisiones de implementación a confirmar en la revisión:

1. **Liquidaciones sin filtro por ciudad.** Las liquidaciones son por persona y por semana, y Motociclistas y Comercios no tienen ciudad fija, así que una liquidación suma todas las ciudades. El filtro por ciudad quedó en Resumen y Envíos; en el Resumen, los contadores de Motociclistas son de todas las ciudades.
2. **`aceptar_envio` no vuelve a comprobar la ciudad.** Las ofertas ya se filtran por la ciudad donde está la moto (`obtener_ofertas_cercanas` y el disparador de `ofertas`); aceptar usa la oferta existente.
3. **La configuración vieja (`config`) conserva sus columnas de tarifa y zona** sin uso, comentadas, para no romper un despliegue a medias; se pueden borrar más adelante.

## Prueba en producción (`T-006`, 2026-12-14, `app.motoenvios.com.ar`)

Hecha por `@hemcaceres` con sus cuentas de Administrador y de cliente; capturas en [artifacts/](artifacts/).

| Comprobación | Resultado | AC |
|---|---|---|
| Amplify implementación 8 en verde | [T-006-prod-amplify-implementacion-8.png](artifacts/T-006-prod-amplify-implementacion-8.png) | — |
| `/admin/ciudades`: Puerto Iguazú · IGU activa, $ 1.200 por km y mínimo $ 2.500 (los mismos valores de antes) | [T-006-prod-admin-ciudades.png](artifacts/T-006-prod-admin-ciudades.png) | AC-001, AC-002 |
| Origen «Eldorado, Misiones» (después del PR #60): «Todavía no llegamos a tu zona. Hoy estamos en Puerto Iguazú (Misiones).» | [T-006-prod-fuera-de-zona.png](artifacts/T-006-prod-fuera-de-zona.png) | AC-003 |
| Comprobante de un envío entregado anterior: `ME-IGU-694091DC` | [T-006-prod-comprobante-me-igu.png](artifacts/T-006-prod-comprobante-me-igu.png) | AC-008 |

Hallazgo corregido durante la prueba: `integrations/ors/client.ts` limitaba la búsqueda de direcciones a un círculo de 15 km alrededor de Puerto Iguazú («Eldorado» devolvía una calle de Iguazú). PR #60: búsqueda en toda la Argentina con foco en el Origen o en la primera ciudad activa, con prueba en `tests/err-f02-03-ors.test.ts`.

No se dio de alta una segunda ciudad real en producción (la decisión de abrir otra ciudad es de `@hemcaceres`); el alta, la activación, las ofertas por ciudad y el filtro del panel están cubiertos por las pruebas locales y la E2E.

## Revisión independiente (`T-007`, `P-06`, 2026-12-14)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Revisión independiente (`P-06`, `DEC-17`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar de forma independiente F-12»), que no implementó `F-12` | Dictamen **Aprobado con observaciones**: pendientes R-01..R-03 y observaciones O-01..O-08, abajo. |

**Material revisado.** Contrato [spec.md](spec.md), [tasks.md](tasks.md) y esta evidencia; diff `3e32f9c..c38c79b` (PR #58 y #60): migraciones `0023`, `0024`, `0031`, pantallas, `modules/ciudades`, `modules/envios`, `integrations/ors`, pruebas `tests/f12-ciudades.test.ts`, `tests/e2e/f12.spec.ts` y suites ajustadas; capturas de `artifacts/` (local y producción); CI `pr-checks` de los PR #58 (`b7d7c88`) y #60 (`3cef263`), en verde. Sin Docker en el entorno del revisor: las suites no se volvieron a correr, se usan los runs de CI.

**Comprobaciones propias en Supabase remoto (sólo lectura, 2026-12-14 ~15:30 UTC):**

- `public.ciudades`: una fila `IGU` activa; tarifas, comisión, recargo, cargo de cancelación y franjas **iguales** a `config`; `ST_Equals` entre su zona y `config.zona_servicio` = verdadero (AC-001).
- `envios` 9 en total, 0 sin ciudad; `cotizaciones` 0 sin ciudad.
- Disparadores presentes: `trg_ofertas_misma_ciudad`, `trg_envios_ciudad`, `trg_cotizaciones_ciudad`, `trg_ciudades_validar_franjas`, `trg_ciudades_actualizado`. RLS activa en `ciudades` con la única política `ciudades_select_activas_o_admin`.
- Permisos: ninguna función nueva ejecutable por `anon`; las internas (`ciudad_activa_de_punto`, `calcular_precio_ciudad`, `motociclista_en_ciudad_del_envio`, `_ciudad_*`, `_ofertas_misma_ciudad`, `_asignar_ciudad_por_origen`, `_admin_error`) tampoco por `authenticated`.
- Cuerpos remotos: `md5(prosrc)` idéntico al repositorio para `cotizar_envio`, `crear_envio`, `obtener_ofertas_cercanas`, `_ofertas_misma_ciudad`, `actualizar_disponibilidad_y_ubicacion` y `obtener_comprobante_envio`; `admin_crear_ciudad`, `admin_obtener_resumen_operativo` y `admin_listar_envios` difieren sólo en comentarios y líneas en blanco quitados al aplicarlos por partes (lógica igual, leída).

**Contra el contrato.**

| AC | Dictamen | Base |
|---|---|---|
| AC-001 | Cumple | `cotizar_envio`/`crear_envio` sólo cambian la fuente de zona y tarifas (diff contra `0013`/`0012`); IGU = `config` en remoto; suites F-02..F-08 y caso nuevo en CI. |
| AC-002 | Cumple | RPC de alta con código `^[A-Z]{3}$`, repetido, centro fuera de Argentina y zona superpuesta; E2E y capturas. |
| AC-003 | Cumple | Mensaje con ciudades activas (local y producción, Eldorado); Destino en otra ciudad rechazado en servidor (`cotizarEnvioCore` y RPC). |
| AC-004 | Cumple | `crear_envio` exige ciudad activa; las ofertas de envíos en curso no dependen de que la ciudad esté activa. |
| AC-005 | Cumple | `grep` propio: «Iguazú» sólo en el comentario de `modules/ciudades/format.ts` y en datos del stub de ORS. Capturas de Admin en escritorio, no 390×844 (menor). |
| AC-006 | Cumple, prueba débil | Ver R-02. |
| AC-007 | Cumple | CI en verde en #58 y #60; la suite F-12 corre en `pr-checks`. |
| AC-008 | Cumple para el Cliente | `ME-IGU-694091DC` en producción y `ME-<código>-` en prueba. El panel no tiene comprobante propio (O-05). |

**Las tres decisiones de implementación que pidió revisar:**

1. **Liquidaciones sin filtro por ciudad.** El razonamiento es correcto (liquidación por persona y semana; Motociclistas y Comercios sin ciudad fija), pero el punto 8 del alcance aprobado nombra «liquidaciones». Es un desvío del contrato que decide `@hemcaceres` → **R-01**.
2. **`aceptar_envio` no vuelve a comprobar la ciudad.** Aceptable, con una corrección del texto: `aceptar_envio` no exige una oferta (desde `F-03` acepta cualquier envío `buscando` dentro del radio con ubicación fresca). El efecto real es acotado: el id del envío sólo se conoce por una oferta recibida estando en la ciudad, y el radio se sigue validando; sólo una moto que cruzó a una ciudad vecina dentro del radio podría aceptar → **O-01**.
3. **Columnas viejas de `config` sin uso.** Aceptable: no destructivo, comentadas en la base y el panel ya no las muestra. Borrarlas más adelante en una migración aparte.

**Pendientes antes de Verificada:**

- **R-01** — `@hemcaceres` acepta que las liquidaciones no se filtren por ciudad (y se aclara el punto 8 de la spec, sin reabrir el contrato) o pide el filtro.
- **R-02** — AC-006: la prueba usa Puerto Iguazú y una ciudad de prueba en Posadas (unos 230 km); con radio máximo de unos 5 km (2 km + 1 km cada 3 minutos durante 10 minutos), el radio por sí solo ya separa las ofertas, así que el disparador `trg_ofertas_misma_ciudad` nunca es el que decide. Agregar en `tests/f12-ciudades.test.ts` un caso con dos ciudades **vecinas** y una moto dentro del radio de ambos Orígenes, que reciba sólo la de su ciudad. La lógica, leída, es correcta.
- **R-03** — Las capturas de producción `T-006-prod-fuera-de-zona.png` y `T-006-prod-admin-ciudades.png` (PR #61) muestran la barra de marcadores personal del navegador. Recortarlas antes de fusionar el PR #61.

**Observaciones (no bloquean):**

- **O-01** — Opcional: sumar `motociclista_en_ciudad_del_envio` en `aceptar_envio` (migración chica) para cerrar el caso de la decisión 2.
- **O-02** — El historial remoto de migraciones no coincide con el repositorio: `0023` figura como `0023_ciudades_parte_1..3`, y `0023`, `0024`, `0030` y `0031` con versiones de fecha. `docs/despliegue.md` pide que coincidan; un `supabase db push` intentaría volver a aplicarlas. Registrar las versiones del repositorio (cambio en producción: lo decide `@hemcaceres`).
- **O-03** — `cliente-pedido-flow.tsx`: el aviso «Destino en otra ciudad» se calcula al validar el Destino; si después se cambia el Origen queda desactualizado. El servidor lo rechaza igual; es sólo de pantalla.
- **O-04** — La auditoría de `admin_actualizar_ciudad` registra tarifas pero no nombre, centro, zoom ni franjas.
- **O-05** — AC-008 menciona el comprobante «del Admin», que no existe en el panel (la spec suponía una versión de Admin en `0022`). Aclarar el AC o dejarlo como no aplicable.
- **O-06** — `_ciudades_tocar_actualizado` y `_admin_error` sin `search_path` fijo (advisor de Supabase; mismo caso que la O-04 de `F-09`).
- **O-07** — `docs/despliegue.md` no explica cómo abrir una ciudad (alta en el panel, zona, activar y editar `landing/zonas.json`). Útil antes de abrir la segunda.
- **O-08** — Fuera de `F-12`: la captura de Amplify muestra la implementación 8 como «Compilación automática», y en `F-09` se acordó desactivar la compilación automática de `main`. Conviene confirmarlo en Amplify.

Cierre: cuando R-01..R-03 estén resueltos, el revisor confirma su cierre (sin revisión completa nueva) y el Leader pasa `F-12` a Verificada en el catálogo.

## Correcciones de la revisión independiente (`P-07`, 2026-12-14)

- **R-02** — `tests/f12-ciudades.test.ts` caso 9: dos ciudades activas contiguas (cuadrados de ±0,02° que comparten un borde) y un Motociclista dentro del radio inicial de los dos orígenes; recibe sólo la oferta de su ciudad y no se crea fila en `ofertas` para la vecina. Comprobado que el caso falla con `trg_ofertas_misma_ciudad` deshabilitado y pasa con el disparador activo.
- **R-03** — Recortada la barra de marcadores del navegador en `T-006-prod-admin-ciudades.png` y `T-006-prod-fuera-de-zona.png`.

## Comprobación del cierre de R-02 y R-03 (`P-06`, 2026-12-14)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Revisión independiente (`P-06`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar de forma independiente F-12») | Revisó el commit `06120a6` del PR #61. **R-02 cerrado:** el caso 9 de `tests/f12-ciudades.test.ts` crea dos ciudades activas contiguas en Santa Fe (cuadrados de ±0,02° que comparten un borde, a lo largo de la longitud −59,98), ubica la moto dentro de la ciudad A a unos 190 m del Origen A y 380 m del Origen B (radio inicial de 2.000 m, comprobado en la propia prueba), y exige la oferta de A, ninguna de B y 0 filas en `ofertas` para B. Ahora decide el disparador y no el radio. La comprobación con el disparador deshabilitado la informó el implementador y no se repitió aquí (no hay Docker). El resultado de la suite queda en el CI del PR #61. **R-03 cerrado:** las dos capturas ya no muestran la barra de marcadores ni la barra de direcciones. Sigue pendiente **R-01** (decisión de `@hemcaceres` sobre las liquidaciones). |

## Cierre de R-01 y dictamen final (`P-06`, 2026-12-14)

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Revisión independiente (`P-06`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, hilo «Revisar de forma independiente F-12») | **R-01 cerrado:** `@hemcaceres` eligió «Sí, aceptarlo así» en la tarjeta de decisión del hilo de revisión (2026-12-14, 19:34 UTC). Las liquidaciones no se filtran por ciudad, y el punto 8 del alcance de [spec.md](spec.md) se aclaró en ese sentido, sin reabrir el contrato ni cambiar el código. Con R-01..R-03 cerrados, el **dictamen final es «Aprobado»**. Las observaciones O-01..O-08 quedan registradas y ninguna bloquea. El Leader puede pasar `F-12` a Verificada en el catálogo. |
