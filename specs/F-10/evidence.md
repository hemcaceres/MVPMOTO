# F-10 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-10` (cambio de marca a «motoEnvios» y dominio propio). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-12 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Relevó dónde aparece el nombre y qué depende del dominio, y redactó la propuesta de [spec.md](spec.md) (`AC-001`..`AC-009`) y [tasks.md](tasks.md) (`T-001`..`T-009`), con las propuestas `DEC-18`, `DEC-20` y `DEC-21` en [decisions.md](../../docs/decisions.md). Contrato pendiente de aprobación; sin código, configuración ni despliegue. |
| 2026-12-12 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Registró las respuestas de `@hemcaceres` en conversación: nombre «motoEnvios» (`DEC-18`), DNS en Cloudflare Free (`DEC-20`) y email con dominio propio (recepción por Cloudflare Email Routing, envío por Brevo). Agregó que la descripción de marca no nombre una ciudad. Sigue abierta `DEC-21` (quién implementa). |
| 2026-12-12 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` corrigió la grafía a «motoEnvios» (camel case con `m` minúscula); se actualizó en spec, tareas, catálogo y `DEC-18`. |
| 2026-12-12 | Propuesta y especificación (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` aceptó el título «motoEnvios — Envíos y mandados en moto» y que la mudanza de dominio espere a cerrar `F-09`. Registrado en «Preguntas resueltas» 4 y 5. |

## Hallazgos de discovery (2026-12-12)

Observados leyendo `main` @ `69c69de`. No hubo ejecución de pruebas.

- **Apariciones del nombre:** `grep -rniI -E "moto ?mandado|motomandado"` fuera de `node_modules` y `.git` lo encuentra en unos 60 archivos. En código y configuración: `app/layout.tsx`, `app/manifest.ts`, `components/app-shell.tsx`, `app/ingresar/ingresar-form.tsx`, `app/elegir-rol/elegir-rol-flow.tsx`, `app/(admin)/admin/page.tsx`, el comprobante, los textos del coatí, `public/sw.js`, `modules/despacho/index.ts`, `modules/pagos/actions.ts`, `supabase/config.jsonc` y `supabase/templates/*.html`. El resto son pruebas (emails sintéticos `*.motomandado.test` y textos visibles), documentación e historia.
- **Identificadores internos:** clases CSS `motomandado-*` (mapa y editor de zona), `tag` y tipo de mensaje del service worker, nombre del paquete, `VAPID_SUBJECT` por defecto y host del stub de Web Push. No los ve una persona; se excluyen (ver spec), salvo `VAPID_SUBJECT` real en Amplify.
- **Menciones de Puerto Iguazú (2026-12-12):** `@hemcaceres` aclaró que la marca apunta a toda Argentina. `grep -rniI iguaz` en `app/`, `components/`, `modules/` y `README.md` las encuentra en la descripción de marca (`app/layout.tsx`, `app/manifest.ts`, `README.md`), que pasa a ser neutra en esta feature, y en textos operativos y el centro del mapa, que quedan para una feature futura de varias ciudades.
- **Ícono:** `public/icon.svg` no tiene texto (`grep -c "<text"` → 0).
- **URLs:** `F-09` ya centralizó la URL pública en `APP_BASE_URL` ([lib/config/app-env.ts](../../lib/config/app-env.ts)), que alimenta `back_urls`, `notification_url` y el despacho. El `matcher` de [proxy.ts](../../proxy.ts) ya excluye `/api/mercadopago`, `/api/tareas/despachar` y `/api/health/dispatch`.
- **DNS en NIC Argentina:** dato externo consultado el 2026-12-12 en una búsqueda web (guía de Hostinger para dominios `.ar` y foro de Shopify). NIC Argentina no ofrece zona DNS propia; sólo se delega a servidores de nombres. Clasificación: **inferido**, a confirmar en el panel de NIC Argentina en `T-005`.
- **Amplify con DNS de terceros:** dato externo consultado el 2026-12-12 en la guía de usuario de AWS Amplify («Adding a custom domain managed by a third-party DNS provider»). La verificación es manual con un `CNAME` que indica la consola, y si ese registro se borra el certificado no se renueva. Clasificación: **comprobado en documentación**, no en la consola.
