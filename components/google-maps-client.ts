'use client';

import type { GoogleMapsNamespace } from './google-maps-types';

export type GoogleMapsClientState = {
  usarGoogleMaps: boolean;
  mapsJsActivo: boolean;
};

type EstadoEndpointResponse = {
  ok?: boolean;
  data?: {
    mes?: string;
    usarGoogleMaps?: boolean;
    respaldoAlLimiteGratis?: boolean;
    mapsJsUsos?: number;
    mapsJsUmbral?: number;
    mapsJsEnRespaldo?: boolean;
    browserKeyConfigured?: boolean;
    usarGoogleEnMapa?: boolean;
  };
};

type GoogleMapsApi = GoogleMapsNamespace;

declare global {
  interface Window {
    google?: {
      maps?: GoogleMapsApi;
    };
    gm_authFailure?: () => void;
    __motomandadoGmAuthFailed?: boolean;
  }
}

const authFailureListeners = new Set<() => void>();
let loaderPromise: Promise<GoogleMapsApi> | null = null;
let loadRegisteredInSession = false;

export function getGoogleMapsBrowserKey(): string {
  return (process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? '').trim();
}

export function hasGoogleMapsBrowserKey(): boolean {
  return getGoogleMapsBrowserKey().length > 0;
}

export function hasGoogleMapsAuthFailed(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__motomandadoGmAuthFailed);
}

export function onGoogleMapsAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
  };
}

function notifyAuthFailure() {
  if (typeof window !== 'undefined') {
    window.__motomandadoGmAuthFailed = true;
  }
  loaderPromise = null;
  authFailureListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // noop
    }
  });
}

/**
 * Carga Google Maps JS API una sola vez por sesión de navegador.
 * Si falta la browser key, falla la carga o dispara `gm_authFailure`, rechaza la promesa
 * para que el mapa pase automáticamente a Leaflet/OpenStreetMap.
 */
export function loadGoogleMapsJsApi(): Promise<GoogleMapsApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Maps JS API solo está disponible en el navegador.'));
  }

  const key = getGoogleMapsBrowserKey();
  if (!key) {
    return Promise.reject(new Error('Falta NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY.'));
  }

  if (window.__motomandadoGmAuthFailed) {
    return Promise.reject(new Error('Google Maps browser key inválida o bloqueada.'));
  }

  if (window.google?.maps) {
    return Promise.resolve(window.google.maps);
  }

  if (loaderPromise) {
    return loaderPromise;
  }

  const previousAuthFailure = window.gm_authFailure;
  window.gm_authFailure = () => {
    if (typeof previousAuthFailure === 'function') {
      try {
        previousAuthFailure();
      } catch {
        // noop
      }
    }
    notifyAuthFailure();
  };

  loaderPromise = new Promise<GoogleMapsApi>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-motomandado-google-maps="true"]'
    );

    const finishSuccess = () => {
      if (window.__motomandadoGmAuthFailed) {
        reject(new Error('Google Maps authentication failed.'));
        return;
      }
      if (window.google?.maps) {
        resolve(window.google.maps);
      } else {
        loaderPromise = null;
        reject(new Error('Google Maps JS API no inicializó window.google.maps.'));
      }
    };

    const finishError = (err: Error) => {
      loaderPromise = null;
      reject(err);
    };

    if (existingScript) {
      existingScript.addEventListener('load', finishSuccess, { once: true });
      existingScript.addEventListener(
        'error',
        () => finishError(new Error('Error cargando Google Maps JS API.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.async = true;
    script.defer = true;
    script.dataset.motomandadoGoogleMaps = 'true';
    const params = new URLSearchParams({
      key,
      language: 'es',
      region: 'AR',
      v: 'weekly',
    });
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;

    const timeoutId = window.setTimeout(() => {
      finishError(new Error('Timeout cargando Google Maps JS API.'));
    }, 10000);

    script.addEventListener(
      'load',
      () => {
        window.clearTimeout(timeoutId);
        finishSuccess();
      },
      { once: true }
    );

    script.addEventListener(
      'error',
      () => {
        window.clearTimeout(timeoutId);
        finishError(new Error('No se pudo cargar Google Maps JS API.'));
      },
      { once: true }
    );

    document.head.appendChild(script);
  });

  return loaderPromise;
}

/**
 * Consulta si `maps_js` está habilitado en el servidor.
 * Se actualizará con la firma exacta de `@dev-be-f15` cuando publique en el tablero.
 */
export async function fetchGoogleMapsJsEstado(): Promise<GoogleMapsClientState> {
  if (!hasGoogleMapsBrowserKey() || hasGoogleMapsAuthFailed()) {
    return { usarGoogleMaps: false, mapsJsActivo: false };
  }

  try {
    const res = await fetch('/api/google-maps/estado', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      return { usarGoogleMaps: false, mapsJsActivo: false };
    }
    const json = (await res.json()) as EstadoEndpointResponse;
    const data = json?.data;
    if (!json?.ok || !data) {
      return { usarGoogleMaps: false, mapsJsActivo: false };
    }
    const usarGoogleMaps = Boolean(data.usarGoogleMaps);
    const mapsJsActivo = Boolean(data.usarGoogleEnMapa ?? (usarGoogleMaps && !data.mapsJsEnRespaldo));
    return { usarGoogleMaps, mapsJsActivo };
  } catch {
    return { usarGoogleMaps: false, mapsJsActivo: false };
  }
}

/**
 * Registra una carga exitosa del mapa Google JS en el contador mensual del servidor.
 */
export async function registrarCargaGoogleMapsJs(): Promise<void> {
  if (loadRegisteredInSession) {
    // Igual registramos por montaje de mapa Google; mantenemos el flag para evitar duplicados en re-renders.
  }
  loadRegisteredInSession = true;
  try {
    await fetch('/api/google-maps/uso', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ servicio: 'maps_js' }),
      keepalive: true,
    });
  } catch {
    // No romper la UI si falla el registro de telemetría/uso.
  }
}
