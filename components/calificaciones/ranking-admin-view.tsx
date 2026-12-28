'use client';

import { useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Send, Star } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatDateTimeAr } from '@/lib/format';
import {
  enviarAdvertenciaManualAction,
  ocultarComentarioAction,
} from '@/modules/calificaciones/actions';
import {
  MOTIVOS_CALIFICACION,
  type AdvertenciaCalificacion,
  type CiudadRankingAdmin,
  type MotivoCalificacion,
  type MotociclistaRankingAdminItem,
} from '@/modules/calificaciones/types';
import { BadgeCalificacion } from './badge-calificacion';

const MOTIVO_LABEL = new Map<MotivoCalificacion, string>(
  MOTIVOS_CALIFICACION.map((m) => [m.value, m.label])
);

const NIVEL_LABEL: Record<'primera' | 'segunda' | 'manual', string> = {
  primera: 'Primera advertencia',
  segunda: 'Segunda advertencia',
  manual: 'Manual',
};

function formatearPromedio30d(promedio: number | null, cantidad: number): string {
  if (cantidad === 0 || promedio === null) return 'Sin notas';
  return `${promedio.toFixed(1).replace('.', ',')} ★ (${cantidad})`;
}

function MotociclistaAdminCard({
  item,
  onToggleComentario,
  onAdvertenciaEnviada,
}: {
  item: MotociclistaRankingAdminItem;
  onToggleComentario: (calificacionId: string, oculto: boolean) => void;
  onAdvertenciaEnviada: (
    motociclistaId: string,
    advertencia: AdvertenciaCalificacion
  ) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [mostrarFormAdv, setMostrarFormAdv] = useState(false);
  const [mensajeAdv, setMensajeAdv] = useState('');
  const [enviandoAdv, setEnviandoAdv] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const bajoPromedio30d =
    item.cantidad_30d >= 5 && item.promedio_30d !== null && item.promedio_30d < 3.5;

  async function handleToggleOculto(calificacionId: string, ocultoActual: boolean) {
    setTogglingId(calificacionId);
    setError(null);
    try {
      const res = await ocultarComentarioAction({
        calificacionId,
        oculto: !ocultoActual,
      });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      onToggleComentario(res.data.id, res.data.comentario_oculto);
    } catch {
      setError('Sin conexión. Intentá otra vez.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleEnviarAdvertencia(e: React.FormEvent) {
    e.preventDefault();
    if (enviandoAdv) return;
    setEnviandoAdv(true);
    setError(null);
    setFeedback(null);
    try {
      const texto = mensajeAdv.trim();
      const res = await enviarAdvertenciaManualAction({
        motociclistaId: item.motociclista_id,
        mensaje: texto.length > 0 ? texto : undefined,
      });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      onAdvertenciaEnviada(item.motociclista_id, res.data);
      setMensajeAdv('');
      setMostrarFormAdv(false);
      setFeedback('Advertencia enviada al motociclista.');
    } catch {
      setError('Sin conexión. Intentá otra vez.');
    } finally {
      setEnviandoAdv(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          {!item.es_nuevo && item.puesto !== null && (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-action-primary text-sm font-bold text-on-action-primary">
              {item.puesto}
            </span>
          )}
          <div>
            <p className="text-base font-bold text-ink-primary">{item.nombre_corto}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <BadgeCalificacion resumen={item} />
              <span
                className={`rounded-full border px-2.5 py-0.5 font-semibold ${
                  bajoPromedio30d
                    ? 'border-status-error/40 bg-status-error/10 text-status-error'
                    : 'border-border-hairline bg-surface-base text-ink-secondary'
                }`}
              >
                30 días: {formatearPromedio30d(item.promedio_30d, item.cantidad_30d)}
              </span>
              {item.advertencias.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-status-warning/50 bg-status-warning/15 px-2.5 py-0.5 font-semibold text-ink-primary">
                  <AlertTriangle className="h-3 w-3 text-brand-tierra" aria-hidden="true" />
                  {item.advertencias.length}{' '}
                  {item.advertencias.length === 1 ? 'advertencia' : 'advertencias'}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMostrarFormAdv((prev) => !prev)}
            className="flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-border-hairline bg-surface-base px-3 text-xs font-semibold text-ink-primary hover:border-ink-secondary"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mandar advertencia</span>
          </button>
          <button
            type="button"
            aria-expanded={abierto}
            onClick={() => setAbierto((prev) => !prev)}
            className="flex min-h-[44px] items-center rounded-[12px] border border-border-hairline bg-surface-base px-3 text-xs font-semibold text-ink-primary hover:border-ink-secondary"
          >
            {abierto
              ? 'Ocultar detalle'
              : `Ver detalle (${item.calificaciones.length})`}
          </button>
        </div>
      </div>

      <ErrorBanner message={error} />

      {feedback && (
        <p role="status" className="text-xs font-semibold text-status-success">
          {feedback}
        </p>
      )}

      {mostrarFormAdv && (
        <form
          onSubmit={(e) => void handleEnviarAdvertencia(e)}
          className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-base p-3"
        >
          <label
            htmlFor={`adv-${item.motociclista_id}`}
            className="text-xs font-semibold text-ink-primary"
          >
            Mensaje de advertencia (opcional)
          </label>
          <textarea
            id={`adv-${item.motociclista_id}`}
            rows={2}
            value={mensajeAdv}
            onChange={(e) => setMensajeAdv(e.target.value)}
            placeholder="Dejalo vacío para usar el mensaje estándar con los motivos recientes."
            className="w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3 py-2 text-sm text-ink-primary placeholder:text-ink-secondary focus:border-ink-primary focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={enviandoAdv}
              className="flex min-h-[44px] items-center justify-center rounded-[12px] bg-action-primary px-4 text-xs font-semibold text-on-action-primary disabled:opacity-50"
            >
              {enviandoAdv ? 'Enviando…' : 'Enviar advertencia'}
            </button>
            <button
              type="button"
              onClick={() => setMostrarFormAdv(false)}
              className="flex min-h-[44px] items-center justify-center rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-xs font-semibold text-ink-primary"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {abierto && (
        <div className="flex flex-col gap-4 border-t border-border-hairline pt-3">
          {item.advertencias.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink-secondary">
                Advertencias enviadas
              </h3>
              <ul className="flex flex-col gap-2">
                {item.advertencias.map((adv) => (
                  <li
                    key={adv.id}
                    className="rounded-[12px] border border-border-hairline bg-surface-base p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink-primary">
                        {NIVEL_LABEL[adv.nivel]}
                        {adv.resuelta_en ? ' · Resuelta' : ' · Activa'}
                      </span>
                      <span className="text-[11px] text-ink-secondary">
                        {formatDateTimeAr(adv.enviada_en)} hs
                      </span>
                    </div>
                    <p className="mt-1 text-ink-primary">{adv.mensaje}</p>
                    {adv.motivos_principales.length > 0 && (
                      <p className="mt-1 text-[11px] text-ink-secondary">
                        Motivos:{' '}
                        {adv.motivos_principales
                          .map((m) => MOTIVO_LABEL.get(m) ?? m)
                          .join(', ')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-ink-secondary">
              Puntuaciones ({item.calificaciones.length})
            </h3>
            {item.calificaciones.length === 0 ? (
              <p className="text-xs text-ink-secondary">Sin puntuaciones todavía.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {item.calificaciones.map((cal) => (
                  <li
                    key={cal.id}
                    className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-base p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex items-center gap-0.5"
                          aria-label={`${cal.estrellas} de 5 estrellas`}
                        >
                          {[1, 2, 3, 4, 5].map((valor) => (
                            <Star
                              key={valor}
                              className={`h-3.5 w-3.5 ${
                                valor <= cal.estrellas
                                  ? 'fill-brand-ocre text-brand-ocre'
                                  : 'text-ink-disabled'
                              }`}
                              aria-hidden="true"
                            />
                          ))}
                        </span>
                        <span className="font-semibold text-ink-primary">
                          {cal.cliente_nombre}
                        </span>
                        <span className="font-mono text-[11px] text-ink-secondary">
                          {cal.envio_numero}
                        </span>
                        {cal.comentario_oculto && (
                          <span className="rounded-full bg-status-error/10 px-2 py-0.5 text-[11px] font-semibold text-status-error">
                            Comentario oculto
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-ink-secondary">
                        {formatDateTimeAr(cal.creado_en)} hs
                      </span>
                    </div>

                    {cal.motivos.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {cal.motivos.map((m) => (
                          <span
                            key={m}
                            className="rounded-full border border-border-hairline bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-ink-secondary"
                          >
                            {MOTIVO_LABEL.get(m) ?? m}
                          </span>
                        ))}
                      </div>
                    )}

                    {cal.comentario && (
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p
                          className={`text-sm ${
                            cal.comentario_oculto
                              ? 'italic text-ink-disabled line-through'
                              : 'text-ink-primary'
                          }`}
                        >
                          {cal.comentario}
                        </p>
                        <button
                          type="button"
                          disabled={togglingId === cal.id}
                          onClick={() =>
                            void handleToggleOculto(cal.id, cal.comentario_oculto)
                          }
                          className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] border border-border-hairline bg-surface-raised px-3 text-xs font-semibold text-ink-primary hover:border-ink-secondary disabled:opacity-50"
                        >
                          {cal.comentario_oculto ? (
                            <>
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Mostrar comentario</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Ocultar comentario</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function RankingAdminView({
  ciudadesIniciales,
}: {
  ciudadesIniciales: CiudadRankingAdmin[];
}) {
  const [ciudades, setCiudades] =
    useState<CiudadRankingAdmin[]>(ciudadesIniciales);
  const [ciudadId, setCiudadId] = useState<string>(
    ciudadesIniciales[0]?.ciudad_id ?? ''
  );

  function handleToggleComentario(calificacionId: string, oculto: boolean) {
    setCiudades((prev) =>
      prev.map((ciudad) => ({
        ...ciudad,
        rankeados: ciudad.rankeados.map((m) => ({
          ...m,
          calificaciones: m.calificaciones.map((c) =>
            c.id === calificacionId ? { ...c, comentario_oculto: oculto } : c
          ),
        })),
        nuevos: ciudad.nuevos.map((m) => ({
          ...m,
          calificaciones: m.calificaciones.map((c) =>
            c.id === calificacionId ? { ...c, comentario_oculto: oculto } : c
          ),
        })),
      }))
    );
  }

  function handleAdvertenciaEnviada(
    motociclistaId: string,
    advertencia: AdvertenciaCalificacion
  ) {
    const actualizar = (m: MotociclistaRankingAdminItem) =>
      m.motociclista_id === motociclistaId
        ? { ...m, advertencias: [advertencia, ...m.advertencias] }
        : m;

    setCiudades((prev) =>
      prev.map((ciudad) => ({
        ...ciudad,
        rankeados: ciudad.rankeados.map(actualizar),
        nuevos: ciudad.nuevos.map(actualizar),
      }))
    );
  }

  if (ciudades.length === 0) {
    return (
      <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-6 text-center">
        <p className="text-base font-semibold text-ink-primary">
          Todavía no hay ciudades con motociclistas puntuados.
        </p>
      </div>
    );
  }

  const ciudadActual =
    ciudades.find((c) => c.ciudad_id === ciudadId) ?? ciudades[0];

  return (
    <div className="flex flex-col gap-5">
      {ciudades.length > 1 && (
        <div className="flex max-w-xs flex-col gap-1.5">
          <label
            htmlFor="admin-ranking-ciudad"
            className="text-xs font-semibold text-ink-secondary"
          >
            Ciudad
          </label>
          <select
            id="admin-ranking-ciudad"
            value={ciudadActual.ciudad_id}
            onChange={(e) => setCiudadId(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-raised px-3 text-sm font-semibold text-ink-primary focus:border-ink-primary focus:outline-none"
          >
            {ciudades.map((c) => (
              <option key={c.ciudad_id} value={c.ciudad_id}>
                {c.ciudad_nombre}
              </option>
            ))}
          </select>
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-bold text-ink-primary">
          Rankeados — {ciudadActual.ciudad_nombre}
        </h2>
        {ciudadActual.rankeados.length === 0 ? (
          <p className="rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-sm text-ink-secondary">
            Todavía no hay motociclistas con 5 puntuaciones en esta ciudad.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {ciudadActual.rankeados.map((item) => (
              <MotociclistaAdminCard
                key={item.motociclista_id}
                item={item}
                onToggleComentario={handleToggleComentario}
                onAdvertenciaEnviada={handleAdvertenciaEnviada}
              />
            ))}
          </ul>
        )}
      </section>

      {ciudadActual.nuevos.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-bold text-ink-primary">Nuevos</h2>
          <ul className="flex flex-col gap-3">
            {ciudadActual.nuevos.map((item) => (
              <MotociclistaAdminCard
                key={item.motociclista_id}
                item={item}
                onToggleComentario={handleToggleComentario}
                onAdvertenciaEnviada={handleAdvertenciaEnviada}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
