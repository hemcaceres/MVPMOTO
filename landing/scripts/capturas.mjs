// Capturas de la landing construida (F-11, AC-001 y AC-004) con Playwright.
// Uso: node landing/scripts/capturas.mjs <dir-dist> <dir-salida>
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { extname, join, resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

const dist = resolve(process.argv[2] ?? join(dirname(new URL(import.meta.url).pathname), '..', 'dist'));
const salida = resolve(process.argv[3] ?? 'capturas');
mkdirSync(salida, { recursive: true });

async function cargarPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const global = execSync('npm root -g').toString().trim();
    return createRequire(join(global, 'noop.js'))('playwright');
  }
}
const { chromium } = await cargarPlaywright();

const tipos = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml' };
const server = createServer(async (req, res) => {
  const ruta = new URL(req.url, 'http://x').pathname;
  const archivo = join(dist, ruta === '/' ? 'index.html' : ruta);
  try {
    const cuerpo = await readFile(archivo);
    res.writeHead(200, { 'content-type': tipos[extname(archivo)] ?? 'application/octet-stream' });
    res.end(cuerpo);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
const casos = [
  { nombre: 'ac001-movil.png', viewport: { width: 390, height: 844 }, full: true, esquema: 'light' },
  { nombre: 'ac001-movil-primera-pantalla.png', viewport: { width: 390, height: 844 }, full: false, esquema: 'light' },
  { nombre: 'ac001-escritorio.png', viewport: { width: 1280, height: 800 }, full: true, esquema: 'light' },
  { nombre: 'ac004-oscuro.png', viewport: { width: 390, height: 844 }, full: true, esquema: 'dark' },
];
for (const c of casos) {
  const page = await browser.newPage({ viewport: c.viewport, deviceScaleFactor: 1, colorScheme: c.esquema });
  await page.goto(base);
  const desborde = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await page.screenshot({ path: join(salida, c.nombre), fullPage: c.full });
  console.log(`${c.nombre}: ${c.viewport.width}×${c.viewport.height} ${c.esquema}, desborde horizontal: ${desborde ? 'SÍ' : 'no'}`);
  await page.close();
}
await browser.close();
server.close();
