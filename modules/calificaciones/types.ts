export type MotivoCalificacion =
  | 'llego_tarde'
  | 'mal_trato'
  | 'paquete_danado'
  | 'no_siguio_indicaciones'
  | 'otro';

export const MOTIVOS_CALIFICACION: readonly {
  value: MotivoCalificacion;
  label: string;
}[] = [
  { value: 'llego_tarde', label: 'Llegó tarde' },
  { value: 'mal_trato', label: 'Mal trato' },
  { value: 'paquete_danado', label: 'Paquete dañado' },
  { value: 'no_siguio_indicaciones', label: 'No siguió las indicaciones' },
  { value: 'otro', label: 'Otro' },
] as const;

export type ResumenCalificacionMotociclista = {
  motociclista_id: string;
  cantidad: number;
  promedio: number | null;
  es_nuevo: boolean;
};

export type ComentarioRanking = {
  id: string;
  estrellas: number;
  comentario: string;
  creado_en: string;
};

export type MotociclistaRankingItem = {
  motociclista_id: string;
  nombre_corto: string;
  promedio: number | null;
  cantidad: number;
  es_nuevo: boolean;
  puesto: number | null;
  comentarios: ComentarioRanking[];
};

export type CiudadRanking = {
  ciudad_id: string;
  ciudad_nombre: string;
  ciudad_codigo: string;
  rankeados: MotociclistaRankingItem[];
  nuevos: MotociclistaRankingItem[];
};

export type CalificacionClienteItem = {
  id: string;
  envio_id: string;
  motociclista_id: string;
  estrellas: number;
  motivos: MotivoCalificacion[];
  comentario: string | null;
  creado_en: string;
  actualizado_en: string;
};

export type NivelAdvertencia = 'primera' | 'segunda' | 'manual';

export type AdvertenciaCalificacion = {
  id: string;
  nivel: NivelAdvertencia;
  promedio_30d: number | null;
  cantidad_30d: number;
  motivos_principales: MotivoCalificacion[];
  mensaje: string;
  enviada_por?: string | null;
  enviada_en: string;
  resuelta_en: string | null;
};

export type MiRankingMotociclista = {
  motociclista_id: string;
  ciudad_id: string | null;
  ciudad_nombre: string | null;
  puesto: number | null;
  total_rankeados: number;
  promedio: number | null;
  cantidad: number;
  es_nuevo: boolean;
  comentarios: ComentarioRanking[];
  advertencias: AdvertenciaCalificacion[];
};

export type CalificacionAdminItem = {
  id: string;
  envio_id: string;
  envio_numero: string;
  cliente_id: string;
  cliente_nombre: string;
  estrellas: number;
  motivos: MotivoCalificacion[];
  comentario: string | null;
  comentario_oculto: boolean;
  creado_en: string;
  actualizado_en: string;
};

export type MotociclistaRankingAdminItem = {
  motociclista_id: string;
  nombre_corto: string;
  promedio: number | null;
  cantidad: number;
  es_nuevo: boolean;
  puesto: number | null;
  promedio_30d: number | null;
  cantidad_30d: number;
  calificaciones: CalificacionAdminItem[];
  advertencias: AdvertenciaCalificacion[];
};

export type CiudadRankingAdmin = {
  ciudad_id: string;
  ciudad_nombre: string;
  ciudad_codigo: string;
  rankeados: MotociclistaRankingAdminItem[];
  nuevos: MotociclistaRankingAdminItem[];
};

const SIETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

export function formatearResumenCalificacion(resumen: {
  cantidad: number;
  promedio: number | null;
  es_nuevo: boolean;
}): string {
  if (resumen.es_nuevo || resumen.cantidad < 5 || resumen.promedio === null) {
    return 'Nuevo';
  }
  const promedioTxt = resumen.promedio.toFixed(1).replace('.', ',');
  return `${promedioTxt} ★ · ${resumen.cantidad}`;
}

export function puedeCalificarEnvio(
  envio: { estado: string; finalizado_en: string | null },
  ahora: Date = new Date()
): boolean {
  if (envio.estado !== 'entregado') {
    return false;
  }
  if (!envio.finalizado_en) {
    return false;
  }
  const finalizadoMs = Date.parse(envio.finalizado_en);
  if (!Number.isFinite(finalizadoMs)) {
    return false;
  }
  const diff = ahora.getTime() - finalizadoMs;
  return diff <= SIETE_DIAS_MS;
}
