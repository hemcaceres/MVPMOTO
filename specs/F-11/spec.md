# F-11 — Landing page pública de motoEnvios en `motoenvios.com.ar`

> Nombre de marca: **motoEnvios** (camel case con la primera letra en minúscula: sólo la «E» mayúscula, junto y sin tilde, como el dominio), elegido por `@hemcaceres` el 2026-12-12 y formalizado en `F-10` (`DEC-18`, aprobada en el PR #30).

## Origen y necesidad

- **Origen:** pedidos de `@hemcaceres` en conversación el 2026-12-12. Primero: «tener una landing page en motoenvios.com.ar y que en esa landing page haya algún link para que la gente pueda empezar a trabajar con la aplicación». Después, sobre el alcance del mensaje: el producto se piensa para crecer a toda la Argentina; la landing debe presentarlo como un servicio de mensajería y mandados en moto en general en el país, no sólo de Puerto Iguazú. Puerto Iguazú es la ciudad elegida para una salida suave (soft launch) en algún momento, no ahora, y el servicio debe poder extenderse a cualquier ciudad. Tercero: lo central es que quede muy claro que es un servicio para hacer envíos en moto; el mensaje es genérico para toda la Argentina hasta terminar las rondas de prueba y validación, y luego el equipo habilita el servicio por zonas que elige, como hace Uber (funciona en algunas ciudades y en otras no). El dominio `motoenvios.com.ar` fue registrado por `@hemcaceres` en NIC.ar el 2026-12-12.
- **Antecedentes:** [PRD](../../docs/03-prd/prd.md) §1 (visión), §2 (usuarios y JTBD), §5 (no objetivos), §8 (supuestos y regla de validación) y §9 (riesgos); [DESIGN.md](../../docs/05-ux/DESIGN.md) (marca, paleta, tipografía) y [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md) (voz y tono, pantalla «Elegir rol»); [DEC-16](../../docs/decisions.md) (AWS Amplify Hosting). Relación con `F-10` (cambio de marca y conexión del dominio), en preparación en paralelo.
- **Actores y necesidad:**
  - **Comercios** (segmento principal, PRD §1; los primeros, de Puerto Iguazú): entender en segundos qué es el servicio, cómo se paga (Cuenta corriente mensual) y entrar a la app para crear su cuenta.
  - **Particulares:** entender que pueden mandar algo de A a B dentro de la ciudad y pagarlo con Mercado Pago, y entrar a la app.
  - **Motociclistas:** entender que pueden ganar plata con su moto cuando quieran y qué necesitan (DNI, CVU/CBU), y entrar a la app para registrarse.
  - **`@hemcaceres`:** tener una cara pública del producto para mostrar a los 10 Comercios y 5 Motociclistas de la regla de validación (PRD §8, `SM-2a`) y para compartir el link.
- **Hoy:** la raíz de la app (`/`) no tiene contenido público: sin sesión redirige a `/ingresar` ([app/page.tsx](../../app/page.tsx)). No existe una página que explique el servicio.

## Alcance y exclusiones

- **Incluye:**
  1. **Una página única (one-page), móvil primero**, en español rioplatense con voseo, servida en `https://motoenvios.com.ar/` (y `www.` redirigido al dominio raíz). Secciones, en este orden:
     0. **Mensaje general:** motoEnvios se presenta como un servicio de envíos y mandados en moto para la Argentina, que se habilita por zonas que decide el equipo (modelo tipo Uber). La primera pantalla, sin desplazarse, tiene que dejar claro que es **para hacer envíos en moto** (titular y una imagen o ícono de moto). Ningún texto fuera de la sección de zonas asume una ciudad en particular.
     1. **Encabezado:** logo (silueta del coatí, `DESIGN.md`) y nombre; botón «Ingresar» a la app.
     2. **Portada (hero):** titular, una línea de apoyo y las acciones principales (ver punto 2).
     3. **Cómo funciona:** tres pasos (pedís, una moto cercana lo retira, lo seguís en el mapa y se entrega con PIN).
     4. **Para comercios:** salida inmediata sin cadete propio, seguimiento en vivo, Cuenta corriente mensual con historial y gasto del mes.
     5. **Para particulares:** mandar algo dentro de la ciudad en minutos, pago con Mercado Pago, aviso de entrega.
     6. **Para repartidores (Motociclistas):** horarios propios, Ganancia visible antes de aceptar, Plus en Franja crítica; requisitos: tener una moto (propia o no) y lo que hoy pide la app al registrarse (nombre, teléfono, DNI con foto y CVU/CBU). motoEnvios no impone requisitos propios: licencia, seguro y demás los rige la legislación vigente para manejar una moto, y la landing no los menciona.
     7. **Zonas habilitadas:** lista de zonas (ciudades) donde funciona el servicio, con su estado (`disponible` o `muy pronto`). La lista sale de **un único archivo de datos** del sitio (nombre, provincia, estado), de modo que habilitar una zona o cambiar su estado no requiere tocar el diseño ni otros textos. **La lista puede estar vacía:** mientras lo esté, la sección muestra sólo «Vamos habilitando zonas de a poco en la Argentina». Hasta la salida suave la lista queda vacía (`@hemcaceres`, 2026-12-12).
     8. **Preguntas frecuentes:** 4 a 6 preguntas (ver textos borrador).
     9. **Pie:** contacto por WhatsApp (número configurable al construir, ver «Preguntas resueltas», punto 3) y `hola@motoenvios.com.ar` si el reenvío está listo, año y la leyenda «Versión de prueba» hasta el lanzamiento.
  2. **Llamadas a la acción (CTA) hacia la app**, todas con enlaces normales (sin JavaScript obligatorio) a la URL de la app definida por `F-10` (propuesta: `https://app.motoenvios.com.ar`):
     - «Pedir un envío» → pantalla de ingreso de la app (`/ingresar`).
     - «Quiero repartir» → misma pantalla de ingreso (`/ingresar`).
     - «Ingresar» (encabezado) → misma pantalla.
     - Después del código por email, la app ya muestra «Elegir rol» con «Tengo un comercio», «Quiero mandar algo» y «Quiero repartir» (`F-01`). La landing no cambia ese flujo.
     - La URL de la app es **configurable en un solo lugar** del sitio (constante o variable de build), para poder apuntarla a `*.amplifyapp.com` mientras `F-10` no conecte el dominio.
  3. **Identidad visual de `DESIGN.md`:** paleta (tinta selva, tierra colorada, verde selva, ocre), tipografía del sistema (Roboto / `system-ui`, sin fuentes descargadas), botón principal en tinta, coatí como logo y en a lo sumo una o dos ilustraciones planas. Modo oscuro por configuración del sistema.
  4. **SEO básico:**
     - `<html lang="es-AR">`, `<title>` y `<meta name="description">` propios, con «envíos en moto», «mensajería» y «Argentina».
     - Etiquetas Open Graph y Twitter Card (título, descripción, imagen 1200×630) para que el link se vea bien al compartirlo por WhatsApp.
     - `<link rel="canonical" href="https://motoenvios.com.ar/">`, `robots.txt` que permite indexar y `sitemap.xml` con la única URL.
     - Un `<h1>` único y jerarquía de títulos ordenada.
     - Favicon e ícono táctil (`apple-touch-icon`).
     - Datos estructurados `Organization` (JSON-LD) con nombre, URL y logo. Sin dirección física ni teléfono hasta que se defina el contacto.
  5. **Rendimiento y accesibilidad para un Android de gama media con datos móviles (PRD §7):** peso total de la primera carga ≤ 300 KB transferidos (HTML, CSS, imágenes y JS si hubiera), imágenes en SVG o WebP con dimensiones declaradas, contraste AA, áreas de toque ≥ 48 px, navegación completa con teclado y textos alternativos.
  6. **Hosting en Cloudflare Pages (plan gratuito)** como **sitio estático aparte** de la app (`DEC-19`, elegido por `@hemcaceres`; cambio de proveedor del 2026-12-13, ver «Preguntas resueltas», punto 7):
     - Código fuente en una carpeta propia de este repositorio (`landing/`), sin dependencias del código de la app ni de Supabase, sin secretos ni variables de servidor.
     - Sólo planes gratuitos (pauta de `@hemcaceres` del 2026-12-12 hasta pasar a producción).
     - Un proyecto de Cloudflare Pages conectado a este repositorio, con carpeta raíz `landing`, comando de build `node build.mjs && node test.mjs`, salida `dist`, Node 22 y rutas de observación (*build watch paths*) limitadas a `landing/**`, para que los cambios de la app no disparen builds de la landing.
     - Rama de producción `main`: se publica sola al mergear en `main`, porque cada merge lo decide `@hemcaceres` (`DEC-17`). Las ramas de PR generan una vista previa `*.pages.dev` para revisar antes del merge.
     - Sin cambios en el [amplify.yml](../../amplify.yml) ni en la app de Amplify existente.
  7. **Dominio raíz y `www`:** en la zona DNS que crea `F-10` (proveedor según `DEC-20` de `F-10`; propuesta Cloudflare Free), conectar `motoenvios.com.ar` como dominio personalizado del proyecto de Cloudflare Pages (Cloudflare crea el registro y el certificado) y redirigir `www.motoenvios.com.ar` a la raíz (registro de `www` más una regla de redirección gratuita de Cloudflare). Los carga el operador en la consola; ningún token del proveedor de DNS va al repositorio.
  8. **Medición de visitas con Cloudflare Web Analytics** (gratuito, sin cookies y sin datos personales): visitas a la página, de dónde vienen y desde qué dispositivo. El identificador del sitio se carga al construir (variable de build); si falta, la página se publica sin medición. El script es el único JavaScript de la página, se carga diferido y no impide leer ni navegar.
  9. **Documentación:** sección nueva en [docs/despliegue.md](../../docs/despliegue.md) con cómo construir y ver la landing localmente, cómo se publica en Cloudflare Pages y dónde se cambia la URL de la app.

- **Excluye:**
  - Cambios en la app (`F-01`..`F-09`): la ruta `/`, `/ingresar` y «Elegir rol» quedan como están. En particular, **no** se preselecciona el rol desde la landing (por ejemplo `/ingresar?rol=motociclista`); queda como posible mejora futura.
  - Delegar el dominio en NIC.ar, crear la zona DNS y conectar `app.motoenvios.com.ar`: los hace `F-10`. Esta feature sólo agrega los registros de la raíz y `www` en esa zona.
  - Formularios que guarden datos personales (lista de espera, «dejanos tu contacto», alta de comercios desde la landing), cookies propias, analítica distinta de la del punto 8 del alcance, o píxeles publicitarios. Si se quieren, se especifican aparte porque traen obligaciones de datos personales (Ley 25.326) y de aviso de cookies.
  - Precios o montos concretos: la tarifa, la comisión y el Recargo son provisorios (`DEC-08`, PRD §11).
  - Operar en más de una ciudad dentro de la app (varias Zonas de servicio, precios por ciudad): la app sigue limitada a Puerto Iguazú (PRD §5). Sumar ciudades al producto es una feature aparte; esta landing sólo comunica la visión nacional.
  - Formulario «Avisame cuando llegue a mi ciudad»: guarda datos personales; queda para una feature aparte (ver exclusión de formularios).
  - Blog, varias páginas, versión en otros idiomas, chat en vivo.
  - Términos y condiciones y política de privacidad completas (necesarias antes de operar con Envíos reales, PRD §9); se especifican aparte. La landing puede dejar el lugar para enlazarlas.
  - Campañas pagas, alta en Google Business Profile y redes sociales.

## Comportamiento y aceptación

- **AC-001** — Contenido y orden:
  - Condición: navegador móvil (viewport 390×844), sin sesión, en la URL pública de la landing.
    - Resultado: se ven, en orden, el encabezado con «Ingresar», la portada con titular y CTA, «Cómo funciona», las secciones para comercios, particulares y repartidores, «Zonas habilitadas», las preguntas frecuentes y el pie.
    - Resultado: en la primera pantalla (390×844, sin desplazarse) se entiende que es un servicio de envíos en moto: titular con «envío» y «moto», ícono o imagen de moto y el CTA «Pedir un envío»; la portada y las secciones generales hablan de un servicio en la Argentina, sin nombrar una ciudad.
  - Condición: el archivo de zonas vacío.
    - Resultado: «Zonas habilitadas» muestra sólo el texto general, sin lista ni huecos.
  - Condición: se agregan una zona `disponible` y otra `muy pronto` y se vuelve a construir.
    - Resultado: aparecen en «Zonas habilitadas» con su estado, sin otros cambios en el sitio.
    - Resultado: todos los textos están en español rioplatense con voseo, sin signos de exclamación, sin montos y con el nombre de marca que apruebe `F-10`.
  - Condición: viewport de escritorio (1280×800).
    - Resultado: el contenido se lee en un ancho máximo cómodo, sin desbordes horizontales.
- Comprobación prevista de AC-001: navegador real (Playwright) en ambos viewports. Capturas de página completa `ac001-movil.png` y `ac001-escritorio.png` en `specs/F-11/artifacts/`, más una aserción automática de la presencia y el orden de los títulos de sección.

- **AC-002** — CTA llevan a la app:
  - Condición: en la landing, tocar «Pedir un envío», «Quiero repartir» e «Ingresar».
    - Resultado: cada uno abre la pantalla de ingreso por email de la app (`/ingresar`) en la URL de la app configurada, en la misma pestaña.
  - Condición: completar el ingreso con un email del equipo y el código recibido (cuenta nueva).
    - Resultado: la app muestra «Elegir rol» con las tres opciones vigentes (`F-01`).
  - Condición: se cambia la URL de la app en el único lugar configurable y se vuelve a construir.
    - Resultado: todos los CTA apuntan a la URL nueva.
- Comprobación prevista de AC-002: prueba automática que recorre todos los enlaces a la app y verifica su destino (incluido el cambio de URL). Interacción real en teléfono contra el despliegue: secuencia de capturas `ac002-*.png` (390×844) desde la landing hasta «Elegir rol», con el email enmascarado (`DEC-07`).

- **AC-003** — SEO básico:
  - Condición: se descarga el HTML de la landing publicada.
    - Resultado: tiene `lang="es-AR"`, un único `<h1>`, `<title>` y `description` no vacíos, `canonical` a `https://motoenvios.com.ar/`, etiquetas `og:title`, `og:description`, `og:image` (1200×630, accesible por URL absoluta) y `og:url`, y un bloque JSON-LD `Organization` válido.
  - Condición: se piden `/robots.txt` y `/sitemap.xml`.
    - Resultado: responden `200`; `robots.txt` permite indexar y referencia el sitemap; el sitemap lista `https://motoenvios.com.ar/`.
  - Condición: se pega el link en WhatsApp.
    - Resultado: se ve la vista previa con título, descripción e imagen.
- Comprobación prevista de AC-003: script que valida las etiquetas sobre el HTML construido; `curl` de `robots.txt` y `sitemap.xml` sobre el despliegue; validación del JSON-LD con una herramienta pública de datos estructurados; captura `ac003-whatsapp.png` de la vista previa.

- **AC-004** — Rendimiento y accesibilidad:
  - Condición: Lighthouse móvil (configuración por defecto, sin caché) sobre la landing publicada.
    - Resultado: Rendimiento ≥ 90, Accesibilidad ≥ 95, Buenas prácticas ≥ 90 y SEO ≥ 95.
  - Condición: primera carga.
    - Resultado: ≤ 300 KB transferidos en total (incluido el script de medición) y ninguna fuente descargada.
  - Condición: build sin el identificador de Cloudflare Web Analytics.
    - Resultado: la página no carga el script de medición y funciona igual.
  - Condición: navegación sólo con teclado.
    - Resultado: se llega a todos los CTA con foco visible y en orden lógico.
  - Condición: modo oscuro del sistema.
    - Resultado: la página usa los tokens `-dark` de `DESIGN.md` y mantiene contraste AA.
- Comprobación prevista de AC-004: informe de Lighthouse (JSON o HTML) en `specs/F-11/artifacts/`, peso transferido observado, captura `ac004-oscuro.png` (390×844) y nota del recorrido con teclado en `evidence.md`.

- **AC-005** — Independencia de la app y sin secretos:
  - Condición: build de la landing.
    - Resultado: no requiere variables de entorno secretas ni acceso a Supabase; el resultado son archivos estáticos.
  - Condición: build de la app con los cambios de esta feature.
    - Resultado: la CI `pr-checks` de la app sigue en verde y ni el `amplify.yml` ni la app de Amplify cambian.
  - Condición: la landing está caída o en redespliegue.
    - Resultado: la app sigue funcionando en su propia URL.
- Comprobación prevista de AC-005: `grep` de la carpeta de la landing sin referencias a variables de servidor ni a Supabase; enlace al run de CI; log del build de Cloudflare Pages de la landing citado sin secretos.

- **AC-006** — Publicación en el dominio:
  - Condición: `F-10` delegó el dominio y creó la zona DNS, se cargaron los registros de la raíz y `www` y se publicó la landing en Cloudflare Pages.
    - Resultado: `https://motoenvios.com.ar/` sirve la landing con certificado válido; `http://` y `https://www.motoenvios.com.ar/` redirigen a `https://motoenvios.com.ar/`.
  - Condición: antes de que `F-10` conecte el dominio.
    - Resultado: la landing se puede revisar en su URL `*.pages.dev`, y AC-001..AC-005 se comprueban ahí; AC-006 queda pendiente.
- Comprobación prevista de AC-006: `curl -I` de las tres variantes (código y `Location`) y captura del candado en el navegador del teléfono (`ac006-dominio.png`).

## Textos borrador

Propuesta para revisar con `@hemcaceres`; el tono sigue la voz de [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md) (breve, voseo, sin tecnicismos ni signos de exclamación). Ajustar la redacción no reabre el contrato.

- **`<title>`:** «motoEnvios — Mensajería y mandados en moto en Argentina»
- **Description:** «Pedí un envío en moto dentro de tu ciudad, seguilo en el mapa y recibilo con PIN. Para comercios, particulares y repartidores. Vamos habilitando zonas en la Argentina.»
- **Portada:**
  - Titular: «Envíos en moto, al toque, en tu ciudad.»
  - Apoyo: «Pedís en un minuto, una moto cercana lo retira y lo seguís en el mapa hasta que llega.»
  - CTA principal: «Pedir un envío». CTA secundario (enlace de texto o botón contorneado): «Quiero repartir».
- **Cómo funciona:**
  1. «Decinos de dónde a dónde.» Ves el precio antes de confirmar.
  2. «Una moto cercana lo retira.» Te avisamos quién va y lo ves acercarse.
  3. «Se entrega con PIN.» Quien recibe dicta un código de 4 dígitos y listo.
- **Para comercios:** «Despachá sin depender de tu cadete.» Viñetas: «Una moto en minutos, también de noche y los fines de semana», «Seguimiento en vivo para vos y tu cliente», «Pagás a fin de mes con cuenta corriente y ves cuánto gastaste». CTA: «Pedir un envío».
- **Para particulares:** «¿Tenés que mandar algo y no podés salir?» Viñetas: «Llaves, documentos, un regalo: de un punto a otro de tu ciudad», «Pagás con Mercado Pago», «Te avisamos cuando se entregó». CTA: «Pedir un envío».
- **Para repartidores:** «Ganá plata con tu moto, cuando vos quieras.» Viñetas: «Te ponés disponible y te llegan envíos cerca tuyo», «Ves cuánto ganás antes de aceptar», «Plus en horarios de mucha demanda». Requisitos: «Necesitás una moto, tu DNI con foto, tu CVU o CBU y un teléfono». CTA: «Quiero repartir».
- **Zonas habilitadas:** «Vamos habilitando zonas de a poco en la Argentina.» Con zonas cargadas: «Ya funciona en: …» y «Muy pronto en: …».
- **Preguntas frecuentes (borrador):**
  - «¿Qué puedo mandar?» — Paquetes que entren en una moto. No compramos cosas por vos.
  - «¿Cuánto cuesta?» — Depende de la distancia; ves el precio antes de confirmar. De noche y en horarios de mucha demanda hay un recargo que va completo al repartidor.
  - «¿Cómo pago?» — Comercios: cuenta corriente mensual. Particulares: Mercado Pago.
  - «¿En qué ciudades funciona?» — Lo habilitamos por zonas. Mirá la lista de zonas habilitadas; si tu ciudad no está, ya va a llegar.
  - «¿Qué pasa si no hay moto?» — Si nadie lo toma en unos minutos, el pedido se cancela solo y, si pagaste, te devolvemos la plata.
  - Nota del borrador (no va en la landing): no se publica un número fijo porque el plazo lo configura el Administrador (`config.expiracion_buscando_minutos`, `F-08`).
  - «¿Cómo me registro para repartir?» — Tocá «Quiero repartir», ingresá con tu email y cargá tu DNI y tu CVU o CBU.
- **Pie:** «motoEnvios · Argentina · Escribinos por WhatsApp · hola@motoenvios.com.ar · Versión de prueba».

## Diseño y dependencias

- **Topología propuesta:**

  | URL | Qué sirve | Dónde |
  |---|---|---|
  | `https://motoenvios.com.ar/` | Landing (esta feature) | Cloudflare Pages, estática |
  | `https://www.motoenvios.com.ar/` | Redirección a la raíz | Cloudflare (regla de redirección) |
  | `https://app.motoenvios.com.ar/` | App Next.js (`F-01`..`F-09`) | App de Amplify existente (SSR) |

- **Por qué sitio estático aparte (propuesta `DEC-19`):** la landing cambia de textos seguido y no necesita sesión ni base de datos. Separada, se despliega sin tocar la app, carga más rápido (sin SSR), no expone variables de servidor y no modifica la lógica de `/` de la app (`F-01`). La alternativa de una ruta pública dentro de la misma app fue descartada (ver «Preguntas resueltas»).
- **Tecnología de la landing:** la elige el equipo que implemente, con estas restricciones: salida 100 % estática, sin JavaScript obligatorio para leer y navegar, sin fuentes descargadas, y reutilizando los tokens de color de `DESIGN.md`. HTML y CSS planos alcanzan; si se usa un generador, que corra con Node 22 (`DEC-02`).
- **Por qué Cloudflare Pages y no Amplify (2026-12-13):** la verificación técnica `T-001` mostró que la cuenta de AWS del equipo, en el plan gratuito, admite una sola app de Amplify («Failed to create app. You have reached the maximum number of apps in this account»), y esa es la app. Cloudflare Pages es gratuito, construye desde una carpeta del mismo repositorio y el dominio ya va a estar en Cloudflare (`DEC-20`).
- **Dependencias:**
  - `F-10` para el nombre definitivo (`DEC-18`), el logo si cambia, la delegación del dominio desde NIC.ar y la zona DNS (`DEC-20`), y la conexión de `app.motoenvios.com.ar`. NIC.ar no aloja registros sueltos, sólo delega a servidores de nombres. AC-001..AC-005 no dependen de `F-10`; AC-006 sí.
  - `F-09` (app publicada en Amplify) como destino de los CTA.
  - Cuenta de Cloudflare del equipo (la misma de `DEC-20`), plan gratuito.
- **Costos:** hasta producción todo se hace en planes gratuitos (Amplify para la app, Cloudflare Free para DNS, landing y reenvío de email). Antes de producción motoEnvios tendrá cuentas propias (WhatsApp, Mercado Pago y otras), probablemente pagas; eso queda fuera de esta feature (`@hemcaceres`, 2026-12-12).
- **Seguridad y datos:** la landing no guarda datos ni usa cookies propias. El WhatsApp provisorio es un número personal: queda fuera de git, de la evidencia y de las capturas (se enmascara). Al publicarse en el HTML el número es público y puede recibir spam. Es un riesgo conocido mientras sea provisorio; se reemplaza por un número de motoEnvios antes de producción. Las capturas de evidencia enmascaran emails (`DEC-07`).
- **Recomendación para `F-10` (no es alcance de esta feature):** evaluar que `app.motoenvios.com.ar` no se indexe en buscadores (`robots.txt` con `Disallow` o `noindex`), para que en Google aparezca la landing y no la pantalla de ingreso.

## Preguntas resueltas

Respondidas por `@hemcaceres` el 2026-12-12 en conversación, sobre opciones propuestas por su agente.

1. **Sitio estático aparte** de la app, en `motoenvios.com.ar`, con la app en `app.motoenvios.com.ar` (`DEC-19`). Descartada: ruta pública dentro de la app.
2. **Hasta la salida suave:** lista de zonas vacía con el mensaje genérico, CTA hacia la app activos (sirven para mostrársela a Comercios) y la leyenda «Versión de prueba» en el pie hasta el lanzamiento.
3. **Contacto:** no hay WhatsApp propio de motoEnvios por ahora. Mientras tanto se muestra un **WhatsApp provisorio** (el personal de `@hemcaceres`, aceptado por él el 2026-12-12) como enlace `wa.me`, y además `hola@motoenvios.com.ar` como enlace `mailto:`, con reenvío gratuito a una casilla existente (lo configura `F-10` junto con el DNS, propuesta Cloudflare). Si no está listo al publicar, ese enlace no se muestra. El número de WhatsApp **no se escribe en el repositorio ni en la evidencia**: es un dato configurable que se carga al construir (variable de entorno del proyecto de Cloudflare Pages); si falta, el enlace de WhatsApp no se muestra. Antes de producción se reemplaza por un WhatsApp propio de motoEnvios cambiando sólo esa variable.
4. **Tono e imagen:** los de la app (voz de `EXPERIENCE.md`, coatí y paleta de `DESIGN.md`), y la portada destaca primero a los Comercios.
5. **Medición:** Cloudflare Web Analytics, gratuito y sin cookies (2026-12-12).
6. **Requisitos para repartir:** tener una moto (no importa si es propia) y lo que hoy pide la app; motoEnvios no impone requisitos propios y la landing no menciona licencia ni seguro, que rige la legislación vigente (esquema tipo Uber, 2026-12-12).
7. **Quién la construye** (`DEC-21`): el equipo de `@hemcaceres`, porque Fernando Chamorro no puede tomar tareas (`@hemcaceres`, 2026-12-12; ver también `DEC-17`). Revisa (`P-06`) otro agente que no la haya implementado.
7. **Proveedor de hosting de la landing (2026-12-13):** Cloudflare Pages, gratuito. Motivo: el plan gratuito de AWS de la cuenta admite una sola app de Amplify (`T-001`). Descartadas: pasar Amplify a plan pago y meter la landing dentro de la app. Elegido por `@hemcaceres` en una tarjeta de decisión con esas tres opciones.

## Preguntas abiertas

Ninguna.

## Aprobación del contrato

- **Estado:** Pendiente.
- **Quién decide:** `@hemcaceres` en el PR #31 de spec de `F-11` (`DEC-13`); la aprobación se da con su merge.
- **Referencia:** pedidos de `@hemcaceres` en conversación el 2026-12-12 (landing en `motoenvios.com.ar`, mensaje nacional y respuestas a las preguntas). Esos pedidos inician la propuesta; no aprueban este contrato ni autorizan implementar o desplegar.

El estado de implementación se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en [evidencia](evidence.md).
