'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { LatLng, RutaGeoJson } from '@/modules/envios/types';

export type CentroMapa = { lat: number; lng: number; zoom: number };

// Sin ciudad conocida: vista general de la Argentina (F-12).
const CENTRO_ARGENTINA: CentroMapa = { lat: -34.6, lng: -64.0, zoom: 5 };

function crearPinIcon(color: string, label: string): L.DivIcon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40" fill="none" aria-hidden="true">
      <path d="M16 2C8.82 2 3 7.82 3 15c0 9.75 13 23 13 23s13-13.25 13-23c0-7.18-5.82-13-13-13Z" fill="${color}" stroke="#FFFFFF" stroke-width="2.5"/>
      <circle cx="16" cy="15" r="5" fill="#FFFFFF"/>
    </svg>
  `.trim();

  return L.divIcon({
    html: `<div title="${label}" style="width:32px;height:40px;display:flex;align-items:center;justify-content:center;">${svg}</div>`,
    className: 'motomandado-map-pin',
    iconSize: [32, 40],
    iconAnchor: [16, 40],
    popupAnchor: [0, -36],
  });
}

function crearMotoIcon(): L.DivIcon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="15" fill="#B3401F" stroke="#FFFFFF" stroke-width="3"/>
      <circle cx="18" cy="18" r="6" fill="#FFFFFF"/>
    </svg>
  `.trim();

  return L.divIcon({
    html: `<div title="Tu ubicación" style="width:36px;height:36px;display:flex;align-items:center;justify-content:center;">${svg}</div>`,
    className: 'motomandado-map-moto',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });
}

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

export function MapaEnvio({
  origen = null,
  destino = null,
  moto = null,
  rutaGeojson = null,
  origenArrastrable = false,
  destinoArrastrable = false,
  onOrigenDragEnd,
  onDestinoDragEnd,
  className = 'h-full w-full',
  ariaLabel = 'Mapa interactivo',
  centro = null,
  usarUbicacionUsuario = false,
}: MapaEnvioProps) {
  const centroInicial = centro ?? CENTRO_ARGENTINA;
  const centroRef = useRef<CentroMapa>(centroInicial);
  useEffect(() => {
    centroRef.current = centro ?? CENTRO_ARGENTINA;
  }, [centro]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const origenMarkerRef = useRef<L.Marker | null>(null);
  const destinoMarkerRef = useRef<L.Marker | null>(null);
  const motoMarkerRef = useRef<L.Marker | null>(null);
  const rutaLayerRef = useRef<L.Polyline | null>(null);
  const hasFittedRef = useRef(false);

  const origenLat = origen && Number.isFinite(origen.lat) ? origen.lat : null;
  const origenLng = origen && Number.isFinite(origen.lng) ? origen.lng : null;
  const destinoLat = destino && Number.isFinite(destino.lat) ? destino.lat : null;
  const destinoLng = destino && Number.isFinite(destino.lng) ? destino.lng : null;
  const motoLat = moto && Number.isFinite(moto.lat) ? moto.lat : null;
  const motoLng = moto && Number.isFinite(moto.lng) ? moto.lng : null;

  const motoRef = useRef<LatLng | null>(
    motoLat !== null && motoLng !== null ? { lat: motoLat, lng: motoLng } : null
  );
  useEffect(() => {
    motoRef.current =
      motoLat !== null && motoLng !== null ? { lat: motoLat, lng: motoLng } : null;
  }, [motoLat, motoLng]);

  const onOrigenDragEndRef = useRef(onOrigenDragEnd);
  const onDestinoDragEndRef = useRef(onDestinoDragEnd);

  useEffect(() => {
    onOrigenDragEndRef.current = onOrigenDragEnd;
  }, [onOrigenDragEnd]);

  useEffect(() => {
    onDestinoDragEndRef.current = onDestinoDragEnd;
  }, [onDestinoDragEnd]);

  // Inicializar mapa imperativo una sola vez
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [centroRef.current.lat, centroRef.current.lng],
      zoom: centroRef.current.zoom,
      zoomControl: false,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    L.control.attribution({ position: 'topright', prefix: false }).addTo(map);
    L.control.zoom({ position: 'topleft' }).addTo(map);

    mapRef.current = map;

    return () => {
      origenMarkerRef.current = null;
      destinoMarkerRef.current = null;
      motoMarkerRef.current = null;
      rutaLayerRef.current = null;
      hasFittedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Sincronizar marcador de origen
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (origenMarkerRef.current) {
      origenMarkerRef.current.remove();
      origenMarkerRef.current = null;
    }

    if (origenLat !== null && origenLng !== null) {
      const marker = L.marker([origenLat, origenLng], {
        icon: crearPinIcon('#1E5631', 'Origen'),
        draggable: origenArrastrable,
        title: 'Origen',
        alt: 'Pin de origen',
      }).addTo(map);

      if (origenArrastrable) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onOrigenDragEndRef.current?.({ lat: pos.lat, lng: pos.lng });
        });
      }

      origenMarkerRef.current = marker;
    }
  }, [origenLat, origenLng, origenArrastrable]);

  // Sincronizar marcador de destino
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (destinoMarkerRef.current) {
      destinoMarkerRef.current.remove();
      destinoMarkerRef.current = null;
    }

    if (destinoLat !== null && destinoLng !== null) {
      const marker = L.marker([destinoLat, destinoLng], {
        icon: crearPinIcon('#121A14', 'Destino'),
        draggable: destinoArrastrable,
        title: 'Destino',
        alt: 'Pin de destino',
      }).addTo(map);

      if (destinoArrastrable) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onDestinoDragEndRef.current?.({ lat: pos.lat, lng: pos.lng });
        });
      }

      destinoMarkerRef.current = marker;
    }
  }, [destinoLat, destinoLng, destinoArrastrable]);

  // Sincronizar marcador del motociclista (#B3401F) mediante setLatLng sin re-encuadrar
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (motoLat !== null && motoLng !== null) {
      if (motoMarkerRef.current) {
        motoMarkerRef.current.setLatLng([motoLat, motoLng]);
      } else {
        const marker = L.marker([motoLat, motoLng], {
          icon: crearMotoIcon(),
          draggable: false,
          title: 'Tu ubicación',
          alt: 'Ubicación del motociclista',
        }).addTo(map);

        motoMarkerRef.current = marker;
      }

      if (
        !hasFittedRef.current &&
        origenLat === null &&
        origenLng === null &&
        destinoLat === null &&
        destinoLng === null &&
        !rutaGeojson
      ) {
        map.setView([motoLat, motoLng], 15);
        hasFittedRef.current = true;
      }
    } else if (motoMarkerRef.current) {
      motoMarkerRef.current.remove();
      motoMarkerRef.current = null;
    }
  }, [motoLat, motoLng, origenLat, origenLng, destinoLat, destinoLng, rutaGeojson]);

  // Sincronizar ruta y encuadre (fitBounds) solo cuando cambia origen, destino o ruta
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (rutaLayerRef.current) {
      rutaLayerRef.current.remove();
      rutaLayerRef.current = null;
    }

    const latLngsRuta: [number, number][] =
      rutaGeojson?.type === 'LineString' && Array.isArray(rutaGeojson.coordinates)
        ? rutaGeojson.coordinates
            .filter(
              (coord): coord is [number, number] =>
                Array.isArray(coord) &&
                coord.length >= 2 &&
                Number.isFinite(coord[0]) &&
                Number.isFinite(coord[1])
            )
            .map(([lng, lat]) => [lat, lng])
        : [];

    if (latLngsRuta.length >= 2) {
      const polyline = L.polyline(latLngsRuta, {
        color: '#B3401F',
        weight: 4,
        opacity: 0.92,
      }).addTo(map);
      rutaLayerRef.current = polyline;
    }

    const puntos: [number, number][] = [];
    if (origenLat !== null && origenLng !== null) {
      puntos.push([origenLat, origenLng]);
    }
    if (destinoLat !== null && destinoLng !== null) {
      puntos.push([destinoLat, destinoLng]);
    }
    if (!hasFittedRef.current && motoRef.current) {
      puntos.push([motoRef.current.lat, motoRef.current.lng]);
    }

    if (latLngsRuta.length >= 2) {
      const bounds = L.latLngBounds(latLngsRuta);
      puntos.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
      hasFittedRef.current = true;
    } else if (puntos.length >= 2) {
      map.fitBounds(L.latLngBounds(puntos), { padding: [40, 40], maxZoom: 16 });
      hasFittedRef.current = true;
    } else if (puntos.length === 1) {
      map.setView(puntos[0], 15);
      hasFittedRef.current = true;
    } else {
      map.setView([centroRef.current.lat, centroRef.current.lng], centroRef.current.zoom);
    }
  }, [origenLat, origenLng, destinoLat, destinoLng, rutaGeojson]);

  // Ubicación del usuario sólo si ya dio permiso (no se pide desde el mapa).
  useEffect(() => {
    if (!usarUbicacionUsuario) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation || !navigator.permissions) return;
    let cancelado = false;
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((estado) => {
        if (cancelado || estado.state !== 'granted') return;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const map = mapRef.current;
            if (cancelado || !map || hasFittedRef.current) return;
            map.setView([pos.coords.latitude, pos.coords.longitude], 15);
          },
          () => undefined,
          { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
        );
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [usarUbicacionUsuario]);

  return (
    <div className={`relative isolate z-0 overflow-hidden bg-surface-raised ${className}`}>
      <div
        ref={containerRef}
        role="region"
        aria-label={ariaLabel}
        className="h-full w-full"
      />
    </div>
  );
}
