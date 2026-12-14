# F-10 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-10` (cambio de marca a «motoEnvios» y dominio propio). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-12 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Relevó dónde aparece el nombre y qué depende del dominio, y redactó la propuesta de [spec.md](spec.md) (`AC-001`..`AC-009`) y [tasks.md](tasks.md) (`T-001`..`T-009`), con las propuestas `DEC-18`, `DEC-20` y `DEC-21` en [decisions.md](../../docs/decisions.md). Contrato pendiente de aprobación; sin código, configuración ni despliegue. |
| 2026-12-12 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Registró las respuestas de `@hemcaceres` en conversación: nombre «motoEnvios» (`DEC-18`), DNS en Cloudflare Free (`DEC-20`) y email con dominio propio (recepción por Cloudflare Email Routing, envío por Brevo). Agregó que la descripción de marca no nombre una ciudad. Sigue abierta `DEC-21` (quién implementa). |
| 2026-12-12 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` corrigió la grafía a «motoEnvios» (camel case con `m` minúscula); se actualizó en spec, tareas, catálogo y `DEC-18`. |
| 2026-12-12 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` aceptó el título «motoEnvios — Envíos y mandados en moto» y que la mudanza de dominio espere a cerrar `F-09`. Registrado en «Preguntas resueltas» 4 y 5. |
| 2026-12-12 | Revisión independiente (`P-06`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, no redactó la spec) | Dictamen `APROBABLE CON CAMBIOS MENORES` en el PR #30 @ `0b97306`, sin bloqueantes: `VER-F10-01` (descartadas incluía el nombre elegido), `VER-F10-02` (`DEC-21` ofrecía a Fernando, en contradicción con `DEC-17`), `VER-F10-03` (descripción del PR desactualizada) y sugerencias `VER-F10-04`..`07`. CI en verde en ese head. |
| 2026-12-12 | Aprobación | Owner | `@hemcaceres` | Mergeó el PR #30 en `main` (`6dc04d4`) con el head `0b97306`. Contrato aprobado; sin implementación ni despliegue. |
| 2026-12-12 | Correcciones de spec (`P-07`) | Analyst | Agente revisor de `@hemcaceres` (Claude Code) | Por pedido de `@hemcaceres` («Fer no va a poder tomar tareas, solucioná todo vos»), en el PR #31: corrige `VER-F10-01` («MotoEnvios» descartada), `VER-F10-02` (`DEC-21` decidida: implementa el equipo de `@hemcaceres`; pregunta abierta pasada a resuelta 6) y `VER-F10-04` (resultado de `AC-003` bajo la condición del OTP). `VER-F10-03` queda superado por el merge. `VER-F10-05`..`07` quedan para la implementación. Como estas correcciones las hizo el mismo agente que revisó, las revisó otro agente independiente en el PR #31 (`REV-F11-*`). |
| 2026-12-13 | Implementación (`P-03`) | Leader / Developer | Agente de `@hemcaceres` (Claude Code) | Implementó `T-001` (`lib/marca.ts`, textos visibles, PWA, push, preferencia de Mercado Pago, plantillas y asuntos de email), `T-002` (`lib/config/redireccion.ts` y `proxy.ts`, variable `APP_HOSTS_ANTERIORES` en `amplify.yml` y `.env.example`) y `T-003` (documentación y sección «Dominio propio» de `docs/despliegue.md`). Autocontrol, no revisión independiente. Sin despliegue ni cambios de consola. |

## Hallazgos de discovery (2026-12-12)

Observados leyendo `main` @ `69c69de`. No hubo ejecución de pruebas.

- **Apariciones del nombre:** `grep -rniI -E "moto ?mandado|motomandado"` fuera de `node_modules` y `.git` lo encuentra en unos 60 archivos. En código y configuración: `app/layout.tsx`, `app/manifest.ts`, `components/app-shell.tsx`, `app/ingresar/ingresar-form.tsx`, `app/elegir-rol/elegir-rol-flow.tsx`, `app/(admin)/admin/page.tsx`, el comprobante, los textos del coatí, `public/sw.js`, `modules/despacho/index.ts`, `modules/pagos/actions.ts`, `supabase/config.jsonc` y `supabase/templates/*.html`. El resto son pruebas (emails sintéticos `*.motomandado.test` y textos visibles), documentación e historia.
- **Identificadores internos:** clases CSS `motomandado-*` (mapa y editor de zona), `tag` y tipo de mensaje del service worker, nombre del paquete, `VAPID_SUBJECT` por defecto y host del stub de Web Push. No los ve una persona; se excluyen (ver spec), salvo `VAPID_SUBJECT` real en Amplify.
- **Menciones de Puerto Iguazú (2026-12-12):** `@hemcaceres` aclaró que la marca apunta a toda Argentina. `grep -rniI iguaz` en `app/`, `components/`, `modules/` y `README.md` las encuentra en la descripción de marca (`app/layout.tsx`, `app/manifest.ts`, `README.md`), que pasa a ser neutra en esta feature, y en textos operativos y el centro del mapa, que quedan para una feature futura de varias ciudades.
- **Ícono:** `public/icon.svg` no tiene texto (`grep -c "<text"` → 0).
- **URLs:** `F-09` ya centralizó la URL pública en `APP_BASE_URL` ([lib/config/app-env.ts](../../lib/config/app-env.ts)), que alimenta `back_urls`, `notification_url` y el despacho. El `matcher` de [proxy.ts](../../proxy.ts) ya excluye `/api/mercadopago`, `/api/tareas/despachar` y `/api/health/dispatch`.
- **DNS en NIC Argentina:** dato externo consultado el 2026-12-12 en una búsqueda web (guía de Hostinger para dominios `.ar` y foro de Shopify). NIC Argentina no ofrece zona DNS propia; sólo se delega a servidores de nombres. Clasificación: **inferido**, a confirmar en el panel de NIC Argentina en `T-005`.
- **Amplify con DNS de terceros:** dato externo consultado el 2026-12-12 en la guía de usuario de AWS Amplify («Adding a custom domain managed by a third-party DNS provider»). La verificación es manual con un `CNAME` que indica la consola, y si ese registro se borra el certificado no se renueva. Clasificación: **comprobado en documentación**, no en la consola.

## Implementación `T-001`..`T-003` (2026-12-13)

Rama `claude/project-thread-xxmzh5` sobre `main` @ `79bc266`. Comandos en el entorno del agente (Node 22, sin Supabase). Autocontrol del implementador.

- **AC-001 / AC-002 / AC-006 — `npx tsx tests/f10-marca.test.ts`:** `F-10 marca y redirección: 16 casos OK`. Cubre nombre exacto y título, título/descripción/manifest sin ciudad, `short_name` ≤ 12, título por defecto del service worker, `grep` sin «motoMandado» visible en `app/`, `components/`, `modules/`, `integrations/`, `lib/`, `public/`, `supabase/templates/`, `supabase/config.jsonc`, `proxy.ts` y `README.md` (salvo los identificadores internos excluidos por la spec), y la regla de redirección: host viejo → `308` con path y query, mayúsculas/puerto, `x-forwarded-host` múltiple, dominio nuevo, host desconocido, `/api/*`, `/apix`, `APP_ENV=local`, variable vacía, rollback (host viejo = `APP_BASE_URL`) y host ausente. Un primer intento falló por `README.md:1:# motoMandado`, antes de actualizar el README (`T-003`); la prueba detecta lo que debe.
- **Regresión local:** `npx tsx tests/f09-config.test.ts` (24 casos OK), `npm run typecheck` y `npm run lint` (exit 0), `npm run build` OK y `npx tsx tests/f09-bundle-secrets.ts` (0 coincidencias). Las suites con Supabase y E2E corren en CI (`T-004`).
- **Ajuste de diseño:** la redirección usa la lista explícita `APP_HOSTS_ANTERIORES` en lugar de «cualquier host distinto de `APP_BASE_URL`», para no entrar en bucle si Amplify entrega un host interno. Mismo comportamiento contratado (`AC-006`); se aclaró en la spec.
- **Pendiente:** comprobación real de `AC-001`..`AC-007` sobre `app.motoenvios.com.ar` (`T-005`..`T-008`) y revisión independiente (`T-009`).

## Regresión `T-004` y DNS `T-005` (2026-12-13)

- **AC-008:** CI `pr-checks` en verde sobre `5e12386` (PR #44): «Tipos, lint y build» y «Supabase local, RPC/RLS y E2E» en `success` ([run 49134567295](https://github.com/hemcaceres/MVPMOTO/actions/runs/49134567295)).
- **T-005 (procedimiento manual, `@hemcaceres` guiado por su agente):** zona `motoenvios.com.ar` creada en Cloudflare plan Free, sin registros previos; servidores de nombres asignados `arvind.ns.cloudflare.com` y `brenda.ns.cloudflare.com`. En NIC Argentina → *Mis dominios* → *Delegaciones* se cargaron esos dos hosts sin IPv4/IPv6 y se ejecutaron los cambios; el listado muestra «Delegado: SI» (capturas compartidas por `@hemcaceres` en conversación; no contienen secretos). Confirma el dato inferido de discovery: NIC Argentina sólo delega. El entorno del agente no puede consultar DNS públicos (red restringida); la activación se comprueba en Cloudflare.
- **T-005 (continuación, 2026-12-13):** en Amplify → *Dominios personalizados* el primer intento eligió por defecto «Crear una zona alojada en Route 53» y AWS creó la zona `motoenvios.com.ar` (2 registros, `NS` y `SOA`), con costo mensual si queda más de 12 h. No se guardó el dominio en Amplify; `@hemcaceres` borró esa zona en Route 53 el mismo día (mensaje «se ha eliminado correctamente», 0 zonas). Segundo intento con **«Configuración manual»**, raíz excluida, sólo `app` → `main` y certificado administrado por Amplify. Lección agregada a la guía: elegir siempre «Configuración manual».
- **Registros cargados en Cloudflare (todos «DNS only»), 2026-12-13:** `CNAME _4b7d…9e` → `_9ba6…acm-validations.aws.` (verificación del certificado), `CNAME app` → `du86d76go9mho.cloudfront.net`, `CNAME brevo1._domainkey` → `b1.motoenvios-com-ar.dkim.brevo.com`, `CNAME brevo2._domainkey` → `b2.motoenvios-com-ar.dkim.brevo.com`, `TXT _dmarc` (`v=DMARC1; p=none; rua=…@dmarc.brevo.com`) y `TXT @` con el código de verificación de Brevo. Brevo no pidió SPF. Zona aún «pending» en Cloudflare; Amplify en «Verificando la propiedad del dominio».
- **2026-12-13 14:10 ART:** Cloudflare marcó la zona `motoenvios.com.ar` como «Active». Brevo verificó los 4 registros (código, 2 DKIM, DMARC) y mostró «Tu dominio se ha autentificado». Remitente `motoEnvios <no-responder@motoenvios.com.ar>` verificado en Brevo (DKIM y DMARC en verde). Cloudflare Email Routing activado (3 MX + SPF de Cloudflare agregados por el asistente, sin tocar registros de Brevo); destino verificado = Gmail del equipo; reglas `soporte@` y `hola@` activas; catch-all apagado. Prueba de recepción OK 2026-12-13 15:01 ART: mail externo a `hola@` llegó al Gmail del equipo (en Spam la primera vez; se marcó «No es spam» + filtro). Amplify: `app.motoenvios.com.ar` → `main` en estado «Disponible», certificado administrado por Amplify (15:05 ART).

## Mudanza al dominio (`T-007`), 2026-12-13

- Supabase SMTP: remitente `no-responder@motoenvios.com.ar`, nombre `motoEnvios`; asuntos y títulos de las plantillas *Magic Link* y *Confirm signup* cambiados a motoEnvios (`@hemcaceres`, 15:08–15:11 ART).
- Supabase *Redirect URLs*: agregada `https://app.motoenvios.com.ar/**` (la vieja sigue hasta `T-008`). *Site URL* sin cambiar todavía.
- Amplify variables: `APP_BASE_URL=https://app.motoenvios.com.ar`, `APP_HOSTS_ANTERIORES=main.d3eetjkveshnd5.amplifyapp.com`, `VAPID_SUBJECT=mailto:soporte@motoenvios.com.ar`.
- PR #44 mergeado por `@hemcaceres` (`dae8e49`); implementación 6 de `main` lanzada a mano 15:19 ART. `https://app.motoenvios.com.ar/ingresar` muestra la pestaña «motoEnvios — Envíos y mandados en moto» y «Ingresá a motoEnvios».
- `private.despacho_config`: el agente ejecutó con el conector `configurar_despacho_interno('https://app.motoenvios.com.ar/api/tareas/despachar', <secreto ya guardado>)` → `true`, leyendo el secreto existente dentro de la misma consulta (no salió de la base). `actualizado_en` 18:23:39Z.
- Mercado Pago → *Webhooks* → modo de prueba: URL `https://app.motoenvios.com.ar/api/mercadopago`, evento *Pagos*; clave secreta sin regenerar (`@hemcaceres`, 15:27 ART).
- Supabase *Site URL*: `https://app.motoenvios.com.ar` (15:29 ART).
- **AC-003 (ingreso):** 15:30 ART `@hemcaceres` pidió el código en `app.motoenvios.com.ar`; llegó a Recibidos (no spam) como «motoEnvios <no-responder@motoenvios.com.ar>», asunto «Tu código de ingreso a motoEnvios», título «Tu código para entrar a motoEnvios». Entró al panel Administrador en `app.motoenvios.com.ar/admin` («motoEnvios — Panel Administrador»).
- **AC-006 (dirección vieja), curl desde el agente 18:33Z:** `GET https://main.d3eetjkveshnd5.amplifyapp.com/ingresar?x=1` → `308` a `https://app.motoenvios.com.ar/ingresar?x=1`; `/` → `308` a `https://app.motoenvios.com.ar/`; `/api/mercadopago` y `/api/tareas/despachar` → `405` sin redirección (GET no admitido; prueba de que `/api/*` no redirige). El entorno del agente no puede abrir `app.motoenvios.com.ar` (política de red), así que AC-005 se comprueba en el teléfono.
- `disparar_despachador_outbox()` → `false` (sin tareas pendientes); el despacho con la URL nueva se comprueba con el pago de prueba de `T-008`.

## Aceptación en teléfono (`T-008`), 2026-12-13

`@hemcaceres` en su Android (Moto g06, Chrome), cuenta de cliente de prueba (alias `+cliente`). Capturas enmascaradas (email, teléfono y fondo de pantalla fuera).

- **AC-005:** la app abre en `https://app.motoenvios.com.ar` en el teléfono con certificado válido ([captura](artifacts/ac005-telefono-app-dominio-cliente.png)).
- **AC-002:** desinstalada la PWA vieja, se instaló desde Chrome; ícono y nombre «motoEnvios» en la pantalla de inicio ([recorte](artifacts/ac002-telefono-icono-motoenvios.png)).
- **AC-001:** pantallas de cliente y de Administrador con el nombre nuevo (capturas anteriores y [envío](artifacts/ac004-telefono-envio-buscando.png)).
- **AC-004 / AC-007:** avisos reactivados en la PWA nueva ([captura](artifacts/ac004-telefono-avisos-activos.png)). Pedido de prueba pagado en sandbox con comprador de prueba: `pagos` último registro `approved` 20:06:54Z; `tareas_salientes` `push_cliente` → `hecha` 20:07:00Z; `net._http_response` 20:07:00Z → `200 {"ok":true,"data":{"tomadas":1,"completadas":1,"reintentadas":0,"fallidas":0,…}}` desde la URL nueva de `despacho_config`. Notificación «¡Pago acreditado!» recibida con origen «motoEnvios · app.motoenvios.com.ar» ([captura](artifacts/ac004-telefono-push-pago-acreditado.png)).
- El pedido queda «Buscando» y expirará; su reembolso automático fallará por la limitación ya aceptada de la cuenta de prueba de Mercado Pago (ver `F-09`), no por `F-10`.
- 17:09 ART `@hemcaceres` quitó `https://main.d3eetjkveshnd5.amplifyapp.com/**` de *Redirect URLs*: queda sólo `https://app.motoenvios.com.ar/**`; *Site URL* `https://app.motoenvios.com.ar`.
- **Pendiente:** revisión independiente `T-009`.


## Revisión independiente `P-06` (`T-009`), 2026-12-13

Rol: Verifier. Agente revisor de `@hemcaceres` (Claude Code), hilo distinto del implementador; no escribió código ni configuró consolas de `F-10`. Revisado: PR #44 mergeado (`main` @ `dae8e49`), PR #46 @ `a43f1ee` (evidencia), `spec.md`, `tasks.md`, `evidence.md` y la sección «Dominio propio» de `docs/despliegue.md`. Comprobaciones propias entre 20:10 y 20:40 UTC; el entorno del revisor no puede abrir `app.motoenvios.com.ar` (política de red), sí la URL vieja de Amplify, el conector de Supabase, la API de Mercado Pago en modo prueba y el Gmail del equipo (sólo lectura de cabeceras).

### Comprobaciones del revisor

- **Código y pruebas (`main` @ `dae8e49`):** `npx tsx tests/f10-marca.test.ts` → 16 casos OK; `tests/f09-config.test.ts` → 24 OK; `npm run typecheck` y `npm run lint` → exit 0. CI `pr-checks` sobre `dae8e49` en `success` (run 49145794717, ambos jobs). `lib/marca.ts` es la única fuente; `layout.tsx`, `manifest.ts`, pantallas, `modules/pagos/actions.ts` (título del ítem) y `modules/despacho/index.ts` (título por defecto) la usan; `public/sw.js` y las plantillas llevan el texto directo, como pide la spec.
- **`grep -rniE "moto ?mandado"`** en `app/ components/ modules/ integrations/ lib/ public/ supabase/templates/ supabase/config.jsonc README.md proxy.ts`: sólo clases CSS `motomandado-*` y el `VAPID_SUBJECT` sintético por defecto (`*.motomandado.test`), ambos excluidos por la spec.
- **Redirección (`proxy.ts`, `lib/config/redireccion.ts`):** lista explícita `APP_HOSTS_ANTERIORES`, nunca en `local` ni `/api/*`, nunca al host de `APP_BASE_URL`; el destino usa siempre el origen de `APP_BASE_URL`, así que no hay redirección abierta aunque el cliente mande otro `X-Forwarded-Host`.
- **AC-006, `curl` real contra la URL vieja (20:2x UTC):** `GET /ingresar?x=1` → `308` a `https://app.motoenvios.com.ar/ingresar?x=1`; `GET /` → `308` a `https://app.motoenvios.com.ar/`; `POST /api/mercadopago` y `POST /api/tareas/despachar` sin firma → `401`, sin redirección (lo que exige el AC). `/manifest.webmanifest` → `200` con `name`/`short_name` «motoEnvios» y descripción sin ciudad (AC-002, parte técnica).
- **AC-001, pantalla de ingreso:** misma implementación servida con `X-Forwarded-Host: app.motoenvios.com.ar` (no redirige) en Chromium 390×844: título de pestaña «motoEnvios — Envíos y mandados en moto», descripción «Pedí un envío en moto y seguilo en vivo.», encabezado «Ingresá a motoEnvios», sin «motoMandado» ([captura](artifacts/ac001-revisor-ingresar-390.png)).
- **AC-003, cabeceras del OTP** (mensaje del 2026-12-13 18:35:49Z a la cuenta de cliente de prueba, leído en el Gmail del equipo; sin código ni direcciones personales): `From: "motoEnvios" <no-responder@motoenvios.com.ar>`, asunto «Tu código de ingreso a motoEnvios», `Authentication-Results: dkim=pass header.i=@motoenvios.com.ar header.s=brevo1; spf=pass smtp.mailfrom=<rebote de Brevo en sender-sib.com>; dmarc=pass (p=NONE) header.from=motoenvios.com.ar`. En Recibidos, no en spam.
- **AC-003, reenvío:** en el Gmail del equipo hay un mensaje externo a `hola@motoenvios.com.ar` (18:01Z). No hay ninguno a `soporte@motoenvios.com.ar`, que es la dirección que nombra el AC (ver `REV-F10-R01`).
- **AC-004, Mercado Pago (API de pagos, modo prueba):** el último pago (`pagos` `approved` 20:06:54Z, sin duplicado ni monto divergente) tiene `description` e ítem «motoEnvios — Comida» y `notification_url` `https://app.motoenvios.com.ar/api/mercadopago`; el Envío está en `buscando`. Reemplaza la captura del checkout prevista: el dato es el mismo que muestra el checkout.
- **AC-004 / AC-007, despacho:** `private.despacho_config.dispatch_url` = `https://app.motoenvios.com.ar/api/tareas/despachar` (actualizado 18:23:39Z); última respuesta en `net._http_response` 20:07:00Z → `200 {"ok":true,…"completadas":1…}`.
- **AC-002 / AC-004 / AC-005, capturas del teléfono del PR #46:** ícono «motoEnvios» en la pantalla de inicio, push «¡Pago acreditado!» con origen «motoEnvios · app.motoenv…», app abierta en `app.motoenvios.com.ar` y Envío «Buscando». Coinciden con lo declarado.
- **AC-008:** CI en verde sobre el sha del PR de implementación y sobre el merge.
- **AC-009 (guía):** la sección «Dominio propio» sigue el orden de la spec, sin secretos ni rutas locales, y coincide con lo configurado (Configuración manual en Amplify, «DNS only», Brevo sin SPF propio, Email Routing con su SPF, variables, webhook, `despacho_config`, Site URL). Ver `REV-F10-O01`.

### Dictamen: **Aprobado con observaciones**

Sin defectos en el código. Para pasar `F-10` a Verificada faltan tres comprobaciones cortas de `@hemcaceres`:

- **REV-F10-R01 (AC-003):** mandar un email desde una cuenta externa a `soporte@motoenvios.com.ar` y confirmar que llega a la casilla del equipo (sólo se probó `hola@`).
- **REV-F10-R02 (T-008):** quitar `https://main.d3eetjkveshnd5.amplifyapp.com/**` de *Redirect URLs* en Supabase y confirmarlo (el revisor no puede leer esa configuración con el conector).
- **REV-F10-R03 (AC-001):** dos capturas del teléfono en `app.motoenvios.com.ar`: panel de Administrador y comprobante de un Envío (el AC lista esas pantallas y la evidencia no tiene captura de ellas; el código las cubre con `MARCA`).

Observaciones que no impiden aceptar:

- **REV-F10-O01 (AC-009):** «Volver atrás» no dice que, si ya se quitó la URL vieja de *Redirect URLs* (paso 7), hay que volver a agregarla. Una línea en la guía.
- **REV-F10-O02 (AC-005):** el revisor no pudo consultar DNS ni el certificado del dominio nuevo desde su entorno; se apoya en el estado «Disponible» de Amplify y la captura del teléfono. La permanencia del `CNAME` de verificación de ACM conviene mirarla una vez en Cloudflare.
- **REV-F10-O03:** el SPF que pasa es el del dominio de rebote de Brevo, no alineado con `motoenvios.com.ar`; DMARC pasa por DKIM. Suficiente con `p=none`; a revisar si algún día se endurece DMARC.
- **REV-F10-O04:** en el PR #46 el job «Supabase local, RPC/RLS y E2E» quedó `cancelled` (sólo documentación; no afecta AC-008, que se mide sobre el código).

Al cerrar `R01`..`R03`, el revisor confirma el cierre (sin repetir la revisión) y el Leader pasa `F-10` a Verificada en el catálogo. El revisor no tocó `specs/index.md`.
- **2026-12-13 20:15 UTC, `REV-F10-R02`:** el hilo implementador informa que `@hemcaceres` quitó la URL vieja de *Redirect URLs* a las 20:10 UTC y quedó sólo `https://app.motoenvios.com.ar/**`. El revisor no puede leer esa configuración con el conector; lo toma como cerrado con la palabra de `@hemcaceres` y lo confirma junto con `R01` y `R03`.

### Cierre de pendientes de la revisión (2026-12-14)

Rol: Verifier, mismo agente revisor.

- **REV-F10-R01 (AC-003), cerrado:** `@hemcaceres` mandó desde una cuenta externa un email a `soporte@motoenvios.com.ar` (creado 2026-12-13 23:00 ART) y llegó a la casilla del equipo a los 14 s. La vista «Mensaje original» de Gmail muestra SPF, DKIM y DMARC en `PASS` (captura compartida en conversación; no se versiona porque contiene direcciones personales).
- **REV-F10-R02 (T-008), cerrado:** URL vieja quitada de *Redirect URLs* el 2026-12-13 20:10 UTC (ver arriba).
- **REV-F10-R03 (AC-001), panel de Administrador:** capturas del teléfono en `app.motoenvios.com.ar`, «motoEnvios · Panel Administrador» y «Estado en tiempo real de motoEnvios en Puerto Iguazú» ([parte 1](artifacts/ac001-telefono-admin-resumen.png), [parte 2](artifacts/ac001-telefono-admin-resumen-2.png)). La mención de Puerto Iguazú es un texto operativo excluido por la spec. Sin «motoMandado».
- **REV-F10-R03 (AC-001), comprobante, cerrado (2026-12-14 02:20 UTC):** el comprobante sólo existe para Envíos entregados y la cuenta de prueba no tenía ninguno. `@hemcaceres` eligió hacer un envío completo: alta de un Motociclista de prueba (alias `+moto`, datos inventados) en Chrome de escritorio con la ubicación simulada en el origen (DevTools → *Sensors*), pedido y pago sandbox desde el teléfono como cliente, oferta recibida, aceptada, retiro, entrega con PIN. En la base: Envío `entregado` 02:20:55Z, pago `approved`, 2 `movimientos` de liquidación. Comprobante en el teléfono con encabezado «motoEnvios», estado «Entregado», sin «motoMandado» ([captura](artifacts/ac001-telefono-comprobante.png)). La captura de la pantalla del envío no se versiona porque muestra un teléfono.

### Dictamen final: **Aprobado**

`REV-F10-R01`..`R03` cerrados. Todos los AC (`AC-001`..`AC-009`) quedan satisfechos con evidencia sobre el resultado vigente (`main` @ `96acc65`, mismo código que `dae8e49`). `T-009` Hecha. Corresponde al Leader pasar `F-10` a Verificada en el catálogo.

Observaciones nuevas, fuera del contrato de `F-10` y sin impedir aceptar (para registrar como errores o mejoras aparte):

- **REV-F10-O05:** el número de comprobante usa el prefijo `MM-` (iniciales del nombre viejo), generado en las RPC de las migraciones `0020` y `0022`. La spec excluye migraciones; cambiarlo a otro prefijo es decisión de producto y requiere una migración.
- **REV-F10-O06:** en `/motociclista` la consola de Chrome muestra «Minified React error #418» (diferencia de hidratación entre servidor y navegador). No impidió la prueba.
- **REV-F10-O07:** `GET /favicon.ico` responde `404` (la app declara `icon.svg`); sólo ruido en la consola.
