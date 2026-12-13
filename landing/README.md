# Landing de motoEnvios (`F-11`)

Sitio 100 % estático de `https://motoenvios.com.ar`. No depende del código de la app ni de Supabase, y no usa secretos. Contrato: [specs/F-11/spec.md](../specs/F-11/spec.md).

## Construir y ver

Requiere Node.js 22. No hay dependencias que instalar.

```bash
node landing/build.mjs          # genera landing/dist/
node landing/test.mjs           # pruebas de contenido, enlaces, SEO y peso
npx serve landing/dist          # o cualquier servidor estático
```

## Configuración (variables de build)

Todas son opcionales. En Cloudflare Pages se cargan como variables de entorno del proyecto (*Settings* → *Variables and Secrets*).

| Variable | Para qué | Si falta |
|---|---|---|
| `LANDING_APP_URL` | Origen de la app a la que llevan los botones (se agrega `/ingresar`) | `https://app.motoenvios.com.ar` |
| `LANDING_SITE_URL` | URL pública de la landing (canonical, Open Graph, sitemap) | `https://motoenvios.com.ar` |
| `LANDING_WHATSAPP` | Número de WhatsApp de contacto, sólo dígitos con código de país (ej. `549…`). **No se versiona.** | No se muestra el enlace de WhatsApp |
| `LANDING_CONTACT_EMAIL` | Email de contacto (ej. `hola@motoenvios.com.ar`), cuando el reenvío de `F-10` esté listo | No se muestra el email |
| `LANDING_CF_ANALYTICS_TOKEN` | Token del sitio en Cloudflare Web Analytics | Sin medición |
| `LANDING_VERSION_PRUEBA` | `false` quita la leyenda «Versión de prueba» del pie (lanzamiento) | Se muestra la leyenda |

## Zonas habilitadas

Se editan sólo en [zonas.json](zonas.json): una lista de objetos `{ "nombre": "Puerto Iguazú", "provincia": "Misiones", "estado": "disponible" | "muy pronto" }`. La lista vacía muestra sólo «Vamos habilitando zonas de a poco en la Argentina».

## Imágenes

`src/og.png` (1200×630, vista previa al compartir) y `src/apple-touch-icon.png` (180×180) se generan desde HTML con `node landing/scripts/imagenes.mjs` (usa Playwright, instalado en el entorno de desarrollo). Se versionan para que el build no necesite navegador.
