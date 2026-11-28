'use client';

import dynamic from 'next/dynamic';
import type { MapaEnvioProps } from './mapa-envio';

const MapaEnvioClient = dynamic(
  () => import('./mapa-envio').then((mod) => mod.MapaEnvio),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-full w-full items-center justify-center bg-surface-raised text-sm text-ink-secondary"
        aria-busy="true"
      >
        Cargando mapa de Puerto Iguazú…
      </div>
    ),
  }
);

export function MapaEnvioDynamic(props: MapaEnvioProps) {
  return <MapaEnvioClient {...props} />;
}
