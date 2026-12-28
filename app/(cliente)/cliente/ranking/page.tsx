import { RankingPublicoView } from '@/components/calificaciones/ranking-publico-view';
import { obtenerRankingPublico } from '@/modules/calificaciones/queries';

export const dynamic = 'force-dynamic';

export default async function ClienteRankingPage() {
  const ciudades = await obtenerRankingPublico();

  return (
    <section className="flex flex-col gap-5">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Ranking</h1>
        <p className="text-sm text-ink-secondary">
          Puntuación y comentarios anónimos de los motociclistas en cada ciudad.
        </p>
      </header>

      <RankingPublicoView ciudades={ciudades} />
    </section>
  );
}
