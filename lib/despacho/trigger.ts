import { after } from 'next/server';

function resolveServerDispatchUrl(): string {
  const configured =
    process.env.DISPATCH_INTERNAL_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.VERCEL_URL?.trim() ||
    'http://127.0.0.1:3000';

  if (configured.startsWith('http://') || configured.startsWith('https://')) {
    return `${configured.replace(/\/$/, '')}/api/tareas/despachar`;
  }
  return `https://${configured.replace(/\/$/, '')}/api/tareas/despachar`;
}

async function ejecutarDisparoBestEffort(origen: string): Promise<void> {
  const secret = process.env.DISPATCH_SECRET?.trim();
  if (!secret) return;

  try {
    await fetch(resolveServerDispatchUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-dispatch-secret': secret,
      },
      body: JSON.stringify({ source: origen }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Best-effort: el job pg_cron de respaldo reintentará la outbox.
  }
}

/**
 * Programa el disparo inmediato best-effort de /api/tareas/despachar usando after()
 * de next/server y URL derivada exclusivamente de variables de entorno de servidor.
 */
export function dispararDespachoInmediato(origen: string): void {
  try {
    after(async () => {
      await ejecutarDisparoBestEffort(origen);
    });
  } catch {
    // Fuera de request Next.js (p. ej. scripts/tests directos): fallback best-effort no bloqueante.
    void ejecutarDisparoBestEffort(origen);
  }
}
