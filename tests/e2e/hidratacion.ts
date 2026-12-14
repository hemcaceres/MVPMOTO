import { expect, type Page } from '@playwright/test';

/**
 * F-14 AC-002 (REV-F10-O06): junta los errores de hidratación de React que el
 * navegador lanza en una página (build de producción: «Minified React error #418»;
 * desarrollo: «Hydration failed…»).
 */
export function vigilarHidratacion(page: Page): string[] {
  const errores: string[] = [];
  page.on('pageerror', (error) => {
    const texto = String(error);
    if (/#41[89]|#42[35]|Hydration failed|hydrat/i.test(texto)) {
      errores.push(`${page.url()} → ${texto.slice(0, 200)}`);
    }
  });
  return errores;
}

export function expectSinErroresDeHidratacion(errores: string[]): void {
  expect(errores, 'errores de hidratación de React').toEqual([]);
}
