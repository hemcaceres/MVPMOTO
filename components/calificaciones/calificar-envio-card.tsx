'use client';

import { useState } from 'react';
import { Star } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { calificarEnvioAction } from '@/modules/calificaciones/actions';
import {
  MOTIVOS_CALIFICACION,
  type CalificacionClienteItem,
  type MotivoCalificacion,
} from '@/modules/calificaciones/types';

const MAX_COMENTARIO = 200;

type Props = {
  envioId: string;
  motociclistaNombre?: string | null;
  calificacionInicial?: CalificacionClienteItem | null;
  titulo?: string;
  onGuardado?: (calificacion: CalificacionClienteItem) => void;
  onCerrar?: () => void;
  textoCerrar?: string;
};

export function CalificarEnvioCard({
  envioId,
  motociclistaNombre,
  calificacionInicial = null,
  titulo,
  onGuardado,
  onCerrar,
  textoCerrar = 'Más tarde',
}: Props) {
  const [estrellas, setEstrellas] = useState<number>(calificacionInicial?.estrellas ?? 0);
  const [motivos, setMotivos] = useState<MotivoCalificacion[]>(
    calificacionInicial?.motivos ?? []
  );
  const [comentario, setComentario] = useState<string>(
    calificacionInicial?.comentario ?? ''
  );
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardadoOk, setGuardadoOk] = useState(false);

  const nombreMostrar = motociclistaNombre?.trim() || 'el motociclista';
  const encabezado =
    titulo ??
    (calificacionInicial
      ? `Editá tu puntuación para ${nombreMostrar}`
      : `¿Cómo te fue con ${nombreMostrar}?`);

  const mostrarMotivos = estrellas >= 1 && estrellas <= 3;

  function toggleMotivo(motivo: MotivoCalificacion) {
    setMotivos((prev) =>
      prev.includes(motivo) ? prev.filter((m) => m !== motivo) : [...prev, motivo]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (estrellas < 1 || estrellas > 5 || enviando) return;

    setEnviando(true);
    setError(null);
    setGuardadoOk(false);

    try {
      const comentarioLimpio = comentario.trim();
      const res = await calificarEnvioAction({
        envioId,
        estrellas,
        comentario: comentarioLimpio.length > 0 ? comentarioLimpio : undefined,
        motivos: mostrarMotivos && motivos.length > 0 ? motivos : undefined,
      });

      if (!res.ok) {
        setError(res.error.message);
        return;
      }

      setGuardadoOk(true);
      onGuardado?.(res.data);
    } catch {
      setError('Sin conexión. Intentá otra vez.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-base p-4 text-left"
    >
      <div>
        <h2 className="text-base font-bold text-ink-primary">{encabezado}</h2>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Tu puntuación ayuda a mejorar el servicio. Los comentarios son anónimos.
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="Elegí de 1 a 5 estrellas"
        className="flex items-center justify-between gap-1"
      >
        {[1, 2, 3, 4, 5].map((valor) => {
          const activa = valor <= estrellas;
          const seleccionada = valor === estrellas;
          return (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={seleccionada}
              aria-label={valor === 1 ? '1 estrella' : `${valor} estrellas`}
              onClick={() => {
                setEstrellas(valor);
                if (valor > 3) setMotivos([]);
                setGuardadoOk(false);
              }}
              className={`flex min-h-[48px] min-w-[48px] flex-1 items-center justify-center rounded-[12px] border transition-colors ${
                activa
                  ? 'border-brand-ocre bg-brand-ocre/15 text-brand-ocre'
                  : 'border-border-hairline bg-surface-raised text-ink-disabled hover:text-ink-secondary'
              }`}
            >
              <Star
                className={`h-6 w-6 ${activa ? 'fill-brand-ocre' : ''}`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>

      {mostrarMotivos && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-xs font-semibold text-ink-primary">
            ¿Qué falló? (opcional)
          </legend>
          <div className="flex flex-wrap gap-2">
            {MOTIVOS_CALIFICACION.map((item) => {
              const activo = motivos.includes(item.value);
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => toggleMotivo(item.value)}
                  className={`min-h-[44px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                    activo
                      ? 'border-action-primary bg-action-primary text-on-action-primary'
                      : 'border-border-hairline bg-surface-raised text-ink-primary hover:border-ink-secondary'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <label
            htmlFor={`comentario-${envioId}`}
            className="text-xs font-semibold text-ink-primary"
          >
            Comentario (opcional)
          </label>
          <span className="text-[11px] text-ink-secondary">
            {comentario.length}/{MAX_COMENTARIO}
          </span>
        </div>
        <textarea
          id={`comentario-${envioId}`}
          rows={3}
          maxLength={MAX_COMENTARIO}
          value={comentario}
          onChange={(e) => {
            setComentario(e.target.value.slice(0, MAX_COMENTARIO));
            setGuardadoOk(false);
          }}
          placeholder="Contá brevemente cómo fue la entrega"
          className="w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3 py-2 text-sm text-ink-primary placeholder:text-ink-secondary focus:border-ink-primary focus:outline-none"
        />
      </div>

      <ErrorBanner message={error} />

      {guardadoOk && (
        <p
          role="status"
          aria-live="polite"
          className="text-sm font-semibold text-status-success"
        >
          ¡Gracias por puntuar!
        </p>
      )}

      <div className="flex flex-col gap-2 pt-1 sm:flex-row">
        <button
          type="submit"
          disabled={estrellas < 1 || enviando}
          className="flex min-h-[48px] flex-1 items-center justify-center rounded-[12px] bg-action-primary px-4 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {enviando
            ? 'Guardando…'
            : calificacionInicial
              ? 'Guardar cambios'
              : 'Enviar puntuación'}
        </button>
        {onCerrar && (
          <button
            type="button"
            disabled={enviando}
            onClick={onCerrar}
            className="flex min-h-[48px] items-center justify-center rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-sm font-semibold text-ink-primary transition-colors hover:border-ink-secondary"
          >
            {textoCerrar}
          </button>
        )}
      </div>
    </form>
  );
}
