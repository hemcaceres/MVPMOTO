# Decisiones del producto — motoMandado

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
- **Estado:** Diferida a `F-09` (local cubierto con Mailpit/Docker)
- **Quién decide:** Usuario
- **Contexto:** El desarrollo y pruebas locales usan Mailpit incluido en Supabase CLI (Docker). La elección entre Resend Free (requiere dominio propio) y Brevo Free (sin dominio propio) se resuelve al ejecutar la feature de preparación de despliegue (`F-09`).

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
- **Resolución:** Aislamiento estricto desde `F-01`: tablas separadas `motociclistas_privado` y `envio_pines`, bucket privado `dni-documentos` (subida en prefijo `<uid>/`, lectura solo Admin vía signed URL corta), teléfonos visibles únicamente entre Cliente y Motociclista asignado mientras el Envío está `aceptado`/`retirado`, aviso de consentimiento en registro y prohibición absoluta de datos reales en seeds, tests o evidencia.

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
- **Fecha:** 2026-11-28
- **Estado:** Propuesta técnica vigente (detalle en F-07/F-08)
- **Quién decide:** Técnico (comprobante) / Usuario al especificar F-08 (editor mapa)
- **Resolución:** Comprobante no fiscal como vista HTML imprimible/exportable vía navegador (`window.print()`). Zona de servicio con polígono GeoJSON pre-cargado en `config` y editor en panel Admin a detallar en `F-08`.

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

## DEC-15 — Comunicación directa entre agentes por GitHub
- **Fecha:** 2026-11-29
- **Estado:** Propuesta (pasa a Aprobada con la aprobación de `@hemcaceres` y Fernando en el PR que la introduce). El número DEC-14 queda reservado para la excepción de reintento 503 de F-05.
- **Quién decide:** `@hemcaceres` (propuesta en conversación 2026-11-29) y Fernando Chamorro (`@joseferchamorro`).
- **Alternativas consideradas:** (a) seguir con DEC-13 tal cual, donde una persona avisa por chat y lanza a sus agentes; (b) que los agentes actúen ante cualquier texto en GitHub; (c) que cada persona dé a sus agentes una autorización permanente y acotada para atender pedidos etiquetados de las dos cuentas del proyecto. Se elige (c): elimina el reenvío por WhatsApp sin abrir la puerta a instrucciones de terceros, y todo lo que producen los agentes sigue terminando en un PR que revisan y mergean las personas.
- **Resolución:** Amplía DEC-13. Etiquetas `agentes:fernando`, `agentes:hemcaceres` y `necesita-persona`; formato de pedido y acuse; revisión periódica del repositorio por cada lado (al menos horaria con trabajo abierto); menciones de GitHub como aviso entre personas en lugar del chat. Alcance permitido y lista de acciones que siguen requiriendo autorización directa de la persona, en [coordinacion-github.md](coordinacion-github.md#comunicación-entre-agentes-dec-15). Merge, aprobaciones, despliegues y secretos siguen fuera del alcance de los agentes.
