# F-09 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-09` (despliegue del prototipo en AWS Amplify Hosting con Supabase remoto y servicios externos en sandbox). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-11 | Discovery y especificación (`P-02`) | Leader / Analyst / Architect | Agente de `@hemcaceres` (Claude Code) | Redactó la propuesta de [spec.md](spec.md) (`AC-001`..`AC-012`) y [tasks.md](tasks.md) (`T-001`..`T-011`), y propuso `DEC-16` (AWS Amplify Hosting en lugar de Vercel Hobby) y `DEC-17` (responsables de `F-09`) en [decisions.md](../../docs/decisions.md). Contrato pendiente de aprobación; sin código, despliegue ni publicación. |
| 2026-12-11 | Discovery y especificación (`P-02`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Preparó pros y contras de las tres preguntas abiertas; `@hemcaceres` eligió Brevo (`DEC-04`), `sa-east-1` para Supabase y Amplify, y contraseña de Amplify sólo durante el spike. Se registraron en [spec.md](spec.md) («Preguntas resueltas») y en `DEC-04`. El contrato sigue pendiente de aprobación. |
| 2026-12-11 | Discovery y especificación (`P-02`) | Leader | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` informó que Fernando Chamorro terminó su participación. Se quitó la aprobación de `@joseferchamorro` como requisito del PR #26 y la revisión `P-06` de `DEC-17`/`T-011` pasa a otro agente independiente designado por `@hemcaceres`. |

## Hallazgos de discovery (2026-12-11)

Observados leyendo `main` @ `7742fbb`. No hubo ejecución.

- **Dependencia de Vercel en candados fail-closed:** [integrations/mercadopago/index.ts](../../integrations/mercadopago/index.ts) (línea 59) e [integrations/webpush/index.ts](../../integrations/webpush/index.ts) (línea 35) bloquean `stub` sólo si `VERCEL_ENV === 'production'`. Fuera de Vercel esa variable no existe y el candado no bloquearía. Lo cubre `AC-001`.
- **URL pública:** [lib/despacho/trigger.ts](../../lib/despacho/trigger.ts) y [modules/pagos/actions.ts](../../modules/pagos/actions.ts) caen a `VERCEL_URL` y, en último término, a `http://127.0.0.1:3000`. Lo cubre `AC-002`.
- **Seed no apto para remoto:** [supabase/seed.sql](../../supabase/seed.sql) crea usuarios sintéticos (incluido un admin) con contraseña conocida. No se ejecuta en remoto. Lo cubren `AC-006` y `AC-008`.
- **Soporte de Next.js 16 en Amplify:** dato externo consultado el 2026-12-11 en una búsqueda web. La guía de usuario de AWS Amplify menciona soporte de Next.js 16 vía adaptador (`16.2+` recomendado), y guías de terceros anteriores lo limitan a `15`. Clasificación: **inferido, no comprobado**. Se resuelve con `T-001`.
- **Capa gratuita de Amplify:** las fuentes de terceros consultadas describen una capa gratuita de 12 meses para Amplify Hosting y un plan sin costo para otra variante del producto. Clasificación: **pendiente** de confirmar en la consola de AWS (`DEC-16`).
