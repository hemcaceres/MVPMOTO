export type GoogleLatLngLiteral = {
  lat: number;
  lng: number;
};

export interface GoogleLatLng {
  lat(): number;
  lng(): number;
}

export interface GoogleMapsEventListener {
  remove(): void;
}

export interface GoogleLatLngBounds {
  extend(point: GoogleLatLngLiteral | GoogleLatLng): void;
}

export interface GoogleMVCArray<T = GoogleLatLng> {
  getLength(): number;
  getAt(i: number): T;
  getArray(): T[];
  addListener(eventName: string, handler: (...args: unknown[]) => void): GoogleMapsEventListener;
}

export interface GoogleMapInstance {
  setCenter(latLng: GoogleLatLngLiteral): void;
  setZoom(zoom: number): void;
  fitBounds(
    bounds: GoogleLatLngBounds,
    padding?: number | { top?: number; right?: number; bottom?: number; left?: number }
  ): void;
  getZoom(): number | undefined;
  addListener(
    eventName: string,
    handler: (ev: { latLng?: GoogleLatLng | null }) => void
  ): GoogleMapsEventListener;
}

export interface GoogleMarkerInstance {
  setMap(map: GoogleMapInstance | null): void;
  setPosition(latLng: GoogleLatLngLiteral): void;
  getPosition(): GoogleLatLng | null | undefined;
  addListener(eventName: string, handler: () => void): GoogleMapsEventListener;
}

export interface GooglePolylineInstance {
  setMap(map: GoogleMapInstance | null): void;
}

export interface GooglePolygonInstance {
  setMap(map: GoogleMapInstance | null): void;
  getPath(): GoogleMVCArray<GoogleLatLng>;
  addListener(
    eventName: string,
    handler: (ev: { vertex?: number; edge?: number; path?: number }) => void
  ): GoogleMapsEventListener;
}

export interface GoogleMapsNamespace {
  Map: new (
    mapDiv: HTMLElement,
    opts?: {
      center?: GoogleLatLngLiteral;
      zoom?: number;
      disableDefaultUI?: boolean;
      zoomControl?: boolean;
      mapTypeControl?: boolean;
      streetViewControl?: boolean;
      fullscreenControl?: boolean;
      clickableIcons?: boolean;
      gestureHandling?: string;
    }
  ) => GoogleMapInstance;
  Marker: new (opts: {
    position: GoogleLatLngLiteral;
    map?: GoogleMapInstance;
    draggable?: boolean;
    title?: string;
    icon?: {
      url: string;
      scaledSize?: { width: number; height: number };
      anchor?: { x: number; y: number };
    };
  }) => GoogleMarkerInstance;
  Polyline: new (opts: {
    path: GoogleLatLngLiteral[];
    map?: GoogleMapInstance;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWeight?: number;
  }) => GooglePolylineInstance;
  Polygon: new (opts: {
    paths: GoogleLatLngLiteral[];
    map?: GoogleMapInstance;
    editable?: boolean;
    draggable?: boolean;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWeight?: number;
    fillColor?: string;
    fillOpacity?: number;
  }) => GooglePolygonInstance;
  LatLngBounds: new () => GoogleLatLngBounds;
  Size: new (width: number, height: number) => { width: number; height: number };
  Point: new (x: number, y: number) => { x: number; y: number };
  event: {
    clearInstanceListeners(instance: unknown): void;
    addListenerOnce(
      instance: unknown,
      eventName: string,
      handler: () => void
    ): GoogleMapsEventListener;
  };
}
