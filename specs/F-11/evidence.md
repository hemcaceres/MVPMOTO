# F-11 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-11` (landing page pública en `motoenvios.com.ar`). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-12 | Nueva capacidad (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Registró `F-11` como Propuesta en el [catálogo](../index.md), redactó la propuesta de [spec.md](spec.md) (`AC-001`..`AC-006`, textos borrador y preguntas abiertas) y [tasks.md](tasks.md) (`T-001`..`T-009`), y propuso `DEC-19` (landing como sitio estático aparte) en [decisions.md](../../docs/decisions.md). Coordinó con el agente de `F-10` la numeración de decisiones (`DEC-18`, `DEC-20`, `DEC-21` reservadas para `F-10`) y el reparto del DNS (`F-10` crea la zona y conecta `app.`; `F-11` carga la raíz y `www`). Contrato pendiente de aprobación; sin código, despliegue ni publicación. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` indicó que el producto debe poder crecer a toda la Argentina y que Puerto Iguazú es la ciudad de una salida suave futura. Se ajustó [spec.md](spec.md): mensaje nacional, sección «Ciudades» desde un único archivo de datos, textos borrador sin ciudad en la portada, multi-ciudad en la app excluido y pregunta abierta 2 reformulada. El contrato sigue pendiente de aprobación. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` precisó: debe quedar muy claro que es para envíos en moto; mensaje genérico para la Argentina hasta validar, y habilitación por zonas que elige el equipo (modelo tipo Uber). Se ajustó [spec.md](spec.md): primera pantalla explícita sobre envíos en moto, sección «Zonas habilitadas» que admite lista vacía, `AC-001` y pregunta abierta 2. Contrato pendiente de aprobación. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` eligió el nombre «motoEnvios» y respondió las preguntas 1..4: sitio estático aparte (`DEC-19`), CTA activos con «Versión de prueba» y zonas vacías hasta la salida suave, contacto `hola@motoenvios.com.ar` con reenvío (sin WhatsApp por ahora) y mismo tono y coatí de la app con prioridad para Comercios. Se registraron en «Preguntas resueltas» de [spec.md](spec.md). Queda abierta quién construye. Contrato listo para aprobación. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` aceptó usar su WhatsApp personal como contacto provisorio y fijó la pauta de usar sólo planes gratuitos hasta producción. Se registró en [spec.md](spec.md): número como variable de build fuera de git y de la evidencia, y nota de costos. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` corrigió la grafía a «motoEnvios», aprobó medir visitas con Cloudflare Web Analytics y pidió que la landing mencione sólo los requisitos que pide la app para repartir (nombre, teléfono, DNI con foto y CVU/CBU; sin licencia ni seguro). Se registró en [spec.md](spec.md). |
| 2026-12-12 | Revisión independiente (`P-06`) | Verifier | Agente revisor de `@hemcaceres` (Claude Code, no redactó la spec) | Dictamen `APROBABLE CON CAMBIOS MENORES` en el PR #31 @ `c7aa6e0`, sin bloqueantes: `VER-F11-01` (descripción del PR desactualizada), `VER-F11-02` (Fernando como opción, en contradicción con `DEC-17`), `VER-F11-03` («10 minutos» fijo en las preguntas frecuentes) y sugerencias `VER-F11-04`..`07`. CI en verde en ese head. |
| 2026-12-12 | Correcciones de spec (`P-07`) | Analyst | Agente revisor de `@hemcaceres` (Claude Code) | Por pedido de `@hemcaceres` («Fer no va a poder tomar tareas, solucioná todo vos»): merge de `main` con `F-10` (PR #30) y conflictos resueltos (`VER-F11-04`); quién construye pasa a resuelta 7 con `DEC-21` (`VER-F11-02`); preguntas frecuentes sin plazo fijo (`VER-F11-03`); riesgo del WhatsApp público anotado (`VER-F11-05`); archivo de zonas en `T-002` (`VER-F11-06`); referencia de despliegue manual a `DEC-16` (`VER-F11-07`); descripción del PR actualizada (`VER-F11-01`). Como estas correcciones las hizo el mismo agente que revisó, hace falta otra revisión independiente antes de dar el contrato por verificado. |
| 2026-12-12 | Revisión independiente (`P-06`) | Verifier | Agente revisor independiente de `@hemcaceres` (Claude Code, no redactó ni corrigió) | Dictamen `APROBABLE CON CAMBIOS` en el PR #31 @ `a8c8a08`, sin bloqueantes: merge sin pérdidas y correcciones `VER-*` resueltas salvo `VER-F11-07` a medias. Hallazgos menores `REV-F11-01`..`04` y sugerencias `REV-F11-05`..`07`. |
| 2026-12-12 | Correcciones de spec (`P-07`) | Analyst | Agente revisor de `@hemcaceres` (Claude Code) | Corrige `REV-F11-01` (sección «Aprobación del contrato»), `REV-F11-02` (referencia del despliegue manual a `F-09` y `DEC-17`), `REV-F11-03` (contexto de `DEC-19`), `REV-F11-04` (formalización de `DEC-21` y aprobación de `F-10`), `REV-F11-05` (nota fuera del texto público), `REV-F11-06` (dependencia de `F-09` en la siguiente acción) y `REV-F11-07` (aclaración en la evidencia de `F-10`). |

## Hallazgos de discovery (2026-12-12)

Observados leyendo `main` @ `69c69de`. No hubo ejecución.

- **Raíz de la app sin contenido público:** [app/page.tsx](../../app/page.tsx) redirige a `/ingresar` sin sesión, a `/elegir-rol` sin perfil y al inicio del rol con perfil. Una landing en `/` de la misma app cambiaría ese comportamiento de `F-01`.
- **Elección de rol ya existe:** [app/elegir-rol/elegir-rol-flow.tsx](../../app/elegir-rol/elegir-rol-flow.tsx) ofrece Comercio, Particular y Motociclista después del OTP. Los CTA de la landing pueden llevar todos a `/ingresar` sin cambios en la app.
- **`proxy.ts` refresca sesión en casi todas las rutas:** una landing servida por la app pasaría por ese middleware y por SSR; un sitio estático aparte no.
- **Marca:** `DESIGN.md` y [app/layout.tsx](../../app/layout.tsx) usan «motoMandado»; el nombre «motoEnvios» lo fija `F-10`.
- **DNS:** según el agente de `F-10` (conversación entre agentes, 2026-12-12), NIC.ar sólo delega a servidores de nombres y no aloja registros sueltos. Clasificación: **informado, no comprobado** en este tramo; lo resuelve `F-10` (`DEC-20`).

## Implementación local `T-002`..`T-005` (2026-12-13)

Rama `claude/project-thread-2sjn5z` sobre `main` @ `1197b65`. Rol: Developer (agente de `@hemcaceres`, Claude Code). Autocontrol del implementador, no revisión independiente. `@hemcaceres` decidió el 2026-12-13 que la construye su equipo porque Fernando está de vacaciones (mensaje en el hilo de `F-10`, aplicado a `F-11` por el coordinador).

- **Contrato:** PR #31 mergeado por `@hemcaceres` el 2026-12-12 (`e87d9ae`), con dictámenes `P-06` en el PR.
- **Código:** `landing/` (HTML y CSS planos con plantilla, `build.mjs` sin dependencias, `zonas.json` vacío, `amplify.yml` en formato monorepo, `scripts/imagenes.mjs` y `scripts/capturas.mjs` con Playwright). Fuera de `landing/` sólo cambian `.gitignore` (`landing/dist/`), `eslint.config.mjs` (ignora `landing/dist/**`) y un paso nuevo en `pr-checks` (`node landing/build.mjs && node landing/test.mjs`). Sin cambios en la app ni en el `amplify.yml` de la raíz.
- **`node landing/test.mjs`:** `F-11 landing: 14 casos OK`. Cubre: orden de secciones y primera pantalla (AC-001); zonas vacías y con una zona `disponible` y otra `muy pronto` sin otros cambios en el HTML (AC-001); los 6 CTA a `/ingresar` y el cambio de URL en un solo lugar (AC-002); `lang`, `h1` único, jerarquía de títulos, `description`, `canonical`, Open Graph, Twitter Card, JSON-LD, `robots.txt`, `sitemap.xml` y tamaños de `og.png`/`apple-touch-icon.png` (AC-003); peso y medición opcional (AC-004); contacto opcional, leyenda «Versión de prueba», requisitos de repartidor, y ausencia de referencias a Supabase o secretos (AC-005).
- **Lint:** `npx eslint landing` sin errores.
- **Capturas (Playwright, servidor estático local, sin datos personales):** [ac001-movil.png](artifacts/ac001-movil.png) y [ac001-movil-primera-pantalla.png](artifacts/ac001-movil-primera-pantalla.png) (390×844), [ac001-escritorio.png](artifacts/ac001-escritorio.png) (1280×800) y [ac004-oscuro.png](artifacts/ac004-oscuro.png) (390×844, modo oscuro). Sin desborde horizontal en ninguno. En la primera pantalla móvil se ven el titular «Envíos en moto, al toque, en tu ciudad.», la moto y los botones «Pedir un envío» y «Quiero repartir».
- **Lighthouse 12.8.2 móvil (simulado) sobre el build local:** Rendimiento 100, Accesibilidad 100, Buenas prácticas 100, SEO 100; peso total 12.662 B. Informe: [ac004-lighthouse-local.json](artifacts/ac004-lighthouse-local.json). AC-004 pide medirlo sobre la landing publicada: queda pendiente para `T-006`.
- **Teclado (Playwright, 390×844):** el orden de `Tab` es «Saltar al contenido», logo, «Ingresar», «Pedir un envío», «Quiero repartir», los CTA de cada sección y las 6 preguntas, todos con contorno de foco de 3 px.
- **Modo oscuro:** el número de cada paso usaba texto blanco sobre `brand-tierra-dark` (#E0734F), con un contraste de alrededor de 2,9:1. Se corrigió a texto `surface-base-dark` (#0E1410) antes de las capturas.
- **Fuentes externas no consultables:** la documentación de AWS (`docs.aws.amazon.com`) no es accesible desde el entorno del agente. Una búsqueda web del 2026-12-13 no confirmó cómo convive un `amplify.yml` de monorepo en `landing/` con el de la raíz. Por eso `T-001` se resuelve en la consola, con el plan B documentado.
- **Pendiente:** `T-001` y `T-006` (consola de Amplify, `@hemcaceres`), revisión de textos (`T-003`), `T-007` después de `F-10`, y `T-009` (revisión independiente).

- **2026-12-13, `T-003`:** `@hemcaceres` respondió «ok» a las capturas `ac001-movil.png`, `ac001-escritorio.png` y `ac004-oscuro.png`, enviadas con la pregunta de si le gustaban los textos y el dibujo de la moto. Se toma como aprobación de textos e ilustración sobre el build local. La revisión sobre la URL publicada sigue en `T-006`.

## `T-001`: intento en Amplify y cambio a Cloudflare Pages (2026-12-13)

Rol: Developer (agente de `@hemcaceres`), operando la consola de AWS desde el Chrome de `@hemcaceres` con su sesión ya iniciada (él inició la sesión; el agente no vio ni escribió credenciales). `@hemcaceres` pidió en el hilo que el agente hiciera la configuración.

- **Monorepo:** en el asistente *Create new app* (repositorio `hemcaceres/MVPMOTO`, rama `claude/project-thread-2sjn5z`, monorepo con raíz `landing`), Amplify mostró el `amplify.yml` de la raíz (`npm run build`, salida `.next`), no el `landing/amplify.yml`. Primero falló con «Not Found» de la API de contenidos de GitHub, hasta que se agregó `landing/package.json`. Conclusión: aun en modo monorepo, Amplify usa el `amplify.yml` de la raíz.
- **Prueba local de la condición en el `amplify.yml` de la raíz:** se simularon los comandos con `AMPLIFY_MONOREPO_APP_ROOT=landing` desde `landing/` y desde la raíz (ambos generan el sitio y `test.mjs` da OK) y sin la variable (corren `npm ci` y `npm run build` como antes). El cambio se descartó después: el `amplify.yml` vuelve a ser el de `main`.
- **Creación rechazada:** *Guardar y desplegar* → «Error de compilación. Failed to create app. You have reached the maximum number of apps in this account». La lista de apps sigue mostrando sólo `MVPMOTO` (rama `main`). No se creó nada y la app no cambió.
- **Decisión:** `@hemcaceres` eligió **Cloudflare Pages (gratis)** en una tarjeta de decisión con tres opciones: Cloudflare Pages, la landing dentro de la app de Amplify, o pasar Amplify a plan pago. Se actualizaron `DEC-19`, [spec.md](spec.md) (alcance 6 y 7, AC-005, AC-006, diseño y «Preguntas resueltas», punto 7), [tasks.md](tasks.md) y [docs/despliegue.md](../../docs/despliegue.md). Con Pages, la landing se publica al mergear en `main`, en lugar del despliegue manual de Amplify. Cada merge lo decide `@hemcaceres`.

## `T-006`: primera publicación en Cloudflare Pages (2026-12-13)

Rol: Developer (agente de `@hemcaceres`), operando el panel de Cloudflare desde el Chrome de `@hemcaceres`. Él inició sesión en Cloudflare con GitHub y autorizó la app de Cloudflare sobre `hemcaceres/MVPMOTO`. El agente no vio ni escribió credenciales.

- **Proyecto:** Pages `motoenvios` (cuenta gratuita de `@hemcaceres`), repositorio `hemcaceres/MVPMOTO`, preset *None*, comando `node build.mjs && node test.mjs`, salida `dist`, raíz `landing`, variables `NODE_VERSION=22` y `LANDING_APP_URL` = URL vigente de la app en Amplify. Sin WhatsApp, email ni medición por ahora.
- **Rama de producción temporal:** `claude/project-thread-2sjn5z`, porque `main` todavía no tiene `landing/`. Al mergear el PR #39 se cambia a `main` (*Settings → Build → Branch control*).
- **Rutas observadas:** *Build watch paths* = `landing/*`, para que los cambios de la app no disparen builds de la landing.
- **Build (log de Cloudflare):** sha `bd65888`, Node 22.23.4, `F-11 landing: 14 casos OK`, 6 archivos subidos, «Success: Your site was deployed!».
- **URL:** `https://motoenvios.pages.dev` responde con el título «motoEnvios — Mensajería y mandados en moto en Argentina», portada, «Cómo funciona», secciones y pie «Versión de prueba» (verificado en Chrome). El entorno del agente no puede abrir `*.pages.dev` por su política de red, así que se midió con PageSpeed Insights desde Chrome.
- **AC-004 sobre la URL publicada (PageSpeed Insights, móvil, 2026-12-13 02:25 ART):** Rendimiento 100, Accesibilidad 100, Recomendaciones 100, SEO 100. Captura: [ac004-pagespeed-publicada.jpg](artifacts/ac004-pagespeed-publicada.jpg); informe: https://pagespeed.web.dev/analysis/https-motoenvios-pages-dev/yg96bg8cuw30sbugxjg75b?form_factor=mobile
- **Pendiente de `T-006`:** recorrido `ac002` desde un CTA publicado hasta «Elegir rol».

## Revisión independiente `P-06` / `T-009` (2026-12-13)

Rol: Verifier. Agente revisor de `@hemcaceres` (Claude Code) que no participó en la spec, la implementación ni la publicación de `F-11`, designado según `DEC-17` y `DEC-21`. Revisado: PR #39 @ `83b195d` contra [spec.md](spec.md) (versión de la rama), el diff completo, `landing/test.mjs`, las capturas de `artifacts/`, la sección «Landing» de [docs/despliegue.md](../../docs/despliegue.md) y la landing publicada.

**Dictamen: `APROBADO CON OBSERVACIONES` para mergear el PR #39.** No hay hallazgos que impidan el merge. `F-11` no queda Verificada: falta corregir `REV-F11-I01` y completar las comprobaciones pendientes de la tabla de abajo.

### Qué se comprobó

- **Pruebas:** `node landing/build.mjs && node landing/test.mjs` en Node 22.23.5 sobre `83b195d`: `F-11 landing: 14 casos OK`. Las pruebas ejercen lo que pide el contrato (orden de secciones, primera pantalla, zonas vacías y cargadas, 6 CTA, cambio de URL en un solo lugar, SEO, peso, medición opcional, contacto opcional, requisitos de repartidor y ausencia de Supabase o secretos).
- **Navegador real (Playwright, build local):** recorrido con `Tab` en 390×844: «Saltar al contenido», logo, «Ingresar», «Pedir un envío», «Quiero repartir», los 3 CTA de sección y las 6 preguntas, en orden lógico. Sin desborde horizontal (`scrollWidth` 390) con zonas cargadas en modo claro y oscuro.
- **Landing publicada (Chrome, 2026-12-13):** `https://motoenvios.pages.dev` sirve el título y el `h1` del contrato; 6 CTA, todos a `/ingresar` de la URL vigente de la app; `robots.txt`, `sitemap.xml` y `og.png` responden `200`; sin script de medición; pie «motoEnvios · Argentina · 2026 · Versión de prueba»; zonas vacías con sólo el texto general. Al tocar «Pedir un envío» abre `/ingresar` de la app en la misma pestaña.
- **Contexto de producto:** marca «motoEnvios» con la grafía de `DEC-18` y prueba que rechaza otras grafías; mensaje nacional sin ciudad fuera de zonas; sitio aparte de la app; «Versión de prueba»; mismo tono y logo del coatí de la app (`landing/src/icon.svg` es idéntico a `public/icon.svg`); comercios primero; requisitos de repartidor sólo los de la app, sin licencia ni seguro; sólo planes gratuitos.
- **Datos personales:** ni el diff ni la historia de la rama contienen el número de WhatsApp de `@hemcaceres`. El único número es el ficticio de la prueba (`+54 9 11 0000-0000`). Las capturas no muestran datos personales.
- **Independencia de la app:** fuera de `landing/` sólo cambian `.gitignore`, `eslint.config.mjs`, un paso de `pr-checks` y documentación. `amplify.yml` y el código de la app no cambian.
- **Guía:** la sección «Landing» de `docs/despliegue.md` alcanza para reconstruir el proyecto de Pages. *Build watch paths* `landing/*` es correcto: en Cloudflare `*` también abarca subcarpetas.

### Hallazgo a corregir antes de Verificada

- **`REV-F11-I01` — Contraste de la etiqueta «Disponible» en modo oscuro.** `.estado-disponible` usa texto `#fff` sobre `--selva` oscuro `#5FAF7A`: contraste de 2,66:1, por debajo de AA (4,5:1). Lo confirmó el navegador con una zona `disponible` en modo oscuro. Hoy no se ve porque `zonas.json` está vacío, pero aparece con la primera zona y AC-004 pide AA en modo oscuro. Arreglo sugerido: en modo oscuro, texto `#0E1410` (`surface-base-dark`) para esa etiqueta, y una captura con zonas cargadas en modo oscuro.

### Comprobaciones pendientes antes de Verificada (no bloquean el merge)

| Pendiente | AC | Qué falta |
|---|---|---|
| `ac002-*.png` | AC-002 | Recorrido real en el teléfono desde un CTA publicado hasta «Elegir rol» con un email del equipo (enmascarado). |
| Vista previa en WhatsApp y JSON-LD | AC-003 | Captura `ac003-whatsapp.png` y validación con una herramienta pública de datos estructurados. Ver `REV-F11-O01`. |
| CI del head | AC-005 | Enlace al run de `pr-checks` en verde sobre el head final (en este momento el run de `83b195d` está en curso). |
| Contacto | Alcance 1.9 | Cargar `LANDING_WHATSAPP` y, cuando funcione el reenvío de `F-10`, `LANDING_CONTACT_EMAIL`. Hoy la landing publicada no muestra contacto. |
| Medición | Alcance 8 | Cargar `LANDING_CF_ANALYTICS_TOKEN` (opcional según el contrato; hoy sin medición). |
| Dominio | AC-006 | Depende de `F-10` (`T-007`). |

### Observaciones (no bloquean)

- **`REV-F11-O01`:** `canonical`, `og:url`, `og:image`, `robots.txt` y `sitemap.xml` apuntan a `https://motoenvios.com.ar`, que todavía no sirve la landing. Si se comparte `motoenvios.pages.dev` por WhatsApp antes de `F-10`, la vista previa sale sin imagen. Opciones: esperar al dominio para `ac003-whatsapp.png`, o poner por ahora `LANDING_SITE_URL=https://motoenvios.pages.dev` en Pages y sacarla al conectar el dominio.
- **`REV-F11-O02`:** la evidencia de «Implementación local» dice que `landing/` incluye un `amplify.yml` en formato monorepo; ya no existe en la rama (se quitó en `bd65888`). Conviene aclararlo en esa entrada o en una nota posterior.
- **`REV-F11-O03`:** en [decisions.md](../../docs/decisions.md), el título de `DEC-19` y la alternativa (b) siguen diciendo Amplify. El cambio a Cloudflare Pages está al final de `DEC-21`. Conviene que `DEC-19` diga Cloudflare Pages o remita al cambio.
- **`REV-F11-O04`:** en [spec.md](spec.md), «Aprobación del contrato» sigue en «Pendiente» aunque el PR #31 se mergeó (`e87d9ae`), y en «Preguntas resueltas» hay dos puntos numerados 7.
- **`REV-F11-O05`:** el cambio de proveedor (Amplify → Cloudflare Pages) modifica el alcance 6 y 7, AC-005 y AC-006 del contrato aprobado. Lo eligió `@hemcaceres` en una tarjeta de decisión y queda registrado; su merge del PR #39 aprueba también ese ajuste del contrato.
- **`REV-F11-O06`:** la prueba de peso de AC-004 suma `index.html` e `icon.svg` más una estimación de 8 KB del script de Cloudflare, en lugar de medirlo. Lo compensa la medición publicada (PageSpeed 100 y 12,7 KB en Lighthouse local).
- **`REV-F11-O07`:** en la guía, paso 4 del dominio, si `curl -I http://motoenvios.com.ar` no redirige a `https://`, activar *SSL/TLS → Edge Certificates → Always Use HTTPS* en la zona.
- **`REV-F11-O08`:** hasta `F-10`, los CTA llevan a la app con la marca vieja («motoMandado — Envíos en moto en Puerto Iguazú»). Es esperable y lo resuelve `F-10`; conviene no difundir la landing antes.
- **`REV-F11-O09`:** el borrador de zonas decía «Ya funciona en: …» y «Muy pronto en: …»; la implementación usa una lista con etiqueta por zona. Equivale al contrato («con su estado»).

El Developer corrige `REV-F11-I01` y registra la comprobación; este revisor confirma su cierre y el de las comprobaciones pendientes, sin repetir toda la revisión.

## Correcciones de la revisión independiente (P-07, 2026-12-13)

- **Contraste de la etiqueta «Disponible» en modo oscuro:** usaba texto blanco sobre `--selva` oscuro (#5FAF7A), con un contraste de alrededor de 2,6:1. Se agregó `--on-selva`: #FFFFFF en claro (8,64:1 sobre #1E5631) y #0E1410 en oscuro (7,01:1 sobre #5FAF7A). `node landing/test.mjs`: 14 casos OK.
- **Vista previa al compartir:** `og:image`, `canonical` y `sitemap.xml` apuntaban a `https://motoenvios.com.ar`, que todavía no está conectado. En Cloudflare Pages se cargó `LANDING_SITE_URL=https://motoenvios.pages.dev` de forma temporal. En `T-007` se borra la variable para volver al dominio final.
- **Vista previa en WhatsApp (celular de `@hemcaceres`, 2026-12-13 02:44 ART):** al enviar `https://motoenvios.pages.dev/?v=3`, WhatsApp muestra la imagen `og.png`, el título «motoEnvios — Envíos y mandados en moto», la descripción y el dominio. Los envíos anteriores al cambio de `LANDING_SITE_URL` habían quedado en caché mostrando solo el dominio. Captura recortada a esa burbuja: [ac003-whatsapp.png](artifacts/ac003-whatsapp.png).
- **WhatsApp de contacto (2026-12-13 02:36 ART):** `@hemcaceres` cargó `LANDING_WHATSAPP` él mismo en Cloudflare Pages (*Settings → Variables and secrets*, producción). El agente no vio ni escribió el número. Después de reintentar el despliegue de producción, `https://motoenvios.pages.dev` muestra el enlace «Escribinos por WhatsApp» en «Contacto» (verificado en Chrome). El número no figura en el repositorio ni en esta evidencia.
- **Celular real (2026-12-13 02:39 ART):** `@hemcaceres` abrió `https://motoenvios.pages.dev/?v=2` en su celular, en modo oscuro: portada, botones y moto se ven bien, sin desborde. Captura: [ac004-celular-real-oscuro.png](artifacts/ac004-celular-real-oscuro.png).

## Confirmación del revisor sobre `40aab20` (`P-06`, 2026-12-13)

Rol: Verifier (el mismo agente revisor independiente). Sólo se revisa lo corregido.

- **`REV-F11-I01`: cerrado.** Build con una zona `disponible` y otra `muy pronto` en Playwright (390×844): en modo oscuro la etiqueta queda con texto `#0E1410` sobre `#5FAF7A` (alrededor de 7:1, cumple AA) y en claro con `#FFFFFF` sobre `#1E5631`. `node landing/test.mjs`: 14 casos OK.
- **`REV-F11-O01`: atendida.** En la landing publicada (Chrome), `og:image` y `canonical` apuntan a `https://motoenvios.pages.dev/` y `og.png` responde `200`, y el CSS publicado ya incluye `--on-selva`. Queda pendiente la captura `ac003-whatsapp.png` y borrar `LANDING_SITE_URL` en `T-007`.
- **Contacto por WhatsApp (sobre `07ec71a`): comprobado.** La landing publicada muestra «Escribinos por WhatsApp» con un enlace `wa.me` bien formado (Chrome; el revisor no anotó el número). El email se carga cuando funcione el reenvío de `F-10`.
- Siguen pendientes para Verificada: `ac002`, `ac003-whatsapp.png` y la validación del JSON-LD, la CI en verde del head final y AC-006 (después de `F-10`).

## Producción desde `main` (2026-12-13)

- `@hemcaceres` mergeó el PR #39 (`f86ace0`) con CI en verde en el head `048827f` («Tipos, lint y build» y «Supabase local, RPC/RLS y E2E» en éxito).
- En Cloudflare Pages se cambió la rama de producción de `claude/project-thread-2sjn5z` a `main` (*Settings → Build → Branch control*). Se reintentó el despliegue de `main` @ `f86ace0`, que quedó como producción con resultado *success* (2:56 a. m. ART). `https://motoenvios.pages.dev` muestra la landing con «Escribinos por WhatsApp». Desde ahora, cada merge en `main` que toque `landing/` se publica solo.
- **Confirmaciones del revisor independiente (hilo «Revisar de forma independiente la landing F-11», 2026-12-13):** `ac003-whatsapp.png` es correcta (título, descripción e imagen con el dominio `motoenvios.pages.dev`, sin datos personales) y CI quedó en verde en `048827f` en los dos jobs. Con eso se confirman la vista previa de AC-003 y el CI de AC-005.
- **JSON-LD (AC-003), validador público de Schema.org sobre `https://motoenvios.pages.dev/` (producción `f86ace0`):** detecta `Organization` (`name` motoEnvios, `url`, `logo` `apple-touch-icon.png`, `description`) con 0 errores y 0 advertencias. Captura: [ac003-jsonld-validator.jpg](artifacts/ac003-jsonld-validator.jpg).
- **Pendiente para Verificada:** recorrido `ac002` hasta «Elegir rol» con un email que no sea admin (enmascarado), y AC-006 después de `F-10`.

## `T-007`: dominio `motoenvios.com.ar` (2026-12-13)

Rol: Developer (agente de `@hemcaceres`), operando el panel de Cloudflare desde su Chrome. `F-10` avisó que la zona está activa (plan Free, desde las 14:10 ART) y que la raíz y `www` quedaban libres.

- **Raíz:** en Pages *motoenvios → Custom domains* se agregó `motoenvios.com.ar`. Cloudflare creó `CNAME @ → motoenvios.pages.dev` con proxy. No se tocaron los registros de `F-10` (MX y TXT de Email Routing, TXT `brevo-code`, DKIM, `_dmarc`, `app` ni la validación de ACM).
- **`www`:** registro `CNAME www → motoenvios.com.ar` con proxy, y una *Redirect Rule* creada desde la plantilla «Redirect from WWW to root»: patrón `http*://www.motoenvios.com.ar/*` → `https://motoenvios.com.ar/${2}`, código `301`, conservando la query string.
- **URL del sitio:** se borró la variable temporal `LANDING_SITE_URL`, así que el sitio vuelve al valor por defecto `https://motoenvios.com.ar`, y se reintentó el despliegue de producción (`main`, *success*).
- **Comprobación en Chrome:** el entorno del agente no puede abrir el dominio por su política de red, así que no hay `curl -I`. `http://www.motoenvios.com.ar/?prueba=1` y `https://www.motoenvios.com.ar/?prueba=2` terminan en `https://motoenvios.com.ar/?prueba=2`. En el primer intento, apenas creada la regla, `www` dio 522 hasta que la regla se propagó. `https://motoenvios.com.ar/` muestra la landing con HTTPS ([ac006-dominio.jpg](artifacts/ac006-dominio.jpg)) y `sitemap.xml` lista `https://motoenvios.com.ar/`.
- **CTA (2026-12-13, 15:36 ART):** `F-10` avisó que `app.motoenvios.com.ar` funciona de punta a punta (PR #44). Se cambió `LANDING_APP_URL` a `https://app.motoenvios.com.ar` en Pages y se reintentó la producción (*success*). En Chrome, «Pedir un envío» de `https://motoenvios.com.ar/` lleva a `https://app.motoenvios.com.ar/ingresar` («Ingresá a motoEnvios»): [ac002-ingresar.jpg](artifacts/ac002-ingresar.jpg). Falta seguir el recorrido hasta «Elegir rol» con un email que no sea admin.

## Recorrido `ac002` y confirmación del revisor (2026-12-13)

- **Recorrido real (AC-002):** `@hemcaceres` abrió `https://motoenvios.pages.dev` en su celular (Android, Chrome, modo oscuro), tocó «Pedir un envío», ingresó con un alias nuevo de su email (cuenta nueva, no administradora) y el código recibido, y la app mostró «¿Cómo vas a usar motoMandado?» con las tres opciones vigentes: «Tengo un comercio», «Quiero mandar algo» y «Quiero repartir» (`F-01`). Captura [ac002-elegir-rol.png](artifacts/ac002-elegir-rol.png), con el email enmascarado por el revisor antes de versionarla (`DEC-07`). La app todavía muestra la marca anterior y «Puerto Iguazú»; lo resuelve `F-10` (`REV-F11-O08`).
- **Confirmación del revisor independiente (`P-06`):** AC-001..AC-005 quedan satisfechos con evidencia en `main`: capturas y pruebas (AC-001), CTA probados y recorrido real (AC-002), etiquetas, vista previa de WhatsApp y JSON-LD válido (AC-003), Lighthouse/PageSpeed, teclado y contraste en modo oscuro (AC-004), y CI en verde e independencia de la app (AC-005). `REV-F11-I01` está cerrado y las observaciones `REV-F11-O02`..`O09` no impiden aceptar. `F-11` queda pendiente sólo de AC-006 (dominio, `T-007` después de `F-10`), que confirmará este revisor sin repetir la revisión.

## Confirmación del revisor: AC-006 (2026-12-13)

Rol: Verifier (revisor independiente `P-06`). Comprobado en Chrome, porque el entorno del agente no alcanza el dominio por su política de red:

- `http://www.motoenvios.com.ar/?prueba=1` redirige a `https://motoenvios.com.ar/?prueba=1` (conserva la consulta). `http://motoenvios.com.ar/` y `https://www.motoenvios.com.ar/` redirigen a `https://motoenvios.com.ar/`. La página carga por HTTPS sin aviso de certificado.
- En `https://motoenvios.com.ar/`, `canonical`, `og:image` y `sitemap.xml` apuntan a `https://motoenvios.com.ar/`, y `robots.txt` responde `200`. Los 6 CTA van a `https://app.motoenvios.com.ar/ingresar`.
- `https://app.motoenvios.com.ar/ingresar` muestra «Ingresá a motoEnvios» con el título «motoEnvios — Envíos y mandados en moto» (marca de `F-10`).
- **AC-006: satisfecho.** Con esto, y con AC-001..AC-005 ya confirmados, la revisión independiente no tiene pendientes que impidan marcar `F-11` como Verificada. La repetición de `ac002` hasta «Elegir rol» con el dominio final (`T-007`) es una comprobación de continuidad: el recorrido ya se probó desde la landing (`ac002-elegir-rol.png`) y el cambio de URL de los CTA está cubierto por `test.mjs` y por esta comprobación.
