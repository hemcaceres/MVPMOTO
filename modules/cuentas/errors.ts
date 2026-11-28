const TECHNICAL_CODE_PATTERN = /\b[A-Z][A-Z0-9_]{2,}\b/;

export function sanitizeUserMessage(rawMessage: string | undefined | null, fallback: string): string {
  if (!rawMessage) return fallback;
  const trimmed = rawMessage.trim();
  if (!trimmed || TECHNICAL_CODE_PATTERN.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function mapearErrorAuth(rawMessage?: string | null): string {
  const msg = (rawMessage ?? '').toLowerCase();

  if (msg.includes('invalid') || msg.includes('token') || msg.includes('otp')) {
    return 'El código es incorrecto o ya venció. Pedí uno nuevo e intentá otra vez.';
  }
  if (msg.includes('expired')) {
    return 'El código ya venció. Pedí uno nuevo para ingresar.';
  }
  if (msg.includes('rate limit') || msg.includes('too many') || msg.includes('seconds')) {
    return 'Esperá un momento antes de pedir otro código.';
  }
  if (msg.includes('email')) {
    return 'Revisá que el email esté bien escrito.';
  }

  return 'No pudimos validar tu ingreso. Intentá otra vez en unos segundos.';
}

type RpcPayload = {
  ok?: boolean;
  data?: unknown;
  error?: {
    code?: string;
    message?: string;
  };
};

export function parsearRespuestaRpc(
  payload: unknown,
  fallbackMessage: string
): { ok: true; data: Record<string, unknown> } | { ok: false; message: string } {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, message: fallbackMessage };
  }

  const parsed = payload as RpcPayload;
  if (parsed.ok) {
    return {
      ok: true,
      data: (parsed.data && typeof parsed.data === 'object' ? parsed.data : {}) as Record<
        string,
        unknown
      >,
    };
  }

  const code = parsed.error?.code ?? '';
  const messageByCode: Record<string, string> = {
    NO_AUTENTICADO: 'Tenés que ingresar antes de completar tu cuenta.',
    PERFIL_YA_EXISTE: 'Tu cuenta ya está registrada.',
    DATOS_INCOMPLETOS: 'Completá todos los campos obligatorios para seguir.',
    CUIT_INVALIDO: 'El CUIT debe tener 11 números.',
    DNI_INVALIDO: 'Ingresá un número de DNI válido (7 a 9 dígitos).',
    CVU_INVALIDO: 'El CVU o CBU debe tener exactamente 22 dígitos.',
    FOTO_DNI_INVALIDA: 'Tenés que subir la foto de tu DNI antes de continuar.',
  };

  if (code && messageByCode[code]) {
    return { ok: false, message: messageByCode[code] };
  }

  return {
    ok: false,
    message: sanitizeUserMessage(parsed.error?.message, fallbackMessage),
  };
}
