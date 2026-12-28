import { MiRankingCard } from '@/components/calificaciones/mi-ranking-card';
import { RankingPublicoView } from '@/components/calificaciones/ranking-publico-view';
import {
  obtenerMiRanking,
  obtenerRankingPublico,
} from '@/modules/calificaciones/queries';

export const dynamic = 'force-dynamic';

export default async function MotociclistaRankingPage() {
  const [miRanking, ciudades] = await Promise.all([
    obtenerMiRanking(),
    obtenerRankingPublico(),
  ]);

  return (
    <section className="flex flex-col gap-5">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Ranking</h1>
        <p className="text-sm text-ink-secondary">
          Tu posición, tus comentarios y el ranking general por ciudad.
        </p>
      </header>

      {miRanking && <MiRankingCard miRanking={miRanking} />}

      <RankingPublicoView ciudades={ciudades} />
    </section>
  );
}
