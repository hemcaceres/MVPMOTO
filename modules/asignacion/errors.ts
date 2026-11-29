const TECHNICAL_CODE_PATTERN = /\b[A-Z][A-Z0-9_]{2,}\b/;

const MENSAJES_POR_CODIGO: Record<string, string> = {
  NO_AUTENTICADO: 'Tenés que ingresar para continuar.',
  NO_AUTORIZADO: 'Tu cuenta no tiene permiso para realizar esta acción.',
  DATOS_INCOMPLETOS: 'Faltan datos para completar la operación.',
  DATOS_PRIVADOS_INCOMPLETOS: 'Completá tus datos privados antes de conectarte.',
  SUSPENDIDO_ADMIN: 'Tu cuenta está suspendida por administración.',
  SUSPENDIDO_TEMPORAL: 'Tu cuenta está suspendida temporalmente.',
  COORDENADAS_INVALIDAS: 'No pudimos validar tu ubicación actual.',
  MOTOCICLISTA_NO_DISPONIBLE: 'Activá tu disponibilidad antes de continuar.',
  MOTOCICLISTA_NO_ELEGIBLE: 'No podés tomar este envío en este momento.',
  YA_TIENE_ENVIO_ACTIVO: 'Ya tenés un envío en curso.',
  UBICACION_VENCIDA: 'Actualizá tu ubicación antes de aceptar el envío.',
  ENVIO_NO_ENCONTRADO: 'No encontramos ese envío.',
  ENVIO_YA_TOMADO: 'Ya la tomó otro.',
  ENVIO_EXPIRADO: 'Este envío ya venció.',
  ESTADO_INVALIDO: 'No podés realizar esta acción en el estado actual del envío.',
  CANCELACION_NO_PERMITIDA: 'No podés cancelar este envío en su estado actual.',
  FUERA_DE_RADIO: 'El envío quedó fuera de tu radio actual.',
  OFERTA_NO_ENCONTRADA: 'No encontramos esa oferta.',
};

export function formatearHoraSuspensionBsAs(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
}

export function sanitizeAsignacionMessage(
  rawMessage: string | undefined | null,
  fallback: string
): string {
  if (!rawMessage) return fallback;
  const trimmed = rawMessage.trim();
  if (!trimmed || TECHNICAL_CODE_PATTERN.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function mapearCodigoErrorAsignacion(
  code: string,
  rawMessage?: string | null,
  fallback?: string,
  data?: Record<string, unknown>
): string {
  if (code === 'SUSPENDIDO_TEMPORAL' && typeof data?.suspendido_hasta === 'string') {
    const hora = formatearHoraSuspensionBsAs(data.suspendido_hasta);
    if (hora) {
      return `Podés volver a conectarte a las ${hora}.`;
    }
  }
  if (code && MENSAJES_POR_CODIGO[code]) {
    return MENSAJES_POR_CODIGO[code];
  }
  return sanitizeAsignacionMessage(
    rawMessage,
    fallback ?? 'Ocurrió un problema. Intentá otra vez.'
  );
}

type RpcPayload = {
  ok?: boolean;
  data?: unknown;
  error?: {
    code?: string;
    message?: string;
  };
};

export function parsearRespuestaAsignacionRpc(
  payload: unknown,
  fallbackMessage: string
):
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; code: string; message: string; data?: Record<string, unknown> } {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, code: 'RPC_INVALIDA', message: fallbackMessage };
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

  const extraData =
    parsed.data && typeof parsed.data === 'object'
      ? (parsed.data as Record<string, unknown>)
      : undefined;
  const code = parsed.error?.code ?? 'RPC_RECHAZO';
  const message = mapearCodigoErrorAsignacion(
    code,
    parsed.error?.message,
    fallbackMessage,
    extraData
  );

  return {
    ok: false,
    code,
    message,
    data: extraData,
  };
}
