// Build de la landing de motoEnvios (F-11). Sin dependencias: Node.js 22.
// Uso: node landing/build.mjs [--out <dir>] [--zonas <archivo.json>]
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = dirname(fileURLToPath(import.meta.url));
const src = join(raiz, 'src');

function arg(nombre) {
  const i = process.argv.indexOf(nombre);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function urlBase(valor, porDefecto, nombre) {
  const v = (valor ?? '').trim() || porDefecto;
  let u;
  try {
    u = new URL(v);
  } catch {
    throw new Error(`${nombre} no es una URL válida`);
  }
  if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') {
    throw new Error(`${nombre} debe ser https`);
  }
  return u.origin;
}

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function construir({ out = join(raiz, 'dist'), zonasArchivo = join(raiz, 'zonas.json'), vars = process.env } = {}) {
  const appUrl = urlBase(vars.LANDING_APP_URL, 'https://app.motoenvios.com.ar', 'LANDING_APP_URL');
  const siteUrl = urlBase(vars.LANDING_SITE_URL, 'https://motoenvios.com.ar', 'LANDING_SITE_URL');
  const whatsapp = (vars.LANDING_WHATSAPP ?? '').replace(/\D/g, '');
  const email = (vars.LANDING_CONTACT_EMAIL ?? '').trim();
  if (email && !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(email)) {
    throw new Error('LANDING_CONTACT_EMAIL no es un email válido');
  }
  const cfId = (vars.LANDING_CF_ANALYTICS_TOKEN ?? '').trim();
  if (cfId && !/^[A-Za-z0-9]+$/.test(cfId)) throw new Error('LANDING_CF_ANALYTICS_TOKEN tiene caracteres inválidos');
  const versionPrueba = (vars.LANDING_VERSION_PRUEBA ?? 'true').trim().toLowerCase() !== 'false';

  const zonas = JSON.parse(readFileSync(zonasArchivo, 'utf8'));
  if (!Array.isArray(zonas)) throw new Error('zonas.json debe ser una lista');
  for (const z of zonas) {
    const valida =
      z &&
      typeof z.nombre === 'string' &&
      z.nombre.trim() &&
      typeof z.provincia === 'string' &&
      ['disponible', 'muy pronto'].includes(z.estado);
    if (!valida) throw new Error(`Zona inválida en zonas.json: ${JSON.stringify(z)}`);
  }

  const zonasHtml = zonas.length
    ? `   <ul class="zonas">\n${zonas
        .map((z) => {
          const disp = z.estado === 'disponible';
          return `    <li><span>${esc(z.nombre)}, ${esc(z.provincia)}</span><span class="etiqueta${disp ? ' estado-disponible' : ''}">${disp ? 'Disponible' : 'Muy pronto'}</span></li>`;
        })
        .join('\n')}\n   </ul>`
    : '';

  const contactos = [];
  if (whatsapp) {
    const texto = encodeURIComponent('Hola, quiero hacer una consulta sobre motoEnvios.');
    contactos.push(`<li><a href="https://wa.me/${whatsapp}?text=${texto}" rel="noopener">Escribinos por WhatsApp</a></li>`);
  }
  if (email) contactos.push(`<li><a href="mailto:${esc(email)}">${esc(email)}</a></li>`);
  const contactoHtml = contactos.length ? `  <ul aria-label="Contacto">\n   ${contactos.join('\n   ')}\n  </ul>` : '';

  const analytics = cfId
    ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${cfId}"}'></script>`
    : '';

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'motoEnvios',
    url: `${siteUrl}/`,
    logo: `${siteUrl}/apple-touch-icon.png`,
    description: 'Envíos y mandados en moto en la Argentina.',
    ...(email ? { email } : {}),
  }).replace(/</g, '\\u003c');

  const reemplazos = {
    SITE_URL: siteUrl,
    APP_INGRESAR: `${appUrl}/ingresar`,
    JSON_LD: jsonLd,
    CSS: readFileSync(join(src, 'styles.css'), 'utf8').trim(),
    MOTO_SVG: readFileSync(join(src, 'moto.svg'), 'utf8').trim(),
    ZONAS: zonasHtml,
    CONTACTO: contactoHtml,
    ANIO: String(new Date().getFullYear()),
    LEYENDA: versionPrueba ? ' · Versión de prueba' : '',
    ANALYTICS: analytics,
  };
  let html = readFileSync(join(src, 'index.html'), 'utf8');
  html = html.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => {
    if (!(k in reemplazos)) throw new Error(`Marcador desconocido ${m}`);
    return reemplazos[k];
  });
  html = html.replace(/^\n+/gm, '');

  if (existsSync(out)) rmSync(out, { recursive: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.html'), html);
  for (const f of ['icon.svg', 'og.png', 'apple-touch-icon.png']) {
    if (existsSync(join(src, f))) copyFileSync(join(src, f), join(out, f));
  }
  writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`);
  writeFileSync(
    join(out, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl}/</loc></url>\n</urlset>\n`
  );
  return {
    out,
    appUrl,
    siteUrl,
    zonas: zonas.length,
    whatsapp: Boolean(whatsapp),
    email: Boolean(email),
    analytics: Boolean(cfId),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = construir({
    out: arg('--out') ? resolve(arg('--out')) : undefined,
    zonasArchivo: arg('--zonas') ? resolve(arg('--zonas')) : undefined,
  });
  // Sólo se informa si cada dato está presente, nunca su valor.
  const si = (b) => (b ? 'sí' : 'no');
  console.log(
    `landing: ${r.out} · app ${r.appUrl} · zonas ${r.zonas} · whatsapp ${si(r.whatsapp)} · email ${si(r.email)} · medición ${si(r.analytics)}`
  );
}
