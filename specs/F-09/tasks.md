# F-09 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Spike en Amplify: el `main` vigente se construye y sirve SSR (Next.js `16.x`, `proxy.ts`) con variables de runtime visibles en servidor, sin secretos ni datos reales. Si falla, se detiene `F-09` y se reabre `DEC-16`. | AC-004 (riesgo) | Log del build, captura de la página pública y de la redirección de `proxy.ts`, observación de una variable de servidor leída en SSR, en `evidence.md`. | Pendiente |
| T-002 | `APP_ENV` reemplaza `VERCEL_ENV` en los candados de Mercado Pago y Web Push (fail-closed con `NODE_ENV=production`); `APP_BASE_URL` reemplaza `VERCEL_URL`/`NEXT_PUBLIC_SITE_URL`, obligatoria y `https` en `production`. Se actualizan `.env.example`, `docs/project.md` y el CI. | AC-001, AC-002 | `tests/f09-config.test.ts` (matriz completa) y `grep` sin `VERCEL_` en código; salidas en `evidence.md`. | Pendiente |
| T-003 | `amplify.yml` con `npm ci`, `npm run build` y allowlist explícita de variables de servidor volcadas a `.env.production`, sin imprimir valores. | AC-004, AC-005 | Build de Amplify exitoso; `tests/f09-bundle-secrets.ts` con centinelas sintéticos sin coincidencias en `.next/static/`; revisión del log. | Pendiente |
| T-004 | Regresión: CI `pr-checks` en verde con los cambios de T-002/T-003. | AC-003 | Enlace al run de CI sobre el sha del PR de implementación. | Pendiente |
| T-005 | Supabase remoto: proyecto creado en `sa-east-1`, `link` + `db push` de `0001..0022` sin seed, extensiones y jobs presentes, bucket privado, Auth (`Site URL`, `Redirect URLs`, SMTP de Brevo, `DEC-04`). | AC-006, AC-008 | `migration list` y consultas de sólo lectura transcritas sin datos personales. | Pendiente |
| T-006 | Cargar `private.despacho_config` y comprobar el despacho remoto `pg_cron` → `pg_net` → Amplify, incluido el `401` con secreto inválido. | AC-007 | Consultas en `net._http_response` y `tareas_salientes`, más `curl` con secreto inválido, en `evidence.md`. | Pendiente |
| T-007 | Procedimiento de bootstrap del primer Administrador remoto (SQL manual documentado) y comprobación de que no hay escalada vía API. | AC-008 | Capturas `ac008-*.png` (390×844, emails enmascarados) y código de error de la escalada rechazada. | Pendiente |
| T-008 | Servicios externos live en sandbox: ORS, Mercado Pago (credenciales de prueba + webhook registrado) y VAPID. | AC-009, AC-010, AC-011 | Capturas `ac009-*`, `ac010-*` y `ac011-*`, registros de `pagos`/`tareas_salientes` sin datos sensibles y `curl` con firma inválida (`401`). | Pendiente |
| T-009 | Despliegue de aceptación del sha aprobado, disparado a mano por `@hemcaceres` con confirmación explícita, y aceptación funcional en teléfono real. | AC-004, AC-008..AC-011 | Capturas `ac004-*.png` y las de T-007/T-008 sobre ese despliegue, con el sha desplegado registrado. | Pendiente |
| T-010 | `docs/despliegue.md` (pasos, tabla de variables por destino sin valores, bootstrap, despacho, webhook, humo, rollback, límites y costos observados) y `docs/project.md` alineado con `DEC-16`. | AC-012 | Revisión de la guía por el revisor independiente en `P-06`. | Pendiente |
| T-011 | Revisión independiente `P-06` por otro agente que no haya implementado los cambios, designado por `@hemcaceres` (`DEC-17`) sobre contrato, diff, pruebas, guía y evidencia; correcciones `P-07` y confirmación del resultado vigente. | AC-001..AC-012 | Dictamen y hallazgos registrados en `evidence.md` y en el PR. | Pendiente |

Dependencias: T-001 condiciona T-003 y T-009. T-005 y T-002 condicionan T-006. T-005 condiciona T-007 y T-008.
