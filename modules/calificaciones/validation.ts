import { err, ok, type Result } from '@/lib/result';
import { MOTIVOS_CALIFICACION, type MotivoCalificacion } from './types';

const MOTIVOS_VALIDOS = new Set<string>(MOTIVOS_CALIFICACION.map((m) => m.value));

export const COMENTARIO_MAX_LEN = 200;

export function validarEstrellas(estrellas: unknown): Result<number> {
  if (typeof estrellas !== 'number' || !Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5) {
    return err('ESTRELLAS_INVALIDAS', 'Elegí entre 1 y 5 estrellas.');
  }
  return ok(estrellas);
}

export function validarComentario(comentario: unknown): Result<string | null> {
  if (comentario === undefined || comentario === null) {
    return ok(null);
  }
  if (typeof comentario !== 'string') {
    return err('COMENTARIO_INVALIDO', 'El comentario no es válido.');
  }
  const limpio = comentario.trim();
  if (!limpio) {
    return ok(null);
  }
  if (limpio.length > COMENTARIO_MAX_LEN) {
    return err(
      'COMENTARIO_LARGO',
      `El comentario no puede superar los ${COMENTARIO_MAX_LEN} caracteres.`
    );
  }
  return ok(limpio);
}

export function validarMotivos(
  estrellas: number,
  motivos: unknown
): Result<MotivoCalificacion[]> {
  if (estrellas >= 4) {
    return ok([]);
  }
  if (motivos === undefined || motivos === null) {
    return ok([]);
  }
  if (!Array.isArray(motivos)) {
    return err('MOTIVO_INVALIDO', 'Los motivos seleccionados no son válidos.');
  }
  const unicos: MotivoCalificacion[] = [];
  for (const m of motivos) {
    if (typeof m !== 'string' || !MOTIVOS_VALIDOS.has(m)) {
      return err('MOTIVO_INVALIDO', 'El motivo seleccionado no es válido.');
    }
    const typed = m as MotivoCalificacion;
    if (!unicos.includes(typed)) {
      unicos.push(typed);
    }
  }
  return ok(unicos);
}

export function validarCalificacionInput(input: {
  envioId: string;
  estrellas: number;
  comentario?: string;
  motivos?: MotivoCalificacion[];
}): Result<{
  envioId: string;
  estrellas: number;
  comentario: string | null;
  motivos: MotivoCalificacion[];
}> {
  const envioId = typeof input.envioId === 'string' ? input.envioId.trim() : '';
  if (!envioId) {
    return err('ENVIO_NO_ENCONTRADO', 'No encontramos el envío.');
  }
  const e = validarEstrellas(input.estrellas);
  if (!e.ok) return e;
  const c = validarComentario(input.comentario);
  if (!c.ok) return c;
  const m = validarMotivos(e.data, input.motivos);
  if (!m.ok) return m;

  return ok({
    envioId,
    estrellas: e.data,
    comentario: c.data,
    motivos: m.data,
  });
}
