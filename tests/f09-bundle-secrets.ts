/**
 * F-09 · AC-005: ningún secreto de servidor llega al bundle del cliente.
 *
 * Construye la app con valores centinela sintéticos y busca cada centinela en
 * `.next/static/`. Resultado esperado: cero coincidencias.
 *
 * Ejecutar: npx tsx tests/f09-bundle-secrets.ts            (build + búsqueda)
 *           npx tsx tests/f09-bundle-secrets.ts --sin-build (sólo búsqueda; requiere un build previo
 *                                                           hecho con los mismos centinelas)
 * No requiere Supabase: el build no se conecta a la base.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SENTINELAS: Record<string, string> = {
  SUPABASE_SERVICE_ROLE_KEY: 'f09SentinelaServiceRole7Q2Z',
  DISPATCH_SECRET: 'f09SentinelaDispatch4K8W',
  MP_ACCESS_TOKEN: 'f09SentinelaMpAccess9J3X',
  MP_WEBHOOK_SECRET: 'f09SentinelaMpWebhook2H6V',
  VAPID_PRIVATE_KEY: 'f09SentinelaVapidPriv5N1R',
  ORS_API_KEY: 'f09SentinelaOrsKey8T4M',
  GOOGLE_MAPS_SERVER_KEY: 'f15SentinelaGmapsServer9P4X',
  BREVO_API_KEY: 'f15SentinelaBrevoApi6K2M',
};

// Control positivo: un valor público (NEXT_PUBLIC_*) sí debe aparecer en el bundle,
// lo que demuestra que la búsqueda detecta valores incrustados.
const CONTROL_PUBLICO = 'BF09ControlPublicoVapid3P7L';

const raiz = path.resolve(__dirname, '..');
const estatico = path.join(raiz, '.next', 'static');

if (!process.argv.includes('--sin-build')) {
  console.log('Build de producción con centinelas sintéticos...');
  execFileSync('npm', ['run', 'build'], {
    cwd: raiz,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      ...process.env,
      ...SENTINELAS,
      NODE_ENV: 'production',
      APP_ENV: 'production',
      APP_BASE_URL: 'https://ejemplo.amplifyapp.com',
      ORS_MODE: 'live',
      MP_MODE: 'live',
      WEBPUSH_MODE: 'live',
      VAPID_SUBJECT: 'mailto:soporte@ejemplo.test',
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ejemplo.supabase.co',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'publishable-placeholder',
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: CONTROL_PUBLICO,
    },
  });
}

if (!fs.existsSync(estatico)) {
  console.error(`No existe ${path.relative(raiz, estatico)}: ejecutá primero el build.`);
  process.exit(2);
}

function* archivos(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* archivos(p);
    else yield p;
  }
}

let revisados = 0;
let controlEncontrado = false;
const hallazgos: string[] = [];
for (const archivo of archivos(estatico)) {
  revisados += 1;
  const contenido = fs.readFileSync(archivo).toString('latin1');
  if (contenido.includes(CONTROL_PUBLICO)) controlEncontrado = true;
  for (const [variable, valor] of Object.entries(SENTINELAS)) {
    if (contenido.includes(valor)) hallazgos.push(`${variable} en ${path.relative(raiz, archivo)}`);
  }
}

console.log(`Archivos revisados en .next/static/: ${revisados}`);
console.log(`Centinelas buscados: ${Object.keys(SENTINELAS).join(', ')}`);
if (hallazgos.length > 0) {
  console.error(`FALLO: ${hallazgos.length} coincidencia(s):\n  ${hallazgos.join('\n  ')}`);
  process.exit(1);
}
if (revisados === 0) {
  console.error('FALLO: .next/static/ está vacío; el build no generó el bundle del cliente.');
  process.exit(1);
}
if (!controlEncontrado) {
  console.error('FALLO: el control positivo NEXT_PUBLIC_VAPID_PUBLIC_KEY no aparece; la búsqueda no es concluyente.');
  process.exit(1);
}
console.log('Control positivo (NEXT_PUBLIC_VAPID_PUBLIC_KEY) presente en el bundle: sí');
console.log('OK: 0 coincidencias de secretos.');
