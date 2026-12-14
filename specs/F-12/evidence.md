# F-12 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-12` (varias ciudades en la app). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md).

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-14 | Nueva capacidad (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Registró `F-12` como Propuesta en el [catálogo](../index.md), hizo el discovery del código (configuración única, textos y centro de mapa fijos en Puerto Iguazú) y redactó el borrador de [spec.md](spec.md) y [tasks.md](tasks.md) con seis preguntas abiertas. Propuso `DEC-22`. Coordinó numeración con los hilos de `F-13` (Orders de Mercado Pago: `DEC-23`/`24`, migraciones `0025+`) y `F-14` (detalles menores: migración `0030`). Sin código ni despliegue. |
| 2026-12-14 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` aceptó las recomendaciones de P-1..P-6 («Si a todo», dos veces) y pidió que el número de comprobante identifique la ciudad (en el hilo de `F-14`). Se registraron en «Preguntas resueltas», se completaron `AC-001`..`AC-008` con escenarios y comprobación, y la spec pasó a Especificada, pendiente de aprobación en el PR #51. |
| 2026-12-14 | Aprobación del contrato | Leader | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` aprobó la spec en conversación («hacelo vos, esta OK») y pidió a su agente mergear el PR #51. `F-12` pasa a Aprobada y `DEC-22` a Aprobada. |
| 2026-12-14 | Implementación (`P-05`) | Developer | Agente de `@hemcaceres` (Claude Code) | `T-001`..`T-004` en la rama `claude/project-thread-lnrg1s`: migraciones `0023_ciudades.sql` (tabla `ciudades`, Puerto Iguazú `IGU` creada desde `config`, `ciudad_id` en cotizaciones y envíos, precio por ciudad, ofertas sólo de la ciudad donde está el Motociclista, RPC de Admin con auditoría), `0024_admin_filtro_ciudad.sql` (filtro por ciudad en Resumen y Envíos del panel) y `0031_comprobante_con_ciudad.sql` (`ME-IGU-…`, después de `0030` de `F-14`). Pantallas: panel «Ciudades» (alta pausada con zona inicial y tarifas copiadas, edición de datos, tarifas, franjas y zona, activar/pausar), «Configuración» sólo con reglas generales, mensaje de fuera de zona con la lista de ciudades activas, mapa sin centro fijo y textos sin «Puerto Iguazú». Sin despliegue. |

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
