---
title: "PRD: motoMandado"
status: final
created: 2026-11-27
updated: 2026-11-28
---

# PRD: motoMandado

## 0. Propósito del documento

Este PRD define qué debe hacer el **prototipo** de motoMandado. Lo escribe Eric para construirlo él mismo con Claude Code, y sirve como entrada para la arquitectura y las épicas. Se basa en el [brief](../02-brief/brief.md) y en la [idea forjada](../01-idea-forjada/forged-idea.md), sin repetirlos.

Los términos del §3 Glosario se usan siempre igual. Los requisitos (FR) tienen numeración global y estable. El detalle técnico vive en [addendum.md](addendum.md).

## 1. Visión

motoMandado permite pedir un Envío en moto de un punto A a un punto B dentro de Puerto Iguazú. El Cliente indica Origen y Destino, ve el Precio, confirma y sigue al Motociclista en el mapa hasta la entrega. Del otro lado, Motociclistas independientes reciben Ofertas cercanas y cobran su Ganancia.

Los **Comercios** son el segmento principal: aportan el volumen diario que mantiene a los Motociclistas conectados, y pagan con cuenta corriente mensual y factura. Los **Particulares** usan la misma red y pagan cada Envío con Mercado Pago. En las Franjas críticas se cobra un Recargo que va completo al Motociclista.

La tecnología se puede copiar. La defensa realista es **llegar primero y armar la red local** de Comercios y Motociclistas que confían en el servicio, en una ciudad donde hoy no operan PedidosYa, Uber ni otras plataformas grandes.

## 2. Usuarios

### 2.1 Trabajos por resolver (JTBD)
- **Comercio:** "Cuando vendo algo para entregar, quiero que salga ya, saber dónde está, no depender de que mi cadete esté libre y saber cuánto gasto por mes."
- **Particular:** "Cuando necesito mandar algo y no puedo salir, quiero resolverlo en minutos y saber que llegó."
- **Motociclista:** "Quiero ganar plata con mi moto cuando yo elija, saber cuánto gano antes de aceptar y cobrar sin vueltas."
- **Eric (constructor):** "Quiero recorrer el ciclo completo de producto y tener algo funcionando para mostrar a Comercios reales."

### 2.2 No usuarios (v1)
- Personas fuera de Puerto Iguazú.
- Comercios que buscan una tienda online, un catálogo o un menú.
- Clientes que necesitan que el Motociclista compre algo por ellos.

### 2.3 Recorridos clave

- **UJ-1. Graciela despacha una venta de la farmacia un sábado a la noche.**
  Graciela está sola en el mostrador y una señora pidió un remedio por teléfono. Abre motoMandado (ya tiene sesión iniciada); su farmacia aparece como Origen y ella escribe la dirección y el teléfono de la señora, que es la Destinataria. Ve el Precio con el Recargo de Franja crítica y confirma; como tiene cuenta corriente, no paga en ese momento. Le llega el PIN de entrega y se lo dicta a la señora por teléfono. En dos minutos un Motociclista acepta y Graciela lo ve acercarse en el mapa. El Motociclista marca "Retirado", llega, la señora le dice el PIN y el Envío pasa a "Entregado". **Caso borde:** nadie acepta en 10 minutos; el Envío se cancela solo y Graciela recibe un aviso.

- **UJ-2. Tito toma Envíos cerca suyo un viernes a la noche.**
  Tito se registró con su DNI y su CVU. Se pone Disponible y le llega una Oferta: retiro a 1,2 km, entrega a 3 km, gana $X con Plus de Franja crítica. Acepta, va al Origen, marca "Retirado", llega al Destino, ingresa el PIN que le da la Destinataria y marca "Entregado". Su Ganancia queda registrada para transferir a su CVU. **Caso borde:** se le pincha la goma después de aceptar; cancela, el Envío vuelve a "Buscando" y la cancelación suma a su contador.

- **UJ-3. Lucía manda unas llaves a su casa desde la oficina.**
  Lucía crea una cuenta de Particular, pide un Envío de la oficina a su casa (donde la espera su pareja como Destinatario), paga con Mercado Pago y sigue el Envío. Cuando llega le aparece "Entregado" con la hora.

## 3. Glosario

- **Cliente:** quien pide un Envío y responde por su pago. Es un **Comercio** o un **Particular**.
- **Comercio:** Cliente con cuenta de negocio (nombre, dirección, CUIT y condición frente al IVA). Paga con **Cuenta corriente**.
- **Particular:** Cliente persona. Paga cada Envío con Mercado Pago.
- **Cuenta corriente:** modalidad de pago del Comercio: los Envíos se acumulan y se pagan a fin de mes contra factura emitida por fuera de la app.
- **Destinatario:** persona que recibe el paquete en el Destino. Puede ser el mismo Cliente o un tercero.
- **Motociclista:** persona registrada con DNI y CVU/CBU que acepta y realiza Envíos.
- **Disponible:** estado del Motociclista en que recibe Ofertas y comparte su ubicación. Un Motociclista con un Envío activo no recibe Ofertas.
- **Envío:** traslado de un paquete desde un **Origen** a un **Destino**, pedido por un Cliente y realizado por un Motociclista. Cada Motociclista tiene como máximo un Envío activo.
- **Oferta:** aviso a un Motociclista Disponible de que hay un Envío en "Buscando" dentro del **Radio de búsqueda**.
- **Radio de búsqueda:** distancia al Origen dentro de la cual se envían Ofertas. Es configurable y se amplía durante la búsqueda.
- **Origen / Destino:** direcciones con ubicación en el mapa dentro de la **Zona de servicio**.
- **Zona de servicio:** área de Puerto Iguazú donde se aceptan Envíos.
- **Precio:** monto total del Envío. Precio base = máximo entre el **Precio mínimo** y tarifa por km × distancia. Precio = Precio base + Recargo.
- **Franja crítica:** horarios configurados (por ejemplo, noches y fines de semana) en que se aplica Recargo.
- **Recargo:** monto extra en Franja crítica. Va completo al Motociclista como **Plus**.
- **Comisión:** porcentaje del Precio base que queda para la plataforma.
- **Ganancia del motociclista:** Precio base − Comisión + Plus.
- **Cargo de cancelación:** monto fijo que paga el Cliente si cancela después de que un Motociclista aceptó. Va completo al Motociclista.
- **PIN de entrega:** código de 4 dígitos que se genera cuando el Envío entra en "Buscando". El Cliente se lo pasa al Destinatario, y el Motociclista lo ingresa para confirmar la entrega.
- **Administrador:** Eric. Configura valores, ve todos los Envíos y resuelve incidencias.

### 3.1 Estados del Envío

| Desde | Hacia | Quién o qué lo dispara |
|---|---|---|
| (nuevo) | Buscando | Pago aprobado (Particular) o confirmación (Comercio) |
| Buscando | Aceptado | Un Motociclista acepta la Oferta |
| Buscando | Cancelado | El Cliente cancela, o pasan 10 min sin aceptación |
| Aceptado | Buscando | El Motociclista cancela |
| Aceptado | Cancelado | El Cliente cancela (con Cargo de cancelación) |
| Aceptado | Retirado | El Motociclista marca "Retirado" en el Origen |
| Retirado | Entregado | El Motociclista ingresa el PIN de entrega correcto |
| Retirado | No entregado | El Motociclista no puede entregar y devuelve el paquete al Origen |
| Cualquiera | Cualquiera | El Administrador fuerza el estado (incidencias) |

Entregado, Cancelado y No entregado son estados finales.

## 4. Funcionalidades

### 4.1 Cuentas y registro

#### FR-1: Registro de Cliente
Un Cliente puede registrarse como Comercio o Particular con email o teléfono. Cubre UJ-1 y UJ-3.
- El Comercio carga nombre, dirección (Origen por defecto), CUIT y condición frente al IVA.
- El Particular carga nombre y contacto.

#### FR-2: Registro de Motociclista
Cualquier persona puede registrarse como Motociclista cargando nombre, DNI (número y foto), teléfono y CVU/CBU. Cubre UJ-2.
- No recibe Ofertas sin DNI y CVU/CBU cargados.
- En el prototipo no hay verificación automática de identidad; el Administrador puede suspender (FR-15).

### 4.2 Pedir un Envío

#### FR-3: Crear Envío
Un Cliente puede crear un Envío indicando Origen, Destino, descripción breve del paquete y nombre y teléfono del Destinatario. Cubre UJ-1 y UJ-3.
- Si Origen o Destino quedan fuera de la Zona de servicio, la app lo indica y no deja continuar.
- Un Comercio con su Origen por defecto puede crear un Envío en 60 segundos o menos.

#### FR-4: Calcular Precio
Antes de confirmar, el sistema calcula el Precio según el §3: distancia por calle entre Origen y Destino, Precio mínimo y Recargo si la hora actual cae en una Franja crítica.
- El Cliente ve el desglose: Precio base, Recargo (si aplica) y total.

#### FR-5: Pago del Particular con Mercado Pago
El Particular paga el Precio con Mercado Pago al confirmar. El Envío entra en "Buscando" solo con el pago aprobado.
- Si el pago falla o se rechaza, el Envío no se crea y el Particular puede reintentar.
- Prototipo: Mercado Pago en modo de prueba (sandbox).

#### FR-16: Cuenta corriente del Comercio
El Comercio confirma el Envío sin pagar en ese momento; el Envío entra en "Buscando" y su Precio se suma a la Cuenta corriente del mes. Cubre UJ-1.
- El Administrador puede ver el total por Comercio y mes, y marcarlo como facturado y como pagado.
- La factura se emite por fuera de la app durante el piloto.

### 4.3 Asignación

#### FR-6: Ofertas a Motociclistas cercanos
Cuando un Envío está en "Buscando", el sistema manda una Oferta a cada Motociclista Disponible dentro del Radio de búsqueda (inicial configurable, por ejemplo 2 km). La Oferta muestra la distancia al Origen, la distancia del Envío y la Ganancia del motociclista, Plus incluido. Cubre UJ-2.
- El primero que acepta se queda con el Envío. Si dos aceptan a la vez, solo uno lo obtiene y el otro recibe "ya fue tomado".
- El Radio de búsqueda se amplía cada 3 minutos mientras el Envío siga en "Buscando".

#### FR-7: Disponibilidad del Motociclista
El Motociclista puede marcarse Disponible o No disponible. Solo los Disponibles sin Envío activo reciben Ofertas. Mientras está Disponible o tiene un Envío activo, la app comparte su ubicación.

#### FR-17: Avisos
- El Motociclista recibe cada Oferta como notificación con sonido.
- El Cliente recibe un aviso con cada cambio de estado.
- Prototipo: notificaciones web (Web Push). Si no están disponibles, se avisa con sonido mientras la app está abierta.

### 4.4 Seguimiento y entrega

#### FR-8: Seguimiento en tiempo real
Desde "Aceptado" hasta un estado final, el Cliente ve en el mapa la ubicación del Motociclista y el estado del Envío. Cubre UJ-1 y UJ-3.
- La ubicación se actualiza al menos cada 15 segundos con la app del Motociclista abierta.

#### FR-9: Confirmar retiro y entrega
El Motociclista marca "Retirado" en el Origen y "Entregado" en el Destino ingresando el PIN de entrega.
- Con un PIN incorrecto no se puede marcar "Entregado".
- Si el Destinatario no tiene el PIN, el Motociclista puede llamar al Cliente desde la app.

#### FR-18: No entregado
Si el Destinatario no está o no hay PIN después de llamar al Cliente, el Motociclista marca "No entregado" y devuelve el paquete al Origen.
- El Cliente paga el Precio completo, porque el recorrido se hizo. El Motociclista cobra su Ganancia.
- El Administrador ve los Envíos "No entregado" para hacerles seguimiento.

### 4.5 No aceptación y cancelaciones

#### FR-10: Sin Motociclista disponible
Si nadie acepta en 10 minutos, el Envío pasa a "Cancelado". Si es de un Particular, se reembolsa el pago completo; si es de un Comercio, no se suma a su Cuenta corriente. En ambos casos se avisa al Cliente.

#### FR-11: Cancelación del Cliente
- En "Buscando": gratis, con reembolso total o sin cargo en la Cuenta corriente.
- En "Aceptado": se cobra solo el Cargo de cancelación, que va al Motociclista.
- En "Retirado" o después: no se puede cancelar desde la app.

#### FR-12: Cancelación del Motociclista
El Motociclista puede cancelar un Envío en "Aceptado". El Envío vuelve a "Buscando" sin costo para el Cliente.
- Cada cancelación suma a un contador. Con 3 cancelaciones en 7 días, el Motociclista queda suspendido 24 h.

### 4.6 Liquidación e historial

#### FR-13: Liquidación
El sistema registra, por cada Envío "Entregado" o "No entregado", la Comisión y la Ganancia del motociclista, y por cada Cargo de cancelación, el monto para el Motociclista.
- En el prototipo, la Ganancia queda "pendiente de transferir" y el Administrador la marca como transferida al CVU/CBU del Motociclista.

#### FR-14: Historial
- **Cliente:** ve sus Envíos con fecha, Origen, Destino, Precio y estado, y puede descargar un comprobante no fiscal por Envío.
- **Comercio:** además ve su gasto del mes en curso y de meses anteriores.
- **Motociclista:** ve sus Envíos y su Ganancia por día y por semana.

### 4.7 Administración

#### FR-15: Configuración y monitoreo
El Administrador puede:
- configurar la tarifa por km, el Precio mínimo, las Franjas críticas, el Recargo, el porcentaje de Comisión, el Cargo de cancelación, el Radio de búsqueda y la Zona de servicio;
- ver todos los Envíos y forzar su estado ante incidencias;
- suspender o reactivar Motociclistas;
- marcar Ganancias como transferidas y Cuentas corrientes como facturadas y pagadas.

## 5. No objetivos
- No es una tienda, catálogo ni app de delivery de comida con menú.
- El Motociclista no compra por el Cliente ni maneja dinero del producto.
- No hay cadetes con turno ni sueldo.
- La app no emite facturas fiscales (ARCA/AFIP); en el piloto la factura a Comercios se hace por fuera.
- No opera fuera de Puerto Iguazú.

## 6. Alcance del prototipo

**Incluido:** FR-1 a FR-18, en una PWA móvil con vista Cliente (con historial y gasto mensual para Comercios), vista Motociclista y panel de Administrador. Mercado Pago en modo de prueba.

**Fuera del prototipo:**
- Factura fiscal dentro de la app.
- Split automático de pagos.
- Verificación automática de identidad.
- Calificaciones.
- Apps nativas.
- Seguimiento con la app en segundo plano.
- Compras por encargo.
- Varias ciudades.

## 7. Requisitos no funcionales
- **Móvil primero:** usable con una mano en un teléfono Android de gama media y con datos móviles.
- **Simplicidad:** crear un Envío en 60 segundos o menos (FR-3).
- **Seguridad:** las fotos de DNI y los CVU/CBU solo los ve el Administrador. No se guardan datos de tarjetas, porque los maneja Mercado Pago.
- **Idioma:** español rioplatense.

## 8. Supuestos de negocio y regla de validación

El prototipo se construye para probar estos supuestos. **Antes de construir más allá del prototipo, Eric habla con 10 Comercios y 5 Motociclistas de Puerto Iguazú.**

1. **Volumen cedido:** unos 10 Comercios le pasan unos 5 Envíos por día cada uno a motoMandado. Lo mide SM-4.
2. **Disponibilidad de Motociclistas:** hay suficientes Motociclistas Disponibles, también en Franja crítica. Lo mide SM-3.
3. **Economía:** la Comisión deja un ingreso razonable con el volumen de una ciudad chica y con estacionalidad (flores en fechas especiales, helados en verano).
4. **Marco legal:** qué se exige a los Motociclistas (seguro, monotributo) y qué riesgo conserva la plataforma.

## 9. Riesgos
- **Legal:** el vínculo con Motociclistas independientes y la responsabilidad de la plataforma no están resueltos. Hay que consultarlo antes de operar con Envíos reales.
- **Confianza:** con registro abierto, un Motociclista desconocido podría quedarse con un paquete. El DNI con foto, el PIN de entrega y la suspensión lo mitigan en parte.
- **Pagos:** usar Mercado Pago como marketplace y cobrar Comisión puede requerir condiciones específicas, a verificar en la arquitectura.
- **Cobro a Comercios:** la Cuenta corriente implica riesgo de impago a fin de mes.
- **Competencia:** si el mercado se valida, una plataforma grande puede entrar; la red local construida primero es la única defensa.

## 10. Métricas de éxito

**Principales**
- **SM-1:** el flujo completo (FR-3 a FR-9, FR-16 y FR-18) funciona de punta a punta con datos y pagos de prueba.
- **SM-2a:** 10 Comercios y 5 Motociclistas entrevistados, y al menos 3 Comercios dispuestos a probar el prototipo.
- **SM-2b:** al menos 3 Comercios usan el prototipo con Envíos reales. Condicionado a resolver el cobro real y la consulta legal (§11, preguntas 3 y 5).

**Secundarias**
- **SM-3:** porcentaje de Envíos aceptados en menos de 5 minutos, total y en Franja crítica. Valida FR-6 y FR-10.
- **SM-4:** Envíos por Comercio por día, comparado con el supuesto de 5. Valida el supuesto 1.

**Contramétricas**
- **SM-C1:** cancelaciones automáticas por falta de Motociclista. Si se fuerza SM-3 subiendo el Recargo, los Comercios podrían irse por precio.
- **SM-C2:** cancelaciones de Motociclistas. Penalizar demasiado ahuyenta a los Motociclistas en una ciudad chica.

## 11. Preguntas abiertas
1. ¿Qué porcentaje de Comisión y qué tarifa por km? Hay que fijarlos comparando con las cadeterías locales.
2. ¿Qué horarios son Franja crítica y cuánto es el Recargo? ¿Hace falta Recargo en fechas especiales (San Valentín, Día de la Madre)?
3. ¿Se puede repartir el pago automáticamente con Mercado Pago, o se transfiere a mano? ¿Cómo se cobra en el piloto con Envíos reales?
4. ¿Quién factura al Comercio: la plataforma por el total o el Motociclista por su parte?
5. ¿Hay que exigir seguro o monotributo antes de operar con Envíos reales?
6. ¿Calificaciones de Motociclistas y Clientes en una segunda etapa?
7. ¿Puede un Comercio pedir Envíos por WhatsApp o teléfono además de por la app?
8. ¿Hay límites de tamaño o peso del paquete?
