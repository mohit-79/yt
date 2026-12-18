const SHELL_CACHE = 'yt-audio-shell-v3';
const COVER_CACHE = 'yt-cover-cache-v1';
const AUDIO_CACHE = 'pwa-audio-cache-v1';
const BACKEND_ORIGINS = new Set([self.location.origin, 'https://yt.harjani.me']);

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

function parseRangeHeader(rangeHeader, totalSize) {
  if (!rangeHeader || totalSize <= 0) return null;
  const match = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return null;
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return null;

  let start;
  let end;
  if (!startStr) {
    const suffixLength = parseInt(endStr, 10);
    if (isNaN(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else if (!endStr) {
    start = parseInt(startStr, 10);
    if (isNaN(start) || start < 0) return null;
    end = totalSize - 1;
  } else {
    start = parseInt(startStr, 10);
    end = parseInt(endStr, 10);
    if (isNaN(start) || isNaN(end) || start < 0) return null;
  }

  if (start >= totalSize) return null;
  start = Math.max(0, Math.min(start, totalSize - 1));
  end = Math.max(start, Math.min(end, totalSize - 1));
  return { start, end };
}

async function createPartialResponse(fullResponse, rangeHeader) {
  if (!rangeHeader) return fullResponse;
  const blob = await fullResponse.blob();
  const total = blob.size;
  const range = parseRangeHeader(rangeHeader, total);
  const contentType = fullResponse.headers.get('Content-Type') || blob.type || 'audio/mp4';

  const headers = new Headers(fullResponse.headers);
  headers.set('Content-Type', contentType);
  headers.set('Accept-Ranges', 'bytes');

  if (!range) {
    headers.set('Content-Length', String(total));
    return new Response(blob, { status: 200, statusText: 'OK', headers });
  }

  const chunk = blob.slice(range.start, range.end + 1);
  headers.set('Content-Range', `bytes ${range.start}-${range.end}/${total}`);
  headers.set('Content-Length', String(chunk.size));
  return new Response(chunk, { status: 206, statusText: 'Partial Content', headers });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== COVER_CACHE && k !== AUDIO_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (!BACKEND_ORIGINS.has(url.origin)) return;

  // Never cache API calls
  if (url.pathname.startsWith('/api/')) return;

  // HLS playlist & segments: cache-first for instant iOS seeking
  if (url.pathname.endsWith('/index.m3u8') || /\/seg_\d+\.ts$/i.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(AUDIO_CACHE);
        const cached = (await cache.match(req.url)) || (await cache.match(url.pathname));
        if (cached) return cached;
        return fetch(req);
      })()
    );
    return;
  }

  // Cached offline audio with iOS Safari 206 Partial Content support
  if (url.pathname.endsWith('/audio.m4a') || /\.(m4a|mp3|aac|wav)$/i.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(AUDIO_CACHE);
        const cached = (await cache.match(req.url)) || (await cache.match(url.pathname));
        if (cached) {
          return createPartialResponse(cached, req.headers.get('Range'));
        }
        return fetch(req);
      })()
    );
    return;
  }

  // Cover thumbnails: cache-first with network fallback
  if (url.pathname.endsWith('/cover.jpg')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(COVER_CACHE);
        const cached = (await cache.match(req.url)) || (await cache.match(url.pathname));
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok) {
          cache.put(req.url, res.clone()).catch(() => {});
        }
        return res;
      })()
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first, fallback to cached index.html for offline launch
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          if (fresh.ok) {
            const cache = await caches.open(SHELL_CACHE);
            cache.put('/index.html', fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          const cache = await caches.open(SHELL_CACHE);
          return (await cache.match('/index.html')) || (await cache.match('/'));
        }
      })()
    );
    return;
  }

  // Static app assets (/assets/*, /icons/*): stale-while-revalidate
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone()).catch(() => {});
            return res;
          })
          .catch(() => null);
        return cached || (await networkPromise) || new Response('', { status: 504 });
      })()
    );
  }
});
