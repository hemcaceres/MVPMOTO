import assert from 'node:assert/strict';
import {
  CLAVE_ULTIMA_CUENTA_SINCRONIZADA,
  debeSincronizarPush,
  leerSincronizado,
  limpiarSincronizaciones,
  marcarSincronizado,
} from '../lib/notificaciones/sincronizacion-push';

// REV-F16-P78-02 / REV-F06-P79-01: re-registro de la suscripción push cuando cambia
// la cuenta de la pestaña.

class MemStorage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const base = { soporta: true, permiso: 'granted' as const, haySuscripcionLocal: true, yaSincronizadoEnSesion: false };
assert.equal(debeSincronizarPush(base), true, 'con permiso y suscripción local sincroniza');
assert.equal(debeSincronizarPush({ ...base, soporta: false }), false, 'sin soporte no');
assert.equal(debeSincronizarPush({ ...base, permiso: 'default' }), false, 'sin permiso no (nunca pide permiso)');
assert.equal(debeSincronizarPush({ ...base, permiso: 'denied' }), false, 'bloqueado no');
assert.equal(debeSincronizarPush({ ...base, haySuscripcionLocal: false }), false, 'sin suscripción local no crea una');
assert.equal(debeSincronizarPush({ ...base, yaSincronizadoEnSesion: true }), false, 'misma cuenta ya sincronizada no repite');

const store = new MemStorage();
store.setItem('otra-clave', 'x');
store.setItem('push-sincronizado:viejo', '1'); // formato anterior
assert.equal(leerSincronizado('A', store), false);
marcarSincronizado('A', store);
assert.equal(leerSincronizado('A', store), true, 'A ya sincronizada en esta pestaña');

// A -> B: B sincroniza.
assert.equal(leerSincronizado('B', store), false, 'otra cuenta en la misma pestaña vuelve a sincronizar');
marcarSincronizado('B', store);
assert.equal(leerSincronizado('B', store), true);

// B -> A sin «Salir» (REV-F06-P79-01): A debe volver a sincronizar.
assert.equal(leerSincronizado('A', store), false, 'A -> B -> A: al volver A se sincroniza de nuevo');
marcarSincronizado('A', store);
assert.equal(store.getItem(CLAVE_ULTIMA_CUENTA_SINCRONIZADA), 'A');

limpiarSincronizaciones(store);
assert.equal(leerSincronizado('A', store), false, 'al cerrar sesión se limpia');
assert.equal(store.getItem('push-sincronizado:viejo'), null, 'limpia el formato anterior');
assert.equal(store.getItem('otra-clave'), 'x', 'no toca otras claves');

// Sin almacenamiento disponible (modo privado): no rompe.
assert.equal(leerSincronizado('A', null), false);
marcarSincronizado('A', null);
limpiarSincronizaciones(null);

console.log('[OK] F-06 sincronización de suscripción push por cambio de cuenta (REV-F16-P78-02, REV-F06-P79-01).');
