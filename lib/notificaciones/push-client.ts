'use client';

import {
  eliminarSuscripcionPushAction,
  registrarSuscripcionPushAction,
} from '@/modules/notificaciones/actions';
import { controlBajasPush, limpiarSincronizaciones } from './sincronizacion-push';

export type PermisoNotificaciones = NotificationPermission | 'unsupported';

export type ResultadoActivacionPush =
  | { ok: true; endpoint: string }
  | {
      ok: false;
      motivo:
        | 'no_soportado'
        | 'permiso_denegado'
        | 'permiso_pendiente'
        | 'sw_error'
        | 'sin_clave_vapid'
        | 'suscripcion_invalida'
        | 'error_servidor';
      mensaje: string;
    };

export function soportaWebPush(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function obtenerPermisoNotificaciones(): PermisoNotificaciones {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registrarServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready.catch(() => registration);
    return registration;
  } catch {
    return null;
  }
}

export async function obtenerSuscripcionActual(): Promise<PushSubscription | null> {
  if (!soportaWebPush()) return null;
  try {
    const registration =
      (await navigator.serviceWorker.getRegistration('/')) ??
      (await navigator.serviceWorker.getRegistration());
    if (!registration) return null;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function activarAvisosPush(options?: {
  solicitarPermiso?: boolean;
}): Promise<ResultadoActivacionPush> {
  if (!soportaWebPush()) {
    return {
      ok: false,
      motivo: 'no_soportado',
      mensaje: 'Tu navegador no soporta avisos push.',
    };
  }

  const permisoActual = Notification.permission;
  if (permisoActual === 'denied') {
    return {
      ok: false,
      motivo: 'permiso_denegado',
      mensaje:
        'Tenés los avisos bloqueados en el navegador. Habilitalos desde la configuración del sitio.',
    };
  }

  if (permisoActual === 'default') {
    if (options?.solicitarPermiso === false) {
      return {
        ok: false,
        motivo: 'permiso_pendiente',
        mensaje: 'Todavía no aceptaste recibir avisos.',
      };
    }

    try {
      const resultado = await Notification.requestPermission();
      if (resultado !== 'granted') {
        return {
          ok: false,
          motivo: resultado === 'denied' ? 'permiso_denegado' : 'permiso_pendiente',
          mensaje:
            resultado === 'denied'
              ? 'Bloqueaste los avisos en el navegador. Podés cambiarlo desde la configuración del sitio.'
              : 'No activaste los avisos.',
        };
      }
    } catch {
      return {
        ok: false,
        motivo: 'permiso_pendiente',
        mensaje: 'No pudimos pedir permiso para avisos.',
      };
    }
  }

  const registration = await registrarServiceWorker();
  if (!registration) {
    return {
      ok: false,
      motivo: 'sw_error',
      mensaje: 'No pudimos iniciar el servicio de avisos en segundo plano.',
    };
  }

  try {
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
      if (!vapidPublicKey) {
        return {
          ok: false,
          motivo: 'sin_clave_vapid',
          mensaje: 'Los avisos push todavía no están configurados en este entorno.',
        };
      }

      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
    }

    const json = subscription.toJSON();
    const endpoint = subscription.endpoint;
    const p256dh = json.keys?.p256dh ?? '';
    const auth = json.keys?.auth ?? '';

    if (!endpoint || !p256dh || !auth) {
      return {
        ok: false,
        motivo: 'suscripcion_invalida',
        mensaje: 'No pudimos completar la suscripción de avisos.',
      };
    }

    const res = await registrarSuscripcionPushAction({
      endpoint,
      p256dh,
      auth,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
    });

    if (!res.ok) {
      return {
        ok: false,
        motivo: 'error_servidor',
        mensaje: res.error.message,
      };
    }

    return { ok: true, endpoint };
  } catch {
    return {
      ok: false,
      motivo: 'sw_error',
      mensaje: 'No pudimos activar los avisos en este dispositivo.',
    };
  }
}

/**
 * REV-F06-P79-02: vuelve a registrar una suscripción que el navegador YA tiene, a
 * nombre de la cuenta actual. A diferencia de `activarAvisosPush`, nunca registra
 * el service worker, nunca pide permiso y nunca llama a `pushManager.subscribe()`:
 * si en el medio la persona tocó «Desactivar» o «Salir», no se crea otra.
 *
 * REV-F06-P80-02: tampoco re-activa en la base una suscripción que se está dando
 * de baja. No arranca con una baja en curso, confirma que el navegador sigue
 * teniendo el mismo endpoint y, si una baja empezó mientras viajaba el registro,
 * la compensa (salvo que el navegador vuelva a tener ese endpoint).
 */
export async function reRegistrarSuscripcionExistente(
  subscription: PushSubscription
): Promise<boolean> {
  const captura = controlBajasPush.capturar();
  try {
    const json = subscription.toJSON();
    const endpoint = subscription.endpoint;
    const p256dh = json.keys?.p256dh ?? '';
    const auth = json.keys?.auth ?? '';
    if (!endpoint || !p256dh || !auth) return false;

    const actual = await obtenerSuscripcionActual();
    if (!controlBajasPush.puedeRegistrar(captura) || actual?.endpoint !== endpoint) {
      return false;
    }

    const res = await registrarSuscripcionPushAction({
      endpoint,
      p256dh,
      auth,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
    });

    if (controlBajasPush.huboBajaDesde(captura)) {
      const ahora = await obtenerSuscripcionActual();
      if (ahora?.endpoint !== endpoint) {
        await eliminarSuscripcionPushAction(endpoint).catch(() => undefined);
      }
      return false;
    }
    return res.ok;
  } catch {
    return false;
  }
}

export async function desactivarAvisosPush(): Promise<{
  ok: boolean;
  mensaje?: string;
}> {
  const terminarBaja = controlBajasPush.iniciarBaja();
  try {
    const subscription = await obtenerSuscripcionActual();
    const endpoint = subscription?.endpoint ?? null;

    const res = await eliminarSuscripcionPushAction(endpoint);
    if (subscription) {
      await subscription.unsubscribe().catch(() => false);
    }

    if (!res.ok) {
      return { ok: false, mensaje: res.error.message };
    }

    return { ok: true };
  } catch {
    return { ok: false, mensaje: 'No pudimos desactivar los avisos.' };
  } finally {
    terminarBaja();
  }
}

export async function bajaPushAntesDeCerrarSesion(): Promise<void> {
  limpiarSincronizaciones();
  const terminarBaja = controlBajasPush.iniciarBaja();
  const tarea = (async () => {
    try {
      const subscription = await obtenerSuscripcionActual();
      if (!subscription) return;
      const endpoint = subscription.endpoint;
      await Promise.allSettled([
        eliminarSuscripcionPushAction(endpoint),
        subscription.unsubscribe(),
      ]);
    } finally {
      terminarBaja();
    }
  })();

  await Promise.race([
    tarea.catch(() => undefined),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, 1500);
    }),
  ]);
}
