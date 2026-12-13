import type { MetadataRoute } from 'next';
import { MARCA, MARCA_DESCRIPCION } from '@/lib/marca';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: MARCA,
    short_name: MARCA,
    description: MARCA_DESCRIPCION,
    start_url: '/',
    display: 'standalone',
    background_color: '#FFFFFF',
    theme_color: '#121A14',
    lang: 'es-AR',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
