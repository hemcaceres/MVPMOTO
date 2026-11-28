# Addendum: PRD motoMandado

Detalle técnico y de diseño para la arquitectura. No forma parte de los requisitos.

## Precio (ejemplo de fórmula)

```
precio_base = max(precio_minimo, tarifa_km × distancia_km)
recargo     = franja_critica ? recargo_configurado : 0
precio      = precio_base + recargo
comision    = precio_base × %comision
ganancia    = (precio_base − comision) + recargo
```

- Envío cancelado en "Aceptado": el Cliente paga solo el Cargo de cancelación, que va completo al Motociclista (sin Comisión).
- Envío "No entregado": se liquida igual que uno "Entregado".
- La distancia es por calle (servicio de rutas), no en línea recta.
- Todos los valores son configurables por el Administrador (FR-15). Con la inflación argentina, conviene no fijar montos en el código.

## Pagos

- **Mercado Pago Checkout Pro o Bricks** en modo de prueba para el prototipo.
- **Reembolsos** (FR-10, FR-11) por la API de reembolsos de Mercado Pago, totales o parciales.
- **Split automático:** Mercado Pago tiene un modelo marketplace (el vendedor vincula su cuenta y la plataforma cobra un `marketplace_fee`). Requeriría que cada Motociclista tenga cuenta de Mercado Pago, en lugar de solo CVU/CBU. Hay que evaluarlo en la arquitectura. El prototipo usa transferencia manual.

## Asignación

- Primera versión simple: ofrecer a todos los Motociclistas Disponibles dentro del Radio de búsqueda (por ejemplo, 2 km) y que gane el primero que acepta. Ampliar el Radio de búsqueda cada 3 minutos.
- Hay que resolver la carrera entre dos Motociclistas que aceptan a la vez (bloqueo o transacción).

## Ubicación y mapas

- Geolocalización del navegador (PWA), con actualización de la posición cada 10 a 15 segundos mientras el Motociclista está Disponible o tiene un Envío activo.
- La Zona de servicio se define como polígono.
- Limitación conocida: el navegador puede pausar la ubicación con la app en segundo plano, sobre todo en iOS.

## Notificaciones

- Las Ofertas al Motociclista y los avisos de cambio de estado al Cliente necesitan notificaciones push (Web Push) o, como alternativa simple, la app abierta más un sonido.
