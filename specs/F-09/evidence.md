# F-09 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-09` (despliegue del prototipo en AWS Amplify Hosting con Supabase remoto y servicios externos en sandbox). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-11 | Discovery y especificación (`P-02`) | Leader / Analyst / Architect | Agente de `@hemcaceres` (Claude Code) | Redactó la propuesta de [spec.md](spec.md) (`AC-001`..`AC-012`) y [tasks.md](tasks.md) (`T-001`..`T-011`), y propuso `DEC-16` (AWS Amplify Hosting en lugar de Vercel Hobby) y `DEC-17` (responsables de `F-09`) en [decisions.md](../../docs/decisions.md). Contrato pendiente de aprobación; sin código, despliegue ni publicación. |
| 2026-12-11 | Discovery y especificación (`P-02`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Preparó pros y contras de las tres preguntas abiertas; `@hemcaceres` eligió Brevo (`DEC-04`), `sa-east-1` para Supabase y Amplify, y contraseña de Amplify sólo durante el spike. Se registraron en [spec.md](spec.md) («Preguntas resueltas») y en `DEC-04`. El contrato sigue pendiente de aprobación. |
| 2026-12-11 | Discovery y especificación (`P-02`) | Leader | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` informó que Fernando Chamorro terminó su participación. Se quitó la aprobación de `@joseferchamorro` como requisito del PR #26 y la revisión `P-06` de `DEC-17`/`T-011` pasa a otro agente independiente designado por `@hemcaceres`. |
| 2026-12-11 | Implementación (`P-03`) | Leader / Developer | Agente de `@hemcaceres` (Claude Code) | Confirmó la aprobación del contrato (PR #26 mergeado por `@hemcaceres`, `196b13a`). Implementó `T-002` (`lib/config/app-env.ts`, candados de Mercado Pago y Web Push, URL de despacho y de pago, `.env.example`, `docs/project.md`, CI con `APP_ENV=local`) y `T-003` (`amplify.yml`, `tests/f09-bundle-secrets.ts`). Redactó la sección del spike de [docs/despliegue.md](../../docs/despliegue.md). Autocontrol, no revisión independiente. Sin despliegue: el entorno del agente no tiene credenciales válidas de AWS (`sts get-caller-identity` → `InvalidClientTokenId`). |
| 2026-12-12 | Revisión independiente (`P-06`) | Verifier | Agente revisor designado por `@hemcaceres` (Claude Code, hilo aparte; no implementó F-09) | Dictamen «Aprobado con observaciones» sobre el PR #32 y lo mergeado (PR #26, #28, #29). F-09 sigue En verificación hasta cerrar R-01..R-03. Detalle en «`T-011` — Revisión independiente». |
| 2026-12-12 | Correcciones (`P-07`) | Developer | Agente de `@hemcaceres` (Claude Code, revisor de los PR #28..#33; no implementó F-09) | A pedido de `@hemcaceres`: `VER-F09-03` (nombre del destinatario tapado en [t008-ors-cotizacion-real.png](artifacts/t008-ors-cotizacion-real.png); el original sigue en el historial de git) y `VER-F09-04` (`resolveDispatchUrl` exige `https://` para `DISPATCH_INTERNAL_URL` con `APP_ENV=production`, salvo loopback; `tests/f09-config.test.ts` 24/24). Requiere revisión de otro agente, porque estos cambios los hizo quien revisó. |
| 2026-12-12 | Decisión | Owner | `@hemcaceres` | Acepta `REV-F09-01` de la revisión independiente del PR #34 ([dictamen](https://github.com/hemcaceres/MVPMOTO/pull/34#issuecomment-7661164025)): la versión original de `t008-ors-cotizacion-real.png`, con el nombre del destinatario, queda en el historial de git (commit `38fd2e3`) y no se reescribe `main`. Riesgo aceptado: repositorio privado; la versión vigente está tapada. |
| 2026-12-13 | Confirmación de cierre (`P-06`) | Verifier | Mismo agente revisor de `T-011` (no implementó F-09) | Confirmó cerrados R-01..R-03 y O-01 sobre `1197b65`; dictamen final «Aprobado». Ver «Confirmación del revisor (2026-12-13)». |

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
- **AC-005 — `npx tsx tests/f09-bundle-secrets.ts`:** build de producción con centinelas sintéticos para `SUPABASE_SERVICE_ROLE_KEY`, `DISPATCH_SECRET`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `VAPID_PRIVATE_KEY` y `ORS_API_KEY`. Resultado: 35 archivos revisados en `.next/static/`, 0 coincidencias. Control positivo: el valor sintético de `NEXT_PUBLIC_VAPID_PUBLIC_KEY` sí aparece en el bundle, lo que demuestra que la búsqueda detecta valores incrustados. **Log real de Amplify (R-03, 2026-12-13):** el agente leyó, en la consola de `@hemcaceres` y con su autorización, el log completo de la fase Compilar de la implementación 5 de `main` (123 líneas, 2026-12-11 20:07–20:09Z). El bloque de `amplify.yml` sólo imprime `runtime: <NOMBRE>` para `APP_ENV`, `APP_BASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DISPATCH_SECRET`, `ORS_MODE`, `ORS_API_KEY`, `MP_MODE`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `WEBPUSH_MODE`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT`; ningún valor. La búsqueda de patrones de secretos (JWT `eyJ…`, `APP_USR-`, `TEST-`, cadenas de 32+ caracteres) no encontró ninguna; las únicas coincidencias fueron nombres largos de variables y una ruta de CodeBuild.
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
- **Causa del reembolso fallido (tras el PR #29 desplegado):** `@hemcaceres` reintentó desde Admin → Liquidaciones → Reembolsos («Reembolso reencolado con idempotency_key intacta»). Nueva tarea `fallida` en el primer intento con `error_detalle = «No pudimos ejecutar el reembolso en Mercado Pago. (MP 401: Unauthorized use of live credentials)»`. MP rechaza el reembolso hecho con las credenciales de prueba de la app creada en la cuenta real del equipo; según MP, ese error aparece cuando las credenciales de la cuenta no están activadas para producción ([docs MP](https://www.mercadopago.com.ar/developers/en/docs/vtex/additional-content/possible-errors)). El cobro sandbox sí funciona; el reembolso no. Decisión pendiente de `@hemcaceres` sobre cómo probarlo.
- **Decisión (`@hemcaceres`, 2026-12-12):** la falla es de la cuenta de MP usada (app creada en la cuenta real, sin vendedor de prueba), no de la aplicación. No se sigue probando el reembolso en F-09; queda como limitación conocida: repetir la prueba de reembolso con una cuenta **vendedor de prueba** de MP (o con la cuenta real del negocio y credenciales activadas) antes de cobrar de verdad.

### `T-009` — Aceptación en celular simulado (2026-12-12)

- **Quién y cómo:** a pedido de `@hemcaceres` («¿no las puedes hacer vos las pruebas?»), el agente ejecutó la aceptación con Playwright/Chromium emulando un teléfono (viewport 390×844, `isMobile`, táctil, `es-AR`) contra `https://main.d3eetjkveshnd5.amplifyapp.com`, sobre `main` en `69c69de` (PR #29) desplegado por `@hemcaceres` (implementación posterior al merge). Los códigos OTP se leyeron, con su autorización, del Gmail del equipo mediante el conector; se usaron el email del Administrador y el alias `+cliente`.
- **Desvío respecto de la spec:** la spec pide un **teléfono real**. Esto es un celular emulado. **Decisión (`@hemcaceres`, 2026-12-13):** acepta el celular emulado para AC-004 y AC-008..AC-010; AC-011 se probó en su teléfono real (ver abajo). Los tiles de OpenStreetMap no cargan desde el entorno del agente (red bloqueada a `*.tile.openstreetmap.org`), por eso las capturas muestran el mapa gris con la ruta y los marcadores encima. No es un problema de la app: en las capturas de `@hemcaceres` los tiles se ven.
- **AC-004:** sin sesión, `/` y `/admin` terminan en `/ingresar` ([raíz](artifacts/ac004-sin-sesion-raiz-ingresar-390.png), [admin](artifacts/ac004-sin-sesion-admin-redirige-390.png)). La página pública de la app es el acceso. Con sesión, `/admin/cuenta` y `/cliente/cuenta` muestran nombre, email, rol o teléfono leídos del servidor ([admin](artifacts/ac004-admin-cuenta-ssr-390.png), [cliente](artifacts/ac004-cliente-cuenta-ssr-390.png); email y teléfono tapados). Builds: implementaciones 3 y 4 de `main` en verde (capturas de `@hemcaceres`, 2026-12-11).
- **AC-008:** OTP pedido desde 390×844 → llega por Brevo («Tu código de ingreso a motoMandado», 19:37:58Z) → `/admin` ([pantalla del código](artifacts/ac008-otp-codigo-enviado-390.png), [admin](artifacts/ac008-admin-resumen-390.png)). **Escalada vía API** con la sesión real de la cuenta `+cliente` contra PostgREST (`/rest/v1/perfiles`, clave publicable + token de la sesión): `PATCH rol=admin` → `403 {"code":"42501","message":"No tenés permiso para modificar el rol."}`; `POST` de un perfil admin → `403 42501 «new row violates row-level security policy for table "perfiles"»`; el rol sigue `particular`.
- **AC-009:** cotización Obispo Angelelli → Hotel Sol Cataratas: 2,7 km, base $ 3.240 + recargo de franja $ 800 = $ 4.040, con «Pagar y pedir moto» habilitado ([captura](artifacts/ac009-cotizacion-ors-390.png)). El recargo es correcto: es sábado y `config.franjas_criticas` incluye sábado y domingo todo el día (el rótulo dice «Franja nocturna» también el fin de semana: observación de texto, no de cálculo). **Fuera de zona:** el autocompletado de ORS sólo sugiere lugares del área (probé Foz do Iguaçu y el aeropuerto: sin sugerencias; «Wanda» devolvió una calle dentro de la ciudad), así que desde la UI no se puede elegir un destino fuera de zona. El rechazo en el servidor está cubierto por `tests/err-f02-03-ors.test.ts` en CI.
- **AC-010:** el pago aprobado y el webhook firmado están registrados arriba (`T-008`, escritorio). **Firma inválida** (curl al dominio público): `x-signature` con `ts` actual y `v1` falso → `401 MP_FIRMA_INVALIDA «La firma del webhook no coincide.»`; con `ts` viejo → `401 MP_FIRMA_EXPIRADA`. Mis envíos muestra el envío expirado como «Cancelado · Sin cargo» ([captura](artifacts/ac010-cliente-mis-envios-390.png)). El pago a 390×844 no se repitió, porque el login del comprador de prueba en el checkout de MP necesita datos que no tiene el agente.
- **Despachador con secreto incorrecto** (curl): `POST /api/tareas/despachar` con `x-dispatch-secret: incorrecto` → `401 UNAUTHORIZED`.
- **AC-011 (push en teléfono real, 2026-12-13):** `@hemcaceres` en su Android (Motorola g06, Chrome) ingresó como la cuenta `+cliente`, activó «Avisos en el celular» en Cuenta (quedó «Activos») y, desde la compu, pidió un envío en Puerto Iguazú y lo pagó en el checkout sandbox de MP con el comprador de prueba (tarjeta APRO). El celular recibió la notificación «pago acreditado» (lo confirmó `@hemcaceres`, 04:35Z). En la base, `tareas_salientes` `a79dfff1…` `push_cliente` creada 04:34:53Z → `hecha` 04:34:58Z, 0 reintentos. [Captura del celular](artifacts/ac011-celular-real-envio-pagado.png) con el envío pagado en «Buscando» (PIN tapado). **Desvío:** se probó el push al **cliente** (pago aprobado) y no la oferta al **motociclista**, porque las ofertas sólo se generan con un motociclista ubicado dentro del radio de búsqueda en Puerto Iguazú; ambos usan el mismo envío Web Push con VAPID. Nota: el checkout de MP rechaza el email real del pagador en una tienda de prueba («No podés pagar con este e-mail»); hay que usar el email del comprador de prueba.

### `T-011` — Revisión independiente `P-06` (2026-12-12)

- **Revisor:** agente designado por `@hemcaceres` el 2026-12-12 (`DEC-17`), en un hilo aparte. No implementó ni desplegó nada de `F-09`. Rol: Verifier.
- **Alcance revisado:** [spec.md](spec.md) (contrato aprobado en PR #26), [tasks.md](tasks.md), esta evidencia, el diff del PR #32 (`5e2eaac`), lo mergeado en PR #28 y #29 (`amplify.yml`, `lib/config/app-env.ts`, candados de MP y Web Push, rutas `/api/mercadopago`, `/api/tareas/despachar`, `/api/health/dispatch`), [docs/despliegue.md](../../docs/despliegue.md) y las 8 capturas nuevas `ac00x-*-390.png`.

#### Comprobaciones propias del revisor

- `npx tsx tests/f09-config.test.ts` sobre `5e2eaac` → `F-09 config: 22 casos OK` (AC-001, AC-002).
- CI del PR #28: run [48801803235](https://github.com/hemcaceres/MVPMOTO/actions/runs/48801803235) `success` sobre `de366d3` (AC-003; incluye `f09-bundle-secrets`, AC-005 parte local). No se repitió el build local.
- Búsqueda de secretos en el árbol y en todo el historial git (patrones `sb_secret_…`, `APP_USR-…`, `xkeysib-…`, JWT, VAPID privada): sin valores reales. Sólo aparecen valores sintéticos de CI (`ci-stub-…`) y la URL pública de Amplify.
- `amplify.yml`: imprime sólo nombres (`echo "runtime: $v"`), nunca valores; `*_ALLOW_STUB` fuera de la allowlist.
- Webhook de MP: HMAC-SHA256 con `timingSafeEqual`, control de antigüedad de `ts`, `data.id` de query y cuerpo deben coincidir, y el pago se consulta a MP (`obtenerPagoMp`), no se confía en el cuerpo. Despachador: secreto comparado con `timingSafeEqual`, `500 CONFIG_ERROR` si falta.
- Supabase remoto (consultas de sólo lectura con el conector, 2026-12-12 ~19:55Z): 22 migraciones registradas; `pg_cron`, `pg_net`, `postgis`; 1 job activo; 0 usuarios `@motomandado.test`; bucket `dni-documentos` privado; 1 Administrador; `despacho_config` cargada; `tareas_salientes` = 2 `hecha` y 2 `fallida` (los reembolsos de la limitación conocida). Las 20 funciones `admin_*` y `forzar_estado_admin` verifican `es_admin()`.
- Capturas 390×844 inspeccionadas: email y teléfono tapados; ningún secreto visible. Confirman lo que la evidencia describe.

#### Dictamen por criterio

| AC | Dictamen | Base |
|---|---|---|
| AC-001, AC-002 | Cumple | Prueba repetida por el revisor (22/22) y búsqueda de `VERCEL_`. |
| AC-003 | Cumple | CI `success` en el PR #28. |
| AC-004 | Cumple, con desvío | Build en Amplify, redirecciones y SSR con sesión a 390×844 en celular emulado. |
| AC-005 | **Parcial** | Bundle sin secretos (script + CI). Falta la revisión del log real de Amplify (R-03). |
| AC-006 | Cumple | Repetido por el revisor. Desvío de procedimiento (SQL Editor en vez de `db push`) documentado y aceptable. |
| AC-007 | Cumple | `401` con secreto viejo e incorrecto, `200` con el correcto, tareas procesadas. |
| AC-008 | Cumple, con desvío | OTP por Brevo, bootstrap, escalada vía API rechazada (`42501`). Celular emulado. |
| AC-009 | Cumple, con desvío | Cotización ORS real. «Fuera de zona» no se pudo elegir desde la UI; cubierto en servidor por `tests/err-f02-03-ors.test.ts`. |
| AC-010 | Cumple | Pago sandbox aprobado vía webhook firmado (escritorio) y `401` con firma inválida y vencida. Reembolso: limitación aceptada por `@hemcaceres`. |
| AC-011 | **No ejecutado** | Push en teléfono real pendiente de decisión de `@hemcaceres` (R-01). |
| AC-012 | Cumple, con observaciones | La guía se puede seguir: cubre cada paso, variable y destino, sin valores ni rutas locales. Huecos menores en O-03. |

#### Hallazgos

Pendientes para pasar F-09 a Verificada (no son defectos del código; son comprobaciones o decisiones que faltan):

- **R-01 — AC-011 push real.** Elegir: probarlo en un teléfono real (motociclista de prueba suscripto + envío cercano) o aceptarlo como limitación registrada.
- **R-02 — Teléfono real.** La spec pide teléfono real y la aceptación se hizo en un celular emulado. `@hemcaceres` debe aceptar el desvío por escrito o hacer una pasada rápida en su teléfono.
- **R-03 — Log de Amplify (AC-005).** Falta mirar el log del último build y confirmar que sólo muestra nombres (`runtime: …`) y ningún valor. Riesgo bajo por cómo está escrito `amplify.yml`, pero el AC lo pide.

Observaciones (no impiden aceptar):

- **O-01 — Seguimiento desactualizado.** En [tasks.md](tasks.md), `T-003` todavía dice «falta build real», `T-005` «En curso» y `T-006`/`T-008` «Pendiente», aunque esta evidencia los muestra hechos. En [spec.md](spec.md), «Aprobación del contrato» sigue «Pendiente» aunque el PR #26 se mergeó. Corregir en `P-07`.
- **O-02 — Rótulo «Franja nocturna».** `app/(cliente)/cliente/cliente-pedido-flow.tsx:844` muestra siempre «Franja nocturna» para cualquier recargo de franja, incluido el sábado de día. El cálculo es correcto. Es un error de texto de `F-02`, fuera del alcance de `F-09`. Registrado como [`ERR-F02-04`](../F-02/evidence.md#error-err-f02-04--la-insignia-de-recargo-dice-franja-nocturna-también-fuera-de-la-noche) el 2026-12-12.
- **O-03 — Guía (AC-012), huecos menores:** el camino alternativo de migraciones menciona registrar versiones en `supabase_migrations.schema_migrations` sin dar el SQL; el humo no incluye el `200` de `/api/health/dispatch` con el secreto correcto; conviene una línea sobre cómo reactivar Supabase si se pausó por 7 días sin uso.
- **O-04 — Asesor de seguridad de Supabase:** 11 funciones de triggers sin `search_path` fijo (WARN) y 51 RPC `SECURITY DEFINER` invocables por `authenticated` (son la API prevista; las de admin verifican `es_admin()`). Sugerencia para una feature de endurecimiento antes del piloto, no para `F-09`.
- **O-05 — `mp_preference_id` vacío** en la fila de `pagos` (ya anotado en `T-008`). Revisar en la futura migración a la API de Orders.

#### Conclusión

**Aprobado con observaciones.** El PR #32 se puede mergear. `F-09` queda **En verificación** hasta cerrar R-01, R-02 y R-03; con eso y O-01 corregido, el revisor confirma el cierre sin repetir la revisión completa.

**Actualización (2026-12-12, agente de `@hemcaceres`, revisión de los PR #32 y #33):** O-01 (seguimiento) y O-03 (huecos de la guía) quedaron corregidas en `11a4ad3`, posterior a esta revisión; lo comprobó la revisión del PR #32 en `f6178b6`, que se mergeó en `main` (`fed77db`). Siguen abiertos R-01 y R-02 (`@hemcaceres` los está probando en otra sesión) y R-03, y falta la confirmación de este revisor sobre el delta `5e2eaac..f6178b6`.

#### Confirmación del revisor (2026-12-13)

Revisor: el mismo agente de la revisión `P-06` del 2026-12-12. Revisé sólo el delta `5e2eaac..1197b65` que toca F-09, no repetí la revisión completa.

- **R-01 — cerrado, con desvío aceptable.** Push Web real recibido en el Android de `@hemcaceres`. Comprobé en la base que la tarea `a79dfff1…` es `push_cliente` en `hecha`, sin reintentos. La captura no muestra datos personales: el PIN está tapado. Desvío: se probó el push al cliente y no la oferta al motociclista. La captura muestra la pantalla del envío, no la notificación, que confirmó `@hemcaceres`. Lo acepto porque las dos notificaciones usan el mismo envío Web Push con VAPID, y `tests/f06-outbox.test.ts` en CI ya comprueba que el contenido del push no lleva PIN ni teléfonos.
- **R-02 — cerrado.** `@hemcaceres` aceptó el 2026-12-13 el celular emulado para AC-004 y AC-008..AC-010. Está registrado en `T-009`.
- **R-03 — cerrado.** La evidencia de AC-005 cita la lectura del log real de la implementación 5: sólo aparece `runtime: <NOMBRE>` y la búsqueda de patrones de secretos no encontró nada. Coincide con lo que hace `amplify.yml`.
- **O-01 — cerrado.** `tasks.md` (`T-003`, `T-005`, `T-006`, `T-008`, `T-009`) y la «Aprobación del contrato» de `spec.md` reflejan el estado real.
- **O-02 — cerrado fuera de F-09:** se registró y corrigió como `ERR-F02-04`. **O-03 — cerrado:** la guía ya tiene el SQL del camino alternativo, el `200` de `/api/health/dispatch` en el humo y cómo reactivar Supabase. O-04 y O-05 siguen como sugerencias para features futuras.
- **Cambio de código del delta (`VER-F09-04`):** `resolveDispatchUrl` exige `https://` en `production`, salvo loopback. Corrí `npx tsx tests/f09-config.test.ts` sobre `1197b65`: `F-09 config: 24 casos OK`. Tuvo su propia revisión independiente en el PR #34.

**Dictamen final: Aprobado.** No quedan hallazgos que impidan pasar `F-09` a Verificada. Las limitaciones aceptadas por `@hemcaceres` son el reembolso sandbox sin vendedor de prueba, el celular emulado y el push probado al cliente.
