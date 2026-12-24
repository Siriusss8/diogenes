/// <reference lib="webworker" />

import { matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { isStorageHelper, withRequestedAddress } from './lib/storage-helper';

declare const self: ServiceWorkerGlobalScope;

/**
 * Precache the app shell (HTML, CSS, JS, WASM, fonts).
 * The __WB_MANIFEST placeholder is replaced at build time by workbox-cli
 * or a Vite plugin with the list of assets to precache.
 */
precacheAndRoute(self.__WB_MANIFEST);

/** Open the stored dictionary without a connection. */
registerRoute(
  ({ url }) => isStorageHelper(url),
  async ({ request, url }) => {
    const saved = await matchPrecache(url.pathname);
    return saved ? withRequestedAddress(saved) : fetch(request);
  }
);

/**
 * Cache-first strategy for static assets (JS, CSS, WASM, fonts).
 * Dictionary data is NOT cached here — it lives in SQLite/OPFS.
 */
registerRoute(
  ({ request }) => {
    const { destination } = request;
    return (
      destination === 'script' ||
      destination === 'style' ||
      destination === 'font' ||
      request.url.endsWith('.wasm')
    );
  },
  new CacheFirst({
    cacheName: 'static-assets',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 100,
        maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
      }),
    ],
  })
);
