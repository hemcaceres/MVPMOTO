# Addendum: motoMandado

Detalle que no entra en el brief pero sirve para el PRD y la arquitectura.

## Alternativas descartadas en la sesión de forge

| Alternativa | Por qué se descartó |
|---|---|
| Trámites (filas, pagos en ventanilla, documentos) | Es otro negocio: requiere confianza, esperas y manejo de efectivo. |
| Compra por encargo | El motociclista adelanta dinero, con riesgo de fraude y de robo. Queda como posible segunda etapa. |
| B2C puro tipo Uber (particulares como cliente principal) | En una ciudad chica no hay liquidez, la comisión no alcanza con poco volumen y el modelo no tiene diferenciador. |
| Núcleo de cadetes con turno y pago mínimo | Costo fijo antes de tener volumen, y riesgo de que se considere relación de dependencia en Argentina. |
| Abono mensual para comercios | Se eligió cobrar por envío, como ya pagan a las cadeterías. El abono podría reconsiderarse para dar previsibilidad a los comercios. |
| Rastreo como único diferenciador | No alcanza por sí solo. |

## Voces del contexto local (personajes de la sesión de forge, no entrevistas reales)

- **Graciela, farmacia:** su dolor es no tener cadete un sábado a la noche y las demoras que generan reclamos.
- **Hernán, florería:** volumen estacional (San Valentín, Día de la Madre, fin de año).
- **Tito, cadete:** se conecta si le conviene; un plus en las franjas horarias críticas lo motiva, un turno obligatorio es un empleo.
- **Marta, contadora:** riesgo de relación de dependencia si se exigen turnos; los comercios valoran saber cuánto gastan por mes.

## Números de referencia (supuestos)

- 10 comercios × ~5 envíos por día ≈ 50 envíos diarios.
- Umbral útil: envíos necesarios por franja horaria ≈ costo del incentivo ÷ margen por envío.
- Una comisión del 15% sobre 50 envíos por día deja el equivalente al valor de unos 7 envíos por día. Hay que validar si eso alcanza para operar.

## Notas técnicas para la arquitectura

- PWA con tres vistas de usuario (quien pide —comercio o particular—, motociclista y panel para comercios) más un rol de administrador de la plataforma.
- Requiere geolocalización en tiempo real del motociclista, cálculo de precio por distancia y franja horaria, y asignación de envíos cercanos.
- Facturación electrónica (ARCA/AFIP) y cobro dentro de la app: diferidos o simulados en el prototipo.
