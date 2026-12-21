// REV-F16-P78-02: la suscripción push es del navegador, no de la cuenta. Si otra
// cuenta usó el mismo navegador y la baja al cerrar sesión no llegó (sesión vencida,
// red, tope de 1,5 s), los avisos de la cuenta actual iban a la anterior. Cuando la
// cuenta del navegador cambia, se vuelve a registrar la suscripción local: el RPC
// registrar_suscripcion_push reasigna el endpoint a la cuenta actual.
//
// REV-F06-P79-01: se guarda sólo la ÚLTIMA cuenta sincronizada en esta pestaña (no
// una marca por cuenta). Así A → B → A vuelve a sincronizar al regresar A aunque
// nunca se haya tocado «Salir».

export const CLAVE_ULTIMA_CUENTA_SINCRONIZADA = 'push-sincronizado-perfil';
/** Formato anterior (una clave por cuenta); se limpia al cerrar sesión. */
export const PREFIJO_CLAVE_ANTERIOR = 'push-sincronizado:';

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

/** true si la última cuenta sincronizada en esta pestaña es `perfilId`. */
export function leerSincronizado(perfilId: string, store: AlmacenSesion | null = almacen()): boolean {
  try {
    return store?.getItem(CLAVE_ULTIMA_CUENTA_SINCRONIZADA) === perfilId;
  } catch {
    return false;
  }
}

export function marcarSincronizado(perfilId: string, store: AlmacenSesion | null = almacen()): void {
  try {
    store?.setItem(CLAVE_ULTIMA_CUENTA_SINCRONIZADA, perfilId);
  } catch {
    // Sin almacenamiento (modo privado): se vuelve a sincronizar en la próxima carga.
  }
}

/** Al cerrar sesión: que la próxima cuenta (o la misma al volver) sincronice de nuevo. */
export function limpiarSincronizaciones(store: AlmacenSesion | null = almacen()): void {
  try {
    if (!store) return;
    const claves: string[] = [CLAVE_ULTIMA_CUENTA_SINCRONIZADA];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(PREFIJO_CLAVE_ANTERIOR)) claves.push(k);
    }
    for (const k of claves) store.removeItem(k);
  } catch {
    // ignorar
  }
}
