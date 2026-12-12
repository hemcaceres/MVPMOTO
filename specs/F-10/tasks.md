# F-10 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md).

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Nombre visible reemplazado en código, PWA, push, preferencia de Mercado Pago, plantillas de email y textos alternativos, con una constante única de marca. Pruebas ajustadas al nombre nuevo sin relajar lo que comprueban. | AC-001, AC-002, AC-004 | `grep` con la lista de excluidos (cero coincidencias), prueba técnica del manifest y del título del ítem, en `evidence.md`. | Pendiente |
| T-002 | Redirección `308` de la dirección vieja hacia `APP_BASE_URL` en `proxy.ts`, sin tocar `/api/*` ni `local`. | AC-006 | Prueba técnica de la regla (host igual, distinto, `local`, `/api`). | Pendiente |
| T-003 | Documentación viva con el nombre nuevo (README, `docs/project.md`, título de `docs/decisions.md`, `DESIGN.md`, título del catálogo) y sección «Dominio propio» en `docs/despliegue.md`. | AC-009 | Revisión de la guía en `P-06`. | Pendiente |
| T-004 | Regresión: CI `pr-checks` en verde. | AC-008 | Enlace al run sobre el sha del PR de implementación. | Pendiente |
| T-005 | DNS: delegación de `motoenvios.com.ar` desde NIC Argentina a Cloudflare Free (`DEC-20`) y dominio `app.motoenvios.com.ar` agregado y verificado en Amplify. Lo hace en las consolas quien tenga las cuentas, guiado paso a paso. | AC-005 | `dig` de los servidores de nombres y del `CNAME`, estado del dominio en Amplify y `curl -I` con certificado válido. | Pendiente |
| T-006 | Email: asunto y plantillas nuevas pegadas en Supabase, nombre de remitente nuevo, dominio autenticado en Brevo con remitente `@motoenvios.com.ar` y reenvío de `soporte@motoenvios.com.ar` con Cloudflare Email Routing (un solo SPF). | AC-003 | Email recibido con captura enmascarada y `Authentication-Results` con SPF y DKIM en `pass`. | Pendiente |
| T-007 | Cambio de URLs en el orden de la spec: `Redirect URLs`, `APP_BASE_URL` + `VAPID_SUBJECT` y redeploy manual confirmado por `@hemcaceres`, webhook de Mercado Pago, `despacho_config`, `Site URL`. | AC-003, AC-004, AC-006, AC-007 | Ingreso OTP, pago sandbox con webhook, humo de despacho y `curl` contra ambas direcciones, en `evidence.md`. | Pendiente |
| T-008 | Aceptación en teléfono real sobre `app.motoenvios.com.ar`: recorrido de pantallas, instalación de la PWA y notificación push. Luego se quita la URL vieja de `Redirect URLs`. | AC-001, AC-002, AC-004, AC-005 | Capturas `ac001-*`, `ac002-*`, `ac004-*` y `ac005-*` (390×844) en `artifacts/`. | Pendiente |
| T-009 | Revisión independiente `P-06` por otro agente que no haya implementado, correcciones `P-07` y confirmación del resultado vigente. | AC-001..AC-009 | Dictamen y hallazgos en `evidence.md` y en el PR. | Pendiente |

Dependencias: `F-09` Verificada condiciona T-005 en adelante. T-001 y T-002 condicionan T-004. T-005 condiciona T-006 (dominio en Brevo) y T-007. T-007 condiciona T-008.
