# Despliegue del prototipo (F-09)

Guía reproducible para desplegar motoMandado en AWS Amplify Hosting con Supabase remoto ([F-09](../specs/F-09/spec.md), `DEC-16`). Ningún valor secreto va en este documento, en el repositorio, en el chat ni en la evidencia: se cargan sólo en las consolas.

Entorno actual: app de Amplify `d3eetjkveshnd5` (rama `main`, `https://main.d3eetjkveshnd5.amplifyapp.com`) y proyecto de Supabase `mvpmoto` (ref `xjeuzcxmiehfipkewmnu`), ambos en `us-east-2`. Orden recomendado para un entorno nuevo: spike de Amplify → Supabase remoto → variables y servicios externos → deploy → Administrador → despachador → humo.

Regla clave: Amplify fija las variables en el build ([amplify.yml](../amplify.yml) las copia a `.env.production`). **Cualquier cambio de variable requiere un deploy nuevo** para que la app lo vea.

## Prerrequisitos

- Cuenta de AWS del equipo con permiso para crear apps de Amplify Hosting.
- Acceso de administrador a este repositorio en GitHub (Amplify instala su GitHub App para leerlo).

## Spike `T-001`: comprobar que Amplify sirve la app

Objetivo: confirmar que `main` se construye y sirve SSR con Next.js 16 y `proxy.ts`, y que las variables de servidor llegan al runtime. Sin datos ni secretos reales. Si falla, se detiene `F-09` y se reabre `DEC-16`.

1. **Región.** Usar **US East (Ohio) `us-east-2`**. El plan gratuito de AWS sólo habilita esa región; con plan pago se puede elegir otra.
2. **Crear la app.** Amplify → *Create new app* → *GitHub* → autorizar → repositorio `hemcaceres/mvpmoto`, rama `main`.
3. **Build settings.** *Mi aplicación es un Monorepo*: sin marcar. Amplify detecta [amplify.yml](../amplify.yml) del repositorio. Si la rama todavía no lo tiene, pegar su contenido en *Edit YML file*.
4. **Variables de entorno** (*Advanced settings* → *Environment variables*). Valores sintéticos, sólo para el spike:

   | Variable | Valor del spike | Destino |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://ejemplo.supabase.co` | Cliente (build) |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `spike-placeholder` | Cliente (build) |
   | `APP_ENV` | `local` | Servidor (runtime) |
   | `DISPATCH_SECRET` | una cadena aleatoria inventada para el spike (no se reutiliza) | Servidor (runtime) |
   | `MP_MODE` | `stub` | Servidor (runtime) |
   | `WEBPUSH_MODE` | `stub` | Servidor (runtime) |
   | `ORS_MODE` | `stub` | Servidor (runtime) |

   `*_ALLOW_STUB` no se define en Amplify, así que el pago y el push simulados quedan bloqueados en el spike; no se usan.
5. **Versión de Node.** *Hosting* → *Build settings* → *Build image settings* → *Live package updates*: agregar `Node.js version` = `22`. El `amplify.yml` también ejecuta `nvm use 22`.
6. **Desactivar construcción automática** y previews de PR: *Branch settings* de `main` → desactivar *Auto build*; *Previews* desactivado.
7. **Protección de acceso** (sólo durante el spike): en la misma pantalla de creación, marcar *Proteger mi sitio con contraseña* (usuario y contraseña), así el primer build ya nace protegido. Después se gestiona en *Hosting* → *Access control*.
8. **Desplegar:** *Guardar y desplegar* lanza el primer build. Los siguientes se disparan a mano desde la rama `main` (*Run build* o *Redeploy this version*).

### Comprobaciones del spike

Con la URL `https://main.<id>.amplifyapp.com` (abrir con el usuario y contraseña del paso 7):

- El build termina sin error. Guardar el enlace al log (no copiar valores).
- En un teléfono o navegador a 390×844, sin sesión, `/` muestra la página pública.
- `/admin` redirige al acceso (`proxy.ts`).
- Variable de servidor en runtime (sin `curl`): en DevTools → *Console*, escribir a mano (Chrome bloquea pegar hasta tipear `allow pasting`) `fetch('/api/health/dispatch',{method:'POST'}).then(r=>r.text()).then(console.log)`. Esperado: `UNAUTHORIZED`; `CONFIG_ERROR` indica que la variable no llegó.
- Alternativa con `curl`: `POST /api/health/dispatch` responde `401` con un secreto incorrecto y `200` con el `DISPATCH_SECRET` del spike. La ruta lee `process.env.DISPATCH_SECRET` en el servidor; si la variable no llegara al runtime respondería `500`.

  ```bash
  curl -s -o /dev/null -w '%{http_code}\n' -u '<usuario>:<contraseña>' \
    -X POST -H 'x-dispatch-secret: incorrecto' https://main.<id>.amplifyapp.com/api/health/dispatch
  curl -s -o /dev/null -w '%{http_code}\n' -u '<usuario>:<contraseña>' \
    -X POST -H "x-dispatch-secret: $SPIKE_SECRET" https://main.<id>.amplifyapp.com/api/health/dispatch
  ```

Registrar resultados y capturas en [evidence.md](../specs/F-09/evidence.md) (`T-001`), sin contraseñas ni secretos.

## Supabase remoto (`T-005`)

1. **Proyecto.** Supabase → *New project* en la organización del equipo, plan Free, región **`us-east-2`** (la misma que Amplify). Guardar la contraseña de la base sólo en el gestor del equipo.
2. **Migraciones.** Lo normal es `npx supabase link --project-ref <ref>` + `npx supabase db push` (sin `seed.sql`). Si no hay CLI o red, se concatena `supabase/migrations/0001..00NN` dentro de `begin; … commit;`, se ejecuta en el *SQL Editor* y después se registran las versiones en `supabase_migrations.schema_migrations` para que el historial remoto coincida con el repositorio. **Nunca** ejecutar `seed.sql` en remoto.

   SQL para registrar las versiones en el camino alternativo (una fila por archivo, mismo formato que la CLI):

   ```sql
   insert into supabase_migrations.schema_migrations (version, name, statements)
   values ('0001', 'nombre_del_archivo_sin_0001_ni_.sql', '{}'), ('0002', '…', '{}') -- … hasta la última
   on conflict (version) do nothing;
   ```

   Comprobar con `select version, name from supabase_migrations.schema_migrations order by version;` que coincide con `supabase/migrations/`.
3. **Comprobación (sólo lectura):** extensiones `postgis`, `pg_cron`, `pg_net`, `btree_gist`; job `generar_ofertas_cada_minuto` activo (un solo job con tres pasos: `expirar_envios`, `generar_ofertas`, `disparar_despachador_outbox`); bucket `dni-documentos` privado; `auth.users` vacío.
4. **Auth → URL Configuration:** *Site URL* = `APP_BASE_URL`; *Redirect URLs* = `APP_BASE_URL/**`.
5. **Auth → SMTP propio (Brevo, `DEC-04`):** en Brevo, *SMTP & API* → *SMTP keys* → crear una clave propia para Supabase (no activar el bloqueo por IP). En Supabase, *Authentication* → *Emails* → *SMTP Settings*: host `smtp-relay.brevo.com`, puerto `587`, usuario = login SMTP de Brevo, contraseña = la clave SMTP, remitente verificado en Brevo, nombre `motoMandado`.
6. **Plantillas:** *Confirm signup* y *Magic Link* con asunto `Tu código de ingreso a motoMandado` y el cuerpo de `supabase/templates/confirmation.html` y `magic_link.html` (usan `{{ .Token }}`).
7. **Proveedor Email:** activo, *Email OTP* activo, largo `6`, expiración `3600` s (igual que `supabase/config.jsonc`).

## Variables de entorno de Amplify

*Hosting* → *Environment variables* → *Manage variables*, todas para «todas las ramas». Sin valores en este documento.

| Variable | Destino | Origen del valor |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Cliente (build) | Supabase → *Project Settings* → *API* (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Cliente (build) | Supabase → *API Keys* → *Publishable key* (`sb_publishable_…`) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Cliente (build) | Clave pública VAPID (ver abajo) |
| `APP_ENV` | Servidor (runtime) | `production` una vez cargados los servicios reales (con `production` la app rechaza los `stub`) |
| `APP_BASE_URL` | Servidor (runtime) | `https://app.motoenvios.com.ar` desde `F-10` (antes `https://main.<id>.amplifyapp.com`; https obligatorio en `production`) |
| `APP_HOSTS_ANTERIORES` | Servidor (runtime) | Hosts viejos que redirigen `308` a `APP_BASE_URL`, separados por coma, sin `https://` (`main.<id>.amplifyapp.com`). Vacía: no redirige |
| `SUPABASE_SERVICE_ROLE_KEY` | Servidor (runtime) | Supabase → *API Keys* → *Secret key* (`sb_secret_…`), copiada de panel a panel |
| `DISPATCH_SECRET` | Servidor (runtime) | `select encode(extensions.gen_random_bytes(32), 'hex');` en el SQL Editor |
| `ORS_MODE` / `ORS_API_KEY` | Servidor (runtime) | `live` / clave del portal de HeiGIT (openrouteservice) |
| `MP_MODE` / `MP_ACCESS_TOKEN` | Servidor (runtime) | `live` / *Access Token* de **Prueba** de la app «motoEnvios» (API de Orders, `F-13`) |
| `MP_WEBHOOK_SECRET` | Servidor (runtime) | Clave secreta que da MP al guardar el webhook |
| `WEBPUSH_MODE` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Servidor (runtime) | `live` / clave privada VAPID / `mailto:soporte@motoenvios.com.ar` desde `F-10` |
| `_LIVE_UPDATES` | Build | Lo crea Amplify al fijar Node 22 |

`DISPATCH_INTERNAL_URL` y `*_ALLOW_STUB` no se definen en Amplify. Las variables de servidor deben figurar en la lista de [amplify.yml](../amplify.yml); si se agrega una nueva, hay que sumarla ahí.

## Servicios externos (`T-008`)

- **OpenRouteService:** cuenta en el portal de HeiGIT (`openrouteservice.org/dev`); la clave aparece en el panel de la cuenta. La app usa `api.heigit.org` (`api.openrouteservice.org` está deprecado).
- **VAPID (Web Push):** `npx -y web-push generate-vapid-keys`. Si no hay terminal (CloudShell no está disponible en cuentas AWS nuevas en verificación), se generan en la consola del navegador, en una página `https`, con WebCrypto P-256 (pública = punto sin comprimir en base64url, privada = `d` del JWK); `web-push` las acepta. Las claves no pasan por el chat.
- **Mercado Pago (sandbox):** ver la sección [Mercado Pago con la API de Orders (F-13)](#mercado-pago-con-la-api-de-orders-f-13). Antes de `F-13` se usaba la app «motoMandado» con la API de Preferencias; su reembolso fallaba con `401 Unauthorized use of live credentials` porque no se usaba una cuenta vendedor de prueba (evidencia de `F-09` `T-008`).

## Deploy y acceso

- Deploy manual: *Overview* → rama `main` → *Redeploy this version* (o *Run build*). Se hace después de cada merge a `main` y de cada cambio de variables.
- Acceso: el spike usó contraseña; desde `T-006`/`T-008` el sitio es público (*Hosting* → *Access control* → `main` «Publicly viewable»). La URL no se difunde.

## Primer Administrador remoto (`DEC-11`, `T-007`)

En remoto no se ejecuta `seed.sql`. El primer Administrador se asigna a mano:

1. La persona del equipo entra a la app con su email y el código OTP. Al llegar a `/elegir-rol` **no elige ningún rol**.
2. En Supabase → *SQL Editor* → *New query*, el operador ejecuta (reemplazando `TU_EMAIL`):

   ```sql
   insert into public.perfiles (id, rol, nombre)
   select id, 'admin', 'Administrador'
   from auth.users
   where email = 'TU_EMAIL'
   on conflict (id) do update set rol = 'admin';
   ```

   `Success. No rows returned` es la respuesta normal.
3. Recargar la app y abrir `/admin`: debe mostrar *Resumen operativo* y *Sesión: Administrador*.

No hay otra vía para llegar a `admin`: el `INSERT` directo en `perfiles` está bloqueado por RLS, las RPC de alta sólo crean `comercio`, `particular` o `motociclista`, y el trigger `proteger_rol_perfil` rechaza (`42501`) cualquier cambio de rol hecho por un usuario autenticado que no sea admin.

## Despachador (`T-006`)

1. Generar el secreto (tabla de variables) y cargarlo en Amplify como `DISPATCH_SECRET`.
2. En el SQL Editor, en una query nueva:

   ```sql
   select public.configurar_despacho_interno(
     'https://main.<id>.amplifyapp.com/api/tareas/despachar',
     '<secreto>'
   );
   ```

   Debe devolver `true`. Borrar la query después, para que el secreto no quede guardado.
3. Deploy para que Amplify tome el secreto.
4. Comprobar (sólo lectura): `select status_code, left(content::text, 120), created from net._http_response order by created desc limit 5;`. Con trabajo pendiente, `pg_cron` llama cada minuto: `200 {"ok":true,…}` es correcto; `401 «Secreto de despacho inválido.»` indica que Amplify y la base tienen secretos distintos (o falta el deploy).

## Humo

Con un email del equipo y alias `+cliente` (Gmail entrega en la misma casilla, Supabase lo trata como otra cuenta):

1. Ingreso con OTP: llega el mail «Tu código de ingreso a motoMandado» y se entra a `/elegir-rol`.
2. *Quiero mandar algo* → cotizar un envío en Puerto Iguazú: sugerencias de direcciones, ruta en el mapa y precio (ORS real).
3. *Pagar y pedir moto* en una ventana de incógnito, con la tarjeta de prueba de MP y titular `APRO`: al volver, el envío queda `Buscando` y `public.pagos` tiene una fila `approved` (la crean el webhook o, desde `F-13`, la conciliación de la pantalla del envío; con cuentas de prueba sólo la conciliación, ver [Mercado Pago con la API de Orders](#mercado-pago-con-la-api-de-orders-f-13)). Pagar como invitado, sin iniciar sesión en Mercado Pago.
4. Admin (`/admin`): *Resumen operativo* carga; en *Liquidaciones → Reembolsos* aparecen los reembolsos y se pueden reintentar.
5. `net._http_response` con respuestas `200` del despachador.
6. `POST /api/health/dispatch` con el `DISPATCH_SECRET` correcto → `200`; con uno incorrecto → `401`.

Un envío pagado sin motociclista expira a los 10 minutos y encola un reembolso automático: es lo esperado.

## Rollback

- **App:** Amplify → rama `main` → historial de implementaciones → elegir una anterior → *Redeploy this version*. Si hubo cambios de variables, volver a dejarlas como estaban antes del deploy.
- **Base:** las migraciones son sólo hacia adelante. Un error se corrige con una migración nueva, no revirtiendo.
- **Secretos:** si un secreto se expone, se rota en su consola (Supabase, Brevo, HeiGIT, MP, VAPID o `DISPATCH_SECRET` con `configurar_despacho_interno`), se actualiza en Amplify y se hace deploy.

## Límites y costos

- **AWS:** la cuenta usa el plan gratuito nuevo de AWS, que sólo habilita `us-east-2` (São Paulo bloqueada). CloudShell no está disponible mientras AWS verifica una cuenta nueva (hasta 2 días). Revisar *Billing* → *Free tier* antes de abrir el piloto.
- **Supabase Free:** se pausa tras 7 días sin uso, y eso detiene `pg_cron` (despacho y expiraciones). Para reactivarlo: Supabase → proyecto → *Restore project* (o *Resume*), esperar a que quede *Active* y comprobar con el humo que `cron.job_run_details` vuelve a correr cada minuto. No incluye PITR. Realtime tiene tope gratuito.
- **Brevo Free:** tope diario de envíos de mail del plan gratuito.
- **Mercado Pago:** sólo credenciales de prueba. Para cobrar de verdad hace falta la cuenta del negocio, activar credenciales de producción y una feature aparte.
- **Tiles de OpenStreetMap:** no admiten uso comercial ni intensivo.
- **`pg_net`:** marcado en beta por Supabase.


## Dominio propio de la app `app.motoenvios.com.ar` (F-10)

La app vive en `https://app.motoenvios.com.ar`. La raíz `motoenvios.com.ar` y `www` son de la landing (sección siguiente). Todo en planes gratuitos.

### 1. Delegar el dominio a Cloudflare (`T-005`)

NIC Argentina no aloja registros DNS: sólo delega el dominio a servidores de nombres (`DEC-20`).

1. Cloudflare → *Agregar un dominio* → `motoenvios.com.ar` → plan **Free**. Seguir sin cambiar registros. Cloudflare muestra dos servidores de nombres (`*.ns.cloudflare.com`).
2. NIC Argentina (`nic.ar`) → *Mis dominios* → `motoenvios.com.ar` → *Delegar* → cargar los dos servidores de nombres de Cloudflare (sólo el *host*; IPv4/IPv6 vacíos).
3. Esperar a que Cloudflare marque la zona como **Activa** (minutos a horas). Comprobar con `dig NS motoenvios.com.ar +short`.

### 2. Conectar el subdominio en Amplify (`T-005`)

1. Amplify → app → *Hosting* → *Custom domains* → *Add domain* → `motoenvios.com.ar` → *Comprobar la disponibilidad* → elegir **«Configuración manual»** (no «Crear una zona alojada en Route 53»: crea una zona paga; si se creó por error, borrarla en Route 53 → *Zonas alojadas* antes de 12 h). Configurar **sólo** el subdominio `app` → rama `main`; desmarcar la raíz y `www` (son de la landing). Elegir certificado administrado por Amplify.
2. La consola muestra dos registros `CNAME`: el de verificación del certificado (`_xxxx…` → `…acm-validations.aws.`) y el de `app` → `…cloudfront.net`. Cargarlos en Cloudflare → *DNS* → *Registros* con **proxy desactivado (nube gris, «Sólo DNS»)**. En el nombre va sólo la parte anterior a `.motoenvios.com.ar`.
3. **No borrar nunca** el `CNAME` de verificación: sin él Amplify no renueva el certificado.
4. Esperar el estado *Available*. Comprobar con `curl -I https://app.motoenvios.com.ar` (`200` o `307` a `/ingresar`, certificado válido).

### 3. Email con el dominio (`T-006`)

- **Recibir:** Cloudflare → *Email* → *Email Routing* → activar y crear las reglas `soporte@` y `hola@` → casilla del equipo (verificar la casilla destino desde el correo que manda Cloudflare). Cloudflare agrega sus registros `MX` y un `TXT` SPF.
- **Enviar:** Brevo → *Configuración* → *Remitentes, dominio, IP* → *Dominios* → agregar `motoenvios.com.ar` (sin subdominio con marca, método **Manual**) → cargar en Cloudflare los registros que indique, todos «DNS only»: `TXT @` (código Brevo), `CNAME brevo1._domainkey` y `brevo2._domainkey` (DKIM) y `TXT _dmarc`. Con la zona activa: *Verificar registros* → *Autenticar dominio*. Crear el remitente `no-responder@motoenvios.com.ar`.
- **Un solo SPF:** si Brevo pide SPF, se agrega su `include:` al `TXT` SPF que creó Email Routing (por ejemplo `v=spf1 include:_spf.mx.cloudflare.net include:spf.brevo.com ~all`). Dos registros SPF invalidan ambos.
- **Supabase** → *Authentication* → *Emails* → *SMTP Settings*: *Sender email* `no-responder@motoenvios.com.ar`, *Sender name* `motoEnvios`. En *Email Templates*, pegar asunto y cuerpo de [supabase/templates/](../supabase/templates/) y de los asuntos de [supabase/config.jsonc](../supabase/config.jsonc).

### 4. Mudar la app al dominio (`T-007`), en este orden

1. Supabase → *Authentication* → *URL Configuration* → *Redirect URLs*: **agregar** `https://app.motoenvios.com.ar/**` (la URL vieja queda hasta el final).
2. Amplify → variables: `APP_BASE_URL=https://app.motoenvios.com.ar`, `APP_HOSTS_ANTERIORES=main.<id>.amplifyapp.com` (host viejo, sin `https://`), `VAPID_SUBJECT=mailto:soporte@motoenvios.com.ar`. Deploy manual confirmado por `@hemcaceres`.
3. Mercado Pago → app → *Webhooks*: URL `https://app.motoenvios.com.ar/api/mercadopago`. Si MP genera una clave secreta nueva, actualizar `MP_WEBHOOK_SECRET` y volver a desplegar.
4. SQL Editor: actualizar la URL de `private.despacho_config` con `public.configurar_despacho_interno(...)` (ver [Despachador](#despachador-t-006)), con `https://app.motoenvios.com.ar/api/tareas/despachar` y el mismo `DISPATCH_SECRET`.
5. Supabase → *Site URL*: `https://app.motoenvios.com.ar`.
6. Comprobar: ingreso por OTP, pago de prueba con webhook, humo del despachador y `curl -I https://main.<id>.amplifyapp.com/ingresar` → `308` a `https://app.motoenvios.com.ar/ingresar` (las rutas `/api/*` no redirigen).
7. Recién después de la aceptación (`T-008`), quitar la URL vieja de *Redirect URLs*.

Quien ya usaba la app desde la dirección vieja debe volver a ingresar, instalar la PWA y activar avisos desde `app.motoenvios.com.ar`.

### Volver atrás

Volver `APP_BASE_URL` a `https://main.<id>.amplifyapp.com`, borrar `APP_HOSTS_ANTERIORES` y desplegar; restaurar *Site URL*, webhook de Mercado Pago y `despacho_config`. El dominio puede quedar configurado sin uso.

## Landing `motoenvios.com.ar` (F-11)

Sitio estático aparte de la app ([F-11](../specs/F-11/spec.md), `DEC-19`). Código en [landing/](../landing/README.md); no usa secretos ni Supabase.

### Construir y ver localmente

```bash
node landing/build.mjs     # genera landing/dist/
node landing/test.mjs      # pruebas de contenido, enlaces, SEO y peso
npx http-server landing/dist -p 8099   # abrir http://127.0.0.1:8099/
```

Las zonas habilitadas se editan en [landing/zonas.json](../landing/zonas.json). Las variables `LANDING_*` están en [landing/README.md](../landing/README.md).

### Por qué no está en Amplify (`T-001`, 2026-12-13)

AWS rechazó crear una segunda app de Amplify: «Failed to create app. You have reached the maximum number of apps in this account». El plan gratuito de la cuenta admite una sola app, que es la de motoEnvios. La landing se publica en **Cloudflare Pages**, que es gratuito (decisión de `@hemcaceres`, `DEC-19`). El `amplify.yml` y la app de Amplify no cambian.

### Publicar en Cloudflare Pages

Requiere la cuenta de Cloudflare del equipo (la misma del DNS, `DEC-20`).

1. Cloudflare → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* → autorizar GitHub → repositorio `hemcaceres/mvpmoto`.
2. *Set up builds and deployments*:

   | Campo | Valor |
   |---|---|
   | Project name | `motoenvios` (la URL queda `https://motoenvios.pages.dev`) |
   | Production branch | `main` |
   | Framework preset | `None` |
   | Build command | `node build.mjs && node test.mjs` |
   | Build output directory | `dist` |
   | Root directory (advanced) | `landing` |

3. *Environment variables* (todas opcionales salvo `NODE_VERSION`):

   | Variable | Valor |
   |---|---|
   | `NODE_VERSION` | `22` |
   | `LANDING_APP_URL` | URL vigente de la app: hoy `https://main.d3eetjkveshnd5.amplifyapp.com`; con `F-10`, `https://app.motoenvios.com.ar` |
   | `LANDING_WHATSAPP` | número provisorio, sólo dígitos con `549…` (no se escribe en el repositorio ni en la evidencia) |
   | `LANDING_CONTACT_EMAIL` | `hola@motoenvios.com.ar`, cuando el reenvío de `F-10` funcione |
   | `LANDING_CF_ANALYTICS_TOKEN` | token del sitio en Cloudflare Web Analytics (ver abajo) |

4. *Save and Deploy*. Después, en *Settings* → *Builds* → *Build watch paths*: incluir sólo `landing/*` (así los cambios de la app no reconstruyen la landing).
5. Comprobar: el log del build muestra `F-11 landing: … casos OK` y `https://motoenvios.pages.dev` muestra la landing. Cada push a una rama con cambios en `landing/` genera una vista previa `https://<rama>.motoenvios.pages.dev`.

Publicación: al mergear en `main` la landing se publica sola (cada merge lo decide `@hemcaceres`). Para volver atrás: *Deployments* → elegir uno anterior → *Rollback to this deployment*. Un cambio de variable requiere *Retry deployment*.

### Medición con Cloudflare Web Analytics

Cloudflare → *Analytics & Logs* → *Web Analytics* → *Add a site* → `motoenvios.com.ar` → elegir el fragmento JavaScript. Copiar sólo el valor de `token` del fragmento a `LANDING_CF_ANALYTICS_TOKEN` en Pages y volver a desplegar. Es gratuito y no usa cookies. Sin esa variable, la página no carga ningún script.

### Dominio raíz y `www` (`T-007`, después de `F-10`)

Requiere que `F-10` haya delegado `motoenvios.com.ar` a Cloudflare y que la zona esté activa.

1. Pages → proyecto `motoenvios` → *Custom domains* → *Set up a custom domain* → `motoenvios.com.ar`. Cloudflare crea el registro y el certificado.
2. `www`: en DNS, registro `CNAME www → motoenvios.com.ar` con proxy activado (nube naranja). En *Rules* → *Redirect Rules* → plantilla *Redirect from WWW to root*, con código `301`.
3. Cambiar `LANDING_APP_URL` a `https://app.motoenvios.com.ar` y volver a desplegar.
4. Comprobar con `curl -I http://motoenvios.com.ar` y `curl -I https://www.motoenvios.com.ar` (ambos redirigen a `https://motoenvios.com.ar/`) y `curl -I https://motoenvios.com.ar` (`200`).

## Mercado Pago con la API de Orders (F-13)

El cobro usa Checkout Pro via la **API de Orders** (`DEC-23`): la app crea una Order (`POST /v1/orders`), redirige al `checkout_url`, el webhook consulta la Order (`GET /v1/orders/{id}`) y el despachador reembolsa con `POST /v1/orders/{id}/refund`. Sólo credenciales de prueba hasta producción.

### 1. App de prueba en Mercado Pago

1. [Tus integraciones](https://www.mercadopago.com.ar/developers/panel/app) → *Crear aplicación*: nombre `motoEnvios`, *Pagos online*, *Desarrollo propio*, *Checkout Pro*, **API de Orders** (la que ofrece por defecto). También se puede crear con el conector de Mercado Pago (`create_application`, producto `checkout_pro`).
2. La app trae una **cuenta vendedor de prueba** y una **compradora de prueba** de Argentina (*Credenciales* → entorno *Prueba* → *Cuenta de prueba*, y *Cuentas de prueba*). Las credenciales de prueba de la app (empiezan con `APP_USR-`) son las de la cuenta vendedor de prueba: con ellas se cobra y se reembolsa en sandbox.
3. *Webhooks* → *Configurar notificaciones*: URL `https://app.motoenvios.com.ar/api/mercadopago` (modo de prueba y productivo), evento **Order (Mercado Pago)**. Guardar y copiar la **clave secreta**.

### 2. Variables en Amplify y despliegue

En Amplify → app → *Hosting* → *Environment variables* (rama `main`) cambiar **en el mismo despliegue que el código de `F-13`**:

| Variable | Valor |
|---|---|
| `MP_ACCESS_TOKEN` | *Access Token* de **Prueba** de la app «motoEnvios» |
| `MP_WEBHOOK_SECRET` | Clave secreta del webhook de la app «motoEnvios» |

`MP_MODE` sigue en `live`. En Supabase (SQL Editor) aplicar la migración `supabase/migrations/0025_mp_orders.sql` **antes** del despliegue (sólo agrega columnas y un trigger; el código viejo sigue andando con ella).

### 3. Probar con las cuentas de prueba

1. Abrir `https://app.motoenvios.com.ar` en una ventana de incógnito e ingresar como Particular de prueba.
2. Crear un Envío y tocar «Pagar». En el checkout de Mercado Pago **no iniciar sesión**: elegir *Tarjeta* y pagar **como invitado** con una [tarjeta de prueba](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/integration-test/test-purchase-with-card) (por ejemplo Mastercard `5031 7557 3453 0604`, vencimiento `11/30`, código `123`, DNI `12345678`): titular `APRO` para aprobar, `OTHE` para rechazar. Con la sesión de la compradora de prueba iniciada, Mercado Pago ignora el titular y aprueba siempre (visto en `T-007`). Si la ventana normal tiene la sesión de Mercado Pago de una cuenta real, abrir el checkout en incógnito.
3. **Sin avisos con cuentas de prueba:** con el vendedor de prueba Mercado Pago no envía el aviso `order` (el monitor de *Webhooks* de la app queda vacío). El pago se registra por la **conciliación**: al volver del checkout, la pantalla del Envío consulta la Order (al entrar y cada 10 s, hasta 6 veces, mientras está «Pendiente de pago»). Hay que volver a la app (*Volver al sitio*) y quedarse en la pantalla del Envío unos segundos. Con credenciales productivas el aviso debe comprobarse antes de cobrar de verdad.
4. Reembolso por pago tardío: abrir el checkout del Envío y, **sin pagar todavía**, forzar el vencimiento en el SQL Editor (lo que se hizo en `T-007`; el Envío debe tener al menos 1 minuto de creado):

   ```sql
   begin;
   update public.config set expiracion_pendiente_pago_minutos = 1 where id = 1;
   select public.expirar_envios();
   update public.config set expiracion_pendiente_pago_minutos = 30 where id = 1; -- valor anterior
   commit;
   ```

   Después pagar con `APRO` y volver a la app: al abrir el Envío **cancelado**, la conciliación detecta el pago tardío y el despachador reembolsa el total (`pagos.es_tardio = true`, `reembolsos.estado = 'aprobado'`).
5. Reembolso parcial: pagar un Envío, que un Motociclista lo acepte y cancelarlo como Particular aceptando el Cargo. Se devuelve el pago menos el Cargo. El Motociclista de prueba necesita ubicación en Puerto Iguazú (en Chrome: *DevTools* → *Sensors* → *Location*, por ejemplo `-25.61589`, `-54.57326`, con la ubicación habilitada en el sistema y en el sitio).

Consultas útiles (sin datos personales):

```sql
select estado, estado_detalle, monto_centavos, mp_order_id is not null as tiene_order, creado_en
from public.pagos order by creado_en desc limit 5;

select r.motivo, r.estado, r.monto_centavos, r.mp_refund_id is not null as tiene_refund, r.error_detalle
from public.reembolsos r order by r.creado_en desc limit 5;
```

### Volver atrás

Desplegar el commit anterior a `F-13` con `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` de la app «motoMandado». La migración `0025` puede quedar: el código viejo no usa sus columnas. Los pagos hechos con Orders quedan registrados, pero sus reembolsos automáticos fallarían con el código viejo (reembolsarlos a mano en Mercado Pago).

## Google Maps Platform (F-15, `DEC-25`)

Google Maps reemplaza a OpenStreetMap/OpenRouteService como proveedor principal para el buscador de direcciones con altura, mapas de envío, editor de zonas y cálculo de rutas (`computeRoutes`). OpenStreetMap + OpenRouteService quedan como respaldo automático.

### 1. Proyecto, facturación y APIs en Google Cloud

1. En [Google Cloud Console](https://console.cloud.google.com/), crear un proyecto propio (por ejemplo `motoenvios-prod`) y vincularle una cuenta de facturación con tarjeta.
2. En *APIs y servicios → Biblioteca*, habilitar **únicamente** las 3 APIs necesarias:
   - **Maps JavaScript API**
   - **Places API (New)**
   - **Routes API**
3. **Sin tope diario:** no configurar límites diarios de cuotas en Google Cloud (el control de costo del piloto se hace en la app al llegar a 9.500 usos/mes por servicio).
4. En *Facturación → Presupuestos y alertas*, crear una alerta mensual desde **US$ 1** con notificación por correo electrónico al equipo como segundo aviso.

### 2. Claves restringidas

Crear dos claves distintas en *APIs y servicios → Credenciales*:

1. **Clave del navegador (`NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`):**
   - *Restricciones de aplicación:* **Sitios web** → agregar `https://app.motoenvios.com.ar/*` (y `http://127.0.0.1:3000/*` sólo si se prueba en local).
   - *Restricciones de API:* **Maps JavaScript API**.
2. **Clave del servidor (`GOOGLE_MAPS_SERVER_KEY`):**
   - *Restricciones de aplicación:* **Ninguna** (o IPs de salida si se usan IPs fijas; Amplify SSR usa IPs dinámicas).
   - *Restricciones de API:* **Places API (New)** y **Routes API**.

### 3. Variables de entorno (Amplify) y Brevo

Agregar en Amplify → *Environment variables* (rama `main`):

| Variable | Valor |
|---|---|
| `GOOGLE_MAPS_MODE` | `live` (`stub` en local/CI) |
| `GOOGLE_MAPS_SERVER_KEY` | Clave del servidor (restringida a Places API New y Routes API) |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | Clave del navegador (restringida por dominio `app.motoenvios.com.ar`) |
| `BREVO_API_KEY` | Clave API v3 de Brevo (*SMTP & API → API Keys*) para enviar el aviso al llegar a 9.500 |
| `BREVO_SENDER_EMAIL` | `no-responder@motoenvios.com.ar` |
| `BREVO_SENDER_NAME` | `motoEnvios` |

### 4. Migración, encendido y verificación

1. Aplicar `supabase/migrations/0032_f15_google_maps.sql` en Supabase remoto **antes** del despliegue.
2. Desplegar en Amplify (`usar_google_maps` arranca apagado en `false`; `respaldo_al_limite_gratis` arranca encendido en `true`).
3. En `/admin/configuracion`, activar **«Usar Google Maps»** y verificar:
   - Búsqueda de direcciones con altura (ej. «Ruiz de Montoya 963, Posadas») y selección de pin.
   - Carga del mapa de Google en Nuevo envío, Seguimiento, Motociclista y Editor de zonas, y que la tabla de uso mensual sume en `/admin/configuracion`.
   - Al apagar «Usar Google Maps», la app vuelve a Leaflet/OSM + OpenRouteService.

