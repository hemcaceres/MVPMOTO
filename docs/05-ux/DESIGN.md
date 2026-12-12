---
name: motoMandado
description: Envíos en moto en Puerto Iguazú. Directo como Uber, con identidad de la selva misionera y un coatí como símbolo.
status: final
created: '2026-11-28'
updated: '2026-11-28'
colors:
  surface-base: '#FFFFFF'
  surface-raised: '#F4F6F2'
  ink-primary: '#121A14'
  ink-secondary: '#5B665D'
  ink-disabled: '#A8B0A9'
  border-hairline: '#E2E6E0'
  action-primary: '#121A14'
  on-action-primary: '#FFFFFF'
  brand-tierra: '#B3401F'
  brand-selva: '#1E5631'
  brand-ocre: '#E8A317'
  status-success: '#1E5631'
  status-warning: '#E8A317'
  on-status-warning: '#121A14'
  status-error: '#A1122B'
  map-route: '#B3401F'
  surface-base-dark: '#0E1410'
  surface-raised-dark: '#18211B'
  ink-primary-dark: '#EEF2EC'
  ink-secondary-dark: '#A3AFA5'
  ink-disabled-dark: '#56615A'
  border-hairline-dark: '#2A352D'
  action-primary-dark: '#EEF2EC'
  on-action-primary-dark: '#0E1410'
  brand-tierra-dark: '#E0734F'
  brand-selva-dark: '#5FAF7A'
  status-error-dark: '#F2788A'
typography:
  display:
    fontFamily: 'Roboto, system-ui, sans-serif'
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: 'Roboto, system-ui, sans-serif'
    fontSize: 20px
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: 'Roboto, system-ui, sans-serif'
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: 'Roboto, system-ui, sans-serif'
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.2
  meta:
    fontFamily: 'Roboto, system-ui, sans-serif'
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.4
  price:
    fontFamily: 'Roboto, system-ui, sans-serif'
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1.1
  pin:
    fontFamily: 'Roboto Mono, ui-monospace, monospace'
    fontSize: 40px
    fontWeight: 700
    letterSpacing: 0.3em
rounded:
  sm: 8px
  md: 12px
  lg: 20px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 24px
  '6': 32px
  margin-mobile: 16px
  tap-min: 48px
  tap-rider: 56px
components:
  button-primary:
    background: '{colors.action-primary}'
    color: '{colors.on-action-primary}'
    rounded: '{rounded.md}'
    height: 56px
    typography: '{typography.label}'
  button-secondary:
    background: '{colors.surface-raised}'
    color: '{colors.ink-primary}'
    rounded: '{rounded.md}'
    height: 48px
  button-rider-action:
    background: '{colors.action-primary}'
    color: '{colors.on-action-primary}'
    rounded: '{rounded.md}'
    height: 64px
    typography: '{typography.title}'
  bottom-sheet:
    background: '{colors.surface-base}'
    rounded: '{rounded.lg}'
    padding: '{spacing.4}'
  status-chip:
    rounded: '{rounded.full}'
    typography: '{typography.meta}'
  recargo-badge:
    background: '{colors.status-warning}'
    color: '{colors.on-status-warning}'
    rounded: '{rounded.full}'
  map-marker-moto:
    color: '{colors.brand-tierra}'
  map-marker-destino:
    color: '{colors.ink-primary}'
---

## Brand & Style

motoMandado se usa en el mostrador de una farmacia un sábado a la noche y arriba de una moto bajo el sol de Misiones. La interfaz es **directa como Uber**: el mapa ocupa la pantalla, hay una sola acción principal a la vista, alto contraste y nada que distraiga del próximo paso.

La identidad sale de la selva. El **coatí** es el símbolo de la marca: curioso, rápido y conoce todos los caminos. La paleta toma la **tierra colorada** de Misiones, el **verde selva** y el **ocre** del pelaje del coatí y del sol. La marca aparece en el logo, el marcador de la moto, la línea de la ruta y las ilustraciones de los estados vacíos. Nunca compite con la acción principal.

El coatí se usa como logo (silueta simple) y en ilustraciones planas para estados vacíos, búsqueda de moto y entrega exitosa. No hay mascota animada ni personaje con diálogos.

## Colors

- **Blanco (`#FFFFFF`)** y **Superficie elevada (`#F4F6F2`, blanco verdoso)** son los fondos del modo claro. La superficie elevada se usa para hojas inferiores y campos.
- **Tinta selva (`#121A14`)** es el texto principal y el **botón principal**, al estilo Uber. Es un negro con un toque verde que lo vincula con la marca sin perder contraste.
- **Tierra colorada (`#B3401F`)** es el color de la marca: logo, marcador de la moto en el mapa y línea de la ruta. No se usa para errores ni para botones.
- **Verde selva (`#1E5631`)** indica éxito: "Entregado", ganancia acreditada, Motociclista Disponible.
- **Ocre (`#E8A317`)** marca la **Franja crítica**: insignia de Recargo y Plus. Siempre lleva texto en tinta encima, nunca texto blanco.
- **Error (`#A1122B`, carmín)** es distinto de la tierra colorada a propósito. Siempre va acompañado de un ícono y de texto.
- **Modo oscuro:** tokens `-dark`, pensados para Motociclistas de noche. Sigue la configuración del sistema.

Contraste verificado con texto normal (AA, 4.5:1 o más): tinta sobre blanco, blanco sobre tinta, blanco sobre tierra colorada (unos 5.7:1), blanco sobre verde selva (unos 8:1) y tinta sobre ocre (unos 8:1).

## Typography

Una sola familia: **Roboto**, la tipografía del sistema en Android. No hay que descargarla, algo que importa en un Android de gama media con datos móviles. La escala respeta el tamaño de letra del sistema.

- `display` se usa solo para el título de la pantalla de inicio.
- `price` se usa para el Precio y la Ganancia: es el número que más importa en cada decisión.
- `pin` es monoespaciada, grande y espaciada, para dictar o leer el PIN de entrega sin confundir dígitos.
- No se usan mayúsculas sostenidas, salvo en las insignias de estado cortas.

## Layout & Spacing

Escala de 4, 8, 12, 16, 24 y 32 px, con un margen móvil de 16 px. El esquema es siempre **el mapa a pantalla completa con una hoja inferior** que contiene el paso actual. Una sola columna.

El área de toque mínima es de 48 px (`tap-min`). En la vista Motociclista es de **56 px o más** (`tap-rider`): se usa con una mano, con guantes y en movimiento.

El panel de Administrador es la única vista pensada también para pantalla ancha: usa tablas con un ancho máximo de 1200 px.

## Elevation & Depth

La única elevación es la **hoja inferior** sobre el mapa: una sombra suave hacia arriba que la separa del mapa. Las tarjetas dentro de la hoja se distinguen por tono (`surface-raised`), no por sombra.

## Shapes

- `rounded/md` (12 px): botones, campos y tarjetas.
- `rounded/lg` (20 px): solo las esquinas superiores de la hoja inferior.
- `rounded/full`: insignias de estado y de Recargo, y el interruptor de disponibilidad.

## Components

- **Botón principal:** fondo de tinta y texto blanco, 56 px de alto, ocupa todo el ancho de la hoja. Hay **uno solo por pantalla**.
- **Botón de acción del Motociclista:** 64 px de alto, con texto `title` ("Retiré el paquete", "Entregar"). Ocupa todo el ancho, abajo, al alcance del pulgar.
- **Hoja inferior:** superficie blanca con esquinas superiores redondeadas y un tirador. Puede estar a media altura o expandida.
- **Insignia de estado:** forma de píldora. Buscando en gris, Aceptado y Retirado en tinta, Entregado en verde selva, Cancelado y No entregado en gris con texto.
- **Insignia de Recargo:** píldora ocre con el texto "Recargo +$X" (Cliente) o "Plus +$X" (Motociclista). No nombra el horario, porque una Franja crítica puede ser de día (ver `ERR-F02-04`).
- **Desglose de precio:** filas con la etiqueta en `ink-secondary` y el monto alineado a la derecha. El total va en `price`.
- **Campo PIN:** cuatro casillas grandes en `pin`, que abren el teclado numérico.
- **Marcador de moto:** círculo de tierra colorada con la silueta del coatí sobre una moto, orientado según el rumbo.
- **Ilustraciones del coatí:** planas, en tierra, selva y ocre. Se usan en estados vacíos, al buscar Motociclista y al confirmar una entrega.

## Do's and Don'ts

| Do | Don't |
|---|---|
| Una sola acción principal en tinta por pantalla | Varios botones de colores compitiendo |
| Mapa a pantalla completa con hoja inferior | Formularios largos a pantalla completa |
| Tierra colorada solo para marca, moto y ruta | Tierra colorada para errores o botones |
| Ocre siempre con texto en tinta | Texto blanco sobre ocre |
| Coatí en estados vacíos y momentos clave | Coatí en cada pantalla o animado sin parar |
| Botones de 56 px o más en la vista Motociclista | Controles chicos o gestos finos para quien maneja |
| Fuente del sistema (Roboto) | Tipografías descargadas que pesan en datos móviles |
