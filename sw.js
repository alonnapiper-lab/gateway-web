// Gateway's offline helper for the web version (iPhone Safari and others).
// After Gateway has opened once with signal, it opens again without signal.
//
// - The page itself (index.html, flutter_bootstrap.js, version.json and the
//   lists of files) is fetched fresh when there is signal, and comes from the
//   saved copy when there isn't.
// - Everything else from Gateway's own site is saved the first time it loads
//   and comes from the saved copy after that. Files whose names carry a hash
//   change name when they change, so a saved copy is never out of date.
// - Map tiles from OpenStreetMap are saved as they are viewed, up to a limit,
//   so a map seen once still shows with no signal.
'use strict';

const APP_CACHE = 'gateway-app-v1';
const TILE_CACHE = 'gateway-tiles-v1';
const MAX_TILES = 600;
const FRESH_FIRST = ['', 'index.html', 'flutter_bootstrap.js', 'version.json',
  'manifest.json', 'precache_manifest.json', 'sw.js'];
// Saved at install so the app opens offline even before every file has been used.
// The graphics engine (canvaskit) is saved when the browser first loads it,
// because each browser uses a different one.
const SKIP_AT_INSTALL = /^canvaskit\//;

const scopeUrl = new URL(self.registration.scope);

function relativePath(url) {
  return url.pathname.startsWith(scopeUrl.pathname)
    ? url.pathname.slice(scopeUrl.pathname.length) : null;
}

async function readManifest(cache) {
  const response = await fetch('precache_manifest.json', {cache: 'no-store'});
  if (!response.ok) throw new Error('no precache manifest');
  await cache.put('precache_manifest.json', response.clone());
  return response.json();
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    try {
      const manifest = await readManifest(cache);
      const urls = manifest.entries.map((e) => e.url)
        .filter((u) => !SKIP_AT_INSTALL.test(u));
      await cache.addAll(['./', ...urls]);
    } catch (e) {
      // Still install: files are saved as they load instead.
      console.warn('Gateway offline helper: saving files as they load', e);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [APP_CACHE, TILE_CACHE];
    for (const name of await caches.keys()) {
      if (!keep.includes(name)) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

// Drops saved files that the newest list no longer names (old versions).
async function pruneOldFiles() {
  try {
    const cache = await caches.open(APP_CACHE);
    const manifest = await readManifest(cache);
    const current = new Set(manifest.entries.map((e) => e.url));
    for (const request of await cache.keys()) {
      const path = relativePath(new URL(request.url));
      if (path === null || FRESH_FIRST.includes(path)) continue;
      if (/\.[0-9a-f]{8}\./.test(path) && !current.has(path)) {
        await cache.delete(request);
      }
    }
  } catch (e) {
    // Offline or no list: nothing to prune.
  }
}

async function freshFirst(request, event) {
  const cache = await caches.open(APP_CACHE);
  try {
    const response = await fetch(request, {cache: 'no-store'});
    if (response.ok) {
      await cache.put(request, response.clone());
      if (request.mode === 'navigate') event.waitUntil(pruneOldFiles());
    }
    return response;
  } catch (e) {
    const saved = await cache.match(request, {ignoreSearch: true}) ||
      (request.mode === 'navigate' ? await cache.match('./') : undefined);
    if (saved) return saved;
    throw e;
  }
}

async function savedFirst(request) {
  const cache = await caches.open(APP_CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function trimTiles(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
}

async function tile(request, event) {
  const cache = await caches.open(TILE_CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') {
    await cache.put(request, response.clone());
    event.waitUntil(trimTiles(cache));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(tile(request, event));
    return;
  }
  if (url.origin !== scopeUrl.origin) return;
  const path = relativePath(url);
  if (path === null) return;

  if (request.mode === 'navigate' || FRESH_FIRST.includes(path)) {
    event.respondWith(freshFirst(request, event));
  } else {
    event.respondWith(savedFirst(request));
  }
});
