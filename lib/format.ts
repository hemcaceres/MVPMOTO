const AR_TIMEZONE = 'America/Argentina/Buenos_Aires';

/**
 * Formatea un monto entero en centavos de ARS a moneda local sin decimales
 * cuando es exacto o con 2 decimales cuando corresponde.
 */
export function formatArsFromCents(centavos: number | bigint): string {
  const numeric = typeof centavos === 'bigint' ? Number(centavos) : centavos;
  const pesos = numeric / 100;
  const hasDecimals = numeric % 100 !== 0;

  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(pesos);
}

/**
 * Formatea una fecha ISO/Date en horario de Buenos Aires.
 */
export function formatDateTimeAr(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: AR_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/**
 * Formatea una hora HH:MM en horario de Buenos Aires.
 */
export function formatTimeAr(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: AR_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/**
 * Sanitiza un número telefónico para construir un enlace tel: seguro.
 */
export function sanitizeTelHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  return `tel:${hasPlus ? '+' : ''}${digits}`;
}
