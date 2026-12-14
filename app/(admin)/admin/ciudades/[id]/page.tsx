import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { listarCiudadesAdmin } from '@/modules/admin/queries';
import { EstadoCiudadBoton } from '../estado-ciudad-boton';
import { CiudadForm } from './ciudad-form';
import { ZonaEditorDynamic } from './zona-editor-dynamic';

export const dynamic = 'force-dynamic';

export default async function AdminCiudadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await listarCiudadesAdmin();
  if (!res.ok) {
    return <ErrorBanner message={res.error.message} />;
  }
  const ciudad = res.data.find((c) => c.id === id);
  if (!ciudad) notFound();

  return (
    <section className="flex flex-col gap-6">
      <Link
        href="/admin/ciudades"
        className="inline-flex min-h-[48px] w-fit items-center gap-1.5 text-sm font-semibold text-ink-secondary hover:text-ink-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Ciudades</span>
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-ink-primary">
            {ciudad.nombre} <span className="text-ink-secondary">· {ciudad.codigo}</span>
          </h1>
          <p className="mt-1 text-base text-ink-secondary">
            {ciudad.provincia} · {ciudad.activa ? 'Activa: recibe pedidos' : 'Pausada: no recibe pedidos nuevos'}
          </p>
        </div>
        <EstadoCiudadBoton ciudadId={ciudad.id} nombre={ciudad.nombre} activa={ciudad.activa} />
      </header>

      <CiudadForm ciudad={ciudad} />
      <ZonaEditorDynamic
        ciudadId={ciudad.id}
        ciudadNombre={ciudad.nombre}
        centro={[ciudad.centroLat, ciudad.centroLng]}
        initialGeojson={ciudad.zonaServicioGeojson}
        initialAreaKm2={ciudad.zonaAreaKm2}
      />
    </section>
  );
}
