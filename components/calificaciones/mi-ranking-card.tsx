import { AlertTriangle, Star } from 'lucide-react';
import { formatDateTimeAr } from '@/lib/format';
import {
  MOTIVOS_CALIFICACION,
  type MiRankingMotociclista,
  type MotivoCalificacion,
} from '@/modules/calificaciones/types';
import { BadgeCalificacion } from './badge-calificacion';

const MOTIVO_LABEL = new Map<MotivoCalificacion, string>(
  MOTIVOS_CALIFICACION.map((m) => [m.value, m.label])
);

const NIVEL_LABEL: Record<'primera' | 'segunda' | 'manual', string> = {
  primera: 'Primera advertencia',
  segunda: 'Segunda advertencia',
  manual: 'Aviso del equipo',
};

export function MiRankingCard({
  miRanking,
}: {
  miRanking: MiRankingMotociclista;
}) {
  const advertenciasActivas = miRanking.advertencias.filter(
    (a) => a.resuelta_en === null
  );

  return (
    <section
      aria-label="Tu calificación"
      className="flex flex-col gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-secondary">
            Tu posición{miRanking.ciudad_nombre ? ` · ${miRanking.ciudad_nombre}` : ''}
          </p>
          <p className="mt-0.5 text-[24px] font-bold leading-tight text-ink-primary">
            {miRanking.es_nuevo || miRanking.puesto === null
              ? 'Nuevo'
              : `Puesto #${miRanking.puesto} de ${miRanking.total_rankeados}`}
          </p>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {miRanking.cantidad}{' '}
            {miRanking.cantidad === 1 ? 'puntuación' : 'puntuaciones'} recibidas
          </p>
        </div>

        <BadgeCalificacion resumen={miRanking} className="shrink-0 text-sm" />
      </div>

      {advertenciasActivas.length > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-[12px] border border-status-warning/50 bg-status-warning/15 p-3"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-ink-primary">
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-brand-tierra"
              aria-hidden="true"
            />
            <span>Tenés una advertencia activa</span>
          </div>
          {advertenciasActivas.map((adv) => (
            <div key={adv.id} className="flex flex-col gap-1 text-xs text-ink-primary">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-semibold">{NIVEL_LABEL[adv.nivel]}</span>
                <span className="text-[11px] text-ink-secondary">
                  {formatDateTimeAr(adv.enviada_en)} hs
                </span>
              </div>
              <p className="leading-relaxed">{adv.mensaje}</p>
              {adv.motivos_principales.length > 0 && (
                <p className="text-[11px] text-ink-secondary">
                  Motivos frecuentes:{' '}
                  {adv.motivos_principales
                    .map((m) => MOTIVO_LABEL.get(m) ?? m)
                    .join(', ')}
                </p>
              )}
              {adv.promedio_30d !== null && (
                <p className="text-[11px] text-ink-secondary">
                  Promedio 30 días:{' '}
                  {adv.promedio_30d.toFixed(1).replace('.', ',')} ({adv.cantidad_30d}{' '}
                  {adv.cantidad_30d === 1 ? 'nota' : 'notas'})
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {miRanking.advertencias.length > advertenciasActivas.length && (
        <details className="rounded-[12px] border border-border-hairline bg-surface-base p-3">
          <summary className="cursor-pointer text-xs font-semibold text-ink-secondary">
            Historial de advertencias ({miRanking.advertencias.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-2">
            {miRanking.advertencias.map((adv) => (
              <li
                key={adv.id}
                className="flex flex-col gap-0.5 border-t border-border-hairline pt-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink-primary">
                    {NIVEL_LABEL[adv.nivel]}
                    {adv.resuelta_en ? ' (resuelta)' : ' (activa)'}
                  </span>
                  <span className="text-[11px] text-ink-secondary">
                    {formatDateTimeAr(adv.enviada_en)} hs
                  </span>
                </div>
                <p className="text-ink-secondary">{adv.mensaje}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-col gap-2 border-t border-border-hairline pt-3">
        <h2 className="text-sm font-bold text-ink-primary">
          Tus comentarios ({miRanking.comentarios.length})
        </h2>
        {miRanking.comentarios.length === 0 ? (
          <p className="text-xs text-ink-secondary">
            Todavía no recibiste comentarios de clientes.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {miRanking.comentarios.map((c) => (
              <li
                key={c.id}
                className="flex flex-col gap-1 rounded-[12px] border border-border-hairline bg-surface-base p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-0.5"
                    aria-label={`${c.estrellas} de 5 estrellas`}
                  >
                    {[1, 2, 3, 4, 5].map((valor) => (
                      <Star
                        key={valor}
                        className={`h-3.5 w-3.5 ${
                          valor <= c.estrellas
                            ? 'fill-brand-ocre text-brand-ocre'
                            : 'text-ink-disabled'
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </span>
                  <span className="text-[11px] text-ink-secondary">
                    {formatDateTimeAr(c.creado_en)} hs
                  </span>
                </div>
                <p className="text-sm text-ink-primary">{c.comentario}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
