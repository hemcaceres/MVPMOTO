# Revisión de vigencia y verificación — Architecture Spine motoMandado

- **Fecha:** 2026-11-28
- **Lente:** cada decisión comprometida, ¿fue verificada contra fuentes actuales o se afirmó de memoria? Versiones vigentes, si cada tecnología existe y encaja, y valores por defecto en vivo del starter.
- **Documento revisado:** `ARCHITECTURE-SPINE.md` (status: draft)
- **Modo:** solo lectura, con verificación web.

## Veredicto

El stack está vigente y las versiones fijadas ya estaban verificadas. Hay **un bloqueo de términos de uso**: según la documentación de Mapbox, las respuestas de su Geocoding API solo pueden usarse con un mapa de Mapbox, y el spine las combina con Leaflet + tiles de OSM. Además, guarda en la base coordenadas geocodificadas, algo que el modo gratuito ("temporary") prohíbe. Lo demás que se revisó existe y encaja. Quedan precisiones por escribir: el mecanismo de Realtime, quién dispara los reembolsos y la longitud del OTP.

## Ya verificado antes (no se repitió)

Next.js 16.4.x y el starter `with-supabase`, el renombre a `proxy.ts`, `mercadopago` 3.6.2, Leaflet 1.9.4, los límites de Supabase Free, Vercel Hobby (no comercial), las cuotas gratuitas de Mapbox, `web-push` y que Web Push en iOS requiere instalar en la pantalla de inicio. No se encontró nada que contradiga esas verificaciones.

## Hallazgos

### H1 — ALTA: Mapbox Geocoding con Leaflet + OSM incumple los términos, y guardar coordenadas exige geocodificación "permanent" (sin capa gratuita)

- **Dónde:** Stack ("Leaflet + tiles de OpenStreetMap", "Mapbox Directions y Geocoding (plan gratuito)"), AD-9 y el modelo de datos (`envios` con origen y destino como `geography`).
- **Evidencia:**
  - La documentación de la Geocoding API dice: *"You may only use responses from the Geocoding API in conjunction with a Mapbox map."* El spine muestra los resultados sobre tiles de OSM en Leaflet, que no es un mapa de Mapbox.
  - El resultado por defecto es "temporary": *"Temporary results are not allowed to be cached, while Permanent results are allowed to be cached and stored indefinitely."* La guía de Mapbox agrega: *"You cannot store the coordinate results for future use."* El spine guarda las coordenadas de origen y destino del Envío, y además las usa para `ST_DWithin` y `ST_Covers`.
  - La geocodificación permanente se pide con `permanent=true` y *"requires that you have a valid credit card on file"*. Según fuentes de terceros, no tiene capa gratuita (desde unos USD 5 cada 1.000 solicitudes). Eso contradice el supuesto de "plan gratuito" del Stack.
  - Directions: la API v5 sigue vigente, pero no pude leer las cláusulas de las Product Terms (PDF del 20/10/2026) sobre mostrar o guardar sus resultados. Es probable que tenga una restricción parecida y **no está confirmado**.
- **Corrección concreta (elegir una opción y registrarla en el spine):**
  1. **Seguir con Mapbox y convertir el mapa en un "Mapbox map":** en Leaflet, usar los raster tiles de Mapbox (Static Tiles API, con logo y atribución de Mapbox) en lugar de los tiles de OSM. Para guardar coordenadas, llamar a Geocoding v6 con `permanent=true` y presupuestar ese costo (requiere tarjeta registrada). Otra opción es que el Cliente fije el punto en el mapa y guardar solo esa coordenada, sin persistir el resultado del geocoder.
  2. **Cambiar de proveedor de geocodificación y ruteo** por uno cuyos términos permitan guardar resultados y usarlos con cualquier mapa (por ejemplo, un servicio basado en OSM como OpenRouteService o GraphHopper, o Nominatim propio). Antes de comprometerse, hay que verificar sus términos y cuotas.
  - En ambos casos, leer el PDF de Product Terms para confirmar qué se permite con los resultados de Directions y con guardar `distancia_m`.
- **Fuentes:** https://docs.mapbox.com/api/search/geocoding/ · https://docs.mapbox.com/help/dive-deeper/understand-temporary-vs-permanent-geocoding/ · https://www.mapbox.com/legal/product-terms · https://www.usagepricing.com/blueprint/mapbox (precio de "permanent", fuente de terceros)

### H2 — MEDIA: no está definido quién dispara los reembolsos, y Vercel Hobby no tiene cron frecuente

- **Dónde:** AD-5 ("Los reembolsos los ejecuta un handler de servidor a partir de filas `reembolso` pendientes") y AD-7 (`expirar_envios()` genera esas filas desde `pg_cron`).
- **Evidencia:** en Vercel Hobby, los cron jobs corren como mucho **una vez por día**, con precisión de ±59 minutos, y una expresión más frecuente falla al desplegar. El spine no dice qué despierta al handler de Next.js cuando `pg_cron` crea un reembolso. `pg_net`, la pieza habitual para que Postgres llame a un endpoint HTTP, no figura en el Stack, y la documentación de Supabase lo marca como **beta** ("Functions signatures may change").
- **Corrección:** elegir el disparador y escribirlo en AD-5/AD-7. Opciones:
  - (a) `pg_cron` → `pg_net` hace un POST a `/api/reembolsos`, firmado con un secreto compartido. En ese caso, agregar `pg_net` al Stack y aceptar explícitamente que está en beta.
  - (b) Ejecutar el reembolso en línea, en la Server Action o el webhook que cancela, y dejar `expirar_envios` solo para marcar estados, con un reintento manual desde el panel de Administrador.
  - (c) Usar un cron externo gratuito.
  - En todos los casos, el handler tiene que ser idempotente (ya lo cubre `X-Idempotency-Key`).
- **Fuentes:** https://vercel.com/docs/cron-jobs/usage-and-pricing · https://supabase.com/docs/guides/database/extensions/pg_net

### H3 — MEDIA: Realtime con `postgres_changes` funciona, pero Supabase recomienda Broadcast; falta fijar el mecanismo y sus condiciones

- **Dónde:** AD-6.
- **Evidencia:**
  - La guía oficial llama a Broadcast *"the recommended method for scalability and security"* y dice que Postgres Changes *"does not scale as well as Broadcast"*.
  - Postgres Changes *"authorizes every event against each subscriber"* y procesa los cambios en un solo hilo.
  - En una instancia Micro con RLS, la estimación es de unos 3.000 mensajes por segundo. Para la escala del prototipo (decenas de motos con un upsert cada 10 a 15 s) alcanza de sobra.
  - Advertencias: *"RLS policies are not applied to `DELETE` statements"*, y la tabla tiene que estar en la publicación `supabase_realtime`.
  - La política RLS de AD-6 hace un join con `envios`, y se evalúa por evento y por suscriptor.
- **Corrección:** escribir en AD-6 cuál de estas dos opciones se usa.
  - **Postgres Changes para el prototipo:** agregar `ubicaciones` a la publicación `supabase_realtime`, filtrar con `filter: motociclista_id=eq.<id>`, nunca borrar filas (solo upsert), e indexar `envios(motociclista_id, estado)` para la política.
  - **Broadcast desde la base, recomendado si se espera crecer:** un trigger en `ubicaciones` llama a `realtime.broadcast_changes` sobre el tema privado `ubicacion:<motociclista_id>`, con RLS en `realtime.messages` y el cliente usando `private: true` y `setAuth()`.
- **Fuentes:** https://supabase.com/docs/guides/realtime/subscribing-to-database-changes · https://supabase.com/docs/guides/realtime/postgres-changes

### H4 — BAJA: `pg_cron` y PostGIS en el plan Free están confirmados solo de forma indirecta

- **Evidencia:** la documentación oficial confirma que la plataforma hospedada soporta `pg_cron` (jobs de "every second to once a year", hasta 8 concurrentes y 10 minutos por job) y PostGIS, que se habilita desde Extensions e instala en el esquema `extensions`. No encontré una página oficial que diga "disponible en Free". Fuentes de terceros afirman que `pg_cron` está en todos los planes. Ninguna fuente indica una restricción por plan. El riesgo es bajo.
- **Detalles a tener en cuenta:** un proyecto Free pausado detiene `pg_cron`, así que `expirar_envios` no corre. Supabase recomienda instalar PostGIS en el esquema `extensions` y no en `public`, porque el Security Advisor marca `spatial_ref_sys`.
- **Corrección:** que la primera migración haga `create extension if not exists postgis with schema extensions; create extension if not exists pg_cron;` y una prueba de humo en el proyecto Free real el día 0. Anotar en AD-9 el esquema `extensions`.
- **Fuentes:** https://supabase.com/docs/guides/database/extensions/pgcron · https://supabase.com/docs/guides/cron · https://supabase.com/docs/guides/database/extensions/postgis

### H5 — BAJA: OTP por email, firma de Mercado Pago y versiones de Mapbox confirmadas, con matices

- **Supabase Auth, OTP por email:** sigue soportado. `signInWithOtp` envía un código si la plantilla incluye `{{ .Token }}`, y se valida con `verifyOtp({ email, token, type: 'email' })`. Hay fuentes que indican que los proyectos nuevos pueden traer **8 dígitos** por defecto (configurable de 6 a 10), y la expiración también es configurable. **Corrección:** no fijar 6 dígitos en la interfaz; definir la longitud y el TTL en `supabase/config.toml` y en el panel, y editar la plantilla para que muestre `{{ .Token }}`. Fuente: https://supabase.com/docs/guides/auth/auth-email-passwordless
- **Mercado Pago, webhook:** vigente. El header `x-signature` trae `ts=…,v1=…`. Se calcula un HMAC-SHA256 en hexadecimal sobre `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, con el secreto del panel, y se compara en tiempo constante. Checkout Pro lo soporta y los SDK traen un validador. **Corrección:** documentar en AD-5 el manifiesto exacto, tomar `data.id` del query string, rechazar `ts` viejos para evitar reenvíos y responder 401 si la firma no valida. No confirmé que `mercadopago` 3.6.2 para Node exponga el validador; si no lo hace, implementar el HMAC a mano. Fuente: https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks
- **Mapbox, versiones:** Directions **v5** está vigente (`/directions/v5/{profile}/…`). No hay perfil de moto, así que usar `mapbox/driving` y explicitarlo en AD-9. Geocoding **v6** está vigente (`/search/geocode/v6/forward`); en v6, el modo "permanent" es un parámetro y no otro endpoint (ver H1). Fuentes: https://docs.mapbox.com/api/navigation/directions/ · https://docs.mapbox.com/api/search/geocoding/
- **Tiles de OSM:** si se mantienen, la política de uso de tile.openstreetmap.org no acepta uso intensivo ni comercial. Antes del piloto conviene un proveedor de tiles; si se adopta la opción 1 de H1, quedan reemplazados por los de Mapbox.

## Resumen de acciones sobre el spine

1. **Stack y AD-9:** resolver el conflicto entre Mapbox y OSM (H1) y fijar el perfil `mapbox/driving`.
2. **AD-5 y AD-7:** definir el disparador de reembolsos; si se usa `pg_net`, agregarlo al Stack como beta (H2).
3. **AD-6:** fijar Postgres Changes o Broadcast, con sus condiciones (H3).
4. **AD-8:** no fijar la longitud del OTP en la interfaz (H5).
5. **Primera migración:** extensiones en el esquema `extensions` y prueba de humo en Free (H4).
