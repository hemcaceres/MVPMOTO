---
title: "Product Brief: motoMandado"
status: final
created: 2026-11-27
updated: 2026-11-27
---

# Product Brief: motoMandado

## Resumen ejecutivo

motoMandado es una app para pedir envíos en moto de un punto A a un punto B dentro de Puerto Iguazú, Misiones: paquetes pequeños, repuestos, flores, medicamentos, comidas y bebidas que un comercio ya vendió. Conecta a quien necesita mandar algo con motociclistas independientes. Pedir es muy simple, el envío se sigue en tiempo real y los comercios reciben factura. motoMandado cobra una pequeña comisión por cada envío.

En Iguazú hoy no operan PedidosYa, Uber ni otras plataformas grandes. Los envíos se resuelven con cadeterías locales por WhatsApp o con el cadete propio de cada comercio. Eso funciona hasta que no hay cadete un sábado a la noche, nadie sabe dónde está el pedido o el comercio necesita una factura.

Es un **proyecto personal**: Eric lo construye él mismo con Claude Code. La idea pasó una sesión de forge (resultado: HARDENED), pero sus supuestos de negocio todavía no están validados con comercios ni motociclistas reales.

## El problema

Los comercios de Iguazú (farmacias, florerías, casas de repuestos, heladerías, gastronomía) necesitan entregar a sus clientes varias veces por día. Hoy lo resuelven de dos formas:

- **Cadete propio:** sirve mientras haya volumen, pero cuando el cadete falta, se enferma o está ocupado, el comercio no tiene alternativa.
- **Cadetería por WhatsApp:** se arregla con un mensaje, pero no hay forma de saber dónde está el pedido, los tiempos dependen de quién esté libre y en las franjas horarias difíciles (noches, fines de semana) puede no haber nadie.

El costo es concreto: clientes que reclaman por demoras, ventas que se pierden porque no hay quien entregue y tiempo del dueño persiguiendo al cadete. Los particulares tienen el mismo problema cuando necesitan mandar algo y no pueden salir.

## La solución

Una app donde un comercio o un particular pide un envío indicando el punto A y el punto B. Un motociclista independiente cercano acepta el envío, retira y entrega, y quien pidió sigue el recorrido en el mapa hasta la entrega.

- **Para el comercio:** pedir en pocos toques, ver dónde está cada envío, historial y factura.
- **Para el particular:** el mismo flujo, sin cuenta empresa.
- **Para el motociclista:** recibir envíos cercanos, ver cuánto gana por cada uno y cobrar un plus en las franjas horarias críticas.

En las franjas horarias críticas (noches y fines de semana) se aplica un **recargo** al cliente que va como **plus** al motociclista. Así se incentiva que haya motos conectadas cuando más se necesitan, sin turnos ni sueldos fijos.

**Forma del producto:** una app web móvil (PWA) con tres vistas: quien pide, motociclista y un panel simple para comercios. Es lo más viable para una persona construyendo con Claude Code; las apps nativas quedan para después.

## Qué lo hace distinto

- **Más probabilidad de conseguir moto** que con la cadetería informal, gracias a una red de motociclistas más amplia y a incentivos en las franjas horarias críticas. No es una garantía y el brief no la promete.
- **Rastreo en tiempo real**, que hoy no existe en Iguazú porque las plataformas grandes no operan ahí.
- **Factura para comercios**, que una cadetería por WhatsApp rara vez ofrece de forma ordenada.

La ventaja no es la tecnología: cualquiera puede copiar la app. La única defensa realista es **llegar primero y armar la red local** de comercios y motociclistas que confían en el servicio. Si el mercado se valida, nada impide que entre una plataforma grande.

## A quién sirve

- **Comercios locales (cliente principal):** aportan el volumen diario y predecible que mantiene a los motociclistas conectados. Ejemplo: una farmacia que hace unos 5 envíos por día y no tiene a quién recurrir un sábado a la noche.
- **Particulares (cliente secundario):** usan la misma red para envíos ocasionales.
- **Motociclistas independientes (lado de la oferta):** ganan por envío, sin horario fijo, con más ingreso en las franjas horarias críticas.

## Alcance del primer prototipo

**Entra:**
- Pedir un envío A→B, con precio estimado antes de confirmar.
- Asignación del envío a un motociclista cercano.
- Rastreo en tiempo real hasta la entrega.
- Recargo y plus por franja horaria.
- Comisión por envío.
- Historial de envíos para comercios.

**Queda fuera:**
- Compra por encargo (el motociclista compra por el cliente).
- Trámites.
- Catálogos o menús de productos.
- Pago del producto dentro de la app (el comercio ya lo cobró).
- Cadetes con turno o sueldo.
- Otras ciudades.

**Facturación y cobro:** en el prototipo, la facturación electrónica real (ARCA/AFIP) y el cobro dentro de la app se simulan o se resuelven por fuera. Se integran solo si la validación lo justifica.

## Supuestos a validar antes de construir de más

1. **Volumen cedido:** que unos 10 comercios le pasen a motoMandado unos 5 envíos por día cada uno, en lugar de usar a su cadete o la cadetería habitual. Es el supuesto más importante.
2. **Oferta:** que haya suficientes motociclistas independientes en Iguazú dispuestos a conectarse, sobre todo en las franjas horarias críticas.
3. **Economía:** que la comisión deje un ingreso razonable con el volumen de una ciudad chica y con estacionalidad (flores en fechas especiales, helados en verano).
4. **Marco legal:** qué se exige a los motociclistas (seguro, monotributo) y qué riesgo legal conserva la plataforma.

Validación mínima: hablar con 10 comercios y 5 motociclistas de Iguazú antes de construir funciones más allá del prototipo.

## Criterios de éxito

Al ser un proyecto personal, el éxito combina aprendizaje y validación:

- **Aprendizaje:** Eric recorre el ciclo completo de producto (idea, brief, PRD, arquitectura, construcción) con Claude Code.
- **Prototipo funcional:** el flujo completo funciona de punta a punta (pedir, asignar, rastrear, entregar) con datos de prueba.
- **Validación:** al menos 10 comercios y 5 motociclistas entrevistados, con respuesta clara al supuesto 1.
- **Señal de piloto:** al menos 3 comercios dispuestos a probarlo con envíos reales.

## Visión

Si funciona en Iguazú, el mismo modelo podría llevarse a otras ciudades medianas de Misiones y del NEA donde los grandes no operan. Después podría agregarse la compra por encargo para particulares, y quizás la entrega para turistas (hoteles, souvenirs), algo propio de una ciudad turística.
