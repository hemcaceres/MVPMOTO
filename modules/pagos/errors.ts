const TECHNICAL_CODE_PATTERN = /\b[A-Z][A-Z0-9_]{2,}\b/;

const MENSAJES_POR_CODIGO: Record<string, string> = {
  NO_AUTENTICADO: 'Tenés que ingresar para continuar.',
  NO_AUTORIZADO: 'Tu cuenta no tiene permiso para realizar esta acción.',
  DATOS_INCOMPLETOS: 'Faltan datos para completar la operación.',
  ENVIO_NO_ENCONTRADO: 'No encontramos ese envío.',
  MOTIVO_REQUERIDO: 'Elegí un motivo antes de soltar el envío.',
  MOTIVO_DEMASIADO_LARGO: 'El motivo no puede superar los 220 caracteres.',
  ESTADO_INVALIDO: 'No podés realizar esta acción en el estado actual del envío.',
  REQUIERE_CONFIRMACION_CARGO:
    'Este envío ya fue aceptado. Si cancelás ahora, se aplica un cargo por cancelación.',
  ENVIO_EXPIRADO: 'Esta oferta ya venció.',
  MP_CONFIG_INVALIDA: 'El medio de pago no está disponible en este momento.',
  MP_STUB_BLOQUEADO_PRODUCCION: 'El simulador de pago no está habilitado en producción.',
  MP_FIRMA_INVALIDA: 'No pudimos validar la notificación de pago.',
  MP_FIRMA_EXPIRADA: 'La notificación de pago expiró.',
  MP_TRANSITORIO: 'No pudimos consultar el pago en este momento. Reintentá en unos segundos.',
  MP_ERROR: 'No pudimos iniciar el pago con Mercado Pago. Intentá otra vez.',
};

export function sanitizePagoMessage(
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

export function mapearCodigoErrorPago(
  code: string,
  rawMessage?: string | null,
  fallback?: string
): string {
  if (code && MENSAJES_POR_CODIGO[code]) {
    return MENSAJES_POR_CODIGO[code];
  }
  return sanitizePagoMessage(
    rawMessage,
    fallback ?? 'Ocurrió un problema con la operación. Intentá otra vez.'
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

export function parsearRespuestaPagoRpc(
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
  const message = mapearCodigoErrorPago(code, parsed.error?.message, fallbackMessage);

  return {
    ok: false,
    code,
    message,
    data: extraData,
  };
}
