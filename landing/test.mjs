// Pruebas de la landing (F-11): contenido y orden (AC-001), enlaces a la app (AC-002),
// SEO (AC-003), peso y medición opcional (AC-004) e independencia de la app (AC-005).
// Sin dependencias. Uso: node landing/test.mjs
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { construir } from './build.mjs';

const raiz = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'landing-'));
let casos = 0;
function caso(nombre, fn) {
  fn();
  casos++;
  console.log(`ok - ${nombre}`);
}

const base = { LANDING_APP_URL: 'https://app.motoenvios.com.ar' };
function html(vars = base, zonas = '[]') {
  const out = mkdtempSync(join(tmp, 'out-'));
  const z = join(tmp, `zonas-${casos}-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(z, zonas);
  construir({ out, zonasArchivo: z, vars });
  return { out, doc: readFileSync(join(out, 'index.html'), 'utf8') };
}
const texto = (doc) =>
  doc
    .replace(/<style>[\s\S]*?<\/style>/, '')
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<[^>]+>/g, ' ');

caso('AC-001: secciones en el orden del contrato', () => {
  const { doc } = html();
  const orden = ['data-cta="ingresar"', '<h1>', 'Cómo funciona', 'Para comercios', 'Para particulares', 'Para repartidores', 'Zonas habilitadas', 'Preguntas frecuentes', '<footer>'];
  let pos = -1;
  for (const marca of orden) {
    const p = doc.indexOf(marca, pos + 1);
    assert.ok(p > pos, `falta o está fuera de orden: ${marca}`);
    pos = p;
  }
});

caso('AC-001: primera pantalla deja claro que es envío en moto', () => {
  const { doc } = html();
  const h1 = doc.match(/<h1>(.*?)<\/h1>/)[1];
  assert.match(h1, /envío/i);
  assert.match(h1, /moto/i);
  const portada = doc.slice(doc.indexOf('id="portada"'), doc.indexOf('id="como-funciona"'));
  assert.match(portada, /role="img"[^>]*aria-labelledby="moto-t"/);
  assert.match(portada, /Pedir un envío/);
});

caso('AC-001: sin ciudad fuera de zonas, sin signos de exclamación ni montos, marca motoEnvios', () => {
  const { doc } = html();
  const t = texto(doc);
  assert.ok(!/Iguaz/i.test(t), 'nombra una ciudad');
  assert.ok(!/[!¡]/.test(t), 'tiene signos de exclamación');
  assert.ok(!/\$\s*\d/.test(t), 'tiene montos');
  assert.ok(!/motoMandado|Moto Envíos|MotoEnvios/.test(doc), 'grafía de marca incorrecta');
  assert.match(t, /motoEnvios/);
  assert.match(t, /Argentina/);
});

caso('AC-001: zonas vacías muestran sólo el texto general', () => {
  const { doc } = html();
  const zonas = doc.slice(doc.indexOf('id="zonas"'), doc.indexOf('id="preguntas"'));
  assert.match(zonas, /Vamos habilitando zonas de a poco en la Argentina/);
  assert.ok(!zonas.includes('<ul'), 'hay lista con zonas vacías');
});

caso('AC-001: zonas cargadas aparecen con su estado sin otros cambios', () => {
  const vacio = html().doc;
  const zonas = JSON.stringify([
    { nombre: 'Ciudad Prueba', provincia: 'Provincia A', estado: 'disponible' },
    { nombre: 'Otra Prueba', provincia: 'Provincia B', estado: 'muy pronto' },
  ]);
  const lleno = html(base, zonas).doc;
  assert.match(lleno, /Ciudad Prueba, Provincia A<\/span><span class="etiqueta estado-disponible">Disponible/);
  assert.match(lleno, /Otra Prueba, Provincia B<\/span><span class="etiqueta">Muy pronto/);
  const sinZonas = (d) => d.replace(/ {3}<ul class="zonas">[\s\S]*?<\/ul>\n/, '');
  assert.equal(sinZonas(lleno), vacio);
  assert.throws(() => html(base, JSON.stringify([{ nombre: 'X', provincia: 'Y', estado: 'activa' }])), /Zona inválida/);
});

caso('AC-002: todos los CTA van a /ingresar de la app configurada', () => {
  const { doc } = html();
  const ctas = [...doc.matchAll(/<a [^>]*href="([^"]+)"[^>]*data-cta="(\w+)"/g)];
  assert.equal(ctas.length, 6);
  assert.deepEqual(new Set(ctas.map((m) => m[2])), new Set(['ingresar', 'pedir', 'repartir']));
  for (const [, href] of ctas) assert.equal(href, 'https://app.motoenvios.com.ar/ingresar');
  assert.ok(!/target="_blank"/.test(doc), 'algún enlace abre otra pestaña');
});

caso('AC-002: cambiar la URL de la app en un solo lugar cambia todos los CTA', () => {
  const { doc } = html({ LANDING_APP_URL: 'https://main.ejemplo.amplifyapp.com/' });
  const hrefs = [...doc.matchAll(/href="([^"]+)"[^>]*data-cta=/g)].map((m) => m[1]);
  assert.equal(hrefs.length, 6);
  for (const h of hrefs) assert.equal(h, 'https://main.ejemplo.amplifyapp.com/ingresar');
  assert.ok(!doc.includes('app.motoenvios.com.ar'));
  assert.throws(() => html({ LANDING_APP_URL: 'http://ejemplo.com' }), /https/);
});

caso('AC-003: etiquetas SEO, Open Graph y JSON-LD', () => {
  const { doc } = html();
  assert.match(doc, /<html lang="es-AR">/);
  assert.equal((doc.match(/<h1[ >]/g) ?? []).length, 1);
  assert.match(doc, /<title>[^<]+<\/title>/);
  const desc = doc.match(/<meta name="description" content="([^"]+)">/)[1];
  for (const p of ['envío en moto', 'Mensajería', 'Argentina']) assert.ok(desc.includes(p), `description sin «${p}»`);
  assert.match(doc, /<link rel="canonical" href="https:\/\/motoenvios\.com\.ar\/">/);
  for (const p of ['og:title', 'og:description', 'og:url', 'og:image']) assert.match(doc, new RegExp(`property="${p}" content="[^"]+"`));
  assert.match(doc, /property="og:image" content="https:\/\/motoenvios\.com\.ar\/og\.png"/);
  assert.match(doc, /name="twitter:card" content="summary_large_image"/);
  assert.match(doc, /rel="apple-touch-icon"/);
  const ld = JSON.parse(doc.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'Organization');
  assert.equal(ld.name, 'motoEnvios');
  assert.equal(ld.url, 'https://motoenvios.com.ar/');
  assert.ok(!('telephone' in ld) && !('address' in ld));
  // Jerarquía: ningún h3 antes del primer h2, ningún salto de h1 a h3.
  const niveles = [...doc.matchAll(/<h([1-6])[ >]/g)].map((m) => Number(m[1]));
  for (let i = 1; i < niveles.length; i++) assert.ok(niveles[i] - niveles[i - 1] <= 1, 'salto de nivel de título');
});

caso('AC-003: robots.txt, sitemap.xml e imágenes', () => {
  const { out } = html();
  const robots = readFileSync(join(out, 'robots.txt'), 'utf8');
  assert.match(robots, /Allow: \//);
  assert.ok(!/Disallow: \/\s*$/m.test(robots));
  assert.match(robots, /Sitemap: https:\/\/motoenvios\.com\.ar\/sitemap\.xml/);
  assert.match(readFileSync(join(out, 'sitemap.xml'), 'utf8'), /<loc>https:\/\/motoenvios\.com\.ar\/<\/loc>/);
  const og = readFileSync(join(out, 'og.png'));
  assert.equal(og.readUInt32BE(16), 1200);
  assert.equal(og.readUInt32BE(20), 630);
  const touch = readFileSync(join(out, 'apple-touch-icon.png'));
  assert.equal(touch.readUInt32BE(16), 180);
});

caso('AC-004: peso de la primera carga ≤ 300 KB y sin fuentes descargadas', () => {
  const { out, doc } = html({ ...base, LANDING_CF_ANALYTICS_TOKEN: 'abc123' });
  // La primera carga pide index.html e icon.svg (og.png y apple-touch-icon.png no se piden al cargar).
  const bytes = ['index.html', 'icon.svg'].reduce((s, f) => s + statSync(join(out, f)).size, 0);
  const beacon = 8 * 1024; // estimación generosa del script de Cloudflare comprimido
  assert.ok(bytes + beacon <= 300 * 1024, `pesa ${bytes} B`);
  assert.ok(!/@font-face|fonts\.googleapis|\.woff2?/.test(doc), 'descarga fuentes');
});

caso('AC-004: medición sólo con identificador; sin él, ningún script ejecutable', () => {
  const sin = html().doc;
  assert.ok(!sin.includes('cloudflareinsights'));
  assert.equal([...sin.matchAll(/<script(?![^>]*application\/ld\+json)/g)].length, 0);
  const con = html({ ...base, LANDING_CF_ANALYTICS_TOKEN: 'abc123' }).doc;
  assert.match(con, /<script defer src="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js" data-cf-beacon='\{"token": "abc123"\}'><\/script>/);
  assert.throws(() => html({ ...base, LANDING_CF_ANALYTICS_TOKEN: 'a"b' }), /inválidos/);
});

caso('Contacto: WhatsApp y email sólo si están configurados; leyenda de prueba', () => {
  const sin = html().doc;
  assert.ok(!sin.includes('wa.me') && !sin.includes('mailto:'));
  assert.match(sin, /Versión de prueba/);
  const con = html({ ...base, LANDING_WHATSAPP: '+54 9 11 0000-0000', LANDING_CONTACT_EMAIL: 'hola@motoenvios.com.ar' }).doc;
  assert.match(con, /href="https:\/\/wa\.me\/5491100000000\?text=/);
  assert.match(con, /href="mailto:hola@motoenvios\.com\.ar"/);
  const lanzado = html({ ...base, LANDING_VERSION_PRUEBA: 'false' }).doc;
  assert.ok(!lanzado.includes('Versión de prueba'));
});

caso('Requisitos de repartidor: sólo lo que pide la app', () => {
  const t = texto(html().doc);
  assert.match(t, /Necesitás una moto, tu DNI con foto, tu CVU o CBU y un teléfono/);
  assert.ok(!/licencia|seguro|moto propia/i.test(t));
});

caso('AC-005: la landing no depende de la app, Supabase ni secretos', () => {
  const archivos = [];
  const recorrer = (d) => {
    for (const f of readdirSync(d)) {
      if (f === 'dist' || f === '.next' || f === 'node_modules') continue;
      const p = join(d, f);
      if (statSync(p).isDirectory()) recorrer(p);
      else if (/\.(mjs|html|css|json|svg)$/.test(f)) archivos.push(p);
    }
  };
  recorrer(raiz);
  const prohibido = /supabase|SERVICE_ROLE|DISPATCH_SECRET|MP_ACCESS|MP_WEBHOOK|VAPID|ORS_API|from ['"]\.\.\/(app|lib|modules|integrations)/i;
  for (const a of archivos) {
    if (a.endsWith('test.mjs')) continue;
    assert.ok(!prohibido.test(readFileSync(a, 'utf8')), `referencia prohibida en ${a}`);
  }
});

console.log(`F-11 landing: ${casos} casos OK`);
