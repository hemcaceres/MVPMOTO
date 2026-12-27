# F-21 — evidencia

Historia fechada de la feature. El estado vigente está en el [catálogo](../index.md).

## 2026-12-27 — Propuesta

- **Rol:** Leader + Analyst. **Agente:** Claude (hilo «Ocultar datos del viaje antes de aceptar»).
- **Salida:** spec y tareas de `F-21`.
- **Discovery (solo lectura en producción y en el código):**
  - `obtener_ofertas_cercanas` (`0023`) devuelve direcciones, coordenadas, distancias, duración, ganancia, Plus, franja crítica y paquete de la oferta pendiente; la hoja de Oferta los muestra.
  - Push `nueva_oferta` (`0018`) con `distancia_al_origen_m` en los datos.
  - `authenticated` puede leer `ofertas.distancia_al_origen_m` y `radio_aplicado_m`, y `envios.ganancia_motociclista_centavos` (política: motociclista asignado mientras `aceptado`/`retirado`).
  - `obtener_envio_activo_motociclista` (`0010`) devuelve ganancia y Plus; la pantalla los muestra como «Tu ganancia».
  - `config` remoto: `suspension_umbral_cancelaciones = 3`, `suspension_ventana_dias = 7`, `suspension_duracion_horas = 24`.
- **Búsqueda del pedido anterior:** las specs sólo recogen `F-16` P-06 (sin comisión ni precio del cliente). `F-03`, el PRD y la landing (`F-11`) dicen que el motociclista ve su ganancia antes de aceptar.

## 2026-12-27 — Aprobación

- `@hemcaceres` aprobó la spec con las recomendaciones de P-01..P-05 y pidió que la construya el equipo de Fernando; se suma al issue #114 (pedido de `F-20`).
