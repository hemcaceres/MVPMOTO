# F-09 — Despliegue del prototipo en AWS Amplify Hosting con Supabase remoto y servicios externos reales (sandbox)

## Origen y necesidad

- **Antecedentes:** [DEC-02](../../docs/decisions.md) (desarrollo local primero y `F-09` como tramo de despliegue), [DEC-03](../../docs/decisions.md) y [DEC-04](../../docs/decisions.md) (OTP por email y SMTP diferido a `F-09`), [DEC-05](../../docs/decisions.md) (ORS real sobre Puerto Iguazú en `F-09`), [DEC-06](../../docs/decisions.md) y [DEC-14](../../docs/decisions.md) (Mercado Pago sandbox público y webhook), [DEC-07](../../docs/decisions.md) (datos sensibles), [DEC-11](../../docs/decisions.md) (primer Administrador), [DEC-12](../../docs/decisions.md) y [DEC-13](../../docs/decisions.md) (CI y coordinación), y las propuestas [DEC-16](../../docs/decisions.md) (AWS Amplify Hosting en lugar de Vercel Hobby) y [DEC-17](../../docs/decisions.md) (responsables de `F-09`). Sección «Operación y límites» de [docs/project.md](../../docs/project.md).
- **Actores y necesidad:**
  - El **equipo de `@hemcaceres`** (operador del entorno) necesita un entorno público de prototipo, reproducible y sin secretos en el repositorio, donde `F-01`..`F-08` funcionen contra servicios reales en modo sandbox. Ese entorno es la base para validar los supuestos de PRD §8 (`SM-2b`).
  - **Comercios, Particulares, Motociclistas y Administrador de prueba** necesitan usar la PWA desde sus teléfonos con: OTP por email real, cotización real sobre Puerto Iguazú, pago sandbox de Mercado Pago y Web Push.
- **Antecedente vs. alcance vigente:** el catálogo describía `F-09` con Vercel Hobby. Este contrato lo reemplaza por AWS Amplify Hosting, sujeto a la aprobación de `DEC-16`. Supabase sigue siendo el backend.

## Alcance y exclusiones

- **Incluye:**
  1. **Código independiente del proveedor de hosting:**
     - Nueva variable `APP_ENV` (`local` | `preview` | `production`). Reemplaza `VERCEL_ENV` en los candados fail-closed de [integrations/mercadopago/index.ts](../../integrations/mercadopago/index.ts) y [integrations/webpush/index.ts](../../integrations/webpush/index.ts).
       - Con `APP_ENV=production`, `MP_MODE=stub` y `WEBPUSH_MODE=stub` se rechazan aunque `*_ALLOW_STUB=true`.
       - Si `APP_ENV` falta y `NODE_ENV=production`, se trata como `production` (fail-closed).
       - Un valor fuera del conjunto permitido es un error de configuración.
     - Nueva variable `APP_BASE_URL` (URL pública `https://…` del despliegue). Reemplaza el uso de `VERCEL_URL` y `NEXT_PUBLIC_SITE_URL` en [lib/despacho/trigger.ts](../../lib/despacho/trigger.ts) y [modules/pagos/actions.ts](../../modules/pagos/actions.ts).
       - En `production` es obligatoria y debe ser `https`.
       - Ya no hay caída silenciosa a `http://127.0.0.1:3000` fuera de `local`.
       - `DISPATCH_INTERNAL_URL` se conserva como sobrescritura explícita.
     - Se actualizan [.env.example](../../.env.example), [docs/project.md](../../docs/project.md) y el workflow de CI si hace falta. No se borran referencias históricas en `evidence.md` anteriores.
  2. **AWS Amplify Hosting:**
     - App Amplify conectada a este repositorio, rama `main`, plataforma SSR (Next.js), Node.js 22 y dominio por defecto `*.amplifyapp.com`.
     - [amplify.yml](../../amplify.yml) versionado con `npm ci` y `npm run build`.
       - Antes del build vuelca a `.env.production` **sólo** una lista explícita (allowlist) de variables de servidor necesarias en runtime SSR: `SUPABASE_SERVICE_ROLE_KEY`, `DISPATCH_SECRET`, `ORS_*`, `MP_*`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `WEBPUSH_*`, `APP_ENV` y `APP_BASE_URL`.
       - Las variables `NEXT_PUBLIC_*` se inyectan al build normalmente.
       - Ningún secreto se escribe en logs del build.
     - **Construcción automática desactivada** en la rama hasta cerrar la aceptación. Cada despliegue lo dispara `@hemcaceres` a mano desde la consola, con su confirmación explícita (`DEC-17`).
     - Previews de PR desactivadas.
     - Región `us-east-2` (Ohio). Cambio del 2026-12-11: ver «Preguntas resueltas», punto 2.
     - **Acceso:** protección de acceso de Amplify (usuario y contraseña de la rama) durante el spike `T-001`. Antes de la aceptación (`AC-007`..`AC-011`) se quita: la protección cubre todo el sitio, incluidas `/api/mercadopago` y `/api/tareas/despachar`, y Mercado Pago no envía credenciales. Desde entonces la URL queda pública, pero no se difunde fuera del equipo y las cuentas de prueba.
  3. **Supabase remoto (plan Free):**
     - Proyecto nuevo en la región `us-east-2` (Ohio), la misma que Amplify.
     - Se aplican las migraciones `0001..0022` con `npx supabase link` + `npx supabase db push`.
     - Se comprueban `postgis`, `pg_cron` y `pg_net`, y los 3 jobs de `cron.schedule` creados por las migraciones.
     - **No se ejecuta `supabase/seed.sql` en remoto**: crea usuarios sintéticos con contraseña conocida.
     - Auth:
       - `Site URL` y `Redirect URLs` apuntan a `APP_BASE_URL`.
       - El SMTP personalizado usa Brevo (plan Free, `DEC-04`).
       - Las plantillas de email OTP se revisan.
     - `private.despacho_config` se carga desde el SQL Editor con la URL de Amplify y `DISPATCH_SECRET`, nunca desde git.
  4. **Primer Administrador remoto (`DEC-11`):**
     - Procedimiento documentado y controlado (SQL ejecutado por el operador en el SQL Editor) que asigna `rol = 'admin'` al perfil de una cuenta ya registrada por OTP con email del equipo.
     - Sin auto-registro como admin ni escalada desde la UI o RLS.
     - Aclara `DEC-11` para remoto: en local sigue el seed; en remoto, el procedimiento manual.
  5. **Servicios externos (credenciales cargadas por el operador en las consolas, nunca en git, chat ni evidencia):**
     - SMTP de Brevo (`DEC-04`): cuenta del equipo, remitente verificado y clave SMTP cargada sólo en la configuración de Auth de Supabase.
     - OpenRouteService `ORS_MODE=live` con `ORS_API_KEY`.
     - Mercado Pago:
       - `MP_MODE=live` con credenciales **de prueba** (sandbox).
       - `MP_WEBHOOK_SECRET` y webhook `APP_BASE_URL/api/mercadopago` registrados en el panel de desarrolladores.
     - Web Push `WEBPUSH_MODE=live` con claves VAPID generadas por el operador (`npx web-push generate-vapid-keys`).
  6. **Guía reproducible [docs/despliegue.md](../../docs/despliegue.md):**
     - Prerrequisitos y pasos de consola de Supabase y Amplify.
     - Tabla de variables con su destino (build, runtime SSR o cliente) sin valores.
     - Bootstrap del Admin, carga de `despacho_config`, registro del webhook y procedimiento de humo.
     - Rollback: redeploy de un commit anterior desde Amplify. Las migraciones son sólo hacia adelante.
     - Límites y costos observados en la consola: capa gratuita de Amplify; Supabase Free pausa tras 7 días sin uso.
     - `docs/project.md` se actualiza (stack, límites y paso a piloto) para reflejar `DEC-16`.

- **Excluye:**
  - Uso comercial, cobros reales y credenciales de producción de Mercado Pago.
  - Dominio propio y certificado propio (se usa `*.amplifyapp.com`).
  - Backend de Amplify Gen 2 (Cognito, AppSync, DynamoDB): Supabase sigue como backend.
  - Despliegue continuo automático, entornos de staging separados y previews.
  - Monitoreo, alertas, backups o PITR más allá de lo que ofrecen los planes gratuitos.
  - Pruebas de carga.
  - Cambios funcionales a `F-01`..`F-08`.
  - Correr la suite E2E de CI contra el entorno remoto. La CI sigue con Supabase local efímero (`DEC-12`).

## Comportamiento y aceptación

- **AC-001** — Candados fail-closed sin Vercel:
  - Condición: `APP_ENV=production` (o `APP_ENV` ausente con `NODE_ENV=production`), `MP_MODE=stub` y `MP_ALLOW_STUB=true`.
    - Resultado: crear la integración de Mercado Pago falla con error de configuración. Lo mismo vale para `WEBPUSH_MODE=stub`.
  - Condición: `APP_ENV=local` con `*_ALLOW_STUB=true`.
    - Resultado: el stub funciona como hoy.
  - Condición: `APP_ENV` con valor inválido.
    - Resultado: falla.
- Comprobación prevista de AC-001: prueba técnica unitaria nueva (`tests/f09-config.test.ts`, `npx tsx`) que recorre la matriz de las tres variables sobre ambas integraciones, más una búsqueda de `VERCEL_` en el código (excluye `node_modules` y `.md`) con cero resultados. Salida registrada en `evidence.md`.

- **AC-002** — URL pública:
  - Condición: `APP_ENV=production` sin `APP_BASE_URL`, o con `http://`.
    - Resultado: resolver la URL de despacho o de retorno de pago falla con error explícito.
  - Condición: `APP_BASE_URL=https://ejemplo.amplifyapp.com`.
    - Resultado: la URL de despacho es `https://ejemplo.amplifyapp.com/api/tareas/despachar` y las URLs de retorno de Mercado Pago usan ese origen.
  - Condición: en `local` sin variables.
    - Resultado: conserva `http://127.0.0.1:3000`.
  - Condición: `DISPATCH_INTERNAL_URL` definida.
    - Resultado: tiene precedencia.
- Comprobación prevista de AC-002: casos en `tests/f09-config.test.ts`. Salida en `evidence.md`.

- **AC-003** — Regresión local y CI: con los cambios de AC-001/AC-002, `typecheck`, `lint`, `build`, las suites `smoke-day0` y `f02..f08`, `test:rls` y `test:e2e` siguen en verde con el `.env` de CI actualizado (`APP_ENV=local`).
- Comprobación prevista de AC-003: CI `pr-checks` en verde sobre el sha del PR de implementación (enlace al run en `evidence.md`).

- **AC-004** — Build en Amplify y SSR operativo:
  - Condición: app Amplify configurada y despliegue manual del sha aprobado.
    - Resultado: el build termina sin error.
  - Condición: navegador móvil (viewport 390×844), sin sesión, en `APP_BASE_URL/`.
    - Resultado: renderiza la página pública.
  - Condición: navegador móvil (viewport 390×844), sin sesión, en una ruta protegida (`/admin`).
    - Resultado: `proxy.ts` redirige al acceso.
  - Condición: con sesión válida.
    - Resultado: una página SSR muestra datos del perfil leídos del servidor.
- Comprobación prevista de AC-004: interacción real en el dominio de Amplify. Capturas en `specs/F-09/artifacts/` (`ac004-*.png`, viewport 390×844) y enlace al log del build de Amplify, citado sin secretos.

- **AC-005** — Sin secretos en el cliente:
  - Condición: build de producción con variables representativas.
    - Resultado: ningún archivo bajo `.next/static/` contiene el valor de `SUPABASE_SERVICE_ROLE_KEY`, `DISPATCH_SECRET`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `VAPID_PRIVATE_KEY` ni `ORS_API_KEY`.
  - Condición: el log del build de Amplify.
    - Resultado: no imprime esos valores.
- Comprobación prevista de AC-005: script `tests/f09-bundle-secrets.ts`. Construye localmente con valores centinela sintéticos y busca cada centinela en `.next/static/`; el resultado esperado es cero coincidencias. Además, revisión manual del log de Amplify buscando los centinelas o prefijos conocidos. Salida en `evidence.md`.

- **AC-006** — Supabase remoto consistente:
  - Condición: proyecto remoto vinculado.
    - Resultado: `npx supabase migration list` muestra `0001..0022` aplicadas en local y remoto.
    - Resultado: `pg_extension` incluye `postgis`, `pg_cron` y `pg_net`.
    - Resultado: `cron.job` contiene los jobs de las migraciones `0007`, `0012` y `0018`.
    - Resultado: `auth.users` no contiene emails `@motomandado.test` (no se ejecutó el seed).
    - Resultado: el bucket `dni-documentos` existe y es privado.
- Comprobación prevista de AC-006: salida de `migration list` y consultas de sólo lectura en el SQL Editor, transcritas sin datos personales en `evidence.md`.

- **AC-007** — Despacho remoto `pg_cron` → `pg_net` → Amplify:
  - Condición: `private.despacho_config` cargada y el humo de despacho invocado.
    - Resultado: `/api/health/dispatch` responde `200`, la respuesta queda en `net._http_response` y una tarea de prueba en `tareas_salientes` pasa a procesada.
  - Condición: secreto incorrecto.
    - Resultado: la ruta responde `401`.
- Comprobación prevista de AC-007: procedimiento manual reproducible de `docs/despliegue.md` (consultas en el SQL Editor más `curl` al endpoint con secreto inválido). Resultados observados en `evidence.md`.

- **AC-008** — Acceso OTP real y primer Administrador:
  - Condición: un email del equipo se registra desde el teléfono.
    - Resultado: recibe el OTP por el SMTP de `DEC-04`, completa el alta y el enlace o redirección vuelve a `APP_BASE_URL`.
  - Condición: se aplica el procedimiento de bootstrap a esa cuenta.
    - Resultado: accede a `/admin`.
  - Condición: otra cuenta intenta cambiarse el rol a `admin` vía API.
    - Resultado: se rechaza.
- Comprobación prevista de AC-008: interacción real. Capturas `ac008-*.png` (390×844) con emails enmascarados, más la llamada de escalada rechazada (código de error) en `evidence.md`.

- **AC-009** — Cotización real en Puerto Iguazú:
  - Condición: Comercio de prueba con `ORS_MODE=live`.
    - Resultado: cotizar un origen y un destino dentro de la Zona de servicio devuelve distancia y precio, y permite confirmar el Envío.
  - Condición: un destino fuera de la Zona.
    - Resultado: se rechaza con el mensaje vigente.
- Comprobación prevista de AC-009: interacción real con direcciones públicas no personales (por ejemplo, puntos de referencia urbanos). Capturas `ac009-*.png`.

- **AC-010** — Pago sandbox de Mercado Pago:
  - Condición: un Particular de prueba paga con tarjeta de prueba aprobada.
    - Resultado: el webhook firmado llega a `APP_BASE_URL/api/mercadopago` y el Envío pasa de `pendiente_pago` a `buscando`.
  - Condición: una notificación con firma inválida.
    - Resultado: recibe `401` (`DEC-14`).
- Comprobación prevista de AC-010: interacción real en sandbox. Capturas `ac010-*.png`, registro en `pagos` consultado sin datos sensibles y `curl` con firma inválida.

- **AC-011** — Web Push real:
  - Condición: un Motociclista de prueba suscrito en un teléfono real.
    - Resultado: al crearse un Envío cercano recibe la notificación push sin PIN en el contenido.
- Comprobación prevista de AC-011: captura de la notificación en el dispositivo (`ac011-*.png`) y la tarea `push_*` procesada en `tareas_salientes`.

- **AC-012** — Guía reproducible: una persona distinta del implementador puede seguir [docs/despliegue.md](../../docs/despliegue.md) y entender cada paso, variable y destino, sin valores secretos y sin rutas locales.
- Comprobación prevista de AC-012: el revisor independiente (`DEC-17`) contrasta la guía con lo desplegado durante `P-06` y registra los huecos.

## Diseño y dependencias

- **Topología:** navegador o PWA → Amplify Hosting (Next.js SSR, `proxy.ts`, rutas `/api/*`) → Supabase remoto (PostgREST, Auth, Realtime, Storage). Supabase `pg_cron` + `pg_net` → `APP_BASE_URL/api/tareas/despachar` y `/api/health/dispatch`. Mercado Pago → `APP_BASE_URL/api/mercadopago`.
- **Variables por destino:**

  | Destino | Variables |
  |---|---|
  | Cliente (build) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` |
  | Servidor (runtime SSR vía allowlist en `amplify.yml`) | `SUPABASE_SERVICE_ROLE_KEY`, `DISPATCH_SECRET`, `ORS_MODE`, `ORS_API_KEY`, `MP_MODE`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `WEBPUSH_MODE`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `APP_ENV`, `APP_BASE_URL` |
  | Base de datos (SQL Editor, no git) | `private.despacho_config.dispatch_url`, `private.despacho_config.dispatch_secret` |

- **Seguridad:**
  - `*_ALLOW_STUB` no se define en Amplify.
  - Las claves se cargan como variables de entorno de la app Amplify. Si la consola lo ofrece, se usan secretos del tipo SSM.
  - Ningún secreto en `amplify.yml`, el repositorio, el chat ni la evidencia.
  - Las cuentas de prueba usan emails del equipo, que se enmascaran en capturas y evidencia (`DEC-07`).
- **Spike previo obligatorio (`T-001`):**
  - Desplegar en Amplify el `main` actual (con `MP_MODE`/`WEBPUSH_MODE` en `stub` y `APP_ENV=local`, sin datos ni secretos reales y con la protección de acceso de Amplify activa).
  - Comprobar que se construye y sirve SSR con Next.js `16.x` y `proxy.ts`, y que las variables llegan al runtime.
  - Si falla, se detiene `F-09` y se reabre `DEC-16`.
  - Fuente pública consultada el 2026-12-11: la guía de usuario de AWS Amplify indica soporte de Next.js 16 vía adaptador (`16.2+` recomendado), mientras que guías de terceros más antiguas lo limitan a `15`. Se considera **no comprobado** hasta el spike.
- **Dependencias:**
  - `F-01`..`F-08` Verificadas en `main` (`7742fbb`).
  - Aprobación de `DEC-16`/`DEC-17`. `DEC-04` resuelta: Brevo.
  - Cuentas de AWS, Supabase, Mercado Pago (desarrollador, credenciales de prueba), ORS y Brevo a nombre del equipo de `@hemcaceres`.
- **Migraciones:** no se agregan. Se aplican las existentes, sólo hacia adelante.

## Preguntas resueltas

Respondidas por `@hemcaceres` el 2026-12-11 en conversación, sobre opciones con pros y contras preparadas por su agente.

1. **SMTP (`DEC-04`): Brevo (plan Free).**
   - Motivo: arranca sin dominio propio ni trámite con AWS, y el límite de 300 correos diarios alcanza para el prototipo.
   - Descartadas: Resend (exige dominio propio) y Amazon SES (en sandbox sólo envía a destinatarios verificados).
   - Riesgo aceptado: sin dominio autenticado (SPF/DKIM) los OTP pueden caer en spam. Si pasa en `AC-008`, se autentica un dominio del equipo en Brevo; no cambia el contrato.
2. **Regiones: `us-east-2` (Ohio) para Supabase y Amplify** (cambio del 2026-12-11).
   - Respuesta original: `sa-east-1` (São Paulo), por menor latencia hacia Puerto Iguazú.
   - Cambio: durante el spike `T-001` la cuenta de AWS del equipo resultó estar en el plan gratuito, que sólo habilita `us-east-2` (la consola bloquea `sa-east-1` y pide pasar a plan pago). `@hemcaceres` eligió el 2026-12-11 mantener el plan gratuito y llevar también Supabase a `us-east-2`, para que la app y la base queden en la misma región.
   - Descartadas: plan pago para usar `sa-east-1` (cobro por uso fuera de la capa gratuita) y Amplify en Ohio con Supabase en São Paulo (cada consulta cruzaría el continente).
   - Riesgo aceptado: más latencia para usuarios de Puerto Iguazú. Para el prototipo no cambia el contrato; se revisa al pasar a piloto.
3. **Acceso: contraseña durante el spike, URL pública sin difundir después.**
   - Motivo: la protección de Amplify cubre todo el sitio y bloquearía el webhook de Mercado Pago (`AC-010`) y las llamadas de `pg_net` (`AC-007`).

## Aprobación del contrato

- **Estado:** Aprobada por `@hemcaceres` el 2026-12-11 (merge del PR #26, `196b13a`).
- **Quién decide:** `@hemcaceres` en el PR de spec de `F-09` (`DEC-13`), junto con `DEC-16` y `DEC-17`. Fernando Chamorro terminó su participación en el proyecto (`@hemcaceres`, conversación 2026-12-11), así que no se requiere su aprobación.
- **Referencia:** pedido de `@hemcaceres` en conversación 2026-12-11 («continuar nosotros con la configuración de la infraestructura y luego desplegar … en Amplify de AWS»). Ese pedido inicia la propuesta; no aprueba este contrato ni autoriza desplegar.

El estado de implementación se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en [evidencia](evidence.md).
