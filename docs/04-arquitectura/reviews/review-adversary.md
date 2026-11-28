---
review: adversary
target: ../ARCHITECTURE-SPINE.md
context: ../../03-prd/prd.md (+ addendum.md)
date: 2026-11-28
lens: 'Dos unidades construidas por separado que cumplen cada AD al pie de la letra y aun así no encajan'
---

# Revisión adversaria — Architecture Spine motoMandado

## Veredicto

El spine resuelve bien el núcleo de transiciones (AD-1, AD-2) y el congelamiento de montos (AD-3), pero deja **sin dueño** tres cosas que cruzan módulos: quién dispara los efectos laterales de una transición (Web Push, Ofertas, reembolsos) cuando la transición no viene de una Server Action; la **forma exacta del libro `movimientos`** (signos, filas por evento, momento del cargo en Cuenta corriente, cómo se marca un reembolso o una liquidación sin hacer `UPDATE`); y el **ciclo de vida de `pendiente_pago` y del PIN**. Con el spine actual, dos épicas construidas por separado por Claude Code van a cumplir todas las AD y aun así producir avisos que nunca salen, totales que no cuadran y reembolsos que nadie ejecuta.

Severidades: **Crítica** = rompe un FR o pierde/duplica dinero en el camino feliz o en un borde frecuente. **Alta** = rompe un FR en un borde realista. **Media** = inconsistencia que se detecta tarde.

---

## H1 — Nadie es dueño de los efectos laterales de las transiciones (Web Push, Ofertas, reembolsos) — **Crítica**

### Construcción adversaria

- **Unidad A — épica "Pedir y seguir un Envío" (`modules/envios`).** La Server Action `cancelarEnvio` llama a `cancelar_envio_cliente` y, si devuelve `ok`, envía el Web Push al Cliente. Para respetar "un módulo no importa a otro módulo", copia la llamada a `integrations/webpush` dentro de `modules/envios`.
- **Unidad B — épica "Expiración y cancelaciones" (pg_cron).** `expirar_envios()` corre dentro de Postgres (AD-7). Cumple AD-1 (escribe `envio_eventos`) y AD-7. **No puede** mandar Web Push (la clave VAPID vive en Next.js, convención Secretos) ni llamar a Mercado Pago (AD-5).
- **Unidad C — épica "Pagos" (`modules/pagos`).** El webhook llama a `confirmar_envio` y, como el Envío entró en `buscando`, manda las Ofertas a los Motociclistas cercanos.
- **Unidad D — épica "Asignación" (`modules/asignacion`).** Un Comercio confirma; la Server Action de `modules/envios` llama a `confirmar_envio`… y no manda Ofertas, porque "las Ofertas son de asignación" y no puede importar `modules/asignacion`.

### Resultado

- FR-10 roto: el Cliente cuyo Envío expiró **nunca recibe el aviso** (UJ-1, caso borde). El Particular **nunca recibe el reembolso**, porque AD-5 dice que lo ejecuta "un handler de servidor a partir de filas `reembolso` pendientes" pero ninguna AD dice **quién invoca ese handler ni cuándo** (Vercel Hobby solo tiene cron diario).
- FR-6/FR-17 roto: los Envíos de Comercio no generan Ofertas; los de Particular sí (o al revés, según quién llegó primero).
- FR-6 roto en silencio: AD-7 calcula el Radio de búsqueda "al consultar" y "nada lo almacena". Cuando el radio se amplía a los 3 minutos, **ningún evento ocurre**, así que nadie manda la Oferta a los Motociclistas que recién quedaron dentro. Lo mismo cuando un Motociclista cancela (Aceptado → Buscando) o se pone Disponible con Envíos ya buscando.
- Doble aviso: si la Unidad A manda push al Cliente en la Server Action y otra épica agrega luego un trigger sobre `envio_eventos`, el Cliente recibe dos avisos por transición.
- Contradicción interna: el mapa asigna FR-17 a `modules/notificaciones`, pero la regla de dependencias prohíbe que `modules/envios`, `modules/pagos` o `modules/asignacion` lo llamen. Toda unidad que obedezca la regla tiene que duplicar el envío de push o no enviarlo.

### AD propuesta (nueva)

> **AD-11 — Los efectos laterales salen de una bandeja de salida, con un único despachador**
> - **Binds:** FR-5, FR-6, FR-10, FR-11, FR-12, FR-17
> - **Prevents:** avisos, Ofertas o reembolsos que dependen de quién disparó la transición (Server Action, webhook, pg_cron o Administrador), duplicados o que no salen nunca.
> - **Rule:** ninguna Server Action, webhook ni job envía Web Push ni llama a Mercado Pago como consecuencia de una transición. Cada RPC de AD-1, en la **misma transacción** que cambia `envios.estado`, inserta las filas que correspondan en `tareas_salientes` (`id`, `tipo` en (`push_cliente`, `oferta`, `reembolso`), `envio_id`, `destinatario_id`, `clave_idempotencia` única, `estado` en (`pendiente`, `hecha`, `fallida`), `intentos`, `creado_en`). El job `pg_cron` de cada minuto, además de `expirar_envios()`, ejecuta `generar_ofertas()`, que inserta una tarea `oferta` por cada par (Envío en `buscando`, Motociclista elegible dentro del radio vigente) que no tenga ya una fila en `ofertas` (`envio_id`, `motociclista_id`, `enviada_en`, PK compuesta). Luego, con `pg_net`, hace `POST` a `/api/tareas/despachar` con un secreto compartido. Ese route handler (en `modules/notificaciones`, que es el único módulo que importa `integrations/webpush` y, para reembolsos, `integrations/mercadopago`) toma las tareas `pendiente` con `FOR UPDATE SKIP LOCKED`, las ejecuta y las marca `hecha`. Las Server Actions pueden invocar el mismo endpoint al terminar para bajar la latencia, pero nunca envían por su cuenta.

Nota: esta AD también resuelve "quién manda la Oferta cuando el radio crece", sin almacenar el radio (AD-7 sigue intacta).

---

## H2 — El libro `movimientos` no tiene forma definida: filas, signos y momento del cargo — **Crítica**

### Construcción adversaria

AD-4 fija los `tipo` y que todo saldo es una suma, pero no fija **cuántas filas** genera cada evento, **para qué persona**, **con qué signo**, ni **cuándo** entra el Precio en la Cuenta corriente.

- **Unidad A — `confirmar_envio` (épica Cuenta corriente, FR-16).** El PRD dice "el Envío entra en 'Buscando' y su Precio **se suma** a la Cuenta corriente del mes". La unidad inserta `cargo_cuenta_corriente` (+precio) **al confirmar**. Al expirar o cancelar en `buscando`, inserta `reembolso` (−precio) para el Comercio. Todo insert-only: cumple AD-4.
- **Unidad B — `entregar_envio` (épica Entrega).** Lee AD-4 literal ("las RPC de transición **final** insertan") e inserta `cargo_cuenta_corriente`, `comision` y `ganancia_motociclista` **al entregar**.
- **Unidad C — panel de gasto del mes del Comercio (FR-14).** Suma `cargo_cuenta_corriente` y `cargo_cancelacion` del perfil del Comercio.
- **Unidad D — `cancelar_envio_cliente` en `aceptado`.** Inserta **una** fila `cargo_cancelacion` con `perfil_id` = Motociclista (porque "va completo al Motociclista").

### Resultado

- Envío de Comercio entregado = **precio contado dos veces** (A al confirmar + B al entregar). Gasto del mes inflado al doble.
- Con D, el Cargo de cancelación **no aparece** en la Cuenta corriente del Comercio (la fila es del Motociclista), así que nadie se lo factura; o, si otra unidad inserta dos filas `cargo_cancelacion` (una por persona), la suma de comisión/ganancia del panel de Administrador cuenta el cargo dos veces.
- Signos: Unidad A usa `reembolso` negativo; la épica de Particular usa `reembolso` positivo (monto devuelto). El panel de Administrador que suma "todo lo cobrado" no cuadra.
- Mes de imputación: un Envío confirmado el 30/11 a las 23:58 y entregado el 1/12 a las 00:10 cae en noviembre para A y en diciembre para B. Y si se usa `creado_en` en UTC, cae en otro mes que si se usa la hora de Buenos Aires (3 h de diferencia: todo lo entregado entre las 21:00 y las 23:59 del último día del mes cambia de mes).

### AD propuesta (reemplaza la regla de AD-4)

> **AD-4 — La liquidación es un libro de movimientos con forma fija**
> - **Rule:** `movimientos` es solo inserción. Cada fila tiene `envio_id`, `perfil_id` (null = plataforma), `tipo`, `monto bigint` **siempre positivo** y `sentido` en (`debe`, `haber`) desde el punto de vista de la persona: `debe` = esa persona le debe a la plataforma, `haber` = la plataforma le debe a esa persona. Las filas por evento son exactamente estas, y **solo las inserta la función interna `liquidar_envio(envio_id)`**, que llaman las RPC al llegar a un estado final y que es idempotente gracias a un índice único (`envio_id`, `tipo`, `perfil_id`):
>   - `entregado` o `no_entregado`: `ganancia_motociclista` (Motociclista, `haber`, `ganancia_motociclista`), `comision` (plataforma, `haber`, `comision`) y, solo si el Cliente es Comercio, `cargo_cuenta_corriente` (Comercio, `debe`, `precio`).
>   - `cancelado` desde `aceptado` por el Cliente: `cargo_cancelacion` (Motociclista, `haber`, cargo) y, solo si es Comercio, `cargo_cuenta_corriente` (Comercio, `debe`, cargo).
>   - `cancelado` desde `buscando` (Cliente o expiración): ninguna fila.
>   - El dinero de Mercado Pago (cobros y reembolsos) **no** va a `movimientos`; vive en `pagos` y `reembolsos` (AD-5).
> - `confirmar_envio` **no** inserta movimientos: la Cuenta corriente del mes es la suma de `cargo_cuenta_corriente` y nada se suma antes del estado final. El "Envío en curso" se muestra aparte, leyendo `envios`.
> - El mes de imputación es `date_trunc('month', creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')` del movimiento.

(Si el negocio prefiere que la Cuenta corriente refleje el Precio al confirmar, la AD debe decir lo contrario de forma explícita: cargo al confirmar y contra-asiento al cancelar en `buscando`. Lo que no puede quedar es la ambigüedad.)

---

## H3 — Reembolsos y liquidaciones exigen `UPDATE` sobre un libro que no lo permite — **Crítica**

### Construcción adversaria

- AD-5: "Los reembolsos los ejecuta un handler de servidor a partir de filas `reembolso` **pendientes**". AD-4: `movimientos` es solo inserción y `reembolso` es un `tipo` de `movimientos`.
- **Unidad A (épica Pagos)** agrega `estado` a `movimientos` y hace `UPDATE … SET estado = 'ejecutado'` (viola AD-4 a medias; la otra opción es no marcar nada).
- **Unidad B (épica Pagos, otra sesión)** no marca nada y considera "pendiente" todo `reembolso` sin `mp_refund_id`… que tampoco puede escribir. Cada corrida del handler vuelve a pedir el reembolso. La `X-Idempotency-Key` de Mercado Pago lo frena **solo mientras la clave siga vigente** en MP; después, reembolso duplicado.
- El ERD dice `liquidaciones ||--o{ movimientos : "agrupa"`, o sea `movimientos.liquidacion_id`. Asignar un movimiento a una liquidación es un `UPDATE` de `movimientos`. La Unidad C (Liquidación, FR-13) lo hace; la Unidad D (Historial del Motociclista) asume que `movimientos` nunca cambia y cachea los totales.

### Resultado

Reembolsos ejecutados cero o dos veces; ganancias "transferidas" que vuelven a aparecer como pendientes; o una AD violada en silencio.

### AD propuesta (tightening de AD-5 y AD-4)

> **AD-5 (agregado) — Los reembolsos tienen su propia tabla de estado**
> - **Rule:** un reembolso es una fila en `reembolsos` (`envio_id`, `pago_id`, `monto`, `motivo` en (`expiracion`, `cancelacion_buscando`, `cancelacion_aceptado`, `pago_tardio`, `pago_duplicado`, `admin`), `estado` en (`pendiente`, `enviado`, `aprobado`, `fallido`), `mp_refund_id`, `idempotency_key` = `envio_id || ':' || motivo || ':' || pago_id`, con índice único sobre `idempotency_key`). Solo la insertan las RPC de AD-1 (en la misma transacción que la transición) y solo la actualiza el despachador de AD-11. El monto es: total pagado si se cancela en `buscando` o expira; `precio − cargo_cancelacion` si el Cliente cancela en `aceptado`. Nunca hay dos reembolsos por el mismo `pago_id` y motivo.
>
> **AD-4 (agregado) — La liquidación no toca el libro**
> - **Rule:** `movimientos` no tiene `liquidacion_id`. Una liquidación es (`perfil_id`, `periodo_desde`, `periodo_hasta`, `estado` en (`pendiente`, `facturada`, `pagada`/`transferida`)) y abarca los movimientos de esa persona cuyo `creado_en` cae en el período. Los períodos de una persona no se superponen (restricción `EXCLUDE` sobre `tstzrange`). Una liquidación cerrada no se modifica; un movimiento que llega después cae en el período siguiente.

---

## H4 — Carrera `expirar_envios` vs `aceptar_envio` y reloj de expiración ambiguo — **Alta**

### Construcción adversaria

- **Unidad A — `expirar_envios()`.** Hace `SELECT id FROM envios WHERE estado='buscando' AND buscando_desde < now() - interval '10 min'` y después, en un loop, llama a la lógica de cancelar por id **validando el estado leído en el SELECT** (AD-1 "valida el estado de origen": lo validó). Con `READ COMMITTED`, entre el `SELECT` y el `UPDATE` un Motociclista acepta. El `UPDATE … WHERE id = $1` (sin repetir `AND estado='buscando'`) cancela un Envío `aceptado` e inserta un reembolso total mientras el Motociclista va en camino.
- **Unidad B — `aceptar_envio`.** Cumple AD-2 al pie de la letra: `UPDATE … WHERE id = $1 AND estado = 'buscando'`. No mira `buscando_desde`. Con pg_cron cada minuto, un Envío puede aceptarse a los 10:59 del reloj de negocio (el job corrió en 10:00.5 y vuelve en 11:00.5). La pantalla del Cliente, que muestra una cuenta regresiva desde `buscando_desde`, ya dijo "Cancelado".
- **Unidad C — `cancelar_envio_motociclista`.** Aceptado → Buscando. ¿Se reinicia `buscando_desde`? Si **no**, un Envío aceptado en el minuto 9 y cancelado por el Motociclista en el minuto 15 vuelve a `buscando` y el próximo job lo expira en segundos, sin Ofertas, y además el Radio arranca ya ampliado. Si **sí**, el Cliente puede esperar 10 min más por cada cancelación. Dos unidades eligen distinto (por ejemplo, la épica de Ofertas reinicia el radio con un `buscando_desde` nuevo; la de Expiración lee una columna `creado_en`).

### AD propuesta (tightening de AD-2 y AD-7)

> **AD-7 (agregado) — Un único plazo, aplicado por las dos RPC**
> - **Rule:** `envios.buscando_desde` lo escribe `confirmar_envio` y **se reinicia** en cada vuelta de `aceptado` a `buscando` (cancelación del Motociclista o `forzar_estado_admin`). El vencimiento es `buscando_desde + config.minutos_expiracion`. `aceptar_envio` rechaza con `ENVIO_EXPIRADO` si `now()` superó ese vencimiento, aunque el job todavía no haya corrido. `expirar_envios()` hace un único `UPDATE envios SET estado='cancelado' … WHERE estado='buscando' AND buscando_desde + plazo <= now() RETURNING id` y genera eventos, reembolsos y tareas solo para las filas devueltas. Ninguna RPC cambia `estado` con un `UPDATE` que no repita el estado de origen en el `WHERE`.

---

## H5 — `pendiente_pago`: sin vencimiento, sin regla para pago tardío, duplicado o reintento — **Alta**

### Construcción adversaria

- `pendiente_pago` no figura en §3.1 ni en AD-7: **nadie lo expira**. Las filas se acumulan.
- **Unidad A — webhook (`modules/pagos`).** Recibe un pago aprobado para un Envío que ya no está en `pendiente_pago` (el Particular abrió dos pestañas y pagó dos veces; o MP reintenta el webhook; o el pago se aprobó horas después, como pasa con medios offline). Llama a `confirmar_envio`, que (AD-1) valida estado de origen y devuelve error. El handler responde 500 → **Mercado Pago reintenta indefinidamente** y el segundo pago queda cobrado sin reembolso.
- **Unidad B — Historial del Particular.** Muestra los Envíos en `pendiente_pago` como "Pendiente" para siempre; FR-5 dice "si el pago falla, el Envío no se crea".
- `envios ||--o| pagos` (a lo sumo un pago por Envío) contradice los reintentos de FR-5 ("puede reintentar"): un pago rechazado y uno aprobado son dos pagos.
- El Precio quedó congelado al crear el Envío (AD-3). Un `pendiente_pago` de las 19:55 pagado a las 21:30 entra a `buscando` sin el Recargo de la Franja crítica que el Motociclista esperaba.

### AD propuesta (tightening de AD-5)

> **AD-5 (agregado) — Ciclo de vida de `pendiente_pago` y del webhook**
> - **Rule:** `pagos` es 1:N con `envios` y tiene índice único sobre `mp_payment_id`. El webhook siempre responde 200 después de registrar el pago (idempotente por `mp_payment_id`). Si el pago está `approved` y el Envío está en `pendiente_pago` y no venció, llama a `confirmar_envio`. En cualquier otro caso (Envío ya confirmado por otro pago, cancelado o vencido) inserta un `reembolsos` con motivo `pago_duplicado` o `pago_tardio` por el total. `expirar_envios()` también pasa a `cancelado`, sin reembolso y sin aviso, los Envíos en `pendiente_pago` con más de `config.minutos_pendiente_pago` (por defecto 30). Un Envío en `pendiente_pago` no aparece en el historial del Cliente ni cuenta para ningún total.

---

## H6 — El PIN es legible por el Motociclista con RLS de fila, y no tiene límite de intentos — **Alta**

### Construcción adversaria

- **Unidad A — `confirmar_envio`.** Guarda el PIN en `envios.pin` (AD-8 no dice dónde).
- **Unidad B — vista "Envío activo" del Motociclista.** RLS de `envios` le permite leer su Envío (necesita Origen, Destino, teléfono del Destinatario). Hace `select('*')`. **RLS es por fila, no por columna**: el Motociclista recibe el PIN. AD-8 ("el Motociclista nunca lo lee") se cumple en la intención de A y se viola en el efecto.
- Lo mismo con Realtime: si alguna épica suscribe el Cliente o el Motociclista a cambios de `envios` por Realtime, el payload incluye todas las columnas.
- **Unidad C — `entregar_envio`.** Verifica el PIN (AD-8) pero no hay tope de intentos: con 4 dígitos, un Motociclista que se queda con el paquete prueba los 10 000 PIN con un script. El mitigante de §9 Riesgos (Confianza) desaparece.
- Ciclo: si el Motociclista cancela y el Envío vuelve a `buscando`, ¿se regenera el PIN? Una unidad lo regenera en `cancelar_envio_motociclista` (y el Cliente ya se lo dictó al Destinatario); otra no.

### AD propuesta (tightening de AD-8)

> **AD-8 (agregado) — PIN en tabla aparte, con intentos limitados**
> - **Rule:** el PIN vive en `envio_pines` (`envio_id` PK, `pin_hash`, `pin_visible`, `intentos_fallidos`), nunca en `envios`. RLS permite `SELECT` de `pin_visible` solo al Cliente del Envío; nadie más tiene política de lectura, ni el Motociclista ni Realtime. `confirmar_envio` lo crea una sola vez y **nunca se regenera** mientras el Envío exista, ni siquiera si vuelve a `buscando`. `entregar_envio` compara contra `pin_hash`, suma `intentos_fallidos` y, desde `config.max_intentos_pin` (por defecto 5), devuelve `PIN_BLOQUEADO` y crea una tarea de aviso al Cliente y al Administrador. El PIN no viaja en el payload del Web Push; el aviso dice "abrí la app para ver el PIN".

---

## H7 — `forzar_estado_admin` no dice qué pasa con el dinero — **Alta**

### Construcción adversaria

- **Unidad A — panel de Administrador (FR-15).** `forzar_estado_admin(envio, 'entregado')` desde `retirado` solo cambia el estado y escribe el evento; AD-4 habla de "RPC de transición final" y la del Admin "no es" una de ellas. El Motociclista no cobra.
- **Unidad B — la misma RPC en otra épica de incidencias** reutiliza la lógica de `entregar_envio` e inserta movimientos. Si el Administrador fuerza `entregado → cancelado` para corregir un error, no hay forma insert-only de revertir (no existe `tipo` de contra-asiento), y la Unidad B inserta un `reembolso` además de los movimientos ya escritos.
- Forzar `cancelado → buscando` (el PRD dice "Cualquiera → Cualquiera") reabre un Envío cuyo reembolso ya se ejecutó: entra a `buscando` sin pago.

### AD propuesta (tightening de AD-1 y AD-4)

> **AD-1 (agregado) — Forzar estado tiene efectos explícitos**
> - **Rule:** `forzar_estado_admin(envio_id, estado_destino, motivo, liquidar boolean, reembolsar boolean)` exige `motivo`. No permite salir de un estado final hacia uno no final. Al llegar a un estado final llama a `liquidar_envio` solo si `liquidar = true`, y crea un `reembolsos` motivo `admin` solo si `reembolsar = true`. Para corregir dinero ya registrado se agrega el `tipo` `ajuste` en `movimientos` (con `sentido` y `motivo` obligatorios), que solo inserta el Administrador. Nunca se borra ni se edita un movimiento.

---

## H8 — Suspensión y elegibilidad con dos dueños — **Media**

### Construcción adversaria

- AD-7: la suspensión "se deriva de las cancelaciones de los últimos 7 días, **más** un campo `suspendido_hasta` cuando corresponde". FR-15: el Administrador "suspende o reactiva".
- **Unidad A — `cancelar_envio_motociclista`** escribe `suspendido_hasta = now() + 24 h` en la tercera cancelación.
- **Unidad B — consulta de Ofertas (`modules/asignacion`)** deriva: "suspendido si tiene ≥ 3 cancelaciones en 7 días **o** `suspendido_hasta > now()`". Resultado: el Motociclista queda suspendido **7 días**, no 24 h, porque las 3 cancelaciones siguen dentro de la ventana.
- **Unidad C — panel Admin "Reactivar"** pone `suspendido_hasta = null`; la Unidad B lo sigue viendo suspendido por la derivación.
- AD-2 solo valida "no tiene otro Envío activo". Un Motociclista suspendido, No disponible o sin DNI/CVU (FR-2) que llama a la RPC directamente (la `publishable key` está en el cliente) acepta igual: el filtro estaba solo en la lista de Ofertas.
- ¿Las cancelaciones forzadas por el Administrador cuentan? Una unidad cuenta todos los eventos `aceptado → buscando`; otra solo los del actor Motociclista.

### AD propuesta (tightening de AD-7 y AD-2)

> **AD-7 (agregado) — Suspensión con una sola fuente de verdad**
> - **Rule:** "suspendido" significa exactamente `motociclistas.suspendido_hasta > now()`. Solo lo escriben `cancelar_envio_motociclista` (cuando, contando la actual, hay `config.umbral_suspension` eventos de cancelación **con actor Motociclista** en los últimos 7 días, fija `now() + config.horas_suspension`) y las RPC `suspender_motociclista` / `reactivar_motociclista` del Administrador. Nadie deriva la suspensión al consultar.
>
> **AD-2 (agregado) — `aceptar_envio` valida elegibilidad completa**
> - **Rule:** en la misma transacción, `aceptar_envio` rechaza con `MOTOCICLISTA_NO_ELEGIBLE` si quien llama no está Disponible, está suspendido, no tiene DNI y CVU/CBU cargados, o su `ubicaciones.actualizado_en` tiene más de 60 s, y con `FUERA_DE_RADIO` si su ubicación no está dentro del radio vigente del Envío (AD-7, AD-9). La lista de Ofertas y la RPC usan la misma función SQL `motociclista_elegible(motociclista_id, envio_id)`.

---

## H9 — El Precio que ve el Cliente antes de confirmar no es el que se congela — **Media**

### Construcción adversaria

- FR-4: el Cliente ve el desglose **antes** de confirmar. AD-3: el servidor calcula y congela "al crear el Envío". El enum solo tiene `pendiente_pago` para Particular; el Comercio no tiene estado previo.
- **Unidad A — pantalla de cotización** llama a Mapbox y a una función `calcular_precio` sin crear fila (no hay estado donde guardarla para un Comercio).
- **Unidad B — `crear_envio` del Comercio** vuelve a llamar a Mapbox y recalcula al confirmar. Si cruzó el inicio de una Franja crítica (19:59 → 20:00), si Mapbox devolvió otra ruta o si el Admin cambió la config, el Comercio confirma un Precio distinto al que vio. Además, dos llamadas a Mapbox por Envío contradicen AD-9 ("una sola vez").

### AD propuesta (tightening de AD-3)

> **AD-3 (agregado) — La cotización es la fila**
> - **Rule:** `cotizar_envio` crea la fila en `envios` con estado técnico `cotizado` (nuevo valor del enum, previo a §3.1, sin PIN, invisible en historiales), llama a Mapbox una sola vez y congela todos los montos y `cotizacion_vence_en = now() + config.minutos_cotizacion`. La pantalla muestra esa fila. Confirmar (Comercio: `confirmar_envio`; Particular: pasa a `pendiente_pago` y abre el checkout por exactamente `precio`) solo acepta una cotización vigente; si venció, devuelve `COTIZACION_VENCIDA` y la UI vuelve a cotizar. `expirar_envios()` borra o cancela las cotizaciones vencidas.

---

## Otros hallazgos menores (Media/Baja)

- **Realtime de estado del Envío sin regla.** AD-6 regula la ubicación, pero no cómo la pantalla del Cliente se entera de `aceptado`/`retirado`. Una épica suscribe `envios` por Realtime (filtra el PIN si H6 no se cierra y consume cupo); otra hace polling. Propuesta: el Cliente se suscribe a `envio_eventos` filtrado por `envio_id`, con RLS de lectura solo para el Cliente y el Motociclista del Envío.
- **`ubicaciones` cuando el Motociclista pasa a No disponible.** AD-6 dice cuándo hacer `upsert`, no cuándo dejar de considerar la fila. Sin una regla de antigüedad (ver H8), las Ofertas llegan a Motociclistas que cerraron la app hace una hora.
- **`envio_eventos` sin forma.** Debe fijar `desde`, `hacia`, `actor_id`, `actor_rol` (`cliente`, `motociclista`, `admin`, `sistema`), `motivo` y `creado_en`; H8 depende de `actor_rol`.
- **Webhooks de contracargo o reembolso iniciados desde MP.** No hay regla para `charged_back` o `refunded` sobre un Envío ya en curso. Propuesta: registrarlos en `pagos` y crear una tarea de aviso al Administrador, sin transición automática.
- **Resultado de RPC.** La convención `{ ok, data | error }` aplica a Server Actions; una RPC Postgres devuelve filas o `RAISE`. Fijar: las RPC hacen `RAISE EXCEPTION` con `ERRCODE` propio y `MESSAGE` = código `MAYUSCULAS_SNAKE`, y `lib/` las traduce al Result. Si no, cada módulo inventa su propio mapeo de errores.

## Resumen de AD nuevas o ajustadas

| Hueco | Severidad | AD |
| --- | --- | --- |
| H1 Efectos laterales sin dueño (push, Ofertas, reembolsos) | Crítica | **AD-11 nueva** (bandeja `tareas_salientes` + `ofertas` + despachador único vía pg_cron/pg_net) |
| H2 Forma del libro y momento del cargo | Crítica | AD-4 reescrita (`sentido`, filas por evento, `liquidar_envio` idempotente, mes en hora de BA) |
| H3 Reembolsos y liquidaciones con `UPDATE` | Crítica | AD-5 + tabla `reembolsos`; AD-4 sin `liquidacion_id` |
| H4 Carrera expiración vs aceptación | Alta | AD-7 + AD-2 (plazo en ambas RPC, `UPDATE` con estado de origen, reinicio de `buscando_desde`) |
| H5 `pendiente_pago` y pago tardío/duplicado | Alta | AD-5 (pagos 1:N, webhook siempre 200, reembolso automático, vencimiento) |
| H6 PIN legible y sin tope de intentos | Alta | AD-8 (`envio_pines`, hash, intentos, no se regenera) |
| H7 Forzar estado y dinero | Alta | AD-1 + AD-4 (`liquidar`/`reembolsar` explícitos, `ajuste`) |
| H8 Suspensión y elegibilidad | Media | AD-7 + AD-2 (`suspendido_hasta` única fuente, `motociclista_elegible`) |
| H9 Cotización distinta del Precio congelado | Media | AD-3 (estado `cotizado` con vencimiento) |
