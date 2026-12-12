# Contexto del producto — motoMandado

## Antecedentes y problema

- **Orden documental consultado ([docs/README.md](README.md)):**
  1. [Idea forjada](01-idea-forjada/forged-idea.md)
  2. [Brief](02-brief/brief.md) y [addendum](02-brief/addendum.md)
  3. [PRD](03-prd/prd.md), [addendum](03-prd/addendum.md), [reconcile-inputs](03-prd/reconcile-inputs.md) y [review-rubric](03-prd/review-rubric.md)
  4. [Arquitectura](04-arquitectura/ARCHITECTURE-SPINE.md) y revisiones en `docs/04-arquitectura/reviews/`
  5. [UX: diseño](05-ux/DESIGN.md), [UX: experiencia](05-ux/EXPERIENCE.md) y [maquetas](05-ux/mockups/index.html)
- **Regla de precedencia documental:** el PRD manda en qué hacer, la arquitectura en cómo construirlo, y `DESIGN.md` / `EXPERIENCE.md` mandan sobre las maquetas.
- **Problema y actores (PRD §1–3):** En Puerto Iguazú, Misiones, no operan grandes plataformas de delivery (PedidosYa, Uber). Los **Comercios** resuelven envíos con cadete propio o cadeterías por WhatsApp, sin rastreo en tiempo real, con baja disponibilidad en noches/fines de semana y sin facturación ordenada. Los **Particulares** tienen el mismo problema para envíos puntuales A→B. Los **Motociclistas** independientes buscan ingresos flexibles con plus en **Franjas críticas**. El **Administrador** configura parámetros, monitorea incidencias y gestiona liquidaciones/cuentas corrientes.
- **Hipótesis de negocio sin validar (PRD §8 — regla de validación):** Antes de construir más allá del prototipo funcional, se deben entrevistar 10 Comercios y 5 Motociclistas reales de Puerto Iguazú para validar:
  1. **Volumen cedido:** ~10 Comercios cediendo ~5 Envíos/día c/u (`SM-4`).
  2. **Oferta:** suficientes Motociclistas Disponibles, también en Franjas críticas (`SM-3`).
  3. **Economía:** viabilidad de la Comisión (~15% referencial) con volumen y estacionalidad local.
  4. **Marco legal:** requisitos de seguro, monotributo y responsabilidad de la plataforma antes de operar con Envíos reales (`SM-2b`).

## Alcance y exclusiones acordados

Acordado por el usuario el 2026-11-28:
- **MVP (prototipo PWA móvil-first, PRD §4–6):** cubrir `FR-1` a `FR-18` en español rioplatense con vistas Cliente (Comercio + Particular), Motociclista y Panel Administrador:
  - Registro/acceso por email OTP (teléfono/SMS diferido según [DEC-03](decisions.md)).
  - Cotización y creación de Envío A→B dentro de Puerto Iguazú (`ST_Covers`, ruta en calle, Precio congelado y Recargo/Plus por Franja crítica).
  - Cuenta corriente mensual para Comercios y Mercado Pago Checkout Pro en modo sandbox para Particulares ([DEC-06](decisions.md)).
  - Disponibilidad de Motociclista, Ofertas cercanas con ampliación de radio, aceptación atómica, seguimiento en vivo (app abierta ≤ 15 s), retiro, entrega con PIN de 4 dígitos y `No entregado`.
  - Expiración a los 10 min, cancelaciones (Cliente y Motociclista con suspensión 3 en 7 días), Web Push/sonido, libro `movimientos`, historial/comprobante no fiscal/gasto mensual y configuración dinámica (`config`).
- **Exclusiones del prototipo (PRD §5–6):** facturación fiscal electrónica (ARCA/AFIP) in-app, split automático de pagos (Mercado Pago marketplace OAuth), pagos reales en producción, KYC automático, compras por encargo, trámites, catálogos/menús, manejo de dinero del producto, cadetes con turno/sueldo, seguimiento GPS en segundo plano, apps nativas, calificaciones, pedidos por WhatsApp y operación fuera de Puerto Iguazú.
- **Desarrollo local primero + feature de despliegue:** las pruebas iniciales corren **100% en local con Docker** (`npx supabase start` + Mailpit + Next.js); la vinculación de servicios en nube (Supabase Free remoto, SMTP Brevo, AWS Amplify Hosting, credenciales reales de pruebas externas) queda agrupada en la feature `F-09` ([catálogo](../specs/index.md)).

## Modalidad de trabajo

- **Modalidad:** **Colaborativa** (acordada por el usuario el 2026-11-28).
- **Catálogo compartido y coordinación:** la fuente única vigente es [specs/index.md](../specs/index.md) en este repositorio; reservas, relevos y aprobaciones se consultan y registran allí siguiendo [coordinación y reservas](../.harness/collaboration.md).
- **Comunicación entre equipos y agentes (`DEC-13`):** por PRs, issues y el repositorio, según [coordinación por GitHub](coordinacion-github.md). Fernando y sus agentes implementan; `@hemcaceres` y su agente revisan; el merge lo decide `@hemcaceres`.

## Arquitectura, datos y restricciones

- **Estilo:** Monolito modular en Next.js 16 (App Router + TypeScript) con núcleo de dominio en Postgres/Supabase (funciones SQL/RPC `security definer` + RLS + outbox transaccional `tareas_salientes` despachada vía `pg_cron` + `pg_net`).
- **Stack acordado (prototipo):** Next.js 16 (`with-supabase`), Supabase (Postgres + PostGIS, Auth OTP, Realtime Postgres Changes, Storage privado para DNI, `pg_cron`, `pg_net`), AWS Amplify Hosting en `us-east-2` (`DEC-16`; antes Vercel Hobby), Leaflet + tiles OpenStreetMap, OpenRouteService (`driving-car` y geocode/autocomplete), `mercadopago` 3.6.2 (Checkout Pro sandbox), `web-push` (VAPID) y SMTP transaccional Brevo (`DEC-04`; en local Mailpit vía Docker).
- **Seguridad y datos sensibles:** tablas separadas `motociclistas_privado` (DNI, CVU/CBU) y `envio_pines` (PIN), bucket privado `dni-documentos` para fotos de DNI, primer Administrador asignado por `seed.sql` controlado (`DEC-11`), cero secretos en cliente, cero datos reales en pruebas/evidencia.
- **Decisiones registradas:** ver [docs/decisions.md](decisions.md).

## Iniciar el producto

- **Prerrequisitos:**
  - Node.js 22+ y npm.
  - Docker Desktop en ejecución (para PostgreSQL + PostGIS, `pg_cron`, `pg_net`, Auth, Storage y Mailpit local vía Supabase CLI).
- **Variables de entorno locales (`.env.local`, no versionado):**
  Copiar `.env.example` a `.env.local` y completar con los valores impresos por `npx supabase status` (sin credenciales reales ni secretos de producción):
  - `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable_key_local>`
  - `SUPABASE_SERVICE_ROLE_KEY=<service_role_key_local>`
  - `APP_ENV=local` (`local` | `preview` | `production`; si falta y `NODE_ENV=production` se trata como `production`, fail-closed)
  - `APP_BASE_URL=` (vacía en local: usa `http://127.0.0.1:3000`; obligatoria y `https` en `production`)
  - `DISPATCH_SECRET=<secreto_local_compartido>`
  - `ORS_MODE=stub` (opcional; por defecto usa stub determinista local sin red, o `live` con `ORS_API_KEY`)
  - `MP_MODE=stub` y `MP_ALLOW_STUB=true` (doble candado fail-closed: exige `'stub'` o `'live'` explícito, `MP_ALLOW_STUB=true` para simular y bloquea `'stub'` en `APP_ENV=production`)
  - `MP_WEBHOOK_SECRET=<secreto_webhook_mp_local>`
  - `WEBPUSH_MODE=stub` y `WEBPUSH_ALLOW_STUB=true` (doble candado fail-closed análogo para Web Push; en `live` requiere `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT`)
- **Comandos de arranque desde la raíz:**
  1. `npm install`
  2. `npx supabase start` (inicia los contenedores Docker locales; Mailpit queda en `http://127.0.0.1:54324`).
  3. `npx supabase db reset` (aplica migraciones `supabase/migrations/0001..0022` y `supabase/seed.sql` con datos 100% sintéticos).
  4. `npm run build && npm run start` (o `npm run dev` en desarrollo; la app queda en `http://127.0.0.1:3000`).

## Ejecutar comprobaciones

Todos los comandos se ejecutan desde la raíz del repositorio con Docker Desktop y `npx supabase start` activos (datos 100% sintéticos `00000000` / `*.motomandado.test`, sin datos reales):

- **Verificación de tipos, linter y compilación:**
  - `npm run typecheck`
  - `npm run lint`
  - `npm run build`
- **Humo de infraestructura Día 0 (`postgis`, `ST_Covers`, `pg_cron` → `pg_net` → `/api/health/dispatch`):**
  - `npx tsx tests/smoke-day0.ts`
- **Suite de RPCs de cotización, precios y envíos (`F-02`):**
  - `npx tsx tests/f02-rpc.test.ts`
- **Suite de RPCs de disponibilidad, radio dinámico, ofertas y aceptación atómica (`F-03`):**
  - `npx tsx tests/f03-rpc.test.ts`
- **Suite de RPCs de seguimiento en vivo, retiro, entrega con PIN y `No entregado` (`F-04`):**
  - `npx tsx tests/f04-rpc.test.ts`
- **Suite de RPCs de pago Mercado Pago, expiración 10 min, cancelaciones y cola de reembolsos (`F-05`):**
  - `npx tsx tests/f05-rpc.test.ts`
- **Suite de Outbox `tareas_salientes`, despachador, Web Push y reembolsos (`F-06`):**
  - `npx tsx tests/f06-outbox.test.ts`
- **Suite de libro `movimientos`, `liquidaciones`, historial, comprobante, gasto mensual y ganancias (`F-07`):**
  - `npx tsx tests/f07-liquidacion.test.ts`
- **Suite de Panel de Administrador, auditoría, liquidaciones cerradas, ajustes y configuración (`F-08`):**
  - `npx tsx tests/f08-admin.test.ts`
- **Suite de aislamiento RLS, Storage privado y anti-escalada de rol:**
  - `npm run test:rls`
- **Suite E2E en navegador real (Playwright + Chromium + Mailpit local):**
  - Primera vez para instalar navegador: `npx playwright install chromium`
  - Ejecución (con DB limpia vía `npx supabase db reset` y compilación previa `npm run build`): `npm run test:e2e`

- **Integración continua (`DEC-12`):** cada PR hacia `main` ejecuta en GitHub Actions ([pr-checks.yml](../.github/workflows/pr-checks.yml)) las mismas comprobaciones de esta sección con Supabase local efímero. Un PR se revisa con el CI en verde y se integra recién después de esa revisión.

## Operación y límites

- **Límites del entorno gratuito:** plan gratuito de AWS limitado a `us-east-2` (ver [despliegue](despliegue.md)); Mercado Pago sólo con credenciales de prueba; Supabase Free se pausa tras 7 días sin uso (deteniendo `pg_cron`), no incluye PITR y tiene tope gratuito de Realtime; los tiles públicos de OpenStreetMap no admiten uso comercial/intensivo; `pg_net` está marcado en beta.
- **Paso a piloto real (`SM-2b`):** requiere completar `F-09`, validar los 4 supuestos de PRD §8, resolver cobro real/split y facturación, realizar consulta legal (seguro/monotributo) y migrar a hosting/planes comerciales.
