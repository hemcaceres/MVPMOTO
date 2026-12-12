# F-11 — tareas

Descomposición de la [spec](spec.md). El estado global y la siguiente acción se consultan en el [catálogo](../index.md). Ninguna tarea empieza antes de la aprobación del contrato.

| ID | Resultado de la tarea | Aceptación | Comprobación y evidencia | Estado |
|---|---|---|---|---|
| T-001 | Verificación técnica en Amplify: una segunda app de Amplify construye y sirve una página estática mínima desde la carpeta de la landing del mismo repositorio, sin alterar el build de la app existente. Si exige cambiar `amplify.yml`, se documenta el cambio y se comprueba que la app sigue construyendo. Si no es viable, se detiene `F-11` y se reabre `DEC-19`. | AC-005 (riesgo) | Log de ambos builds citado sin secretos y URL `*.amplifyapp.com` de la página mínima, en `evidence.md`. | Pendiente |
| T-002 | Estructura de la landing: página única con las secciones y el orden del contrato, tokens de `DESIGN.md`, modo oscuro, logo del coatí y URL de la app configurable en un solo lugar. | AC-001, AC-002 | Capturas `ac001-movil.png` y `ac001-escritorio.png`; prueba automática de orden de secciones y de destino de todos los enlaces a la app. | Pendiente |
| T-003 | Textos finales a partir del borrador, con el nombre MotoEnvios, la leyenda «Versión de prueba» y el contacto resuelto. | AC-001 | Revisión de `@hemcaceres` sobre una captura o la URL de revisión, registrada en `evidence.md`. | Pendiente |
| T-004 | SEO básico: `title`, `description`, `canonical`, Open Graph con imagen 1200×630, JSON-LD `Organization`, `robots.txt`, `sitemap.xml`, favicon e ícono táctil. | AC-003 | Script de validación de etiquetas sobre el HTML construido; validación del JSON-LD; captura `ac003-whatsapp.png`. | Pendiente |
| T-005 | Rendimiento y accesibilidad: peso ≤ 300 KB, sin fuentes descargadas, contraste AA, foco visible y orden de teclado. | AC-004 | Informe de Lighthouse móvil en `artifacts/`, peso transferido observado, captura `ac004-oscuro.png` y nota del recorrido con teclado. | Pendiente |
| T-006 | Despliegue de revisión en la URL `*.amplifyapp.com` de la app «landing», disparado a mano por `@hemcaceres`, con CTA apuntando a la URL vigente de la app. | AC-001..AC-005 | Sha desplegado, capturas sobre ese despliegue y recorrido real `ac002-*.png` hasta «Elegir rol» (email enmascarado). | Pendiente |
| T-007 | Dominio: con la zona DNS de `F-10` lista, conectar `motoenvios.com.ar` y `www` a la app «landing», redirección `www` → raíz y CTA apuntando a `https://app.motoenvios.com.ar`. | AC-002, AC-006 | `curl -I` de `http://`, `https://www.` y `https://` raíz; captura `ac006-dominio.png`; repetición de `ac002` con el dominio final. | Pendiente (depende de `F-10`) |
| T-008 | Guía en `docs/despliegue.md`: construir y ver la landing localmente, desplegarla en Amplify, cambiar la URL de la app y cargar los registros de la raíz y `www`. | AC-005, AC-006 | Revisión de la guía por el revisor independiente en `P-06`. | Pendiente |
| T-009 | Revisión independiente `P-06` por otro agente que no haya implementado los cambios, sobre contrato, diff, pruebas, capturas y guía; correcciones `P-07` y confirmación del resultado vigente. | AC-001..AC-006 | Dictamen y hallazgos en `evidence.md` y en el PR. | Pendiente |

Dependencias: T-001 condiciona T-006 y T-007. T-002 condiciona T-003..T-005. `F-10` condiciona T-007.
