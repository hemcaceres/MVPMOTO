'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CheckCircle2, Crosshair, RotateCcw, Trash2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import {
  fetchGoogleMapsJsEstado,
  hasGoogleMapsAuthFailed,
  hasGoogleMapsBrowserKey,
} from '@/components/google-maps-client';
import {
  actualizarZonaCiudadAdminAction,
  verificarPuntoZonaAdminAction,
} from '@/modules/admin/actions';
import type { PolygonGeoJson } from '@/modules/admin/types';
import { ZonaMapGoogle } from './zona-map-google';

type Vertex = { lat: number; lng: number };


function geojsonToVertices(geojson: PolygonGeoJson): Vertex[] {
  const ring = geojson?.coordinates?.[0] ?? [];
  if (ring.length < 2) return [];
  const first = ring[0];
  const last = ring[ring.length - 1];
  const isClosed =
    first && last && first[0] === last[0] && first[1] === last[1];
  const open = isClosed ? ring.slice(0, -1) : ring;
  return open.map(([lng, lat]) => ({ lat, lng }));
}

function verticesToGeojson(vertices: Vertex[]): PolygonGeoJson {
  if (vertices.length === 0) {
    return { type: 'Polygon', coordinates: [[]] };
  }
  const ring = vertices.map((v) => [Number(v.lng.toFixed(6)), Number(v.lat.toFixed(6))]);
  ring.push([...ring[0]]);
  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

function calcularAreaKm2(vertices: Vertex[]): number {
  if (vertices.length < 3) return 0;
  const R = 6371008.8;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let total = 0;
  for (let i = 0; i < vertices.length; i += 1) {
    const p1 = vertices[i];
    const p2 = vertices[(i + 1) % vertices.length];
    total +=
      toRad(p2.lng - p1.lng) *
      (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
  }
  const areaM2 = Math.abs((total * R * R) / 2);
  return areaM2 / 1_000_000;
}

function crearVerticeIcon(index: number, selected: boolean): L.DivIcon {
  const bg = selected ? '#B3401F' : '#1E5631';
  const size = selected ? 26 : 22;
  return L.divIcon({
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;cursor:grab;">${index + 1}</div>`,
    className: 'motomandado-zone-vertex',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function crearMidpointIcon(): L.DivIcon {
  return L.divIcon({
    html: `<div title="Insertar vértice" style="width:18px;height:18px;border-radius:9999px;background:#E8A317;color:#121A14;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;cursor:pointer;">+</div>`,
    className: 'motomandado-zone-midpoint',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function crearPuntoTestIcon(enZona: boolean | null): L.DivIcon {
  const bg = enZona === null ? '#121A14' : enZona ? '#1E5631' : '#A1122B';
  return L.divIcon({
    html: `<div style="width:20px;height:20px;border-radius:9999px;background:${bg};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4);"></div>`,
    className: 'motomandado-zone-test-pin',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

export function ZonaEditor({
  ciudadId,
  ciudadNombre,
  centro,
  initialGeojson,
  initialAreaKm2,
}: {
  ciudadId: string;
  ciudadNombre: string;
  centro: [number, number];
  initialGeojson: PolygonGeoJson;
  initialAreaKm2: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [savedGeojson, setSavedGeojson] = useState<PolygonGeoJson>(initialGeojson);
  const [savedAreaKm2, setSavedAreaKm2] = useState<number>(initialAreaKm2);
  const [vertices, setVertices] = useState<Vertex[]>(() => geojsonToVertices(initialGeojson));
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const [customGeojsonText, setCustomGeojsonText] = useState<string | null>(null);
  const [modoProbarPunto, setModoProbarPunto] = useState(false);
  const [testLat, setTestLat] = useState(String(centro[0]));
  const [testLng, setTestLng] = useState(String(centro[1]));
  const [testResultado, setTestResultado] = useState<boolean | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const puedeIntentarGoogle = hasGoogleMapsBrowserKey() && !hasGoogleMapsAuthFailed();
  const [proveedor, setProveedor] = useState<'cargando' | 'google' | 'leaflet'>(() =>
    puedeIntentarGoogle ? 'cargando' : 'leaflet'
  );
  const [fitTrigger, setFitTrigger] = useState(0);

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

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const testMarkerRef = useRef<L.Marker | null>(null);
  const modoProbarRef = useRef(modoProbarPunto);

  useEffect(() => {
    modoProbarRef.current = modoProbarPunto;
  }, [modoProbarPunto]);

  const currentGeojson = useMemo(() => verticesToGeojson(vertices), [vertices]);
  const estimatedAreaKm2 = useMemo(() => calcularAreaKm2(vertices), [vertices]);
  const geojsonText = useMemo(
    () => customGeojsonText ?? JSON.stringify(currentGeojson, null, 2),
    [customGeojsonText, currentGeojson]
  );

  async function probarPunto(lat: number, lng: number) {
    setErrorMsg(null);
    setTestLat(lat.toFixed(6));
    setTestLng(lng.toFixed(6));
    const res = await verificarPuntoZonaAdminAction({ lat, lng }, ciudadId);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      setTestResultado(null);
      return;
    }
    setTestResultado(res.data.enZona);
  }

  // Inicializar mapa Leaflet nativo cuando proveedor === 'leaflet'
  useEffect(() => {
    if (proveedor !== 'leaflet') return;
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: centro,
      zoom: 13,
      zoomControl: false,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    L.control.attribution({ position: 'topright', prefix: false }).addTo(map);
    L.control.zoom({ position: 'topleft' }).addTo(map);

    const group = L.layerGroup().addTo(map);
    layerGroupRef.current = group;
    mapRef.current = map;

    const initialVerts = vertices.length >= 3 ? vertices : geojsonToVertices(initialGeojson);
    if (initialVerts.length >= 3) {
      const bounds = L.latLngBounds(initialVerts.map((v) => [v.lat, v.lng]));
      map.fitBounds(bounds, { padding: [32, 32] });
    }

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (!modoProbarRef.current) return;
      void probarPunto(ev.latlng.lat, ev.latlng.lng);
    });

    return () => {
      group.clearLayers();
      layerGroupRef.current = null;
      testMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proveedor]);

  // Sincronizar polígono, vértices arrastrables y midpoints
  useEffect(() => {
    if (proveedor !== 'leaflet') return;
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (vertices.length >= 3) {
      L.polygon(
        vertices.map((v) => [v.lat, v.lng] as [number, number]),
        {
          color: '#1E5631',
          fillColor: '#1E5631',
          fillOpacity: 0.18,
          weight: 3,
        }
      ).addTo(group);
    }

    vertices.forEach((v, idx) => {
      const marker = L.marker([v.lat, v.lng], {
        draggable: true,
        icon: crearVerticeIcon(idx, selectedIdx === idx),
        title: `Vértice ${idx + 1} (arrastrá para mover, clic para seleccionar)`,
      }).addTo(group);

      marker.on('click', () => {
        setSelectedIdx((prev) => (prev === idx ? null : idx));
      });

      marker.on('contextmenu', () => {
        setVertices((prev) => {
          if (prev.length <= 3) return prev;
          return prev.filter((_, i) => i !== idx);
        });
        setSelectedIdx(null);
      });

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        setVertices((prev) =>
          prev.map((item, i) => (i === idx ? { lat: pos.lat, lng: pos.lng } : item))
        );
      });

      const next = vertices[(idx + 1) % vertices.length];
      if (next && vertices.length >= 3) {
        const midLat = (v.lat + next.lat) / 2;
        const midLng = (v.lng + next.lng) / 2;
        const midMarker = L.marker([midLat, midLng], {
          icon: crearMidpointIcon(),
          title: 'Insertar vértice intermedio',
        }).addTo(group);

        midMarker.on('click', () => {
          setVertices((prev) => {
            const copy = [...prev];
            copy.splice(idx + 1, 0, { lat: midLat, lng: midLng });
            return copy;
          });
          setSelectedIdx(idx + 1);
        });
      }
    });
  }, [proveedor, vertices, selectedIdx]);

  // Sincronizar marcador de prueba de punto
  useEffect(() => {
    if (proveedor !== 'leaflet') return;
    const map = mapRef.current;
    if (!map) return;

    if (testMarkerRef.current) {
      testMarkerRef.current.remove();
      testMarkerRef.current = null;
    }

    const lat = Number(testLat);
    const lng = Number(testLng);
    if (testResultado !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
      testMarkerRef.current = L.marker([lat, lng], {
        icon: crearPuntoTestIcon(testResultado),
        title: testResultado ? 'Punto dentro de zona' : 'Punto fuera de zona',
      }).addTo(map);
    }
  }, [proveedor, testLat, testLng, testResultado]);

  function handleEliminarVertice() {
    if (selectedIdx === null || vertices.length <= 3) return;
    setVertices((prev) => prev.filter((_, i) => i !== selectedIdx));
    setSelectedIdx(null);
  }

  function handleRestaurar() {
    setErrorMsg(null);
    setSuccessMsg(null);
    const restored = geojsonToVertices(savedGeojson);
    setVertices(restored);
    setCustomGeojsonText(null);
    setSelectedIdx(null);
    if (mapRef.current && restored.length >= 3) {
      mapRef.current.fitBounds(
        L.latLngBounds(restored.map((v) => [v.lat, v.lng])),
        { padding: [32, 32] }
      );
    }
    setFitTrigger((n) => n + 1);
  }

  function handleAplicarGeojson() {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const parsed = JSON.parse(geojsonText) as PolygonGeoJson;
      if (
        !parsed ||
        parsed.type !== 'Polygon' ||
        !Array.isArray(parsed.coordinates) ||
        !Array.isArray(parsed.coordinates[0]) ||
        parsed.coordinates[0].length < 4
      ) {
        setErrorMsg(
          'El GeoJSON debe ser un Polygon con al menos 4 coordenadas en su anillo exterior.'
        );
        return;
      }
      const nextVerts = geojsonToVertices(parsed);
      if (nextVerts.length < 3) {
        setErrorMsg('El polígono necesita al menos 3 vértices distintos.');
        return;
      }
      setVertices(nextVerts);
      setCustomGeojsonText(null);
      setSelectedIdx(null);
      if (mapRef.current) {
        mapRef.current.fitBounds(
          L.latLngBounds(nextVerts.map((v) => [v.lat, v.lng])),
          { padding: [32, 32] }
        );
      }
      setFitTrigger((n) => n + 1);
    } catch {
      setErrorMsg('El texto ingresado no es un JSON válido.');
    }
  }

  function handleGuardarZona() {
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await actualizarZonaCiudadAdminAction(ciudadId, currentGeojson);
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setSavedGeojson(res.data.zonaServicioGeojson);
      setSavedAreaKm2(res.data.zonaAreaKm2);
      setVertices(geojsonToVertices(res.data.zonaServicioGeojson));
      setCustomGeojsonText(null);
      setSuccessMsg(
        `Zona de servicio guardada (${res.data.zonaAreaKm2.toFixed(2)} km²).`
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink-primary">Zona de servicio de {ciudadNombre}</h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Arrastrá los vértices verdes, tocá <strong>+</strong> para sumar puntos intermedios o
            seleccioná un vértice para eliminarlo (mínimo 3).
          </p>
        </div>

        <div className="rounded-[12px] border border-border-hairline bg-surface-base px-3.5 py-2 text-right">
          <p className="text-xs font-semibold text-ink-secondary">Área estimada / guardada</p>
          <p className="text-base font-bold text-ink-primary">
            {estimatedAreaKm2.toFixed(2)} km²{' '}
            <span className="text-xs font-normal text-ink-secondary">
              (guardada: {savedAreaKm2.toFixed(2)} km²)
            </span>
          </p>
        </div>
      </div>

      <ErrorBanner message={errorMsg} />
      {successMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[12px] border border-status-success/30 bg-status-success/10 px-3.5 py-3 text-sm font-medium text-status-success"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="h-[420px] w-full overflow-hidden rounded-[12px] border border-border-hairline">
        {proveedor === 'cargando' ? (
          <div
            role="status"
            aria-label="Cargando editor de mapa"
            className="flex h-full w-full items-center justify-center bg-surface-raised text-sm text-ink-secondary"
          >
            Cargando mapa…
          </div>
        ) : proveedor === 'google' ? (
          <ZonaMapGoogle
            centro={centro}
            vertices={vertices}
            fitTrigger={fitTrigger}
            modoProbarPunto={modoProbarPunto}
            testLat={testLat}
            testLng={testLng}
            testResultado={testResultado}
            onVerticesChange={(next) => {
              setVertices(next);
              setSelectedIdx(null);
            }}
            onProbarPunto={(lat, lng) => void probarPunto(lat, lng)}
            onFallbackToLeaflet={() => setProveedor('leaflet')}
          />
        ) : (
          <div
            ref={containerRef}
            className="h-full w-full"
            role="region"
            aria-label="Editor interactivo de polígono de zona de servicio"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleGuardarZona}
          disabled={isPending}
          className="min-h-[48px] rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isPending ? 'Guardando zona…' : 'Guardar zona de servicio'}
        </button>

        <button
          type="button"
          onClick={handleRestaurar}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] border border-border-hairline bg-surface-base px-4 text-sm font-semibold text-ink-primary hover:bg-surface-raised"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Restaurar polígono guardado</span>
        </button>

        <button
          type="button"
          onClick={handleEliminarVertice}
          disabled={selectedIdx === null || vertices.length <= 3}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] border border-border-hairline bg-surface-base px-4 text-sm font-semibold text-status-error hover:bg-status-error/10 disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          <span>
            {selectedIdx !== null
              ? `Eliminar vértice #${selectedIdx + 1}`
              : 'Seleccioná un vértice para eliminar'}
          </span>
        </button>
      </div>

      <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-base p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink-primary">Probador de punto en zona</h3>
            <p className="text-xs text-ink-secondary">
              Verificá si una coordenada cae dentro de la zona guardada en base de datos.
            </p>
          </div>
          <button
            type="button"
            aria-pressed={modoProbarPunto}
            onClick={() => setModoProbarPunto((prev) => !prev)}
            className={`inline-flex min-h-[48px] items-center gap-2 rounded-[12px] px-4 text-xs font-semibold transition-colors ${
              modoProbarPunto
                ? 'bg-action-primary text-on-action-primary'
                : 'border border-border-hairline bg-surface-raised text-ink-primary'
            }`}
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
            <span>{modoProbarPunto ? 'Clic en el mapa activo' : 'Elegir punto en el mapa'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="test-lat" className="text-xs font-semibold text-ink-secondary">
              Latitud
            </label>
            <input
              id="test-lat"
              type="text"
              value={testLat}
              onChange={(e) => setTestLat(e.target.value)}
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-raised px-3 font-mono text-sm text-ink-primary"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="test-lng" className="text-xs font-semibold text-ink-secondary">
              Longitud
            </label>
            <input
              id="test-lng"
              type="text"
              value={testLng}
              onChange={(e) => setTestLng(e.target.value)}
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-raised px-3 font-mono text-sm text-ink-primary"
            />
          </div>
          <button
            type="button"
            onClick={() => void probarPunto(Number(testLat), Number(testLng))}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-sm font-semibold text-ink-primary hover:bg-surface-base"
          >
            Verificar punto
          </button>

          {testResultado !== null && (
            <span
              role="status"
              className={`inline-flex min-h-[48px] items-center rounded-[12px] px-4 text-sm font-semibold ${
                testResultado
                  ? 'bg-status-success/15 text-status-success'
                  : 'bg-status-error/15 text-status-error'
              }`}
            >
              {testResultado ? 'Dentro de la zona de servicio' : 'Fuera de la zona de servicio'}
            </span>
          )}
        </div>
      </div>

      <details className="rounded-[12px] border border-border-hairline bg-surface-base p-4">
        <summary className="flex min-h-[48px] cursor-pointer items-center text-sm font-bold text-ink-primary">
          Importar / Exportar GeoJSON
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <textarea
            rows={8}
            aria-label="GeoJSON de zona de servicio"
            value={geojsonText}
            onChange={(e) => setCustomGeojsonText(e.target.value)}
            className="w-full rounded-[12px] border border-border-hairline bg-surface-raised p-3 font-mono text-xs text-ink-primary"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleAplicarGeojson}
              className="min-h-[48px] rounded-[12px] bg-action-primary px-4 text-sm font-semibold text-on-action-primary"
            >
              Aplicar GeoJSON al mapa
            </button>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(geojsonText)}
              className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-raised px-4 text-sm font-semibold text-ink-primary"
            >
              Copiar GeoJSON
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}
