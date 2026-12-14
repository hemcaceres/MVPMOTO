'use client';

import { useSyncExternalStore } from 'react';

function suscribir(onCambio: () => void): () => void {
  window.addEventListener('online', onCambio);
  window.addEventListener('offline', onCambio);
  return () => {
    window.removeEventListener('online', onCambio);
    window.removeEventListener('offline', onCambio);
  };
}

/**
 * F-14 (REV-F10-O06): estado «sin conexión» del navegador, seguro para hidratación.
 * En el servidor (y en el primer dibujo del navegador) vale `false`; recién después
 * de hidratar lee `navigator.onLine`. Node 22 también define `navigator` (sin `onLine`),
 * por eso leerlo en el render hacía que el servidor dibujara «Sin conexión» y el
 * navegador no (error React #418).
 */
export function useNavegadorSinConexion(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => navigator.onLine === false,
    () => false
  );
}
