const PESOS_BLOQUE_1 = [7, 1, 3, 9, 7, 1, 3];
const PESOS_BLOQUE_2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];
const PESOS_CUIL_CUIT = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const ALIAS_REGEX = /^[a-zA-Z0-9.-]{6,20}$/;

export type TipoDestinoCobro = 'cbu' | 'cvu' | 'alias';

export type ResultadoValidacionCvuCbu =
  | { valido: true; valor: string; tipo: 'cbu' | 'cvu' }
  | { valido: false; error: string };

export function normalizarCvuCbu(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s+/g, '');
}

/**
 * Valida un CBU o CVU argentino de 22 dígitos con dígitos verificadores BCRA.
 * Un CVU comienza con '000'; el resto se clasifica como CBU.
 */
export function validarCvuCbu(raw: string | null | undefined): ResultadoValidacionCvuCbu {
  const valor = normalizarCvuCbu(raw);
  if (!/^[0-9]{22}$/.test(valor)) {
    return { valido: false, error: 'El CBU/CVU debe tener exactamente 22 dígitos numéricos.' };
  }

  let s1 = 0;
  for (let i = 0; i < 7; i += 1) {
    s1 += Number(valor[i]) * PESOS_BLOQUE_1[i];
  }
  const dv1 = (10 - (s1 % 10)) % 10;
  if (dv1 !== Number(valor[7])) {
    return {
      valido: false,
      error: 'El CBU/CVU tiene el dígito verificador del primer bloque inválido.',
    };
  }

  let s2 = 0;
  for (let i = 0; i < 13; i += 1) {
    s2 += Number(valor[8 + i]) * PESOS_BLOQUE_2[i];
  }
  const dv2 = (10 - (s2 % 10)) % 10;
  if (dv2 !== Number(valor[21])) {
    return {
      valido: false,
      error: 'El CBU/CVU tiene el dígito verificador del segundo bloque inválido.',
    };
  }

  return {
    valido: true,
    valor,
    tipo: valor.startsWith('000') ? 'cvu' : 'cbu',
  };
}

export function validarAlias(
  raw: string | null | undefined
): { valido: true; valor: string } | { valido: false; error: string } {
  const valor = (raw ?? '').trim();
  if (!ALIAS_REGEX.test(valor)) {
    return {
      valido: false,
      error: 'El alias debe tener entre 6 y 20 caracteres (letras, números, punto o guion).',
    };
  }
  return { valido: true, valor };
}

export function validarCuilCuit(
  raw: string | null | undefined
): { valido: true; valor: string } | { valido: false; error: string } {
  const valor = (raw ?? '').replace(/[^0-9]/g, '');
  if (!/^[0-9]{11}$/.test(valor)) {
    return { valido: false, error: 'El CUIL/CUIT debe tener 11 dígitos.' };
  }

  let suma = 0;
  for (let i = 0; i < 10; i += 1) {
    suma += Number(valor[i]) * PESOS_CUIL_CUIT[i];
  }
  const resto = suma % 11;
  if (resto === 1) {
    return { valido: false, error: 'El CUIL/CUIT ingresado no es válido.' };
  }
  const dv = resto === 0 ? 0 : 11 - resto;
  if (dv !== Number(valor[10])) {
    return { valido: false, error: 'El dígito verificador del CUIL/CUIT es inválido.' };
  }
  return { valido: true, valor };
}

export function validarDatosCobro(input: {
  cvuCbu?: string | null;
  alias?: string | null;
  titularNombre?: string | null;
  cuilCuit?: string | null;
}):
  | {
      valido: true;
      cvuCbu: string | null;
      alias: string | null;
      titularNombre: string;
      cuilCuit: string | null;
      tipo: TipoDestinoCobro;
    }
  | { valido: false; code: string; error: string } {
  const cvuRaw = normalizarCvuCbu(input.cvuCbu);
  const aliasRaw = (input.alias ?? '').trim();
  const titularNombre = (input.titularNombre ?? '').trim();
  const cuilRaw = (input.cuilCuit ?? '').replace(/[^0-9]/g, '');

  if (!cvuRaw && !aliasRaw) {
    return {
      valido: false,
      code: 'DATOS_INCOMPLETOS',
      error: 'Ingresá un CBU/CVU o un alias para poder cobrar.',
    };
  }

  if (!titularNombre) {
    return {
      valido: false,
      code: 'TITULAR_OBLIGATORIO',
      error: 'Ingresá el nombre del titular de la cuenta.',
    };
  }

  let cvuCbu: string | null = null;
  let tipoCvu: 'cbu' | 'cvu' | null = null;
  if (cvuRaw) {
    const res = validarCvuCbu(cvuRaw);
    if (!res.valido) {
      return { valido: false, code: 'CVU_CBU_INVALIDO', error: res.error };
    }
    cvuCbu = res.valor;
    tipoCvu = res.tipo;
  }

  let alias: string | null = null;
  if (aliasRaw) {
    const res = validarAlias(aliasRaw);
    if (!res.valido) {
      return { valido: false, code: 'ALIAS_INVALIDO', error: res.error };
    }
    alias = res.valor;
  }

  let cuilCuit: string | null = null;
  if (cuilRaw) {
    const res = validarCuilCuit(cuilRaw);
    if (!res.valido) {
      return { valido: false, code: 'CUIL_CUIT_INVALIDO', error: res.error };
    }
    cuilCuit = res.valor;
  }

  return {
    valido: true,
    cvuCbu,
    alias,
    titularNombre,
    cuilCuit,
    tipo: tipoCvu ?? 'alias',
  };
}

export function enmascararValor(valor: string | null | undefined): string | null {
  const clean = (valor ?? '').trim();
  if (!clean) return null;
  if (clean.length <= 4) return '*'.repeat(clean.length);
  return `****${clean.slice(-4)}`;
}

/**
 * Sanitiza una celda CSV contra inyección de fórmulas en hojas de cálculo
 * (=, +, -, @, tab, CR al inicio) y aplica escape RFC 4180.
 */
export function sanitizarCeldaCsv(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function formatearCsvPagos(
  rows: Array<{
    nombre: string;
    titularNombre: string;
    destinoTipo: string;
    destinoValor: string;
    cuilCuit: string | null;
    montoCentavos: number;
    estado: string;
    fecha: string;
    referenciaOperacion: string | null;
  }>
): string {
  const header = [
    'Motociclista',
    'Titular',
    'Tipo destino',
    'CBU/CVU o Alias',
    'CUIL/CUIT',
    'Monto (ARS)',
    'Estado',
    'Fecha',
    'Número de operación',
  ];

  const lines = [header.map(sanitizarCeldaCsv).join(',')];
  for (const r of rows) {
    const montoPesos = (r.montoCentavos / 100).toFixed(2);
    lines.push(
      [
        r.nombre,
        r.titularNombre,
        r.destinoTipo.toUpperCase(),
        r.destinoValor,
        r.cuilCuit ?? '',
        montoPesos,
        r.estado,
        r.fecha,
        r.referenciaOperacion ?? '',
      ]
        .map(sanitizarCeldaCsv)
        .join(',')
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Calcula el timestamp ISO correspondiente a las 23:59:59.999 del día anterior
 * en la zona horaria America/Argentina/Buenos_Aires (UTC-3).
 */
export function obtenerFinDeAyerBaIso(ahora: Date = new Date()): string {
  const hoyBa = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
  // 00:00:00.000 de hoy en Buenos Aires (UTC-3) menos 1 ms = 23:59:59.999 de ayer BA
  const inicioHoyBa = new Date(`${hoyBa}T00:00:00.000-03:00`);
  return new Date(inicioHoyBa.getTime() - 1).toISOString();
}
