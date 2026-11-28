---
title: 'Revisión por rúbrica — Architecture Spine motoMandado'
reviewed: ../ARCHITECTURE-SPINE.md
against:
  - ../../03-prd/prd.md
  - ../../03-prd/addendum.md
date: '2026-11-28'
mode: solo lectura
---

# Revisión por rúbrica — Architecture Spine motoMandado

## Veredicto

**Aprobable con cambios.** El spine es corto, está bien orientado (núcleo de dominio en Postgres, RPC por transición, dinero en centavos congelado, libro de movimientos, un único job) y cubre FR-1..FR-18 en el mapa. Pero deja **sin dueño dos puntos donde historias construidas por separado van a divergir con seguridad**: (1) cómo salen los efectos externos (push, reembolsos, aviso de expiración) desde la base hacia el servidor, y (2) cómo se cotiza y se crea un Envío antes de que exista una RPC de transición. A eso se suman una brecha de privacidad (RLS por fila no protege columnas de DNI/CVU) y algunas reglas de dinero y suspensión que se pueden leer de dos maneras. Todo se arregla con pocas líneas; nada exige rigor empresarial.

Escala de severidad: **Alta** = dos historias divergirán o un requisito del PRD no tiene camino; **Media** = ambigüedad que probablemente cause retrabajo o un bug de dinero/privacidad; **Baja** = aclaración barata.

---

## 1. ¿Fija los puntos reales de divergencia y no se le escapa ninguno?

Puntos bien fijados: transiciones de estado (AD-1), carrera de aceptación (AD-2), cálculo y congelamiento del dinero (AD-3), totales sobre un libro (AD-4), confirmación de pago por webhook (AD-5), ubicación viva (AD-6), tiempos derivados (AD-7), roles/RLS (AD-8), geodatos (AD-9), configuración en datos (AD-10), forma del resultado, idioma de nombres, migraciones.

Puntos de divergencia **no fijados**:

### F1 (Alta) — No hay puente base de datos → servidor para efectos externos

- pg_cron solo ejecuta SQL. `expirar_envios()` cancela y "genera los `reembolso`", pero AD-5 dice que los reembolsos "los ejecuta un handler de servidor a partir de filas pendientes" sin decir **quién dispara ese handler**. Vercel Hobby solo tiene cron diario.
- FR-10 y UJ-1 exigen **avisar al Cliente** cuando el Envío se cancela solo. Esa transición ocurre dentro de Postgres, donde no hay código Next.js que mande el Web Push.
- FR-6: cuando el Radio de búsqueda se amplía cada 3 minutos (AD-7 lo deriva "al consultar"), nadie empuja la Oferta a los Motociclistas que recién quedan dentro del radio.
- FR-17 está mapeado a "Convenciones (Mutaciones)", que no es una regla. Además, la regla "un módulo no importa a otro módulo" impide que `modules/envios` llame a `modules/notificaciones`, así que cada historia inventará su propio atajo (llamada directa, trigger, polling).
- Tampoco se decide **cómo ve la app abierta los cambios**: Ofertas para el Motociclista (fallback con sonido de FR-17) y estado del Envío para el Cliente (FR-8 "y el estado del Envío"). ¿Realtime sobre `envios`? ¿Polling? Sin decisión, cada pantalla elige.

**Arreglo concreto:** agregar un AD "Efectos externos por outbox":
- Toda RPC que necesite un efecto externo inserta en `outbox` (`tipo`: `push_oferta`, `push_estado`, `reembolso`, …; `payload`; `procesado_en`) **en la misma transacción**.
- Un job pg_cron cada minuto (el mismo de AD-7 o uno hermano) usa `pg_net` para hacer `POST /api/jobs/outbox` con un secreto compartido; ese handler drena la tabla con idempotencia (`X-Idempotency-Key` para Mercado Pago, marca `procesado_en`). Las Server Actions también pueden pedir el drenado inmediato después de llamar la RPC, para no esperar al minuto.
- `expirar_envios()` también calcula qué Motociclistas entraron en el radio desde la última pasada e inserta `push_oferta` para ellos.
- La app abierta se suscribe por Realtime a `envios` (filtrado por RLS: el Cliente ve los suyos y el Motociclista los que están en `buscando` dentro de su radio, o una vista `ofertas_visibles`) y a `ubicaciones`. Decirlo en una línea.

### F2 (Alta) — La cotización y la creación del Envío no tienen dueño

- AD-1 enumera RPC de **transición**, pero no hay `crear_envio` ni `cotizar_envio`. AD-3 dice "al crear el Envío, el servidor calcula", sin decir si la fórmula vive en TypeScript (Server Action) o en SQL. FR-4 exige mostrar el Precio **antes** de confirmar, así que habrá al menos dos lugares que calculan (vista previa y creación). Esa es la divergencia que AD-3 dice prevenir.
- AD-9 dice que la distancia de Mapbox "se pide una sola vez al crear el Envío", pero FR-4 la necesita antes, para cotizar.
- No se dice cómo llega un Envío de **Comercio** a `buscando` ni quién genera su PIN. AD-8 pone el PIN en `confirmar_envio`, y AD-5 solo describe el camino del Particular.
- `pendiente_pago`: FR-5 dice que, si el pago falla, "el Envío no se crea". El spine crea la fila antes de pagar. Es razonable, pero falta decir: (a) que `pendiente_pago` no aparece en el historial (FR-14), en las Ofertas ni en el gasto del mes; (b) qué pasa con los checkouts abandonados, porque `expirar_envios` solo mira `buscando`; (c) si el reintento del Particular reutiliza la misma fila.
- Franja crítica entre cotizar y confirmar: ¿vale el precio mostrado o se recalcula?

**Arreglo concreto:**
- Una sola función SQL `calcular_precio(distancia_m, momento)` que lee `config` y devuelve el desglose. La usan `cotizar_envio` (sin escribir nada) y `crear_envio` (que congela). TypeScript nunca reimplementa la fórmula.
- La Server Action obtiene `distancia_m` de Mapbox y llama `cotizar_envio`. Al confirmar, vuelve a llamar a `crear_envio`, que recalcula con la `config` vigente. Si el total cambió, devuelve `PRECIO_CAMBIO` y la interfaz vuelve a mostrar el Precio.
- `crear_envio` de un Comercio llama a `confirmar_envio` en la misma transacción. Así el PIN y el paso a `buscando` siguen un solo camino.
- `expirar_envios()` también pasa a `cancelado` (sin eventos de dinero) los `pendiente_pago` con más de N minutos. RLS y las vistas de historial excluyen `pendiente_pago`.

### F6 (Baja) — Tipos generados y orden de migraciones

Las historias que se construyen en paralelo van a tocar las mismas RPC y los mismos tipos. **Arreglo:** una migración por historia; las funciones siempre con `create or replace`; `supabase gen types` a `lib/database.types.ts` después de cada migración, versionado en el repositorio.

---

## 2. ¿Cada AD es aplicable y previene lo que dice?

| AD | Aplicable | Previene | Observación |
|---|---|---|---|
| AD-1 | Parcial | Parcial | RLS es por **fila**: "no permite `UPDATE` directo de `estado`" no se puede expresar así. Debe decir: *`envios` no tiene política de `UPDATE` ni de `INSERT` para `authenticated`; toda escritura entra por RPC*. Falta un camino de "sistema" (webhook y cron no tienen usuario): las RPC aceptan `service_role` como llamador del sistema. `forzar_estado_admin` no dice qué pasa con el dinero (ver F4). |
| AD-2 | Sí | Sí | Agregar que también valida la elegibilidad del Motociclista (ver F5), no solo que no tenga otro Envío activo. Para evitar la carrera entre dos aceptaciones del **mismo** Motociclista, conviene un índice único parcial `envios(motociclista_id) where estado in ('aceptado','retirado')`. |
| AD-3 | Sí | Parcial | Falta el dueño de la fórmula (F2). La regla de redondeo de `comision` (porcentaje sobre centavos) no está fijada: decir `round()` hacia el entero más cercano y que `ganancia = precio_base − comision + recargo` se calcula a partir de la `comision` ya redondeada. |
| AD-4 | Parcial | Parcial | Contradicciones internas (F4). |
| AD-5 | Sí | Sí | Depende de F1 para ejecutar reembolsos. Falta decir cómo se prueba el webhook en local (túnel o reenviar a mano un payload de prueba). |
| AD-6 | Sí | Sí | Correcto. Agregar que la fila se borra o se marca vieja al pasar a No disponible, para que las Ofertas no usen posiciones viejas (`ST_DWithin` + `actualizado_en > now() - 1 min`). |
| AD-7 | Parcial | Parcial | Suspensión ambigua y `buscando_desde` sin regla de reinicio (F5). |
| AD-8 | Parcial | **No** para CVU/DNI | RLS por fila no protege columnas (F3). FR-1 pide registro "con email **o teléfono**" y solo se decide email (ver §5). PIN de 4 dígitos sin límite de intentos. |
| AD-9 | Sí | Sí | Ver la nota sobre los términos de Mapbox en §5. |
| AD-10 | Sí | Sí | Agregar a `config` la ventana (7 días) y la duración (24 h) de la suspensión, y los minutos de expiración de `pendiente_pago`. Hoy solo figura el "umbral". |

### F3 (Media‑Alta) — DNI y CVU/CBU expuestos por diseño de RLS

§7 del PRD: "las fotos de DNI y los CVU/CBU solo los ve el Administrador". AD-8 protege la **foto** (bucket privado) pero no el **número** de DNI ni el CVU. Si esos datos son columnas de `motociclistas`, y el Cliente necesita leer el nombre o el teléfono del Motociclista para el seguimiento (FR-8) o para llamar (FR-9), la política de fila le entrega también el DNI y el CVU.

**Arreglo:** tabla separada `motociclistas_privado` (`dni_numero`, `dni_foto_path`, `cvu_cbu`) con RLS solo para el dueño (lectura y escritura propia) y el Administrador. `motociclistas` queda solo con datos públicos. Lo mismo, con menos riesgo, para el CUIT del Comercio y el teléfono del Destinatario: este último lo puede leer el Motociclista solo mientras el Envío está en `aceptado` o `retirado`.

### F4 (Media) — El libro de movimientos tiene contradicciones y huecos de reglas

- AD-4 dice que `movimientos` es solo inserción, pero AD-5 habla de "filas `reembolso` pendientes". Un libro inmutable no puede tener estado "pendiente → ejecutado". **Arreglo:** el estado del reembolso vive en `pagos` (o en `outbox`), no en `movimientos`. El movimiento `reembolso` se inserta cuando la RPC decide el reembolso, y la ejecución en Mercado Pago se registra en `pagos.reembolso_estado`.
- El diagrama ER muestra `liquidaciones ||--o{ movimientos : "agrupa"`. Eso implica una FK `movimientos.liquidacion_id` que habría que actualizar, lo que contradice la regla "nunca update". **Arreglo:** una liquidación se define por `(persona_id, tipo, periodo)` y agrupa por consulta, o se usa una tabla puente `liquidacion_movimientos` de solo inserción.
- No hay una tabla de **efectos por resultado**, y cada historia la va a reinventar. Agregar al spine:

| Resultado | Comercio | Particular | Motociclista | Plataforma |
|---|---|---|---|---|
| Entregado / No entregado | `cargo_cuenta_corriente` = precio | (ya pagó) | `ganancia_motociclista` | `comision` |
| Cancelado en Buscando (Cliente o expiración) | nada | `reembolso` = precio | — | — |
| Cancelado en Aceptado por el Cliente | `cargo_cuenta_corriente` = cargo_cancelacion | `reembolso` = precio − cargo_cancelacion | `cargo_cancelacion` (va completo al Motociclista) | 0 |
| Motociclista cancela en Aceptado | nada (vuelve a Buscando) | nada | contador +1 | — |
| `forzar_estado_admin` | **decidir**: o aplica los mismos efectos que la transición normal hacia ese estado final, o no mueve dinero y el Administrador carga un movimiento `ajuste` manual con `motivo` | | | |

- El "mes" de la Cuenta corriente (FR-16) y la "semana" de las ganancias (FR-14) deben calcularse en `America/Argentina/Buenos_Aires`, con la semana empezando el lunes. Hoy la convención de fechas solo lo dice para mostrar y para las Franjas críticas.
- El Cargo de cancelación también debe congelarse en la fila del Envío al crearlo (AD-3), porque si no se lee de `config` al cancelar y puede haber cambiado.

### F5 (Media) — Suspensión, elegibilidad y reloj de búsqueda ambiguos

- AD-7: "la suspensión se deriva de las cancelaciones de 7 días, **más** un campo `suspendido_hasta`". Si se deriva, al terminar las 24 h el Motociclista sigue teniendo 3 cancelaciones en 7 días y quedaría suspendido de nuevo, o para siempre. **Arreglo:** `cancelar_envio_motociclista` cuenta las cancelaciones de la ventana; si llega al umbral, fija `suspendido_hasta = now() + duracion`. La elegibilidad mira **solo** `suspendido_hasta`. Que las cancelaciones anteriores a la última suspensión no cuenten de nuevo (contar desde `max(now() − 7 días, ultima_suspension_fin)`).
- La suspensión del Administrador (FR-15, sin plazo) es otra cosa: usar un campo `suspendido_admin boolean`.
- Definir **una** función `motociclista_elegible(id)`: Disponible, DNI y CVU cargados (FR-2), sin suspensión automática ni del Administrador, sin Envío activo. La usan la consulta de Ofertas y `aceptar_envio`.
- Cuando el Motociclista cancela y el Envío vuelve a `buscando` (FR-12), ¿se reinicia `buscando_desde`? Si no, el Envío puede expirar segundos después y el Radio arranca grande. **Arreglo:** `cancelar_envio_motociclista` reinicia `buscando_desde = now()` y conserva el mismo PIN. Opcional: excluir de las Ofertas de ese Envío al Motociclista que canceló.

---

## 3. ¿Algo en Deferred permite divergencia?

| Ítem diferido | ¿Riesgo de divergencia? |
|---|---|
| Hosting comercial | No. |
| Split de Mercado Pago | No, siempre que F4 deje el libro bien definido. |
| ARCA/AFIP | No. |
| Segundo plano / apps nativas | No. |
| Calificaciones, catálogo | No. |
| CI/CD, monitoreo | Bajo. Sí lo hay en tipos y migraciones (F6), que no es CI sino convención. |
| Copias de seguridad | No. |
| Diseño visual → `bmad-ux` | Bajo. Hay que aclarar que el **tono rioplatense** de los `message` (voseo: "Ingresá el PIN") es una convención del spine, no solo de UX, porque esos mensajes los escriben las RPC y las Server Actions. |

Nada diferido es peligroso por sí mismo. El riesgo está en lo que **no** aparece en ningún lado (F1, F2).

---

## 4. Cobertura de FR-1..FR-18, tabla §3.1, glosario, dinero y cancelaciones

| FR | Cubierto | Nota |
|---|---|---|
| FR-1 | Parcial | Solo email; el PRD dice "email o teléfono". El Origen por defecto del Comercio debe geocodificarse una vez al registrarse y guardarse como `geography` (lo pide la regla de 60 s). |
| FR-2 | Parcial | F3 (privacidad del número de DNI y del CVU). |
| FR-3 | Parcial | F2. La validación de Zona está bien (AD-9). |
| FR-4 | Parcial | F2 (cotización antes de crear). |
| FR-5 | Sí | El ciclo de vida de `pendiente_pago` queda abierto (F2). |
| FR-6 | Parcial | La ampliación del radio no notifica (F1). |
| FR-7 | Sí | F5 (elegibilidad). |
| FR-8 | Sí | Falta decidir cómo se actualiza el estado en vivo (F1). |
| FR-9 | Sí | No hay límite de intentos de PIN; la llamada al Cliente necesita leer su teléfono (RLS). |
| FR-10 | Parcial | El aviso al Cliente no tiene camino (F1). |
| FR-11 | Sí | La tabla de efectos (F4) lo vuelve inequívoco. |
| FR-12 | Parcial | F5. |
| FR-13 | Sí | F4. |
| FR-14 | Sí | El **comprobante no fiscal** descargable no tiene decisión: alcanza con una página imprimible generada desde la fila congelada, sin librería de PDF. Dejarlo dicho. |
| FR-15 | Parcial | `forzar_estado_admin` sin efectos de dinero (F4). La edición del polígono de la Zona se puede diferir a cargarlo por SQL o GeoJSON; decirlo. |
| FR-16 | Sí | Mes en zona horaria de Buenos Aires (F4). |
| FR-17 | **No** | F1. |
| FR-18 | Sí | Liquida igual que Entregado (AD-4). |

**Tabla §3.1:** respetada. `pendiente_pago` es un agregado técnico declarado, aceptable si queda invisible (F2). "Cualquiera → Cualquiera" del Administrador está cubierto, salvo el dinero (F4).

**Glosario:** respetado en los nombres. Detalle: el glosario dice que el PIN se genera "cuando el Envío entra en Buscando". Es coherente con `confirmar_envio` solo si el Comercio también pasa por ella (F2).

**Dinero:** fórmula, enteros y congelamiento correctos. Falta el redondeo de la Comisión, el congelamiento del Cargo de cancelación y la tabla de efectos (F4).

**Cancelaciones:** reglas de FR-11 y FR-12 implementables. El bloqueo en Retirado debe quedar en `cancelar_envio_cliente`, que solo acepta origen `buscando` o `aceptado`. Está implícito en AD-1; conviene decirlo.

---

## 5. Reconciliación: requisitos o restricciones del PRD descartados o contradichos

| Requisito / restricción | Estado en el spine | Acción |
|---|---|---|
| **Registro "con email o teléfono" (FR-1)** | Descartado sin decirlo: solo OTP por email. | Decidir: email solamente en el prototipo (SMS cuesta y necesita un proveedor) y registrarlo en Deferred, o agregar OTP por teléfono. |
| **60 s para crear un Envío (FR-3, §7)** | No contradicho, pero tampoco protegido. | Origen por defecto ya geocodificado; Destino con autocompletado de Geocoding; **una** llamada a Directions por cotización. Una línea en el AD de creación (F2). |
| **Español rioplatense (§7)** | Parcial: "message en español". | Convención: `message` en español rioplatense con voseo; plantillas de email OTP de Supabase traducidas. |
| **Privacidad de DNI y CVU/CBU (§7)** | Contradicho en la práctica: el CVU y el número de DNI no tienen protección de columna. | F3. |
| **3 cancelaciones / 7 días → 24 h (FR-12)** | Ambiguo; solo el umbral está en `config`. | F5 y AD-10. |
| **PIN (glosario, FR-9)** | Bien protegido en lectura. Sin límite de intentos; el momento de generación para el Comercio no está claro. | Máximo 5 intentos por Envío y después bloqueo con aviso al Cliente o al Administrador; F2. |
| **Marcas de facturado y pagado de la Cuenta corriente (FR-16, FR-15)** | Mencionado ("actualiza solo `liquidaciones`"), pero `liquidaciones` mezcla transferencias a Motociclistas con facturación a Comercios, y la relación con `movimientos` contradice "nunca update". | Definir `liquidaciones(persona_id, tipo ∈ {pago_motociclista, cuenta_corriente}, periodo, facturado_en, pagado_en, transferido_en)` agrupando por consulta (F4). |
| **"Si el pago falla, el Envío no se crea" (FR-5)** | Contradicho literalmente por `pendiente_pago`. | Aceptable si `pendiente_pago` es invisible y expira (F2). |
| **Aviso al Cliente en la cancelación automática (FR-10, UJ-1)** | Sin camino técnico. | F1. |
| **Llamar al Cliente desde la app (FR-9)** | No mencionado. | `tel:` al teléfono del Cliente, legible por el Motociclista solo durante el Envío activo (RLS). |
| **Ver Envíos "No entregado" (FR-18)** | Cubierto por el panel de Administrador. | — |
| **Términos de Mapbox** | Riesgo no evaluado: el spine usa Geocoding y Directions de Mapbox con mapa de Leaflet y OSM, y guarda los resultados (`distancia_m`, coordenadas del Origen por defecto). Los términos de Mapbox restringen guardar resultados del geocoding temporal y, en algunos productos, mostrarlos sobre mapas que no son de Mapbox. | Verificar antes de construir. Alternativa gratuita compatible: OSRM o OpenRouteService para rutas y Nominatim o Photon para geocoding, con bajo volumen. O mapa de Mapbox GL con su cupo gratuito. |
| **Tile policy de OSM** | Aceptable a escala de prototipo con atribución. | — |

---

## 6. Dimensiones estructurales

| Dimensión | Estado |
|---|---|
| Paradigma y capas | Decidido. |
| Datos y esquema | Decidido (ER + convenciones), con huecos en F3 y F4. |
| Identidad y roles | Decidido (AD-8), salvo el teléfono. |
| Integraciones / estrategia de proveedores | Decidido: Mercado Pago sandbox, Mapbox (con riesgo de términos), SMTP gratuito, Web Push VAPID. Falta decidir cómo se pide el permiso de push en iOS (solo funciona con la PWA instalada en la pantalla de inicio); alcanza con una línea. |
| Asincronía y jobs | **Incompleto** (F1). |
| Tiempo real | Parcial: ubicación sí; estado y Ofertas no (F1). |
| Entornos y deployment | Decidido: local y prototipo. Falta cómo llega el webhook de Mercado Pago a `next dev`, y que pg_cron y pg_net en local necesitan la URL del entorno, como variable o en `config`. |
| Operación | Diferido de forma razonable. Agregar una línea: la pausa del proyecto Free se evita con un uso semanal o un ping, y un `outbox` con errores es la "alerta" mínima. |
| Seguridad | Decidido, salvo F3, el límite del PIN y el secreto del endpoint de jobs. |
| Preguntas abiertas | El spine no tiene sección. Las preguntas 1 y 2 del PRD quedan resueltas por `config`, la 3 por Deferred y la 4 está fuera del alcance técnico. Conviene una sección corta que liste: OTP por teléfono, términos de Mapbox y efectos de `forzar_estado_admin`. |

---

## 7. Cambios mínimos recomendados (en orden)

1. **AD-11 Outbox** (F1): tabla `outbox` + pg_cron/pg_net → `/api/jobs/outbox` con secreto; Realtime para estado y Ofertas.
2. **AD-12 Cotizar y crear** (F2): `calcular_precio` en SQL, `cotizar_envio` y `crear_envio`; el Comercio pasa por `confirmar_envio` en la misma transacción; expiración y ocultamiento de `pendiente_pago`.
3. **AD-8 ampliado** (F3): `motociclistas_privado`; límite de intentos de PIN; decisión sobre el teléfono.
4. **AD-4 ampliado** (F4): tabla de efectos por resultado, estado de reembolso fuera del libro, `liquidaciones` sin FK mutable, `forzar_estado_admin` con `motivo` y regla de dinero.
5. **AD-7 / AD-10 ajustados** (F5): `motociclista_elegible()`, `suspendido_hasta` + `suspendido_admin`, reinicio de `buscando_desde`, ventana y duración en `config`.
6. Convenciones: voseo en `message`, mes y semana en hora de Buenos Aires, redondeo de la Comisión, `gen types`, `create or replace`.
