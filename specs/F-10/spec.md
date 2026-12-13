# F-10 — Cambio de marca a «motoEnvios» y dominio propio `app.motoenvios.com.ar`

## Origen y necesidad

- **Pedido:** `@hemcaceres` en conversación el 2026-12-12: cambiar el nombre de la aplicación de «motoMandado» a «Moto Envíos»; el 2026-12-12 eligió la grafía «motoEnvios» (ver «Preguntas resueltas»). Ese mismo día registró el dominio `motoenvios.com.ar` en NIC Argentina. La idea es que el dominio raíz sea una landing page con acceso a la aplicación.
- **Antecedentes:** [F-09](../F-09/spec.md) (despliegue en AWS Amplify `us-east-2`, Supabase remoto, Brevo, Mercado Pago sandbox y Web Push), [DEC-04](../../docs/decisions.md) (Brevo, con el riesgo aceptado de OTP en spam sin dominio autenticado) y [DEC-16](../../docs/decisions.md) (Amplify Hosting).
- **Actores y necesidad:**
  - **Comercios, Particulares y Motociclistas** necesitan reconocer la marca «motoEnvios» en la app, en los emails de ingreso, en las notificaciones y en el cobro de Mercado Pago, y entrar por una dirección fácil de recordar.
  - **El operador del entorno** (equipo de `@hemcaceres`) necesita que el cambio de dirección no rompa el ingreso por OTP, el webhook de Mercado Pago ni el despacho de `pg_cron`.
- **Reparto de dominios:**
  - `app.motoenvios.com.ar` → la aplicación (esta feature).
  - `motoenvios.com.ar` y `www.motoenvios.com.ar` → la landing page, que se especifica como `F-11`. Esta feature sólo deja la zona DNS lista para que `F-11` agregue sus registros.

## Alcance y exclusiones

- **Incluye:**
  1. **Nombre visible.** Reemplazar «motoMandado» por «motoEnvios» (`DEC-18`) en todo texto que ve una persona:
     - Metadatos y PWA: [app/layout.tsx](../../app/layout.tsx) (título, `applicationName`, título de Apple) y [app/manifest.ts](../../app/manifest.ts) (`name`, `short_name`).
     - **Descripción de marca neutra, sin ciudad:** la marca apunta a toda Argentina y Puerto Iguazú es sólo la ciudad del lanzamiento inicial (`@hemcaceres`, 2026-12-12). El título y la `description` de [app/layout.tsx](../../app/layout.tsx), la `description` de [app/manifest.ts](../../app/manifest.ts) y la primera línea de [README.md](../../README.md) dejan de nombrar Puerto Iguazú. Título: «motoEnvios — Envíos y mandados en moto» (pregunta resuelta 4). Descripción, por ejemplo: «Pedí un envío en moto y seguilo en vivo.».
     - Pantallas: [components/app-shell.tsx](../../components/app-shell.tsx), [app/ingresar/ingresar-form.tsx](../../app/ingresar/ingresar-form.tsx), [app/elegir-rol/elegir-rol-flow.tsx](../../app/elegir-rol/elegir-rol-flow.tsx), [app/(admin)/admin/page.tsx](../../app/(admin)/admin/page.tsx), el comprobante [app/(cliente)/cliente/envios/[id]/comprobante/page.tsx](../../app/(cliente)/cliente/envios/[id]/comprobante/page.tsx) y los textos alternativos del coatí ([components/coati-illustration.tsx](../../components/coati-illustration.tsx), [app/(cliente)/cliente/cliente-pedido-flow.tsx](../../app/(cliente)/cliente/cliente-pedido-flow.tsx)).
     - Notificaciones push: título por defecto en [public/sw.js](../../public/sw.js) y [modules/despacho/index.ts](../../modules/despacho/index.ts).
     - Mercado Pago: título del ítem de la preferencia en [modules/pagos/actions.ts](../../modules/pagos/actions.ts) (lo ve el pagador en el checkout).
     - Emails de Auth: asunto en [supabase/config.jsonc](../../supabase/config.jsonc) y encabezado en [supabase/templates/](../../supabase/templates/) (`magic_link.html`, `confirmation.html`). En el proyecto remoto, el operador vuelve a pegar asunto y plantillas en el panel de Supabase y cambia el **nombre del remitente** del SMTP.
     - Pruebas que buscan el texto visible (`tests/e2e/*.spec.ts` y las técnicas que lo afirmen), que se ajustan al nombre nuevo sin relajar lo que comprueban.
     - Documentación viva: [README.md](../../README.md), [docs/project.md](../../docs/project.md), [docs/decisions.md](../../docs/decisions.md) (título), [docs/05-ux/DESIGN.md](../../docs/05-ux/DESIGN.md), [docs/despliegue.md](../../docs/despliegue.md) y el título de [specs/index.md](../index.md).
  2. **Dominio propio para la app:**
     - Delegar `motoenvios.com.ar` desde NIC Argentina a Cloudflare Free (`DEC-20`). NIC Argentina no aloja registros sueltos, sólo delega a servidores de nombres.
     - Agregar `app.motoenvios.com.ar` como dominio personalizado de la app Amplify (rama `main`), con el registro de verificación y el `CNAME` que indique la consola, en modo «sólo DNS» (sin el proxy de Cloudflare). Amplify emite y renueva el certificado HTTPS (ACM). El registro de verificación no se borra: sin él el certificado no se renueva.
  3. **URLs que dependen del dominio** (todas pasan a `https://app.motoenvios.com.ar`):
     - Variable `APP_BASE_URL` en Amplify (retornos de pago y despacho, ya centralizados en [lib/config/app-env.ts](../../lib/config/app-env.ts) por `F-09`). Redeploy manual por `@hemcaceres`.
     - Supabase Auth: `Site URL` y `Redirect URLs`. La URL vieja se mantiene en `Redirect URLs` hasta cerrar la aceptación.
     - Mercado Pago: URL del webhook en el panel de desarrolladores (`/api/mercadopago`).
     - Base de datos: `private.despacho_config.dispatch_url` desde el SQL Editor (no git).
     - `VAPID_SUBJECT` en Amplify: un contacto real del dominio, `mailto:soporte@motoenvios.com.ar` (ver punto 5).
  4. **Dirección vieja:** las páginas pedidas en `*.amplifyapp.com` redirigen (`308`, misma ruta y query) a `app.motoenvios.com.ar`. Las rutas `/api/*` **no** redirigen, para no cortar el webhook ni el despacho durante la transición (el `matcher` de [proxy.ts](../../proxy.ts) ya las excluye). La redirección sólo aplica a los hosts viejos listados en la variable `APP_HOSTS_ANTERIORES` y nunca al host de `APP_BASE_URL`, sin hosts fijos en el código (aclaración de implementación 2026-12-13: evita un bucle si el hosting entrega un host interno).
  5. **Email con el dominio** (pregunta resuelta 3):
     - Recepción: `soporte@motoenvios.com.ar` y `hola@motoenvios.com.ar` (contacto de la landing de `F-11`) reenvían al email del equipo con Cloudflare Email Routing (gratis). No hace falta una casilla nueva.
     - Envío: autenticar `motoenvios.com.ar` en Brevo (registros SPF, DKIM y DMARC que indique Brevo) y enviar los OTP desde una dirección del dominio, por ejemplo `no-responder@motoenvios.com.ar`. Cierra el riesgo aceptado en `DEC-04`.
     - Como Brevo y Cloudflare Email Routing piden su propio SPF, se publica **un solo** registro SPF que incluya a ambos.
  6. **Guía:** sección «Dominio propio» en [docs/despliegue.md](../../docs/despliegue.md) con delegación, registros (sin valores secretos), verificación, URLs a actualizar y cómo volver atrás.

- **Excluye:**
  - La landing page en `motoenvios.com.ar` / `www` (`F-11`).
  - Nuevo logo, ícono, colores o tipografía. El coatí y la paleta de [DESIGN.md](../../docs/05-ux/DESIGN.md) se mantienen; [public/icon.svg](../../public/icon.svg) no tiene texto.
  - Identificadores internos que no ve nadie: nombre del paquete en `package.json`, clases CSS `motomandado-*`, `tag` y tipo de mensaje del service worker (`motomandado-aviso`, `MOTOMANDADO_PUSH`), emails y hosts sintéticos `*.motomandado.test` del seed y las pruebas. Cambiarlos no aporta y agrega riesgo (por ejemplo, avisos duplicados si cambia el `tag`).
  - Historia: `evidence.md` de features anteriores, migraciones, PRD, brief, informes y mockups de `docs/01..05` salvo [DESIGN.md](../../docs/05-ux/DESIGN.md). Quedan como antecedentes con el nombre de su época.
  - Renombrar el proyecto de Supabase (`mvpmoto`), la app de Amplify, la app de prueba de Mercado Pago o el repositorio. Son cosméticos y opcionales; el operador puede hacerlo sin cambiar este contrato.
  - Cambios de comportamiento de `F-01`..`F-09`, credenciales de producción de Mercado Pago y migraciones.
  - Textos operativos que nombran Puerto Iguazú dentro de la app (mapas, ejemplos de dirección, mensaje de fuera de zona, encabezados del panel de Admin y del Motociclista) y el centro del mapa fijo en el código. Hoy son correctos porque hay una sola Zona de servicio. Volverlos dependientes de la ciudad corresponde a una feature futura de varias ciudades, que se propone por separado.
  - Registro de marca ante el INPI. Es una decisión del negocio fuera del software.

## Comportamiento y aceptación

- **AC-001** — Nombre visible en la app:
  - Condición: navegador móvil (390×844) recorriendo ingreso, elegir rol, inicio de Cliente, comprobante, panel de Admin y título de la pestaña.
    - Resultado: se lee el nombre nuevo y en ningún lugar «motoMandado».
    - Resultado: el título de la pestaña y la descripción de la página no nombran una ciudad.
  - Condición: búsqueda en `app/`, `components/`, `modules/`, `integrations/`, `lib/`, `public/`, `supabase/templates/`, `supabase/config.jsonc` y `README.md`.
    - Resultado: cero apariciones de `moto ?mandado` (sin distinguir mayúsculas) fuera de la lista de identificadores internos excluidos.
- Comprobación prevista de AC-001: E2E existentes ajustados al nombre nuevo en CI, `grep` con la lista de excluidos registrado en `evidence.md`, y capturas `ac001-*.png` en `specs/F-10/artifacts/`.

- **AC-002** — App instalable:
  - Condición: `GET /manifest.webmanifest`.
    - Resultado: `name` y `short_name` «motoEnvios» (10 caracteres); `description` sin ciudad.
  - Condición: instalar la PWA desde `app.motoenvios.com.ar` en un teléfono real.
    - Resultado: el ícono de inicio muestra el nombre nuevo.
- Comprobación prevista de AC-002: prueba técnica del manifest y captura `ac002-*.png` de la pantalla de inicio del teléfono.

- **AC-003** — Email de ingreso:
  - Condición: un email del equipo pide el código OTP en `app.motoenvios.com.ar`.
    - Resultado: llega con asunto, encabezado y nombre de remitente con el nombre nuevo, desde una dirección `@motoenvios.com.ar` con SPF y DKIM en `pass`.
    - Resultado: el ingreso termina en `https://app.motoenvios.com.ar`.
  - Condición: un email externo escribe a `soporte@motoenvios.com.ar`.
    - Resultado: llega a la casilla del equipo.
- Comprobación prevista de AC-003: interacción real. Captura `ac003-*.png` con el email enmascarado y, si aplica, las cabeceras `Authentication-Results` transcritas sin datos personales, más la prueba de reenvío de `soporte@`.

- **AC-004** — Push y cobro:
  - Condición: un Motociclista suscrito recibe una oferta sin título propio.
    - Resultado: la notificación usa el nombre nuevo como título y sigue sin PIN.
  - Condición: un Particular paga en sandbox.
    - Resultado: el checkout de Mercado Pago muestra el ítem con el nombre nuevo, el retorno vuelve a `https://app.motoenvios.com.ar/…` y el webhook firmado llega a `https://app.motoenvios.com.ar/api/mercadopago`, con el Envío pasando de `pendiente_pago` a `buscando`.
- Comprobación prevista de AC-004: prueba técnica del título del ítem de la preferencia, interacción real en sandbox con capturas `ac004-*.png`, y registro en `pagos` consultado sin datos sensibles.

- **AC-005** — Dominio y certificado:
  - Condición: `https://app.motoenvios.com.ar/` desde un teléfono y desde `curl -I`.
    - Resultado: responde `200` con certificado válido emitido para `app.motoenvios.com.ar`.
  - Condición: la consola de Amplify, sección de dominios.
    - Resultado: el dominio figura como disponible y el registro de verificación sigue presente en el DNS.
- Comprobación prevista de AC-005: salida de `curl -I` y `dig` transcrita en `evidence.md`, y captura `ac005-*.png` del sitio en el teléfono.

- **AC-006** — Dirección vieja:
  - Condición: `GET https://main.<id>.amplifyapp.com/ingresar?x=1`.
    - Resultado: `308` a `https://app.motoenvios.com.ar/ingresar?x=1`.
  - Condición: `POST` a `/api/mercadopago` o `/api/tareas/despachar` en la dirección vieja.
    - Resultado: no redirige (responde lo mismo que hoy: `401` con firma o secreto inválido).
  - Condición: `APP_ENV=local`.
    - Resultado: no hay redirección.
- Comprobación prevista de AC-006: prueba técnica de la regla de redirección (host igual, distinto, `local`, rutas `/api`) y `curl` real contra ambas direcciones, en `evidence.md`.

- **AC-007** — Despacho con el dominio nuevo:
  - Condición: `private.despacho_config.dispatch_url` apunta al dominio nuevo.
    - Resultado: el humo de despacho de `docs/despliegue.md` responde `200`, la respuesta queda en `net._http_response` y una tarea de prueba se procesa.
- Comprobación prevista de AC-007: procedimiento manual de `docs/despliegue.md` y consultas transcritas en `evidence.md`.

- **AC-008** — Regresión: `typecheck`, `lint`, `build`, las suites técnicas, `test:rls` y `test:e2e` siguen en verde en CI.
- Comprobación prevista de AC-008: enlace al run de `pr-checks` sobre el sha del PR de implementación.

- **AC-009** — Guía reproducible: una persona distinta del implementador puede seguir la sección «Dominio propio» de [docs/despliegue.md](../../docs/despliegue.md), sin valores secretos ni rutas locales, incluida la vuelta atrás.
- Comprobación prevista de AC-009: el revisor independiente la contrasta con lo configurado durante `P-06`.

## Diseño y dependencias

- **Topología:** NIC Argentina → delegación a los servidores de nombres de Cloudflare → `app.motoenvios.com.ar` (`CNAME` a la distribución de Amplify) → Amplify Hosting `us-east-2`. El resto sigue como en `F-09`.
- **Nombre en el código:** una constante única (por ejemplo `lib/marca.ts`) para los textos de servidor y cliente, para que un cambio futuro sea de una línea. `public/sw.js` y las plantillas de email no la pueden importar y llevan el texto directo.
- **Redirección:** en [proxy.ts](../../proxy.ts), antes de refrescar la sesión. Si `APP_ENV` no es `local`, la ruta no es `/api/*` y el host pedido (`x-forwarded-host` o `host`) figura en `APP_HOSTS_ANTERIORES` y difiere del de `APP_BASE_URL`, responde `308` al mismo path y query sobre `APP_BASE_URL`. Se debe comprobar en el primer despliegue que Amplify entrega el host original en la petición; si no, se reabre el punto 4 del alcance.
- **Orden de cambio** para no cortar el servicio: (1) DNS y dominio en Amplify verificados; (2) agregar la URL nueva en `Redirect URLs` de Supabase; (3) `APP_BASE_URL` y redeploy; (4) webhook de Mercado Pago y `despacho_config`; (5) `Site URL`; (6) comprobar; (7) recién entonces quitar la URL vieja de Supabase.
- **Vuelta atrás:** volver `APP_BASE_URL` a la URL de Amplify y redeploy; restaurar `Site URL`, webhook y `despacho_config`. El dominio puede quedar configurado sin uso.
- **Efectos en quien ya usa la app:** al cambiar el origen, las sesiones, la PWA instalada y el permiso de notificaciones quedan en la dirección vieja. Hay que volver a entrar, instalar y activar avisos desde `app.motoenvios.com.ar`. Hoy sólo hay cuentas de prueba.
- **Dependencias:**
  - `F-09` **Verificada** (aceptación cerrada sobre la URL de Amplify) antes de mover el dominio (`T-005` en adelante), para no mezclar evidencias (pregunta resuelta 5). `T-001`..`T-004` (código y documentación) pueden avanzar antes, porque no cambian la URL.
  - Dominio `motoenvios.com.ar` registrado por `@hemcaceres` en NIC Argentina (hecho, 2026-12-12) y acceso a su cuenta para delegar.
  - Cuenta gratuita de Cloudflare a nombre del equipo y acceso a las consolas de Amplify, Supabase, Mercado Pago y Brevo.
- **Migraciones:** no se agregan.

## Preguntas resueltas

Respondidas por `@hemcaceres` el 2026-12-12 en conversación, sobre opciones con recomendación preparadas por su agente.

1. **Nombre: «motoEnvios»** (`DEC-18`): camel case, todo junto, `m` minúscula, sólo la `E` mayúscula y sin tilde, igual que el dominio `motoenvios.com.ar`. Motivo: en el uso cotidiano la tilde se omite y así marca y dominio coinciden. Descartadas: «Moto Envíos», «MotoEnvios» y «motoEnvíos».
2. **DNS: Cloudflare Free** (`DEC-20`). Motivo: `@hemcaceres` pidió una opción gratuita. Descartada: Route 53 (costo mensual).
3. **Email con dominio propio: sí.** El equipo no tiene casilla en el dominio; se recibe por reenvío de Cloudflare y se envía por Brevo (punto 5 del alcance).
4. **Título de la pestaña: «motoEnvios — Envíos y mandados en moto».** Propuesto por su agente y aceptado.
5. **Orden: primero cerrar las pruebas de `F-09`** en la URL actual de Amplify; recién después se muda la app a `app.motoenvios.com.ar`.
6. **Quién implementa** (`DEC-21`): el equipo de `@hemcaceres`, porque Fernando Chamorro no puede tomar tareas (`@hemcaceres`, 2026-12-12; ver también `DEC-17`). Revisa otro agente que no haya implementado (`AGENTS.md`), las configuraciones de consolas las hace `@hemcaceres` o quien tenga las cuentas, y cada despliegue lo confirma `@hemcaceres` en el momento (`DEC-17`).

## Preguntas abiertas

Ninguna.

## Aprobación del contrato

- **Estado:** Aprobada. `@hemcaceres` mergeó el PR #30 de spec de `F-10` en `main` (`6dc04d4`) el 2026-12-12. La resolución de quién implementa (`DEC-21`, pregunta resuelta 6) y las correcciones `VER-F10-01` y `-04` se incorporaron en el PR #31 y quedan aprobadas con su merge.
- **Quién decide:** `@hemcaceres` en el PR de spec de `F-10` (`DEC-13`).
- **Referencia:** pedido de `@hemcaceres` en conversación el 2026-12-12 (cambio de nombre, registro de `motoenvios.com.ar` y «preparemos todo»). Ese pedido inicia la propuesta; no aprueba este contrato ni autoriza implementar o desplegar.

El estado de implementación se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en [evidencia](evidence.md).
