---
name: motoMandado
status: final
created: '2026-11-28'
updated: '2026-11-28'
sources:
  - ../03-prd/prd.md
  - ../04-arquitectura/ARCHITECTURE-SPINE.md
---

# motoMandado — Experience Spine

## Foundation

- **Forma:** PWA móvil para Android de gama media, que se instala desde el navegador.
- **Vistas:** Cliente (Comercio o Particular), Motociclista y Administrador.
- **Sistema de UI:** **shadcn/ui + Tailwind**, que ya trae el starter de Next.js + Supabase. DESIGN.md define solo lo que cambia respecto a ese sistema, y este documento solo el comportamiento.
- **Términos:** se usan los del glosario del PRD (Envío, Cliente, Motociclista, Destinatario, Oferta, Precio, Recargo, Plus, PIN de entrega). En pantalla se escriben en minúscula, salvo al inicio de una frase.

## Information Architecture

**Acceso (todos los roles)**

| Pantalla | Se llega desde | Para qué |
|---|---|---|
| Ingresar | Primer uso o sesión cerrada | Email y código (OTP) |
| Elegir rol | Primer ingreso | "Tengo un comercio", "Quiero mandar algo" o "Quiero repartir" |
| Alta de Comercio / Particular / Motociclista | Elegir rol | Datos de FR-1 y FR-2. El Motociclista además saca foto del DNI y carga su CVU/CBU. |

**Cliente**

| Pantalla | Se llega desde | Para qué |
|---|---|---|
| Inicio | Al abrir la app | Mapa con el Origen por defecto. La hoja dice "¿A dónde lo llevamos?". Muestra el Envío activo, si hay uno. |
| Nuevo Envío | Inicio | Destino (autocompletado y destinos recientes), qué es (chips), Destinatario (nombre y teléfono) |
| Confirmar | Nuevo Envío | Desglose del Precio, insignia de Recargo, botón "Pedir moto" |
| Pago (Mercado Pago) | Confirmar, solo Particular | Checkout externo y vuelta a Seguimiento |
| Seguimiento | Confirmar, Inicio o aviso | Estado, mapa con la moto, PIN de entrega, llamar al Motociclista, cancelar |
| Mis envíos | Pestaña | Historial y comprobante (FR-14) |
| Gasto del mes | Pestaña, solo Comercio | Total del mes, meses anteriores y estado de la factura (FR-14, FR-16) |
| Cuenta | Pestaña | Datos, salir |

Pestañas inferiores: **Inicio · Mis envíos · (Gasto) · Cuenta**.

→ Maquetas de referencia: [Inicio y Nuevo Envío](mockups/key-cliente-inicio.html), [Confirmar](mockups/key-cliente-confirmar.html), [Seguimiento](mockups/key-cliente-seguimiento.html). Los montos son de ejemplo. Si una maqueta contradice este documento o DESIGN.md, mandan los documentos.

**Motociclista**

| Pantalla | Se llega desde | Para qué |
|---|---|---|
| Inicio | Al abrir la app | Mapa e interruptor grande **Disponible / No disponible** |
| Oferta | Push o Realtime | Hoja a pantalla completa: distancia al Origen, distancia del Envío, Ganancia (con Plus), botones **Aceptar** y **Pasar** |
| Envío activo | Aceptar | Pasos: ir al Origen, "Retiré el paquete", ir al Destino, ingresar PIN, "Entregar". También "Llamar al cliente", "No pude entregar" y "Cancelar". |
| Ganancias | Pestaña | Por día y por semana, pendiente y transferido |
| Cuenta | Pestaña | Datos, CVU/CBU, estado de suspensión |

Pestañas inferiores: **Inicio · Ganancias · Cuenta**. Mientras hay un Envío activo se ocultan y queda solo el Envío activo.

→ Maquetas de referencia: [Oferta e Inicio](mockups/key-motociclista-oferta.html), [Envío activo y Entregado](mockups/key-motociclista-envio-activo.html).

**Administrador** (web, también en escritorio)

| Pantalla | Para qué |
|---|---|
| Envíos | Tabla con filtro por estado. En el detalle se puede forzar el estado (FR-15). |
| Motociclistas | Lista, ver DNI, suspender o reactivar |
| Liquidaciones | Ganancias por transferir y Cuentas corrientes por facturar o cobrar |
| Configuración | Todos los valores de `config`. La Zona de servicio se dibuja en un mapa. |

Navegación lateral en escritorio y menú en móvil.

## Voice and Tone

Textos breves, con voseo rioplatense. La marca vive en DESIGN.md.

| Do | Don't |
|---|---|
| "¿A dónde lo llevamos?" | "Ingrese la dirección de destino" |
| "Buscando moto cerca…" | "Procesando su solicitud" |
| "Tito va para la farmacia." | "Repartidor asignado" |
| "Dale este PIN a quien recibe: 4821" | "Código de verificación de entrega" |
| "Franja nocturna +$X" | "Recargo por tarifa dinámica" |
| "No encontramos moto. Te devolvimos la plata." | "Error: timeout de asignación" |
| "El precio cambió. Revisalo antes de pedir." | "PRECIO_CAMBIO" |
| Frases cortas, el nombre de la persona, montos claros | Tecnicismos, signos de exclamación, códigos de error visibles |

## Component Patterns

El aspecto visual está en `DESIGN.md.Components`.

| Componente | Uso | Reglas de comportamiento |
|---|---|---|
| Hoja inferior | Todas las pantallas con mapa | Siempre muestra el paso actual. A media altura por defecto; se expande para formularios. |
| Autocompletado de dirección | Nuevo Envío | Primero muestra los **destinos recientes**. Sugerencias desde la tercera letra. Después se puede arrastrar el pin en el mapa, y lo que se guarda es el punto final. |
| Chips "¿Qué es?" | Nuevo Envío | Remedio, Flores, Repuesto, Comida, Otro. Se elige uno solo; rellena la descripción, que se puede editar. |
| Destinatario | Nuevo Envío | Nombre y teléfono, con atajo "Soy yo" para el Particular. |
| Desglose de precio | Confirmar | El Precio se recotiza al abrir. Si hay Recargo, muestra la insignia ocre. |
| Interruptor Disponible | Motociclista | Al activarlo pide permiso de ubicación y de notificaciones si faltan. Sin permiso de ubicación no se activa. |
| Hoja de Oferta | Motociclista | Ocupa toda la pantalla, con sonido y vibración. Si otro Motociclista la toma, muestra "Ya la tomó otro" y se cierra. |
| Botón de acción del Motociclista | Envío activo | Pide confirmación con un segundo toque ("¿Confirmás el retiro?"). No hay gestos de deslizar. |
| Campo PIN | Entregar | Abre el teclado numérico. Tras un intento fallido muestra "PIN incorrecto. Te quedan N intentos." |
| Insignia de estado | Seguimiento, historial y Administrador | Un color por estado, según DESIGN.md. |

## State Patterns

| Estado | Pantalla | Tratamiento |
|---|---|---|
| Buscando | Seguimiento | Coatí ilustrado y "Buscando moto cerca…". Se ve el tiempo transcurrido y el botón "Cancelar" (gratis). |
| Sin moto (expiró) | Seguimiento | "No encontramos moto. Te devolvimos la plata." Para el Comercio: "No se cobró nada." Botón "Volver a pedir". |
| Aceptado | Seguimiento | "Tito va para el origen" con la moto en el mapa. Si cancela el Cliente, se le avisa del Cargo de cancelación antes de confirmar. |
| Retirado | Seguimiento | "Tito va para el destino" con el PIN visible. No se puede cancelar. |
| Entregado | Seguimiento | Coatí festejando y "Entregado a las 22:14". Botón "Listo". |
| No entregado | Seguimiento | "No se pudo entregar. Tito vuelve con el paquete." |
| Pago pendiente | Al volver de Mercado Pago | "Estamos confirmando tu pago…" hasta que lo confirma el webhook. |
| Precio cambió | Confirmar | Mensaje en línea con el nuevo Precio. Hay que tocar "Pedir moto" de nuevo. |
| Fuera de zona | Nuevo Envío | "Por ahora llegamos solo dentro de Puerto Iguazú." El botón queda deshabilitado. |
| PIN bloqueado | Motociclista | "Llamá al cliente o marcá 'No pude entregar'." |
| Suspendido | Motociclista, Inicio | Interruptor deshabilitado y "Podés volver a conectarte a las HH:MM." |
| Sin ubicación | Motociclista, Inicio | Explica por qué hace falta y cómo activarla. |
| Sin conexión | Todas | Franja superior "Sin conexión. Reintentando…". No se pierde lo escrito. |
| Primer uso del Cliente | Inicio | Coatí y "Pedí tu primer envío en menos de un minuto." |
| Sin envíos | Mis envíos y Ganancias | Coatí con un texto que lleva a Inicio. |

## Interaction Primitives

- Tocar para actuar. Hay una sola acción principal por pantalla.
- La hoja inferior se arrastra para expandir o contraer.
- Arrastrar el pin del mapa para ajustar una dirección.
- Llamar con `tel:` desde Seguimiento y desde el Envío activo.
- **Prohibido:** carruseles, gestos de deslizar para confirmar en la vista Motociclista, ventanas emergentes en cascada (como máximo un diálogo) y pedir permisos al abrir la app.
- Las notificaciones se piden cuando corresponde: al Motociclista al activar Disponible, y al Cliente después de su primer Envío.
- Instalación: después del primer Envío completado, la app sugiere "Agregá motoMandado a tu pantalla de inicio".

## Accessibility Floor

El contraste visual está en DESIGN.md.

- Áreas de toque de 48 px o más, y de 56 a 64 px en la vista Motociclista.
- Respeta el tamaño de letra del sistema sin cortar botones ni montos.
- Lectores de pantalla (TalkBack): cada control tiene nombre y estado, y los cambios de estado del Envío se anuncian.
- El estado nunca se comunica solo con color: siempre hay texto.
- Con "Reducir movimiento" activado, las ilustraciones del coatí quedan estáticas.
- Uso al sol: los textos importantes (Precio, PIN, dirección) van en tinta sobre blanco y nunca en gris claro.

## Inspiration & Anti-patterns

- **De Uber:** mapa a pantalla completa con hoja inferior, una sola acción principal, Precio antes de pedir y nombre del conductor con la moto en el mapa.
- **De Mercado Pago:** desglose de montos claro y comprobante descargable.
- **Rechazado: catálogo o menú al estilo PedidosYa.** motoMandado lleva lo que el Comercio ya vendió.
- **Rechazado: tarifa dinámica opaca.** El Recargo de la Franja crítica siempre se muestra con su nombre y su monto.

## Responsive & Platform

- Cliente y Motociclista están pensados para móvil. En pantallas anchas se centran con un ancho máximo de 480 px.
- El Administrador es adaptable y está pensado para usarse también en escritorio.
- El seguimiento de ubicación funciona con la app abierta (ver arquitectura, AD-6). El Envío activo le recuerda al Motociclista: "Dejá la app abierta mientras repartís."

## Key Flows

### Flow 1 — Graciela despacha un remedio un sábado a la noche (UJ-1, meta: 60 segundos o menos)

1. Graciela abre motoMandado. Inicio muestra el mapa con su farmacia como Origen.
2. Toca "¿A dónde lo llevamos?" y escribe "Av. Vic". Elige la dirección y ajusta el pin.
3. Toca el chip **Remedio** y carga el nombre y el teléfono de la Destinataria.
4. En Confirmar ve el Precio y la insignia ocre "Franja nocturna +$X", y toca **Pedir moto**. Como tiene cuenta corriente, no paga.
5. Seguimiento muestra "Buscando moto cerca…" y el PIN. Graciela se lo dicta a la señora por teléfono.
6. **Clímax:** "Tito va para la farmacia", con la moto acercándose en el mapa.
7. Más tarde, "Entregado a las 22:14".

Falla: nadie acepta en 10 minutos. Aparece "No encontramos moto. No se cobró nada." y el botón "Volver a pedir".

### Flow 2 — Tito toma una Oferta un viernes a la noche (UJ-2)

1. Tito abre la app y activa **Disponible**.
2. Suena una Oferta: retiro a 1,2 km, Envío de 3 km, Ganancia $X con "Plus +$Y".
3. Toca **Aceptar**. El Envío activo le muestra la ruta al Origen.
4. En el Origen toca **Retiré el paquete** y confirma.
5. En el Destino la Destinataria le dice el PIN. Tito lo ingresa y toca **Entregar**.
6. **Clímax:** coatí festejando y "+$X a tus ganancias".

Falla: la Destinataria no está. Tito toca "Llamar al cliente", no consigue el PIN, toca "No pude entregar" y la app lo guía de vuelta al Origen.

### Flow 3 — Lucía manda unas llaves desde la oficina (UJ-3)

1. Lucía ingresa con su email y código, y elige "Quiero mandar algo".
2. Carga Origen (la oficina) y Destino (su casa), y como Destinatario el nombre y el teléfono de su pareja.
3. Confirma y paga con Mercado Pago. Al volver ve "Estamos confirmando tu pago…" y después "Buscando moto cerca…".
4. **Clímax:** "Entregado a las 13:05", con el comprobante para descargar.

### Flow 4 — Eric ajusta la Franja nocturna (FR-15)

1. En el panel, Configuración → Franjas críticas.
2. Cambia el horario de 21:00 a 20:00 y guarda.
3. **Clímax:** al cotizar a las 20:30, aparece la insignia de Recargo.
