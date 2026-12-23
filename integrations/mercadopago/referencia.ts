/**
 * Referencia externa (`external_reference`) de las Orders de Mercado Pago que pagan la
 * cuenta corriente de un Comercio. La API de Orders sólo acepta letras, números, `-` y `_`
 * (rechaza `cc:<uuid>` con `property_value ... does not match pattern`), por eso el prefijo
 * es `cc_`. Los envíos usan el UUID del envío sin prefijo.
 */
export const PREFIJO_REFERENCIA_PAGO_CC = 'cc_';

const REFERENCIA_PAGO_CC_REGEX =
  /^cc_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function referenciaPagoCuentaCorriente(pagoCcId: string): string {
  return `${PREFIJO_REFERENCIA_PAGO_CC}${pagoCcId}`;
}

/** Devuelve el id del pago de cuenta corriente si la referencia es de ese tipo; si no, `null`. */
export function pagoCcIdDesdeReferencia(referencia: string | null | undefined): string | null {
  if (!referencia) return null;
  const match = REFERENCIA_PAGO_CC_REGEX.exec(referencia);
  return match ? match[1] : null;
}
