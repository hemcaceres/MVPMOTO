# F-09 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-09` (despliegue del prototipo en AWS Amplify Hosting con Supabase remoto y servicios externos en sandbox). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-11 | Discovery y especificación (`P-02`) | Leader / Analyst / Architect | Agente de `@hemcaceres` (Claude Code) | Redactó la propuesta de [spec.md](spec.md) (`AC-001`..`AC-012`) y [tasks.md](tasks.md) (`T-001`..`T-011`), y propuso `DEC-16` (AWS Amplify Hosting en lugar de Vercel Hobby) y `DEC-17` (responsables de `F-09`) en [decisions.md](../../docs/decisions.md). Contrato pendiente de aprobación; sin código, despliegue ni publicación. |
| 2026-12-11 | Discovery y especificación (`P-02`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Preparó pros y contras de las tres preguntas abiertas; `@hemcaceres` eligió Brevo (`DEC-04`), `sa-east-1` para Supabase y Amplify, y contraseña de Amplify sólo durante el spike. Se registraron en [spec.md](spec.md) («Preguntas resueltas») y en `DEC-04`. El contrato sigue pendiente de aprobación. |
| 2026-12-11 | Discovery y especificación (`P-02`) | Leader | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` informó que Fernando Chamorro terminó su participación. Se quitó la aprobación de `@joseferchamorro` como requisito del PR #26 y la revisión `P-06` de `DEC-17`/`T-011` pasa a otro agente independiente designado por `@hemcaceres`. |
| 2026-12-11 | Implementación (`P-03`) | Leader / Developer | Agente de `@hemcaceres` (Claude Code) | Confirmó la aprobación del contrato (PR #26 mergeado por `@hemcaceres`, `196b13a`). Implementó `T-002` (`lib/config/app-env.ts`, candados de Mercado Pago y Web Push, URL de despacho y de pago, `.env.example`, `docs/project.md`, CI con `APP_ENV=local`) y `T-003` (`amplify.yml`, `tests/f09-bundle-secrets.ts`). Redactó la sección del spike de [docs/despliegue.md](../../docs/despliegue.md). Autocontrol, no revisión independiente. Sin despliegue: el entorno del agente no tiene credenciales válidas de AWS (`sts get-caller-identity` → `InvalidClientTokenId`). |

## Hallazgos de discovery (2026-12-11)

Observados leyendo `main` @ `7742fbb`. No hubo ejecución.

- **Dependencia de Vercel en candados fail-closed:** [integrations/mercadopago/index.ts](../../integrations/mercadopago/index.ts) (línea 59) e [integrations/webpush/index.ts](../../integrations/webpush/index.ts) (línea 35) bloquean `stub` sólo si `VERCEL_ENV === 'production'`. Fuera de Vercel esa variable no existe y el candado no bloquearía. Lo cubre `AC-001`.
- **URL pública:** [lib/despacho/trigger.ts](../../lib/despacho/trigger.ts) y [modules/pagos/actions.ts](../../modules/pagos/actions.ts) caen a `VERCEL_URL` y, en último término, a `http://127.0.0.1:3000`. Lo cubre `AC-002`.
- **Seed no apto para remoto:** [supabase/seed.sql](../../supabase/seed.sql) crea usuarios sintéticos (incluido un admin) con contraseña conocida. No se ejecuta en remoto. Lo cubren `AC-006` y `AC-008`.
- **Soporte de Next.js 16 en Amplify:** dato externo consultado el 2026-12-11 en una búsqueda web. La guía de usuario de AWS Amplify menciona soporte de Next.js 16 vía adaptador (`16.2+` recomendado), y guías de terceros anteriores lo limitan a `15`. Clasificación: **inferido, no comprobado**. Se resuelve con `T-001`.
- **Capa gratuita de Amplify:** las fuentes de terceros consultadas describen una capa gratuita de 12 meses para Amplify Hosting y un plan sin costo para otra variante del producto. Clasificación: **pendiente** de confirmar en la consola de AWS (`DEC-16`).

## Implementación `T-002` / `T-003` (2026-12-11)

Rama `claude/project-thread-2uon74` sobre `main` @ `196b13a`. Comandos ejecutados en el entorno del agente (Node 22, sin Supabase). Autocontrol del implementador.

- **AC-001 / AC-002 — `npx tsx tests/f09-config.test.ts`:** `F-09 config: 22 casos OK`. Matriz `APP_ENV` (`production`, ausente, `local`, `preview`, inválido) × `NODE_ENV` (`production`, `development`, ausente) con `*_MODE=stub` y `*_ALLOW_STUB=true` sobre Mercado Pago y Web Push, con variables de Vercel presentes para mostrar que ya no influyen. Casos de `APP_BASE_URL`: obligatoria fuera de `local`, `https` en `production`, sin esquema rechazada, `https://ejemplo.amplifyapp.com` → `…/api/tareas/despachar` y `…/api/mercadopago`, `local` sin variables → `http://127.0.0.1:3000`, precedencia de `DISPATCH_INTERNAL_URL`.
- **AC-001 — búsqueda de `VERCEL_`:** `grep -rn "VERCEL_" app lib modules integrations proxy.ts next.config.* .env.example amplify.yml .github` → 0 resultados. Las únicas apariciones restantes fuera de `.md` están en `tests/f09-config.test.ts`, que las define a propósito como control negativo (demostrar que no alteran el resultado).
- **Suites existentes adaptadas:** `tests/f05-rpc.test.ts` y `tests/f06-outbox.test.ts` usan `APP_ENV=production` en lugar de `VERCEL_ENV` en sus casos de candado. Se ejecutan en CI con Supabase local (`T-004`).
- **AC-005 — `npx tsx tests/f09-bundle-secrets.ts`:** build de producción con centinelas sintéticos para `SUPABASE_SERVICE_ROLE_KEY`, `DISPATCH_SECRET`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `VAPID_PRIVATE_KEY` y `ORS_API_KEY`. Resultado: 35 archivos revisados en `.next/static/`, 0 coincidencias. Control positivo: el valor sintético de `NEXT_PUBLIC_VAPID_PUBLIC_KEY` sí aparece en el bundle, lo que demuestra que la búsqueda detecta valores incrustados. Pendiente: revisión del log real de Amplify (`T-003`).
- **Técnicas:** `npm run typecheck` y `npm run lint` sin errores.
- **`amplify.yml`:** vuelca a `.env.production` sólo la allowlist de la spec e imprime únicamente los nombres presentes, nunca valores. `*_ALLOW_STUB` queda fuera. No comprobado en Amplify todavía (`T-001`/`T-003`).
- **Límites:** no se ejecutó la regresión con Supabase local en este entorno; la cubre la CI del PR (`AC-003`, `T-004`). Sin despliegue ni acceso a AWS.

### `T-004` / `AC-003` — CI del PR #28 (2026-12-11)

- Run [48801803235](https://github.com/hemcaceres/MVPMOTO/actions/runs/48801803235) sobre `de366d3`: «Tipos, lint y build» (incluye `f09-config` y `f09-bundle-secrets`) → `success`; «Supabase local, RPC/RLS y E2E» (`smoke-day0`, `f02..f08`, `test:rls`, `test:e2e` con `APP_ENV=local`) → `success`.

### Spike `T-001` en curso (2026-12-11)

- `@hemcaceres` entró a la consola de AWS. Al abrir Amplify en `sa-east-1`, la consola mostró «La región América del Sur (São Paulo) no está disponible»: la cuenta está en el plan gratuito, asignado a `us-east-2`, y otras regiones exigen activar el plan pago.
- Decisión de `@hemcaceres` (2026-12-11, tarjeta de decisión en el hilo del proyecto): mantener el plan gratuito y usar `us-east-2` (Ohio) para Amplify y Supabase. Se actualizaron [spec.md](spec.md) («Preguntas resueltas», punto 2), [tasks.md](tasks.md), el catálogo y [docs/despliegue.md](../../docs/despliegue.md).

### Spike `T-001` — resultado (2026-12-11)

Ejecutado por `@hemcaceres` en la consola de AWS, guiado paso a paso por su agente (Claude Code), que registra los resultados a partir de las capturas. El agente no tiene acceso de red al dominio de Amplify, así que no hay observación directa propia.

- **App:** Amplify Hosting, región `us-east-2`, app `MVPMOTO`, rama `main` (`196b13a` + build spec de [amplify.yml](../../amplify.yml) pegado en la consola, porque `main` todavía no lo contiene), Node.js 22 por *Live package updates*, protección por contraseña activa desde la creación, variables sintéticas de la guía (`APP_ENV=local`, `*_MODE=stub`, `DISPATCH_SECRET` inventado para el spike). Dominio `https://main.d3eetjkveshnd5.amplifyapp.com`.
- **Build:** «Implementación realizada» sin error ([captura](artifacts/t001-amplify-implementacion-realizada.png)). Next.js `16.x` con `proxy.ts` compila y se sirve en Amplify: se cierra el riesgo «no comprobado» de `DEC-16`.
- **SSR y `proxy.ts`:** `/` sin sesión redirige a `/ingresar` ([captura](artifacts/t001-inicio-redirige-ingresar.png)); `/admin` sin sesión redirige a `/ingresar` ([captura](artifacts/t001-admin-redirige-ingresar.png)).
- **Variable de servidor en runtime:** `POST /api/health/dispatch` sin secreto desde la consola del navegador → `401` con cuerpo `{"ok":false,"error":{"code":"UNAUTHORIZED","message":"Secreto de despacho inválido."}}` ([captura](artifacts/t001-dispatch-401-variable-servidor.png)). La ruta responde `500 CONFIG_ERROR` si `DISPATCH_SECRET` no está en el runtime, así que el `401` demuestra que la allowlist de `amplify.yml` llevó la variable al servidor.
- **Observaciones:** con la protección por contraseña, el navegador recibe `401` al pedir `manifest.webmanifest` (lo pide sin credenciales); desaparece al quitar la protección antes de la aceptación. Chrome bloquea pegar en DevTools hasta tipear `allow pasting`.
- **Límites:** capturas en escritorio, no en 390×844; sin sesión válida ni datos (no hay Supabase remoto todavía). Esas condiciones de `AC-004` se comprueban en `T-009`. No se probó el `200` con el secreto correcto. La compilación automática quedó activa al crear la app; hay que desactivarla (spec, `DEC-17`).
- **Conclusión:** spike `T-001` aprobado; `DEC-16` se mantiene. Siguiente: desactivar la compilación automática y pasar a Supabase remoto (`T-005`).
- **Compilación automática:** desactivada por `@hemcaceres` en la rama `main` el 2026-12-11 ([captura](artifacts/t001-compilacion-automatica-desactivada.png)). Detección y desconexión automática de ramas también desactivadas. Desde ahora cada despliegue lo dispara `@hemcaceres` a mano (`DEC-17`).

### `T-005` — Supabase remoto: proyecto y migraciones (2026-12-11)

- **Proyecto:** `mvpmoto` (ref `xjeuzcxmiehfipkewmnu`), región `us-east-2`, organización del equipo en plan Free. Lo creó el agente con el conector de Supabase tras la confirmación de `@hemcaceres` (tarjeta de decisión, 2026-12-11). Estado `ACTIVE_HEALTHY`.
- **Migraciones:** el entorno del agente no llega por red a `*.supabase.co` ni a `api.supabase.com`, y el conector no admite ~430 KB de SQL por llamada, así que no se usó `supabase link` + `db push`. Desviación de procedimiento: el agente concatenó `supabase/migrations/0001..0022` (sin `seed.sql`) en un único script dentro de `begin; … commit;` y `@hemcaceres` lo ejecutó en el SQL Editor → `Success. No rows returned` ([captura](artifacts/t005-sql-editor-migraciones-success.png)). Luego el agente registró las 22 versiones en `supabase_migrations.schema_migrations` (mismo formato que usa la CLI) para que el historial remoto coincida con el repositorio.
- **AC-006 (consultas de sólo lectura con el conector):**
  - Historial remoto: `0001`..`0022`, 22 versiones con los mismos nombres que `supabase/migrations/`.
  - Extensiones: `btree_gist 1.7`, `pg_cron 1.6.4`, `pg_net 0.20.4`, `postgis 3.3.7`.
  - `cron.job`: 1 job `generar_ofertas_cada_minuto` (`* * * * *`, activo) con `select public.expirar_envios(); select public.generar_ofertas(null); select public.disparar_despachador_outbox();`. **Hallazgo sobre la spec:** las migraciones `0007`, `0012` y `0018` reprograman el mismo job por nombre, agregando un paso cada vez; no son 3 jobs distintos. El resultado contiene los tres pasos, que es lo que AC-006 busca comprobar.
  - `auth.users`: 0 filas; 0 con `@motomandado.test` (no se ejecutó el seed).
  - `storage.buckets`: `dni-documentos` con `public = false`.
  - `public`: 18 tablas y 83 funciones. `private.despacho_config`: 0 filas (se carga en `T-006`).
- **Auth (configurada por `@hemcaceres` en el panel, guiado por el agente; capturas revisadas):**
  - SMTP propio: Brevo (`DEC-04`), `smtp-relay.brevo.com:587`, remitente `motoMandado`. Clave SMTP propia `supabase-mvpmoto` creada en Brevo; nunca pasó por el chat ni el repositorio. No se guarda la captura del formulario SMTP porque muestra direcciones personales (`DEC-07`).
  - `Site URL` = `https://main.d3eetjkveshnd5.amplifyapp.com`; `Redirect URLs` = `https://main.d3eetjkveshnd5.amplifyapp.com/**` ([captura](artifacts/t005-auth-url-configuration.png)). Se cambian si cambia el dominio.
  - Plantillas `Confirm signup` y `Magic Link` con asunto `Tu código de ingreso a motoMandado` y cuerpo con `{{ .Token }}`, copiadas de `supabase/templates/` ([confirm](artifacts/t005-plantilla-confirm-signup.png), [magic link](artifacts/t005-plantilla-magic-link.png)).
  - Proveedor Email activo, OTP por email activo, `Email OTP Length` = 6, `Email OTP Expiration` = 3600 s, igual que `supabase/config.jsonc`.
- **App conectada a este proyecto (2026-12-11):** `@hemcaceres` cambió en Amplify `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (valores públicos), agregó `SUPABASE_SERVICE_ROLE_KEY` (clave `sb_secret_…` copiada de panel a panel, nunca en el chat) y `APP_BASE_URL=https://main.d3eetjkveshnd5.amplifyapp.com`, y relanzó el deploy a mano. `APP_ENV` sigue en `local` y los `*_MODE` en `stub` hasta `T-008`, porque `production` bloquea los stubs.
- **OTP real (adelanto de `AC-008`, en escritorio):** `@hemcaceres` pidió el código con un email del equipo, le llegó por Brevo, lo ingresó y la app lo llevó a `/elegir-rol` ([captura con email tapado](artifacts/t005-otp-real-elegir-rol.png)). Consulta posterior con el conector: `auth.users` = 1, `public.perfiles` = 0 (todavía no eligió rol). Falta repetirlo en teléfono 390×844 en `T-009`.

### `T-007` — Primer Administrador remoto (2026-12-11)

- **Bootstrap:** `@hemcaceres` ejecutó en el SQL Editor el procedimiento de [docs/despliegue.md](../../docs/despliegue.md#primer-administrador-remoto-dec-11-t-007) para su cuenta del equipo, sin haber elegido rol antes. Consulta con el conector: `public.perfiles` = 1 fila con `rol = 'admin'`.
- **Acceso:** tras recargar, `/admin` muestra *Resumen operativo* con *Sesión: Administrador* ([captura en escritorio](artifacts/t007-admin-resumen-escritorio.png)). Falta la captura 390×844 en teléfono (`T-009`).
- **Escalada rechazada (comprobación en la base):** el agente ejecutó con el conector un bloque que crea un usuario y perfil `particular` de prueba, toma el rol `authenticated` con `request.jwt.claims.sub` de ese usuario (lo mismo que hace PostgREST con su sesión) e intenta `update public.perfiles set rol = 'admin'`. Resultado: `RECHAZADO sqlstate=42501 msg=No tenés permiso para modificar el rol.`; el rol quedó `particular`. Todo el bloque se revirtió al final (`auth.users` = 1 y `perfiles` = 1 después). Falta repetirlo vía API con una segunda cuenta real en `T-009`.

### `T-008` — Servicios externos (en curso, 2026-12-11)

- **OpenRouteService:** HeiGIT dejó obsoleto `api.openrouteservice.org` a favor de `api.heigit.org` (misma clave y cuota; [anuncio](https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912)). `integrations/ors/client.ts` pasa a `https://api.heigit.org/openrouteservice/v2` (directions) y `https://api.heigit.org/pelias/v1` (autocompletado). `tests/err-f02-03-ors.test.ts` OK; typecheck y lint sin errores. Cuenta del equipo creada en el portal de HeiGIT por `@hemcaceres`.
- **Credenciales cargadas en Amplify por `@hemcaceres` (valores nunca en chat ni repo):** `ORS_API_KEY` + `ORS_MODE=live`; VAPID generadas en su navegador con WebCrypto (P-256; CloudShell no disponible por verificación de cuenta AWS nueva), el agente comprobó que `web-push` acepta claves generadas así; `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` + `WEBPUSH_MODE=live`; Mercado Pago: app `motoMandado` (Checkout Pro, API de Preferences, que MP marca como «será descontinuada pronto»: deuda para una feature futura de migración a Orders), `MP_ACCESS_TOKEN` de **Prueba** + `MP_MODE=live`, webhook (evento Pagos) a `APP_BASE_URL/api/mercadopago` y `MP_WEBHOOK_SECRET`.
- **PR #28 mergeado** por `@hemcaceres` (2026-12-11, `317baab`); `APP_ENV=production`; implementación 3 de `main` en verde.
- **ORS real:** con una cuenta cliente de prueba, cotización Obispo Angelelli → Apart Hotel Cataratas: sugerencias de direcciones, ruta real de 1,1 km dibujada en el mapa y precio $ 2.500 ([captura](artifacts/t008-ors-cotizacion-real.png), en escritorio).
- **Contraseña de Amplify quitada** por `@hemcaceres` (Control de acceso: `main` «Se puede ver públicamente»), según su decisión de abrir el sitio al terminar el spike. La URL no se difunde.
- **Pago Mercado Pago sandbox (adelanto de `AC-010`, escritorio, ventana de incógnito):** comprador de prueba de MP (cuenta de prueba «Comprador», Argentina) y tarjeta de prueba pública con titular `APRO`. Al volver, el envío pasa a `buscando` ([captura con teléfono y PIN tapados](artifacts/t008-mp-sandbox-pago-aprobado-buscando.png)). Consulta con el conector: `public.pagos` 1 fila `approved` / `accredited`, 250000 centavos ARS, `es_duplicado=false`, `es_tardio=false`, `es_monto_divergente=false`; eventos `null → pendiente_pago` (19:38:06Z) y `pendiente_pago → buscando` (19:40:26Z). Sólo `procesar_pago_mercadopago`, invocado desde el webhook (`modules/pagos/webhook.ts`) tras validar `x-signature` con `MP_WEBHOOK_SECRET`, crea filas en `pagos`: el webhook llegó por internet público y su firma fue aceptada. Observación menor: `mp_preference_id` queda vacío en la fila de pago.

### `T-006` — Despachador remoto (2026-12-11)

- `@hemcaceres` generó un secreto nuevo en el SQL Editor (`gen_random_bytes(32)` en hex; el del spike no se reutiliza), lo cargó en Amplify como `DISPATCH_SECRET` y ejecutó `configurar_despacho_interno('https://main.d3eetjkveshnd5.amplifyapp.com/api/tareas/despachar', …)` → `true`. Borró la query con el secreto. Luego relanzó el deploy (implementación 4).
- `net._http_response` (consulta con el conector): 19:51, 19:52 y 19:53Z → `401 UNAUTHORIZED «Secreto de despacho inválido.»` (Amplify todavía con el secreto viejo: prueba de que un secreto incorrecto se rechaza); 19:54Z, con la implementación 4 activa → `200 {"ok":true,"data":{"tomadas":2,"completadas":1,"fallidas":1,…}}`. `cron.job_run_details`: corridas `succeeded` cada minuto.
- `tareas_salientes`: 2 `push_cliente` en `hecha`; 1 `reembolso` en `fallida` con `ultimo_error = «No pudimos ejecutar el reembolso en Mercado Pago.»`. Origen: el envío pagado expiró sin motociclista a las 19:51Z (`buscando → cancelado`, «Expiración automática sin motociclista»), lo que encola el reembolso automático; Mercado Pago respondió con un error no transitorio. El mensaje no decía la causa, así que se agrega `detalleErrorMp` (status y mensaje de la respuesta de MP, sin secretos, ≤160 caracteres) al error de reembolso para diagnosticarlo. Pendiente: reintentar el reembolso desde el panel Admin con ese cambio desplegado.

