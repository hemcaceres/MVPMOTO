---
name: 'motoMandado'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'monolito modular (Next.js + Supabase) con núcleo de dominio en la base de datos y outbox para efectos externos'
scope: 'Prototipo completo de motoMandado: PWA Cliente/Motociclista/Administrador, FR-1..FR-18'
status: final
created: '2026-11-28'
updated: '2026-11-28'
binds: [FR-1, FR-2, FR-3, FR-4, FR-5, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, FR-12, FR-13, FR-14, FR-15, FR-16, FR-17, FR-18]
sources:
  - ../03-prd/prd.md
  - ../03-prd/addendum.md
companions: []
---

# Architecture Spine — motoMandado

## Design Paradigm

**Monolito modular** en una sola app Next.js con un **núcleo de dominio en Postgres**. Las reglas que no pueden divergir (estados del Envío, Precio, dinero, asignación, elegibilidad) viven en funciones SQL (RPC) de Supabase. Todo efecto externo (Web Push, Ofertas, reembolsos de Mercado Pago) se escribe como tarea en una **outbox**, en la misma transacción. Después la ejecuta un único despachador en el servidor.

```mermaid
flowchart TD
  UI["app/ (pantallas por rol)"] --> MOD["modules/* (Server Actions por dominio)"]
  MOD --> DB["supabase/ (tablas + RLS + RPC + outbox)"]
  MOD --> INT["integrations/* (Mercado Pago, OpenRouteService, Web Push)"]
  JOB["pg_cron cada minuto"] --> DB
  JOB -->|pg_net POST firmado| DSP["modules/despacho (único despachador)"]
  DSP --> DB
  DSP --> INT
  MPW["webhook Mercado Pago"] --> MOD
```

**Reglas de dependencia:**
- Las llamadas van solo en la dirección de las flechas.
- Un módulo no importa a otro módulo. Lo compartido va a una RPC o a `lib/`.
- `modules/despacho` es el único que ejecuta tareas de la outbox.

## Invariants & Rules

### AD-1 — El Envío solo se crea y cambia por RPC

- **Binds:** FR-3, FR-5, FR-6, FR-9, FR-10, FR-11, FR-12, FR-15, FR-16, FR-18
- **Prevents:** que dos módulos creen Envíos o cambien su estado con reglas distintas, o que se saltee la tabla §3.1 del PRD.
- **Rule:**
  - `envios` no tiene políticas RLS de `INSERT` ni de `UPDATE` para ningún rol.
  - El Envío se crea solo con `crear_envio` y cambia de estado solo con las RPC `security definer`: `confirmar_envio`, `aceptar_envio`, `retirar_envio`, `entregar_envio`, `no_entregar_envio`, `cancelar_envio_cliente`, `cancelar_envio_motociclista`, `expirar_envios` y `forzar_estado_admin`.
  - Cada RPC valida el rol de quien llama y repite el estado de origen en el `WHERE` del `UPDATE`. Si no actualiza filas, devuelve error.
  - En la misma transacción, cada RPC escribe una fila en `envio_eventos` y sus efectos: AD-4 para dinero, AD-11 para tareas.
  - `forzar_estado_admin` solo lleva un Envío a un estado final, aplicando exactamente los mismos efectos que la transición natural. No saca de un estado final a un Envío que ya tiene movimientos; esos casos se corrigen con un movimiento `ajuste` (AD-4).

### AD-2 — Aceptación atómica y elegibilidad única

- **Binds:** FR-6, FR-7, FR-12
- **Prevents:** dos Motociclistas con el mismo Envío, un Motociclista con dos Envíos activos, o reglas de suspensión distintas en Ofertas y aceptación.
- **Rule:**
  - `aceptar_envio` hace un único `UPDATE … WHERE id = $1 AND estado = 'buscando' AND now() <= buscando_desde + plazo`.
  - En la misma transacción exige `motociclista_elegible(id)`.
  - Errores posibles: `ENVIO_YA_TOMADO`, `ENVIO_EXPIRADO` y `MOTOCICLISTA_NO_ELEGIBLE`.
  - `motociclista_elegible()` es la única definición de elegibilidad. Un Motociclista es elegible si:
    - tiene datos privados completos,
    - no está suspendido por el Administrador,
    - `suspendido_hasta` es nulo o ya pasó,
    - está Disponible,
    - no tiene un Envío en `aceptado` ni en `retirado`.
  - La usan `aceptar_envio` y `generar_ofertas`.

### AD-3 — Una sola fuente de Precio, congelado al crear

- **Binds:** FR-4, FR-5, FR-16
- **Prevents:** que el Precio cotizado, el congelado y el cobrado salgan de fórmulas distintas, por ejemplo una en TypeScript y otra en SQL.
- **Rule:**
  - Los montos son **enteros en centavos de ARS** (`bigint`).
  - La única fórmula es la función SQL `calcular_precio(distancia_m, momento)`. Lee `config` y devuelve `precio_base`, `recargo`, `precio`, `comision` y `ganancia_motociclista`.
  - `cotizar_envio` y `crear_envio` la usan. Si `crear_envio` obtiene un Precio distinto del que vio el Cliente, devuelve `PRECIO_CAMBIO` y no crea nada.
  - `crear_envio` guarda en la fila la `distancia_m` y todos los montos. Nunca se recalculan, y el cliente nunca envía montos.
  - La creación depende del tipo de Cliente:
    - **Particular:** el Envío nace en `pendiente_pago`.
    - **Comercio:** `crear_envio` llama a `confirmar_envio` en la misma transacción.

### AD-4 — El libro `movimientos`: forma y único escritor

- **Binds:** FR-11, FR-13, FR-14, FR-16, FR-18
- **Prevents:** contar dos veces el Precio, usar signos o meses distintos, o que historial, ganancias, cuenta corriente y panel sumen cosas distintas.
- **Rule:**
  - `movimientos` es solo de inserción. Tiene `monto` (siempre positivo), `sentido` (`debe` o `haber`), `tipo`, `perfil_id` y `envio_id`.
  - Solo inserta `liquidar_envio(envio_id)`, que es idempotente gracias al índice único (`envio_id`, `tipo`, `perfil_id`). La llaman las RPC al llegar a un estado final.
  - Filas exactas según el estado final:

    | Estado final | Filas |
    |---|---|
    | `entregado` o `no_entregado` | `ganancia_motociclista` (haber del Motociclista) y `comision` (plataforma). Si es Comercio, además `cargo_cuenta_corriente` por el Precio (debe del Comercio). |
    | `cancelado` desde `aceptado` | `cargo_cancelacion` (haber del Motociclista). Si es Comercio, además `cargo_cuenta_corriente` por el Cargo de cancelación. |
    | `cancelado` desde `buscando` o `pendiente_pago` | Ninguna. |

  - `confirmar_envio` no inserta movimientos.
  - Las correcciones del Administrador son filas `ajuste`.
  - El mes y la semana se calculan con `date_trunc(…, creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')`.
  - `liquidaciones` es (`perfil_id`, `periodo`, `transferido_en` / `facturado_en` / `pagado_en`), con períodos que no se superponen. `movimientos` no tiene columna `liquidacion_id`.

### AD-5 — Mercado Pago: solo el servidor, el webhook manda y los reembolsos van aparte

- **Binds:** FR-5, FR-10, FR-11
- **Prevents:** Envíos en `buscando` sin pago aprobado, cobros o reembolsos duplicados, y pagos tardíos sin devolución.
- **Rule:**
  - Las credenciales viven solo en `integrations/mercadopago`.
  - Solo el **webhook verificado** (firma `x-signature` con HMAC; luego consulta del pago por `data.id`) llama a `confirmar_envio`. El retorno del navegador nunca confirma.
  - `pagos` es 1:N con el Envío, con `mp_payment_id` único. El webhook siempre responde 200.
  - Si llega un pago aprobado para un Envío que ya no está en `pendiente_pago` vigente, se encola un reembolso total por `pago_tardio` o `pago_duplicado`.
  - Los reembolsos van en la tabla `reembolsos` (`estado`, `mp_refund_id`, `idempotency_key` única = `envio_id:motivo:pago_id`). Los insertan solo las RPC de AD-1 y el webhook, y los actualiza solo el despachador (AD-11), que envía `X-Idempotency-Key`.
  - Monto del reembolso por motivo:
    - `cancelado` desde `buscando`, o expirado: el Precio completo.
    - `cancelado` desde `aceptado`: el Precio menos el Cargo de cancelación.
  - El dinero de Mercado Pago no se registra en `movimientos`.

### AD-6 — Lecturas en vivo por Realtime, con una fila viva por Motociclista

- **Binds:** FR-6, FR-7, FR-8, FR-17
- **Prevents:** que cada pantalla invente su propio canal, filtre datos ajenos o agote el cupo gratuito.
- **Rule:**
  - El Motociclista hace `upsert` en `ubicaciones` (una fila por Motociclista, que nunca se borra) cada 10 a 15 segundos mientras está Disponible o tiene un Envío activo.
  - Con la app abierta, las pantallas leen cambios con Supabase Realtime **Postgres Changes**, siempre filtrados por columna y protegidos por RLS:
    - **Cliente:** `envios` de su `cliente_id` y `ubicaciones` del Motociclista de su Envío activo.
    - **Motociclista:** `ofertas` de su `motociclista_id`.
  - Hay índices sobre las columnas filtradas.
  - Web Push (AD-11) cubre solo los avisos con la app cerrada.
  - No se guarda historial de recorrido.

### AD-7 — Tiempos derivados y un único reloj

- **Binds:** FR-5, FR-6, FR-10, FR-12
- **Prevents:** temporizadores duplicados, carreras entre expiración y aceptación, y suspensiones con dos dueños.
- **Rule:**
  - `buscando_desde` se reinicia cada vez que el Envío entra en `buscando`.
  - El Radio de búsqueda se calcula al consultar: `radio_inicial + paso × floor(minutos desde buscando_desde / minutos_paso)`.
  - Un único job `pg_cron` corre cada minuto y ejecuta, en este orden:
    1. `expirar_envios()`: un solo `UPDATE … WHERE estado IN ('buscando','pendiente_pago') AND vencido RETURNING`, que genera efectos solo para las filas devueltas.
    2. `generar_ofertas()`.
    3. La llamada al despachador (AD-11).
  - La suspensión tiene un solo dueño: `cancelar_envio_motociclista` fija `suspendido_hasta` cuando se alcanza el umbral de `config` dentro de la ventana de `config`. Fuera de esa RPC solo se consulta `suspendido_hasta`.
  - La suspensión del Administrador es un campo aparte: `suspendido_admin`.

### AD-8 — Identidad, roles y datos sensibles en tablas separadas

- **Binds:** FR-1, FR-2, FR-9, FR-14, FR-15
- **Prevents:** que un rol lea datos de otro (un DNI, un CVU/CBU, el PIN de un Envío ajeno), aunque haga `select('*')`.
- **Rule:**
  - Se usa Supabase Auth con código por email (OTP) y SMTP propio. La interfaz no fija la cantidad de dígitos del código.
  - `perfiles.rol` puede ser `comercio`, `particular`, `motociclista` o `admin`. Lo fija el registro y solo lo cambia el Administrador.
  - RLS está activa en todas las tablas, y como filtra por fila, **los datos sensibles van en tablas propias**:
    - **`motociclistas_privado`** (DNI, CVU/CBU): solo la leen el Motociclista dueño y el Administrador.
    - **`envio_pines`** (PIN y `intentos_fallidos`): solo la lee el Cliente del Envío. El PIN lo genera `confirmar_envio` y nunca se regenera.
  - `entregar_envio` verifica el PIN y lo bloquea con `PIN_BLOQUEADO` al llegar a `config.max_intentos_pin`.
  - El PIN nunca viaja en un Web Push.
  - Las fotos de DNI van en un bucket privado de Storage que solo lee el Administrador.

### AD-9 — Geodatos en PostGIS y servicios basados en OpenStreetMap

- **Binds:** FR-3, FR-4, FR-6, FR-15
- **Prevents:** distancias o pertenencia a la zona calculadas de formas distintas, y usar un proveedor cuyos términos prohíben guardar resultados o mezclarlos con otro mapa.
- **Rule:**
  - Las ubicaciones son `geography(Point, 4326)`. La Zona de servicio es un `geography(Polygon)` en `config`.
  - La pertenencia a la zona y la cercanía se resuelven solo en SQL (`ST_Covers`, `ST_DWithin`).
  - El mapa usa Leaflet con tiles de OpenStreetMap y atribución visible.
  - La búsqueda de direcciones y la distancia por calle (perfil `driving-car`) vienen de **OpenRouteService**, solo desde `integrations/ors`.
  - El Cliente puede ajustar el punto en el mapa. Las coordenadas guardadas son las finales.
  - La distancia se pide una vez, en `cotizar_envio`, y la guarda `crear_envio`.

### AD-10 — La configuración de negocio vive en datos

- **Binds:** FR-4, FR-5, FR-6, FR-9, FR-10, FR-11, FR-12, FR-15
- **Prevents:** valores escritos en el código o distintos entre módulos.
- **Rule:**
  - Estos valores se leen de la tabla `config`:
    - tarifa por km y Precio mínimo;
    - Franjas críticas y Recargo;
    - % de Comisión y Cargo de cancelación;
    - Radio de búsqueda inicial, su paso y los minutos de cada paso;
    - minutos de expiración de `buscando` y de `pendiente_pago`;
    - umbral, ventana y duración de la suspensión;
    - máximo de intentos del PIN;
    - Zona de servicio.
  - Las Franjas críticas se evalúan en hora de Buenos Aires.
  - El código solo trae los valores por defecto de la migración inicial.

### AD-11 — Outbox de efectos externos y un único despachador

- **Binds:** FR-5, FR-6, FR-10, FR-11, FR-17
- **Prevents:** avisos u Ofertas que nunca salen o salen dos veces, reembolsos sin disparador, y módulos que se importan entre sí para avisar.
- **Rule:**
  - Ninguna Server Action, webhook ni RPC envía Web Push ni llama a Mercado Pago como consecuencia de una transición.
  - Las RPC de AD-1 y `generar_ofertas()` insertan filas en `tareas_salientes` (`tipo`: `push_cliente`, `push_oferta`, `reembolso`), con una `clave_idempotencia` única, en la misma transacción.
  - `generar_ofertas()` crea filas en `ofertas`, deduplicadas por (`envio_id`, `motociclista_id`), para los Motociclistas elegibles dentro del Radio vigente.
  - El job de AD-7 invoca con `pg_net` a `/api/tareas/despachar`, protegido con un secreto compartido. `modules/despacho` toma tareas con `FOR UPDATE SKIP LOCKED`, las ejecuta mediante `integrations/*` y las marca como hechas o con error, con reintentos limitados.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Idioma de dominio | Tablas, columnas, RPC y módulos en español según el glosario del PRD, sin tildes (`envios`, `comercio`, `motociclista`, `destinatario`, `ofertas`). Código de infraestructura en inglés. |
| Textos al usuario | Español rioplatense con voseo ("Confirmá", "Tu Envío"). Mensajes de error con el campo `message`. |
| Nombres en base de datos | `snake_case`. Tablas en plural. RPC como verbo + entidad (`aceptar_envio`). |
| Estados | Enum `estado_envio`: `pendiente_pago`, `buscando`, `aceptado`, `retirado`, `entregado`, `no_entregado`, `cancelado`. `pendiente_pago` es técnico y se oculta en el historial del Cliente. |
| IDs | `uuid` (`gen_random_uuid()`). Los usuarios usan el `id` de `auth.users`. |
| Fechas | `timestamptz` en UTC. Se muestran y agrupan (día, semana, mes) en `America/Argentina/Buenos_Aires`. |
| Dinero | `bigint` en centavos de ARS (AD-3). Se formatea solo en la interfaz. |
| Resultado de acciones y RPC | `{ ok: true, data }` o `{ ok: false, error: { code, message } }`. `code` en `MAYUSCULAS_SNAKE`. |
| Mutaciones | Server Action del módulo → RPC. Nunca escribir tablas de dominio desde componentes cliente. |
| Secretos | Solo en variables de entorno del servidor. En el cliente únicamente `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y la clave pública VAPID. |
| Esquema | Todo cambio de base de datos es una migración en `supabase/migrations/`. Las extensiones van en el esquema `extensions`. |

## Stack

| Name | Version |
| --- | --- |
| Next.js (App Router, TypeScript) — starter `create-next-app -e with-supabase` | 16.4.x |
| Supabase (Postgres + PostGIS, Auth, Realtime, Storage, pg_cron, pg_net) — plan Free | servicio gestionado |
| `@supabase/ssr` + `@supabase/supabase-js` | las del starter |
| `mercadopago` (SDK Node, Checkout Pro) | 3.6.2 |
| Leaflet + tiles de OpenStreetMap (con atribución) | 1.9.4 |
| OpenRouteService (Directions `driving-car`, Geocode/Autocomplete) — plan gratuito | API v2 |
| `web-push` (VAPID) + service worker propio | última estable |
| Vercel Hobby (hosting del prototipo) | — |
| SMTP transaccional (Resend o Brevo, plan gratuito) | — |

## Structural Seed

```mermaid
flowchart LR
  subgraph Navegador["PWA en el teléfono"]
    C[Vista Cliente]
    M[Vista Motociclista]
    A[Panel Administrador]
  end
  subgraph Vercel
    N["Next.js: páginas, Server Actions, /api/mercadopago, /api/tareas/despachar"]
  end
  subgraph Supabase
    PG[("Postgres + PostGIS + RLS + RPC + outbox")]
    RT[Realtime]
    ST[Storage privado DNI]
    CR["pg_cron + pg_net"]
  end
  C & M & A --> N
  C & M -.Realtime.-> RT
  N --> PG
  RT --- PG
  CR --> PG
  CR -->|POST firmado| N
  N --> MP[Mercado Pago]
  MP -->|webhook| N
  N --> ORS[OpenRouteService]
  N --> WP[Web Push]
  N --> SMTP[SMTP]
```

```mermaid
erDiagram
  perfiles ||--o| comercios : "si rol=comercio"
  perfiles ||--o| motociclistas : "si rol=motociclista"
  motociclistas ||--|| motociclistas_privado : "DNI y CVU/CBU"
  motociclistas ||--|| ubicaciones : "posición actual"
  perfiles ||--o{ envios : "pide (cliente)"
  motociclistas ||--o{ envios : "realiza"
  envios ||--|| envio_pines : "PIN"
  envios ||--o{ envio_eventos : "historial de estados"
  envios ||--o{ ofertas : "ofrecido a"
  motociclistas ||--o{ ofertas : "recibe"
  envios ||--o{ pagos : "Particular"
  envios ||--o{ reembolsos : "devoluciones"
  envios ||--o{ movimientos : "genera"
  perfiles ||--o{ movimientos : "afecta saldo"
  perfiles ||--o{ liquidaciones : "por período"
  perfiles ||--o{ suscripciones_push : "dispositivos"
  tareas_salientes }o--|| envios : "efecto de"
```

**Entornos:**
- **Local:** Supabase CLI y `next dev`, con credenciales de prueba de Mercado Pago. Para recibir el webhook, un túnel HTTPS.
- **Prototipo:** Vercel Hobby, un proyecto Supabase Free y credenciales de prueba de Mercado Pago.
- **Día 0:** prueba de humo en el proyecto Free real de PostGIS, pg_cron y pg_net.
- Un proyecto Free se pausa tras una semana sin uso, y con él se detiene el cron.

```text
motoMandado/
  app/
    (cliente)/         # pedir Envío, seguimiento, historial, gasto del mes
    (motociclista)/    # disponibilidad, Ofertas, Envío activo, ganancias
    (admin)/           # config, Envíos, motociclistas, liquidaciones
    api/mercadopago/   # webhook
    api/tareas/despachar/  # despachador de la outbox (secreto compartido)
    manifest.ts
  modules/
    envios/  asignacion/  pagos/  cuentas/  liquidacion/  admin/  despacho/
  integrations/
    mercadopago/  ors/  webpush/
  lib/                 # clientes Supabase, formato de dinero y fechas, tipo Result
  supabase/
    migrations/        # tablas, enums, RLS, RPC, pg_cron
  public/sw.js         # service worker (Web Push)
  proxy.ts             # sesión Supabase (Next 16)
```

## Capability → Architecture Map

| Capability / Area | Lives in | Governed by |
| --- | --- | --- |
| FR-1, FR-2 Registro | `modules/cuentas`, `motociclistas_privado`, Storage | AD-8 |
| FR-3, FR-4 Cotizar y crear Envío | `modules/envios`, `integrations/ors`, `calcular_precio` | AD-1, AD-3, AD-9, AD-10 |
| FR-5 Pago del Particular | `modules/pagos`, webhook, `integrations/mercadopago` | AD-1, AD-5 |
| FR-16 Cuenta corriente | `crear_envio`/`confirmar_envio`, `liquidar_envio` | AD-3, AD-4 |
| FR-6, FR-7 Ofertas y disponibilidad | `generar_ofertas`, `aceptar_envio`, `modules/asignacion` | AD-2, AD-6, AD-7, AD-11 |
| FR-17 Avisos | `tareas_salientes`, `modules/despacho`, `integrations/webpush` | AD-6, AD-11 |
| FR-8 Seguimiento | `ubicaciones` + Realtime | AD-6 |
| FR-9, FR-18 Retiro, entrega y no entrega | RPC de transición, `envio_pines` | AD-1, AD-4, AD-8 |
| FR-10, FR-11, FR-12 Expiración y cancelaciones | RPC, `pg_cron`, `reembolsos` | AD-1, AD-5, AD-7, AD-11 |
| FR-13, FR-14 Liquidación e historial | `movimientos`, `liquidaciones`, `modules/liquidacion` | AD-4 |
| FR-15 Administración | `app/(admin)`, `config`, `forzar_estado_admin` | AD-1, AD-10 |

## Deferred

- **Registro por teléfono:** el prototipo usa solo email, porque el SMS requiere un proveedor pago. FR-1 lo admite como alternativa.
- **Hosting comercial:** Vercel Hobby es solo para uso no comercial. Antes de operar con Envíos reales hay que pasar a Vercel Pro u otro host. No afecta el código.
- **Cupos de OpenRouteService:** el plan gratuito alcanza para el prototipo. Si el piloto los supera, se cambia de proveedor dentro de `integrations/ors` sin tocar AD-9.
- **Split automático de Mercado Pago (marketplace con OAuth):** exige cuentas de Mercado Pago para los Motociclistas. AD-4 deja el libro listo para conectarlo.
- **Facturación ARCA/AFIP:** fuera del prototipo según el PRD.
- **Seguimiento en segundo plano y apps nativas:** limitación conocida de las PWA, sobre todo en iOS.
- **Calificaciones, catálogo y compras por encargo:** no son objetivos del PRD.
- **CI/CD, monitoreo y alertas:** para el prototipo alcanzan los logs de Vercel y Supabase. Se decide antes del piloto con Envíos reales.
- **Copias de seguridad:** el plan Free no restaura a un punto en el tiempo. Se revisa al pasar a un plan pago.
- **Diseño visual y de interacción:** corresponde a `bmad-ux`.
