import assert from 'node:assert/strict';
import {
  CLAVE_ULTIMA_CUENTA_SINCRONIZADA,
  crearControlBajasPush,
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

// REV-F06-P80-02: el re-registro no compite con «Desactivar»/«Salir».
{
  const c = crearControlBajasPush();
  const cap = c.capturar();
  assert.equal(c.puedeRegistrar(cap), true, 'sin bajas se puede re-registrar');
  assert.equal(c.huboBajaDesde(cap), false);

  // Baja en curso al momento de registrar: no se registra.
  const fin = c.iniciarBaja();
  assert.equal(c.puedeRegistrar(c.capturar()), false, 'con una baja en curso no se registra');
  assert.equal(c.puedeRegistrar(cap), false, 'una baja posterior a la captura invalida el registro');
  assert.equal(c.huboBajaDesde(cap), true, 'la baja durante el registro obliga a compensar');
  fin();
  fin(); // idempotente: no deja el contador negativo
  const cap2 = c.capturar();
  assert.equal(c.puedeRegistrar(cap2), true, 'terminada la baja, un re-registro nuevo puede seguir');
  assert.equal(c.puedeRegistrar(cap), false, 'el re-registro viejo sigue invalidado');

  // Dos bajas solapadas: hasta que terminen ambas no se registra.
  const f1 = c.iniciarBaja();
  const f2 = c.iniciarBaja();
  f1();
  assert.equal(c.puedeRegistrar(c.capturar()), false, 'queda otra baja en curso');
  f2();
  assert.equal(c.puedeRegistrar(c.capturar()), true);
}

console.log('[OK] F-06 sincronización de suscripción push por cambio de cuenta (REV-F16-P78-02, REV-F06-P79-01, REV-F06-P80-02).');
