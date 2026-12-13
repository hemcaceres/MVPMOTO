/**
 * Marca del producto (F-10, DEC-18). Única fuente de los textos de marca en
 * servidor y cliente. `public/sw.js` y las plantillas de email de Supabase no
 * pueden importar este módulo y llevan el texto directo.
 *
 * La marca apunta a toda la Argentina: estos textos no nombran una ciudad.
 */
export const MARCA = 'motoEnvios';

/** Título de la pestaña y de la página. */
export const MARCA_TITULO = `${MARCA} — Envíos y mandados en moto`;

/** Descripción de la página y de la app instalable. */
export const MARCA_DESCRIPCION = 'Pedí un envío en moto y seguilo en vivo.';
