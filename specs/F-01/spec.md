# F-01 — Base PWA, esquema núcleo, autenticación OTP y registro de cuentas

## Origen y necesidad

- **Antecedentes:** [docs/README.md](../../docs/README.md), `FR-1`, `FR-2`, §7 de [prd.md](../../docs/03-prd/prd.md), AD-8 y AD-10 de [ARCHITECTURE-SPINE.md](../../docs/04-arquitectura/ARCHITECTURE-SPINE.md), [DESIGN.md](../../docs/05-ux/DESIGN.md) y [EXPERIENCE.md](../../docs/05-ux/EXPERIENCE.md).
- **Actores y necesidad:** Un Comercio, Particular o Motociclista necesita ingresar de forma simple desde su celular Android y completar su alta con los datos exigidos para operar, manteniendo aislados los datos sensibles (DNI, foto de DNI y CVU/CBU) y validando en entorno local con Docker la infraestructura de base de datos requerida por el resto del sistema.

## Alcance y exclusiones

- **Incluye:**
  1. Inicialización del proyecto Next.js 16 (App Router, TypeScript, Tailwind + shadcn/ui), tokens visuales de `DESIGN.md`, `manifest.ts` PWA, `proxy.ts` de sesión Supabase, wrapper `Result` y textos en español rioplatense.
  2. Migraciones SQL iniciales: extensiones (`postgis`, `pg_cron`, `pg_net`, `btree_gist` en esquema `extensions`), enums (`rol_usuario`, `estado_envio`), tabla `config` (singleton con valores semilla editables por Admin y polígono inicial de Puerto Iguazú), `perfiles`, `comercios`, `motociclistas`, `motociclistas_privado`, `ubicaciones`, bucket privado `dni-documentos`, políticas RLS estrictas y RPCs de registro (`registrar_comercio`, `registrar_particular`, `registrar_motociclista`), más `supabase/seed.sql` que incluye al primer Administrador y usuarios ficticios de prueba.
  3. Pruebas en entorno local con Docker (`npx supabase start` + Mailpit + Next.js) verificando `postgis`, `pg_cron` y `pg_net`.
  4. Acceso por email OTP (sin limitar artificialmente en UI la cantidad de dígitos del código) y flujo de primer ingreso "Elegir rol" ("Tengo un comercio", "Quiero mandar algo", "Quiero repartir").
  5. Formularios de alta de Comercio (nombre, dirección, CUIT, condición IVA), Particular (nombre, teléfono/contacto) y Motociclista (nombre, teléfono, número DNI, foto DNI en bucket privado, CVU/CBU + regla de elegibilidad de datos completos).
  6. Shells iniciales por rol con navegación de pestañas (`EXPERIENCE.md`), estado vacío de primer uso, pantalla Cuenta con datos propios y cierre de sesión.
- **Excluye:**
  - Creación/cotización de Envíos, mapa Leaflet/OSM de pedidos e integración OpenRouteService (`F-02`).
  - Disponibilidad/Ofertas/Realtime (`F-03`), seguimiento/PIN (`F-04`), Mercado Pago (`F-05`), Web Push (`F-06`), liquidación/historial (`F-07`) y panel Admin completo (`F-08`).
  - Vinculación de nube remota (Supabase Free, SMTP Resend/Brevo, Vercel Hobby) y preparación de despliegue (`F-09`).
  - Registro por teléfono/SMS (diferido según `DEC-03`) y verificación automática de identidad (KYC).

## Comportamiento y aceptación

- **AC-001:** El proyecto compila y arranca localmente con Docker (`npx supabase start`); las migraciones iniciales y `seed.sql` (incluyendo primer Admin y datos ficticios) se aplican limpiamente, `config` contiene sus valores semilla, y la prueba de humo local verifica `postgis` (`ST_Covers`), `pg_cron` y `pg_net` (golpeando `/api/health/dispatch` con secreto compartido).
- **Comprobación prevista de AC-001:** Ejecutar `npm run build`, `npx supabase start` + `npx supabase db reset`, consultas SQL de verificación de extensiones, `ST_Covers` dentro/fuera de Puerto Iguazú y disparo `pg_cron` → `pg_net` → `/api/health/dispatch`. Registrar comandos, exit codes y salida en `specs/F-01/evidence.md`.

- **AC-002:** Un usuario sin perfil en `perfiles` ingresa su email, recibe el código OTP en Mailpit local (Docker), lo introduce en un campo que no restringe artificialmente a 6 dígitos y accede a la pantalla "Elegir rol" con las tres opciones en español rioplatense. Ante código inválido o vencido, muestra mensaje claro sin códigos técnicos.
- **Comprobación prevista de AC-002:** Prueba funcional E2E contra Mailpit local + captura móvil (390×844) en `specs/F-01/artifacts/AC-002-elegir-rol-mobile.png`.

- **AC-003:** Desde "Elegir rol", un usuario elige "Tengo un comercio", completa nombre, dirección, CUIT y condición frente al IVA y confirma. Se crean `perfiles` (`rol = 'comercio'`) y `comercios`, redirige al Inicio de Cliente con pestañas `Inicio · Mis envíos · Gasto · Cuenta`, y sus datos persisten tras recargar. Campos faltantes o inválidos muestran error claro sin guardar.
- **Comprobación prevista de AC-003:** Prueba funcional E2E + consulta a DB + captura móvil `specs/F-01/artifacts/AC-003-alta-comercio-mobile.png`.

- **AC-004:** Desde "Elegir rol", un usuario elige "Quiero mandar algo", completa nombre y contacto y confirma. Se crea `perfiles` (`rol = 'particular'`), redirige al Inicio de Cliente con pestañas `Inicio · Mis envíos · Cuenta` (sin pestaña `Gasto`) y los datos persisten tras recargar.
- **Comprobación prevista de AC-004:** Prueba funcional E2E + captura móvil `specs/F-01/artifacts/AC-004-alta-particular-mobile.png`.

- **AC-005:** Desde "Elegir rol", un usuario elige "Quiero repartir", completa nombre, teléfono, número de DNI, foto de DNI y CVU/CBU y confirma. Se crean `perfiles` (`rol = 'motociclista'`), `motociclistas` y `motociclistas_privado`, la foto sintética de prueba queda en el bucket privado `dni-documentos`, y redirige a `Inicio · Ganancias · Cuenta`. Sin DNI o CVU/CBU completos no se habilita el alta ni queda elegible.
- **Comprobación prevista de AC-005:** Prueba funcional E2E (con imagen sintética y DNI/CVU ficticios `00000000` / `0000000000000000000000`) + verificación en Storage privado + captura móvil `specs/F-01/artifacts/AC-005-alta-motociclista-mobile.png`.

- **AC-006:** Aislamiento RLS y seguridad de roles: con usuarios de prueba Comercio A, Particular B, Motociclista C y Admin D (seeded), ni A ni B ni anónimo pueden leer `motociclistas_privado` ni objetos de `dni-documentos` de C; C no puede leer privados de otro motociclista ni leer directamente objetos ajenos; ningún usuario no-admin puede alterar `perfiles.rol` a `'admin'` ni registrarse directamente como `'admin'`.
- **Comprobación prevista de AC-006:** Suite automatizada de integración RLS/Storage ejecutada con JWT reales por rol contra Supabase local (Docker), registrando cada aserción en `specs/F-01/evidence.md`.

- **AC-007:** Cierre de sesión y base visual/accesibilidad (`DESIGN.md` / `EXPERIENCE.md`): desde Cuenta el usuario cierra sesión y vuelve a Ingresar; botones principales ≥ 48 px (≥ 56 px en Motociclista), vistas móviles centradas en máx. 480 px en escritorio, paleta/tokens y textos en español rioplatense con voseo sin códigos técnicos expuestos.
- **Comprobación prevista de AC-007:** Inspección real en navegador en móvil (390×844) y desktop (1280×800), verificación de dimensiones/estado y capturas en `specs/F-01/artifacts/`.

## Diseño y dependencias

- **Decisiones resueltas para F-01:** `DEC-01` (colaborativa), `DEC-02` (stack + local Docker, despliegue en `F-09`), `DEC-03` (solo email OTP), `DEC-07` (aislamiento datos sensibles), `DEC-08` (semilla `config`) y `DEC-11` (primer Admin por `seed.sql` + invariantes técnicos).
- **Estructura técnica:** `app/(cliente)`, `app/(motociclista)`, `app/(admin)`, `app/api/health/dispatch`, `modules/cuentas`, `lib/{supabase,result,format,database.types.ts}`, `supabase/migrations/0001..0003.sql`, `supabase/seed.sql` (solo datos ficticios de prueba + primer Admin).
- **Seguridad:** Ningún secreto en cliente (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` únicamente); secretos de `pg_net` en Vault o tabla privada sin exposición RLS.

## Aprobación del contrato

- **Estado:** Aprobada.
- **Quién decide:** Usuario.
- **Fecha y referencia:** 2026-11-28 — mensaje de aprobación explícita en conversación ("5. Apruebo el contrato", junto con las respuestas 1–4 para modalidad colaborativa, pruebas locales con Docker, primer Admin en seed y feature `F-09` de preparación de despliegue).

El estado de implementación se consulta en el [catálogo](../index.md); el detalle en [tareas](tasks.md) y las comprobaciones en `evidence.md`.
