'use client';

import { useEffect, useState } from 'react';
import type { LatLng, RutaGeoJson } from '@/modules/envios/types';
import {
  fetchGoogleMapsJsEstado,
  hasGoogleMapsAuthFailed,
  hasGoogleMapsBrowserKey,
} from './google-maps-client';
import { MapaEnvioGoogle } from './mapa-envio-google';
import { MapaEnvioLeaflet } from './mapa-envio-leaflet';

export type CentroMapa = { lat: number; lng: number; zoom: number };

export type MapaEnvioProps = {
  origen?: LatLng | null;
  destino?: LatLng | null;
  moto?: LatLng | null;
  rutaGeojson?: RutaGeoJson | null;
  origenArrastrable?: boolean;
  destinoArrastrable?: boolean;
  onOrigenDragEnd?: (punto: LatLng) => void;
  onDestinoDragEnd?: (punto: LatLng) => void;
  className?: string;
  ariaLabel?: string;
  /** Centro sin puntos: la ciudad del usuario o la primera ciudad activa. */
  centro?: CentroMapa | null;
  /** Si el usuario ya dio permiso de ubicación, centrar ahí cuando no hay puntos. */
  usarUbicacionUsuario?: boolean;
};

type ProveedorMapa = 'cargando' | 'google' | 'leaflet';

export function MapaEnvio(props: MapaEnvioProps) {
  const puedeIntentarGoogle = hasGoogleMapsBrowserKey() && !hasGoogleMapsAuthFailed();
  const [proveedor, setProveedor] = useState<ProveedorMapa>(() =>
    puedeIntentarGoogle ? 'cargando' : 'leaflet'
  );

  useEffect(() => {
    if (!puedeIntentarGoogle) return;
    let cancelado = false;
    fetchGoogleMapsJsEstado().then((estado) => {
      if (cancelado) return;
      if (estado.usarGoogleMaps && estado.mapsJsActivo && !hasGoogleMapsAuthFailed()) {
        setProveedor('google');
      } else {
        setProveedor('leaflet');
      }
    });
    return () => {
      cancelado = true;
    };
  }, [puedeIntentarGoogle]);

  if (proveedor === 'cargando') {
    return (
      <div
        role="status"
        aria-label={props.ariaLabel ?? 'Cargando mapa'}
        className={`flex items-center justify-center bg-surface-raised text-xs text-ink-secondary ${props.className ?? 'h-full w-full'}`}
      >
        Cargando mapa…
      </div>
    );
  }

  if (proveedor === 'google') {
    return (
      <MapaEnvioGoogle
        {...props}
        onFallbackToLeaflet={() => setProveedor('leaflet')}
      />
    );
  }

  return <MapaEnvioLeaflet {...props} />;
}
