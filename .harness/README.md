# Flujo reusable SDD liviano

Guía de la distribución **1.2.0 — 2026-11-07**. Incorpora lo observado en los pilotos: control de entrada, aceptación de comportamiento, evidencia visual, revisión independiente y contraste de datos externos. [Versión de este árbol](../VERSION)

Propósito: pasar de necesidades a un incremento aprobado, implementado, comprobado y retomable. Las reglas y decisiones específicas del producto viven en `docs/` y `specs/`.

Los [prompts por etapa](prompts.md) ayudan a pedir discovery, preparación, implementación, correcciones, revisión y entrega. Son ejemplos de uso opcional: consultá sólo el pertinente, sin añadir una etapa ni cargar el documento completo por rutina.

La [guía de coordinación](collaboration.md) explica la modalidad acordada y las reservas en un catálogo compartido, con sus límites. No requiere herramientas específicas para el uso cotidiano.

## Empezar desde un PRD

1. Si todavía no tenés un repositorio de producto, usá el repositorio del harness como template desde la rama predeterminada `main`, sin seleccionar **Include all branches**, o copiá el árbol limpio de `main` en una carpeta nueva. No copies el `.git` de otro proyecto. Las versiones publicadas antes de la separación pueden contener seguimiento interno; no las tomes como distribución limpia.
2. Guardá el PRD recibido en `docs/prd.md`, o enlazá su ubicación desde `docs/project.md`. Conservá su procedencia y distinguí sus hipótesis de decisiones aprobadas.
3. Abrí la carpeta con tu agente y dale la consigna de abajo. El agente completa contexto, decisiones y catálogo; sólo prepara los tres documentos de la próxima feature cuando haya alcance suficiente.
4. Acordá el MVP, resolvé las decisiones necesarias y aprobá la spec concreta antes de implementar. La distribución de `main` comienza con el catálogo vacío y sin features ni permisos del desarrollo del harness. Ese desarrollo se conserva en `harness-dev`; copiar todas las ramas también lo incluiría.

> Leé AGENTS.md y actuá como Leader. Partí del PRD y hacé discovery para proponer el MVP, sus exclusiones y un catálogo de incrementos de producto. Preguntá sólo lo que afecte al próximo alcance. Prepará la próxima spec y sus tareas, y presentá el contrato para aprobación antes de modificar código de producto. Dejá comandos reales de ejecución y prueba, evidencia de lo comprobado y continuidad desde los archivos.

Para features posteriores, registrá primero Propuesta y aplicá el mismo discovery y aprobación del contrato. Prepará cómo observar cada criterio antes del código. Antes de cerrar, convocá otro agente como Verifier y entregá enlaces a las comprobaciones y capturas reales. Los errores reportados y corregidos quedan en evidencia, con reproducción y comprobación posterior.

### Una entrada SDD para distintas herramientas

La [skill canónica sdd](../.agents/skills/sdd/SKILL.md) elige la etapa desde tu pedido y el catálogo, y lee sólo el prompt pertinente del proyecto. No contiene datos de un producto anterior ni un PRD predefinido. Los contratos y permisos pertenecen al proyecto actual, aunque la skill esté instalada en otro lugar. Sin harness o con varios proyectos posibles, pide la ubicación antes de escribir.

| Herramienta | Entrada | Uso |
|---|---|---|
| Codex | `.agents/skills/sdd/`, con metadatos `agents/openai.yaml` | Mencionar `$sdd` y agregar el pedido. |
| Gemini CLI | La misma `.agents/skills/sdd/` | Comprobar con `/skills list`; pedir que use `sdd` con tu necesidad. La activación puede requerir consentimiento de Gemini. |
| Gemini en Antigravity IDE | La misma `.agents/skills/sdd/` | Abrir la raíz del proyecto, iniciar una conversación y pedir que use `sdd`. Revisar skills en Customizations del panel del agente. |
| Claude Code | [Adaptador mínimo](../.claude/skills/sdd/SKILL.md) en `.claude/skills/sdd/` | Invocar `/sdd` y agregar el pedido. El adaptador lee el flujo común. |
| Otra herramienta con lectura de archivos | [AGENTS.md](../AGENTS.md) y entrada canónica | Pedir explícitamente que lea y aplique la skill. |

La estructura y ubicación siguen la documentación de [OpenAI](https://learn.chatgpt.com/docs/build-skills), [Gemini CLI](https://geminicli.com/docs/cli/skills/) y [Claude Code](https://code.claude.com/docs/en/skills), sobre el estándar [Agent Skills](https://agentskills.io/specification). La compatibilidad declarada por esos productos no sustituye una prueba de esta integración; los resultados históricos se conservan en la rama de desarrollo del template y no constituyen comprobaciones del producto nuevo. La selección por intención depende del agente.

Antigravity IDE comparte la ubicación de workspace según [su documentación oficial](https://antigravity.google/docs/skills?app=antigravity-ide); su prueba es distinta de Gemini CLI. Cada producto registra sus propias validaciones nativas cuando disponga de las herramientas. No hereda pendientes, resultados ni requisitos de suscripción del desarrollo de esta plantilla.

Invocar sólo `sdd` muestra estado y próxima acción recomendada, sin escribir. Con un pedido, por ejemplo «Quiero agregar favoritos», prepara propuesta/contrato antes del código; «Retomá lo pendiente» reconstruye el próximo paso autorizado. Estos ejemplos no agregan capacidades ni permisos al producto. También podés usar: `Leé .agents/skills/sdd/SKILL.md y aplicala a [mi pedido]`. Esa lectura explícita permite usar el flujo, pero no demuestra descubrimiento nativo.

Abrí la raíz del proyecto en tu herramienta. Si no aparece la skill, refrescá sus skills o reiniciá la sesión según su documentación. Conservá `CLAUDE.md` y `GEMINI.md` como entradas a AGENTS.md; no copies el workflow en esos archivos. Al integrar en un producto existente, incorporá también `.agents/skills/sdd/` y, para Claude Code, `.claude/skills/sdd/` mediante diff. Este template no instala ni actualiza skills globales automáticamente.

### Repetir comprobaciones de la entrada

La skill sólo necesita un agente con acceso a los archivos del proyecto. Para preparar evaluaciones comunes se requiere Python 3, sin paquetes externos. Desde la raíz:

```text
python -B -X utf8 .harness/tests/prepare_sdd_cases.py
python -B -X utf8 .harness/tests/test_sdd_cases.py
```

El preparador genera `.harness-test-sdd/cases.json`, solicitudes y proyectos sintéticos; rechaza sobrescribir una evaluación existente. Para repetir, usá una copia nueva o elegí otro directorio con `--output .harness-test-sdd-otra`. El test comprueba aislamiento y preservación del preparador, no decisiones del agente. Los contratos simulados sólo autorizan sus fixtures.

La [comprobación estructural](tests/validate_structure.py) requiere Python 3 y PyYAML 6.0.3 sólo para validar YAML. La skill y el preparador no necesitan ese paquete. Instalación aislada y ejecución desde la raíz (PowerShell):

```powershell
python -B -m pip install --target .harness-test-sdd-deps PyYAML==6.0.3 --disable-pip-version-check
$env:PYTHONPATH = (Resolve-Path .harness-test-sdd-deps).Path
python -B -X utf8 .harness/tests/validate_structure.py
```

Estas comprobaciones técnicas no demuestran decisiones del agente ni activación nativa.

Abrí cada caso como workspace aislado con la herramienta evaluada y ejecutá su solicitud, conservando entrada, respuesta, cambios, comandos y resultados. Para el caso de skill externa, usá el archivo `external-skill/sdd/SKILL.md` indicado por cases.json y el proyecto del caso; para ausencia/ambigüedad, no elijas otro objetivo silenciosamente. Se recomienda un evaluador distinto del autor. Guardá informes en la evidencia de la feature con herramienta y método; los snapshots evaluados no son nuevas fuentes de instrucciones.

Comprobá aparte descubrimiento y activación nativos de cada herramienta disponible: `$sdd` en Codex, `/skills list` y activación en Gemini CLI, `/sdd` en Claude Code. Ante UI, guardá capturas reales del selector y respuesta con estado/viewport; una interacción requiere secuencia y observaciones. Si falta una herramienta o prueba, registrala sin comprobar. No uses los artefactos históricos de otro proyecto para acreditar esta versión.

### Coordinar trabajo

Acordá la modalidad individual o colaborativa en el contexto del producto. Para trabajo paralelo, consultá la [guía de coordinación y reserva](collaboration.md): usa el catálogo compartido y los medios disponibles, incluida la web, sin garantizar exclusión mutua.

## Usarlo en un producto existente

Revisá sus instrucciones y acuerdos primero. Integrá por diff `AGENTS.md`, `.harness/`, contexto y catálogo. Conservá el código, la documentación, las decisiones y las pruebas existentes; no sobrescribas `README.md`, `docs/` o `specs/` completos. Incorporá por feature la estructura útil sin invalidar aprobaciones ni borrar evidencia histórica. No hace falta reespecificar todo el producto para realizar un cambio acotado.

## Recorrido

1. **Propuesta:** el Leader registra cada feature nueva en el catálogo, también después del MVP. Una entrada puede existir sin carpeta ni contrato detallado; no autoriza código.
2. **Discovery:** Analyst lee antecedentes, distingue hipótesis y acuerdos, pregunta por huecos relevantes y propone alcance/exclusiones; Architect resuelve decisiones necesarias. Ordenar incrementos por resultados y dependencias. Cada necesidad incluida tiene destino; diferir decisiones que no afectan lo próximo.
3. **Spec próxima:** definir origen, alcance, comportamiento, aceptación con IDs, diseño suficiente y dependencias. Descomponer tareas observables y cómo comprobarlas. Resolver decisiones bloqueantes y obtener aprobación real del contrato antes del código.
4. **Ejecución:** Developer implementa dentro del acuerdo, prueba los escenarios solicitados y registra resultados, errores y artefactos. Cambios sustanciales de alcance o impacto se consultan; seguimiento y correcciones del comportamiento aprobado no exigen reaprobar. Una capacidad nueva comienza en Propuesta.
5. **Verificación independiente y entrega:** el Leader asigna otro agente como Verifier. Éste contrasta contrato y producto, observa evidencia visual y evalúa si las pruebas demuestran aceptación. Developer corrige; Verifier confirma hallazgos resueltos y dictamen vigente. Sólo entonces el Leader actualiza cierre, siguiente acción y entrega enlaces a las pruebas/capturas. Una comprobación parcial deja la feature En verificación o Bloqueada, con motivo. Publicación es una autorización separada.

Estados legibles del catálogo: **Propuesta (proposed) → Discovery → Especificada → Aprobada → En implementación → En verificación → Verificada**; Bloqueada indica causa y siguiente acción. No hay motor de estados, recibos ni un agente por cada etapa. Una feature aprobada existente conserva su contrato; preparar comprobaciones suficientes y aplicar el nuevo cierre no reabre aprobación salvo cambio sustancial del acuerdo. No recalificar automáticamente entregas históricas.

El alcance de pruebas y de revisión depende del cambio, pero la revisión independiente del cierre es obligatoria en cada feature. Si el entorno no ofrece otro agente, el Leader lo informa y deja pendiente la revisión; no la simula ni presenta autocontrol como equivalente. El usuario puede designar otro revisor independiente. Una revisión previa no cubre automáticamente correcciones posteriores.

Si se corrige una feature ya Verificada, actualizar sólo esa entrada a En implementación/En verificación, añadir tareas y evidencia del arreglo y revisar independientemente lo cambiado antes de recuperar Verificada. Conservar contrato aprobado, IDs e historia; no reabrir las demás features ni solicitar aprobación repetida del mismo alcance. No repetir pruebas ajenas al cambio sin una razón de regresión o riesgo.

## Aceptación y evidencia observable

Antes de implementar, cada AC indica condición inicial, acción, resultado esperado y cómo observarlo. Mantener ese resultado al escribir pruebas: devolver cualquier fila no demuestra búsqueda correcta; importar un componente no demuestra interacción; compilar no demuestra retención de filtros ni uso móvil. Incluir errores y límites relevantes sin añadir pruebas que sólo repitan la implementación.

Cuando un criterio dependa de datos externos, contrastá que la fuente respalde el contenido, la identidad, la vigencia y el alcance relevantes del dato. Conservá su procedencia y la versión o fecha cuando importe; distinguí lo comprobado, lo inferido y lo pendiente. Un dominio oficial, campos poblados o un test que repite el fixture no demuestran exactitud. Definí comprobaciones proporcionales al contrato y al riesgo, y registrá qué datos se contrastaron y qué quedó sin comprobar en la evidencia existente.

En evidence.md, separar compilación/pruebas técnicas de aceptación. Cada comprobación identifica AC, entorno/datos, comando o pasos reales, esperado, observado y artefactos. Registrar pass, fail o pendiente según lo observado; ejecutar exitosamente un script diagnóstico no convierte el producto en aceptado. Lo que no se pudo ejecutar queda sin comprobar.

Para UI, conservar capturas reales en `specs/<id>/artifacts/`, con nombres como `AC-002-ficha-abierta-desktop.png`. Anotar viewport y estado, enlazar archivos relativos y conservar secuencia o video para interacciones, junto con pasos y assertions/observaciones. Verifier inspecciona los archivos: su mera existencia no acredita el comportamiento. No crear imágenes ficticias ni afirmar validación visual basándose en código, clases CSS o build. Entregar enlaces directos a estas pruebas; guardar artefactos pequeños en el repo y documentar ubicación/obtención de grabaciones grandes si requieren otro almacenamiento accesible.

Registrar errores reportados y hallazgos en la evidencia de la feature, con ID local estable, origen, reproducción, esperado/observado, corrección y comprobación que lo resuelve. Conservar fallos anteriores. Un hallazgo fuera del incremento se deja con destino y prioridad, sin ampliar silenciosamente el contrato. Un fallo del incremento que invalida aceptación, integridad o seguridad impide el cierre; diferir un criterio aprobado exige acordar explícitamente el cambio de alcance.

Los roles dejan constancia de actividad, no recibos: fecha, rol, responsable y salida real en la evidencia existente. Verifier tiene una identidad diferente del implementador; declara qué inspeccionó, qué ejecutó personalmente, qué salidas sólo leyó y qué quedó sin comprobar. Una aprobación humana o una etiqueta de rol no prueban revisión independiente.

## Fuentes de verdad

| Archivo | Contenido |
|---|---|
| `docs/project.md` | Contexto, alcance y exclusiones acordados, restricciones, arquitectura/datos y comandos reales. Enlaza el PRD y decisiones; no duplica avances. |
| `docs/decisions.md` | Decisiones importantes, alternativas, autoridad y dependencias abiertas. No duplica aprobación o fase de cada feature. |
| `specs/index.md` | Catálogo y único estado actual, trabajo activo, responsable, bloqueo y siguiente acción; publicación por separado. |
| `specs/<id>/spec.md` | Contrato y aprobación: lo acordado, sin resultados de ejecución o notas temporales de progreso. |
| `specs/<id>/tasks.md` | Detalle de tareas, aceptación cubierta y comprobación para cerrarlas. Sin otra fase global o siguiente acción duplicada. |
| `specs/<id>/evidence.md` | Actividades y responsables reales, historia fechada de cambios/comprobaciones, esperado/observado, errores, enlaces a artefactos, cobertura, revisión independiente y límites. |
| `specs/<id>/artifacts/` | Capturas, secuencias, grabaciones y salidas necesarias para inspeccionar las comprobaciones; se crea cuando haya artefactos reales. |

No crear matrices o anexos equivalentes por rutina. Un anexo sólo se justifica por información necesaria. Las plantillas se copian cuando hay una feature concreta; adaptar o eliminar campos que no aportan. IDs estables permiten seguir aceptación → tarea → comprobación sin varias tablas idénticas.

## Una entrega legible fuera del chat

El catálogo debe resolver qué está hecho, qué está bloqueado y cuál es el siguiente paso. El contexto debe permitir ejecutar el producto y sus pruebas con prerrequisitos y comandos reales. Las pruebas/salidas se conservan con rutas relativas al repositorio; si un artefacto no se puede versionar, indicar cómo obtenerlo. Los documentos históricos llevan fecha y etapa; una conclusión posterior identifica el pendiente que resuelve.

Antes de cerrar el tramo, leé como alguien nuevo: contrato coherente, tareas realmente comprobadas, todos los AC satisfechos con evidencia pertinente, dictamen independiente vigente, fallos resueltos o pendientes explícitos, catálogo actual, instrucciones y referencias disponibles. Corregí textos obsoletos sin borrar historia ni añadir otro trámite. Si algo no pudo comprobarse, dejalo visible con motivo y acción en catálogo. No cerrar como Verificada por el mero resultado de tests/build.

La confianza proviene del comportamiento comprobado y la constancia útil. Los IDs o declaraciones no autentican aprobadores ni prueban por sí solos la corrección del producto.

## Mantenimiento de la distribución

El procedimiento de mantenimiento explica cómo preparar un candidato y comprobar su contenido antes de promoverlo a la rama de distribución. [Mantenimiento del template](maintenance.md)
