import { formatearResumenCalificacion } from '@/modules/calificaciones/types';

type Props = {
  resumen: {
    cantidad: number;
    promedio: number | null;
    es_nuevo: boolean;
  };
  className?: string;
};

export function BadgeCalificacion({ resumen, className = '' }: Props) {
  const texto = formatearResumenCalificacion(resumen);
  const esNuevo = resumen.es_nuevo || resumen.cantidad < 5 || resumen.promedio === null;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-border-hairline bg-surface-base px-2.5 py-0.5 text-xs font-semibold ${
        esNuevo ? 'text-ink-secondary' : 'text-ink-primary'
      } ${className}`}
      aria-label={
        esNuevo
          ? 'Motociclista nuevo'
          : `Promedio ${texto.replace('★', 'estrellas')}`
      }
    >
      {texto}
    </span>
  );
}
