import { err, ok, type Result } from '@/lib/result';

const MENSAJES_ADMIN: Record<string, string> = {
  NO_AUTENTICADO: 'Tenés que ingresar para continuar.',
  NO_AUTORIZADO: 'Solo el administrador puede realizar esta acción.',
  ENVIO_NO_ENCONTRADO: 'No encontramos ese envío.',
  MOTOCICLISTA_NO_ENCONTRADO: 'No encontramos ese motociclista.',
  COMERCIO_NO_ENCONTRADO: 'No encontramos ese comercio.',
  REEMBOLSO_NO_ENCONTRADO: 'No encontramos ese reembolso.',
  MOTIVO_OBLIGATORIO: 'Ingresá un motivo para registrar la acción.',
  FLAGS_OBLIGATORIOS: 'Indicá explícitamente si corresponde liquidar y/o reembolsar.',
  ENVIO_YA_FINALIZADO:
    'El envío ya está en estado final. Usá un ajuste manual en movimientos si necesitás corregir saldos.',
  TRANSICION_NO_PERMITIDA: 'Esa transición de estado no está permitida.',
  LIQUIDACION_NO_APLICABLE: 'No corresponde liquidar en esta transición.',
  REEMBOLSO_NO_APLICABLE: 'No corresponde reembolsar en esta transición.',
  PAGO_NO_ENCONTRADO: 'No hay un pago aprobado para reembolsar en este envío.',
  REEMBOLSO_YA_EXISTENTE: 'Ya existe un reembolso previo registrado para este pago.',
  REEMBOLSO_SIN_MONTO: 'El monto resultante a reembolsar es cero o negativo.',
  FOTO_DNI_NO_ENCONTRADA: 'El motociclista no tiene foto de DNI registrada.',
  PERIODO_INVALIDO: 'El período indicado no es válido.',
  PERIODO_NO_CERRADO: 'Solo podés operar sobre períodos ya cerrados en Buenos Aires.',
  PERIODO_SUPERPUESTO: 'Ya existe una liquidación registrada que se superpone con ese período.',
  SALDO_NO_POSITIVO: 'El saldo neto del período debe ser mayor a cero.',
  LIQUIDACION_YA_EXISTE: 'Ese período ya fue liquidado.',
  REQUIERE_FACTURADO_PREVIO: 'Tenés que marcar el período como facturado antes de registrar el pago.',
  LIQUIDACION_YA_PAGADA: 'Ese período ya fue marcado como pagado.',
  ROL_NO_ELEGIBLE: 'Solo podés registrar ajustes para comercios o motociclistas.',
  SENTIDO_INVALIDO: 'El sentido del ajuste debe ser debe o haber.',
  MONTO_INVALIDO: 'El monto debe ser mayor a cero.',
  NOTA_OBLIGATORIA: 'Ingresá una nota explicando el motivo.',
  ESTADO_INVALIDO: 'La acción no es válida para el estado actual.',
  REINTENTO_EN_CURSO: 'Ya hay un reintento activo en curso para este reembolso.',
  PARAMETROS_INVALIDOS: 'Revisá los valores ingresados; todos los parámetros deben ser válidos.',
  COMISION_INVALIDA: 'El porcentaje de comisión debe estar entre 0 y 100.',
  CARGO_SUPERA_MINIMO: 'El cargo por cancelación no puede superar el precio mínimo.',
  FRANJAS_INVALIDAS: 'Las franjas críticas tienen un formato inválido.',
  ZONA_INVALIDA: 'El polígono de zona de servicio no es válido o se auto-intersecta.',
  ZONA_AREA_FUERA_DE_RANGO: 'El área de la zona de servicio debe estar entre 10.000 m² y 5.000 km².',
};

export function parseAdminRpcPayload(
  raw: unknown,
  fallbackMessage: string
): Result<Record<string, unknown>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return err('RPC_ERROR', fallbackMessage);
  }
  const obj = raw as Record<string, unknown>;
  if (obj.ok !== true) {
    const rpcErr =
      obj.error && typeof obj.error === 'object' && !Array.isArray(obj.error)
        ? (obj.error as Record<string, unknown>)
        : null;
    const code = typeof rpcErr?.code === 'string' ? rpcErr.code : 'RPC_ERROR';
    const message =
      MENSAJES_ADMIN[code] ??
      (typeof rpcErr?.message === 'string' && rpcErr.message.trim()
        ? rpcErr.message
        : fallbackMessage);
    return err(code, message);
  }
  if (!obj.data || typeof obj.data !== 'object' || Array.isArray(obj.data)) {
    return err('RPC_ERROR', fallbackMessage);
  }
  return ok(obj.data as Record<string, unknown>);
}
