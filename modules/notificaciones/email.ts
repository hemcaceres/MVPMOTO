const BREVO_EMAIL_API_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_TIMEOUT_MS = 8000;

export type EmailDestinatario = {
  email: string;
  name?: string;
};

export type EnviarEmailInput = {
  to: EmailDestinatario[];
  subject: string;
  textContent: string;
  htmlContent: string;
};

export type EnviarEmailDeps = {
  fetchImpl?: typeof fetch;
  brevoApiKey?: string;
  senderEmail?: string;
  senderName?: string;
};

export type EnviarEmailResult = {
  ok: boolean;
  transient: boolean;
  motivo?: string;
};

/**
 * Envía un correo transaccional vía Brevo API sin exponer secretos.
 * Si `BREVO_API_KEY` no está configurada devuelve `ok: false, transient: false, motivo: 'brevo_no_configurado'`.
 */
export async function enviarEmailTransaccional(
  input: EnviarEmailInput,
  deps?: EnviarEmailDeps
): Promise<EnviarEmailResult> {
  const apiKey = (deps?.brevoApiKey ?? process.env.BREVO_API_KEY ?? '').trim();
  if (!input.to || input.to.length === 0) {
    return { ok: false, transient: false, motivo: 'sin_destinatarios' };
  }
  if (!apiKey) {
    return { ok: false, transient: false, motivo: 'brevo_no_configurado' };
  }

  const senderEmail = (
    deps?.senderEmail ??
    process.env.BREVO_SENDER_EMAIL ??
    'no-responder@motoenvios.com.ar'
  ).trim();
  const senderName = (deps?.senderName ?? process.env.BREVO_SENDER_NAME ?? 'motoEnvios').trim();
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
        to: input.to.map((d) => ({ email: d.email.trim(), name: d.name ?? d.email.trim() })),
        subject: input.subject,
        textContent: input.textContent,
        htmlContent: input.htmlContent,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
    });

    if (!res.ok) {
      const transient = res.status >= 500 || res.status === 429;
      return { ok: false, transient, motivo: `brevo_http_${res.status}` };
    }

    return { ok: true, transient: false };
  } catch {
    return { ok: false, transient: true, motivo: 'brevo_error_red' };
  }
}
