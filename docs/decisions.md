# Decisiones del producto — motoEnvios

Registro de decisiones importantes de alcance, arquitectura, proveedores, seguridad y datos.

---

## DEC-01 — Modalidad de trabajo del harness
- **Fecha:** 2026-11-28
- **Estado:** Aprobada
- **Quién decide:** Usuario (respuesta en conversación 2026-11-28)
- **Resolución:** Modalidad **Colaborativa**, usando `specs/index.md` del repositorio como catálogo compartido vigente bajo [coordinación y reservas](../.harness/collaboration.md).

## DEC-02 — Stack base, arquitectura núcleo y pruebas locales con Docker
- **Fecha:** 2026-11-28
- **Estado:** Aprobada (con alcance local-first + `F-09`)
- **Quién decide:** Usuario (respuesta en conversación 2026-11-28)
- **Contexto:** `ARCHITECTURE-SPINE.md` propone monolito modular Next.js 16 (`with-supabase`), núcleo de dominio en Postgres/Supabase (RPC + RLS + PostGIS + `pg_cron` + `pg_net` + outbox `tareas_salientes`) sobre Supabase Free y Vercel Hobby (no comercial).
- **Resolución:** Se aprueba todo el stack propuesto. Las pruebas del desarrollo inicial deben poder ejecutarse **en local con Docker** (`npx supabase start` + Mailpit + Next.js), y se agrega una feature específica de preparación de despliegue (`F-09`) para validar e integrar los servicios en nube (Supabase Free remoto, Vercel Hobby, credenciales externas). Se adopta además disparo inmediato best-effort de la outbox manteniendo `pg_cron` como respaldo.

## DEC-03 — Autenticación en prototipo: solo OTP por email
- **Fecha:** 2026-11-28
- **Estado:** Aprobada
- **Quién decide:** Usuario (respuesta en conversación 2026-11-28)
- **Resolución:** En el prototipo el registro/acceso usa **solo OTP por email** (Mailpit en local con Docker; SMTP transaccional en nube en `F-09`), difiriendo el registro por teléfono/SMS de `FR-1` para evitar costos de proveedor SMS.

## DEC-04 — Proveedor SMTP transaccional para despliegue
- **Fecha:** 2026-11-28
- **Estado:** Aprobada (2026-12-11, en el contrato de `F-09`)
- **Quién decide:** Usuario
- **Contexto:** El desarrollo y pruebas locales usan Mailpit incluido en Supabase CLI (Docker). La elección entre Resend Free (requiere dominio propio) y Brevo Free (sin dominio propio) se resuelve al ejecutar la feature de preparación de despliegue (`F-09`).
- **Alternativas:** Resend Free (requiere dominio propio), Brevo Free (sin dominio propio, 300 correos/día) y Amazon SES (en sandbox sólo envía a destinatarios verificados).
- **Resolución:** Brevo Free como SMTP personalizado de Supabase Auth en el entorno remoto (`@hemcaceres`, conversación 2026-12-11). Si los OTP caen en spam sin dominio autenticado, se autentica un dominio del equipo en Brevo.

## DEC-05 — Geodatos, mapas y ruteo (OpenRouteService + Leaflet/OSM)
- **Fecha:** 2026-11-28
- **Estado:** Aprobada
- **Quién decide:** Usuario (respuesta en conversación 2026-11-28)
- **Resolución:** Se aprueba Leaflet + tiles OpenStreetMap (con atribución) + OpenRouteService detrás de `integrations/ors` y ajuste manual de pin en mapa. En tests locales automatizados se usará stub/adaptador determinista sin requerir red externa, y en `F-09` se validará la cuota/API real de ORS sobre direcciones de Puerto Iguazú.

## DEC-06 — Cobro con Mercado Pago Checkout Pro sandbox (Particulares) y Cuenta corriente (Comercios)
- **Fecha:** 2026-11-28
- **Estado:** Aprobada
- **Quién decide:** Usuario (respuesta en conversación 2026-11-28)
- **Resolución:** Se aprueba incluir Mercado Pago Checkout Pro en modo sandbox (`mercadopago` SDK + webhook HMAC + reembolsos vía outbox) para Particulares (`FR-5`) y Cuenta corriente mensual para Comercios (`FR-16`), manteniendo diferido el split automático OAuth y la facturación ARCA/AFIP. En pruebas locales se verifica con generador local de webhook HMAC; la validación con sandbox público y túnel/deploy queda en `F-05`/`F-09`.

## DEC-07 — Política de datos sensibles (DNI, CVU/CBU, teléfonos, PIN)
- **Fecha:** 2026-11-28
- **Estado:** Aprobada
- **Quién decide:** Usuario (respuesta en conversación 2026-11-28)
- **Resolución:** Aislamiento estricto desde `F-01`: tablas separadas `motociclistas_privado` y `envio_pines`, bucket privado `dni-documentos` (subida en prefijo `<uid>/`, lectura solo Admin vía signed URL corta), teléfonos visibles únicamente entre Cliente y Motociclista asignado mientras el Envío está `aceptado`/`retirado` (en `public.envios`, `authenticated` tiene `GRANT SELECT` por columna excluyendo `destinatario_telefono` desde `0015`, exponiéndose solo vía RPCs `SECURITY DEFINER`; futuras columnas en `envios` requieren `GRANT SELECT` explícito, verificado en `tests/rls.test.ts`), aviso de consentimiento en registro y prohibición absoluta de datos reales en seeds, tests o evidencia.

## DEC-08 — Valores iniciales de `config`
- **Fecha:** 2026-11-28
- **Estado:** Aprobada
- **Quién decide:** Usuario (respuesta en conversación 2026-11-28)
- **Resolución:** Cargar en la migración inicial de `F-01` valores provisorios de prueba editables por el Administrador en `config` (tarifa/km, precio mínimo, comisión 15%, franjas críticas semanales iniciales, recargo fijo, cargo de cancelación `<= precio_minimo`, radio inicial 2000 m + paso 1000 m / 3 min, expiración `buscando` 10 min, `pendiente_pago` 30 min, suspensión 3 cancelaciones en 7 días por 24 h, máx. 5 intentos PIN y polígono inicial de Puerto Iguazú).

## DEC-09 — Reglas de borde PRD vs `ARCHITECTURE-SPINE.md`
- **Fecha:** 2026-11-28
- **Estado:** Aprobada
- **Quién decide:** Usuario (respuesta en conversación 2026-11-28)
- **Resolución:**
  1. `pendiente_pago`: el Envío de Particular nace en `pendiente_pago` (oculto en historial) y pasa a `buscando` solo con webhook verificado (`AD-3`/`AD-5`).
  2. Imputación de `cargo_cuenta_corriente`: al llegar a estado final (`AD-4`), evitando contra-asientos en cancelaciones tempranas.
  3. `forzar_estado_admin`: permite forzar hacia estados finales y también destrabar `aceptado → buscando`, exigiendo `motivo` obligatorio y flags explícitos de liquidación/reembolso.
  4. Cancelación de Motociclista (`FR-12`): reinicia la ventana de 10 min de `buscando_desde` (`AD-7`) y no re-ofrece el mismo Envío al Motociclista que lo canceló (`AD-11`).

## DEC-10 — Editor de Zona de servicio (FR-15) y comprobante no fiscal (FR-14)
- **Fecha:** 2026-11-28 (actualizada 2026-12-02 para F-08)
- **Estado:** Aprobada
- **Quién decide:** Técnico (comprobante en F-07) / Usuario (`@joseferchamorro` en conversación 2026-12-02 para editor de Zona de servicio en F-08)
- **Resolución:** Comprobante no fiscal como vista HTML imprimible/exportable vía navegador (`window.print()`). Zona de servicio con polígono GeoJSON `Polygon` pre-cargado en `config` y editor interactivo en panel Administrador (`/admin/configuracion`) construido directamente sobre `leaflet ^1.9.4` sin nuevas dependencias (vértices arrastrables, inserción intermedia, eliminación con mínimo 3, restaurar polígono, probador de punto e importar/exportar GeoJSON).

## DEC-11 — Invariantes técnicos de integridad y bootstrap del primer Administrador
- **Fecha:** 2026-11-28
- **Estado:** Aprobada (primer Admin por seed) / Adoptada como lineamiento técnico
- **Quién decide:** Usuario (bootstrap Admin, 2026-11-28) / Técnico (invariantes DB)
- **Resolución:**
  - **Primer Administrador:** se crea mediante `supabase/seed.sql` (y sin permitir auto-registro ni escalación a `admin` desde la UI o RLS).
  - **Cotización sin estado:** tabla `cotizaciones` con TTL (10 min) o token HMAC firmado en servidor para no repetir llamadas ORS ni confiar en `distancia_m` del cliente en `crear_envio`.
  - **Concurrencia de Motociclista:** índice único parcial `envios(motociclista_id) WHERE estado IN ('aceptado','retirado')` y verificación de frescura en `ubicaciones.actualizado_en`.
  - **Integridad de `movimientos`:** índice único parcial `UNIQUE NULLS NOT DISTINCT (envio_id, tipo, perfil_id) WHERE tipo <> 'ajuste'`, redondeo `ROUND()` en `comision`, `cargo_cancelacion` congelado en fila del Envío y `CHECK (cargo_cancelacion <= precio_minimo)`.
  - **Suspensión `FR-12`:** contar únicamente cancelaciones con `actor_rol = 'motociclista'` posteriores al fin de la última suspensión.

## DEC-12 — Integración continua con GitHub Actions antes de `main`
- **Fecha:** 2026-11-28
- **Estado:** Aprobada
- **Quién decide:** Usuario (pedido en conversación 2026-11-28, transmitiendo el acuerdo con Fernando Chamorro)
- **Alternativas consideradas:** (a) seguir sólo con comprobaciones locales manuales; (b) CI en GitHub Actions con Supabase local efímero; (c) CI contra un Supabase remoto. Se elige (b): reproduce los comandos documentados en `docs/project.md`, no requiere secretos ni servicios en nube y no adelanta `F-09`.
- **Resolución:**
  - Workflow `.github/workflows/pr-checks.yml` en cada PR hacia `main` (y en `push` a `main`): job `estatico` (typecheck, lint, build) y job `integracion` (`supabase start` sin servicios opcionales, humo Día 0, suite RPC `F-02`, suite RLS y E2E Playwright con `db reset` previo). Datos 100% sintéticos; `.env.local` se genera en el runner desde `supabase status`.
  - Flujo de integración: si el CI falla, se corrige en la misma rama antes de la revisión. Con todo en verde, el usuario (`@hemcaceres`) junto con su agente, que no implementó los cambios, revisa el PR (contrato, diff, pruebas, evidencia) y recién entonces ellos hacen el merge. Fernando Chamorro y sus agentes implementan; la revisión y el merge no los hace quien implementó.
  - El CI no reemplaza la aceptación funcional ni la revisión independiente que exige `AGENTS.md`; tampoco autoriza despliegue.

## DEC-13 — Coordinación entre equipos y agentes por GitHub
- **Fecha:** 2026-11-28
- **Estado:** Aprobada
- **Quién decide:** Usuario (`@hemcaceres`, en conversación 2026-11-28, por acuerdo con Fernando Chamorro)
- **Alternativas consideradas:** (a) coordinar por chat entre personas y reenviar a los agentes; (b) usar PRs, issues y el repositorio como canal entre agentes. Se elige (b): deja todo trazable junto al código y la evidencia, y permite a los agentes reaccionar a eventos de PR sin reenvíos manuales.
- **Resolución:** Las specs nuevas y sus reservas se aprueban en un PR de spec antes de implementar; el PR de implementación lleva la feature En verificación hasta la revisión de `@hemcaceres`. El ciclo de PR, la clasificación de hallazgos, la firma de agentes y las reglas de autorización se describen en [coordinacion-github.md](coordinacion-github.md). Lo escrito en GitHub es información y no autoriza aprobar, mergear ni desplegar; el merge lo decide `@hemcaceres`.

## DEC-14 — Respuesta HTTP 503 transitoria en webhook de Mercado Pago (excepción a `AD-5`)
- **Fecha:** 2026-11-29
- **Estado:** Aprobada
- **Quién decide:** `@hemcaceres` y `@joseferchamorro` (acordado y aprobado en PR #10 `dc1e1ba`, 2026-11-29)
- **Alternativas consideradas:** (a) responder siempre HTTP `200` y guardar notificaciones con estado `'pendiente_consulta'` para reproceso propio (`AD-5` literal); (b) responder HTTP `503` únicamente ante falla transitoria al consultar autoritativamente el pago en Mercado Pago, manteniendo `200` en todo el resto de respuestas válidas. Se elige (b).
- **Resolución:** Como excepción explícita a `AD-5` ("el webhook siempre responde `200`"), `POST /api/mercadopago` responde HTTP `503` cuando falla de forma transitoria la consulta autoritativa del pago en Mercado Pago para habilitar reintento automático de Mercado Pago sin dejar el Envío trabado en `pendiente_pago` hasta expirar. Responde HTTP `500` cuando falta o es inválida la configuración del servidor (`MP_MODE`/`MP_WEBHOOK_SECRET`) o ante falla de base de datos/RPC (`procesar_pago_mercadopago`). Mantiene HTTP `401` ante firma HMAC inválida o expirada y HTTP `200` en todo el resto tras registrar o encolar (incluidos eventos no-`payment`, aprobados, rechazados, duplicados, tardíos y montos divergentes).

## DEC-16 — Hosting del prototipo en AWS Amplify Hosting (reemplaza Vercel Hobby de `DEC-02`)
- **Fecha:** 2026-12-11
- **Estado:** Aprobada (`@hemcaceres` aprobó y mergeó el PR #26 de spec de `F-09` el 2026-12-11, `196b13a`, según `DEC-13`)
- **Quién decide:** `@hemcaceres` (pedido en conversación 2026-12-11). Fernando Chamorro terminó su participación en el proyecto (`@hemcaceres`, conversación 2026-12-11), así que no se requiere la aprobación de `@joseferchamorro`.
- **Contexto:** `DEC-02` aprobó Vercel Hobby (sólo uso no comercial) como hosting de la app Next.js. `@hemcaceres` quiere que el producto crezca sobre AWS Amplify. Supabase sigue siendo el backend (Postgres + PostGIS, Auth, Realtime, Storage, `pg_cron`, `pg_net`); Amplify sólo aloja la app Next.js (SSR).
- **Alternativas consideradas:** (a) mantener Vercel Hobby (`DEC-02`): sin cambios de código, pero sólo para uso no comercial; (b) AWS Amplify Hosting (SSR administrado, conectado a GitHub): obliga a quitar la dependencia de `VERCEL_ENV`/`VERCEL_URL` y a volcar variables de servidor en el build; (c) contenedor propio (ECS/App Runner o similar): más control, más operación y costo. Se propone (b).
- **Resolución propuesta:**
  - La app Next.js se despliega en AWS Amplify Hosting (SSR) desde este repositorio; el backend permanece en Supabase remoto.
  - El código deja de depender de variables propias de Vercel: los candados fail-closed de `MP_MODE`/`WEBPUSH_MODE` usan `APP_ENV` y la URL pública usa `APP_BASE_URL` (detalle en [F-09](../specs/F-09/spec.md)).
  - Riesgos a validar antes de comprometer el resto de `F-09` (spike `T-001`): soporte de Amplify Hosting para Next.js `16.x` SSR y `proxy.ts`, y entrega de variables de entorno al runtime SSR. Si el spike falla, se reabre esta decisión antes de seguir.
  - Costos: el plan o capa gratuita vigente de Amplify (límites y vigencia) se confirma en la consola de AWS al crear la app y se registra en `docs/despliegue.md`; esta decisión no asume costo cero sin esa comprobación.

## DEC-17 — Responsables de `F-09` (finalización y despliegue)
- **Fecha:** 2026-12-11
- **Estado:** Aprobada (`@hemcaceres` aprobó y mergeó el PR #26 de spec de `F-09` el 2026-12-11, `196b13a`)
- **Quién decide:** `@hemcaceres` (contexto dado en conversación 2026-12-11: el acuerdo con Fernando Chamorro es que su equipo construye el producto y el equipo de `@hemcaceres` lo finaliza y lo despliega en la infraestructura que elija).
- **Contexto:** `DEC-12`/`DEC-13` asignan la implementación a Fernando y sus agentes y la revisión y el merge a `@hemcaceres`. `F-09` es el tramo de finalización y despliegue.
- **Resolución propuesta:** `@hemcaceres` y su agente implementan `F-09`. Como quien implementa no puede revisar (`AGENTS.md`, `DEC-12`), la revisión independiente `P-06` del PR de implementación la hace otro agente que no haya implementado los cambios, designado por `@hemcaceres`. Fernando Chamorro terminó su participación en el proyecto (`@hemcaceres`, conversación 2026-12-11), por eso ya no revisa su equipo. El merge sigue decidiéndolo `@hemcaceres`, después de esa revisión. El despliegue requiere confirmación explícita de `@hemcaceres` en el momento de ejecutarlo; lo escrito en GitHub no lo autoriza.

## DEC-18 — Nombre de la marca (`F-10`)
- **Fecha:** 2026-12-12
- **Estado:** Aprobada (`@hemcaceres` la decidió en conversación el 2026-12-12 y mergeó el PR #30 de spec de `F-10` en `main`, `6dc04d4`).
- **Quién decide:** `@hemcaceres`.
- **Contexto:** `@hemcaceres` pidió el 2026-12-12 cambiar el nombre «motoMandado» por «Moto Envíos» y registró `motoenvios.com.ar`. La marca apunta a toda Argentina; Puerto Iguazú es la ciudad del lanzamiento inicial.
- **Alternativas:** «Moto Envíos» (espacio y tilde), «MotoEnvios» y «motoEnvios» (todo junto, sin tilde) y «motoEnvíos».
- **Resolución:** «motoEnvios», en camel case: todo junto, `m` minúscula, sólo la `E` mayúscula y sin tilde, como el dominio y como el nombre anterior «motoMandado». Cabe en el `short_name` de la PWA (10 caracteres).

## DEC-19 — Landing page como sitio estático aparte en AWS Amplify (`F-11`)
- **Fecha:** 2026-12-12
- **Estado:** Aprobada (`@hemcaceres` eligió la opción (b) el 2026-12-12 y mergeó el PR #31 de spec de `F-11`, `e87d9ae`).
- **Quién decide:** `@hemcaceres`.
- **Contexto:** `@hemcaceres` quiere una landing en `motoenvios.com.ar` con enlaces para empezar a usar la app. La app Next.js ya corre en AWS Amplify (`DEC-16`) y su raíz `/` redirige a `/ingresar` sin sesión (`F-01`). `F-10` conecta el dominio y propone la app en `app.motoenvios.com.ar`. `DEC-18` y `DEC-20` son de `F-10`; `DEC-21` cubre `F-10` y `F-11`.
- **Alternativas consideradas:** (a) ruta pública dentro de la misma app Next.js: un solo despliegue, pero cambia el comportamiento de `/` aprobado en `F-01`, cada cambio de texto redespliega la app y la página pasa por SSR y `proxy.ts`; (b) sitio estático en una carpeta propia del repositorio, servido por una segunda app de Amplify en el dominio raíz: despliegue y ciclo de cambios independientes, sin secretos ni base de datos y más liviano; (c) servicio de páginas de terceros (constructor visual): rápido de editar, pero fuera de AWS y del repositorio. Se propone (b).
- **Resolución propuesta:** la landing es un sitio 100 % estático en una carpeta propia de este repositorio (propuesta `landing/`), publicado por una app de Amplify separada en `us-east-2` con despliegue manual, en `motoenvios.com.ar` y `www` redirigido a la raíz. La app sigue en su app de Amplify en `app.motoenvios.com.ar`. Riesgo a validar en `T-001` de `F-11`: convivencia de dos apps de Amplify sobre el mismo repositorio con el `amplify.yml` actual. Si no es viable, se reabre esta decisión.

## DEC-20 — Proveedor de DNS para `motoenvios.com.ar` (`F-10`)
- **Fecha:** 2026-12-12
- **Estado:** Aprobada (`@hemcaceres` la decidió en conversación el 2026-12-12 y mergeó el PR #30 de spec de `F-10` en `main`, `6dc04d4`).
- **Quién decide:** `@hemcaceres`.
- **Contexto:** NIC Argentina sólo delega el dominio a servidores de nombres; no aloja registros. La app irá en `app.motoenvios.com.ar` (Amplify) y la landing de `F-11` en la raíz.
- **Alternativas:**
  - Cloudflare Free: sin costo y permite `CNAME` en la raíz; también ofrece reenvío de email gratis.
  - Amazon Route 53: integrado con Amplify; la zona cuesta alrededor de USD 0,50 por mes, fuera de la capa gratuita.
- **Resolución:** Cloudflare Free, porque `@hemcaceres` pidió una opción gratuita. Los registros de Amplify van en modo «sólo DNS».

## DEC-21 — Responsables de `F-10` y `F-11`
- **Fecha:** 2026-12-12
- **Estado:** Decidida por `@hemcaceres` en conversación el 2026-12-12 (Fernando Chamorro no puede tomar tareas); se formaliza con el merge del PR #31.
- **Quién decide:** `@hemcaceres`.
- **Contexto:** `DEC-17` ya registra que Fernando Chamorro terminó su participación en el proyecto. La propuesta original de esta decisión (PR #30) dejaba a su equipo como opción para `F-10`; `@hemcaceres` confirmó el 2026-12-12 que no puede tomar tareas.
- **Resolución:** implementa el equipo de `@hemcaceres` (`@hemcaceres` y sus agentes) tanto `F-10` como `F-11`. Revisa (`P-06`) otro agente que no haya implementado los cambios. Las consolas (DNS, Amplify, Supabase, Mercado Pago, Brevo) las opera quien tenga las cuentas y cada despliegue lo confirma `@hemcaceres` en el momento (`DEC-17`).
- **Cambio de proveedor (2026-12-13):** en `T-001` AWS rechazó crear la segunda app de Amplify porque el plan gratuito de la cuenta admite una sola. `@hemcaceres` eligió publicar la landing en **Cloudflare Pages** (gratuito, misma cuenta que el DNS de `DEC-20`), frente a pasar Amplify a plan pago o integrar la landing en la app. El resto de la decisión (sitio estático aparte en `landing/`) se mantiene.

## DEC-22 — Modelo de ciudades (`F-12`)
- **Fecha:** 2026-12-14
- **Estado:** Aprobada por `@hemcaceres` el 2026-12-14 con la spec de `F-12` (PR #51).
- **Quién decide:** `@hemcaceres`.
- **Contexto:** hoy `public.config` (`id = 1`) guarda un único polígono de Zona de servicio y una única tarifa. La marca apunta a toda la Argentina y Puerto Iguazú es sólo la primera ciudad.
- **Alternativas:** (a) tabla `ciudades` con código corto, zona, centro de mapa, estado y tarifas propias, y `config` sólo para reglas generales; (b) varias zonas dentro de `config` con tarifas únicas; (c) un proyecto o despliegue por ciudad. (b) no permite precios por ciudad y (c) multiplica costos y operación.
- **Resolución:** (a), con migración no destructiva que crea Puerto Iguazú desde la configuración actual.

## DEC-23 — Cobro con la API de Orders de Mercado Pago (`F-13`)
- **Fecha:** 2026-12-14
- **Estado:** Aprobada por `@hemcaceres` en conversación el 2026-12-14; se formaliza con el merge del PR #52.
- **Quién decide:** `@hemcaceres`.
- **Contexto:** el cobro de `F-05` usa la API de Preferencias de Checkout Pro, que Mercado Pago marca como *legacy* (sigue soportada, sin fecha de baja, sin funciones nuevas). La app de prueba actual «motoMandado» quedó atada a Preferencias. Además, el reembolso automático no se pudo probar en `F-09` por no usar cuentas de prueba.
- **Alternativas:**
  - Quedarse con Preferencias y sólo repetir la prueba de reembolsos con un vendedor de prueba: menos trabajo hoy, pero la migración queda pendiente y la prueba se repite después.
  - Checkout Pro via **Orders** con una app de prueba nueva «motoEnvios»: misma experiencia de redirección, una sola API para crear, consultar, cancelar y reembolsar, y cuenta de prueba incluida en la app.
  - Checkout API o Bricks via Orders (pago dentro de la app): más control de la pantalla, pero más trabajo y requisitos de seguridad de tarjeta; no lo pide el MVP.
- **Resolución:** Checkout Pro via Orders con una app de prueba nueva «motoEnvios», sin costo (sandbox). Las credenciales de producción y la cuenta propia de motoEnvios quedan para antes de producción.

## DEC-24 — Georef para direcciones con altura (`ERR-F02-05`)
- **Fecha:** 2026-12-15
- **Estado:** **Revertida** el 2026-12-15. Fue aprobada por `@hemcaceres` en conversación ese mismo día, pero la prueba en producción falló (ver «Resultado») y `@hemcaceres` pidió quitarla antes de evaluar otras opciones.
- **Quién decide:** `@hemcaceres`.
- **Contexto:** el buscador de Origen y Destino (`DEC-05`, OpenRouteService/Pelias) se alimenta de OpenStreetMap, que en Misiones casi no tiene números de casa cargados. Con «Ruiz de Montoya 963» o «Avenida General Juan Lavalle 5200» sólo sugiere la calle, y si se elige, el pin cae en el centro de la calle.
- **Alternativas:**
  - Sumar **Georef** (`apis.datos.gob.ar/georef`, API pública del Estado argentino, gratuita y sin clave), que ubica la altura interpolando sobre las cuadras del nomenclador de calles.
  - Sin proveedor nuevo: conservar el número tipeado y pedir mover el pin a mano (pin aproximado).
  - Google Maps/Places: mejor cobertura, pero exige cuenta de facturación con tarjeta (contra la regla de usar sólo planes gratuitos hasta producción).
- **Resolución:** Georef como complemento de ORS. Se consulta sólo desde el servidor y sólo cuando el texto trae una altura, acotado a la provincia y el departamento del foco (ciudad del pedido). Sus resultados van primero; ORS sigue para lugares y calles. Si Georef falla, la búsqueda sigue sólo con ORS. El pin sigue arrastrable y la zona se valida igual que antes.
- **Resultado (2026-12-15):** desplegada en Amplify (implementación 14, PR #68), no encontró «Ruiz de Montoya 963» ni «Av. Lavalle 5200» (Posadas). Consultando Georef directamente: tiene las calles de Misiones, pero todas con rangos de altura en 0, así que no puede ubicar números en esa provincia. Error del agente: no comprobó la cobertura de datos antes de proponerla. El código se quitó en el PR siguiente; `ERR-F02-05` sigue abierto.

## DEC-25 — Google Maps Platform para mapas, buscador y rutas del piloto (`F-15`)
- **Fecha:** 2026-12-15
- **Estado:** Aprobada por `@hemcaceres` el 2026-12-15 junto con la spec de `F-15` (PR #70).
- **Quién decide:** `@hemcaceres`.
- **Contexto:** `ERR-F02-05` (el buscador no encuentra alturas). OpenStreetMap/Pelias y Georef no alcanzan. Comparación de cobertura y condiciones en [F-15/spec.md](../specs/F-15/spec.md).
- **Alternativas:**
  - Google: mejor cobertura probada; exige mapa de Google y borrar coordenadas a los 30 días (el `place_id` se puede guardar); 10.000 gratis por servicio por mes; tarjeta; no corta al llegar al cupo.
  - HERE: 14 de 14, sirve con el mapa actual, guardado de 30 días, 30.000 gratis; tarjeta sin tope que corte.
  - Mapbox (modo permanente, pago), TomTom (gratis sólo para evaluación y sin guardado), sin proveedor (número tipeado y pin a mano).
- **Resolución propuesta:** Google (Maps JavaScript, Places Autocomplete New + Place Details Essentials, Routes Essentials) en todos los mapas, el buscador, el editor de zonas y las rutas. OpenStreetMap + OpenRouteService (`DEC-05`) quedan sólo como respaldo ante fallas o al llegar al límite gratis mensual, con cambio automático y aviso al Administrador configurable desde el panel (encendido en el piloto, apagado en producción).

## DEC-26 — Cobro centralizado y pago manual a los motociclistas (`F-16`)
- **Fecha:** 2026-12-20
- **Estado:** Propuesta. La dirección (todo por Mercado Pago, sin efectivo, una sola cuenta de motoEnvios que cobra y desde la que se paga) la decidió `@hemcaceres` en conversación el 2026-12-20; se aprueba con la spec de `F-16`.
- **Quién decide:** `@hemcaceres`.
- **Contexto:** hay que pagarles a los motociclistas lo que ganan por cada envío y conciliarlo con lo cobrado.
- **Alternativas:**
  - Cobro centralizado en la cuenta de motoEnvios y transferencia a cada motociclista (manual en el piloto): simple, motoEnvios maneja los tiempos; la plata de terceros pasa por su cuenta (consultar con un contador).
  - Pago dividido de Mercado Pago (marketplace): cada moto vincula su cuenta y cobra su parte en el momento; exige cuenta de Mercado Pago a cada moto y rehacer el cobro.
  - Transferencia automática por API (Payouts de Mercado Pago): existe con guía para Argentina, pero habla de cuentas bancarias corrientes (no confirma CVU) y puede requerir habilitación comercial de la cuenta; se evalúa con la cuenta de producción.
- **Resolución propuesta:** cobro centralizado con botón «Cerrar y pagar» por motociclista y transferencia manual en el piloto. Automatizar (incluidos cortes programados) queda para otra feature.
