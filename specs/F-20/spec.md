# F-20 — Puntuación y ranking de motociclistas

## Origen y necesidad

- **Origen:** el 2026-12-27 `@hemcaceres` propuso que los motociclistas tengan un ranking y que la gente pueda puntuarlos. El PRD dejaba las calificaciones fuera del prototipo (§6) y como pregunta abierta para una segunda etapa (§11, pregunta 6); `docs/project.md` y `ARCHITECTURE-SPINE.md` también las excluían. Esta propuesta abre esa segunda etapa sólo para motociclistas.
- **Actores y necesidad:**
  - **Cliente (Comercio o Particular):** decir cómo le fue con el motociclista que hizo su envío, y saber a quién le está dando su paquete.
  - **Administrador:** ver qué motociclistas funcionan bien y cuáles tienen quejas repetidas, para hablar con ellos o suspenderlos (`F-08`).
  - **Motociclista:** saber cómo lo ven los clientes.
- **Hoy (ya construido):** el cliente tiene historial de envíos (`F-07`); el Admin revisa motociclistas y suspensiones (`F-08`); los avisos salen por la outbox (`F-06`). No hay ningún dato de calificación.

## Alcance y exclusiones

- **Incluye (P-01, P-03 y P-04 respondidas por `@hemcaceres` el 2026-12-27; P-02 a confirmar):**
  1. **Puntuar:** el cliente que pidió el envío (Comercio o Particular) puede puntuar al motociclista con 1 a 5 estrellas y un comentario opcional (hasta 200 caracteres), una sola vez por envío, sólo si el envío quedó **Entregado** y dentro de los 7 días siguientes. Al terminar el envío se le muestra «¿Cómo te fue con [nombre]?»; si lo cierra, puede puntuar después desde el historial. Puede cambiar su puntuación dentro de esos 7 días.
     - Con 1 a 3 estrellas se le pide además, opcional, qué falló: «Llegó tarde», «Mal trato», «Paquete dañado», «No siguió las indicaciones» u «Otro». Sirve para que las advertencias digan qué mejorar.
  2. **Promedio:** cada motociclista tiene su promedio y su cantidad de puntuaciones. El promedio se muestra recién con 5 puntuaciones o más; antes se muestra «Nuevo».
  3. **Qué ve cada uno (P-02):**
     - **Cliente:** cuando un motociclista acepta su envío, ve su nombre con el promedio y la cantidad («4,8 ★ · 32 envíos») o «Nuevo».
     - **Motociclista:** ve su propio promedio, la cantidad y los comentarios, sin saber qué cliente escribió cada uno.
     - **Administrador:** ve el ranking completo, filtrable por ciudad, con promedio, cantidad, puntuaciones de los últimos 30 días y todos los comentarios con su envío. Puede ocultar un comentario ofensivo (el puntaje se mantiene).
  4. **Aviso al Admin:** push y mail cuando un motociclista recibe una puntuación de 1 o 2 estrellas, y cuando su promedio de los últimos 30 días baja de 3,5 con al menos 5 puntuaciones.
  5. **Advertencias al motociclista antes de una baja (P-04):**
     - **Primera advertencia:** cuando su promedio de los últimos 30 días baja de 3,5 (con al menos 5 puntuaciones), le llega un mail y un aviso en la app: «Tu calificación está bajando, tenés que mejorar», con los motivos más repetidos (por ejemplo, «llegadas tarde») y consejos para cada uno.
     - **Segunda advertencia:** si 14 días después sigue por debajo de 3,5, otro mail que además le dice que, si no mejora, se le puede dar de baja.
     - El Admin ve en el ranking qué advertencias recibió cada uno y puede mandar una advertencia a mano. Suspender o dar de baja lo sigue decidiendo el Admin a mano (`F-08`); nada se suspende solo.
  6. **Pruebas y documentación.**
- **Excluye:**
  - Que el destinatario puntúe (no tiene cuenta en la app) (P-01).
  - Que el motociclista puntúe a los clientes (puede ser otra propuesta más adelante).
  - Un ranking público entre motociclistas, o mostrar el ranking en la landing (P-02).
  - Que la puntuación cambie a quién se le ofrece un envío o en qué orden (P-03). Las ofertas siguen como en `F-03`. Queda para una propuesta posterior, cuando haya más motociclistas: `@hemcaceres` quiere que entonces el motociclista responsable reciba trabajo por sobre el que no lo es. Esta feature ya guarda los datos necesarios para eso.
  - Suspensión automática por puntuación baja (P-04).
  - Premios, insignias o pagos extra por buen puntaje.

## Comportamiento y aceptación

- **AC-001** — Puntuar un envío entregado:
  - Condición: Particular con un envío entregado hace menos de 7 días.
    - Acción: elige 4 estrellas y escribe un comentario.
    - Resultado: la puntuación queda guardada una sola vez para ese envío; si vuelve a puntuar, se reemplaza la anterior.
- Comprobación prevista: E2E `390×844` con captura `ac001-puntuar-390.png` + prueba técnica.

- **AC-002** — Quién no puede puntuar:
  - Condición: envío cancelado o no entregado; envío entregado hace más de 7 días; otro cliente u otro motociclista que intenta puntuar un envío ajeno (también por la API).
    - Resultado: la app no ofrece puntuar y la base de datos lo rechaza.
- Comprobación prevista: prueba técnica (RLS y RPC).

- **AC-003** — Promedio y «Nuevo»:
  - Condición A: motociclista con 4 puntuaciones. Condición B: con 6 puntuaciones (5, 5, 4, 4, 5, 3).
    - Resultado A: el cliente ve «Nuevo». Resultado B: el cliente ve «4,3 ★ · 6».
- Comprobación prevista: prueba técnica + E2E con captura `ac003-cliente-ve-promedio-390.png`.

- **AC-004** — Lo que ve el motociclista:
  - Condición: motociclista con puntuaciones y comentarios.
    - Resultado: ve su promedio, la cantidad y los comentarios, sin nombre ni datos del cliente ni número de envío; por la API tampoco puede leer quién puntuó.
- Comprobación prevista: prueba técnica (RLS) + E2E con captura `ac004-motociclista-390.png`.

- **AC-005** — Ranking del Admin:
  - Condición: varios motociclistas en dos ciudades.
    - Resultado: el Admin ve el ranking ordenado por promedio, filtra por ciudad, abre los comentarios y oculta uno; el comentario oculto deja de verse para el motociclista y el puntaje sigue contando.
- Comprobación prevista: E2E con captura `ac005-ranking-admin.png`.

- **AC-006** — Aviso de puntuación baja:
  - Condición: un cliente pone 2 estrellas; otro motociclista baja de 3,5 en los últimos 30 días.
    - Resultado: el Admin recibe push y mail una vez por cada caso; no se suspende a nadie solo.
- Comprobación prevista: prueba técnica con la outbox.

- **AC-007** — Advertencias al motociclista:
  - Condición: motociclista con 6 puntuaciones en 30 días, promedio 3,2, dos con el motivo «Llegó tarde».
    - Acción: se registra la puntuación que lo deja por debajo de 3,5; pasan 14 días sin mejorar.
    - Resultado: recibe una primera advertencia por mail y en la app que menciona las llegadas tarde; a los 14 días, una segunda que avisa que se lo puede dar de baja; cada advertencia sale una sola vez y no se suspende solo. Si mejora antes, no recibe la segunda.
- Comprobación prevista: prueba técnica con la outbox y el reloj simulado.

- **AC-008** — Sin regresiones:
  - Condición: CI `pr-checks` del PR de implementación.
    - Resultado: en verde; las ofertas (`F-03`) y la privacidad de precio y comisión (`ERR-F16-04`) no cambian.
- Comprobación prevista: enlace al run.

## Diseño y dependencias

- **Datos:** migración nueva `0042`, sólo aditiva:
  - tabla `calificaciones` (envío, cliente, motociclista, estrellas 1–5, comentario, oculto, fechas), una por envío;
  - RPC para puntuar que valida dueño, estado Entregado y plazo de 7 días; RLS: el cliente ve sólo las suyas, el motociclista sus comentarios sin datos del cliente (vista o RPC), el Admin todo;
  - promedio y cantidad por motociclista calculados en una vista o RPC, sin exponer datos de otros;
  - motivos de la puntuación baja y registro de advertencias enviadas (para no repetirlas);
  - avisos al Admin y advertencias al motociclista por la outbox de `F-06` (mail con Brevo, como hoy); una tarea diaria en `pg_cron` revisa los promedios de 30 días y las segundas advertencias.
- **Pantallas:** detalle e historial del envío del cliente, tarjeta del motociclista asignado, pantalla del motociclista y una sección «Ranking» en el panel del Admin.
- **Proveedores:** ninguno nuevo; todo dentro de Supabase y Amplify, en los planes gratis.
- **Dependencias:** `F-03`, `F-04`, `F-06`, `F-07`, `F-08`, `F-12`.
- **Despliegue:** migración en Supabase remoto y despliegue manual en Amplify (`DEC-17`), con `@hemcaceres`.

## Preguntas para `@hemcaceres`

Respuestas de `@hemcaceres` del 2026-12-27 a P-01, P-03 y P-04 (en el chat del proyecto); P-02 sigue abierta en un punto.

- **P-01 Quién puntúa — resuelta (2026-12-27):** aprobada la recomendación. Recomendación original: sólo el cliente que pidió el envío (Comercio o Particular), y sólo envíos entregados. El destinatario no, porque no tiene cuenta.
- **P-02 Quién ve el ranking — a confirmar:** aprobó la recomendación, pero agregó «creo que todos tienen que verlo»; falta aclarar si el ranking completo lo ven también clientes o motociclistas. Recomendación: el Admin ve el ranking completo; el cliente ve el promedio del motociclista que le tocó; el motociclista ve sólo el suyo. Sin ranking público entre motociclistas, para no desanimar a los nuevos en una ciudad chica (contramétrica `SM-C2`).
- **P-03 Si influye en la asignación — resuelta (2026-12-27):** no por ahora, mientras haya pocos motociclistas; más adelante sí debe favorecer al responsable (propuesta posterior). Recomendación original: no por ahora. Con pocos motociclistas, darle menos envíos al de puntaje bajo los deja sin trabajo y alarga la espera (`SM-3`). Se puede revisar cuando haya volumen.
- **P-04 Puntaje bajo — resuelta (2026-12-27):** aviso al Admin y suspensión manual, pero antes de una baja el motociclista recibe advertencias por mail que le dicen qué mejorar según sus problemas y que se lo puede dar de baja (punto 5 del alcance, AC-007).
