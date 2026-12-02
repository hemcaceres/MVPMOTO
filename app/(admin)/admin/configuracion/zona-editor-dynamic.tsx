'use client';

import dynamic from 'next/dynamic';
import type { PolygonGeoJson } from '@/modules/admin/types';

const ZonaEditorClient = dynamic(
  () => import('./zona-editor').then((mod) => mod.ZonaEditor),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-[420px] w-full items-center justify-center rounded-[12px] border border-border-hairline bg-surface-raised text-sm text-ink-secondary"
        aria-busy="true"
      >
        Cargando editor de zona de servicio…
      </div>
    ),
  }
);

export function ZonaEditorDynamic({
  initialGeojson,
  initialAreaKm2,
}: {
  initialGeojson: PolygonGeoJson;
  initialAreaKm2: number;
}) {
  return <ZonaEditorClient initialGeojson={initialGeojson} initialAreaKm2={initialAreaKm2} />;
}
