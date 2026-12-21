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

// REV-F06-P80-02: el re-registro lee la suscripción y después llama al server
// action. Si en el medio la persona toca «Desactivar» o «Salir», el registro podía
// llegar después de la baja y dejar activa una fila de un endpoint ya dado de
// baja. El control cuenta las bajas: el re-registro no arranca con una baja en
// curso ni si hubo una desde que empezó, y si la baja ocurre mientras el registro
// viaja, el re-registro la compensa al volver.
export type ControlBajasPush = {
  /** Marca el inicio de una baja; devuelve la función que la da por terminada. */
  iniciarBaja(): () => void;
  /** Foto del contador para comparar después. */
  capturar(): number;
  /** true si no hay bajas en curso ni hubo alguna desde `captura`. */
  puedeRegistrar(captura: number): boolean;
  /** true si empezó alguna baja desde `captura`. */
  huboBajaDesde(captura: number): boolean;
};

export function crearControlBajasPush(): ControlBajasPush {
  let generacion = 0;
  let enCurso = 0;
  return {
    iniciarBaja() {
      generacion += 1;
      enCurso += 1;
      let terminada = false;
      return () => {
        if (terminada) return;
        terminada = true;
        enCurso -= 1;
      };
    },
    capturar: () => generacion,
    puedeRegistrar: (captura) => enCurso === 0 && generacion === captura,
    huboBajaDesde: (captura) => generacion !== captura,
  };
}

/** Único por pestaña: lo comparten la sincronización, la tarjeta de Cuenta y «Salir». */
export const controlBajasPush = crearControlBajasPush();
