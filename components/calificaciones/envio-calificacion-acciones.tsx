'use client';

import { useState } from 'react';
import { Star } from 'lucide-react';
import type { CalificacionClienteItem } from '@/modules/calificaciones/types';
import { CalificarEnvioCard } from './calificar-envio-card';

type Props = {
  envioId: string;
  puedeCalificar: boolean;
  calificacionInicial: CalificacionClienteItem | null;
  motociclistaNombre?: string | null;
};

export function EnvioCalificacionAcciones({
  envioId,
  puedeCalificar,
  calificacionInicial,
  motociclistaNombre,
}: Props) {
  const [calificacion, setCalificacion] = useState<CalificacionClienteItem | null>(
    calificacionInicial
  );
  const [abierto, setAbierto] = useState(false);

  if (!calificacion && !puedeCalificar) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border-hairline pt-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {calificacion ? (
          <div
            className="flex items-center gap-1"
            aria-label={`Tu puntuación: ${calificacion.estrellas} de 5 estrellas`}
          >
            <span className="mr-1 text-xs font-semibold text-ink-secondary">
              Tu puntuación:
            </span>
            {[1, 2, 3, 4, 5].map((valor) => (
              <Star
                key={valor}
                className={`h-4 w-4 ${
                  valor <= calificacion.estrellas
                    ? 'fill-brand-ocre text-brand-ocre'
                    : 'text-ink-disabled'
                }`}
                aria-hidden="true"
              />
            ))}
          </div>
        ) : (
          <span className="text-xs font-medium text-ink-secondary">
            Todavía no puntuaste este envío.
          </span>
        )}

        {puedeCalificar && !abierto && (
          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="flex min-h-[44px] items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-3 text-xs font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
          >
            {calificacion ? 'Editar puntuación' : 'Puntuar'}
          </button>
        )}
      </div>

      {calificacion?.comentario && !abierto && (
        <p className="text-xs italic text-ink-secondary">
          “{calificacion.comentario}”
        </p>
      )}

      {abierto && puedeCalificar && (
        <CalificarEnvioCard
          envioId={envioId}
          motociclistaNombre={motociclistaNombre}
          calificacionInicial={calificacion}
          onGuardado={(nueva) => {
            setCalificacion(nueva);
            setAbierto(false);
          }}
          onCerrar={() => setAbierto(false)}
          textoCerrar="Cancelar"
        />
      )}
    </div>
  );
}
