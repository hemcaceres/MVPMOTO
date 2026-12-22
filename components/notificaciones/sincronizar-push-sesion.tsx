'use client';

import { useEffect } from 'react';
import {
  obtenerPermisoNotificaciones,
  obtenerSuscripcionActual,
  reRegistrarSuscripcionExistente,
  soportaWebPush,
} from '@/lib/notificaciones/push-client';
import {
  debeSincronizarPush,
  leerSincronizado,
  marcarSincronizado,
} from '@/lib/notificaciones/sincronizacion-push';

/**
 * Montado en los layouts autenticados. No pide permiso ni crea suscripciones:
 * sólo reasigna a la cuenta actual la suscripción que el navegador ya tiene,
 * cuando cambia la cuenta de esta pestaña (o es la primera carga).
 */
export function SincronizarPushSesion({ perfilId }: { perfilId: string }) {
  useEffect(() => {
    let cancelado = false;
    async function sincronizar() {
      const soporta = soportaWebPush();
      if (!soporta || leerSincronizado(perfilId)) return;
      const permiso = obtenerPermisoNotificaciones();
      if (permiso !== 'granted') return;
      const sub = await obtenerSuscripcionActual();
      if (
        cancelado ||
        !sub ||
        !debeSincronizarPush({
          soporta,
          permiso,
          haySuscripcionLocal: Boolean(sub),
          yaSincronizadoEnSesion: false,
        })
      ) {
        return;
      }
      const ok = await reRegistrarSuscripcionExistente(sub);
      if (ok) marcarSincronizado(perfilId);
    }
    void sincronizar().catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [perfilId]);

  return null;
}
