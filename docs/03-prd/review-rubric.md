# Revisión de calidad del PRD: motoMandado

- **PRD:** `_bmad-output/planning-artifacts/prds/prd-motoMandado-2026-11-27/prd.md` (+ `addendum.md`)
- **Rúbrica:** `.claude/skills/bmad-prd/assets/prd-validation-checklist.md`
- **Calibración:** proyecto personal de aprendizaje, una sola persona construye, objetivo de 2 a 3 páginas. No se penaliza la falta de secciones empresariales.

## Veredicto general

Es un PRD compacto y honesto. La tesis es clara (los Comercios aportan el volumen y el Recargo de Franja crítica se convierte en Plus), los FR son cortos y en general verificables, y los supuestos están marcados. Lo que pone en riesgo la arquitectura y las épicas es el **modelo de estados del Envío**: le faltan transiciones (Aceptado → Buscando, el paso previo al pago) y no tiene salida desde "Retirado" si la entrega falla. Además, **SM-2 pide "envíos reales"**, lo que choca con los pagos de prueba del §6 y con el riesgo legal del §8. Hay huecos menores en las notificaciones, en la liquidación del cargo de cancelación y en el uso del glosario.

## Capacidad de decisión: adecuada

Las decisiones importantes están tomadas y dichas como decisiones: Mercado Pago en sandbox (FR-5), pago manual al Motociclista (FR-13), PIN como confirmación (FR-9) y nada de seguimiento en segundo plano (§7). Las preguntas abiertas del §10 son preguntas reales que no se responden en la misma frase. Las contramétricas (SM-C1, SM-C2) muestran que se pensaron las tensiones entre el Recargo y la demanda, y entre las penalizaciones y la oferta.

El punto débil es el §4.5, titulado *"(propuesta; confirmar)"*. Las cinco reglas de cancelación (FR-10 a FR-12) aparecen como "Incluido" en el §6, pero el título dice que no están confirmadas. Para las épicas es lo mismo que un requisito sin decidir. Un segundo punto: el §7 decide que no habrá seguimiento en segundo plano, pero no dice qué se pierde con eso (ver la capacidad de prueba).

### Hallazgos
- **[medium]** Cancelaciones sin confirmar dentro del alcance (§4.5, §6). El título "propuesta; confirmar" deja dudas sobre FR-10 a FR-12, que sí están en "Incluido: FR-1 a FR-15". *Arreglo:* Eric confirma o ajusta los valores (10 min, cargo fijo, 3 en 7 días → 24 h) y saca "(propuesta; confirmar)". Lo que siga sin decidir queda como `[SUPUESTO]` puntual.
- **[low]** El costo del "sin segundo plano" no está dicho (§7). Lo más probable es que el Motociclista navegue con Google Maps, y entonces la PWA queda en segundo plano y el seguimiento de FR-8 se corta. *Arreglo:* nombrarlo como compromiso aceptado: "en el prototipo, el Cliente puede perder la ubicación mientras el Motociclista usa otra app".

## Sustancia por sobre la apariencia: fuerte

No hay relleno. Hay cuatro JTBD (contando a Eric como constructor, que es honesto en un proyecto de aprendizaje) y tres UJ con protagonistas con nombre y casos borde concretos. Los RNF son pocos y específicos (Android de gama media, datos móviles, español rioplatense, quién ve el DNI). La Visión es específica de Puerto Iguazú y del modelo Comercio + Recargo.

### Hallazgos
- **[low]** "Usable con una mano" y "gama media" son adjetivos (§7). *Arreglo:* opcional para un proyecto personal. Si se quiere un límite, que sea uno solo, por ejemplo: "pedir un Envío en ≤ 4 pantallas y probado en un Android de ≤ 3 GB de RAM".

## Coherencia estratégica: adecuada

La tesis se entiende: el volumen diario viene de los Comercios, los Particulares usan la misma red y la Franja crítica equilibra la oferta. Las FR siguen ese arco sin funcionalidades sueltas. Que haya contramétricas es una buena señal.

Las métricas fallan en tres cosas. **SM-2** choca con otras secciones. **SM-3** y **SM-4** no tienen meta ni plazo. Y no hay ninguna métrica de **oferta** (Motociclistas registrados y Disponibles), a pesar de que en una ciudad chica ese es el riesgo principal y SM-C2 lo menciona.

### Hallazgos
- **[high]** SM-2 choca con el §6 y el §8 (§9 SM-2). Pide que "al menos 3 comercios de Iguazú prueban el prototipo con envíos reales". Pero el §6 fija Mercado Pago en modo de prueba, y el §8 dice que el tema legal "hay que consultarlo antes de operar con envíos reales". Así no queda claro cómo se cobra ni cómo se paga un envío real en el piloto. *Arreglo:* elegir una opción. (a) Piloto con envíos reales y pagos de prueba o en efectivo fuera de la app, dicho explícitamente. (b) SM-2 depende de resolver las preguntas 3 y 5 del §10 y de pasar Mercado Pago a producción. En los dos casos, agregar un plazo (por ejemplo, "en las 4 semanas después de terminar SM-1").
- **[medium]** SM-3 y SM-4 no tienen meta y no se pueden medir con las FR actuales (§9). SM-3 no tiene umbral (por ejemplo, "≥ 70 %"), y medirla exige guardar la hora de cada cambio de Estado, cosa que ninguna FR pide (FR-15 solo dice "ver todos los Envíos y sus Estados"). SM-4 cita un "supuesto de 5" que no aparece en el PRD ni en el índice de supuestos. *Arreglo:* agregar una meta a SM-3. En FR-15 o en el glosario, decir que cada cambio de Estado guarda fecha y hora. Llevar el "5 envíos/día" a `[SUPUESTO]` con su origen (el brief).
- **[low]** No hay métrica de oferta (§9). *Arreglo:* agregar SM-5: "al menos N Motociclistas registrados y M Disponibles en Franja crítica durante el piloto".

## Capacidad de prueba (cuándo está terminado): débil

La mayoría de las FR tienen una consecuencia verificable: el PIN incorrecto bloquea "Entregado", la ubicación se actualiza cada ≤ 15 s, la zona fuera de servicio bloquea, los demás dejan de ver la oferta. El problema es el **modelo de estados**, que es lo que más va a usar la arquitectura (máquina de estados, tablas, eventos):

1. **Antes del pago.** FR-3 dice "Un Cliente puede crear un Envío". FR-5 dice "Si el pago falla […] el Envío no se crea". FR-9 dice "El Cliente recibe el PIN al crear el Envío". No se sabe si el Envío existe antes de pagar, ni cuándo se genera el PIN.
2. **Volver a "Buscando".** FR-12 dice que "el Envío vuelve a 'Buscando'", pero el glosario (§3, Estado del envío) solo dibuja Buscando → Aceptado → Retirado → Entregado; o Cancelado. Falta la vuelta, y tampoco se dice si el contador de 10 minutos de FR-10 vuelve a empezar ni si el Motociclista que canceló queda excluido de esa oferta.
3. **Sin salida desde "Retirado".** FR-11 dice "En 'Retirado' o después: no se puede cancelar desde la app", y FR-12 solo permite cancelar antes del retiro. Si quien recibe no está, no tiene el PIN y el Cliente no atiende (el supuesto de FR-9), el Envío queda en "Retirado" para siempre con el paquete en la moto. No hay estado de devolución ni acción del Administrador.
4. **Disponibilidad durante un Envío activo.** FR-7 solo comparte la ubicación "mientras está Disponible", pero FR-8 la necesita desde "Aceptado" hasta "Entregado". No se dice si un Motociclista con un Envío activo sigue recibiendo ofertas, es decir, si puede tener varios Envíos a la vez. El addendum ("o tiene un Envío activo") lo resuelve a medias, pero el addendum no es requisito.

Otras imprecisiones: FR-6 dice "los […] más cercanos" sin cantidad ni radio (el radio de 2 km está solo en el addendum). FR-10 dice "se avisa al Cliente" sin canal. FR-14 dice "comprobante" sin contenido.

### Hallazgos
- **[high]** Modelo de estados incompleto y contradictorio (§3 Estado del envío, FR-3, FR-5, FR-9, FR-11, FR-12). Ver los puntos 1 a 3. *Arreglo:* reescribir el estado en el glosario como lista de transiciones permitidas, con quién dispara cada una. Por ejemplo: `(sin pagar) → Buscando` [pago aprobado]; `Buscando → Aceptado` [Motociclista]; `Aceptado → Buscando` [cancela el Motociclista; el contador de 10 min vuelve a empezar; no se le vuelve a ofrecer]; `Aceptado → Retirado`; `Retirado → Entregado` [PIN]; `Buscando/Aceptado → Cancelado` [Cliente o sistema]; `Retirado → Cancelado` [solo el Administrador, con nota]. Decir que el PIN se genera cuando se aprueba el pago.
- **[high]** No hay manejo de entrega fallida (FR-9, FR-11). *Arreglo:* agregar un FR corto, por ejemplo: "Si no se puede entregar, el Motociclista marca 'No entregado' y devuelve el paquete al Origen; el Administrador cierra el Envío como Cancelado y decide el reembolso". Si se decide dejarlo fuera del prototipo, poner en el §6 que el Administrador lo resuelve a mano y en FR-15 que puede forzar el Estado.
- **[medium]** Disponibilidad y concurrencia del Motociclista sin definir (FR-6, FR-7, FR-8). *Arreglo:* en FR-7, decir que al aceptar un Envío el Motociclista deja de recibir ofertas hasta "Entregado" o hasta cancelar, y que la ubicación se comparte mientras está Disponible **o** tiene un Envío Aceptado o Retirado.
- **[medium]** "Más cercanos" no se puede probar (FR-6). *Arreglo:* "a todos los Motociclistas Disponibles dentro de un radio configurable (inicial 2 km) desde el Origen". Agregar el radio a FR-15.
- **[medium]** Las notificaciones no tienen requisito (FR-6, FR-10, UJ-1, UJ-2; addendum, "Notificaciones"). "Le llega una oferta", "Graciela recibe un aviso" y "se avisa al Cliente" dependen de un canal que solo aparece en el addendum como opción. Sumado a "sin segundo plano" (§7), el Motociclista tiene que tener la app abierta para ver ofertas. *Arreglo:* agregar una línea en FR-6 o en el §7. Por ejemplo: "Prototipo: las ofertas y los avisos se ven con la app abierta, con sonido; Web Push es opcional".
- **[low]** El contenido del comprobante no está definido (FR-14). *Arreglo:* listar los campos (número de Envío, fecha, Origen, Destino, desglose del Precio, Estado) y el formato (PDF o pantalla imprimible).

## Honestidad del alcance: adecuada

Los No objetivos (§5) y lo "Fuera del prototipo" (§6) hacen un trabajo real: no hay compras por encargo, factura, split ni apps nativas. Los `[SUPUESTO]` están marcados y hay un índice. La cantidad de pendientes (6 preguntas abiertas y unos 8 supuestos) está bien para un prototipo personal.

### Hallazgos
- **[medium]** La liquidación del cargo de cancelación no tiene requisito (FR-11, FR-13). FR-11 dice que el cargo fijo "va al Motociclista", pero FR-13 solo registra el reparto "por cada Envío entregado". Ese dinero queda fuera del flujo "pendiente de transferir". *Arreglo:* en FR-13, decir: "por cada Envío Entregado, o Cancelado con cargo de cancelación, se registra la Ganancia del motociclista…".
- **[low]** El supuesto de FR-2 ya está decidido en FR-15. FR-2 marca como `[SUPUESTO]` que el Administrador puede suspender, pero FR-15 lo pide sin dudas. *Arreglo:* sacar la marca de FR-2 o mover la suspensión a FR-15 como supuesto.

## Uso en las etapas siguientes: adecuado

Hay glosario, las FR van de 1 a 15 sin huecos, las SM tienen ID y cada FR dice qué UJ cubre. Los problemas son de uso del glosario y de entidades sin nombre:

- **"Quien recibe" no está en el glosario.** FR-3 pide su nombre y teléfono, FR-9 le da un papel (dice el PIN) y en UJ-1 aparece como "la clienta". Eso choca con **Cliente**, que en el glosario es quien paga. La arquitectura va a necesitar esta entidad.
- **"Disponible / No disponible"** es un estado del Motociclista que se usa en FR-6, FR-7 y UJ-2, pero no está en el glosario.
- **Precio mínimo** está en FR-4, FR-15 y el addendum, pero la definición de **Precio** en el glosario no lo incluye ("tarifa por km × distancia, más el Recargo").

### Hallazgos
- **[medium]** Choque con "Cliente" y falta "Destinatario" (UJ-1: "una clienta pidió un remedio", "La clienta le dice el PIN"; FR-3, FR-9: "quien recibe"). *Arreglo:* agregar al glosario **Destinatario**: persona que recibe el Envío; se cargan su nombre y teléfono; no necesita cuenta. En UJ-1, cambiar "la clienta" por "la Destinataria".
- **[medium]** La definición de Precio no incluye el Precio mínimo y FR-13 puede leerse como que suma el Recargo dos veces (§3 Precio, FR-13). FR-13 dice "el Precio menos la Comisión, con el Recargo completo como Plus". Como el Precio ya incluye el Recargo, alguien puede sumarlo de nuevo. *Arreglo:* en el glosario, Precio = max(Precio mínimo, tarifa × km) + Recargo. En FR-13, Ganancia del motociclista = Precio − Comisión, donde el Recargo ya va incluido como Plus. Así coincide con la fórmula del addendum.
- **[low]** Términos de estado y de oferta sin definir (FR-6, FR-7). *Arreglo:* agregar al glosario **Disponible** y **Oferta** (lo que ve el Motociclista: distancia al Origen, distancia del Envío y Ganancia).

## Ajuste a la forma del producto: fuerte

El tamaño es el correcto para un proyecto personal (unas 3 páginas) y el detalle técnico está bien separado en el addendum. Tres UJ con nombre es lo justo para un producto de dos lados (Cliente y Motociclista) más el Administrador, que no necesita UJ. Que SM-1 sea un criterio de "terminado" en vez de una métrica de usuario es razonable para un prototipo de aprendizaje.

Sin hallazgos.

## Notas mecánicas

- **Sinónimos en lugar de términos del glosario:**
  - "por el **viaje** hecho" (FR-11): usar "por el traslado hecho" o reformular ("compensa al Motociclista").
  - "despacha un **pedido**" (UJ-1, título) por Envío.
  - "una **clienta**" (UJ-1) por Destinataria (ver el hallazgo de downstream).
  - "**ganancias**" en minúscula (FR-14) por Ganancia del motociclista.
  - "quien pide" (§1, §3 PIN de entrega) por Cliente.
- **"Cadete" y "cadetería":** su uso es correcto. En el JTBD de Comercio (§2.1) es la voz del usuario, en el §5 ("No hay cadetes con turno ni sueldo") marca a propósito el contraste con el Motociclista y en la pregunta 1 del §10 se refiere a la competencia. No reemplazarlo. Si se quiere, aclararlo una vez en el glosario: "Cadete: empleado propio del Comercio; no es un Motociclista".
- **Referencia rota:** el §0 dice que los supuestos "se repite[n] en el §10", pero el índice está en el **§11**.
- **Índice de supuestos que no coincide con el texto:**
  - "PIN de entrega como confirmación (§3, FR-9)" está en el índice, pero no tiene marca `[SUPUESTO]` en el texto.
  - El índice dice "toda la política" de FR-10 a FR-12 (10 min, cargo de cancelación), pero en el texto solo están marcados el radio ampliado (FR-10) y la suspensión (FR-12). El "10 minutos" y el "cargo fijo" de FR-11 no tienen marca.
  - El "supuesto de 5" de SM-4 no está ni marcado ni en el índice.
- **Glosario de Comercio y FR-1:** el glosario menciona "CUIT opcional" y FR-1 no lo pide. Agregarlo a FR-1 o sacarlo del glosario.
- **FR-2:** "No puede recibir envíos" debería decir "no puede recibir Ofertas".
- **IDs:** FR-1 a FR-15 seguidos, SM-1 a SM-4 y SM-C1 y SM-C2 sin duplicados, UJ-1 a UJ-3. Las referencias entre FR y UJ son correctas.
