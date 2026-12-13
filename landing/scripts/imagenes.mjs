// Genera landing/src/og.png (1200×630) y landing/src/apple-touch-icon.png (180×180) desde HTML.
// Requiere Playwright con Chromium (entorno de desarrollo). Uso: node landing/scripts/imagenes.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

// Playwright local del proyecto o, si no está, el instalado globalmente.
async function cargarPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const global = execSync('npm root -g').toString().trim();
    return createRequire(join(global, 'noop.js'))('playwright');
  }
}
const { chromium } = await cargarPlaywright();

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const icono = readFileSync(join(src, 'icon.svg'), 'utf8');
const moto = readFileSync(join(src, 'moto.svg'), 'utf8');

const og = `<!doctype html><html><body style="margin:0;width:1200px;height:630px;background:#121A14;color:#FFFFFF;font-family:Roboto,system-ui,sans-serif;display:flex;align-items:center;justify-content:space-between;padding:0 88px;box-sizing:border-box">
<div style="max-width:640px">
<div style="display:flex;align-items:center;gap:20px;margin-bottom:40px"><div style="width:88px;height:88px">${icono}</div><span style="font-size:56px;font-weight:700">motoEnvios</span></div>
<div style="font-size:64px;font-weight:700;line-height:1.1">Envíos y mandados en moto</div>
<div style="font-size:32px;color:#A3AFA5;margin-top:24px">Pedís, lo retiran y lo seguís en el mapa.</div>
</div>
<div style="width:360px;color:#EEF2EC">${moto.replace('width="240" height="160"', 'width="360" height="240"')}</div>
</body></html>`;

const touch = `<!doctype html><html><body style="margin:0;width:180px;height:180px">${icono.replace('viewBox="0 0 128 128"', 'viewBox="0 0 128 128" width="180" height="180"')}</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(og);
await page.screenshot({ path: join(src, 'og.png') });
await page.setViewportSize({ width: 180, height: 180 });
await page.setContent(touch);
await page.screenshot({ path: join(src, 'apple-touch-icon.png') });
await browser.close();
console.log('og.png y apple-touch-icon.png generadas');
