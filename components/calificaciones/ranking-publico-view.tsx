'use client';

import { useState } from 'react';
import { Star } from 'lucide-react';
import { formatDateTimeAr } from '@/lib/format';
import type {
  CiudadRanking,
  MotociclistaRankingItem,
} from '@/modules/calificaciones/types';
import { BadgeCalificacion } from './badge-calificacion';

function EstrellasLectura({ estrellas }: { estrellas: number }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`${estrellas} de 5 estrellas`}
    >
      {[1, 2, 3, 4, 5].map((valor) => (
        <Star
          key={valor}
          className={`h-3.5 w-3.5 ${
            valor <= estrellas
              ? 'fill-brand-ocre text-brand-ocre'
              : 'text-ink-disabled'
          }`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

function MotociclistaRankingCard({
  item,
  mostrarPuesto,
}: {
  item: MotociclistaRankingItem;
  mostrarPuesto: boolean;
}) {
  const [verComentarios, setVerComentarios] = useState(false);

  return (
    <li className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {mostrarPuesto && item.puesto !== null && (
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-action-primary text-sm font-bold text-on-action-primary"
              aria-label={`Puesto ${item.puesto}`}
            >
              {item.puesto}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-ink-primary">
              {item.nombre_corto}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <BadgeCalificacion resumen={item} />
              {item.es_nuevo && item.cantidad > 0 && (
                <span className="text-xs text-ink-secondary">
                  {item.cantidad}{' '}
                  {item.cantidad === 1 ? 'puntuación' : 'puntuaciones'}
                </span>
              )}
            </div>
          </div>
        </div>

        {item.comentarios.length > 0 && (
          <button
            type="button"
            onClick={() => setVerComentarios((prev) => !prev)}
            aria-expanded={verComentarios}
            className="flex min-h-[44px] shrink-0 items-center rounded-[12px] border border-border-hairline bg-surface-base px-3 text-xs font-semibold text-ink-primary hover:border-ink-secondary"
          >
            {verComentarios
              ? 'Ocultar'
              : `Comentarios (${item.comentarios.length})`}
          </button>
        )}
      </div>

      {verComentarios && item.comentarios.length > 0 && (
        <ul className="flex flex-col gap-2 border-t border-border-hairline pt-3">
          {item.comentarios.map((c) => (
            <li
              key={c.id}
              className="flex flex-col gap-1 rounded-[12px] border border-border-hairline bg-surface-base p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <EstrellasLectura estrellas={c.estrellas} />
                <span className="text-[11px] text-ink-secondary">
                  {formatDateTimeAr(c.creado_en)} hs
                </span>
              </div>
              <p className="text-sm text-ink-primary">{c.comentario}</p>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function RankingPublicoView({ ciudades }: { ciudades: CiudadRanking[] }) {
  const [ciudadId, setCiudadId] = useState<string>(ciudades[0]?.ciudad_id ?? '');

  if (ciudades.length === 0) {
    return (
      <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-6 text-center">
        <p className="text-base font-semibold text-ink-primary">
          Todavía no hay calificaciones publicadas.
        </p>
        <p className="mt-1 text-sm text-ink-secondary">
          Cuando se entreguen y puntúen envíos, el ranking por ciudad va a aparecer acá.
        </p>
      </div>
    );
  }

  const ciudadActual =
    ciudades.find((c) => c.ciudad_id === ciudadId) ?? ciudades[0];

  return (
    <div className="flex flex-col gap-5">
      {ciudades.length > 1 && (
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="ranking-ciudad-select"
            className="text-xs font-semibold text-ink-secondary"
          >
            Ciudad
          </label>
          <select
            id="ranking-ciudad-select"
            value={ciudadActual.ciudad_id}
            onChange={(e) => setCiudadId(e.target.value)}
            className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3 text-sm font-semibold text-ink-primary focus:border-ink-primary focus:outline-none"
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
        <div>
          <h2 className="text-base font-bold text-ink-primary">
            Ranking — {ciudadActual.ciudad_nombre}
          </h2>
          <p className="text-xs text-ink-secondary">
            Motociclistas con 5 puntuaciones o más, ordenados por promedio. Los comentarios son anónimos.
          </p>
        </div>

        {ciudadActual.rankeados.length === 0 ? (
          <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-sm text-ink-secondary">
            Todavía no hay motociclistas con 5 puntuaciones en esta ciudad.
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {ciudadActual.rankeados.map((item) => (
              <MotociclistaRankingCard
                key={item.motociclista_id}
                item={item}
                mostrarPuesto
              />
            ))}
          </ul>
        )}
      </section>

      {ciudadActual.nuevos.length > 0 && (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-primary">Nuevos</h2>
            <p className="text-xs text-ink-secondary">
              Motociclistas con menos de 5 puntuaciones. Se muestran aparte hasta juntar suficientes notas.
            </p>
          </div>
          <ul className="flex flex-col gap-3">
            {ciudadActual.nuevos.map((item) => (
              <MotociclistaRankingCard
                key={item.motociclista_id}
                item={item}
                mostrarPuesto={false}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
