// REV-F16-P78-02: la suscripción push es del navegador, no de la cuenta. Si otra
// cuenta usó el mismo navegador y la baja al cerrar sesión no llegó (sesión vencida,
// red, tope de 1,5 s), los avisos de la cuenta actual iban a la anterior. Una vez
// por sesión y por cuenta se vuelve a registrar la suscripción local: el RPC
// registrar_suscripcion_push reasigna el endpoint a la cuenta actual.

export const PREFIJO_CLAVE_SINCRONIZACION = 'push-sincronizado:';

export function claveSincronizacionPush(perfilId: string): string {
  return `${PREFIJO_CLAVE_SINCRONIZACION}${perfilId}`;
}

export function debeSincronizarPush(estado: {
  soporta: boolean;
  permiso: NotificationPermission | 'unsupported';
  haySuscripcionLocal: boolean;
  yaSincronizadoEnSesion: boolean;
}): boolean {
  return (
    estado.soporta &&
    estado.permiso === 'granted' &&
    estado.haySuscripcionLocal &&
    !estado.yaSincronizadoEnSesion
  );
}

type AlmacenSesion = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

function almacen(): AlmacenSesion | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function leerSincronizado(perfilId: string, store: AlmacenSesion | null = almacen()): boolean {
  try {
    return store?.getItem(claveSincronizacionPush(perfilId)) === '1';
  } catch {
    return false;
  }
}

export function marcarSincronizado(perfilId: string, store: AlmacenSesion | null = almacen()): void {
  try {
    store?.setItem(claveSincronizacionPush(perfilId), '1');
  } catch {
    // Sin almacenamiento (modo privado): se vuelve a sincronizar en la próxima carga.
  }
}

/** Al cerrar sesión: que la próxima cuenta (o la misma al volver) sincronice de nuevo. */
export function limpiarSincronizaciones(store: AlmacenSesion | null = almacen()): void {
  try {
    if (!store) return;
    const claves: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(PREFIJO_CLAVE_SINCRONIZACION)) claves.push(k);
    }
    for (const k of claves) store.removeItem(k);
  } catch {
    // ignorar
  }
}
