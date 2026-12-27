# F-20 — Puntuación y ranking de motociclistas

## Origen y necesidad

- **Origen:** el 2026-12-27 `@hemcaceres` propuso que los motociclistas tengan un ranking y que la gente pueda puntuarlos. El PRD dejaba las calificaciones fuera del prototipo (§6) y como pregunta abierta para una segunda etapa (§11, pregunta 6); `docs/project.md` y `ARCHITECTURE-SPINE.md` también las excluían. Esta propuesta abre esa segunda etapa sólo para motociclistas.
- **Actores y necesidad:**
  - **Cliente (Comercio o Particular):** decir cómo le fue con el motociclista que hizo su envío, y saber a quién le está dando su paquete.
  - **Administrador:** ver qué motociclistas funcionan bien y cuáles tienen quejas repetidas, para hablar con ellos o suspenderlos (`F-08`).
  - **Motociclista:** saber cómo lo ven los clientes.
- **Hoy (ya construido):** el cliente tiene historial de envíos (`F-07`); el Admin revisa motociclistas y suspensiones (`F-08`); los avisos salen por la outbox (`F-06`). No hay ningún dato de calificación.

## Alcance y exclusiones

- **Incluye (según las recomendaciones de P-01..P-04, a confirmar):**
  1. **Puntuar:** el cliente que pidió el envío (Comercio o Particular) puede puntuar al motociclista con 1 a 5 estrellas y un comentario opcional (hasta 200 caracteres), una sola vez por envío, sólo si el envío quedó **Entregado** y dentro de los 7 días siguientes. Al terminar el envío se le muestra «¿Cómo te fue con [nombre]?»; si lo cierra, puede puntuar después desde el historial. Puede cambiar su puntuación dentro de esos 7 días.
  2. **Promedio:** cada motociclista tiene su promedio y su cantidad de puntuaciones. El promedio se muestra recién con 5 puntuaciones o más; antes se muestra «Nuevo».
  3. **Qué ve cada uno (P-02):**
     - **Cliente:** cuando un motociclista acepta su envío, ve su nombre con el promedio y la cantidad («4,8 ★ · 32 envíos») o «Nuevo».
     - **Motociclista:** ve su propio promedio, la cantidad y los comentarios, sin saber qué cliente escribió cada uno.
     - **Administrador:** ve el ranking completo, filtrable por ciudad, con promedio, cantidad, puntuaciones de los últimos 30 días y todos los comentarios con su envío. Puede ocultar un comentario ofensivo (el puntaje se mantiene).
  4. **Aviso al Admin:** push y mail cuando un motociclista recibe una puntuación de 1 o 2 estrellas, y cuando su promedio de los últimos 30 días baja de 3,5 con al menos 5 puntuaciones. La decisión de suspender sigue siendo manual (`F-08`).
  5. **Pruebas y documentación.**
- **Excluye:**
  - Que el destinatario puntúe (no tiene cuenta en la app) (P-01).
  - Que el motociclista puntúe a los clientes (puede ser otra propuesta más adelante).
  - Un ranking público entre motociclistas, o mostrar el ranking en la landing (P-02).
  - Que la puntuación cambie a quién se le ofrece un envío o en qué orden (P-03). Las ofertas siguen como en `F-03`.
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

- **AC-007** — Sin regresiones:
  - Condición: CI `pr-checks` del PR de implementación.
    - Resultado: en verde; las ofertas (`F-03`) y la privacidad de precio y comisión (`ERR-F16-04`) no cambian.
- Comprobación prevista: enlace al run.

## Diseño y dependencias

- **Datos:** migración nueva `0042`, sólo aditiva:
  - tabla `calificaciones` (envío, cliente, motociclista, estrellas 1–5, comentario, oculto, fechas), una por envío;
  - RPC para puntuar que valida dueño, estado Entregado y plazo de 7 días; RLS: el cliente ve sólo las suyas, el motociclista sus comentarios sin datos del cliente (vista o RPC), el Admin todo;
  - promedio y cantidad por motociclista calculados en una vista o RPC, sin exponer datos de otros;
  - avisos al Admin por la outbox de `F-06`.
- **Pantallas:** detalle e historial del envío del cliente, tarjeta del motociclista asignado, pantalla del motociclista y una sección «Ranking» en el panel del Admin.
- **Proveedores:** ninguno nuevo; todo dentro de Supabase y Amplify, en los planes gratis.
- **Dependencias:** `F-03`, `F-04`, `F-06`, `F-07`, `F-08`, `F-12`.
- **Despliegue:** migración en Supabase remoto y despliegue manual en Amplify (`DEC-17`), con `@hemcaceres`.

## Preguntas para `@hemcaceres`

- **P-01 Quién puntúa:** recomendación: sólo el cliente que pidió el envío (Comercio o Particular), y sólo envíos entregados. El destinatario no, porque no tiene cuenta.
- **P-02 Quién ve el ranking:** recomendación: el Admin ve el ranking completo; el cliente ve el promedio del motociclista que le tocó; el motociclista ve sólo el suyo. Sin ranking público entre motociclistas, para no desanimar a los nuevos en una ciudad chica (contramétrica `SM-C2`).
- **P-03 Si influye en la asignación:** recomendación: no por ahora. Con pocos motociclistas, darle menos envíos al de puntaje bajo los deja sin trabajo y alarga la espera (`SM-3`). Se puede revisar cuando haya volumen.
- **P-04 Puntaje bajo:** recomendación: aviso al Admin (1–2 estrellas, o promedio de 30 días bajo 3,5 con 5 puntuaciones o más) y la suspensión la decide el Admin a mano.
