import assert from 'node:assert/strict';
import {
  claveSincronizacionPush,
  debeSincronizarPush,
  leerSincronizado,
  limpiarSincronizaciones,
  marcarSincronizado,
} from '../lib/notificaciones/sincronizacion-push';

// REV-F16-P78-02: re-registro de la suscripción push una vez por sesión y por cuenta.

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
assert.equal(debeSincronizarPush({ ...base, yaSincronizadoEnSesion: true }), false, 'una vez por sesión');

const store = new MemStorage();
store.setItem('otra-clave', 'x');
assert.equal(leerSincronizado('A', store), false);
marcarSincronizado('A', store);
assert.equal(leerSincronizado('A', store), true);
assert.equal(leerSincronizado('B', store), false, 'otra cuenta en el mismo navegador vuelve a sincronizar');
marcarSincronizado('B', store);
limpiarSincronizaciones(store);
assert.equal(leerSincronizado('A', store), false, 'al cerrar sesión se limpia A');
assert.equal(leerSincronizado('B', store), false, 'al cerrar sesión se limpia B');
assert.equal(store.getItem('otra-clave'), 'x', 'no toca otras claves');
assert.ok(claveSincronizacionPush('A').startsWith('push-sincronizado:'));

// Sin almacenamiento disponible (modo privado): no rompe.
assert.equal(leerSincronizado('A', null), false);
marcarSincronizado('A', null);
limpiarSincronizaciones(null);

console.log('[OK] F-06 sincronización de suscripción push por sesión (REV-F16-P78-02).');
