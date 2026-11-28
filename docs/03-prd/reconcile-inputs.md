# Reconciliación de entradas vs. PRD: motoMandado

Fecha: 2026-11-27. Tarea de solo lectura: el PRD no se modificó.

**Entradas comparadas**
- `briefs/brief-motoMandado-2026-11-27/brief.md` (B)
- `briefs/brief-motoMandado-2026-11-27/addendum.md` (BA)
- `forge/motomandado/forged-idea.md` (F)

**Contra**
- `prds/prd-motoMandado-2026-11-27/prd.md` (PRD)
- `prds/prd-motoMandado-2026-11-27/addendum.md` (PA)

Severidad: **Alta** = contradicción o diferenciador perdido; **Media** = debilitado o implícito; **Baja** = omisión menor o de visión.

---

## 1. Contradicciones

### C-1. Factura para comercios → solo "comprobante" (Alta)
- **Entradas:** la factura para comercios es uno de los tres diferenciadores (B §Resumen, §Qué lo hace distinto; F "Diferenciador"). B §La solución: "Para el comercio: … historial y factura". B §Alcance: la facturación electrónica real "se simula o se resuelve por fuera" en el prototipo, no desaparece.
- **PRD:** FR-14 ofrece un "comprobante" que "no es factura fiscal (ver §5)". §5 y §6 sacan la factura fiscal del prototipo. No explica que esto contradice un diferenciador, ni cómo un comercio obtiene factura en un piloto con envíos reales (SM-2). El Comercio tiene "CUIT opcional" y no se pide condición frente al IVA, que una factura necesitaría.
- **Por qué importa:** SM-2 pone a 3 comercios a operar con envíos reales y plata real (Mercado Pago). Un comercio que paga necesita un comprobante válido. El brief preveía "resolverlo por fuera" y el PRD no lo dice.
- **Arreglo sugerido:** en FR-14 o §5, declarar explícitamente: "La factura es un diferenciador (brief). En el prototipo, el comprobante es no fiscal; durante el piloto (SM-2) el Administrador emite la factura por fuera (p. ej., factura manual por ARCA a partir del resumen del comercio)". Pedir CUIT y condición IVA al Comercio que quiera factura. Agregar una pregunta abierta: ¿quién factura: la plataforma (comisión) o el motociclista (su parte)?

### C-2. Cobro dentro de la app: "simulado o por fuera" → Mercado Pago obligatorio antes de buscar moto (Alta)
- **Entradas:** B §Alcance y BA §Notas técnicas: "el cobro dentro de la app se simula o se resuelve por fuera. Se integra solo si la validación lo justifica".
- **PRD:** FR-5 hace que el pago con Mercado Pago sea condición para pasar a "Buscando". Construye reembolsos totales y parciales (FR-10, FR-11) y el reparto (FR-13). §8 y la pregunta abierta 3 reconocen el riesgo, pero en ningún lugar se explica por qué se adelantó una integración que el brief difería.
- **Efectos colaterales:**
  - Va contra el principio del brief de "validar antes de construir de más".
  - Choca con "pedir es muy simple / en pocos toques" para un comercio que hace unos 5 envíos por día: pagar con Mercado Pago en cada envío es fricción. Las cadeterías suelen cobrar a cuenta o a fin de mes.
  - SM-1 dice "con pagos de prueba"; SM-2 (envíos reales) supone pasar a producción en Mercado Pago, cosa que el PRD no aborda.
- **Arreglo sugerido:** o justificar la decisión en el PRD ("se adelanta Mercado Pago porque…") o volver a lo del brief: un modo "pago por fuera / cuenta corriente del comercio" con liquidación manual, y Mercado Pago como opción. Como mínimo, agregar una pregunta abierta: "¿El comercio paga envío por envío o con un resumen periódico?".

### C-3. "Panel simple para comercios" → panel de Administrador (Media)
- **Entradas:** B §Forma del producto: tres vistas, "quien pide, motociclista y un panel simple para comercios". BA agrega el administrador como un rol más, no como reemplazo.
- **PRD:** §6 define "vista Cliente, vista Motociclista y panel de Administrador". El panel de comercio quedó reducido al historial de FR-14, que es igual para particulares.
- **Arreglo sugerido:** aclarar en §6 que la vista Cliente incluye un panel de Comercio (envíos activos en simultáneo, historial, gasto del período) o justificar que se fusionó.

---

## 2. Ideas debilitadas u omitidas en silencio

### D-1. Gasto mensual y previsibilidad para comercios (Media)
- **Entradas:** BA (Marta): "los comercios valoran saber cuánto gastan por mes". BA: el abono mensual "podría reconsiderarse para dar previsibilidad".
- **PRD:** FR-14 lista envíos uno por uno. No hay total por período ni resumen mensual, y no menciona el abono como alternativa a futuro.
- **Arreglo:** agregar a FR-14 el total gastado por período (semana/mes) para el Comercio, que además sirve de base para la factura (C-1). Mencionar el abono en las preguntas abiertas o en la visión.

### D-2. Supuestos de negocio y puerta de validación ausentes (Alta)
- **Entradas:** B §Supuestos (volumen cedido, oferta, economía con estacionalidad, marco legal), "Validación mínima: hablar con 10 comercios y 5 motociclistas antes de construir funciones más allá del prototipo". F los marca como críticos "antes de construir".
- **PRD:** §11 solo indexa supuestos de producto (PIN, cancelaciones, etc.). Los cuatro supuestos de negocio no aparecen como tales. Solo el volumen aparece indirectamente en SM-4 y el legal en §8. La regla "no construir más allá del prototipo sin validar" no está.
- **Arreglo:** agregar en §10 u §11 una sección "Supuestos de negocio (del brief)" con los cuatro supuestos y la puerta de validación, y vincular cada uno a una métrica.

### D-3. Criterios de éxito del brief que faltan en §9 (Media)
- **Faltan:**
  - "Al menos 10 comercios y 5 motociclistas entrevistados, con respuesta clara al supuesto 1".
  - "Aprendizaje: recorrer el ciclo completo". Aparece como JTBD de Eric, pero no como métrica.
- **Cambio sutil:** el brief pedía "al menos 3 comercios **dispuestos** a probarlo" (señal de piloto). SM-2 pide que 3 comercios **prueben** con envíos reales, un listón más alto que depende de resolver lo legal, los pagos reales y la factura (C-1, C-2, §8).
- **Arreglo:** agregar SM de validación (entrevistas) y separar "dispuestos" (señal) de "prueban con envíos reales" (piloto), con sus requisitos previos.

### D-4. Supuesto de oferta sin métrica (Media)
- **Entradas:** supuesto 2: suficientes motociclistas, "sobre todo en las franjas horarias críticas". BA: umbral útil = costo del incentivo ÷ margen por envío.
- **PRD:** SM-3 mide la aceptación en menos de 5 minutos, pero nada mide motociclistas Disponibles por franja (sobre todo la crítica) ni si el plus los atrae.
- **Arreglo:** agregar una SM secundaria: motociclistas Disponibles por franja (crítica vs. normal) y la aceptación en franja crítica.

### D-5. Estacionalidad (Media/Baja)
- **Entradas:** B supuesto 3 y F supuesto 3 ("con estacionalidad: flores en fechas especiales, helados en verano"). BA (Hernán): picos en San Valentín, Día de la Madre y fin de año.
- **PRD:** no la menciona en ningún lado. Las Franjas críticas son solo horarias. No hay recargo o plus por fecha especial ni métrica estacional.
- **Arreglo:** mencionarla en los supuestos de negocio (D-2). Opcional: permitir en FR-15 franjas críticas por fecha, no solo por hora, o dejarlo como pregunta abierta.

### D-6. Posicionamiento: "llegar primero y armar la red local" (Media)
- **Entradas:** B y F: es la única defensa realista, la tecnología es copiable y puede entrar una plataforma grande.
- **PRD:** no aparece en la Visión ni en los Riesgos. §8 no incluye el riesgo competitivo (entrada de PedidosYa/Uber) ni el de la red (sin red local, la app no vale).
- **Arreglo:** una línea en §1 Visión y un riesgo en §8 ("Competencia/red: la defensa es la red local; priorizar el onboarding de comercios y motociclistas por sobre funciones").

### D-7. Tono "muy simple / pocos toques" sin requisito verificable (Media)
- **Entradas:** B: "Pedir es muy simple", "pedir en pocos toques".
- **PRD:** §7 dice "Móvil primero, usable con una mano", pero no pone un objetivo de simplicidad. FR-3 suma campos obligatorios: descripción, nombre y teléfono de quien recibe, y luego el pago.
- **Arreglo:** agregar un requisito no funcional medible, p. ej. "un Comercio con sesión iniciada crea y paga un envío en ≤ 60 s / ≤ N toques", y considerar repetir destinatarios o direcciones frecuentes.

### D-8. Diferenciadores no explicitados en el PRD (Baja/Media)
- **Entradas:** tres diferenciadores: más probabilidad de conseguir moto (sin garantía), rastreo y factura. Además, "el rastreo solo no alcanza".
- **PRD:** el rastreo está (FR-8), la disponibilidad aparece vía el recargo, y la factura cayó (C-1). El PRD no lista los diferenciadores, así que no queda a la vista que uno se perdió.
- **Arreglo:** agregar en §1 los tres diferenciadores y su estado en el prototipo.

### D-9. Incentivos: "bono por horas conectado" (Baja)
- **Entradas:** F, Disponibilidad: "plus por viaje / bono por horas conectado".
- **PRD:** solo plus por viaje financiado con el recargo. El bono por horas se descartó sin mención. Es razonable (evita costo fijo y riesgo de dependencia), pero no está registrado.
- **Arreglo:** una línea en No objetivos o en Preguntas abiertas.

### D-10. Tipo de paquete y "lo que el comercio ya vendió y cobró" (Baja)
- **Entradas:** paquetes pequeños; el comercio despacha lo que ya vendió y cobró; el motociclista nunca maneja dinero del producto.
- **PRD:** §5 cubre el dinero del producto. No limita tamaño ni tipo de paquete (p. ej., medicamentos con receta, alcohol, objetos de valor). Tampoco dice que no hay contra-reembolso.
- **Arreglo:** agregar en FR-3 una restricción de paquete pequeño (que entre en la moto) y en §5 "sin cobro contra entrega".

### D-11. Visión a futuro omitida (Baja)
- **Entradas:** otras ciudades del NEA, compra por encargo como segunda etapa, entregas para turistas (hoteles, souvenirs).
- **PRD:** solo las lista como exclusiones. No conserva la dirección de crecimiento.
- **Arreglo:** opcional, una línea de "Más allá del prototipo" en §1 o §6.

### D-12. Referencia económica (Baja)
- **Entradas:** BA: 15% de comisión sobre 50 envíos por día ≈ el valor de 7 envíos por día; hay que validar si alcanza.
- **PRD:** la pregunta abierta 1 pide fijar la comisión, pero no conserva la referencia ni el umbral. Además, el PRD calcula la comisión sin el recargo; es coherente con el "recargo → plus" del brief, pero no está trazado.
- **Arreglo:** citar la referencia del addendum del brief en la pregunta abierta 1.

---

## 3. Elementos bien trasladados (sin brecha)
- Alcance A→B en Puerto Iguazú; exclusiones (trámites, compra por encargo, catálogos, cadetes con turno, otras ciudades).
- Comercios como cliente principal y particulares como secundarios (§1). Falta solo el "por qué": volumen predecible que mantiene a las motos conectadas.
- Recargo en franja crítica que va completo como plus al motociclista.
- Precio antes de confirmar; rastreo en tiempo real; historial.
- PWA móvil; apps nativas para después.
- Marco legal (seguro, monotributo, dependencia) en §8 y en la pregunta abierta 5.
- Personajes (Graciela, Tito) usados en los recorridos clave; "no garantía" de moto respetado (caso borde de cancelación automática).

## 4. Prioridad sugerida
1. C-1 Factura (diferenciador perdido sin explicación).
2. C-2 Mercado Pago obligatorio vs. "cobro simulado o por fuera" (alcance inflado y fricción para el comercio).
3. D-2 + D-3 Supuestos de negocio y puerta de validación fuera del PRD.
4. C-3 + D-1 Panel de comercio y gasto mensual.
5. D-6 / D-7 / D-5 Posicionamiento, simplicidad medible, estacionalidad.
