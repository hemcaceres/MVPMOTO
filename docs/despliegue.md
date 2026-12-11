# Despliegue del prototipo (F-09)

Guía reproducible para desplegar motoMandado en AWS Amplify Hosting con Supabase remoto ([F-09](../specs/F-09/spec.md), `DEC-16`). Ningún valor secreto va en este documento, en el repositorio, en el chat ni en la evidencia: se cargan sólo en las consolas.

> Estado: borrador. Por ahora cubre el spike `T-001`. Supabase remoto, servicios externos, bootstrap del Administrador, despacho, webhook, humo, rollback y costos se completan en `T-005`..`T-010`.

## Prerrequisitos

- Cuenta de AWS del equipo con permiso para crear apps de Amplify Hosting.
- Acceso de administrador a este repositorio en GitHub (Amplify instala su GitHub App para leerlo).

## Spike `T-001`: comprobar que Amplify sirve la app

Objetivo: confirmar que `main` se construye y sirve SSR con Next.js 16 y `proxy.ts`, y que las variables de servidor llegan al runtime. Sin datos ni secretos reales. Si falla, se detiene `F-09` y se reabre `DEC-16`.

1. **Región.** Usar **US East (Ohio) `us-east-2`**. El plan gratuito de AWS sólo habilita esa región; con plan pago se puede elegir otra.
2. **Crear la app.** Amplify → *Create new app* → *GitHub* → autorizar → repositorio `hemcaceres/mvpmoto`, rama `main`.
3. **Build settings.** *Mi aplicación es un Monorepo*: sin marcar. Amplify detecta [amplify.yml](../amplify.yml) del repositorio. Si la rama todavía no lo tiene, pegar su contenido en *Edit YML file*.
4. **Variables de entorno** (*Advanced settings* → *Environment variables*). Valores sintéticos, sólo para el spike:

   | Variable | Valor del spike | Destino |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://ejemplo.supabase.co` | Cliente (build) |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `spike-placeholder` | Cliente (build) |
   | `APP_ENV` | `local` | Servidor (runtime) |
   | `DISPATCH_SECRET` | una cadena aleatoria inventada para el spike (no se reutiliza) | Servidor (runtime) |
   | `MP_MODE` | `stub` | Servidor (runtime) |
   | `WEBPUSH_MODE` | `stub` | Servidor (runtime) |
   | `ORS_MODE` | `stub` | Servidor (runtime) |

   `*_ALLOW_STUB` no se define en Amplify, así que el pago y el push simulados quedan bloqueados en el spike; no se usan.
5. **Versión de Node.** *Hosting* → *Build settings* → *Build image settings* → *Live package updates*: agregar `Node.js version` = `22`. El `amplify.yml` también ejecuta `nvm use 22`.
6. **Desactivar construcción automática** y previews de PR: *Branch settings* de `main` → desactivar *Auto build*; *Previews* desactivado.
7. **Protección de acceso** (sólo durante el spike): en la misma pantalla de creación, marcar *Proteger mi sitio con contraseña* (usuario y contraseña), así el primer build ya nace protegido. Después se gestiona en *Hosting* → *Access control*.
8. **Desplegar:** *Guardar y desplegar* lanza el primer build. Los siguientes se disparan a mano desde la rama `main` (*Run build* o *Redeploy this version*).

### Comprobaciones del spike

Con la URL `https://main.<id>.amplifyapp.com` (abrir con el usuario y contraseña del paso 7):

- El build termina sin error. Guardar el enlace al log (no copiar valores).
- En un teléfono o navegador a 390×844, sin sesión, `/` muestra la página pública.
- `/admin` redirige al acceso (`proxy.ts`).
- Variable de servidor en runtime (sin `curl`): en DevTools → *Console*, escribir a mano (Chrome bloquea pegar hasta tipear `allow pasting`) `fetch('/api/health/dispatch',{method:'POST'}).then(r=>r.text()).then(console.log)`. Esperado: `UNAUTHORIZED`; `CONFIG_ERROR` indica que la variable no llegó.
- Alternativa con `curl`: `POST /api/health/dispatch` responde `401` con un secreto incorrecto y `200` con el `DISPATCH_SECRET` del spike. La ruta lee `process.env.DISPATCH_SECRET` en el servidor; si la variable no llegara al runtime respondería `500`.

  ```bash
  curl -s -o /dev/null -w '%{http_code}\n' -u '<usuario>:<contraseña>' \
    -X POST -H 'x-dispatch-secret: incorrecto' https://main.<id>.amplifyapp.com/api/health/dispatch
  curl -s -o /dev/null -w '%{http_code}\n' -u '<usuario>:<contraseña>' \
    -X POST -H "x-dispatch-secret: $SPIKE_SECRET" https://main.<id>.amplifyapp.com/api/health/dispatch
  ```

Registrar resultados y capturas en [evidence.md](../specs/F-09/evidence.md) (`T-001`), sin contraseñas ni secretos.
