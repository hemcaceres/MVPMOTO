import { RankingAdminView } from '@/components/calificaciones/ranking-admin-view';
import { obtenerRankingAdmin } from '@/modules/calificaciones/queries';

export const dynamic = 'force-dynamic';

export default async function AdminRankingPage() {
  const ciudades = await obtenerRankingAdmin();

  return (
    <section className="flex flex-col gap-5">
      <header>
        <h1 className="text-[24px] font-bold text-ink-primary">
          Ranking y calificaciones
        </h1>
        <p className="text-sm text-ink-secondary">
          Detalle por ciudad, promedio de los últimos 30 días, moderación de comentarios y advertencias.
        </p>
      </header>

      <RankingAdminView ciudadesIniciales={ciudades} />
    </section>
  );
}
