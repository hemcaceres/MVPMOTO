# F-15 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-15`. El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-15 | Discovery | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Tras fallar Georef (`ERR-F02-05`, `DEC-24` Revertida), probó 14 direcciones con número en 10 ciudades en OpenStreetMap (Nominatim), Google Maps, HERE WeGo, TomTom Planner y el playground de Mapbox, desde el Chrome de `@hemcaceres`. Leyó las condiciones de TomTom (portal, 1/12/2026: uso gratis sólo para evaluación, cláusula 2.2; prohíbe guardar resultados, 11.4), la base de conocimiento de HERE (guardado de 30 días, permanente con agregado pago) y las políticas y precios de Google (guardado de coordenadas por 30 días, `place_id` sin límite, uso con mapa de Google, cupos de 10.000 por servicio, topes diarios por cuota). Tabla en [spec.md](spec.md). |
| 2026-12-15 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` eligió Google para el piloto. Redactó [spec.md](spec.md) (`AC-001`..`AC-006`, 4 preguntas abiertas) y [tasks.md](tasks.md) (`T-001`..`T-008`); `DEC-25` Propuesta. Sin código, migración ni despliegue. |
| 2026-12-15 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Con las respuestas de `@hemcaceres` a las 4 preguntas: sin tope diario y con contador mensual propio (cambio automático al respaldo a 9.500 y aviso por mail y push); «todo Google», que suma el editor de zonas y las rutas (Compute Routes Essentials, 10.000 gratis por mes según la lista de precios oficial consultada ese día); borrado a 30 días con prueba automática; respaldo OpenStreetMap. Spec y tareas actualizadas (`AC-001`..`AC-007`, `T-001`..`T-009`), sin preguntas abiertas. |

## Lecciones registradas

- 2026-12-15: Georef se propuso e implementó sin comprobar antes que tuviera numeración en Misiones, y Google se recomendó sin leer antes sus condiciones de uso con otros mapas. Regla acordada con `@hemcaceres`: antes de proponer un proveedor, probar su cobertura en las principales ciudades y leer sus condiciones (mapa, guardado, cupo y tarjeta).
