const DEFAULT_TITLE = 'motoEnvios'; // F-10: igual que MARCA en lib/marca.ts
const DEFAULT_BODY = 'Tenés una novedad en tu envío.';
const DEFAULT_URL = '/';
const DEFAULT_TAG = 'motomandado-aviso';
const DEFAULT_EVENTO = 'aviso';

const PIN_PATTERN = /\bpin(?:\s+de\s+entrega)?\s*[:#-]?\s*\d{3,8}\b/gi;
const PHONE_PATTERN = /(?<!\d)(?:\+?\d[\d\s().-]{6,}\d)(?!\d)/g;

function sanitizeText(value, fallback, maxLength) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(PIN_PATTERN, '[dato protegido]')
    .replace(PHONE_PATTERN, '[dato protegido]')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLength);
}

function sanitizeUrl(value) {
  if (typeof value !== 'string') return DEFAULT_URL;
  const trimmed = value.trim();
  if (!/^\/(?!\/)/.test(trimmed)) {
    return DEFAULT_URL;
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin !== self.location.origin) {
      return DEFAULT_URL;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return DEFAULT_URL;
  }
}

function sanitizeTag(value) {
  if (typeof value !== 'string') return DEFAULT_TAG;
  const cleaned = value.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 64);
  return cleaned || DEFAULT_TAG;
}

function parsePushPayload(event) {
  if (!event.data) return {};
  try {
    const parsed = event.data.json();
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    try {
      const text = event.data.text();
      if (!text) return {};
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' ? parsed : { body: text };
    } catch {
      return {};
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  const raw = parsePushPayload(event);

  const rawTitle = typeof raw.titulo === 'string' ? raw.titulo : raw.title;
  const rawBody = typeof raw.cuerpo === 'string' ? raw.cuerpo : raw.body;
  const rawEnvioId = typeof raw.envio_id === 'string' ? raw.envio_id : raw.envioId;
  const rawOfertaId = typeof raw.oferta_id === 'string' ? raw.oferta_id : raw.ofertaId;

  const title = sanitizeText(rawTitle, DEFAULT_TITLE, 80);
  const body = sanitizeText(rawBody, DEFAULT_BODY, 180);
  const url = sanitizeUrl(raw.url);
  const tag = sanitizeTag(raw.tag);
  const evento = sanitizeTag(raw.evento || DEFAULT_EVENTO);
  const envioId = typeof rawEnvioId === 'string' ? rawEnvioId.slice(0, 64) : null;
  const ofertaId = typeof rawOfertaId === 'string' ? rawOfertaId.slice(0, 64) : null;

  const notificationPromise = self.registration.showNotification(title, {
    body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag,
    vibrate: [200, 100, 200],
    data: {
      url,
      evento,
      envioId,
      ofertaId,
    },
  });

  const notifyClientsPromise = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((clients) => {
      for (const client of clients) {
        client.postMessage({
          type: 'MOTOMANDADO_PUSH',
          evento,
          url,
          tag,
          title,
          body,
          envioId,
          ofertaId,
        });
      }
    })
    .catch(() => undefined);

  event.waitUntil(Promise.all([notificationPromise, notifyClientsPromise]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl =
    event.notification && event.notification.data ? event.notification.data.url : DEFAULT_URL;
  const targetUrl = sanitizeUrl(rawUrl);

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url && client.url.startsWith(self.location.origin) && 'focus' in client) {
            return client.focus().then((focused) => {
              if (focused && 'navigate' in focused) {
                return focused.navigate(targetUrl).catch(() => focused);
              }
              return focused;
            });
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
      .catch(() => undefined)
  );
});
