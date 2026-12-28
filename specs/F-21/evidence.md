# F-21 — evidencia

Historia fechada de la feature. El estado vigente está en el [catálogo](../index.md).

## 2026-12-27 — Propuesta

- **Rol:** Leader + Analyst. **Agente:** Claude (hilo «Ocultar datos del viaje antes de aceptar»).
- **Salida:** spec y tareas de `F-21`.
- **Discovery (solo lectura en producción y en el código):**
  - `obtener_ofertas_cercanas` (`0023`) devuelve direcciones, coordenadas, distancias, duración, ganancia, Plus, franja crítica y paquete de la oferta pendiente; la hoja de Oferta los muestra.
  - Push `nueva_oferta` (`0018`) con `distancia_al_origen_m` en los datos.
  - `authenticated` puede leer `ofertas.distancia_al_origen_m` y `radio_aplicado_m`, y `envios.ganancia_motociclista_centavos` (política: motociclista asignado mientras `aceptado`/`retirado`).
  - `obtener_envio_activo_motociclista` (`0010`) devuelve ganancia y Plus; la pantalla los muestra como «Tu ganancia».
  - `config` remoto: `suspension_umbral_cancelaciones = 3`, `suspension_ventana_dias = 7`, `suspension_duracion_horas = 24`.
- **Búsqueda del pedido anterior:** las specs sólo recogen `F-16` P-06 (sin comisión ni precio del cliente). `F-03`, el PRD y la landing (`F-11`) dicen que el motociclista ve su ganancia antes de aceptar.

## 2026-12-27 — Aprobación

- `@hemcaceres` aprobó la spec con las recomendaciones de P-01..P-05 y pidió que la construya el equipo de Fernando; se suma al issue #114 (pedido de `F-20`).

## 2026-12-28 — Implementación Backend (`T-002`, commit `a5cfd30`)

- **Rol:** Developer (Backend). **Agente:** `dev-be-f21`.
- **Rutas:** `supabase/migrations/0043_f21_ofertas_a_ciegas.sql`, `modules/asignacion/types.ts`, `modules/asignacion/queries.ts`, `modules/pagos/actions.ts`, `modules/pagos/errors.ts`, `modules/despacho/index.ts`, `integrations/webpush/types.ts`, `tests/f21-ofertas-ciegas.test.ts`, `tests/f05-rpc.test.ts`, `tests/rls.test.ts`.
- **Cambios:**
  - `obtener_ofertas_cercanas()` devuelve exclusivamente `oferta_id`, `envio_id`, `vence_en`.
  - `generar_ofertas` deja de enviar `distancia_al_origen_m` en `push_oferta`; `FORBIDDEN_PAYLOAD_KEYS` y `integrations/webpush/types.ts` la excluyen.
  - `obtener_envio_activo_motociclista()` deja de devolver `ganancia_motociclista_centavos`, `recargo_centavos` y `en_franja_critica`.
  - `REVOKE SELECT` en `authenticated` (y `anon`/`public`) sobre `envios.ganancia_motociclista_centavos`, `ofertas.distancia_al_origen_m` y `ofertas.radio_aplicado_m` (`GRANT SELECT` por columna).
  - `cancelar_envio_motociclista` exige `motivo` no vacío (`MOTIVO_REQUERIDO`).
- **Hallazgos:**
  - Realtime: `public.ofertas` (`0006`) y `public.envios` (`0009`) están en `supabase_realtime`; al revocar `SELECT` por columna para `authenticated`, PostgREST y Realtime `postgres_changes` omiten esas columnas.
  - Ninguna consulta de cliente/admin lee esas columnas directamente con sesión `authenticated` (todas usan RPCs `SECURITY DEFINER` o `createAdminClient()`). `generar_ofertas_para_motociclista` (`0016`) no encola push.
  - `lib/database.types.ts` no requirió cambios.
- **Comprobaciones (contra Supabase local, `npx supabase db reset` 0001..0043 + seed):**
  - `tests/f21-ofertas-ciegas.test.ts`: OK (`AC-002`, `AC-003`, `AC-005`).
  - `tests/f03-rpc.test.ts`, `tests/f04-rpc.test.ts`, `tests/f05-rpc.test.ts`, `tests/f12-ciudades.test.ts`, `tests/rls.test.ts`, `tests/f16-pagos-motociclistas.test.ts`: OK.
  - `tests/f06-outbox.test.ts`: pasos 1..7 OK en worktree de BE (teardown re-verificado tras merge `274eab2`, ver abajo).

## 2026-12-28 — Implementación Frontend y Landing (`T-003`, commit `93aacb5`)

- **Rol:** Developer (Frontend). **Agente:** `dev-fe-f21`.
- **Rutas:** `app/(motociclista)/motociclista/motociclista-home-client.tsx`, `app/(motociclista)/motociclista/envio-activo-client.tsx`, `landing/src/index.html`.
- **Cambios:**
  - Hoja de oferta 100% a ciegas («Tenés un envío para tomar», cuenta regresiva `CuentaRegresivaOferta` hidratación-segura, botones «Aceptar» y «Pasar»); sin mapa, direcciones, distancias, ganancia, Plus ni paquete.
  - Envío activo sin «Tu ganancia» ni Plus en `aceptado`/`retirado`; `aceptado` muestra Origen (retiro), Destino (entrega), Cliente, Qué llevás y mapa con ruta.
  - Flujo «Cancelar» en `aceptado`: aviso «Si soltás este envío, cuenta para una suspensión.», radios obligatorios (`Se rompió la moto`, `Accidente o problema de salud`, `Otro` con texto obligatorio `Otro: <texto>`), validación y limpieza al volver.
  - `CierreEnvioClient` conserva ganancia y Plus desde `entregarEnvioAction` con texto «Sumaste $X a tus ganancias».
  - `landing/src/index.html` (`#repartidores`): cambiado a «Al terminar cada envío ves cuánto ganaste.» (sin otras menciones en `landing/`).

## 2026-12-28 — Integración, build, E2E local y capturas (`274eab2`)

- **Rol:** Developer (E2E + verificación de integración). **Agente:** `dev-e2e-f21`.
- **Comprobaciones sobre merge `274eab2` (`a5cfd30` + `93aacb5`):**
  - `npm run typecheck`: OK (exit 0).
  - `npm run lint`: OK (exit 0).
  - `npm run build`: OK (Next.js 16.4.6 Turbopack, exit 0).
  - `npx tsx tests/f06-outbox.test.ts`: OK (exit 0, pasos 1..7 + teardown completo).
  - `npx supabase db reset`: OK (aplica `0001..0043` + seed).
- **E2E F-21 (`tests/e2e/f21.spec.ts`, viewport `390×844`, cero errores de hidratación/consola/HTTP):**
  - Comando: `npx playwright test -c tests/e2e/playwright.config.ts tests/e2e/f21.spec.ts`
  - Resultado: **1 passed (34.7s)** — `AC-001`, `AC-003`, `AC-004`, `AC-005` y `AC-006` (local en `landing/src/index.html`).
  - Capturas guardadas:
    - [ac001-oferta-ciega-390.png](artifacts/ac001-oferta-ciega-390.png) — `AC-001` oferta a ciegas de envío con Plus (`390×844`): muestra «Tenés un envío para tomar», cuenta regresiva, «Aceptar» y «Pasar»; sin mapa, direcciones, distancias, monto, Plus ni paquete.
    - [ac003-envio-aceptado-390.png](artifacts/ac003-envio-aceptado-390.png) — `AC-003` envío aceptado (`390×844`): muestra mapa/ruta, Origen, Destino, Cliente y paquete; sin «Tu ganancia», Plus ni `$`.
    - [ac004-entregado-390.png](artifacts/ac004-entregado-390.png) — `AC-004` entrega con PIN (`390×844`): muestra «Sumaste $ 2.925 a tus ganancias» e «Incluye Plus +$ 800»; además se verificó aparición en `/motociclista/ganancias`.
    - [ac005-soltar-motivo-390.png](artifacts/ac005-soltar-motivo-390.png) — `AC-005` diálogo de soltar envío (`390×844`): muestra «Si soltás este envío, cuenta para una suspensión.», radios obligatorios, validación de «Otro» vacío y botón «Confirmar cancelación» deshabilitado; tras confirmar con motivo válido, el envío vuelve a `buscando`, no se re-ofrece al mismo motociclista y registra evento en `envio_eventos`.
- **E2E afectados (`tests/e2e/f03.spec.ts`, `f04.spec.ts`, `f05.spec.ts`, `f06.spec.ts`):**
  - Ajustes estrictamente necesarios por contrato F-21:
    - `tests/e2e/f03.spec.ts`: AC-005 actualizado a oferta a ciegas (sin Plus/distancias/paquete).
    - `tests/e2e/f04.spec.ts`: cierre Entregado actualizado a `/Sumaste\s+\$\s*[\d.,]+\s+a tus ganancias/`.
    - `tests/e2e/f05.spec.ts`: aviso de suspensión + selección obligatoria de motivo antes de confirmar cancelación.
  - Respaldo `generateLink` agregado en `fetchLatestOtpFromMailpit` de `f03`..`f06.spec.ts` (mismo patrón que `f20.spec.ts`) por el fallo local de Kong/Mailpit en Windows (`Your sign-in link` sin dígitos).
  - Comando: `npx supabase db reset && npx playwright test -c tests/e2e/playwright.config.ts tests/e2e/f03.spec.ts tests/e2e/f04.spec.ts tests/e2e/f05.spec.ts tests/e2e/f06.spec.ts`
  - Resultado:
    - `tests/e2e/f03.spec.ts`: **2 passed** (3.0s, 22.6s).
    - `tests/e2e/f04.spec.ts`: **1 passed** (1.1m).
    - `tests/e2e/f06.spec.ts` (reasignación push): **1 passed** (2.5s).
    - `tests/e2e/f05.spec.ts` y `tests/e2e/f06.spec.ts` (flujo completo con pago Particular): **2 failed** preexistentes ajenos a F-21 — ambos esperan `/pago/sandbox-local?envioId=...` y reciben `/cliente/envios/<id>` (flujo cambiado antes de F-21; `sandbox-local` ya no tiene redirect en `app/`/`modules/`).
- **Límites y pendientes (sin cambios en `specs/index.md`):**
  - `T-004`: CI `pr-checks` pendiente de push/PR.
  - `T-005`: migración `0043` en remoto, despliegue en Amplify, umbral de suspensión en `2` desde el panel y prueba en producción pendientes con `@hemcaceres`.
  - `AC-006`: captura de la landing publicada en `https://motoenvios.com.ar` pendiente de merge/publicación.
  - `T-006`: revisión independiente por otro agente pendiente.

## 2026-12-28 — Revisión independiente (`P-06`, alcance local)

- **Rol:** Verifier (revisión independiente). **Agente:** `verifier` (`gemini-4-neon-medium`).
- **Confirmación de independencia:** no implementé ningún cambio de `F-21` (los implementadores fueron `dev-be-f21` en `a5cfd30`, `dev-fe-f21` en `93aacb5` y `dev-e2e-f21` sobre merge `274eab2` / working tree). No modifiqué código de producto, tests ni `specs/index.md`.
- **Alcance revisado:** diff completo `6836b05..HEAD` (`a5cfd30`, `93aacb5`, `274eab2`) y working tree (`tests/e2e/f21.spec.ts`, `tests/e2e/f03..f06.spec.ts`, `specs/F-21/artifacts/*.png`, `specs/F-21/tasks.md`, `specs/F-21/evidence.md`) contrastado contra `specs/F-21/spec.md`, `docs/project.md` y `docs/decisions.md`.
- **Comprobaciones ejecutadas personalmente:**
  - `npx tsx tests/f21-ofertas-ciegas.test.ts` -> **OK** (exit 0; bloques 1..4: `AC-002`, `AC-003`, `AC-004`, `AC-005`).
  - `npm run test:rls` (`tests/rls.test.ts`) -> **OK** (exit 0; 14/14 bloques, incluyendo columna `ganancia_motociclista_centavos` revocada en `public.envios`).
  - `npx tsx tests/f05-rpc.test.ts` -> **OK** (exit 0; 6/6 bloques, incluyendo `cancelar_envio_motociclista` con motivo obligatorio y suspensión).
  - Auditoría estática de RPCs (`obtener_ofertas_cercanas`, `generar_ofertas`, `obtener_envio_activo_motociclista`, `cancelar_envio_motociclista`, `aceptar_envio`, `retirar_envio`, `obtener_comprobante_envio`, `obtener_ganancias_motociclista`, `verificarCierreEnvioMotociclistaAction`), permisos por columna, `modules/despacho/index.ts`, `integrations/webpush/types.ts`, `landing/src/index.html` y `.github/workflows/pr-checks.yml`.
- **Artefactos visuales inspeccionados directamente (`390×844`):**
  - [ac001-oferta-ciega-390.png](artifacts/ac001-oferta-ciega-390.png) (`AC-001`): OK — «NUEVA OFERTA», «Tenés un envío para tomar», cuenta regresiva `09:46`, texto de apoyo, «Aceptar» y «Pasar»; sin mapa, direcciones, distancias, monto, Plus ni paquete; sin solapamientos.
  - [ac003-envio-aceptado-390.png](artifacts/ac003-envio-aceptado-390.png) (`AC-003`): OK — mapa con ruta, «Aceptado», Origen, Destino, Cliente, Qué llevás, «Llamar al cliente», «Retiré el paquete», «Cancelar»; sin «Tu ganancia», Plus ni `$`.
  - [ac004-entregado-390.png](artifacts/ac004-entregado-390.png) (`AC-004`): OK — «Entregado», ilustración del coatí, «Entregado a las 12:37», dirección de destino, «Sumaste $ 2.925 a tus ganancias», «Incluye Plus +$ 800», «Listo».
  - [ac005-soltar-motivo-390.png](artifacts/ac005-soltar-motivo-390.png) (`AC-005`): OK — aviso exacto «Si soltás este envío, cuenta para una suspensión.», radios obligatorios (`Se rompió la moto`, `Accidente o problema de salud`, `Otro`), validación «Escribí el motivo antes de confirmar.» y «Confirmar cancelación» deshabilitado.
- **Salidas sólo leídas (no re-ejecutadas por el revisor):** `npm run typecheck`, `npm run lint`, `npm run build`, `npx tsx tests/f06-outbox.test.ts` y ejecución de Playwright (`tests/e2e/f21.spec.ts`, `f03..f06.spec.ts`) reportados por `dev-e2e-f21`.
- **Fuera de alcance / pendiente de comprobación posterior:** `T-004` (CI `pr-checks` en PR), `T-005` (migración `0043` en Supabase remoto, despliegue en Amplify, umbral de suspensión en `2` y prueba en producción) y `AC-006` publicada (captura de `https://motoenvios.com.ar` tras merge a `main`).
- **Hallazgos:**
  - **Bloqueantes:** ninguno.
  - **`REV-F21-01` (Menor — hardening API/Realtime `AC-003`):** en `supabase/migrations/0043_f21_ofertas_a_ciegas.sql`, se revocó `SELECT` de `ganancia_motociclista_centavos` en `public.envios` (y `recargo_centavos` ya estaba revocada en `0036`), pero la columna booleana `en_franja_critica` conserva `GRANT SELECT` para `authenticated`. Mientras el envío está `aceptado`/`retirado`, el motociclista asignado puede leer `en_franja_critica` por `SELECT` directo o en el payload de Realtime `postgres_changes` sobre `public.envios` (suscripto en `motociclista-home-client.tsx`), revelando si el viaje tiene Plus. Como `modules/envios/queries.ts:241` ya consulta `envios` con `createAdminClient()`, revocar `SELECT (en_franja_critica)` para `public, anon, authenticated` cierra ese borde sin impacto funcional.
  - **`REV-F21-02` (Menor — CI `AC-007`):** `tests/f21-ofertas-ciegas.test.ts` no fue agregado al workflow `.github/workflows/pr-checks.yml` (que sí ejecuta `tests/f02`..`f20-calificaciones.test.ts`). Conviene añadirlo antes de `T-004` para proteger `AC-002`/`AC-003`/`AC-005` en CI.
  - **`REV-F21-03` (Menor — E2E helper OTP):** el respaldo `admin.auth.admin.generateLink({ type: 'magiclink', email })` en `fetchLatestOtpFromMailpit` de `tests/e2e/f03.spec.ts`, `f04.spec.ts`, `f05.spec.ts` y `f06.spec.ts` (y `f21.spec.ts`) sólo se activa cuando el correo ya llegó a Mailpit sin dígitos OTP (mismo patrón que `f20.spec.ts`), por lo que no oculta fallos de entrega; aun así, al caer al respaldo deja de validar el cuerpo del email OTP en Mailpit. Aceptable para Windows/Mailpit local.
  - **`REV-F21-04` (Menor — precisión en evidencia `f05.spec.ts`/`f06.spec.ts`):** se confirma que el fallo de los 2 tests de flujo con pago Particular es ajeno a `F-21`, pero la explicación previa («`sandbox-local` ya no tiene redirect en `app/`/`modules/`») es inexacta: `integrations/mercadopago/stub.ts:30` y `app/(cliente)/cliente/cliente-pedido-flow.tsx:543-552` siguen redirigiendo a `/pago/sandbox-local?envioId=...`. El fallo local ocurrió porque `.env.local` no definía `APP_ENV=local`, haciendo que `npm run start` (`NODE_ENV=production`) activara el candado fail-closed contra `MP_MODE=stub` en `crearCobroPagoEnvioAction` y cayera al fallback `/cliente/envios/<id>`.
- **Dictamen:** **`APROBADA CON OBSERVACIONES (alcance local)`** (`AC-001`..`AC-005` y `AC-006` local verificados; `REV-F21-01`..`REV-F21-04` menores no bloqueantes; cierre definitivo a `Verificada` condicionado a `T-004`, `T-005` y `AC-006` publicada).

## 2026-12-28 — Remediación menor (`P-07`: `REV-F21-01`, `REV-F21-02`, `REV-F21-04`)

- **Rol:** Leader + Developer. **Agente:** `coordinator` (`gemini-helium-high`).
- **Cambios aplicados:**
  - `REV-F21-01` (`supabase/migrations/0043_f21_ofertas_a_ciegas.sql`, `tests/rls.test.ts`, `tests/f21-ofertas-ciegas.test.ts`): revocado `SELECT (en_franja_critica)` en `public.envios` para `public, anon, authenticated` (cierra la exposición de indicador de Plus por PostgREST y Realtime `postgres_changes` durante `aceptado`/`retirado`).
  - `REV-F21-02` (`.github/workflows/pr-checks.yml`): agregado paso `Suite Ofertas a ciegas F-21` (`npx tsx tests/f21-ofertas-ciegas.test.ts`) al job `integracion`.
  - `REV-F21-04`: se deja aclarado (sin borrar la entrada histórica anterior) que el fallo local de los 2 tests E2E de flujo Particular en `f05.spec.ts` y `f06.spec.ts` ocurrió porque `.env.local` no definía `APP_ENV=local` (activando el candado fail-closed bajo `npm run start` contra `MP_MODE=stub`), no por ausencia de redirect a `/pago/sandbox-local`.
- **Pendiente de re-confirmación:** `verifier` confirma el cierre de `REV-F21-01` y `REV-F21-02` tras la re-ejecución de `db reset`, `f21-ofertas-ciegas.test.ts` y `rls.test.ts`.

## 2026-12-28 — Revisión independiente (`P-06` Ronda 2, alcance local)

- **Rol:** Verifier (revisión independiente). **Agente:** `verifier` (`gemini-4-neon-medium`).
- **Confirmación de independencia:** no implementé ningún cambio de `F-21` ni de su remediación `P-07`. No modifiqué código de producto, tests ni `specs/index.md`.
- **Diff revisado:** working tree sobre `supabase/migrations/0043_f21_ofertas_a_ciegas.sql`, `tests/rls.test.ts`, `tests/f21-ofertas-ciegas.test.ts`, `.github/workflows/pr-checks.yml` y `specs/F-21/evidence.md`.
- **Comprobaciones ejecutadas personalmente:**
  - `npx tsx tests/f21-ofertas-ciegas.test.ts` -> **OK** (exit 0; verifica rechazo de `SELECT` directo de `en_franja_critica` y `ganancia_motociclista_centavos` para `moto1`/`anon` y durante `aceptado`).
  - `npm run test:rls` (`tests/rls.test.ts`) -> **OK** (exit 0; 14/14 bloques, confirmando `en_franja_critica` y `ganancia_motociclista_centavos` sin `SELECT` para `authenticated`).
- **Cierre de hallazgos:**
  - `REV-F21-01`: **Cerrado** (revocado `SELECT (en_franja_critica)` en `public.envios` y cubierto por `f21-ofertas-ciegas.test.ts` y `rls.test.ts`).
  - `REV-F21-02`: **Cerrado** (`npx tsx tests/f21-ofertas-ciegas.test.ts` agregado al job `integracion` en `.github/workflows/pr-checks.yml`).
  - `REV-F21-04`: **Cerrado** (aclaración documental sobre `APP_ENV=local` / fail-closed registrada en `specs/F-21/evidence.md` sin alterar historia).
  - `REV-F21-03`: **Aceptada como nota menor de entorno local** (respaldo `generateLink` en `tests/e2e/f03..f06.spec.ts` y `f21.spec.ts` cuando Mailpit local en Windows entrega correo sin dígitos OTP).
- **Dictamen vigente:** **`APROBADA (alcance local)`** (sin hallazgos bloqueantes; `REV-F21-01`, `REV-F21-02` y `REV-F21-04` cerrados; cierre definitivo a `Verificada` condicionado a `T-004` CI `pr-checks`, `T-005` despliegue/umbral 2/prueba en producción y `AC-006` captura de landing publicada).

## 2026-12-28 — Revisión PR #116 y remediación (`REV-F21-R01`, `REV-F21-R02`)

- **Revisión externa (`@hemcaceres`, PR #116 @ `4c4feb5`):** **`Aprobado con observaciones`** (sin bloqueantes), CI `pr-checks` en verde ([run 52336541286](https://github.com/hemcaceres/MVPMOTO/actions/runs/52336541286)).
- **Correcciones aplicadas (`P-07`, agente de Fernando):**
  - `REV-F21-R01` (Menor): validación de largo máximo del motivo (`length(v_motivo) <= 220`, contando prefijo `Otro: `) en `supabase/migrations/0043_f21_ofertas_a_ciegas.sql` (`MOTIVO_DEMASIADO_LARGO`), `modules/pagos/actions.ts`, `modules/pagos/errors.ts` y caso de prueba en `tests/f21-ofertas-ciegas.test.ts`.
  - `REV-F21-R02` (Menor, despliegue): documentado en `T-005` (`specs/F-21/tasks.md`) el orden obligatorio en producción — última migración aplicada `0041`, aplicar `0042` (`F-20`) y luego `0043` (`F-21`) en la misma ventana que el despliegue de Amplify. Con código nuevo y DB vieja la API sigue filtrando datos; con DB nueva y código viejo la hoja de Oferta queda con campos vacíos.
  - `REV-F21-R03` (Sugerencia post-despliegue): fuera de este PR; se sugiere medir tasa de soltadas por motociclista y tiempo hasta aceptar usando `envio_eventos` después de desplegar.
