'use client';

import { useEffect, useRef, useState } from 'react';
import {
  loadGoogleMapsJsApi,
  onGoogleMapsAuthFailure,
  registrarCargaGoogleMapsJs,
} from '@/components/google-maps-client';
import type {
  GoogleMapInstance,
  GoogleMapsEventListener,
  GoogleMapsNamespace,
  GoogleMarkerInstance,
  GooglePolygonInstance,
} from '@/components/google-maps-types';

type Vertex = { lat: number; lng: number };

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function crearPuntoTestIcon(maps: GoogleMapsNamespace, enZona: boolean | null) {
  const bg = enZona === null ? '#121A14' : enZona ? '#1E5631' : '#A1122B';
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
      <circle cx="10" cy="10" r="8" fill="${bg}" stroke="#FFFFFF" stroke-width="3"/>
    </svg>
  `.trim();

  return {
    url: svgDataUrl(svg),
    scaledSize: new maps.Size(20, 20),
    anchor: new maps.Point(10, 10),
  };
}

export function ZonaMapGoogle({
  centro,
  vertices,
  fitTrigger,
  modoProbarPunto,
  testLat,
  testLng,
  testResultado,
  onVerticesChange,
  onProbarPunto,
  onFallbackToLeaflet,
}: {
  centro: [number, number];
  vertices: Vertex[];
  fitTrigger: number;
  modoProbarPunto: boolean;
  testLat: string;
  testLng: string;
  testResultado: boolean | null;
  onVerticesChange: (next: Vertex[]) => void;
  onProbarPunto: (lat: number, lng: number) => void;
  onFallbackToLeaflet: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapsApiRef = useRef<GoogleMapsNamespace | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const polygonRef = useRef<GooglePolygonInstance | null>(null);
  const testMarkerRef = useRef<GoogleMarkerInstance | null>(null);
  const pathListenersRef = useRef<GoogleMapsEventListener[]>([]);
  const syncingFromPolygonRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);

  const modoProbarRef = useRef(modoProbarPunto);
  useEffect(() => {
    modoProbarRef.current = modoProbarPunto;
  }, [modoProbarPunto]);

  const onVerticesChangeRef = useRef(onVerticesChange);
  useEffect(() => {
    onVerticesChangeRef.current = onVerticesChange;
  }, [onVerticesChange]);

  const onProbarPuntoRef = useRef(onProbarPunto);
  useEffect(() => {
    onProbarPuntoRef.current = onProbarPunto;
  }, [onProbarPunto]);

  const onFallbackRef = useRef(onFallbackToLeaflet);
  useEffect(() => {
    onFallbackRef.current = onFallbackToLeaflet;
  }, [onFallbackToLeaflet]);

  const initialVerticesRef = useRef(vertices);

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
          center: { lat: centro[0], lng: centro[1] },
          zoom: 13,
          disableDefaultUI: false,
          zoomControl: true,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
        });

        map.addListener('click', (ev) => {
          if (!modoProbarRef.current || !ev.latLng) return;
          onProbarPuntoRef.current(ev.latLng.lat(), ev.latLng.lng());
        });

        if (initialVerticesRef.current.length >= 3) {
          const bounds = new maps.LatLngBounds();
          initialVerticesRef.current.forEach((v) => bounds.extend(v));
          map.fitBounds(bounds, 32);
        }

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
      pathListenersRef.current.forEach((l) => l.remove());
      pathListenersRef.current = [];
      polygonRef.current?.setMap(null);
      polygonRef.current = null;
      testMarkerRef.current?.setMap(null);
      testMarkerRef.current = null;
      mapRef.current = null;
      mapsApiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sincronizar polígono editable con vertices externos
  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (!mapReady || !map || !maps) return;

    if (syncingFromPolygonRef.current) {
      syncingFromPolygonRef.current = false;
      return;
    }

    pathListenersRef.current.forEach((l) => l.remove());
    pathListenersRef.current = [];
    if (polygonRef.current) {
      polygonRef.current.setMap(null);
      polygonRef.current = null;
    }

    if (vertices.length < 3) return;

    const polygon = new maps.Polygon({
      paths: vertices,
      map,
      editable: true,
      draggable: false,
      strokeColor: '#1E5631',
      strokeOpacity: 1,
      strokeWeight: 3,
      fillColor: '#1E5631',
      fillOpacity: 0.18,
    });

    const path = polygon.getPath();
    const syncPath = () => {
      const next: Vertex[] = [];
      const len = path.getLength();
      for (let i = 0; i < len; i += 1) {
        const pt = path.getAt(i);
        next.push({ lat: pt.lat(), lng: pt.lng() });
      }
      syncingFromPolygonRef.current = true;
      onVerticesChangeRef.current(next);
    };

    pathListenersRef.current.push(
      path.addListener('set_at', syncPath),
      path.addListener('insert_at', syncPath),
      path.addListener('remove_at', syncPath),
      polygon.addListener('rightclick', (ev) => {
        if (typeof ev.vertex !== 'number') return;
        if (path.getLength() <= 3) return;
        const next: Vertex[] = [];
        const len = path.getLength();
        for (let i = 0; i < len; i += 1) {
          if (i !== ev.vertex) {
            const pt = path.getAt(i);
            next.push({ lat: pt.lat(), lng: pt.lng() });
          }
        }
        onVerticesChangeRef.current(next);
      })
    );

    polygonRef.current = polygon;
  }, [mapReady, vertices]);

  // Fit bounds cuando el usuario restaura o aplica GeoJSON
  useEffect(() => {
    if (fitTrigger === 0) return;
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (!mapReady || !map || !maps || vertices.length < 3) return;
    const bounds = new maps.LatLngBounds();
    vertices.forEach((v) => bounds.extend(v));
    map.fitBounds(bounds, 32);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitTrigger]);

  // Sincronizar marcador de prueba de punto
  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (!mapReady || !map || !maps) return;

    if (testMarkerRef.current) {
      testMarkerRef.current.setMap(null);
      testMarkerRef.current = null;
    }

    const lat = Number(testLat);
    const lng = Number(testLng);
    if (testResultado !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
      testMarkerRef.current = new maps.Marker({
        position: { lat, lng },
        map,
        icon: crearPuntoTestIcon(maps, testResultado),
        title: testResultado ? 'Punto dentro de zona' : 'Punto fuera de zona',
      });
    }
  }, [mapReady, testLat, testLng, testResultado]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      role="region"
      aria-label="Editor interactivo de polígono de zona de servicio"
    />
  );
}
