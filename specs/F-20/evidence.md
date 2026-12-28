# F-20 — evidencia

Historia fechada de la [spec](spec.md). El estado global se consulta en el [catálogo](../index.md).

## 2026-12-27 — Propuesta

- **Rol:** Leader + Analyst (agente del hilo «Definir puntuación y ranking de motociclistas»).
- **Salida:** spec y tareas propuestas, con recomendaciones para P-01..P-04. Revisado antes de escribir: las calificaciones estaban excluidas del prototipo (PRD §6, `docs/project.md`) y quedaban como pregunta abierta (PRD §11.6); ninguna spec `F-01`..`F-19` las incluye.

## 2026-12-27 — Respuestas de `@hemcaceres`

- **Rol:** Analyst.
- **Salida:** P-01 aprobada; P-03 «no por ahora», con la intención de favorecer más adelante al motociclista responsable (queda excluido y anotado para una propuesta posterior); P-04 aviso al Admin más advertencias por mail al motociclista antes de una baja, agregadas como punto 5 del alcance y AC-007. P-02 queda a confirmar por «creo que todos tienen que verlo».
- **2026-12-27, P-02:** `@hemcaceres` aclaró que el ranking tiene que ser «totalmente transparente para todos»: lo ven todos los usuarios con sesión; quién puntuó y el envío siguen visibles sólo para el Admin. Quién construye: «seguramente Fernando», sin confirmar.
- **2026-12-27, aprobación:** `@hemcaceres` aprobó la spec completa («ok..avancemos»).

## 2026-12-28 — Pruebas técnicas y E2E local (F-20)

- **Rol:** Developer (E2E) (`dev-e2e-f20`, agente en swarm SDD).
- **Entorno:** Windows, Supabase local activo (`npx supabase db reset` aplicando `0001..0042` + `seed.sql`), Next.js build de producción (`npm run start` vía Playwright), Chromium `390×844` y `1280×800`, datos 100% sintéticos (`*@motoenvios.test`).
- **Comprobaciones técnicas (sobre DB limpia tras `npx supabase db reset`):**
  - `npx tsx tests/f20-calificaciones.test.ts` → **OK** (`0. Helpers puros y validación`, `1. AC-001`, `2. AC-002`, `3. AC-003`, `4. AC-004`, `5. AC-005`, `6. AC-006 y AC-007`). *(Nota: en una corrida previa sin reset falló `miRankC.puesto === 1` con `2 !== 1` porque había datos residuales de pruebas anteriores; con DB limpia pasó completo.)*
  - `npm run test:rls` → **OK** (`Todas las aserciones RLS, Storage y anti-escalada pasaron`).
  - `npx tsx tests/f03-rpc.test.ts` → **OK** (`Todas las aserciones RPC de F-03 pasaron`).
  - `npx tsx tests/f16-pagos-motociclistas.test.ts` → **OK** (unitarios puros + integración F-16, sin regresiones en privacidad precio/comisión `ERR-F16-04`).
- **E2E en navegador real (`tests/e2e/f20.spec.ts`):**
  - Comando: `npx supabase db reset && npx playwright test tests/e2e/f20.spec.ts --config=tests/e2e/playwright.config.ts` → **OK (`1 passed (10.9s)`)**.
  - **Sin sesión (`/ranking`):** redirige a `/ingresar` (email visible). Sin errores de consola, hidratación ni HTTP 4xx/5xx.
  - **AC-001 (`390×844`):** Particular puntúa envío entregado (<7 días) con 4 estrellas y comentario «Muy atento y llegó rápido.»; al recargar persisten las 4 estrellas y el comentario; al editar a 5 estrellas y guardar, en DB (`calificaciones`) queda 1 sola fila actualizada. Artefacto: [ac001-puntuar-390.png](artifacts/ac001-puntuar-390.png).
  - **AC-003 (`390×844`):** Cliente ve `Nuevo` en la tarjeta de `Ana López` (4 puntuaciones) y `4,3 ★ · 6` en la tarjeta de `Luis Díaz` (6 puntuaciones: `5,5,4,4,5,3`). Artefacto: [ac003-cliente-ve-promedio-390.png](artifacts/ac003-cliente-ve-promedio-390.png).
  - **AC-004 (`390×844`):** Con motociclistas en dos ciudades (`Puerto Iguazú` y `Posadas`, con `Marta S.` como `Nuevo` / `3 puntuaciones`), `/ranking` redirige según rol: Particular y Comercio a `/cliente/ranking`, Motociclista a `/motociclista/ranking`. Mismo ranking por ciudad, `Nuevo` separado, comentarios expandibles y anónimos (sin nombre de cliente ni id de envío). En Motociclista se ve `Puesto #1 de 1`, `4,3 ★ · 6` y `Tus comentarios (2)`. Artefactos: [ac004-ranking-cliente-390.png](artifacts/ac004-ranking-cliente-390.png), [ac004-ranking-motociclista-390.png](artifacts/ac004-ranking-motociclista-390.png).
  - **AC-005 (`1280×800`):** Admin en `/ranking` (redirige a `/admin/ranking`) ve `Martín Gómez`, número de envío (`ME-IGU-...`) y `Comentario ofensivo de prueba`; al presionar `Ocultar comentario` aparece el estado `Comentario oculto`. En re-consulta posterior como cliente, `Luis D.` mantiene `4,3 ★ · 6`, baja a `Comentarios (1)` y el texto ofensivo ya no aparece. Artefacto: [ac005-ranking-admin.png](artifacts/ac005-ranking-admin.png).
  - **Salud de ejecución:** `vigilarHidratacion` + `console.error` + respuestas app `>= 400` en cero para los contextos probados (Particular, Comercio, Motociclista, Admin y anónimo).
- **Límite del entorno local observado:** en este stack Docker local, `supabase_auth_MVPMOTO` registró `GET http://supabase_kong_MVPMOTO:8088/email/magic_link.html: status code 404` y entregó a Mailpit el correo fallback sin código de 6 dígitos. En `tests/e2e/f20.spec.ts` el helper intenta primero leer el OTP desde Mailpit y, sólo si falta el código por ese 404, obtiene `email_otp` con `admin.auth.admin.generateLink({ type: 'magiclink', email })` y lo envía por el formulario real `/ingresar` (`#otp-code` + `Confirmar código`). No se modificó código de producto ni configuración de Supabase.
- **Pendiente fuera de este alcance:** CI `pr-checks` (`T-004`), migración/despliegue remoto (`T-005`) y revisión independiente (`T-006`).

## 2026-12-28 — Revisión independiente P-06 (F-20)

- **Rol:** Verifier (revisor independiente `P-06`).
- **Agente responsable:** `verifier` (agente independiente en swarm SDD).
- **Independencia:** Confirmada explícitamente — no implementó ningún código ni prueba de `F-20` (implementados por `dev-be-f20`, `dev-fe-f20` y `dev-e2e-f20`).
- **Alcance revisado:**
  - Diff completo `9c4f549..HEAD` (26 archivos: migración `supabase/migrations/0042_f20_calificaciones_ranking.sql`, `modules/calificaciones/*`, `components/calificaciones/*`, rutas `app/ranking`, `app/(cliente)/cliente/ranking`, `app/(motociclista)/motociclista/ranking`, `app/(admin)/admin/ranking`, integración en `app/(cliente)/cliente/page.tsx`, `app/(cliente)/cliente/envios/page.tsx`, `app/(cliente)/cliente/envios/[id]/*`, layouts, `components/app-shell.tsx`, `lib/database.types.ts` y `tests/f20-calificaciones.test.ts`).
  - Cambios locales sin commitear: `tests/e2e/f20.spec.ts`, `specs/F-20/artifacts/*` y `specs/F-20/evidence.md`.
  - Integración con outbox existente (`modules/despacho/index.ts` → `procesarAvisoCuentaCorriente`) y workflow CI (`.github/workflows/pr-checks.yml`).
- **Comprobaciones ejecutadas personalmente:**
  - `npm run typecheck && npm run lint` → **OK** (0 errores).
  - `npx supabase db reset && npx tsx tests/f20-calificaciones.test.ts && npm run test:rls && npx tsx tests/f03-rpc.test.ts && npx tsx tests/f16-pagos-motociclistas.test.ts` → **OK** (migraciones `0001..0042` + seed y las 4 suites en verde).
  - Repetición de `npx tsx tests/f20-calificaciones.test.ts` sin reset → pasó en esta corrida pero se confirmó ausencia de limpieza de usuarios/envíos/calificaciones en `IGU` (ver `REV-F20-04`).
- **Artefactos visuales inspeccionados:**
  - [ac001-puntuar-390.png](artifacts/ac001-puntuar-390.png): `390×844`, envío entregado con tarjeta de calificación, 4 estrellas seleccionadas, comentario «Muy atento y llegó rápido.» (`26/200`) y mensaje «¡Gracias por puntuar!».
  - [ac003-cliente-ve-promedio-390.png](artifacts/ac003-cliente-ve-promedio-390.png): `390×844`, envío aceptado con `Luis Díaz va para el origen` y badge `4,3 ★ · 6`.
  - [ac004-ranking-cliente-390.png](artifacts/ac004-ranking-cliente-390.png): `390×844`, selector de ciudad (`Puerto Iguazú`), `Luis D.` en puesto `1` con `4,3 ★ · 6`, comentarios expandidos anónimos sin cliente ni envío, y sección `Nuevos` aparte (`Ana L. · Nuevo · 4 puntuaciones`, `Carlos P. · Nuevo · 1 puntuación`).
  - [ac004-ranking-motociclista-390.png](artifacts/ac004-ranking-motociclista-390.png): `390×844`, tarjeta `Tu posición · Puerto Iguazú`, `Puesto #1 de 1`, `4,3 ★ · 6`, `Tus comentarios (2)` anónimos y ranking general por ciudad debajo.
  - [ac005-ranking-admin.png](artifacts/ac005-ranking-admin.png): `1280×800`, vista Admin con `30 días: 4,3 ★ (6)`, botón `Mandar advertencia`, detalle con autor (`Martín Gómez`), número de envío (`ME-IGU-...`), motivo (`Otro`), estado `Comentario oculto` y acción `Mostrar comentario`.
- **Contraste por criterio y seguridad:**
  - **AC-001:** OK — upsert único por `envio_id`, validación 1–5 estrellas, comentario `<=200`, motivos opcionales sólo 1–3 estrellas (limpiados en `>=4`), tanto en `modules/calificaciones/validation.ts` como en `calificar_envio` y constraints de `public.calificaciones`.
  - **AC-002:** OK — cancelado, no entregado, `>7 días`, otro cliente, motociclista y `anon` rechazados en UI y en DB/RLS/RPC (`REVOKE ALL` a `public, anon`).
  - **AC-003:** **Parcial (bloqueante `REV-F20-01`)** — el cálculo (`<5` «Nuevo», `>=5` «4,3 ★ · 6») y el render inicial SSR son correctos, pero en `SeguimientoVivoClient` el badge no aparece cuando el motociclista acepta en vivo desde estado `buscando` (o tras reasignación) hasta recargar la página.
  - **AC-004:** OK — ranking por ciudad idéntico para Particular, Comercio y Motociclista, «Nuevo» aparte, comentarios anónimos sin `cliente_id`/`envio_id`/email por API ni RLS directo en `public.calificaciones`, y `/ranking` redirige a `/ingresar` sin sesión.
  - **AC-005:** OK — Admin ve autor, envío, motivos, promedio 30d y advertencias; `ocultar_comentario_calificacion` oculta el comentario para todos manteniendo el puntaje y la cantidad; además permite advertencia manual.
  - **AC-006:** OK — `calificar_envio` encola aviso `push_y_email` a Admin por 1–2 estrellas con `clave_idempotencia = 'calif_baja:<calif_id>:<admin_id>'` (sin duplicar si se edita); `_evaluar_calificaciones_bajas` encola aviso a Admin por promedio 30d `<3,5` con `>=5` notas una sola vez por episodio activo; nunca suspende automáticamente. `procesarAvisoCuentaCorriente` soporta `canal`, `email_asunto`, `email_pie` y `escapeHtml`.
  - **AC-007:** OK — primera advertencia con motivos más repetidos y consejos por mail y en `/motociclista/ranking`; segunda tras 14 días si sigue `<3,5` avisando posible baja; se resuelve (`resuelta_en`) si mejora antes y no envía segunda; cada una se emite una sola vez y sin suspensión automática.
  - **AC-008:** **Pendiente / bloqueante `REV-F20-02`** — `0042` es 100 % aditiva, no toca ofertas (`F-03`) ni precios/comisiones/tarifas (`ERR-F16-04`), y las suites locales `f03-rpc`, `f16-pagos-motociclistas` y `rls` pasan; falta agregar `tests/f20-calificaciones.test.ts` a `.github/workflows/pr-checks.yml` y ejecutar CI (`T-004`).
  - **Seguridad y contraejemplos:** las 13 funciones de `0042` definen `set search_path` explícito y revocan permisos a `public`/`anon` (las internas también a `authenticated`); `comentario_oculto` no se revierte si el cliente edita su calificación; `actualizado_en` en ventana 30d queda acotado al plazo de edición de 7 días desde entrega; cero `dangerouslySetInnerHTML` y emails escapados con `escapeHtml`.

### Hallazgos

- **`REV-F20-01` (Bloqueante — Funcional / `AC-003`):** En [seguimiento-vivo-client.tsx](../../app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx#L692-L697) y [page.tsx](../../app/(cliente)/cliente/envios/[id]/page.tsx#L28-L30), `initialResumenMotociclista` sólo se consulta en SSR. Si el cliente abre el seguimiento en estado `buscando` (flujo normal al pedir un envío) y un motociclista acepta por Realtime —o si el envío se reasigna a otro motociclista—, `motociclistaId` se actualiza pero `initialResumenMotociclista` permanece `null` (o con el ID anterior), por lo que nunca se muestra el promedio ni «Nuevo» sin recargar manualmente la página.
- **`REV-F20-02` (Bloqueante para `T-004` / CI — `AC-008`):** [.github/workflows/pr-checks.yml](../../.github/workflows/pr-checks.yml) no incluye `npx tsx tests/f20-calificaciones.test.ts` en el job `integracion`.
- **`REV-F20-03` (Observación no bloqueante — Revalidación):** En [actions.ts](../../modules/calificaciones/actions.ts#L61-L66) y [actions.ts](../../modules/calificaciones/actions.ts#L103-L105), `calificarEnvioAction` revalida `/cliente/historial` (ruta inexistente; el historial es `/cliente/envios`) y ambas actions revalidan `/ranking` (redirect) en lugar de `/cliente/ranking`. Mitigado por `force-dynamic`, pero conviene corregir las rutas.
- **`REV-F20-04` (Observación no bloqueante — Aislamiento de test):** [f20-calificaciones.test.ts](../../tests/f20-calificaciones.test.ts#L543) sólo elimina `city2Id` y deja datos sintéticos en `IGU`, lo que puede hacer intermitente `miRankC.puesto === 1` en corridas consecutivas sin `supabase db reset`.
- **`REV-F20-05` (Observación no bloqueante — Bordes):** (a) En [0042_f20_calificaciones_ranking.sql](../../supabase/migrations/0042_f20_calificaciones_ranking.sql#L836-L880), si un motociclista tuviera calificaciones en dos ciudades, `obtener_mi_calificacion_motociclista` promedia globalmente pero calcula el puesto por última ciudad; (b) las advertencias `nivel = 'manual'` nunca marcan `resuelta_en` y permanecen siempre en el bloque activo de [mi-ranking-card.tsx](../../components/calificaciones/mi-ranking-card.tsx#L23-L25).
- **`REV-F20-06` (Observación no bloqueante — Entorno local E2E / Outbox):** El fallback `generateLink` en [f20.spec.ts](../../tests/e2e/f20.spec.ts#L101-L116) sólo opera ante el 404 local de Kong en `/email/magic_link.html` y ejerce el login real en `/ingresar`; validar en CI Linux (`T-004`) la entrega directa por Mailpit y en `T-005` el envío real de Brevo/Web Push para `AC-006`/`AC-007`.

### Dictamen

- **Dictamen `P-06` (alcance local `T-002`/`T-003`):** **OBSERVADA — CAMBIOS REQUERIDOS** por los 2 hallazgos bloqueantes (`REV-F20-01` y `REV-F20-02`). El resto del diseño SQL/RLS, pantallas, pruebas y evidencia visual cumple sólidamente el contrato.
- **Condiciones para cierre total (`Verificada`):**
  1. Corregir `REV-F20-01` (y `REV-F20-02` para CI) y obtener re-verificación independiente del ajuste.
  2. Completar `T-004` (CI `pr-checks` en verde en PR hacia `main`).
  3. Completar `T-005` (migración `0042` en Supabase remoto, despliegue en Amplify y prueba en producción con `@hemcaceres`, incluidos avisos reales push/mail de `AC-006`/`AC-007`).

## 2026-12-28 — Remediación P-07 (F-20)

- **Rol:** Developer (`dev-fix-f20`, agente en swarm SDD).
- **Cambios aplicados:**
  - **`REV-F20-01` (Bloqueante — `AC-003`):** En [seguimiento-vivo-client.tsx](../../app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx), se agregó estado `resumenMotociclista` inicializado con `initialResumenMotociclista` y un `useEffect` sobre `motociclistaId` que consulta la RPC `obtener_resumen_calificacion_motociclista({ p_motociclista_id: motociclistaId })` desde el cliente browser de Supabase cuando cambia en vivo (con cancelación si desmonta o cambia el id, y limpieza a `null` si vuelve a `null`). Ambas vistas (`aceptado` y `retirado`) renderizan `BadgeCalificacion` con `resumenMotociclista`. En [f20.spec.ts](../../tests/e2e/f20.spec.ts) se agregó el caso Realtime `buscando` → `aceptado` (liberando previamente `uq_envios_motociclista_activo` de `motoC`) verificando que `Luis Díaz va para el origen` y `4,3 ★ · 6` aparecen sin recargar la página.
  - **`REV-F20-02` (Bloqueante para `T-004` — `AC-008`):** En [pr-checks.yml](../../.github/workflows/pr-checks.yml), se agregó el paso `Suite Calificaciones y ranking F-20` (`npx tsx tests/f20-calificaciones.test.ts`) en el job `integracion` tras `f19-devoluciones-envios.test.ts`.
  - **`REV-F20-03` (Revalidación):** En [actions.ts](../../modules/calificaciones/actions.ts), se reemplazó `revalidatePath('/cliente/historial')` por `revalidatePath('/cliente/envios')` y `revalidatePath('/ranking')` por `revalidatePath('/cliente/ranking')` (manteniendo `/motociclista/ranking` y `/admin/ranking`).
  - **`REV-F20-04` (Aislamiento de test):** En [f20-calificaciones.test.ts](../../tests/f20-calificaciones.test.ts), se registran los `userIds`, `envioIds` y `city2Id` creados en la corrida y se eliminan en `finally` respetando el orden FK (`calificacion_advertencias`, `calificaciones`, `tareas_salientes`, `envios`, `ciudades`, `motociclistas`, `comercios`, `perfiles`, `auth.admin.deleteUser`).
  - **`REV-F20-05`:** No bloqueante; sin cambios en `0042_f20_calificaciones_ranking.sql`.
- **Comprobaciones ejecutadas:**
  - `npm run typecheck && npm run lint && npm run build` → **OK** (exit 0).
  - `npx supabase db reset && npx tsx tests/f20-calificaciones.test.ts && npx tsx tests/f20-calificaciones.test.ts` → **OK** (exit 0; doble corrida consecutiva sin reset intermedio).
  - `npx supabase db reset && npx playwright test tests/e2e/f20.spec.ts --config=tests/e2e/playwright.config.ts` → **OK** (`1 passed (42.8s)`, incluido cambio Realtime `buscando` → `aceptado` sin recargar y sin errores de consola/hidratación/HTTP).
- **Pendiente para re-verificación:** `verifier` debe confirmar el cierre de `REV-F20-01`..`REV-F20-04` antes de avanzar a PR/CI (`T-004`) y remoto (`T-005`).

## 2026-12-28 — Revisión independiente P-06 Ronda 2 (F-20)

- **Rol:** Verifier (revisor independiente `P-06`, Ronda 2).
- **Agente responsable:** `verifier` (independiente; no implementó `F-20` ni su remediación `P-07` realizada por `dev-fix-f20`).
- **Alcance revisado:** Diff de remediación `P-07` en `app/(cliente)/cliente/envios/[id]/seguimiento-vivo-client.tsx`, `.github/workflows/pr-checks.yml`, `modules/calificaciones/actions.ts`, `tests/f20-calificaciones.test.ts` y `tests/e2e/f20.spec.ts`.
- **Comprobaciones ejecutadas personalmente:**
  - `npm run typecheck && npm run lint` → **OK** (0 errores).
  - `npx supabase db reset && npx tsx tests/f20-calificaciones.test.ts && npx tsx tests/f20-calificaciones.test.ts && npm run test:rls` → **OK** (doble corrida consecutiva de `f20-calificaciones` sin reset intermedio + suite RLS completa en verde).
  - `npx playwright test tests/e2e/f20.spec.ts --config=tests/e2e/playwright.config.ts` → **OK** (`1 passed (42.8s)`, verificando el caso Realtime `buscando` → `aceptado` sin recargar).
- **Cierre de hallazgos de Ronda 1:**
  - **`REV-F20-01` (Bloqueante) — CERRADO:** `SeguimientoVivoClient` mantiene `resumenMotociclista` en estado y consulta `obtener_resumen_calificacion_motociclista` al cambiar `motociclistaId` en vivo (con cancelación y limpieza a `null`), verificado por el nuevo caso Realtime en `tests/e2e/f20.spec.ts`.
  - **`REV-F20-02` (Bloqueante para `T-004`) — CERRADO:** `.github/workflows/pr-checks.yml` incluye `npx tsx tests/f20-calificaciones.test.ts` en el job `integracion`.
  - **`REV-F20-03` (No bloqueante) — CERRADO:** `modules/calificaciones/actions.ts` revalida `/cliente/envios` y `/cliente/ranking`.
  - **`REV-F20-04` (No bloqueante) — CERRADO:** `tests/f20-calificaciones.test.ts` limpia sus propios registros en `finally` en orden FK y pasa dos corridas consecutivas sin reset. *(Nota menor: `tests/e2e/f20.spec.ts` deja sus propios registros sintéticos en `IGU`, inocuo en CI donde E2E corre tras `supabase db reset` al final del job.)*
  - **`REV-F20-05` y `REV-F20-06` (No bloqueantes):** permanecen abiertos como observaciones menores / seguimiento en `T-004` y `T-005`, sin bloquear.
- **Dictamen `P-06` Ronda 2 (alcance local `T-002`/`T-003`):** **APROBADA CON OBSERVACIONES (alcance local)**. Sin hallazgos bloqueantes pendientes en el alcance local.
- **Pendiente para cerrar `F-20` como `Verificada`:** `T-004` (CI `pr-checks` en verde en PR hacia `main`) y `T-005` (migración `0042` en Supabase remoto, despliegue en Amplify y prueba en producción con `@hemcaceres`, incluidos avisos push/mail reales de `AC-006`/`AC-007`).
