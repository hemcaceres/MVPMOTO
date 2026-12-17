'use client';

import { useEffect, useRef, useState } from 'react';
import type { LatLng } from '@/modules/envios/types';
import {
  loadGoogleMapsJsApi,
  onGoogleMapsAuthFailure,
  registrarCargaGoogleMapsJs,
} from './google-maps-client';
import type {
  GoogleMapInstance,
  GoogleMapsNamespace,
  GoogleMarkerInstance,
  GooglePolylineInstance,
} from './google-maps-types';
import type { CentroMapa, MapaEnvioProps } from './mapa-envio';

const CENTRO_ARGENTINA: CentroMapa = { lat: -34.6, lng: -64.0, zoom: 5 };

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function crearPinIcon(maps: GoogleMapsNamespace, color: string) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40" fill="none">
      <path d="M16 2C8.82 2 3 7.82 3 15c0 9.75 13 23 13 23s13-13.25 13-23c0-7.18-5.82-13-13-13Z" fill="${color}" stroke="#FFFFFF" stroke-width="2.5"/>
      <circle cx="16" cy="15" r="5" fill="#FFFFFF"/>
    </svg>
  `.trim();

  return {
    url: svgDataUrl(svg),
    scaledSize: new maps.Size(32, 40),
    anchor: new maps.Point(16, 40),
  };
}

function crearMotoIcon(maps: GoogleMapsNamespace) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none">
      <circle cx="18" cy="18" r="15" fill="#B3401F" stroke="#FFFFFF" stroke-width="3"/>
      <circle cx="18" cy="18" r="6" fill="#FFFFFF"/>
    </svg>
  `.trim();

  return {
    url: svgDataUrl(svg),
    scaledSize: new maps.Size(36, 36),
    anchor: new maps.Point(18, 18),
  };
}

export function MapaEnvioGoogle({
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
  onFallbackToLeaflet,
}: MapaEnvioProps & { onFallbackToLeaflet: () => void }) {
  const centroInicial = centro ?? CENTRO_ARGENTINA;
  const centroRef = useRef<CentroMapa>(centroInicial);
  useEffect(() => {
    centroRef.current = centro ?? CENTRO_ARGENTINA;
  }, [centro]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapsApiRef = useRef<GoogleMapsNamespace | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const origenMarkerRef = useRef<GoogleMarkerInstance | null>(null);
  const destinoMarkerRef = useRef<GoogleMarkerInstance | null>(null);
  const motoMarkerRef = useRef<GoogleMarkerInstance | null>(null);
  const rutaLayerRef = useRef<GooglePolylineInstance | null>(null);
  const hasFittedRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);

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
  const onFallbackRef = useRef(onFallbackToLeaflet);

  useEffect(() => {
    onOrigenDragEndRef.current = onOrigenDragEnd;
  }, [onOrigenDragEnd]);

  useEffect(() => {
    onDestinoDragEndRef.current = onDestinoDragEnd;
  }, [onDestinoDragEnd]);

  useEffect(() => {
    onFallbackRef.current = onFallbackToLeaflet;
  }, [onFallbackToLeaflet]);

  // Inicializar Google Map
  useEffect(() => {
    let cancelado = false;
    const unsubAuth = onGoogleMapsAuthFailure(() => {
      if (!cancelado) {
        onFallbackRef.current();
      }
    });

    loadGoogleMapsJsApi()
      .then((maps) => {
        const el = containerRef.current;
        if (cancelado || !el) return;

        const map = new maps.Map(el, {
          center: { lat: centroRef.current.lat, lng: centroRef.current.lng },
          zoom: centroRef.current.zoom,
          disableDefaultUI: false,
          zoomControl: true,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          gestureHandling: 'greedy',
        });

        mapsApiRef.current = maps;
        mapRef.current = map;
        setMapReady(true);
        void registrarCargaGoogleMapsJs();
      })
      .catch(() => {
        if (!cancelado) {
          onFallbackRef.current();
        }
      });

    return () => {
      cancelado = true;
      unsubAuth();
      origenMarkerRef.current?.setMap(null);
      origenMarkerRef.current = null;
      destinoMarkerRef.current?.setMap(null);
      destinoMarkerRef.current = null;
      motoMarkerRef.current?.setMap(null);
      motoMarkerRef.current = null;
      rutaLayerRef.current?.setMap(null);
      rutaLayerRef.current = null;
      hasFittedRef.current = false;
      mapRef.current = null;
      mapsApiRef.current = null;
    };
  }, []);

  // Sincronizar marcador de origen
  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (!mapReady || !map || !maps) return;

    if (origenMarkerRef.current) {
      origenMarkerRef.current.setMap(null);
      origenMarkerRef.current = null;
    }

    if (origenLat !== null && origenLng !== null) {
      const marker = new maps.Marker({
        position: { lat: origenLat, lng: origenLng },
        map,
        icon: crearPinIcon(maps, '#1E5631'),
        draggable: origenArrastrable,
        title: 'Origen',
      });

      if (origenArrastrable) {
        marker.addListener('dragend', () => {
          const pos = marker.getPosition();
          if (pos) {
            onOrigenDragEndRef.current?.({ lat: pos.lat(), lng: pos.lng() });
          }
        });
      }

      origenMarkerRef.current = marker;
    }
  }, [mapReady, origenLat, origenLng, origenArrastrable]);

  // Sincronizar marcador de destino
  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (!mapReady || !map || !maps) return;

    if (destinoMarkerRef.current) {
      destinoMarkerRef.current.setMap(null);
      destinoMarkerRef.current = null;
    }

    if (destinoLat !== null && destinoLng !== null) {
      const marker = new maps.Marker({
        position: { lat: destinoLat, lng: destinoLng },
        map,
        icon: crearPinIcon(maps, '#121A14'),
        draggable: destinoArrastrable,
        title: 'Destino',
      });

      if (destinoArrastrable) {
        marker.addListener('dragend', () => {
          const pos = marker.getPosition();
          if (pos) {
            onDestinoDragEndRef.current?.({ lat: pos.lat(), lng: pos.lng() });
          }
        });
      }

      destinoMarkerRef.current = marker;
    }
  }, [mapReady, destinoLat, destinoLng, destinoArrastrable]);

  // Sincronizar marcador del motociclista sin re-encuadrar
  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (!mapReady || !map || !maps) return;

    if (motoLat !== null && motoLng !== null) {
      if (motoMarkerRef.current) {
        motoMarkerRef.current.setPosition({ lat: motoLat, lng: motoLng });
      } else {
        motoMarkerRef.current = new maps.Marker({
          position: { lat: motoLat, lng: motoLng },
          map,
          icon: crearMotoIcon(maps),
          draggable: false,
          title: 'Tu ubicación',
        });
      }

      if (
        !hasFittedRef.current &&
        origenLat === null &&
        origenLng === null &&
        destinoLat === null &&
        destinoLng === null &&
        !rutaGeojson
      ) {
        map.setCenter({ lat: motoLat, lng: motoLng });
        map.setZoom(15);
        hasFittedRef.current = true;
      }
    } else if (motoMarkerRef.current) {
      motoMarkerRef.current.setMap(null);
      motoMarkerRef.current = null;
    }
  }, [mapReady, motoLat, motoLng, origenLat, origenLng, destinoLat, destinoLng, rutaGeojson]);

  // Sincronizar ruta y encuadre
  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (!mapReady || !map || !maps) return;

    if (rutaLayerRef.current) {
      rutaLayerRef.current.setMap(null);
      rutaLayerRef.current = null;
    }

    const latLngsRuta =
      rutaGeojson?.type === 'LineString' && Array.isArray(rutaGeojson.coordinates)
        ? rutaGeojson.coordinates
            .filter(
              (coord): coord is [number, number] =>
                Array.isArray(coord) &&
                coord.length >= 2 &&
                Number.isFinite(coord[0]) &&
                Number.isFinite(coord[1])
            )
            .map(([lng, lat]) => ({ lat, lng }))
        : [];

    if (latLngsRuta.length >= 2) {
      rutaLayerRef.current = new maps.Polyline({
        path: latLngsRuta,
        map,
        strokeColor: '#B3401F',
        strokeWeight: 4,
        strokeOpacity: 0.92,
      });
    }

    const puntos: { lat: number; lng: number }[] = [];
    if (origenLat !== null && origenLng !== null) {
      puntos.push({ lat: origenLat, lng: origenLng });
    }
    if (destinoLat !== null && destinoLng !== null) {
      puntos.push({ lat: destinoLat, lng: destinoLng });
    }
    if (!hasFittedRef.current && motoRef.current) {
      puntos.push({ lat: motoRef.current.lat, lng: motoRef.current.lng });
    }

    if (latLngsRuta.length >= 2 || puntos.length >= 2) {
      const bounds = new maps.LatLngBounds();
      latLngsRuta.forEach((p) => bounds.extend(p));
      puntos.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, latLngsRuta.length >= 2 ? 36 : 40);
      maps.event.addListenerOnce(map, 'bounds_changed', () => {
        const z = map.getZoom();
        if (typeof z === 'number' && z > 16) {
          map.setZoom(16);
        }
      });
      hasFittedRef.current = true;
    } else if (puntos.length === 1) {
      map.setCenter(puntos[0]);
      map.setZoom(15);
      hasFittedRef.current = true;
    } else {
      map.setCenter({ lat: centroRef.current.lat, lng: centroRef.current.lng });
      map.setZoom(centroRef.current.zoom);
    }
  }, [mapReady, origenLat, origenLng, destinoLat, destinoLng, rutaGeojson]);

  // Ubicación del usuario sólo si ya dio permiso
  useEffect(() => {
    if (!mapReady || !usarUbicacionUsuario) return;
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
            map.setCenter({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            map.setZoom(15);
          },
          () => undefined,
          { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
        );
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [mapReady, usarUbicacionUsuario]);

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
