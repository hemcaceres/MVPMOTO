import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const DISPATCH_SECRET = process.env.DISPATCH_SECRET;
assert.ok(DISPATCH_SECRET, 'Falta DISPATCH_SECRET');

function psql(sql: string): string {
  return execFileSync(
    'docker',
    ['exec', 'supabase_db_MVPMOTO', 'psql', '-U', 'postgres', '-d', 'postgres', '-t', '-A', '-c', sql],
    { encoding: 'utf8' }
  ).trim();
}

async function waitForServer(url: string, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 401 || res.status === 405) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`El servidor Next.js no respondió en ${url}`);
}

async function run() {
  console.log('1. Verificando extensiones en esquema extensions...');
  const extOut = psql(
    "select e.extname || ':' || n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname in ('postgis','pg_cron','pg_net','btree_gist') order by e.extname;"
  );
  console.log(extOut);
  assert.ok(extOut.includes('btree_gist:extensions'));
  assert.ok(extOut.includes('pg_cron:pg_catalog') || extOut.includes('pg_cron:extensions'));
  assert.ok(extOut.includes('pg_net:extensions'));
  assert.ok(extOut.includes('postgis:extensions'));

  console.log('2. Verificando ST_Covers dentro y fuera de Puerto Iguazú...');
  const stOut = psql(`
    select
      extensions.ST_Covers(zona_servicio, extensions.ST_GeogFromText('SRID=4326;POINT(-54.5735 -25.5991)')) as dentro_iguazu,
      extensions.ST_Covers(zona_servicio, extensions.ST_GeogFromText('SRID=4326;POINT(-55.8960 -27.3670)')) as fuera_posadas
    from public.ciudades
    where codigo = 'IGU';
  `);
  console.log('ST_Covers:', stOut);
  assert.equal(stOut, 't|f', 'Plaza San Martín (Iguazú) debe dar t y Posadas debe dar f');

  console.log('3. Levantando Next.js local en 0.0.0.0:3000 para probar pg_cron -> pg_net -> /api/health/dispatch...');
  const server = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['next', 'start', '-H', '0.0.0.0', '-p', '3000'],
    // detached en POSIX: npx lanza next-server como hijo; matar sólo npx lo deja vivo y el test no termina.
    { stdio: 'ignore', shell: process.platform === 'win32', detached: process.platform !== 'win32' }
  );

  try {
    await waitForServer('http://127.0.0.1:3000/');

    // Verificar rechazo sin secreto
    const unauthRes = await fetch('http://127.0.0.1:3000/api/health/dispatch', { method: 'POST' });
    assert.equal(unauthRes.status, 401, 'Debe rechazar sin x-dispatch-secret');

    // Programar job pg_cron cada minuto y esperar ejecución real (máx 70s)
    const jobName = 'smoke_day0_health';
    psql(`select cron.unschedule('${jobName}') where exists (select 1 from cron.job where jobname = '${jobName}');`);
    const escapedSecret = DISPATCH_SECRET!.replace(/'/g, "''");
    psql(`
      select cron.schedule(
        '${jobName}',
        '* * * * *',
        $$select net.http_post(
          url := 'http://host.docker.internal:3000/api/health/dispatch',
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-dispatch-secret', '${escapedSecret}'),
          body := '{"source":"pg_cron_smoke"}'::jsonb
        );$$
      );
    `);

    console.log('Esperando ejecución real de pg_cron + pg_net (hasta 70s)...');
    let httpOk = false;
    const deadline = Date.now() + 70_000;
    while (Date.now() < deadline) {
      const resp = psql(`
        select status_code || '|' || coalesce(content, '')
        from net._http_response
        where content like '%dispatch-health%'
        order by created desc
        limit 1;
      `);
      if (resp.startsWith('200|')) {
        console.log('Respuesta pg_net recibida:', resp);
        httpOk = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }

    psql(`select cron.unschedule('${jobName}') where exists (select 1 from cron.job where jobname = '${jobName}');`);
    assert.ok(httpOk, 'pg_cron -> pg_net -> /api/health/dispatch debe devolver HTTP 200');
    console.log('OK: Humo Día 0 completo en verde.');
  } finally {
    if (process.platform === 'win32' && server.pid) {
      execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else if (server.pid) {
      process.kill(-server.pid, 'SIGTERM');
    }
  }
}

run().catch((err) => {
  console.error('FALLO en tests/smoke-day0.ts:', err);
  process.exit(1);
});
