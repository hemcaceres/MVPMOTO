import type { ServicioGoogleMaps } from '@/integrations/google-maps';
import { dispararDespachoInmediato } from '@/lib/despacho/trigger';
import { createAdminClient } from '@/lib/supabase/admin';

const BREVO_EMAIL_API_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_TIMEOUT_MS = 8000;

export type AdminDestinatario = {
  perfilId: string;
  nombre: string;
  email: string;
};

export type AvisoLimiteGoogleMapsInput = {
  servicio: ServicioGoogleMaps;
  mes: string;
  usos: number;
  umbral: number;
  respaldoAlLimiteGratis: boolean;
};

export type AvisoLimiteGoogleMapsDeps = {
  getAdminEmails?: () => Promise<AdminDestinatario[]>;
  fetchImpl?: typeof fetch;
  dispararPush?: (motivo: string) => void;
  brevoApiKey?: string;
  senderEmail?: string;
  senderName?: string;
};

const ETIQUETAS_SERVICIO: Record<ServicioGoogleMaps, string> = {
  maps_js: 'Mapas (Maps JavaScript)',
  autocomplete: 'Buscador (Autocomplete)',
  place_details: 'Detalle de lugar (Place Details)',
  routes: 'Rutas (Routes API)',
};

export async function obtenerEmailsAdmin(): Promise<AdminDestinatario[]> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('obtener_emails_admin');
  if (error || !Array.isArray(data)) {
    return [];
  }
  return data
    .filter((row): row is { perfil_id: string; nombre: string; email: string } => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
      const r = row as Record<string, unknown>;
      return typeof r.email === 'string' && r.email.trim().length > 0;
    })
    .map((row) => ({
      perfilId: String(row.perfil_id ?? ''),
      nombre: String(row.nombre ?? 'Administrador'),
      email: row.email.trim(),
    }));
}

export async function enviarAvisoLimiteGoogleMaps(
  input: AvisoLimiteGoogleMapsInput,
  deps?: AvisoLimiteGoogleMapsDeps
): Promise<{ mailEnviado: boolean; destinatarios: number; motivo?: string }> {
  // 1. Disparar despacho inmediato del outbox (el RPC registrar_uso_google_maps ya encoló push_admin)
  const disparar = deps?.dispararPush ?? dispararDespachoInmediato;
  disparar('google_maps_limite');

  // 2. Enviar mail por API de Brevo a los Administradores
  const apiKey = (deps?.brevoApiKey ?? process.env.BREVO_API_KEY ?? '').trim();
  const destinatarios = deps?.getAdminEmails
    ? await deps.getAdminEmails()
    : await obtenerEmailsAdmin();

  if (destinatarios.length === 0) {
    return { mailEnviado: false, destinatarios: 0, motivo: 'sin_destinatarios_admin' };
  }

  if (!apiKey) {
    return {
      mailEnviado: false,
      destinatarios: destinatarios.length,
      motivo: 'brevo_no_configurado',
    };
  }

  const senderEmail = (
    deps?.senderEmail ??
    process.env.BREVO_SENDER_EMAIL ??
    'no-responder@motoenvios.com.ar'
  ).trim();
  const senderName = (deps?.senderName ?? process.env.BREVO_SENDER_NAME ?? 'motoEnvios').trim();

  const etiqueta = ETIQUETAS_SERVICIO[input.servicio] ?? input.servicio;
  const modoTexto = input.respaldoAlLimiteGratis
    ? 'El servicio pasó automáticamente al respaldo de OpenStreetMap + OpenRouteService hasta el 1.º del mes siguiente.'
    : 'El cambio automático al respaldo está apagado, por lo que Google Maps sigue activo en modo pago.';

  const subject = `[motoEnvios] Límite gratis de Google Maps alcanzado (${etiqueta})`;
  const textContent = [
    `Hola,`,
    ``,
    `Se alcanzó el umbral preventivo de uso gratuito para ${etiqueta} en el mes ${input.mes}:`,
    `- Uso registrado: ${input.usos} / ${input.umbral} (límite gratis de Google: 10.000/mes).`,
    ``,
    modoTexto,
    `Tenés que decidir desde el Panel de Administrador (/admin/configuracion) cómo continuar.`,
  ].join('\n');

  const htmlContent = `
    <div style="font-family: sans-serif; line-height: 1.5; color: #111827;">
      <h2 style="margin: 0 0 12px;">Límite gratis de Google Maps alcanzado</h2>
      <p>Se alcanzó el umbral preventivo para <strong>${etiqueta}</strong> en el mes <strong>${input.mes}</strong>:</p>
      <ul>
        <li><strong>Uso registrado:</strong> ${input.usos} / ${input.umbral}</li>
        <li><strong>Cupo gratis mensual de Google:</strong> 10.000 por servicio</li>
      </ul>
      <p>${modoTexto}</p>
      <p>Tenés que decidir desde el Panel de Administrador (<code>/admin/configuracion</code>).</p>
    </div>
  `.trim();

  const fetchFn = deps?.fetchImpl ?? fetch;
  try {
    const res = await fetchFn(BREVO_EMAIL_API_URL, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: destinatarios.map((d) => ({ email: d.email, name: d.nombre })),
        subject,
        textContent,
        htmlContent,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
    });

    if (!res.ok) {
      return {
        mailEnviado: false,
        destinatarios: destinatarios.length,
        motivo: `brevo_http_${res.status}`,
      };
    }

    return { mailEnviado: true, destinatarios: destinatarios.length };
  } catch {
    return {
      mailEnviado: false,
      destinatarios: destinatarios.length,
      motivo: 'brevo_error_red',
    };
  }
}
