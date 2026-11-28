# Mantener la distribución del template

`harness-dev` conserva el catálogo, contratos, tareas, decisiones y evidencia del desarrollo del harness. `main` es la rama predeterminada destinada a crear productos: contiene sólo archivos reutilizables y documentos iniciales neutros. Al crear desde GitHub, no seleccionar **Include all branches**. Copiar todas las ramas incluye deliberadamente el desarrollo.

La generación de candidatos es una herramienta de mantenimiento del template. No se ejecuta para comenzar un producto ni limpia repositorios ya creados.

## Preparar un incremento

1. Trabajar en `harness-dev`, leer su catálogo y seguir el contrato aprobado. Conservar cambios previos y registrar comprobaciones y revisión en la feature real.
2. Revisar qué archivos distribuye el manifiesto y de qué fuente sale cada uno. La portada, el catálogo, el contexto y las decisiones iniciales salen de sus plantillas en `templates/`. Una incorporación reusable exige actualizar la lista explícitamente. Revisar también el contenido de cada fuente, ya que el comprobador compara los documentos con sus plantillas y verifica los enlaces. [Manifiesto](distribution.json)
3. Con Python 3, desde la raíz, preparar una carpeta nueva:

```text
python -B -X utf8 .harness/tests/prepare_distribution.py --output .harness-test-promotion/main
python -B -X utf8 .harness/tests/check_distribution.py .harness-test-promotion/main
python -B -X utf8 .harness/tests/test_distribution.py
```

El preparador no sobrescribe destinos existentes, no cambia ramas ni hace commits. Para repetir, elegir otra ruta nueva. El comprobador exige un árbol prístino: sin features, evidencia interna, archivos sobrantes o enlaces locales rotos. Las tres plantillas de feature tienen referencias relativas a su futura carpeta de feature y no son documentos activos del template. Los enlaces de las plantillas de portada, catálogo, contexto y decisiones se resuelven en sus destinos efectivos dentro del candidato.

4. Copiar el candidato a otro directorio aislado y ejecutar allí los comandos reutilizables de la guía. Conservar el candidato original prístino, ya que los tests generan temporales ignorados. Ejercer orientación con otro agente y contrastar hashes antes y después. [Comprobaciones reutilizables](README.md#repetir-comprobaciones-de-la-entrada)
5. Revisar independientemente el diff y los resultados. Registrar las pruebas, límites y hallazgos en `harness-dev`. Los documentos de producto y el catálogo de `main` deben permanecer neutros.

## Fijar la separación y promover

Requiere autorización correspondiente para commits y publicación. La preparación y la aprobación de contrato no la conceden.

1. Guardar en un commit de `harness-dev` el desarrollo y su evidencia después de la revisión. Comprobar que incluye los archivos locales previos que deban conservarse, no sólo los ya versionados. No cambiar de rama descartando archivos.
2. Crear un checkout separado de `main` dentro del workspace autorizado. Comparar el candidato validado contra sus archivos versionados y trasladar únicamente ese árbol. Antes de retirar features internas, comprobar sus hashes contra `harness-dev`; no borrar datos que no estén preservados.
3. En ese checkout, inspeccionar también archivos ocultos, confirmar que `specs/` sólo contiene `index.md`, ejecutar el comprobador sobre el árbol prístino y revisar el diff completo. No hacer merge de toda `harness-dev` ni copiar su catálogo o docs/decisions.md.
4. Conservar el inventario y el diff revisado en la evidencia de desarrollo. Crear el commit de `main` sólo con autorización. Publicar ambas ramas sólo cuando esté autorizado; verificar la referencia remota después del push. No anunciar que el botón de GitHub está corregido antes de esa publicación.

Las versiones antiguas pueden contener seguimiento interno; la separación no modifica retroactivamente esas versiones ni repositorios generados previamente. Para un repositorio ya creado, identificar su contenido y preservar las features reales antes de proponer la corrección.
