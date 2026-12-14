const TECHNICAL_CODE_PATTERN = /\b[A-Z][A-Z0-9_]{2,}\b/;

export const MENSAJE_FUERA_DE_ZONA = 'Todavía no llegamos a tu zona.';

export const MENSAJE_DESTINO_OTRA_CIUDAD =
  'El destino tiene que estar en la misma ciudad que el origen. Por ahora no hacemos envíos entre ciudades.';

const MENSAJES_POR_CODIGO: Record<string, string> = {
  NO_AUTENTICADO: 'Tenés que ingresar para continuar.',
  NO_AUTORIZADO: 'Tu cuenta no tiene permiso para realizar esta acción.',
  DATOS_INCOMPLETOS: 'Completá todos los campos obligatorios para seguir.',
  COORDENADAS_INVALIDAS: 'No pudimos ubicar ese punto en el mapa. Probá moviendo el pin.',
  ORIGEN_FUERA_DE_ZONA: MENSAJE_FUERA_DE_ZONA,
  DESTINO_FUERA_DE_ZONA: MENSAJE_DESTINO_OTRA_CIUDAD,
  DISTANCIA_INVALIDA: 'No pudimos validar la distancia del recorrido. Revisá los puntos en el mapa.',
  PAGO_NO_DISPONIBLE: 'El pago para particulares no está disponible en este momento.',
  COTIZACION_NO_ENCONTRADA: 'No encontramos la cotización. Volvé a calcular el envío.',
  COTIZACION_YA_USADA: 'Esta cotización ya fue utilizada. Calculá un nuevo envío.',
  COTIZACION_VENCIDA: 'La cotización venció. Actualizá el precio antes de pedir.',
  PRECIO_CAMBIO: 'El precio cambió. Revisalo antes de pedir.',
  ENVIO_NO_ENCONTRADO: 'No encontramos ese envío.',
  ENVIO_EXPIRADO: 'Este envío ya venció.',
  ESTADO_INVALIDO: 'No podés realizar esta acción en el estado actual del envío.',
  REQUIERE_CONFIRMACION_CARGO:
    'Este envío ya fue aceptado. Si cancelás ahora, se aplica un cargo por cancelación.',
  CANCELACION_NO_PERMITIDA: 'No podés cancelar este envío en su estado actual.',
  REEMBOLSO_FALLIDO: 'No pudimos registrar el reembolso. Intentá otra vez.',
  MP_ERROR: 'No pudimos iniciar el pago con Mercado Pago. Intentá otra vez.',
  MP_CONFIG_INVALIDA: 'El medio de pago no está disponible en este momento.',
  MP_STUB_BLOQUEADO_PRODUCCION: 'El simulador de pago no está habilitado en producción.',
  PIN_FORMATO_INVALIDO: 'Ingresá los 4 dígitos del PIN.',
  PIN_INCORRECTO: 'PIN incorrecto. Revisalo con el cliente e intentá otra vez.',
  PIN_BLOQUEADO: "Llamá al cliente o marcá 'No pude entregar'.",
  ORS_INDISPONIBLE: 'No pudimos buscar direcciones en este momento. Podés mover el pin en el mapa.',
  ORS_SIN_RUTA: 'No encontramos un recorrido entre esos puntos. Probá ajustando los pines.',
};

export function sanitizeEnvioMessage(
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

export function mapearCodigoErrorEnvio(
  code: string,
  rawMessage?: string | null,
  fallback?: string,
  data?: Record<string, unknown>
): string {
  if (code === 'PIN_INCORRECTO' && typeof data?.intentos_restantes === 'number') {
    const restantes = Math.max(0, Math.floor(data.intentos_restantes));
    return restantes === 1
      ? 'PIN incorrecto. Te queda 1 intento.'
      : `PIN incorrecto. Te quedan ${restantes} intentos.`;
  }
  if (code && MENSAJES_POR_CODIGO[code]) {
    return MENSAJES_POR_CODIGO[code];
  }
  return sanitizeEnvioMessage(
    rawMessage,
    fallback ?? 'Ocurrió un problema con el envío. Intentá otra vez.'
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

export function parsearRespuestaEnvioRpc(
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
  const message = mapearCodigoErrorEnvio(code, parsed.error?.message, fallbackMessage, extraData);

  return {
    ok: false,
    code,
    message,
    data: extraData,
  };
}
