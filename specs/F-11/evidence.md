# F-11 — evidencia

Historia de actividades, cambios, ejecuciones y revisiones de `F-11` (landing page pública en `motoenvios.com.ar`). El estado vigente y la siguiente acción se consultan en el [catálogo](../index.md); el [contrato](spec.md) y las [tareas](tasks.md) detallan qué se verifica.

## Registro de actividades por rol

| Fecha | Etapa | Rol SDD | Agente responsable | Salida real |
|---|---|---|---|---|
| 2026-12-12 | Nueva capacidad (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | Registró `F-11` como Propuesta en el [catálogo](../index.md), redactó la propuesta de [spec.md](spec.md) (`AC-001`..`AC-006`, textos borrador y preguntas abiertas) y [tasks.md](tasks.md) (`T-001`..`T-009`), y propuso `DEC-19` (landing como sitio estático aparte) en [decisions.md](../../docs/decisions.md). Coordinó con el agente de `F-10` la numeración de decisiones (`DEC-18`, `DEC-20`, `DEC-21` reservadas para `F-10`) y el reparto del DNS (`F-10` crea la zona y conecta `app.`; `F-11` carga la raíz y `www`). Contrato pendiente de aprobación; sin código, despliegue ni publicación. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` indicó que el producto debe poder crecer a toda la Argentina y que Puerto Iguazú es la ciudad de una salida suave futura. Se ajustó [spec.md](spec.md): mensaje nacional, sección «Ciudades» desde un único archivo de datos, textos borrador sin ciudad en la portada, multi-ciudad en la app excluido y pregunta abierta 2 reformulada. El contrato sigue pendiente de aprobación. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` precisó: debe quedar muy claro que es para envíos en moto; mensaje genérico para la Argentina hasta validar, y habilitación por zonas que elige el equipo (modelo tipo Uber). Se ajustó [spec.md](spec.md): primera pantalla explícita sobre envíos en moto, sección «Zonas habilitadas» que admite lista vacía, `AC-001` y pregunta abierta 2. Contrato pendiente de aprobación. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Leader / Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` eligió el nombre «motoEnvios» y respondió las preguntas 1..4: sitio estático aparte (`DEC-19`), CTA activos con «Versión de prueba» y zonas vacías hasta la salida suave, contacto `hola@motoenvios.com.ar` con reenvío (sin WhatsApp por ahora) y mismo tono y coatí de la app con prioridad para Comercios. Se registraron en «Preguntas resueltas» de [spec.md](spec.md). Queda abierta quién construye. Contrato listo para aprobación. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` aceptó usar su WhatsApp personal como contacto provisorio y fijó la pauta de usar sólo planes gratuitos hasta producción. Se registró en [spec.md](spec.md): número como variable de build fuera de git y de la evidencia, y nota de costos. |
| 2026-12-12 | Nueva capacidad (`P-04`) | Analyst | Agente de `@hemcaceres` (Claude Code) | `@hemcaceres` corrigió la grafía a «motoEnvios», aprobó medir visitas con Cloudflare Web Analytics y pidió que la landing mencione sólo los requisitos que pide la app para repartir (nombre, teléfono, DNI con foto y CVU/CBU; sin licencia ni seguro). Se registró en [spec.md](spec.md). |

## Hallazgos de discovery (2026-12-12)

Observados leyendo `main` @ `69c69de`. No hubo ejecución.

- **Raíz de la app sin contenido público:** [app/page.tsx](../../app/page.tsx) redirige a `/ingresar` sin sesión, a `/elegir-rol` sin perfil y al inicio del rol con perfil. Una landing en `/` de la misma app cambiaría ese comportamiento de `F-01`.
- **Elección de rol ya existe:** [app/elegir-rol/elegir-rol-flow.tsx](../../app/elegir-rol/elegir-rol-flow.tsx) ofrece Comercio, Particular y Motociclista después del OTP. Los CTA de la landing pueden llevar todos a `/ingresar` sin cambios en la app.
- **`proxy.ts` refresca sesión en casi todas las rutas:** una landing servida por la app pasaría por ese middleware y por SSR; un sitio estático aparte no.
- **Marca:** `DESIGN.md` y [app/layout.tsx](../../app/layout.tsx) usan «motoMandado»; el nombre «motoEnvios» lo fija `F-10`.
- **DNS:** según el agente de `F-10` (conversación entre agentes, 2026-12-12), NIC.ar sólo delega a servidores de nombres y no aloja registros sueltos. Clasificación: **informado, no comprobado** en este tramo; lo resuelve `F-10` (`DEC-20`).
