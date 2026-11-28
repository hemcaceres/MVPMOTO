# motoMandado

Envíos en moto de un punto A a un punto B en Puerto Iguazú, Misiones. Es un marketplace híbrido: los comercios aportan el volumen base y los particulares la demanda extra, con motociclistas independientes y comisión por envío.

Proyecto personal de Eric, para construir con Claude Code. Esta carpeta tiene toda la planificación, lista para empezar a desarrollar.

## Documentos (leer en este orden)

| # | Documento | Qué es |
|---|---|---|
| 1 | [Idea forjada](docs/01-idea-forjada/forged-idea.md) · [reporte](docs/01-idea-forjada/forge-report.html) | La idea después de ponerla a prueba: decisiones, lo descartado y los supuestos críticos |
| 2 | [Brief](docs/02-brief/brief.md) · [addendum](docs/02-brief/addendum.md) | Resumen del producto: problema, solución, a quién sirve, alcance |
| 3 | [PRD](docs/03-prd/prd.md) · [addendum](docs/03-prd/addendum.md) | Requisitos: glosario, estados del Envío, FR-1 a FR-18, métricas |
| 4 | [Arquitectura](docs/04-arquitectura/ARCHITECTURE-SPINE.md) | Reglas que el código debe respetar (AD-1 a AD-11), stack y estructura |
| 5 | [UX: diseño](docs/05-ux/DESIGN.md) · [UX: experiencia](docs/05-ux/EXPERIENCE.md) · [maquetas](docs/05-ux/mockups/index.html) | Cómo se ve y cómo funciona |

**Si hay conflicto:** el PRD manda en qué hacer, la arquitectura en cómo construirlo, y DESIGN.md y EXPERIENCE.md mandan sobre las maquetas.

## Stack (plan gratuito para el prototipo)

- Next.js 16 + TypeScript (starter `create-next-app -e with-supabase`) como PWA.
- Supabase Free: Postgres + PostGIS, Auth por email, Realtime, Storage, pg_cron y pg_net.
- Mercado Pago Checkout Pro en modo de prueba.
- Leaflet + OpenStreetMap para el mapa y OpenRouteService para rutas y direcciones.
- Web Push y hosting en Vercel Hobby, que solo admite uso no comercial.

## Cómo empezar a desarrollar

1. Abrir esta carpeta con Claude Code.
2. Dividir el trabajo en épicas e historias a partir de `docs/03-prd/prd.md` y `docs/04-arquitectura/ARCHITECTURE-SPINE.md`. Con BMad es `bmad-create-epics-and-stories`.
3. Primer bloque recomendado: crear el proyecto con el starter, el esquema de base de datos con sus migraciones y el login. El primer día, comprobar que PostGIS, pg_cron y pg_net funcionan en Supabase Free.

## Pendiente antes de operar con envíos reales

- Validar los supuestos de negocio hablando con 10 comercios y 5 motociclistas de Iguazú. Están en el PRD, §8.
- Consulta legal sobre los motociclistas: monotributo, seguro y responsabilidad de la plataforma.
- Pasar a un hosting de uso comercial y resolver cómo se cobra de verdad.

## Archivos auxiliares

- `.memlog.md`, en cada carpeta: registro de las decisiones de cada etapa. Las herramientas BMad lo usan para retomar el trabajo.
- `reviews/`, `review-*.md` y `reconcile-*.md`: las revisiones de calidad que se hicieron sobre cada documento.
